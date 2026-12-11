"""Lightweight ENU animation for the local viewer. No ROS, Gazebo or I/O.

The horizontal model is a rate-limited kinematic approximation. It does not
simulate wind, currents, collision avoidance or propeller / ballast forces.
The caller owns the Craft objects and their route, draft and history buffers.
"""
from math import atan2, ceil, cos, expm1, hypot, isfinite, pi, radians, sin, sqrt


def _limit(value, low, high):
    return max(low, min(value, high))


def _approach(current, target, delta):
    return current + _limit(target - current, -delta, delta)


def _wrap(angle):
    return (angle + pi) % (2 * pi) - pi


class FleetMotion:
    """Advance the ASV, submersible and sailboat in station picker order.

    Distances are metres, dt is in seconds. Yaw is CCW from east. Rudder is
    positive to starboard. Depth is positive down; positive pitch lowers the bow.
    """

    # Max speed, cruise speed, acceleration, braking, turn rate in degrees/s.
    _limits = ((5.0, 3.2, 1.25, 1.8, 22.0),
               (3.4, 2.4, 0.75, 1.2, 17.0),
               (4.2, 2.8, 0.65, 1.0, 15.0))

    def __init__(self, fleet):
        if len(fleet) != len(self._limits):
            raise ValueError("Expected an ASV, a submersible and a sailboat")
        self.fleet = fleet
        self._yaw_rate = [0.0] * len(fleet)
        self.depth = 0.55
        self.pitch = 0.0
        self._vertical_speed = 0.0

    @staticmethod
    def _command(c, limits):
        maximum, cruise, _, brake, turn = limits
        turn = radians(turn)
        if c.mode == 'manual':
            # Right helm is negative mathematical yaw. Steering fades at rest.
            throttle = _limit(c.power, 0., 1.)
            helm = _limit(c.rudder, -1., 1.)
            return maximum * throttle, -turn * helm * min(1., c.speed)
        if c.mode == 'auto':
            # Skip duplicate waypoints and any route points at the start pose.
            while 0 <= c.index < len(c.route):
                x, y = c.route[c.index]
                distance = hypot(x - c.x, y - c.y)
                final = c.index == len(c.route) - 1
                if distance <= (0.4 if final else 1.6):
                    c.index += 1
                    continue
                error = _wrap(atan2(y - c.y, x - c.x) - c.yaw)
                # Slow down before steep changes of course. At very low speed
                # allow heading alignment, including for a waypoint astern.
                speed = cruise * max(0., cos(error)) ** 2
                if final:
                    speed = min(speed, 0.95 * distance,
                                sqrt(2 * brake * max(0., distance - 0.15)))
                return speed, _limit(error * 1.8, -turn, turn)
        c.mode = 'stop'
        return 0., 0.

    def _horizontal(self, i, c, dt):
        limits = self._limits[i]
        speed, turn = self._command(c, limits)
        acceleration = limits[2] if speed > c.speed else limits[3]
        next_speed = _approach(c.speed, speed, acceleration * dt)
        rate = self._yaw_rate[i]
        next_rate = rate + (turn - rate) * -expm1(-dt / .35)
        if turn == 0. and abs(next_rate) < 1e-5:
            next_rate = 0.
        delta = .5 * (rate + next_rate) * dt
        travel = .5 * (c.speed + next_speed) * dt
        c.x += travel * cos(c.yaw + .5 * delta)
        c.y += travel * sin(c.yaw + .5 * delta)
        c.yaw = _wrap(c.yaw + delta)
        c.speed = next_speed
        self._yaw_rate[i] = next_rate

    def _vertical(self, dt, target):
        remaining = target - self.depth
        desired = _limit(remaining * 1.25, -1., 1.)
        self._vertical_speed = _approach(self._vertical_speed, desired, 1.1 * dt)
        change = self._vertical_speed * dt
        if abs(remaining) < .001 or (change * remaining > 0 and abs(change) >= abs(remaining)):
            self.depth = target
            self._vertical_speed = 0.
        else:
            self.depth = _limit(self.depth + change, .55, 15.)
        # Trim follows actual vertical velocity, so the bow levels out at hold.
        trim = .14 * self._vertical_speed
        self.pitch += (trim - self.pitch) * -expm1(-dt / .45)
        if trim == 0. and abs(self.pitch) < 1e-5:
            self.pitch = 0.

    def step(self, dt, target_depth):
        """Mutate all craft and return (submersible depth in m, pitch in rad)."""
        if not isfinite(dt) or dt <= 0:
            return self.depth, self.pitch
        target = (_limit(target_depth, .55, 15.) if isfinite(target_depth)
                  else self.depth)
        # Small bounded integration steps handle irregular UI updates and
        # prevent the vessel from stepping across a waypoint in one frame.
        steps = ceil(dt / .04)
        h = dt / steps
        for _ in range(steps):
            for i, craft in enumerate(self.fleet):
                self._horizontal(i, craft, h)
            self._vertical(h, target)
        return self.depth, self.pitch
