#!/usr/bin/env python3
"""Navigate to a finish area using live LiDAR and odometry, with no landmark labels."""

import argparse
import json
import math
from pathlib import Path as FilePath
import time

import rclpy
from geometry_msgs.msg import PoseStamped
from nav_msgs.msg import Odometry, OccupancyGrid, Path as PathMsg
from rclpy.node import Node
from rclpy.qos import qos_profile_sensor_data
from rclpy.signals import SignalHandlerOptions
from sensor_msgs.msg import PointCloud2
from sensor_msgs_py import point_cloud2
from std_msgs.msg import Float64MultiArray, String
from visualization_msgs.msg import Marker

from asv_nav_core import build_occupancy_grid, control_step, plan_forward_route
from route_markers import route_markers

MAX_FORCE_N = 25.0
CRUISE_MPS = 3.5
MANEUVER_MPS = 1.1
WAYPOINT_RADIUS_M = 5.5
MAX_RUDDER_RAD = math.radians(25.0)


def load_goals(path, scene_path):
    with path.open(encoding='utf-8-sig') as stream:
        course = json.load(stream)
    scene = json.loads(scene_path.read_text(encoding='utf-8-sig'))
    goals = tuple(position[:2] for _, position in route_markers(course, scene))

    radius = course['criteria']['finish_radius_m']
    if type(radius) not in (int, float) or not math.isfinite(radius) or radius <= 0:
        raise ValueError('finish_radius_m must be a positive distance')
    hull = course['hull']
    hull_radius = math.hypot(hull['half_length_m'], hull['half_width_m'])
    return goals, radius, hull_radius


