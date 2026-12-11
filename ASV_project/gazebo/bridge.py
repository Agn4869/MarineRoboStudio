#!/usr/bin/env python3
"""Translate time-paired Gazebo observations to the existing ROS 2 ASV node."""
import argparse
import json
import math
import os
from pathlib import Path
import socket
from struct import Struct
import sys
import time

import numpy as np
import rclpy
from geometry_msgs.msg import TransformStamped
from nav_msgs.msg import Odometry
from rclpy.executors import SingleThreadedExecutor
from rclpy.node import Node
from rclpy.qos import qos_profile_sensor_data
from sensor_msgs.msg import PointCloud2
from sensor_msgs_py.point_cloud2 import create_cloud_xyz32
from std_msgs.msg import Float64MultiArray, Header
from tf2_msgs.msg import TFMessage

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'tools'))
from asv_nav_node import AsvNavigationNode

OBSERVATION = Struct('<q13d2I')
COMMAND = Struct('<q2d')
MAP_PACKET = Struct('<ddI')
NANOSECONDS = 1_000_000_000


def lidar_geometry(a0, da, e0, de, width, height):
    az = a0 + da * np.arange(width)
    el = e0 + de * np.arange(height)
    cos_el = np.cos(el)[:, None]
    shape = (height, width)
    return (cos_el * np.cos(az), cos_el * np.sin(az), np.broadcast_to(np.sin(el)[:, None], shape))


class Station:
    """Windows sends Golden's HIL_ACTUATOR_CONTROLS via the run's private folder."""
    def __init__(self, directory):
        from golden_protocol import mavlink
        self.protocol = mavlink
        self.mav = mavlink.MAVLink(None)
        self.directory = Path(directory)
        self.link = None
        self.control = self.directory / 'control.json'
        self.seq = -1
        self.mode = 'stop'
        self.route = ()
        self.expires = 0.
        self.next_check = 0.
        self.next_report = 0.
        self.force, self.rudder = -60., 0.

    def poll(self):
        if self.link:
            return self.link.poll()
        now = time.monotonic()
        if now >= self.expires:
            self.mode = 'stop'
            self.force, self.rudder = -60., 0.
        if now < self.next_check:
            return
        self.next_check = now + .08
        try:
            row = json.loads(self.control.read_text(encoding='utf-8-sig'))
            seq, mode = row['seq'], row['mode']
            if type(seq) is not int or mode not in ('auto', 'manual', 'stop'):
                raise ValueError('invalid control')
            if seq <= self.seq:
                return
            force, rudder = -60., 0.
            if mode == 'auto':
                route = row.get('route', [])
                if not isinstance(route, list) or any(
                        not isinstance(point, list) or len(point) != 2
                        or not all(type(v) in (int, float) and math.isfinite(v) for v in point)
                        for point in route):
                    raise ValueError('expected an array of finite [east, north] waypoints')
                route = tuple(map(tuple, route))
            if mode == 'manual':
                msg = self.mav.decode(bytearray.fromhex(row['packet']))
                if not isinstance(msg, self.protocol.MAVLink_hil_actuator_controls_message):
                    raise ValueError('wrong MAVLink message')
                throttle, turn = msg.controls[:2]
                if not (-1 <= throttle <= 1 and -1 <= turn <= 1):
                    raise ValueError('invalid actuator range')
                force, rudder = 60. * throttle, math.radians(30) * turn
            # WSL and Windows clocks may differ. Require a live sequence change
            # before starting, then expire on monotonic time, never on file mtime.
            if self.seq >= 0:
                if mode == 'auto':
                    self.route = route
                self.mode, self.force, self.rudder = mode, force, rudder
                self.expires = now + 2.
            self.seq = seq
        except (OSError, ValueError, TypeError, KeyError, IndexError, OverflowError, self.protocol.MAVError):
            self.mode, self.force, self.rudder = 'stop', -60., 0.

    def report(self, **data):
        now = time.monotonic()
        if now < self.next_report:
            return
        self.next_report = now + .1
        if self.link:
            self.link.publish('state', dict(data, mode=self.mode, seq=self.seq))
        temp = self.directory / 'telemetry.tmp'
        try:
            temp.write_text(json.dumps(dict(data, mode=self.mode, seq=self.seq),
                                       allow_nan=False), encoding='utf-8')
            temp.replace(self.directory / 'telemetry.json')
        except PermissionError:
            # A Windows reader can briefly hold a non-share-delete handle.
            pass


