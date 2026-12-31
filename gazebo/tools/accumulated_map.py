#!/usr/bin/env python3
"""Observation-only ENU map from stamped Phyzoic LiDAR returns (not SLAM)."""

import argparse
from collections import OrderedDict
import math
import os
from pathlib import Path
import select
import signal
import socket
from struct import Struct, iter_unpack

RESOLUTION = 0.25
LIMIT_M = 128.0
MAX_RANGE_M = 45.0
MAX_PENDING = 8
MAP_PACKET = Struct('<ddI')


def ray_cells(origin, hit):
    """Rasterize observed water before the hit, never beyond it."""
    x, y = origin
    end_x, end_y = hit
    dx, dy = abs(end_x-x), -abs(end_y-y)
    sx = 1 if x < end_x else -1
    sy = 1 if y < end_y else -1
    error = dx + dy
    while (x, y) != hit:
        yield x, y
        double_error = 2*error
        if double_error >= dy:
            error += dy
            x += sx
        if double_error <= dx:
            error += dx
            y += sy


class ObservedMap:
    def __init__(self):
        self.free = set()
        self.occupied = set()

    def integrate(self, origin, returns):
        east, north = origin
        if not all(math.isfinite(v) and -LIMIT_M <= v < LIMIT_M for v in origin):
            return False
        start = (math.floor(east/RESOLUTION), math.floor(north/RESOLUTION))
        hits = set()
        nearest = {}
        for x, y in returns:
            if not (-LIMIT_M <= x < LIMIT_M and -LIMIT_M <= y < LIMIT_M):
                continue
            dx, dy = x-east, y-north
            distance_sq = dx*dx + dy*dy
            if not 0 < distance_sq < MAX_RANGE_M**2:
                continue
            cell = (math.floor(x/RESOLUTION), math.floor(y/RESOLUTION))
            hits.add(cell)
            # Keep vertical beams' hits, but use only the nearest return in an
            # azimuth bin to avoid declaring water behind low obstacles free.
            bearing = round(math.degrees(math.atan2(dy, dx))) % 360
            if bearing not in nearest or distance_sq < nearest[bearing][0]:
                nearest[bearing] = (distance_sq, cell)
        if not hits:
            return False
        # This is a static-view map. Later rays cannot erase a previously seen hit.
        self.occupied.update(hits)
        self.free.difference_update(hits)
        for _, cell in nearest.values():
            for water in ray_cells(start, cell):
                if water in self.occupied:
                    break
                self.free.add(water)
        return True

    def grid(self):
        """Return a cropped, south-to-north ROS grid; unsampled cells stay unknown."""
        if not self.occupied:
            return None
        occupied, free = self.occupied, self.free
        west = min(min(x for x, _ in occupied), min((x for x, _ in free), default=math.inf))
        south = min(min(y for _, y in occupied), min((y for _, y in free), default=math.inf))
        east = max(max(x for x, _ in occupied), max((x for x, _ in free), default=-math.inf))
        north = max(max(y for _, y in occupied), max((y for _, y in free), default=-math.inf))
        width, height = east-west+1, north-south+1
        data = [-1] * (width * height)
        for x, y in free:
            data[(y-south)*width+x-west] = 0
        for x, y in occupied:
            data[(y-south)*width+x-west] = 100
        return west, south, width, height, data

    def save(self, directory):
        grid = self.grid()
        if grid is None:
            return False
        west, south, width, height, data = grid
        # PGM rows go north-to-south; ROS OccupancyGrid rows go the other way.
        gray = {-1: 205, 0: 254, 100: 0}
        image = bytes(gray[data[row*width+x]] for row in range(height-1, -1, -1) for x in range(width))
        pgm = directory / 'map.pgm.tmp'
        yaml = directory / 'map.yaml.tmp'
        pgm.write_bytes(f'P5\n{width} {height}\n255\n'.encode('ascii') + image)
        yaml.write_text(f'image: map.pgm\nmode: trinary\nresolution: {RESOLUTION}\n'
                        f'origin: [{west*RESOLUTION}, {south*RESOLUTION}, 0.0]\n'
                        'negate: 0\noccupied_thresh: 0.65\nfree_thresh: 0.196\n', encoding='ascii')
        pgm.replace(directory / 'map.pgm')
        yaml.replace(directory / 'map.yaml')
        return True


class PendingScans:
    """Pair in either DDS arrival order; never infer origin from a later ship pose."""

    def __init__(self):
        self.pending = OrderedDict()
        self.last_stamp = 0
        self.latest = None

    def add(self, stamp, kind, message):
        if stamp <= self.last_stamp:
            return
        pair = self.pending.setdefault(stamp, {})
        pair[kind] = message
        self.pending.move_to_end(stamp)
        if len(pair) == 2:
            self.latest = pair['origin'], pair['cloud']
            self.last_stamp = stamp
            self.pending = OrderedDict((key, value) for key, value in self.pending.items() if key > stamp)
        elif len(self.pending) > MAX_PENDING:
            self.pending.popitem(last=False)

    def take(self):
        pair, self.latest = self.latest, None
        return pair


