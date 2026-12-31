"""Session-local, kinematic sailboat and submersibles for the web station.

Motions use simulation seconds. Command freshness uses the receiver's monotonic
clock, so an accelerated or paused scene cannot change the heartbeat timeout.
"""
import math
import threading
import time

from coast import SAILBOAT, SUBMARINE
from motion import Craft
from native_motion import FleetMotion


def _number(value):
    if isinstance(value, bool) or not isinstance(value, (float, int)):
        raise ValueError('Expected a number')
    if not math.isfinite(value):
        raise ValueError('Expected a finite number')
    return float(value)


def _waypoints(points):
    if not isinstance(points, (list, tuple)) or not 1 <= len(points) <= 32:
        raise ValueError('An automatic route needs 1 to 32 ENU pairs')
    result = []
    for point in points:
        if not isinstance(point, (list, tuple)) or len(point) != 2:
            raise ValueError('Invalid waypoint')
        result.append(tuple(map(_number, point)))
    return result


class WebFleet:
    """Accept normalized commands and publish detached JSON-ready snapshots."""

    def __init__(self):
        self._lock = threading.Lock()
        self._craft = {'sail': Craft('帆船', *SAILBOAT),
                       'sub': Craft('潜航器', *SUBMARINE),
                       'uvdms': Craft('UVDMS', -76., -84.)}
        # FleetMotion's ASV slot is unused. The ASV has its own Gazebo plant.
        self._motion = FleetMotion([Craft('ASV', 0., 0.),
                                    self._craft['sub'], self._craft['sail']])
        # Each underwater vehicle needs its own vertical speed and trim.
        self._uvdms = FleetMotion([Craft('ASV', 0., 0.), self._craft['uvdms'],
                                   Craft('Sail', 0., 0.)])
        self._uvdms.depth = 6.
        self._divers = {'sub': self._motion, 'uvdms': self._uvdms}
        self._target = {key: model.depth for key, model in self._divers.items()}
        self._last_sim = None
        self._received = {}

    def reset_pose(self, key, x, y):
        """Place one vessel at rest with its initial heading, trim and depth."""
        if key not in ('sail', 'sub', 'uvdms'):
            return False
        try:
            x, y = _number(x), _number(y)
        except (ValueError, OverflowError):
            return False
        with self._lock:
            model = self._uvdms if key == 'uvdms' else self._motion
            slot = 2 if key == 'sail' else 1
            # Replace only this slot. The sailboat and sub share an integrator.
            model.fleet[slot] = self._craft[key] = Craft(self._craft[key].name, x, y)
            model._yaw_rate[slot] = 0.
            self._received.pop(key, None)
            if key in self._divers:
                model.depth = self._target[key] = 6. if key == 'uvdms' else .55
                model.pitch = model._vertical_speed = 0.
        return True

    def command(self, d):
        """Return False without refreshing the watchdog on malformed input."""
        if not isinstance(d, dict):
            return False
        key, mode = d.get('vehicle'), d.get('mode')
        if key not in ('sail', 'sub', 'uvdms') or mode not in ('manual', 'auto', 'stop'):
            return False
        try:
            power = _number(d.get('power', 0)) if mode == 'manual' else 0.
            helm = _number(d.get('helm', 0)) if mode == 'manual' else 0.
            route = _waypoints(d.get('route')) if mode == 'auto' else []
            depth = None
            if key in self._divers and d.get('depth') is not None:
                depth = min(15., max(.55, _number(d['depth'])))
        except (ValueError, OverflowError):
            return False
        with self._lock:
            craft = self._craft[key]
            if craft.route != route:
                craft.route = route
                craft.index = 0
            # Do not restart a completed route on each repeated MQTT message.
            craft.mode = 'stop' if route and craft.index == len(route) else mode
            craft.power = min(1., max(0., power))
            craft.rudder = min(1., max(-1., helm))
            if depth is not None:
                self._target[key] = depth
            elif key in self._divers and mode == 'stop':
                self._target[key] = self._divers[key].depth
            self._received[key] = time.monotonic()
        return True

    def update(self, sim):
        """Return ENU poses [x, y, z, yaw, pitch] and compass headings in degrees."""
        sim = _number(sim)
        with self._lock:
            now = time.monotonic()
            for key, craft in self._craft.items():
                if key in self._received and now - self._received[key] >= 2.:
                    del self._received[key]
                    craft.mode = 'stop'
                    craft.power = craft.rudder = 0.
                    if key in self._divers:
                        self._target[key] = self._divers[key].depth
            dt = 0. if self._last_sim is None else max(0., sim - self._last_sim)
            self._last_sim = sim
            for key, model in self._divers.items():
                model.step(dt, self._target[key])
            result = {}
            for key, c in self._craft.items():
                model = self._divers.get(key)
                z, angle = (-model.depth, model.pitch) if model else (0., 0.)
                result[key] = dict(
                    east=c.x, north=c.y, heading=(90. - math.degrees(c.yaw)) % 360.,
                    speed=c.speed, mode=c.mode, route_index=c.index,
                    complete=bool(c.route) and c.index == len(c.route),
                    pose=[c.x, c.y, z, c.yaw, angle])
                if model:
                    result[key].update(depth=model.depth, target=self._target[key])
            return result
