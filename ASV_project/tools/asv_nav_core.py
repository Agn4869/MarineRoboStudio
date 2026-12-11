"""Pure-Python bounded ENU grid planner with conservative obstacle clearance.

Independent project-local copy of ``06_ROS2/asv_nav_core.py`` from the ASV
workspace (same behavior, 2026-12-02). Each occupied cell intersects an
obstacle's clearance disk. A segment is accepted only when every grid cell it
traverses is free; smoothing never introduces an unchecked shortcut.
"""

import heapq
import math


_NEIGHBORS = ((1, 0, 1.0), (-1, 0, 1.0), (0, 1, 1.0), (0, -1, 1.0),
              (1, 1, math.sqrt(2.0)), (1, -1, math.sqrt(2.0)),
              (-1, 1, math.sqrt(2.0)), (-1, -1, math.sqrt(2.0)))
_SMOOTH_LOOKAHEAD = 32


def _point(value):
    """Convert an ENU pair, rejecting malformed or non-finite coordinates."""
    try:
        east, north = value
        east, north = float(east), float(north)
    except (TypeError, ValueError, OverflowError):
        return None
    if not math.isfinite(east) or not math.isfinite(north):
        return None
    return east, north


def _visible(a, b, occupied, width, height, min_x, min_y, resolution):
    """Traverse all crossed grid cells, including both sides of corner ties."""
    ax = (a[0] - min_x) / resolution
    ay = (a[1] - min_y) / resolution
    bx = (b[0] - min_x) / resolution
    by = (b[1] - min_y) / resolution
    x, y = math.floor(ax), math.floor(ay)
    end_x, end_y = math.floor(bx), math.floor(by)
    if not (0 <= x < width and 0 <= y < height and
            0 <= end_x < width and 0 <= end_y < height):
        return False
    if occupied[y * width + x]:
        return False

    delta_x, delta_y = bx - ax, by - ay
    step_x = (1 if delta_x > 0 else -1) if delta_x else 0
    step_y = (1 if delta_y > 0 else -1) if delta_y else 0
    t_x = ((x + 1 - ax) / delta_x if step_x > 0 else
           (x - ax) / delta_x if step_x < 0 else math.inf)
    t_y = ((y + 1 - ay) / delta_y if step_y > 0 else
           (y - ay) / delta_y if step_y < 0 else math.inf)
    inc_x = abs(1 / delta_x) if step_x else math.inf
    inc_y = abs(1 / delta_y) if step_y else math.inf

    while x != end_x or y != end_y:
        if t_x < t_y:
            x += step_x
            t_x += inc_x
        elif t_y < t_x:
            y += step_y
            t_y += inc_y
        else:
            # A diagonal through a shared vertex cannot cut the blocked
            # orthogonal cells, even though those cells touch at one point.
            if not (0 <= x + step_x < width and 0 <= y + step_y < height):
                return False
            if occupied[y * width + x + step_x] or occupied[(y + step_y) * width + x]:
                return False
            x += step_x
            y += step_y
            t_x += inc_x
            t_y += inc_y
        if not (0 <= x < width and 0 <= y < height) or occupied[y * width + x]:
            return False
    return True