class AsvNavigationNode(Node):
    def __init__(self, goals, finish_radius, hull_radius, *, arm=True, trace=False, trace_stream=None):
        super().__init__('asv_navigation')
        self.goals = goals
        self.finish_radius = finish_radius
        self.near_stop_m = hull_radius + 1.5
        self.planning_clearance_m = hull_radius + 5.0
        self.recovery_clearance_m = hull_radius + 4.0
        self.target_index = 0
        self.route_active = True
        self.armed = arm
        # The MRDF bridge interprets negative force as an active brake request.
        self.active_brake = self.declare_parameter('active_brake', False).value
        self.position = self.yaw = self.speed = self.lateral_speed = self.yaw_rate = None
        self.odom_stamp = self.scan_stamp = None
        self.scan_time = None
        self.last_control_stamp = 0
        self.cloud = []
        self.trace = trace
        self.trace_stream = trace_stream
        self._last_trace_key = None
        self.last_scan_source_age_s = None
        self.path = None
        self.previous_route = None
        self.pub_cmd = self.create_publisher(Float64MultiArray, '/asv/actuator_cmd', 10) if arm else None
        self.pub_path = self.create_publisher(PathMsg, '/asv/path', 10)
        self.pub_grid = self.create_publisher(OccupancyGrid, '/asv/occupancy_grid', 10)
        self.pub_status = self.create_publisher(String, '/asv/nav/status', 10)
        self.pub_planner = self.create_publisher(Marker, '/asv/planner_state', 10)
        self.create_subscription(Odometry, '/asv/odom', self.on_odom, 10)
        self.create_subscription(PointCloud2, '/asv/points', self.on_scan, qos_profile_sensor_data)
        self.get_logger().info(f'LiDAR obstacle avoidance | goals={goals} arm={arm}')

    def set_route(self, goals, *, active):
        """Pause progress during manual override; resume the same leg on return."""
        if self.goals == goals and self.route_active == active:
            return False
        if self.goals != goals:
            self.goals = goals
            self.target_index = 0
        self.route_active = active
        self._clear_path()
        # Both old sensor pairs and old actuator messages may still be queued.
        self.last_control_stamp = time.time_ns()
        return True

    def on_odom(self, msg):
        if msg.header.frame_id != 'map':
            return
        p = msg.pose.pose.position
        q = msg.pose.pose.orientation
        twist = msg.twist.twist
        vals = (p.x, p.y, q.x, q.y, q.z, q.w, twist.linear.x, twist.linear.y, twist.angular.z)
        if not all(math.isfinite(v) for v in vals):
            return
        norm = math.sqrt(q.x*q.x+q.y*q.y+q.z*q.z+q.w*q.w)
        if norm < 1e-9:
            return
        x, y, z, w = q.x/norm, q.y/norm, q.z/norm, q.w/norm
        self.yaw = math.atan2(2*(w*z+x*y), 1-2*(y*y+z*z))
        self.position = (p.x, p.y)
        self.speed, self.lateral_speed, self.yaw_rate = twist.linear.x, twist.linear.y, twist.angular.z
        stamp = msg.header.stamp
        self.odom_stamp = stamp.sec*1_000_000_000 + stamp.nanosec
        self.control_frame()

    def on_scan(self, msg):
        if msg.header.frame_id != 'map':
            return
        try:
            cloud = [(float(x), float(y)) for x, y, z in
                     point_cloud2.read_points(msg, field_names=('x','y','z'), skip_nans=True)
                     if math.isfinite(x) and math.isfinite(y) and 0.15 <= z < 3.0]
        except (ValueError, TypeError, KeyError, IndexError) as exc:
            self.get_logger().warning('bad cloud: %s' % exc)
            return
        self.scan_time = msg.header.stamp
        self.scan_stamp = self.scan_time.sec*1_000_000_000 + self.scan_time.nanosec
        self.cloud = cloud
        self.control_frame()

    def publish_command(self, force=0.0, rudder=0.0):
        if self.pub_cmd is not None:
            # PepRos ships Float64MultiArray but not TwistStamped.
            sec, nsec = self.scan_time.sec, self.scan_time.nanosec
            self.pub_cmd.publish(Float64MultiArray(data=[float(sec), float(nsec), force, rudder]))

    def _publish_stop(self):
        self.publish_command(force=-60.0 if self.active_brake else 0.0)

    def publish_status(self, state, reason, goal=None, clearance=None):
        self.last_reason = reason
        complete = self.target_index == len(self.goals)
        payload = {'schema_version': 1, 'timestamp_ns': time.time_ns(), 'state': state,
                   'reason': reason, 'target_index': self.target_index, 'armed': self.armed,
                   'pose_enu': self.position, 'target_enu': goal,
                   'observation_stamp_ns': self.last_control_stamp,
                   'scan_source_age_s': self.last_scan_source_age_s,
                   'mission_complete': complete,
                   'obstacle_points': len(self.cloud), 'nearest_point_m': clearance,
                   'planned_path_points': len(self.path or ())}
        msg = String()
        msg.data = json.dumps(payload, allow_nan=False)
        if self.trace or self.trace_stream is not None:
            key = (state, reason, goal)
            if self.trace and key != self._last_trace_key:
                print(msg.data, flush=True)
            self._last_trace_key = key
            if self.trace_stream is not None:
                self.trace_stream.write(msg.data + '\n')
                self.trace_stream.flush()
        self.pub_status.publish(msg)
        marker = Marker()
        marker.header.frame_id = 'map'
        marker.header.stamp = self.get_clock().now().to_msg()
        marker.ns = 'asv_planner'
        marker.type = Marker.TEXT_VIEW_FACING
        marker.pose.position.x, marker.pose.position.y = self.position or (0., 0.)
        marker.pose.position.z = 2.7
        marker.pose.orientation.w = 1.0
        marker.scale.z = 1.1
        marker.color.r, marker.color.g, marker.color.b, marker.color.a = (1., .9, .6, 1.)
        if state == 'mission_complete':
            marker.text = 'Finish area reached'
        else:
            plan = 'route found' if self.path else 'no route' if reason == 'no_safe_route' else 'waiting'
            marker.text = f'A*: {plan} | {reason}'
        self.pub_planner.publish(marker)

    def _publish_path(self):
        msg = PathMsg()
        msg.header.frame_id = 'map'
        msg.header.stamp = self.get_clock().now().to_msg()
        for east, north in self.path or ():
            pose = PoseStamped()
            pose.header = msg.header
            pose.pose.position.x, pose.pose.position.y = east, north
            pose.pose.orientation.w = 1.0
            msg.poses.append(pose)
        self.pub_path.publish(msg)

    def _clear_path(self):
        self.path = self.previous_route = None
        self._publish_path()

    def plan(self, goal):
        resolution = 1.5
        grid = build_occupancy_grid(self.position, goal, self.cloud,
                                    resolution_m=resolution, clearance_m=self.planning_clearance_m, margin_m=36.0)
        self.path = plan_forward_route(grid, resolution, self.yaw, self.previous_route)
        if not self.path:
            # A coarse inflated cell can cover the boat even when the nearest
            # measured return is safely outside the hull. Recover locally,
            # then use the larger clearance again as soon as a route exists.
            grid = build_occupancy_grid(
                self.position, goal, self.cloud, resolution_m=resolution,
                clearance_m=self.recovery_clearance_m, margin_m=36.0)
            self.path = plan_forward_route(grid, resolution, self.yaw, self.previous_route)
        if self.path:
            self.previous_route = self.path
        self._publish_path()
        if grid is not None:
            _, _, occupied, width, height, east, north, *_ = grid
            msg = OccupancyGrid()
            msg.header.frame_id = 'map'
            msg.header.stamp = self.get_clock().now().to_msg()
            msg.info.resolution, msg.info.width, msg.info.height = resolution, width, height
            msg.info.origin.position.x, msg.info.origin.position.y = east, north
            msg.info.origin.orientation.w = 1.0
            msg.data = [100 if cell else 0 for cell in occupied]
            self.pub_grid.publish(msg)

    def control_frame(self):
        if (not self.route_active or self.odom_stamp is None or self.odom_stamp != self.scan_stamp
                or self.odom_stamp <= self.last_control_stamp):
            return
        self.last_control_stamp = self.odom_stamp
        self.last_scan_source_age_s = (time.time_ns() - self.scan_stamp) / 1e9
        if self.target_index < len(self.goals):
            goal = self.goals[self.target_index]
            radius = self.finish_radius if self.target_index == len(self.goals) - 1 else WAYPOINT_RADIUS_M
            if math.dist(self.position, goal) <= radius:
                self.target_index += 1
                self._clear_path()
        if self.target_index == len(self.goals):
            self._publish_stop()
            self.publish_status('mission_complete', 'finish_area_reached', self.goals[-1])
        else:
            self.navigate(self.goals[self.target_index])

    def navigate(self, goal):
        nearest = min((math.dist(self.position, point) for point in self.cloud), default=math.inf)
        if nearest <= self.near_stop_m:
            self._clear_path()
            self._publish_stop()
            self.publish_status('stopped', 'near_obstacle', goal, nearest)
            return
        self.plan(goal)
        if not self.path or len(self.path) < 2:
            self._publish_stop()
            self.publish_status('stopped', 'no_safe_route', goal, nearest if math.isfinite(nearest) else None)
            return
        target = self.path[1]
        finish_leg = self.target_index == len(self.goals) - 1
        downstream = (self.path[2] if len(self.path) > 2 else
                      None if finish_leg else self.goals[self.target_index + 1])
        corner_speed = MANEUVER_MPS
        if downstream is not None:
            incoming = math.atan2(target[1] - self.position[1], target[0] - self.position[0])
            outgoing = math.atan2(downstream[1] - target[1], downstream[0] - target[0])
            bend = abs(math.remainder(outgoing - incoming, math.tau))
            corner_speed += (CRUISE_MPS - MANEUVER_MPS) * max(0., 1. - bend / math.radians(45))
        # Begin slowing before the next corner, arrival circle, or close return.
        before_corner = max(0., math.dist(self.position, target) -
                            max(8.0, self.finish_radius if finish_leg else WAYPOINT_RADIUS_M))
        corner_limit = math.sqrt(corner_speed**2 + 0.9 * before_corner)
        obstacle_limit = math.sqrt(MANEUVER_MPS**2 + 0.6 * max(0., nearest - self.near_stop_m - 2.0))
        speed_limit = min(CRUISE_MPS, corner_limit, obstacle_limit)
        turning_detour = len(self.path) > 2 and before_corner == 0.
        clearance = nearest if math.isfinite(nearest) else None
        if not self.armed:
            self.publish_status('stopped', 'preview', goal, clearance)
            return
        force, rudder, reason = control_step(
            self.position, self.yaw, self.speed, self.lateral_speed, self.yaw_rate,
            target, self.cloud, max_force_n=MAX_FORCE_N,
            max_speed_mps=speed_limit,
            max_rudder_rad=math.radians(30) if turning_detour else MAX_RUDDER_RAD,
            near_stop_m=self.near_stop_m,
            kp=2.0, kd=-1.0)
        if reason == 'rearward_or_degenerate_target':
            # The planar plant cannot turn in place. Follow a guarded forward
            # arc until the replanned leg is in front of the rudder again.
            error = math.remainder(math.atan2(target[1] - self.position[1],
                                             target[0] - self.position[0]) - self.yaw, math.tau)
            heading = self.yaw + math.copysign(math.radians(60), error)
            ahead = (self.position[0] + 10 * math.cos(heading),
                     self.position[1] + 10 * math.sin(heading))
            force, rudder, reason = control_step(
                self.position, self.yaw, self.speed, self.lateral_speed, self.yaw_rate,
                ahead, self.cloud, max_force_n=12.0, max_speed_mps=MANEUVER_MPS,
                max_rudder_rad=math.radians(30), near_stop_m=self.near_stop_m + 1.0,
                kp=2.0, kd=-1.0)
            if reason == 'tracking':
                self.publish_command(force, rudder)
                self.publish_status('tracking', 'turning_to_route', goal, clearance)
                return
        if reason == 'tracking':
            self.publish_command(force if self.active_brake else max(0., force), rudder)
            self.publish_status('tracking', reason, goal, clearance)
        else:
            self._publish_stop()
            self.publish_status('stopped', reason, goal, clearance)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--course-config', type=FilePath, required=True,
                        help='JSON containing the route, hull and arrival settings')
    parser.add_argument('--scene-file', type=FilePath, required=True,
                        help='saved Phyzoic scene for coordinates when the course has no JSON route')
    parser.add_argument('--no-arm', action='store_true', help='preview without actuator publisher')
    parser.add_argument('--trace', action='store_true', help='print JSON when navigation state or target changes')
    parser.add_argument('--trace-file', type=FilePath, help='exclusive-create JSONL status trace path')
    options, ros_args = parser.parse_known_args()
    try:
        goals = load_goals(options.course_config, options.scene_file)
    except (OSError, KeyError, TypeError, ValueError) as exc:
        parser.error(str(exc))
    node = None
    trace_stream = None
    initialized = False
    try:
        if options.trace_file is not None:
            options.trace_file.parent.mkdir(parents=True, exist_ok=True)
            trace_stream = options.trace_file.open('x', encoding='utf-8', buffering=1)
        rclpy.init(args=ros_args, signal_handler_options=SignalHandlerOptions.NO)
        initialized = True
        node = AsvNavigationNode(*goals, arm=not options.no_arm, trace=options.trace,
                                 trace_stream=trace_stream)
        rclpy.spin(node)
    except KeyboardInterrupt:
        pass
    finally:
        if node:
            node.destroy_node()
        if initialized and rclpy.ok():
            rclpy.shutdown()
        if trace_stream is not None:
            trace_stream.close()


if __name__ == '__main__':
    main()
