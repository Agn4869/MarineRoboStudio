#!/usr/bin/env python3
"""Score simulation-time ENU trajectories independently of the simulator."""

import argparse
import json
import math
from pathlib import Path


class EvidenceError(ValueError):
    pass


def reject_constant(token):
    raise EvidenceError(f"Invalid JSON number: {token}")


def decode(text):
    return json.loads(text, parse_constant=reject_constant)


def number(value, label):
    if type(value) not in (int, float):
        raise EvidenceError(f"{label} must be a finite number")
    try:
        value = float(value)
    except OverflowError:
        raise EvidenceError(f"{label} must be a finite number") from None
    if not math.isfinite(value):
        raise EvidenceError(f"{label} must be a finite number")
    return value


def positive(value, label):
    value = number(value, label)
    if value <= 0:
        raise EvidenceError(f"{label} must be positive")
    return value


def point(value, label):
    if not isinstance(value, list) or len(value) != 2:
        raise EvidenceError(f"{label} must be an [east, north] pair")
    return tuple(number(coord, label) for coord in value)


def load_course(path):
    course = decode(path.read_text(encoding="utf-8"))
    finish = point(course["route"]["finish"], "route.finish")
    hull = course["hull"]
    hull_radius = math.hypot(positive(hull["half_length_m"], "hull.half_length_m"),
                             positive(hull["half_width_m"], "hull.half_width_m"))
    circles = {}
    for obstacle in course["obstacles"]:
        name = obstacle["name"]
        if not isinstance(name, str) or not name or name in circles:
            raise EvidenceError("Obstacle names must be nonempty and unique")
        circles[name] = (point(obstacle["center_enu"], f"{name}.center_enu"),
                         positive(obstacle["radius_m"], f"{name}.radius_m"))
    names = course["finish_gate"]
    if not isinstance(names, list) or len(names) != 2 or names[0] == names[1]:
        raise EvidenceError("finish_gate must name two distinct obstacles")
    west, east = sorted((circles[name] for name in names), key=lambda circle: circle[0])
    dx, dy = east[0][0] - west[0][0], east[0][1] - west[0][1]
    length = math.hypot(dx, dy)
    if not math.isfinite(length) or dx == 0:
        raise EvidenceError("Finish gate must have distinct west and east coordinates")
    criteria = course["criteria"]
    return (finish, hull_radius, circles.values(),
            (west[0], dx / length, dy / length,
             west[1] + hull_radius, length - east[1] - hull_radius),
            positive(criteria["deadline_s"], "criteria.deadline_s"),
            number(criteria["min_clearance_m"], "criteria.min_clearance_m"),
            positive(criteria["finish_radius_m"], "criteria.finish_radius_m"),
            positive(criteria["max_sample_gap_s"], "criteria.max_sample_gap_s"))


def records(path):
    with path.open(encoding="utf-8") as stream:
        for line_no, line in enumerate(stream, 1):
            try:
                record = decode(line)
                if not isinstance(record, dict):
                    raise EvidenceError("Expected a JSON object")
            except ValueError as exc:
                raise EvidenceError(f"Trace line {line_no}: {exc}") from exc
            yield line_no, record


def gap_exceeds(later, earlier, cap):
    # Compare finite float timestamps against the next permitted timestamp;
    # subtraction can make an exact decimal gap look too large (e.g. .4 - .3).
    return later > earlier + cap


def load_trace(path, max_gap):
    entries = records(path)
    first = next(entries, None)
    if first is None or first[1].get("kind") != "run_start":
        raise EvidenceError("Trace must start with run_start")
    start = first[1]
    solver = start.get("solver")
    if not isinstance(solver, str) or not solver.strip():
        raise EvidenceError("run_start.solver must be a nonempty string")
    start_time = number(start.get("sim_time_s"), "run_start.sim_time_s")
    samples = []
    previous = start_time
    end_time = None
    for line_no, record in entries:
        if end_time is not None:
            raise EvidenceError(f"Trace line {line_no}: record after run_end")
        time = number(record.get("sim_time_s"), f"Trace line {line_no} sim_time_s")
        if time < previous or gap_exceeds(time, previous, max_gap):
            raise EvidenceError(f"Trace line {line_no}: invalid simulation time gap")
        kind = record.get("kind")
        if kind == "sample":
            if samples and time == previous:
                raise EvidenceError(f"Trace line {line_no}: sample times must strictly increase")
            samples.append((time - start_time,
                            number(record.get("east_m"), f"Trace line {line_no} east_m"),
                            number(record.get("north_m"), f"Trace line {line_no} north_m")))
            previous = time
        elif kind == "run_end":
            end_time = time - start_time
        else:
            raise EvidenceError(f"Trace line {line_no}: expected sample or run_end")
    if not samples or end_time is None:
        raise EvidenceError("Trace requires at least one sample and a terminal run_end")
    if not math.isfinite(end_time):
        raise EvidenceError("Elapsed simulation time is not finite")
    return solver, samples, end_time