class Bridge(Node):
    def __init__(self, sock, socket_dir, course, trace, navigator):
        super().__init__('asv_gazebo_bridge')
        self.sock = sock
        self.command_path = str(socket_dir / 'command')
        self.map_path = str(socket_dir / 'map')
        self.hull = course['hull']
        self.trace = trace
        self.first_ns = None
        self.last_ns = None
        self.last_rx = time.monotonic()
        self.stamp_to_sim = {}
        self.rays = None
        self.grid_key = None
        self.surge = 0.
        directory = os.environ.get('ASV_STATION_DIR')
        self.station = Station(directory) if directory else None
        if self.station:
            if os.environ.get("MARINE_KEY"):
                from mqtt_link import Link
                self.station.link = Link(self, self.station)
            self.navigator = navigator
            self.default_goals = navigator.goals
            self.poll_station()
            self.create_timer(.1, self.poll_station)
        self.last_map_ns = None
        self.odom = self.create_publisher(Odometry, '/asv/odom', 10)
        self.points = self.create_publisher(PointCloud2, '/asv/points', qos_profile_sensor_data)
        self.tf = self.create_publisher(TFMessage, '/tf', 20)
        self.create_subscription(Float64MultiArray, '/asv/actuator_cmd', self.send_command, 10)
        self.create_timer(.01, self.receive)
        self.record(kind='run_start', solver='gazebo_planar_3dof_reconstruction', sim_time_s=0.0)

    @property
    def seconds(self):
        return 0. if self.last_ns is None else self.last_ns / NANOSECONDS

    def record(self, **row):
        self.trace.write(json.dumps(row, allow_nan=False) + '\n')

    def poll_station(self):
        self.station.poll()
        if self.navigator.set_route(self.station.route or self.default_goals,
                                    active=self.station.mode == 'auto'):
            # Ignore in-flight actuator commands for the previous route.
            self.stamp_to_sim.clear()

    def send_command(self, msg):
        if self.station and self.station.mode != 'auto':
            return
        if len(msg.data) != 4:
            return
        sec, nsec, force, rudder = msg.data
        sim = self.stamp_to_sim.pop(int(sec) * NANOSECONDS + int(nsec), None)
        if sim is not None:
            self.sock.sendto(COMMAND.pack(sim, force, rudder), self.command_path)

    def receive(self):
        try:
            data = self.sock.recv(262144)
        except BlockingIOError:
            return
        ns, east, north, z, yaw, surge, sway, yaw_rate, a0, da, e0, de, rmin, rmax, width, height = OBSERVATION.unpack_from(data)
        if self.last_ns is not None and ns <= self.last_ns:
            return
        self.last_rx = time.monotonic()
        self.last_ns = ns
        self.surge = surge
        if self.station:
            self.poll_station()
            if self.station.mode != 'auto':
                self.sock.sendto(COMMAND.pack(ns, self.station.force, self.station.rudder),
                                 self.command_path)
        stamp = time.time_ns()
        self.stamp_to_sim[stamp] = ns
        while len(self.stamp_to_sim) > 32:
            del self.stamp_to_sim[next(iter(self.stamp_to_sim))]
        header = Header(frame_id='map')
        header.stamp.sec, header.stamp.nanosec = divmod(stamp, NANOSECONDS)
        pose_z = z - self.hull['lidar_z_m']
        odom = Odometry(header=header, child_frame_id='base_link')
        pos, q = odom.pose.pose.position, odom.pose.pose.orientation
        pos.x, pos.y, pos.z = east, north, pose_z
        q.z, q.w = math.sin(yaw / 2), math.cos(yaw / 2)
        odom.twist.twist.linear.x = surge
        odom.twist.twist.linear.y = sway
        odom.twist.twist.angular.z = yaw_rate
        tf_list = []
        for name, height_m in (('base_link', pose_z), ('asv_lidar', z)):
            tf = TransformStamped(header=header, child_frame_id=name)
            tf.transform.translation.x, tf.transform.translation.y, tf.transform.translation.z = east, north, height_m
            tf.transform.rotation = q
            tf_list.append(tf)

        key = a0, da, e0, de, width, height
        if key != self.grid_key:
            self.rays = lidar_geometry(*key)
            self.grid_key = key
        ranges = np.frombuffer(data, dtype='<f4', offset=OBSERVATION.size).reshape(height, width)
        valid = (ranges > rmin) & (ranges < rmax)
        r = ranges[valid]
        x, y, dz = (axis[valid] * r for axis in self.rays)
        world_z = z + dz
        hits = ((world_z >= .15) & (world_z < 3.) &
                ((np.abs(x) > self.hull['half_length_m']) | (np.abs(y) > self.hull['half_width_m'])))
        x, y = x[hits], y[hits]
        c, s = math.cos(yaw), math.sin(yaw)
        xyz = np.column_stack((east + x*c - y*s, north + x*s + y*c, world_z[hits])).astype(np.float32)
        if self.station:
            self.station.report(sim=self.seconds, east=east, north=north,
                                heading=(90.-math.degrees(yaw)) % 360.,
                                speed=surge, hits=len(xyz),
                                route_index=self.navigator.target_index,
                                reason=getattr(self.navigator, "last_reason", ""),
                                complete=self.navigator.target_index == len(self.navigator.goals))
        self.record(kind='sample', sim_time_s=self.seconds, east_m=east, north_m=north,
                    surge_mps=surge, lidar_hits=len(xyz))
        if self.first_ns is None:
            self.first_ns = ns
            print(f'Gazebo LiDAR ready: {width} × {height}, t={self.seconds:.3f}s, hits={len(xyz)}', flush=True)
        self.odom.publish(odom)
        self.tf.publish(TFMessage(transforms=tf_list))
        self.points.publish(create_cloud_xyz32(header, xyz))
        if self.last_map_ns is None or ns - self.last_map_ns >= NANOSECONDS // 2:
            try:
                self.sock.sendto(MAP_PACKET.pack(east, north, len(xyz)) +
                                 xyz[:, :2].astype('<f4').tobytes(), self.map_path)
            except BlockingIOError:
                pass
            else:
                self.last_map_ns = ns


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--course', type=Path, required=True)
    parser.add_argument('--output', type=Path, required=True)
    args = parser.parse_args()
    course = json.loads(args.course.read_text(encoding='utf-8'))
    radius = math.hypot(course['hull']['half_length_m'], course['hull']['half_width_m'])
    criteria = course['criteria']
    goals = tuple(map(tuple, (*course['route']['waypoints'], course['route']['finish'])))
    socket_dir = Path(os.environ['ASV_SOCKET_DIR'])
    rclpy.init(args=['--ros-args', '-p', 'active_brake:=true'])
    executor = SingleThreadedExecutor()
    try:
        with (socket.socket(socket.AF_UNIX, socket.SOCK_DGRAM) as sock,
              (args.output / 'observations.jsonl').open('x', buffering=1) as trace,
              (args.output / 'nav.jsonl').open('x', buffering=1) as nav_trace):
            sock.bind(str(socket_dir / 'scan'))
            sock.setblocking(False)
            navigator = AsvNavigationNode(goals, criteria['finish_radius_m'], radius, trace_stream=nav_trace)
            bridge = Bridge(sock, socket_dir, course, trace, navigator)
            executor.add_node(bridge)
            executor.add_node(navigator)
            (socket_dir / 'ready').touch()
            stop_since = None
            check_stop = 0.
            try:
                while rclpy.ok():
                    executor.spin_once(timeout_sec=.1)
                    now = time.monotonic()
                    if bridge.station and now >= check_stop:
                        if (bridge.station.directory / 'stop').exists():
                            break
                        check_stop = now + .2
                    if now - bridge.last_rx > ((90 if bridge.station else 25) if bridge.first_ns is None else (20 if bridge.station else 4)):
                        raise RuntimeError('Gazebo produced no synchronized LiDAR observation')
                    if bridge.station:
                        continue
                    if navigator.target_index == len(goals):
                        if stop_since is None:
                            stop_since = bridge.seconds
                        if bridge.seconds - stop_since >= .6 and abs(bridge.surge) < .08:
                            break
                    if bridge.seconds >= criteria['deadline_s']:
                        break
            finally:
                bridge.record(kind='run_end', sim_time_s=bridge.seconds)
                executor.remove_node(navigator)
                executor.remove_node(bridge)
                navigator.destroy_node()
                bridge.destroy_node()
    finally:
        executor.shutdown()
        if rclpy.ok():
            rclpy.shutdown()


if __name__ == '__main__':
    main()