def build_occupancy_grid(start, goal, obstacles, *, resolution_m=1.0,
                         clearance_m=3.0, margin_m=10.0, max_cells=50000):
    """Return occupied cells and map geometry for RViz, or None on invalid input."""
    start, goal = _point(start), _point(goal)
    if start is None or goal is None or isinstance(max_cells, bool) or not isinstance(max_cells, int):
        return None
    try:
        resolution_m = float(resolution_m)
        clearance_m = float(clearance_m)
        margin_m = float(margin_m)
    except (TypeError, ValueError, OverflowError):
        return None
    if (not all(map(math.isfinite, (resolution_m, clearance_m, margin_m))) or
            resolution_m <= 0 or clearance_m < 0 or margin_m < 0 or max_cells < 1):
        return None

    min_x = min(start[0], goal[0]) - margin_m
    min_y = min(start[1], goal[1]) - margin_m
    max_x = max(start[0], goal[0]) + margin_m
    max_y = max(start[1], goal[1]) + margin_m
    span_x, span_y = max_x - min_x, max_y - min_y
    if not all(map(math.isfinite, (min_x, min_y, max_x, max_y, span_x, span_y))):
        return None
    count_x, count_y = span_x / resolution_m, span_y / resolution_m
    if not math.isfinite(count_x) or not math.isfinite(count_y):
        return None
    width, height = math.floor(count_x) + 1, math.floor(count_y) + 1
    if width * height > max_cells:
        return None
    start_x, start_y = (math.floor((start[0] - min_x) / resolution_m),
                        math.floor((start[1] - min_y) / resolution_m))
    goal_x, goal_y = (math.floor((goal[0] - min_x) / resolution_m),
                      math.floor((goal[1] - min_y) / resolution_m))
    if not (0 <= start_x < width and 0 <= start_y < height and
            0 <= goal_x < width and 0 <= goal_y < height):
        return None

    occupied = bytearray(width * height)
    radius_squared = clearance_m * clearance_m
    finite_radius_squared = math.isfinite(radius_squared)
    try:
        for value in obstacles:
            obstacle = _point(value)
            if obstacle is None:
                return None
            ox, oy = obstacle
            if (ox + clearance_m < min_x or ox - clearance_m > max_x + resolution_m or
                    oy + clearance_m < min_y or oy - clearance_m > max_y + resolution_m):
                continue
            first_x = max(0, math.floor((ox - clearance_m - min_x) / resolution_m) - 1)
            last_x = min(width - 1, math.floor((ox + clearance_m - min_x) / resolution_m))
            first_y = max(0, math.floor((oy - clearance_m - min_y) / resolution_m) - 1)
            last_y = min(height - 1, math.floor((oy + clearance_m - min_y) / resolution_m))
            for x in range(first_x, last_x + 1):
                left = min_x + x * resolution_m
                dx = max(left - ox, ox - left - resolution_m, 0.0)
                dx_squared = dx * dx
                if dx > clearance_m:
                    continue
                for y in range(first_y, last_y + 1):
                    bottom = min_y + y * resolution_m
                    dy = max(bottom - oy, oy - bottom - resolution_m, 0.0)
                    if (dx_squared + dy * dy <= radius_squared if finite_radius_squared
                            else math.hypot(dx, dy) <= clearance_m):
                        occupied[y * width + x] = 1
    except (TypeError, ValueError, OverflowError):
        return None
    return (start, goal, occupied, width, height, min_x, min_y,
            start_x, start_y, goal_x, goal_y)


