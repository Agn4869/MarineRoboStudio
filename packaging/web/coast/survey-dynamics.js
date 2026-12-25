// Fossen relative-velocity model for the survey AUV. Body FRD, navigation NED,
// origin at CG, SI units. Only the public pose uses the viewer's ENU conventions.
// https://www.fossen.biz/html/marineCraftModel.html
(function (global) {
  'use strict';
  const pi = Math.PI,
    rad = pi / 180,
    rho = 1025,
    gravity = 9.81;
  const clamp = (x, m) => Math.min(m, Math.max(-m, x));
  const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const body = (R, n, e, d) => [
    R[0] * n + R[3] * e + R[6] * d,
    R[1] * n + R[4] * e + R[7] * d,
    R[2] * n + R[5] * e + R[8] * d
  ];
  const rotate = (R, u, v, w) => [
    R[0] * u + R[1] * v + R[2] * w,
    R[3] * u + R[4] * v + R[5] * w,
    R[6] * u + R[7] * v + R[8] * w
  ];
  function orientation([a, b, c, d]) {
    return [
      1 - 2 * (c * c + d * d),
      2 * (b * c - a * d),
      2 * (b * d + a * c),
      2 * (b * c + a * d),
      1 - 2 * (b * b + d * d),
      2 * (c * d - a * b),
      2 * (b * d - a * c),
      2 * (c * d + a * b),
      1 - 2 * (b * b + c * c)
    ];
  }
  function advanceQuat([a, b, c, d], p, q, r, h) {
    const k = h * 0.5;
    const next = [
      a - k * (b * p + c * q + d * r),
      b + k * (a * p + c * r - d * q),
      c + k * (a * q + d * p - b * r),
      d + k * (a * r + b * q - c * p)
    ];
    const inverse = 1 / Math.hypot(...next);
    return next.map((x) => x * inverse);
  }
  // Spatial momentum form of C(nu)nu. M includes positive added inertia.
  function coriolis(M, nu) {
    const P = [M[0] * nu[0], M[1] * nu[1], M[2] * nu[2]];
    const omega = nu.slice(3),
      L = omega.map((rate, i) => M[i + 3] * rate);
    const a = cross(omega, P),
      b = cross(nu, P),
      c = cross(omega, L);
    return [...a, b[0] + c[0], b[1] + c[1], b[2] + c[2]];
  }
  // Estimated open-water curves, with bounded advance ratio at shaft reversal.
  function propeller(rpm, advance) {
    const n = rpm / 60,
      D = 0.18;
    const J = Math.abs(n) < 0.01 ? 0 : clamp(advance / (D * n), 1.45);
    const base = rho * D ** 4 * n * Math.abs(n) * (n >= 0 ? 1 : 0.74);
    return { rpm, advance, J, thrust: base * (0.24 - 0.18 * J), torque: base * D * (0.031 - 0.022 * J) };
  }
  // One opposed pair of fins. Return body-axis forces including drag and stall.
  function foil(axial, normal, delta, area) {
    const speed2 = axial * axial + normal * normal;
    const beta = Math.atan2(normal, Math.abs(axial));
    const alpha = wrap((axial < 0 ? -delta : delta) - beta);
    const stall = 16 * rad;
    const cl = (3.65 * clamp(alpha, stall)) / (1 + 4 * Math.max(0, Math.abs(alpha) - stall));
    const cd = 0.025 + 0.16 * cl * cl + 0.85 * Math.sin(alpha) ** 2;
    const q = 0.5 * rho * area * speed2;
    const lift = q * cl,
      drag = q * cd;
    const sign = axial < 0 ? -1 : 1;
    return {
      alpha,
      stalled: Math.abs(alpha) > stall,
      lift,
      drag,
      axial: sign * (-lift * Math.sin(beta) - drag * Math.cos(beta)),
      normal: lift * Math.cos(beta) - drag * Math.sin(beta)
    };
  }
  function servo(current, target, tau, maxRate, h) {
    return current + clamp((target - current) / tau, maxRate) * h;
  }

  // Calibration estimates for the 2.8 m model. No experimental identification is implied.
  class SurveyDynamics {
    constructor(o = {}) {
      this.length = o.length ?? 2.8;
      this.beam = o.beam ?? 0.73;
      this.mass = o.mass ?? 52;
      this.inertia = o.inertia ?? [0.85, 33, 33];
      this.added = o.added ?? [4, 42, 45, 0.16, 18, 19];
      this.M = [this.mass, this.mass, this.mass, ...this.inertia].map((v, i) => v + this.added[i]);
      this.cg = [0, 0, 0];
      this.cb = o.cb ?? [0, 0, -0.019];
      this.displacement = o.displacement ?? this.mass / rho;
      this.maxRPM = 1200;
      this.east = o.east ?? 0;
      this.north = o.north ?? 0;
      this.z = -(o.depth ?? 2.2);
      this.heading = o.heading ?? 0;
      this.quat = [Math.cos(this.heading / 2), 0, 0, Math.sin(this.heading / 2)];
      this.R = orientation(this.quat);
      this.u = o.u ?? 0;
      this.v = 0;
      this.vz = 0;
      this.r = 0;
      this.roll = 0;
      this.pitch = 0;
      this.nu = [this.u, 0, 0, 0, 0, 0];
      this.current = [0, 0, 0];
      this.rpm = this.phase = this.rudder = this.elevator = this.speedI = this.depthI = this.headingI = 0;
      this.prop = propeller(0, 0);
      this.stall = false;
      this.lastProbes = [];
      this.lastWaveForce = { fx: 0, fy: 0, fz: 0, atten: 1 };
      this.contact = '';
      this.limiting = '';
      this.contactCount = 0;
    }
    control(h, cmd, flow) {
      const { nu } = this,
        [u, v, w, p, q, r] = nu;
      const target = cmd.targetSpeed;
      const speed = Math.hypot(flow[0], flow[1]);
      let shaft = cmd.rpm ?? 0;
      if (Number.isFinite(target)) {
        const error = target - u;
        const desired = target * (4 + 12 * Math.abs(target));
        const feed = Math.sign(desired) * 60 * Math.sqrt(Math.abs(desired) / (rho * 0.18 ** 4 * 0.15));
        const raw = feed + 410 * error + this.speedI;
        if (Math.abs(raw) < this.maxRPM || error * raw < 0) this.speedI = clamp(this.speedI + 115 * h * error, 350);
        shaft = raw;
      } else this.speedI = 0;
      let steer = cmd.rudder ?? 0;
      if (Number.isFinite(cmd.heading)) {
        const err = wrap(cmd.heading - this.heading);
        const gain = 1 / Math.max(0.68, speed);
        if (Math.abs(err) < 0.28 && speed > 0.4) this.headingI = clamp(this.headingI + err * h * 0.09, 0.12);
        else this.headingI *= Math.exp(-h);
        steer = (1.15 * err + this.headingI) * gain - 1.35 * r * gain;
      } else this.headingI = 0;
      const depthError = (cmd.targetDepth ?? -this.z) + this.z;
      if (Math.abs(depthError) < 0.7 && speed > 0.45 && !this.contact)
        this.depthI = clamp(this.depthI + depthError * h * 0.055, 0.14);
      else this.depthI *= Math.exp(-h);
      const pitchRef = clamp(-0.63 * depthError - 0.42 * this.vz - this.depthI, 28 * rad);
      const pitchError = wrap(pitchRef + this.pitch);
      let plane = Number.isFinite(cmd.elevator)
        ? cmd.elevator
        : (1.9 * pitchError - 1.45 * q) / Math.max(0.72, speed);
      if (flow[0] < -0.15 && !Number.isFinite(cmd.elevator)) plane = -plane;
      this.rpm = servo(this.rpm, clamp(shaft, this.maxRPM), 0.26, 1350, h);
      this.rudder = servo(this.rudder, clamp(steer, 30 * rad), 0.15, 72 * rad, h);
      this.elevator = servo(this.elevator, clamp(plane, 28 * rad), 0.16, 65 * rad, h);
      this.phase = (this.phase + (this.rpm * h * pi) / 30) % (2 * pi);
    }
    integrate(field, t, h, cmd) {
      const R = this.R,
        nu = this.nu,
        M = this.M;
      // Relative to uniform steady current. Preserve absolute velocity when changing current.
      const N = cmd.currentN ?? 0,
        E = cmd.currentE ?? 0;
      const change = body(R, this.current[0] - N, this.current[1] - E, 0);
      for (let i = 0; i < 3; i++) nu[i] += change[i];
      this.current[0] = N;
      this.current[1] = E;
      const water = field.sample3D(this.east, this.north, Math.min(0, this.z), t);
      const orbital = body(R, water.vy, water.vx, -water.vz);
      const flow = orbital.map((a, i) => nu[i] - a);
      this.control(h, cmd, flow);
      const [u, v, w] = flow,
        [, , , p, q, r] = nu;
      const prop = (this.prop = propeller(this.rpm, u * 0.9));
      const lever = -0.335 * this.length;
      const rud = foil(u, v + lever * r, -this.rudder, 0.054);
      const elev = foil(u, w - lever * q, this.elevator, 0.066);
      this.stall = rud.stalled || elev.stalled;
      const thrust = [prop.thrust, 0, 0, -prop.torque, 0, 0];
      const fins = [rud.axial + elev.axial, rud.normal, elev.normal, 0, -lever * elev.normal, lever * rud.normal];
      const damping = [
        (4 + 11 * Math.abs(u)) * u,
        (28 + 80 * Math.abs(v) + 56 * Math.abs(u)) * v,
        (31 + 88 * Math.abs(w) + 60 * Math.abs(u)) * w,
        (2.9 + 1.8 * Math.abs(p)) * p,
        (23 + 45 * Math.abs(q) + 28 * Math.abs(u)) * q,
        (22 + 43 * Math.abs(r) + 26 * Math.abs(u)) * r
      ];
      const C = coriolis(M, nu);
      // Buoyancy decreases as the hull emerges. The origin is the mass centre.
      const submerged = Math.min(1, Math.max(0, 0.5 + (water.z - this.z) / 0.35));
      const buoyancy = rho * gravity * this.displacement * submerged;
      const B = body(R, 0, 0, -buoyancy);
      const hydro = [...body(R, 0, 0, this.mass * gravity - buoyancy), ...cross(this.cb, B)];
      const a = body(R, water.ay, water.ax, -water.az);
      const wave = a.map((acc, i) => acc * (rho * this.displacement + this.added[i]) * submerged);
      const tau = [...wave, 0, 0, 0];
      // Difference in wave acceleration at the bow and stern produces a pitching/yawing couple.
      const arm = 0.34 * this.length;
      const sample = (s) =>
        field.sample3D(this.east + s * R[3], this.north + s * R[0], Math.min(0, this.z - s * R[6]), t);
      const front = sample(arm),
        back = sample(-arm);
      const diff = body(R, front.ay - back.ay, front.ax - back.ax, back.az - front.az);
      tau[4] = -arm * M[2] * diff[2] * 0.5 * submerged;
      tau[5] = arm * M[1] * diff[1] * 0.5 * submerged;
      this.loads = { thrust, fins, damping, C, hydro, wave: tau };
      this.lastWaveForce = { fx: wave[0], fy: wave[1], fz: -wave[2], atten: water.attenMean };
      for (let i = 0; i < 6; i++) nu[i] += (h * (thrust[i] + fins[i] + hydro[i] + tau[i] - damping[i] - C[i])) / M[i];
      this.quat = advanceQuat(this.quat, nu[3], nu[4], nu[5], h);
      const A = (this.R = orientation(this.quat));
      const vel = rotate(A, nu[0], nu[1], nu[2]);
      this.north += (N + vel[0]) * h;
      this.east += (E + vel[1]) * h;
      this.z -= vel[2] * h;
      this.heading = Math.atan2(A[3], A[0]);
      this.pitch = Math.asin(clamp(A[6], 1));
      this.roll = Math.atan2(A[7], A[8]);
      this.u = nu[0];
      this.v = nu[1];
      this.r = nu[5];
      this.vz = -vel[2];
      this.groundN = N + vel[0];
      this.groundE = E + vel[1];
      this.lastProbes[0] = { x: this.east, y: this.north, z: water.z };
    }

    // Unilateral contact at the deepest penetrating hull station. An inelastic
    // normal impulse includes the lever arm and leaves tangential motion free.
    resolveContact(bottom) {
      let penetration = 0,
        arm = 0,
        type = '';
      for (const [offset, radius] of hullStations) {
        const x = offset * this.length;
        const top = bottom.at(this.east + x * this.R[3], this.north + x * this.R[0]);
        const overlap = top.z + radius - this.z + x * this.R[6];
        if (overlap > penetration) {
          penetration = overlap;
          arm = x;
          type = top.type;
        }
      }
      if (penetration > 0) {
        if (!this.contact) this.contactCount++;
        this.z += penetration;
        const normal = body(this.R, 0, 0, -1);
        const J = [...normal, ...cross([arm, 0, 0], normal)];
        let v = 0,
          inverseMass = 0;
        for (let i = 0; i < 6; i++) {
          v += J[i] * this.nu[i];
          inverseMass += J[i] ** 2 / this.M[i];
        }
        if (v < 0) for (let i = 0; i < 6; i++) this.nu[i] -= (J[i] * v) / (inverseMass * this.M[i]);
        this.vz = -rotate(this.R, ...this.nu)[2];
        this.u = this.nu[0];
        this.v = this.nu[1];
        this.r = this.nu[5];
      }
      this.contact = type;
    }
    stopHorizontal() {
      const v = body(this.R, -this.current[0], -this.current[1], -this.vz);
      for (let i = 0; i < 3; i++) this.nu[i] = v[i];
      this.nu[5] = this.r = this.groundE = this.groundN = 0;
      this.u = v[0];
      this.v = v[1];
    }
    step(field, t, dt, cmd = {}) {
      const count = Math.ceil(dt / 0.012);
      for (let i = 0; i < count; i++) {
        this.integrate(field, t - dt + ((i + 1) * dt) / count, dt / count, cmd);
        if (cmd.bottom) this.resolveContact(cmd.bottom);
      }
      return {
        east: this.east,
        north: this.north,
        z: this.z,
        yaw: pi / 2 - this.heading,
        pitch: this.pitch,
        roll: this.roll
      };
    }
  }
  const hullStations = [
    [-0.46, 0.15],
    [-0.34, 0.3],
    [-0.18, 0.18],
    [0, 0.18],
    [0.17, 0.18],
    [0.34, 0.18],
    [0.47, 0.115]
  ];
  class SurveyBottom {
    constructor(env) {
      this.env = env;
      this.cells = new Map();
      const points = env.route?.points || [];
      for (let i = 1; i < points.length; i++) {
        const a = points[i - 1],
          b = points[i];
        const dx = b.x - a.x,
          dy = b.y - a.y,
          inv = 1 / (dx * dx + dy * dy || 1);
        const segment = { a, b, dx, dy, inv };
        for (let x = Math.floor((Math.min(a.x, b.x) - 1) / 4); x <= Math.floor((Math.max(a.x, b.x) + 1) / 4); x++)
          for (let y = Math.floor((Math.min(a.y, b.y) - 1) / 4); y <= Math.floor((Math.max(a.y, b.y) + 1) / 4); y++) {
            const key = x * 65536 + y;
            if (!this.cells.has(key)) this.cells.set(key, []);
            this.cells.get(key).push(segment);
          }
      }
    }
    at(x, y) {
      const bed = this.env.seabedZ(x, y);
      let z = bed;
      const segments = this.cells.get(Math.floor(x / 4) * 65536 + Math.floor(y / 4));
      if (segments)
        for (const { a, b, dx, dy, inv } of segments) {
          const f = Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) * inv));
          const d2 = (a.x + dx * f - x) ** 2 + (a.y + dy * f - y) ** 2;
          // Pipe radius .325 m plus flange, coating and lateral hull margin.
          if (d2 < 0.58 ** 2) z = Math.max(z, a.z + (b.z - a.z) * f + 0.4);
        }
      return { bed, z, type: z > bed ? '管道' : '海床' };
    }
    depth(b, requested, clearance) {
      const east = b.groundE ?? b.u * Math.sin(b.heading),
        north = b.groundN ?? b.u * Math.cos(b.heading);
      const speed = Math.hypot(east, north);
      const lead = this.at(b.east + east * 1.85, b.north + north * 1.85);
      let depth = clearance == null ? requested : -lead.bed - clearance;
      let limit = Infinity,
        reason = '';
      // Preview a climb envelope before a rising shelf or pipe reaches the bow.
      for (let i = 0; i <= 12; i++) {
        const t = i * 0.42;
        const ahead = this.at(b.east + east * t, b.north + north * t);
        const safe = -ahead.z - 1.03 + Math.max(0, t - 2.7) * Math.min(0.36, speed * 0.19);
        if (safe < limit) {
          limit = safe;
          reason = ahead.type;
        }
      }
      b.limiting = limit < depth - 0.38 ? reason : '';
      return Math.max(0.45, Math.min(depth, limit));
    }
  }
  global.SurveyDynamics = SurveyDynamics;
  global.SurveyBottom = SurveyBottom;
  SurveyDynamics.physics = { coriolis, propeller, foil };
})(typeof window === 'undefined' ? globalThis : window);