def main():
    import rclpy
    from geometry_msgs.msg import Point
    from nav_msgs.msg import OccupancyGrid
    from rclpy.qos import DurabilityPolicy, QoSProfile, qos_profile_sensor_data
    from rclpy.signals import SignalHandlerOptions
    from sensor_msgs.msg import PointCloud2
    from tf2_msgs.msg import TFMessage
    from sensor_msgs_py.point_cloud2 import read_points
    from visualization_msgs.msg import Marker, MarkerArray

    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('directory', type=Path, help='existing results directory for this run')
    args, ros_args = parser.parse_known_args()
    rclpy.init(args=ros_args, signal_handler_options=SignalHandlerOptions.NO)
    node = rclpy.create_node('asv_accumulated_map')
    stopping = False

    def stop(_signal, _frame):
        nonlocal stopping
        stopping = True

    signal.signal(signal.SIGTERM, stop)
    signal.signal(signal.SIGINT, stop)
    pending = PendingScans()
    observed = ObservedMap()
    received = {'origin': 0, 'cloud': 0, 'pairs': 0, 'socket': 0, 'integrated': 0}
    socket_dir = os.environ.get('ASV_SOCKET_DIR')
    sock = None
    if socket_dir:
        sock = socket.socket(socket.AF_UNIX, socket.SOCK_DGRAM)
        sock.bind(str(Path(socket_dir) / 'map'))
        sock.setblocking(False)
    qos = QoSProfile(depth=1, durability=DurabilityPolicy.TRANSIENT_LOCAL)
    map_pub = node.create_publisher(OccupancyGrid, '/asv/map', qos)
    overlay_pub = node.create_publisher(MarkerArray, '/asv/map_overlay', qos)
    dirty = False

    def accept(kind, msg):
        if msg.header.frame_id == 'map':
            received[kind] += 1
            stamp = msg.header.stamp
            pending.add(stamp.sec*1_000_000_000 + stamp.nanosec, kind, msg)

    def accept_tf(msg):
        for transform in msg.transforms:
            if transform.child_frame_id == 'asv_lidar':
                accept('origin', transform)

    def integrate():
        nonlocal dirty
        pair = pending.take()
        if pair is not None:
            received['pairs'] += 1
            origin, cloud = pair
            try:
                returns = read_points(cloud, field_names=('x', 'y', 'z'), skip_nans=True)
                points = ((x, y) for x, y, z in returns if z < 3.0)
                xyz = origin.transform.translation
                added = observed.integrate((xyz.x, xyz.y), points)
                received['integrated'] += int(added)
                dirty |= added
            except (ValueError, TypeError, KeyError, IndexError, AssertionError) as exc:
                node.get_logger().warning(f'Ignoring malformed map cloud: {exc}')

    def receive_packet():
        nonlocal dirty
        try:
            packet = sock.recv(65536)
        except BlockingIOError:
            return False
        if len(packet) < MAP_PACKET.size:
            node.get_logger().warning('Ignoring short LiDAR map packet')
            return True
        east, north, count = MAP_PACKET.unpack_from(packet)
        if len(packet) != MAP_PACKET.size + count * 8:
            node.get_logger().warning('Ignoring malformed LiDAR map packet')
            return True
        received['socket'] += 1
        added = observed.integrate((east, north), iter_unpack('<ff', packet[MAP_PACKET.size:]))
        received['integrated'] += int(added)
        dirty |= added
        return True

    def publish():
        nonlocal dirty
        if not dirty:
            return
        dirty = False
        west, south, width, height, data = observed.grid()
        msg = OccupancyGrid()
        msg.header.frame_id = 'map'
        msg.header.stamp = node.get_clock().now().to_msg()
        msg.info.resolution, msg.info.width, msg.info.height = RESOLUTION, width, height
        msg.info.origin.position.x, msg.info.origin.position.y = west*RESOLUTION, south*RESOLUTION
        msg.info.origin.orientation.w = 1.0
        msg.data = data
        map_pub.publish(msg)
        # WSLg's RViz Map shader may fail to link. Two CUBE_LIST markers render
        # the same cells without that shader; unknown cells have no marker.
        if overlay_pub.get_subscription_count():
            markers = MarkerArray()
            for index, (cells, rgba) in enumerate(((observed.free, (.21, .42, .57, .25)),
                                                   (observed.occupied, (.77, .82, .90, .88)))):
                marker = Marker()
                marker.header = msg.header
                marker.ns = 'asv_map'
                marker.id = index
                marker.type = Marker.CUBE_LIST
                marker.pose.orientation.w = 1.0
                marker.scale.x = marker.scale.y = RESOLUTION
                marker.scale.z = 0.02
                marker.color.r, marker.color.g, marker.color.b, marker.color.a = rgba
                marker.points = [Point(x=(x+.5)*RESOLUTION, y=(y+.5)*RESOLUTION, z=-.05) for x, y in cells]
                markers.markers.append(marker)
            overlay_pub.publish(markers)

    if sock is None:
        node.create_subscription(TFMessage, '/tf', accept_tf, qos_profile_sensor_data)
        node.create_subscription(PointCloud2, '/asv/points', lambda msg: accept('cloud', msg), qos_profile_sensor_data)
    else:
        (Path(socket_dir) / 'map_ready').touch()
    node.create_timer(.35, integrate)
    node.create_timer(1., publish)
    try:
        while rclpy.ok() and not stopping:
            if sock is None:
                rclpy.spin_once(node, timeout_sec=.2)
            else:
                select.select([sock], [], [], .1)
                receive_packet()
                rclpy.spin_once(node, timeout_sec=0)
    finally:
        if sock is not None:
            while receive_packet():
                pass
            sock.close()
        integrate()
        try:
            node.get_logger().info(f'LiDAR map input counts: {received}')
            if observed.save(args.directory):
                node.get_logger().info(f'Saved {args.directory / "map.yaml"} and map.pgm')
            else:
                node.get_logger().warning('No synchronized LiDAR returns; no map saved.')
        finally:
            node.destroy_node()
            if rclpy.ok():
                rclpy.shutdown()


if __name__ == '__main__':
    main()
