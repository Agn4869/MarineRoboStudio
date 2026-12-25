// Shared local scan and hull clearance checks. Coordinates in ENU metres.
(function (global) {
  'use strict';
  const clamp = (v, m) => Math.max(-m, Math.min(m, v));
  const pi = Math.PI;
  const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  // Signed separation of an oriented hull (including stern gear) and a pier.
  // The winning separating axis points from the pier towards the hull.
  function pontoonGap(b, extra, o, out) {
    const s = Math.sin(b.heading), c = Math.cos(b.heading);
    const x = b.east - .5 * s * extra - o.x, y = b.north - .5 * c * extra - o.y;
    const L = (b.length + extra) * .5, r = b.beam * .5, as = Math.abs(s), ac = Math.abs(c);
    const f = x * s + y * c, t = x * c - y * s;
    const east = Math.abs(x) - o.w - as * L - ac * r;
    const north = Math.abs(y) - o.d - ac * L - as * r;
    const longitudinal = Math.abs(f) - L - as * o.w - ac * o.d;
    const lateral = Math.abs(t) - r - ac * o.w - as * o.d;
    const gap = Math.max(east, north, longitudinal, lateral);
    if (out) {
      if (gap === east) { out.x = Math.sign(x); out.y = 0; }
      else if (gap === north) { out.x = 0; out.y = Math.sign(y); }
      else if (gap === longitudinal) { out.x = s * Math.sign(f); out.y = c * Math.sign(f); }
      else { out.x = c * Math.sign(t); out.y = -s * Math.sign(t); }
    }
    return gap;
  }

  // Project only inward motion. A turn into a fender can be rejected without
  // undoing the displacement along the pier or a turn away from the pier.
  function slideAlongPier(b, prev, extra, station) {
    const pads = station.footprints;
    const sideMargin = station.berth ? Math.min(.07, Math.max(0, (station.berth.beam - b.beam) * .25)) : .07;
    const n = {};
    let touched = false;
    for (let pass = 0; pass < 3; pass++) {
      let changed = false;
      for (const pad of pads) {
        let gap = pontoonGap(b, extra, pad, n);
        if (gap >= .07) continue;
        // Narrow slips can have <7 cm spare on each side. Never expand
        // the hull into the opposite wall when it started closer than that.
        const limit = Math.min(pad.w > pad.d ? sideMargin : .07, Math.max(0, pontoonGap(prev, extra, pad)));
        if (gap >= limit - 1e-8) continue;
        const heading = b.heading;
        b.heading = prev.heading;
        const unturned = pontoonGap(b, extra, pad);
        if (unturned > gap + 1e-9) {
          if (wrap(heading - prev.heading) * b.r > 0) b.r = 0;
          gap = pontoonGap(b, extra, pad, n);
        } else b.heading = heading;
        touched = changed = true;
        if (gap > limit) continue;
        b.east += n.x * (limit - gap);
        b.north += n.y * (limit - gap);
        const s = Math.sin(b.heading), c = Math.cos(b.heading);
        const forward = n.x * s + n.y * c, starboard = n.x * c - n.y * s;
        const vn = b.u * forward + b.v * starboard;
        if (vn < 0) {
          const impulse = -vn + Math.min(.04, -.045 * vn);
          b.u += impulse * forward;
          b.v += impulse * starboard;
        }
      }
      if (!changed) break;
    }
    return touched;
  }

  class NavigationGuard {
    constructor(env, sensors) {
      this.env = env;
      this.sensor = sensors;
      this.bottom = new global.SurveyBottom(env);
      this.next = 0;
      this.alert = null;
      this.side = 0;
      this.bumpUntil = this.fenderUntil = -1;
    }
    // The open-water planner buffers each pier as a chain of large circles.
    // For the first, constrained leg check the actual hull against the actual
    // pier faces instead. Never remove these obstacles from the open-water plan.
    berthExit(boat, extra = 0) {
      const station = this.env.station;
      if (!this.env.harborMode || !station?.berths) return null;
      const lane = station.berths.find(b => Math.abs(boat.north - b.y) <= b.beam * .5 &&
        boat.east < b.quay && boat.east > -2.5);
      if (!lane || boat.beam >= lane.beam || Math.abs(Math.sin(boat.heading)) < .85) return null;
      const reverse = Math.sin(boat.heading) > 0;
      const heading = reverse ? pi / 2 : -pi / 2;
      const tip = Math.min(...station.fingers.map(f => f.tip));
      const gate = [Math.min(-3, tip - boat.length / 2 - extra - 2), lane.y];
      const test = {length:boat.length, beam:boat.beam, draft:boat.draft, z:boat.z};
      const steps = Math.ceil((boat.east - gate[0]) / .12);
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        test.east = boat.east + t * (gate[0] - boat.east);
        test.north = boat.north + t * (gate[1] - boat.north);
        test.heading = boat.heading + wrap(heading - boat.heading) * Math.min(1,t*steps/6);
        if (this.clearance(test, false, extra) < -1e-6) return null;
      }
      return {id:lane.id, gate, reverse};
    }
    // A straight corridor is evaluated in the local velocity direction. For
    // moving boats the encounter controller also evaluates closest approach.
    scan(boat, sub, time, overhang = 0, preferred = 0, orbit = null, departure = null) {
      if (this.boat !== boat || this.sub !== sub) {
        this.side = 0;
        this.escape = null;
        this.holdUntil = -1;
        this.next = 0;
        this.alert = null;
        this.braking = false;
        this.boat = boat;
        this.sub = sub;
        this.bumpUntil = this.fenderUntil = -1;
      }
      if (this.departure !== departure) {
        this.departure = departure;
        this.next = time;
        this.escape = null;
        this.side = 0;
      }
      if (time < this.next) return;
      this.next = time + 0.05;
      const sensor = this.sensor;
      sensor.scan(boat, sub);
      const reverse = departure && Math.abs(boat.u) < .1 ? Math.sin(boat.heading)>0 : boat.u < -.1;
      const length = boat.length,
        breadth = boat.beam / 2;
      const speed = Math.abs(boat.u);
      const extent = length / 2 + (reverse ? overhang : 0);
      const dock = !sub && this.env.harborMode && boat.east > -5 && Math.abs(boat.north + 38) < 17;
      const margin = dock ? 0.12 : Math.max(0.65, breadth * 0.5);
      const corridor = breadth + margin;
      // Allow slow-yawing displacement hulls time to turn. Preserve a short
      // envelope for close-quarters berthing and for the smaller ROVs.
      const reach = speed * (sub ? 5.2 : dock ? 3.7 : 6.5) + speed * speed * 0.4 + length * 0.62;
      const horizon = extent + Math.max(dock ? 1.4 : sub ? 4 : 7, !sub && length <= 2 ? Math.min(17, reach) : reach);
      const offset = reverse ? pi : 0;
      const course = speed > 0.25 ? Math.atan2(boat.v, Math.abs(boat.u)) * (reverse ? -1 : 1) : 0;
      const points = [];
      let ahead = Infinity,
        angle = 0;
      for (let i = 0; i < sensor.numRays; i++) {
        const d = sub && boat.nu ? sensor.horizontalRanges[i] : sensor.ranges[i];
        if (d >= sensor.maxRange - 0.1 || d > horizon + corridor + 3) continue;
        const a = (-i * 2 * pi) / sensor.numRays - offset;
        const x = d * Math.cos(a),
          y = d * Math.sin(a);
        // Keep every return on the PPI. Only a return on a known parallel
        // finger face can be excluded from braking during centreline departure.
        // The closed end, piles and obstacles in the lane remain actionable.
        if (departure && dock) {
          const ray = boat.heading + a + offset;
          const ey = boat.north + d * Math.cos(ray);
          if (Math.abs(Math.abs(ey - departure.y) - departure.beam / 2) < .001) {
            const ex = boat.east + d * Math.sin(ray);
            if (this.env.station.footprints.some(o => Math.abs(ex - o.x) <= o.w + .001 &&
                Math.abs(Math.abs(ey - o.y) - o.d) < .001)) continue;
          }
        }
        points.push([x, y]);
        let along = d * Math.cos(a - course);
        if (along <= 0 || along > horizon) continue;
        if (orbit && !reverse) {
          // The patrol launch follows a tight circle. A ray on the tangent may
          // hit a reef dozens of metres beyond the actual turning corridor.
          const dx = boat.east - orbit.east,
            dy = boat.north - orbit.north;
          const px = dx + d * Math.sin(boat.heading + a),
            py = dy + d * Math.cos(boat.heading + a);
          const radialError = Math.abs(Math.hypot(px, py) - orbit.radius);
          const sweep = Math.hypot(orbit.radius, extent) - orbit.radius;
          if (radialError > corridor + sweep + Math.abs(Math.hypot(dx, dy) - orbit.radius)) continue;
          along = Math.abs(Math.atan2(dx * py - dy * px, dx * px + dy * py)) * orbit.radius;
          if (along > horizon) continue;
        } else if (Math.abs(d * Math.sin(a - course)) > corridor + along * 0.028) continue;
        if (along < ahead) {
          ahead = along;
          angle = wrap(a + offset);
        }
      }
      // The rendered beach can extend several metres beyond the island
      // ellipse. Sample the corresponding shallow bottom along the track.
      let shoal = false;
      if (!sub && this.env.shoreHeight) {
        const dir = boat.heading + offset + course;
        const s = Math.sin(dir), c = Math.cos(dir);
        const limit = Math.min(ahead,horizon,extent+12);
        for (let d=extent; d<limit; d+=.25) {
          const x=boat.east+s*d, y=boat.north+c*d;
          if (Math.max(this.env.seabedZ(x,y), this.env.seabedZ(x+c*breadth,y-s*breadth),
              this.env.seabedZ(x-c*breadth,y+s*breadth)) < -(boat.draft ?? .35) - .08) continue;
          ahead=d;
          angle=offset+course;
          shoal=true;
          points.push([d*Math.cos(course),d*Math.sin(course)]);
          break;
        }
      }
      if (ahead === Infinity) {
        if (time > this.holdUntil) this.side = 0;
        this.alert = null;
        return;
      }
      const gap = Math.max(0, ahead - extent);
      const urgent = gap < Math.max(dock ? 0.36 : 1.1, speed * 0.8 + 0.16 * speed * speed);
      // Look for a clear pass on both sides, retaining the previous turn when similar.
      let best = -Infinity,
        turn = 0;
      for (let deg = 8; deg <= 100; deg += 4)
        for (const sign of [1, -1]) {
          const a = (sign * deg * pi) / 180,
            s = Math.sin(a),
            c = Math.cos(a);
          let free = horizon + 2;
          for (const [x, y] of points) {
            const forward = x * c + y * s;
            if (forward > 0 && Math.abs(y * c - x * s) < corridor + 0.35 + 0.04 * forward)
              free = Math.min(free, forward);
          }
          // Avoid fighting the desired route when both passing sides are clear.
          const preference = !sub && length <= 2 && Math.sign(preferred) === sign ? Math.min(7, free * 0.42) : 0;
          const score = free + preference - 0.036 * deg + (this.side === sign ? 1.8 : 0);
          if (score > best) {
            best = score;
            turn = a;
          }
        }
      this.side = Math.sign(turn);
      this.holdUntil = time + 1.6;
      this.alert = {
        gap,
        angle,
        urgent,
        shoal,
        reverse,
        dock,
        turn,
        index: Math.round((-angle * sensor.numRays) / (2 * pi) + sensor.numRays) % sensor.numRays
      };
    }
    advise(boat, cmd, autonomous, time) {
      const a = this.alert;
      // Existing vectored ROV thrust has the opposite yaw sign to an MMG rudder.
      const sign = this.sub && !boat.nu ? -1 : 1;
      if (!autonomous || cmd.planar) {
        this.escape = null;
        this.braking = false;
        return;
      }
      // Hold the escape bearing briefly as the obstacle leaves the forward cone.
      if (!a) {
        this.braking = false;
        if (this.side && this.escape != null && time < this.holdUntil) {
          if (cmd.heading != null) cmd.heading = this.escape;
          else cmd.rudder = sign * clamp(1.3 * wrap(this.escape - boat.heading) - boat.r, 0.52);
        }
        return;
      }
      if (a.dock || a.reverse) {
        this.escape = null;
        if (a.urgent) {
          cmd.force = 0;
          cmd.rudder = 0;
        }
        return;
      }
      // With the MMG vehicle the passive coast distance exceeds the remaining
      // free water on a late detection. Use the brake-only law until clear.
      if (!this.sub && !cmd.allowAstern && boat instanceof global.WaveDynamics.VesselWaveCoupler) {
        const u = Math.max(0, boat.u);
        const stop = 1 + 0.28 * u + 0.78 * u * u;
        if (this.braking || (a.gap < stop && this.side * boat.r * (a.gap / Math.max(0.3, u)) < Math.abs(a.turn))) {
          this.braking = true;
          a.braking = true;
          cmd.force = -20;
          cmd.rudder = 0;
          this.escape = null;
          return;
        }
      }
      this.escape = boat.heading + a.turn + this.side * 0.18;
      if (cmd.heading != null) {
        cmd.heading = this.escape;
        cmd.targetSpeed = Math.min(cmd.targetSpeed, a.urgent ? 0.58 : 0.95);
      } else {
        cmd.rudder = sign * clamp(2 * wrap(this.escape - boat.heading) - boat.r, 0.52);
        cmd.force = a.urgent ? 0 : Math.min(cmd.force, 6);
      }
    }
    // Use an oriented capsule against circles and a separating-axis test
    // against rectangular pontoons. This is independent of radar beam spacing.
    clearance(b, sub, extra = 0, skipPontoons = false) {
      const s = Math.sin(b.heading),
        c = Math.cos(b.heading);
      const r = b.beam / 2,
        L = (b.length + extra) / 2;
      const x = b.east - (s * extra) / 2,
        y = b.north - (c * extra) / 2;
      let distance = Infinity;
      function circle(o, radius) {
        const dx = o.x - x,
          dy = o.y - y;
        if (Math.abs(dx) > L + radius + 2 || Math.abs(dy) > L + radius + 2) return;
        const a = clamp(dx * s + dy * c, Math.max(0, L - r));
        const gap = Math.hypot(dx - a * s, dy - a * c) - radius - r;
        if (gap < distance) distance = gap;
      }
      // Test the actual waterline footprint, including stern gear, against
      // sand and scan geometry before a proposed horizontal step is accepted.
      // Mean water level keeps the dry-land boundary stable through a wave.
      if (!sub && this.env.shoreHeight) {
        const floor = this.env.shoreHeight;
        const draft = b.draft ?? .35;
        const count = Math.max(1,Math.ceil(2*L/.45));
        for (let i=0;i<=count;i++) {
          const along=L*(2*i/count-1);
          const ex=x+along*s, ny=y+along*c;
          const high=Math.max(floor(ex,ny),floor(ex+c*r,ny-s*r),floor(ex-c*r,ny+s*r));
          if (high > -2.9) distance=Math.min(distance,-draft-high);
        }
      }
      for (const o of this.env.reefs) circle(o, o.r);
      for (const o of this.env.islands) {
        const dx = o.x - x,
          dy = o.y - y;
        const rx = o.rx + r,
          ry = o.ry + r;
        const a = clamp(
          ((dx * s) / (rx * rx) + (dy * c) / (ry * ry)) / ((s * s) / (rx * rx) + (c * c) / (ry * ry)),
          Math.max(0, L - r)
        );
        distance = Math.min(distance, (Math.hypot((dx - a * s) / rx, (dy - a * c) / ry) - 1) * Math.min(rx, ry));
      }
      for (const o of this.env.buoys) circle(o, sub && b.z < -0.8 ? 0.08 : 0.8);
      const station = this.env.station;
      if (station) {
        for (const o of station.piles) circle(o, o.r);
        if (!skipPontoons && (!sub || b.z > -0.55))
          for (const o of station.footprints) distance = Math.min(distance, pontoonGap(b, extra, o));
      }
      return distance;
    }
    // Last resort for thin piles, manual tests and very late detections.
    // Reject only a step moving further into the collision envelope.
    constrain(b, pose, prev, sub, extra, time) {
      const station = this.env.station;
      const soft = !sub && this.env.harborMode && station?.footprints.length && !b.stopHorizontal;
      const gap = this.clearance(b, sub, extra, soft);
      if (gap >= .07 || gap >= this.clearance(prev, sub, extra, soft) - 1e-8) {
        if (!soft || !slideAlongPier(b, prev, extra, station)) return false;
        // A projection at a corner must not push the hull into a separate
        // rigid obstacle. Recheck against piles, rocks and the other pier.
        const safe = this.clearance(b, sub, extra);
        if (safe >= -1e-6 || safe >= this.clearance(prev, sub, extra) - 1e-8) {
          pose.east = b.east;
          pose.north = b.north;
          pose.yaw = pi / 2 - b.heading;
          this.fenderUntil = time + .45;
          return true;
        }
      }
      b.east = pose.east = prev.east;
      b.north = pose.north = prev.north;
      b.heading = prev.heading;
      pose.yaw = pi / 2 - b.heading;
      if (b.stopHorizontal) {
        b.quat = prev.quat;
        b.R = prev.R;
        b.roll = pose.roll = prev.roll;
        b.pitch = pose.pitch = prev.pitch;
        b.stopHorizontal();
      } else b.u = b.v = b.r = 0;
      this.bumpUntil = time + 0.6;
      return true;
    }
  }
  global.NavigationGuard = NavigationGuard;
})(typeof window === 'undefined' ? globalThis : window);
