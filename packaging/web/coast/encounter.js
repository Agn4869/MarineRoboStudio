// Planar reciprocal encounter experiment for the 20 Otters, in ENU metres.
// Guidance uses intended closest approach and a shared starboard convention.
// Run before each individual movement so every command sees the same snapshot.
(function (global) {
  'use strict';
  const N = 20, X = -145, R = 45, speed = 2;
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));

  class OtterEncounter {
    constructor(boats) {
      if (boats.length !== N) throw new RangeError('Expected 20 Otters');
      this.members = boats.map((boat, i) => {
        const a = i * 2 * Math.PI / N;
        const dx = R * Math.cos(a), dy = R * Math.sin(a);
        // Small, deterministic launch offsets break exact ring symmetry.
        const trim = .55 * Math.sin(i * 2.37);
        Object.assign(boat, {
          east: X + dx + trim * Math.cos(a),
          north: dy + trim * Math.sin(a),
          heading: Math.atan2(-dx, -dy),
          u: speed, v: 0, r: 0
        });
        const m = {
          boat, i, id: 'OT-' + String(i + 1).padStart(2, '0'),
          target: [X - dx, -dy],
          track: [[boat.east, boat.north]],
          color: ['#72e6d1', '#ffc66e', '#86bfff', '#ed9ea2', '#bab0ff'][i % 5],
          distance: 2 * R + trim, arrived: false, avoiding: false
        };
        m.command = { planar: (b, h) => this.step(m, h) };
        return m;
      });
      this.arrived = this.avoiding = 0;
      this.measure();
    }

    plan(h) {
      for (const m of this.members) {
        const b = m.boat, dx = m.target[0] - b.east, dy = m.target[1] - b.north;
        m.distance = Math.hypot(dx, dy);
        m.speed = m.arrived ? 0 : Math.min(speed, m.distance * 1.2, Math.sqrt(1.8 * m.distance));
        m.goal = Math.atan2(dx, dy);
        m.vx = Math.sin(m.goal) * m.speed;
        m.vy = Math.cos(m.goal) * m.speed;
        m.threat = 0;
      }
      // Time and distance at closest approach if both craft resume direct
      // courses. Using intent keeps the lateral bias active during a pass.
      for (let i = 0; i < N; i++) {
        const a = this.members[i];
        for (let j = i + 1; j < N; j++) {
          const b = this.members[j], dx = b.boat.east - a.boat.east, dy = b.boat.north - a.boat.north;
          const vx = a.vx - b.vx, vy = a.vy - b.vy;
          const t = (vx * dx + vy * dy) / (vx * vx + vy * vy + 1e-9);
          if (t <= 0 || t > 11) continue;
          const cpa = Math.hypot(dx - t * vx, dy - t * vy);
          // At short range a head-on pair may need to steer beyond the
          // tangent to get moving again after the speed guard intervenes.
          const close = 1 + .15 * clamp((3.8 - Math.hypot(dx, dy)) / .5, 0, 1);
          const urgency = close * clamp((6.4 - cpa) / 2.4, 0, 1) * clamp((11 - t) / 7, 0, 1);
          a.threat = Math.max(a.threat, urgency);
          b.threat = Math.max(b.threat, urgency);
        }
      }
      this.avoiding = 0;
      for (const m of this.members) {
        const b = m.boat;
        m.avoiding = !m.arrived && m.threat > .025;
        if (m.avoiding) this.avoiding++;
        const yaw = wrap(m.goal + 1.5 * m.threat - b.heading);
        b.r = m.arrived ? 0 : clamp(yaw * 2.4, -.86, .86);
        b.heading = wrap(b.heading + b.r * h);
        b.u += clamp(m.speed - b.u, -1.3 * h, .75 * h);
        m.vx = Math.sin(b.heading) * b.u;
        m.vy = Math.cos(b.heading) * b.u;
        m.cap = 1;
      }
      // Near-field guard. Restrict only velocity components approaching
      // the other hull. Do not rely on neighbours continuing to move away.
      for (let i = 0; i < N; i++) {
        const a = this.members[i];
        for (let j = i + 1; j < N; j++) {
          const b = this.members[j], dx = b.boat.east - a.boat.east, dy = b.boat.north - a.boat.north;
          if (dx * dx + dy * dy > 36) continue;
          const d = Math.hypot(dx, dy);
          const ca = Math.max(0, dx * a.vx + dy * a.vy);
          const cb = Math.max(0, -dx * b.vx - dy * b.vy);
          if (ca + cb < 1e-9) continue;
          const factor = Math.max(0, d * (d - 3.15) / (.55 * (ca + cb)));
          if (ca > 0) a.cap = Math.min(a.cap, factor);
          if (cb > 0) b.cap = Math.min(b.cap, factor);
        }
      }
      for (const m of this.members) {
        if (m.cap >= 1) continue;
        m.vx *= m.cap;
        m.vy *= m.cap;
        m.boat.u *= m.cap;
        if (!m.avoiding) this.avoiding++;
        m.avoiding = true;
      }
    }

    step(m, h) {
      if (!m.i) this.plan(h);
      const b = m.boat;
      b.east += m.vx * h;
      b.north += m.vy * h;
      const prev = m.track[m.track.length - 1];
      if (Math.hypot(b.east - prev[0], b.north - prev[1]) > .23) m.track.push([b.east, b.north]);
      m.distance = Math.hypot(m.target[0] - b.east, m.target[1] - b.north);
      if (!m.arrived && m.distance < .08) {
        if (m.avoiding) this.avoiding--;
        m.avoiding = false;
        m.track.push([b.east, b.north]);
        m.arrived = true;
        b.u = b.r = 0;
        this.arrived++;
      }
      if (m.i === N - 1) this.measure();
    }

    measure() {
      let d2 = Infinity;
      for (let i = 0; i < N; i++) {
        const a = this.members[i].boat;
        for (let j = i + 1; j < N; j++) {
          const b = this.members[j].boat;
          d2 = Math.min(d2, (a.east - b.east) ** 2 + (a.north - b.north) ** 2);
        }
      }
      this.minDistance = Math.sqrt(d2);
    }
  }
  global.OtterEncounter = OtterEncounter;
})(window);