def plan_grid_route(grid, resolution_m):
    """Solve the same grid sent to the viewer, including blocked-endpoint cases."""
    if grid is None:
        return None
    (start, goal, occupied, width, height, min_x, min_y,
     start_x, start_y, goal_x, goal_y) = grid
    source, target = start_y * width + start_x, goal_y * width + goal_x
    if occupied[source] or occupied[target]:
        return None
    if source == target:
        return [start] if start == goal else [start, goal]
    if _visible(start, goal, occupied, width, height, min_x, min_y, resolution_m):
        return [start, goal]

    best = [math.inf] * (width * height)
    parent = [-1] * (width * height)
    closed = bytearray(width * height)
    best[source] = 0.0
    frontier = [(resolution_m * math.hypot(goal_x - start_x, goal_y - start_y),
                 0.0, source)]
    while frontier:
        _, cost, index = heapq.heappop(frontier)
        if closed[index] or cost != best[index]:
            continue
        if index == target:
            break
        closed[index] = 1
        x, y = index % width, index // width
        for dx, dy, step in _NEIGHBORS:
            nx, ny = x + dx, y + dy
            if not (0 <= nx < width and 0 <= ny < height):
                continue
            neighbor = ny * width + nx
            if closed[neighbor] or occupied[neighbor]:
                continue
            if dx and dy and (occupied[y * width + nx] or occupied[ny * width + x]):
                continue
            new_cost = cost + step * resolution_m
            if new_cost < best[neighbor]:
                best[neighbor] = new_cost
                parent[neighbor] = index
                estimate = resolution_m * math.hypot(goal_x - nx, goal_y - ny)
                heapq.heappush(frontier, (new_cost + estimate, new_cost, neighbor))
    else:
        return None

    cells = []
    index = target
    while index != source:
        cells.append(index)
        index = parent[index]
    cells.append(source)
    cells.reverse()
    points = [start]
    points.extend((min_x + (index % width + 0.5) * resolution_m,
                   min_y + (index // width + 0.5) * resolution_m)
                  for index in cells)
    points.append(goal)

    route = [start]
    anchor = 0
    end = len(points) - 1
    while anchor < end:
        for candidate in range(min(end, anchor + _SMOOTH_LOOKAHEAD), anchor, -1):
            if _visible(points[anchor], points[candidate], occupied,
                        width, height, min_x, min_y, resolution_m):
                if points[candidate] != route[-1]:
                    route.append(points[candidate])
                anchor = candidate
                break
        else:
            return None
    return route


def plan_forward_route(grid, resolution, yaw, previous):
    """Prefer a reachable first turn while keeping the destination fixed."""
    if grid is None:
        return None
    start, goal, occupied, width, height, west, south, _, _, gx, gy = grid

    def visible(a, b):
        return _visible(a, b, occupied, width, height, west, south, resolution)

    def heading_error(a, b, heading):
        return abs(math.remainder(math.atan2(b[1]-a[1], b[0]-a[0]) - heading, math.tau))

    def score(points):
        distance, turn_cost, heading = 0., 0., yaw
        sharp_start = False
        for i, (a, b) in enumerate(zip(points, points[1:])):
            turn = heading_error(a, b, heading)
            # A short geometric route is not necessarily steerable. Penalize
            # both a hard first turn and a sharp bend immediately after it.
            sharp_start |= distance < 7.0 and turn > math.radians(40 if i == 0 else 60)
            distance += math.dist(a, b)
            turn_cost += (7. * turn if i == 0 else 2. * turn * turn)
            heading = math.atan2(b[1]-a[1], b[0]-a[0])
        return sharp_start, distance + turn_cost

    # End a bypass once the destination is again forward and the entire
    # shortcut clears the same inflated grid used for A*.
    if heading_error(start, goal, yaw) < math.radians(40) and visible(start, goal):
        return [start] if start == goal else [start, goal]

    # Revalidate a chosen bypass against every new scan. Don't alternate sides
    # because one return changed while the rudder is still turning the hull.
    if previous and previous[-1] == goal:
        index = 1
        while index < len(previous)-1 and math.dist(start, previous[index]) <= 2.5:
            if (heading_error(start, previous[index+1], yaw) >= math.radians(80)
                    or not visible(start, previous[index+1])):
                break
            index += 1
        tail = previous[index:]
        if heading_error(start, tail[0], yaw) < math.radians(80) and all(
                visible(a, b) for a, b in zip((start, *tail), tail)):
            return [start, *tail]

    route = plan_grid_route(grid, resolution)
    if not route or len(route) < 2:
        return route

    best_score = score(route)
    # The intermediate points are sampled relative to the boat, not authored
    # GPS waypoints. A* still checks the route from each candidate to the exit.
    for distance in (3., 5., 7.):
        for angle in (-60, -45, -30, -15, 0, 15, 30, 45, 60):
            heading = yaw + math.radians(angle)
            entry = (start[0]+distance*math.cos(heading), start[1]+distance*math.sin(heading))
            if not visible(start, entry):
                continue
            x, y = math.floor((entry[0]-west)/resolution), math.floor((entry[1]-south)/resolution)
            tail = plan_grid_route((entry, goal, occupied, width, height, west, south, x, y, gx, gy), resolution)
            if not tail:
                continue
            candidate = [start, *tail]
            cost = score(candidate)
            if cost < best_score:
                route, best_score = candidate, cost
    return route


def control_step(position, yaw, surge, sway, yaw_rate, target, obstacles, *,
                 max_force_n, max_speed_mps, max_rudder_rad, near_stop_m, kp, kd):
    """Track a clear A* leg while guarding the distance travelled during braking."""
    dx, dy = target[0] - position[0], target[1] - position[1]
    error = math.remainder(math.atan2(dy, dx) - yaw, math.tau)
    if math.hypot(dx, dy) < 1e-9 or abs(error) >= math.pi / 2:
        return 0.0, 0.0, 'rearward_or_degenerate_target'

    ux, uy = math.cos(yaw), math.sin(yaw)
    speed = math.hypot(surge, sway)
    # Include one control-frame latency and a conservative active-stop distance.
    ahead_time = 0.8 + speed / 2.0
    ax = ahead_time * (surge * ux - sway * uy)
    ay = ahead_time * (surge * uy + sway * ux)
    length_sq = ax*ax + ay*ay
    for x, y in obstacles:
        x, y = x - position[0], y - position[1]
        t = max(0.0, min(1.0, (x*ax + y*ay) / length_sq)) if length_sq else 0.0
        if math.hypot(x - t*ax, y - t*ay) <= near_stop_m:
            return 0.0, 0.0, 'obstacle_ahead'

    # Rudder authority rises with surge squared; keep the low-speed steering gains.
    gain = (1.8 / max(1.8, abs(surge)))**2
    rudder = max(-max_rudder_rad, min(max_rudder_rad, gain * (-kp*error - kd*yaw_rate)))
    target_speed = min(max_speed_mps * max(0.40, math.cos(error)),
                       1.1 + (max_speed_mps - 1.1) * max(0.0, 1.0 - abs(error) / math.radians(40)))
    if abs(sway) >= 0.7:
        target_speed = min(target_speed, 1.1)
    # Feed forward the MRDF straight-line quadratic drag, then correct speed error.
    force = 1.62 * target_speed**2 + 22.0 * (target_speed - surge)
    return max(-max_force_n, min(max_force_n, force)), rudder, 'tracking'
