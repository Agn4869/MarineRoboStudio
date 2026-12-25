/* Unified Gerstner Wave Field + MMG 3-DOF Planar Dynamics + 3-DOF Vertical (Heave/Roll/Pitch) Coupled Solver.
 * Single Source of Truth shared between Three.js ocean shaders and vessel physics.
 * Coordinate convention: ENU (X = East, Y = North, Z = Up).
 */
'use strict';
(function (global) {
  const G = 9.81;
  const MAX_WAVES = 6;

  function buildSpectrum(hs, tp, mainDirDeg) {
    const dirRad = (mainDirDeg * Math.PI) / 180;
    // Six directional Gerstner components around the primary swell & wind sea.
    const ratios = [0.68, 0.85, 1.0, 1.18, 1.42, 1.75];
    const weights = [0.16, 0.24, 0.30, 0.16, 0.09, 0.05];
    const spreadDeg = [-28, 14, 0, -16, 26, -38];
    const phases = [0.4, 1.9, 3.1, 4.7, 0.9, 2.5];
    const steepnessBase = [0.18, 0.24, 0.30, 0.22, 0.16, 0.12];

    const waves = [];
    for (let i = 0; i < MAX_WAVES; i++) {
      const period = Math.max(1.2, tp * ratios[i]);
      const omega = (2 * Math.PI) / period;
      const k = (omega * omega) / G;
      const amp = Math.max(0, 0.5 * hs * weights[i] * 2.1);
      const angle = dirRad + (spreadDeg[i] * Math.PI) / 180;
      const dx = Math.cos(angle);
      const dy = Math.sin(angle);
      // Limit steepness so Gerstner loops never self-intersect.
      const q = amp > 1e-5 ? Math.min(steepnessBase[i], 0.65 / (k * amp * MAX_WAVES)) : 0;
      waves.push({ amp, k, omega, dx, dy, steep: q, phase: phases[i] });
    }
    return waves;
  }

  class WaveField {
    constructor(opts = {}) {
      this.hs = opts.hs ?? 1.2;
      this.tp = opts.tp ?? 6.5;
      this.dirDeg = opts.dirDeg ?? 25;
      this.waves = buildSpectrum(this.hs, this.tp, this.dirDeg);
    }

    configure(hs, tp, dirDeg) {
      this.hs = hs;
      this.tp = tp;
      this.dirDeg = dirDeg;
      this.waves = buildSpectrum(hs, tp, dirDeg);
    }

    /**
     * Evaluate wave elevation, surface slopes, orbital velocity, and acceleration
     * at 3D world (x, y, z, t) with deep-water exponential decay e^(k*z) for z < 0.
     */
    sample3D(x, y, zWorld, t) {
      let zSurf = 0;
      let dzdx = 0;
      let dzdy = 0;
      let vx = 0;
      let vy = 0;
      let vz = 0;
      let ax = 0;
      let ay = 0;
      let az = 0;
      let attenSum = 0;
      let weightSum = 0;
      for (let i = 0; i < this.waves.length; i++) {
        const w = this.waves[i];
        if (w.amp <= 1e-6) continue;
        const atten = zWorld < 0 ? Math.exp(w.k * zWorld) : 1.0;
        const theta = w.k * (w.dx * x + w.dy * y) - w.omega * t + w.phase;
        const c = Math.cos(theta);
        const s = Math.sin(theta);
        zSurf += w.amp * s;
        const slope = w.amp * w.k * c * atten;
        dzdx += slope * w.dx;
        dzdy += slope * w.dy;
        const orb = w.amp * w.omega * atten;
        const orbAcc = orb * w.omega;
        vx += orb * w.dx * s;
        vy += orb * w.dy * s;
        vz += orb * c;
        ax += -orbAcc * w.dx * c;
        ay += -orbAcc * w.dy * c;
        az += orbAcc * s;
        attenSum += w.amp * atten;
        weightSum += w.amp;
      }
      const attenMean = weightSum > 1e-6 ? attenSum / weightSum : 1.0;
      return { z: zSurf, dzdx, dzdy, vx, vy, vz, ax, ay, az, attenMean };
    }

    /**
     * Evaluate wave elevation, surface slopes, and orbital velocity at world (x, y, t).
     * Matches the GLSL Gerstner vertex displacement evaluated at horizontal (x, y).
     */
    sample(x, y, t) {
      return this.sample3D(x, y, 0, t);
    }

    fillUniforms(uniforms) {
      for (let i = 0; i < MAX_WAVES; i++) {
        const w = this.waves[i];
        uniforms.uWaveData1.value[i].set(w.dx, w.dy, w.amp, w.k);
        uniforms.uWaveData2.value[i].set(w.omega, w.steep, w.phase, 0);
      }
    }

    static createUniforms() {
      const d1 = [];
      const d2 = [];
      for (let i = 0; i < MAX_WAVES; i++) {
        d1.push(new global.THREE.Vector4());
        d2.push(new global.THREE.Vector4());
      }
      return {
        uWaveData1: { value: d1 },
        uWaveData2: { value: d2 }
      };
    }
  }

  /**
   * 3-DOF MMG planar maneuvering model ported from ASV_project/gazebo/plant.hh
   * plus optional wave-slope & current coupling, paired with a 3-DOF vertical
   * (heave, roll, pitch) 2nd-order spring-damper driven by multi-point wave sampling.
   */
  class VesselWaveCoupler {
    constructor(opts = {}) {
      // Physical hull dimensions (metres) used for wave sampling regardless of visual mesh scale.
      this.length = opts.length ?? 4.8;
      this.beam = opts.beam ?? 1.8;
      this.draft = opts.draft ?? 0.35;
      this.mass = opts.mass ?? 30.51;

      // Planar MMG state (east, north, heading_rad_from_north_cw, u, v, r)
      this.east = opts.east ?? 0;
      this.north = opts.north ?? 0;
      this.heading = opts.heading ?? 0.4;
      this.u = opts.u ?? 1.2;
      this.v = 0;
      this.r = 0;

      // Vertical 3-DOF state (heave z in m, roll phi in rad, pitch theta in rad)
      this.z = 0;
      this.vz = 0;
      this.roll = 0;
      this.vRoll = 0;
      this.pitch = 0;
      this.vPitch = 0;

      // Natural frequencies (rad/s) and damping ratios for heave, roll, pitch.
      this.omegaZ = opts.omegaZ ?? 4.2;
      this.zetaZ = opts.zetaZ ?? 0.45;
      this.omegaRoll = opts.omegaRoll ?? 3.4;
      this.zetaRoll = opts.zetaRoll ?? 0.25;
      this.omegaPitch = opts.omegaPitch ?? 3.8;
      this.zetaPitch = opts.zetaPitch ?? 0.38;

      // Last sampled wave diagnostics for telemetry / sanity checks.
      this.lastProbes = [];
      this.lastWaveForce = { fx: 0, fy: 0, fz: 0, mx: 0, my: 0 };
    }

    _mmgDerivative(s, cmd, waveForceBody) {
      const mScale = this.mass / 30.51;
      const lScale = this.length / 1.75;
      const surgeMass = (30.51 + 0.93) * mScale;
      const swayMass = (30.51 + 35.5) * mScale;
      const swayYawMass = -1.93 * mScale * lScale;
      const yawMass = (25.0 + 4.88) * mScale * lScale * lScale;
      const det = swayMass * yawMass - swayYawMass * swayYawMass;
      const yRudder = -2.8 * mScale;
      const nRudder = 1.45 * mScale * lScale;
      const nur = -3.5 * mScale * lScale * lScale;
      const nrr = -18.8 * mScale * lScale * lScale;

      const u2 = s.u * Math.abs(s.u);
      const v2 = s.v * Math.abs(s.v);
      const r2 = s.r * Math.abs(s.r);
      const scaledCmdForce = cmd.force * mScale;
      // In harbour manoeuvres a negative command can also accelerate from rest
      // into sternway. Outside that mode retain the original brake-only law.
      const thrust = scaledCmdForce < 0 && !cmd.allowAstern
        ? Math.max(scaledCmdForce, Math.min(-scaledCmdForce, -160 * mScale * s.u))
        : scaledCmdForce;

      const x = thrust - 1.62 * mScale * u2 + 35.5 * mScale * s.v * s.r - 1.93 * mScale * lScale * s.r * s.r + waveForceBody.fx;
      // Viscous cross-flow and yaw damping must remain dissipative in reverse.
      // Keep the signed velocity for inertial coupling and rudder response.
      const dampingSpeed = cmd.allowAstern ? Math.abs(s.u) : s.u;
      const y = -131 * mScale * v2 + 0.632 * mScale * lScale * r2 + 5.22 * mScale * s.u * s.r - 28.6 * mScale * dampingSpeed * s.v + yRudder * u2 * cmd.rudder + waveForceBody.fy;
      const n = -3.18 * mScale * lScale * v2 + nrr * r2 + nur * dampingSpeed * s.r - 2.4 * mScale * lScale * s.u * s.v + nRudder * u2 * cmd.rudder + waveForceBody.n;

      const sinH = Math.sin(s.heading);
      const cosH = Math.cos(s.heading);
      return {
        east: s.u * sinH + s.v * cosH,
        north: s.u * cosH - s.v * sinH,
        heading: s.r,
        u: x / surgeMass,
        v: (yawMass * y - swayYawMass * n) / det,
        r: (swayMass * n - swayYawMass * y) / det
      };
    }

    _stepMMG(cmd, waveForceBody, dt) {
      const add = (a, b, h) => ({
        east: a.east + h * b.east,
        north: a.north + h * b.north,
        heading: a.heading + h * b.heading,
        u: a.u + h * b.u,
        v: a.v + h * b.v,
        r: a.r + h * b.r
      });
      const s0 = { east: this.east, north: this.north, heading: this.heading, u: this.u, v: this.v, r: this.r };
      const k1 = this._mmgDerivative(s0, cmd, waveForceBody);
      const k2 = this._mmgDerivative(add(s0, k1, dt * 0.5), cmd, waveForceBody);
      const k3 = this._mmgDerivative(add(s0, k2, dt * 0.5), cmd, waveForceBody);
      const k4 = this._mmgDerivative(add(s0, k3, dt), cmd, waveForceBody);

      this.east += (dt / 6) * (k1.east + 2 * k2.east + 2 * k3.east + k4.east);
      this.north += (dt / 6) * (k1.north + 2 * k2.north + 2 * k3.north + k4.north);
      this.heading += (dt / 6) * (k1.heading + 2 * k2.heading + 2 * k3.heading + k4.heading);
      this.u += (dt / 6) * (k1.u + 2 * k2.u + 2 * k3.u + k4.u);
      this.v += (dt / 6) * (k1.v + 2 * k2.v + 2 * k3.v + k4.v);
      this.r += (dt / 6) * (k1.r + 2 * k2.r + 2 * k3.r + k4.r);
    }

    /**
     * Advance coupled horizontal MMG + vertical wave-following dynamics.
     * @param {WaveField} waveField
     * @param {number} t - simulation time in seconds
     * @param {number} dt - time step in seconds
     * @param {{force:number, rudder:number, allowAstern?:boolean}} cmd
     */
    step(waveField, t, dt, cmd = { force: 18, rudder: 0 }) {
      const clampedDt = Math.min(0.05, Math.max(1e-4, dt));
      const yawENU = Math.PI * 0.5 - this.heading;
      const cosY = Math.cos(yawENU);
      const sinY = Math.sin(yawENU);

      // 5 buoyancy probe points in local body frame (bow, stern, port, starboard, mid)
      const halfL = 0.45 * this.length;
      const halfB = 0.45 * this.beam;
      const localProbes = [
        { name: 'bow', lx: halfL, ly: 0 },
        { name: 'stern', lx: -halfL, ly: 0 },
        { name: 'port', lx: 0, ly: halfB },
        { name: 'starboard', lx: 0, ly: -halfB },
        { name: 'mid', lx: 0, ly: 0 }
      ];

      const samples = {};
      this.lastProbes = [];
      for (let i = 0; i < localProbes.length; i++) {
        const p = localProbes[i];
        const wx = this.east + p.lx * cosY - p.ly * sinY;
        const wy = this.north + p.lx * sinY + p.ly * cosY;
        const s = waveField.sample(wx, wy, t);
        samples[p.name] = s;
        this.lastProbes.push({ name: p.name, x: wx, y: wy, z: s.z });
      }

      // Target heave, pitch, roll from multi-point waterline sampling (midship weighted by waterplane area)
      const zTarget = 0.40 * samples.mid.z + 0.15 * (samples.bow.z + samples.stern.z + samples.port.z + samples.starboard.z);
      const pitchTarget = -Math.atan2(samples.bow.z - samples.stern.z, 2 * halfL);
      const rollTarget = Math.atan2(samples.port.z - samples.starboard.z, 2 * halfB);

      // 2nd-order spring-damper integration (semi-implicit Euler)
      const az = this.omegaZ * this.omegaZ * (zTarget - this.z) - 2 * this.zetaZ * this.omegaZ * this.vz;
      this.vz += az * clampedDt;
      this.z += this.vz * clampedDt;

      // Nonlinear reserve-buoyancy floor: hull cannot be swallowed deep under a passing crest
      const maxSink = 0.35 * this.draft;
      const minHullZ = Math.max(samples.mid.z, zTarget) - maxSink;
      if (this.z < minHullZ) {
        this.z = minHullZ;
        if (this.vz < 0) this.vz = 0;
      }

      const aRoll = this.omegaRoll * this.omegaRoll * (rollTarget - this.roll) - 2 * this.zetaRoll * this.omegaRoll * this.vRoll;
      this.vRoll += aRoll * clampedDt;
      this.roll += this.vRoll * clampedDt;

      const aPitch = this.omegaPitch * this.omegaPitch * (pitchTarget - this.pitch) - 2 * this.zetaPitch * this.omegaPitch * this.vPitch;
      this.vPitch += aPitch * clampedDt;
      this.pitch += this.vPitch * clampedDt;

      // Wave slope + orbital drift force in body frame (physically scaled by mass * g * slope)
      const mid = samples.mid;
      const slopeBodyX = mid.dzdx * cosY + mid.dzdy * sinY;
      const slopeBodyY = -mid.dzdx * sinY + mid.dzdy * cosY;
      const waveFx = -0.35 * this.mass * G * slopeBodyX;
      const waveFy = -0.35 * this.mass * G * slopeBodyY;
      const bowDiffY = -(samples.bow.dzdx * sinY - samples.bow.dzdy * cosY) - (samples.stern.dzdx * sinY - samples.stern.dzdy * cosY);
      const waveN = -0.15 * this.mass * G * bowDiffY;

      // A submitted chart route owns only the planar pose. Wave elevation,
      // roll, pitch, probe positions and telemetry keep using this same hull.
      if (cmd.planar) cmd.planar(this, clampedDt);
      else this._stepMMG(cmd, { fx: waveFx, fy: waveFy, n: waveN }, clampedDt);

      this.lastWaveForce = {
        fx: waveFx,
        fy: waveFy,
        fz: this.mass * az,
        mx: rollTarget * 180 / Math.PI,
        my: pitchTarget * 180 / Math.PI
      };

      return {
        east: this.east,
        north: this.north,
        z: this.z,
        yaw: Math.PI * 0.5 - this.heading,
        pitch: this.pitch,
        roll: this.roll
      };
    }
  }

  /**
   * Pure 3-DOF vertical wave-follower for external pose streams (e.g. Gazebo/FMU/WebFleet)
   * that only provide planar (east, north, yaw).
   */
  class VerticalWaveFollower {
    constructor(opts = {}) {
      this.length = opts.length ?? 4.8;
      this.beam = opts.beam ?? 1.8;
      this.z = 0;
      this.vz = 0;
      this.roll = 0;
      this.vRoll = 0;
      this.pitch = 0;
      this.vPitch = 0;
      this.omegaZ = opts.omegaZ ?? 4.2;
      this.zetaZ = opts.zetaZ ?? 0.45;
      this.omegaRoll = opts.omegaRoll ?? 3.4;
      this.zetaRoll = opts.zetaRoll ?? 0.25;
      this.omegaPitch = opts.omegaPitch ?? 3.8;
      this.zetaPitch = opts.zetaPitch ?? 0.38;
    }

    update(waveField, x, y, yawENU, t, dt) {
      const h = Math.min(0.05, Math.max(1e-4, dt));
      const cosY = Math.cos(yawENU);
      const sinY = Math.sin(yawENU);
      const halfL = 0.45 * this.length;
      const halfB = 0.45 * this.beam;

      const bow = waveField.sample(x + halfL * cosY, y + halfL * sinY, t).z;
      const stern = waveField.sample(x - halfL * cosY, y - halfL * sinY, t).z;
      const port = waveField.sample(x - halfB * sinY, y + halfB * cosY, t).z;
      const stbd = waveField.sample(x + halfB * sinY, y - halfB * cosY, t).z;

      const zTarget = 0.25 * (bow + stern + port + stbd);
      const pitchTarget = -Math.atan2(bow - stern, 2 * halfL);
      const rollTarget = Math.atan2(port - stbd, 2 * halfB);

      this.vz += (this.omegaZ * this.omegaZ * (zTarget - this.z) - 2 * this.zetaZ * this.omegaZ * this.vz) * h;
      this.z += this.vz * h;
      this.vRoll += (this.omegaRoll * this.omegaRoll * (rollTarget - this.roll) - 2 * this.zetaRoll * this.omegaRoll * this.vRoll) * h;
      this.roll += this.vRoll * h;
      this.vPitch += (this.omegaPitch * this.omegaPitch * (pitchTarget - this.pitch) - 2 * this.zetaPitch * this.omegaPitch * this.vPitch) * h;
      this.pitch += this.vPitch * h;

      return { z: this.z, roll: this.roll, pitch: this.pitch };
    }
  }

  /**
   * 6-DOF-like UUV / Submarine wave-current coupled solver:
   * - Horizontal propulsion + quadratic drag relative to 3D wave orbital velocity
   * - Depth autopilot + vertical wave acceleration / orbital heave excitation (decays as e^(k*z))
   * - Metacentric restoring roll/pitch + wave-slope / shear excitation
   */
  class UUVWaveCoupler {
    constructor(opts = {}) {
      this.length = opts.length ?? 2.5;
      this.beam = opts.beam ?? 0.55;
      this.mass = opts.mass ?? 48.0;
      this.east = opts.east ?? 0;
      this.north = opts.north ?? 0;
      this.heading = opts.heading ?? 0.4;
      this.u = opts.u ?? 0.8;
      this.v = 0;
      this.r = 0;
      this.z = -(opts.depth ?? 2.0);
      this.vz = 0;
      this.roll = 0;
      this.vRoll = 0;
      this.pitch = 0;
      this.vPitch = 0;
      this.lastProbes = [];
      this.lastWaveForce = { fx: 0, fy: 0, fz: 0, atten: 1 };
    }

    step(waveField, t, dt, cmd = { force: 12, rudder: 0, targetDepth: 2.0 }) {
      const h = Math.min(0.05, Math.max(1e-4, dt));
      const yawENU = Math.PI * 0.5 - this.heading;
      const cosY = Math.cos(yawENU);
      const sinY = Math.sin(yawENU);
      const targetZ = -Math.max(0, cmd.targetDepth ?? 2.0);

      // Sample 3D wave field at vehicle depth (e^(k*z) decay)
      const w3 = waveField.sample3D(this.east, this.north, Math.min(0, this.z), t);

      // Wave orbital velocity in body frame
      const uWave = w3.vx * cosY + w3.vy * sinY;
      const vWave = -w3.vx * sinY + w3.vy * cosY;
      const uRel = this.u - uWave;
      const vRel = this.v - vWave;

      // Froude-Krylov + added-mass horizontal wave acceleration force
      const axBody = w3.ax * cosY + w3.ay * sinY;
      const ayBody = -w3.ax * sinY + w3.ay * cosY;
      const fkFx = 1.35 * this.mass * axBody;
      const fkFy = 1.65 * this.mass * ayBody;

      const dragX = -14.0 * uRel * Math.abs(uRel) - 4.0 * uRel;
      const dragY = -55.0 * vRel * Math.abs(vRel) - 18.0 * vRel;
      const thrust = cmd.force;
      const rudder = cmd.rudder || 0;

      this.u += ((thrust + dragX + fkFx) / (this.mass * 1.15)) * h;
      this.v += ((dragY + fkFy - 12.0 * this.u * rudder) / (this.mass * 1.65)) * h;
      const targetR = -0.95 * rudder * Math.min(1.5, Math.abs(this.u));
      this.r += ((targetR - this.r) * 3.2) * h;

      this.heading += this.r * h;
      const sinH = Math.sin(this.heading);
      const cosH = Math.cos(this.heading);
      this.east += (this.u * sinH + this.v * cosH) * h;
      this.north += (this.u * cosH - this.v * sinH) * h;

      // Vertical depth controller + underwater wave heave (decays naturally with depth)
      const fkFz = 1.45 * this.mass * w3.az;
      const depthGain = this.z >= -0.05 ? 3.8 : 2.6;
      const zErr = targetZ - this.z;
      const azCtrl = depthGain * depthGain * zErr - 2 * 0.72 * depthGain * this.vz;
      const azTotal = azCtrl + (fkFz - 22.0 * (this.vz - w3.vz)) / (this.mass * 1.5);
      this.vz += azTotal * h;
      this.z += this.vz * h;
      if (this.z > w3.z + 0.15) {
        this.z = w3.z + 0.15;
        this.vz = Math.min(0, this.vz);
      }

      // Pitch & Roll: metacentric restoring + dive trim + attenuated wave slope
      const slopeBodyX = w3.dzdx * cosY + w3.dzdy * sinY;
      const slopeBodyY = -w3.dzdx * sinY + w3.dzdy * cosY;
      const diveTrim = Math.max(-0.35, Math.min(0.35, -0.22 * this.vz));
      const pitchTarget = diveTrim - Math.atan(slopeBodyX) * 0.85;
      const rollTarget = Math.atan(slopeBodyY) * 0.85;

      this.vRoll += (9.0 * (rollTarget - this.roll) - 2 * 0.35 * 3.0 * this.vRoll) * h;
      this.roll += this.vRoll * h;
      this.vPitch += (10.5 * (pitchTarget - this.pitch) - 2 * 0.45 * 3.2 * this.vPitch) * h;
      this.pitch += this.vPitch * h;

      // Keep surface probe markers at the water surface directly above UUV
      this.lastProbes = [
        { x: this.east, y: this.north, z: w3.z }
      ];
      this.lastWaveForce = { fx: fkFx, fy: fkFy, fz: fkFz, atten: w3.attenMean };

      return {
        east: this.east,
        north: this.north,
        z: this.z,
        yaw: Math.PI * 0.5 - this.heading,
        pitch: this.pitch,
        roll: this.roll
      };
    }
  }

  /**
   * Wind + Wave coupled sailboat solver:
   * - Apparent wind (true wind minus boat velocity) -> aerodynamic sail lift & drag
   * - Keel lateral resistance + rudder steering + wave-slope horizontal forces
   * - 5-point Gerstner wave sampling + aerodynamic wind-heeling torque -> heave, roll, pitch
   */
  class SailboatWaveCoupler {
    constructor(opts = {}) {
      this.length = opts.length ?? 5.0;
      this.beam = opts.beam ?? 1.6;
      this.mass = opts.mass ?? 280.0;
      this.sailArea = opts.sailArea ?? 11.5;
      this.east = opts.east ?? 0;
      this.north = opts.north ?? 0;
      this.heading = opts.heading ?? 0.5;
      this.u = opts.u ?? 0.8;
      this.v = 0;
      this.r = 0;
      this.z = 0;
      this.vz = 0;
      this.roll = 0;
      this.vRoll = 0;
      this.pitch = 0;
      this.vPitch = 0;
      this.lastProbes = [];
      this.lastWaveForce = { fx: 0, fy: 0, fz: 0, windDrive: 0, windHeelDeg: 0, appWind: 0, atten: 1 };
    }

    step(waveField, t, dt, cmd = {}) {
      const h = Math.min(0.05, Math.max(1e-4, dt));
      const yawENU = Math.PI * 0.5 - this.heading;
      const cosY = Math.cos(yawENU);
      const sinY = Math.sin(yawENU);

      // 1. 5-point waterline sampling on Gerstner wave field
      const halfL = 0.45 * this.length;
      const halfB = 0.45 * this.beam;
      const localProbes = [
        { name: 'bow', lx: halfL, ly: 0 },
        { name: 'stern', lx: -halfL, ly: 0 },
        { name: 'port', lx: 0, ly: halfB },
        { name: 'starboard', lx: 0, ly: -halfB },
        { name: 'mid', lx: 0, ly: 0 }
      ];
      const samples = {};
      this.lastProbes = [];
      for (let i = 0; i < localProbes.length; i++) {
        const p = localProbes[i];
        const wx = this.east + p.lx * cosY - p.ly * sinY;
        const wy = this.north + p.lx * sinY + p.ly * cosY;
        const s = waveField.sample(wx, wy, t);
        samples[p.name] = s;
        this.lastProbes.push({ name: p.name, x: wx, y: wy, z: s.z });
      }

      // 2. Apparent wind aerodynamics
      const windSpeed = cmd.windSpeed ?? 7.5;
      const windDirRad = ((cmd.windDirDeg ?? 60) * Math.PI) / 180;
      // True wind blowing TOWARDS windDirRad in ENU
      const twx = windSpeed * Math.cos(windDirRad);
      const twy = windSpeed * Math.sin(windDirRad);
      // Boat velocity in ENU
      const bvx = this.u * cosY - this.v * sinY;
      const bvy = this.u * sinY + this.v * cosY;
      // Apparent wind in ENU, then in boat body frame (+x forward, +y port)
      const awx = twx - bvx;
      const awy = twy - bvy;
      const appWindSpeed = Math.hypot(awx, awy);
      const awBodyX = awx * cosY + awy * sinY;
      const awBodyY = -awx * sinY + awy * cosY;
      // Direction wind is coming FROM in body frame
      const appFromAngle = Math.atan2(-awBodyY, -awBodyX);
      const sailTrim = cmd.sailTrimRad ?? (Math.sign(appFromAngle || 1) * 0.35);
      const aoa = Math.atan2(Math.sin(appFromAngle - sailTrim), Math.cos(appFromAngle - sailTrim));

      const rhoAir = 1.225;
      const qAir = 0.5 * rhoAir * this.sailArea * appWindSpeed * appWindSpeed;
      const cl = 1.35 * Math.sin(2 * aoa);
      const cd = 0.10 + 1.15 * Math.sin(aoa) * Math.sin(aoa);
      // Wind blows in direction (awBodyX, awBodyY); lift is perpendicular toward leeward
      const awDirX = appWindSpeed > 1e-4 ? awBodyX / appWindSpeed : 1;
      const awDirY = appWindSpeed > 1e-4 ? awBodyY / appWindSpeed : 0;
      const liftSign = aoa >= 0 ? -1 : 1;
      const liftDirX = -liftSign * awDirY;
      const liftDirY = liftSign * awDirX;

      const windFx = qAir * (cd * awDirX + cl * liftDirX);
      const windFy = qAir * (cd * awDirY + cl * liftDirY);

      // 3. Wave-slope horizontal coupling + hull/keel hydrodynamics
      const mid = samples.mid;
      const slopeBodyX = mid.dzdx * cosY + mid.dzdy * sinY;
      const slopeBodyY = -mid.dzdx * sinY + mid.dzdy * cosY;
      const waveFx = -0.25 * this.mass * G * slopeBodyX;
      const waveFy = -0.25 * this.mass * G * slopeBodyY;

      const auxThrust = cmd.force ?? 0;
      const rudder = cmd.rudder ?? 0;
      const dragX = -22.0 * this.u * Math.abs(this.u) - 12.0 * this.u;
      const dragY = -280.0 * this.v * Math.abs(this.v) - 160.0 * this.v;
      const rudderN = 45.0 * this.u * Math.abs(this.u) * rudder;
      const weatherHelmN = -0.18 * windFy;
      const yawDamp = -140.0 * this.r * Math.abs(this.r) - 65.0 * this.r;

      this.u += ((windFx + auxThrust + waveFx + dragX) / (this.mass * 1.12)) * h;
      this.v += ((windFy + waveFy + dragY) / (this.mass * 1.85)) * h;
      this.r += ((rudderN + weatherHelmN + yawDamp) / (this.mass * 1.4)) * h;

      this.heading += this.r * h;
      const sinH = Math.sin(this.heading);
      const cosH = Math.cos(this.heading);
      this.east += (this.u * sinH + this.v * cosH) * h;
      this.north += (this.u * cosH - this.v * sinH) * h;

      // 4. Vertical heave/roll/pitch = 5-point wave target + wind heeling angle
      const zTarget = 0.25 * (samples.bow.z + samples.stern.z + samples.port.z + samples.starboard.z);
      const pitchTarget = -Math.atan2(samples.bow.z - samples.stern.z, 2 * halfL);
      const waveRollTarget = Math.atan2(samples.port.z - samples.starboard.z, 2 * halfB);
      // Aerodynamic heel: lateral wind force * mast CE lever / hydrostatic GM righting stiffness
      const windHeelRad = Math.max(-0.48, Math.min(0.48, -windFy / (this.mass * G * 0.48)));
      const rollTarget = waveRollTarget + windHeelRad;

      const az = 2.8 * 2.8 * (zTarget - this.z) - 2 * 0.45 * 2.8 * this.vz;
      this.vz += az * h;
      this.z += this.vz * h;

      const aRoll = 2.2 * 2.2 * (rollTarget - this.roll) - 2 * 0.28 * 2.2 * this.vRoll;
      this.vRoll += aRoll * h;
      this.roll += this.vRoll * h;

      const aPitch = 2.5 * 2.5 * (pitchTarget - this.pitch) - 2 * 0.36 * 2.5 * this.vPitch;
      this.vPitch += aPitch * h;
      this.pitch += this.vPitch * h;

      this.lastWaveForce = {
        fx: windFx + waveFx,
        fy: windFy + waveFy,
        fz: this.mass * az,
        windDrive: windFx,
        windHeelDeg: (windHeelRad * 180) / Math.PI,
        appWind: appWindSpeed,
        atten: 1
      };

      return {
        east: this.east,
        north: this.north,
        z: this.z,
        yaw: Math.PI * 0.5 - this.heading,
        pitch: this.pitch,
        roll: this.roll,
        sailSide: liftSign
      };
    }
  }

  global.WaveDynamics = {
    MAX_WAVES,
    WaveField,
    VesselWaveCoupler,
    UUVWaveCoupler,
    SailboatWaveCoupler,
    VerticalWaveFollower
  };
})(window);