def interpolate_time(t0, t1, fraction):
    return t0 + (t1 - t0) * fraction


def evaluate(course, trace, report):
    finish, hull_radius, circles, gate, deadline, min_clearance, finish_radius, max_gap = course
    solver, samples, duration = load_trace(trace, max_gap)
    report.update(solver=solver, duration_s=duration)
    (gx, gy), ux, uy, gate_low, gate_high = gate
    fx, fy = finish
    gate_time = finish_time = None
    clearance = math.inf
    t0, x0, y0 = samples[0]
    side0 = ux * (y0 - gy) - uy * (x0 - gx)
    last_off_gate = side0
    for t1, x1, y1 in samples:
        dx, dy = x1 - x0, y1 - y0
        length = math.hypot(dx, dy)
        vx, vy = (dx / length, dy / length) if length else (0.0, 0.0)
        for (cx, cy), radius in circles:
            sx, sy = cx - x0, cy - y0
            along = sx * vx + sy * vy
            if along <= 0:
                distance = math.hypot(sx, sy)
            elif along >= length:
                distance = math.hypot(cx - x1, cy - y1)
            else:
                distance = abs(sx * vy - sy * vx)
            clearance = min(clearance, distance - radius - hull_radius)

        side1 = ux * (y1 - gy) - uy * (x1 - gx)
        if gate_time is None and last_off_gate < 0 and side0 <= 0 < side1:
            fraction = -side0 / (side1 - side0)
            along = ux * (x0 - gx + fraction * dx) + uy * (y0 - gy + fraction * dy)
            if gate_low <= along <= gate_high:
                gate_time = interpolate_time(t0, t1, fraction)
        if side1 != 0:
            last_off_gate = side1

        if finish_time is None and gate_time is not None and length:
            sx, sy = fx - x0, fy - y0
            if math.hypot(sx, sy) > finish_radius:
                # Solve for the near intersection along the segment's unit direction.
                perpendicular = abs(sx * vy - sy * vx)
                if perpendicular <= finish_radius:
                    half_chord = (finish_radius * math.sqrt(
                        (1 - perpendicular / finish_radius) * (1 + perpendicular / finish_radius)))
                    entry = sx * vx + sy * vy - half_chord
                    if 0 <= entry <= length:
                        arrival = interpolate_time(t0, t1, entry / length)
                        if arrival >= gate_time:
                            finish_time = arrival
        t0, x0, y0, side0 = t1, x1, y1, side1

    if not math.isfinite(clearance):
        raise EvidenceError("Minimum clearance is outside the numeric range")
    reasons = report["reasons"]
    if gate_time is None:
        reasons.append("no_forward_gate_crossing")
    elif finish_time is None:
        reasons.append("no_finish_entry_after_gate")
    elif finish_time > deadline:
        reasons.append("finish_after_deadline")
    if clearance < min_clearance:
        reasons.append("insufficient_clearance")
    report.update(status="fail" if reasons else "pass", gate_crossing_s=gate_time,
                  finish_entry_s=finish_time, min_clearance_m=clearance)
    return 1 if reasons else 0


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--course", type=Path, required=True)
    parser.add_argument("--trace", type=Path, required=True)
    parser.add_argument("--report", type=Path)
    args = parser.parse_args()
    report = dict(status="malformed", solver=None, duration_s=None, gate_crossing_s=None,
                  finish_entry_s=None, min_clearance_m=None, reasons=[])
    try:
        course = load_course(args.course)
        code = evaluate(course, args.trace, report)
    except (OSError, ValueError, TypeError, KeyError) as exc:
        report["reasons"].append(str(exc))
        code = 2
    if args.report is not None:
        try:
            args.report.write_text(json.dumps(report, allow_nan=False, indent=2) + "\n",
                                   encoding="utf-8")
        except OSError as exc:
            report["status"] = "malformed"
            report["reasons"].append(f"Cannot write report: {exc}")
            code = 2
    print(json.dumps(report, allow_nan=False))
    return code


if __name__ == "__main__":
    raise SystemExit(main())
