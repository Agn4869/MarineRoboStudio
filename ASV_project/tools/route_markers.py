"""Resolve navigation waypoints from course JSON or saved scene anchors in ENU metres."""

import math
import re


_WAYPOINT = re.compile(r'导航星_WP([0-9]+)')
_FINISH = '导航星_终点'
_STAR_MESH = 'asv_navstar.obj'


def mrdf_placement(scene):
    """Return the solver key and the world offset of its local ENU origin."""
    props, = (actor['properties'] for actor in scene['actors'] if actor['type'] == 'GpuSolver')
    east, north, _ = map(float, props['__mrdf_initial_position']['value'].split())
    return props['assetKey']['value'], (east, north)


def route_markers(course, scene):
    """Return one active route in sailing order, followed by its finish."""
    if 'route' in course:
        route = course['route']
        if not isinstance(route, dict) or not isinstance(route.get('waypoints'), list) or 'finish' not in route:
            raise ValueError('course.route must contain a waypoints array and a finish position')
        points = tuple((f'导航星_WP{i + 1}', _json_position(point, f'route.waypoints[{i}]', 0.22))
                       for i, point in enumerate(route['waypoints']))
        finish = _json_position(route['finish'], 'route.finish', 0.26)
        return (*points, (_FINISH, finish))

    waypoints = {}
    finish = None
    for actor in scene['actors']:
        name = actor['name']
        if name == _FINISH:
            if finish is not None:
                raise ValueError(f'duplicate finish marker: {name}')
            finish = actor
        elif match := _WAYPOINT.fullmatch(name):
            index = int(match[1])
            if index < 1 or index in waypoints:
                raise ValueError(f'{name}: waypoint number must be positive and unique')
            waypoints[index] = actor
    if finish is None:
        raise ValueError(f'missing finish marker: {_FINISH}')
    return (*(_marker(waypoints[i]) for i in sorted(waypoints)), _marker(finish))


def _json_position(value, label, default_z):
    if (not isinstance(value, list) or len(value) not in (2, 3)
            or not all(type(axis) in (int, float) and math.isfinite(axis) for axis in value)):
        raise ValueError(f'{label}: expected [East, North] or [East, North, Up] with finite numbers')
    return value[0], value[1], value[2] if len(value) == 3 else default_z


def is_imported_star(actor):
    if actor['type'] != 'Model':
        return False
    url = actor['properties']['url']['value']
    return url.replace('\\', '/').rsplit('/', 1)[-1].casefold() == _STAR_MESH


def _marker(actor):
    name = actor['name']
    props = actor['properties']
    if actor['type'] == 'Light':
        if props['enabled']['value'] != 'false':
            raise ValueError(f'{name}: disable the waypoint light in Phyzoic and save the scene')
    elif not is_imported_star(actor) and (
            actor['type'] != 'Model' or props['url']['value'] or props['assetData']['value']):
        raise ValueError(f'{name}: use ASV_NavStar.obj as a render Model, a disabled light, or an empty Model')
    point = tuple(map(float, props['position']['value'].replace(',', ' ').split()))
    if len(point) != 3 or not all(map(math.isfinite, point)):
        raise ValueError(f'{name}: expected a finite X East, Y North, Z Up position')
    return name, point
