// Twin waterjets on the 10.8 m launch. This is a manoeuvring approximation,
// not a calibrated pump or reverse-bucket map. Angles are radians, time is s.
// Body axes in the existing MMG solver are forward, starboard, yaw to starboard.
(function (global) {
  'use strict';

  const maxAngle = Math.PI / 6;
  const angleRate = Math.PI / 3; // centre to full lock in 0.5 s
  const bucketRate = 1.25; // full travel in 0.8 s
  const reverseEfficiency = 0.58;
  const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
  const approach = (x, target, step) => x + clamp(target - x, -step, step);
  const finite = x => Number.isFinite(x) ? x : 0;
  const unpoweredHull = { force: 0, rudder: 0, allowAstern: true };

  class WaterjetControl {
    constructor() {
      this.reset();
    }

    reset() {
      this.angle = this.bucket = this.flow = this.pump = 0;
      this.fx = this.fy = this.n = 0;
    }

    // Keep the ordinary LaunchDrive / VesselWaveCoupler for automatic commands.
    // Higher-priority planar callbacks are dispatched by the base step as usual.
    createBoat(Base, options) {
      this.reset();
      const control = this;
      return new (class JetLaunch extends Base {
        step(field, t, dt, command) {
          const before = this.heading;
          const pose = super.step(field, t, dt, command);
          if (command?.planar || !command?.waterjet) {
            const h = clamp(dt, 1e-4, .05);
            // The chart sets r to zero even during a turn. Derive the
            // actual yaw rate from the wrapped change of heading instead.
            const d = this.heading - before;
            const r = Math.atan2(Math.sin(d), Math.cos(d)) / h;
            const driven = command?.planar || !command?.force;
            const display = driven ? {
              // Effective throttle to balance the MMG quadratic hull drag.
              force: 1.62 * this.u * Math.abs(this.u),
              rudder: Math.atan2(r * this.length * .5, Math.max(.2, Math.abs(this.u))),
              allowAstern: !!command?.allowAstern
            } : { force: command.force, rudder: command.rudder, allowAstern: command.allowAstern };
            control.update(h, display);
            control.fx = control.fy = control.n = 0;
          }
          return pose;
        }

        _stepMMG(command, wave, h) {
          if (command.waterjet) control.step(this, h, command, wave);
          else super._stepMMG(command, wave, h);
        }
      })(options);
    }

    // Can also animate the actuators without modifying a boat. The incoming
    // force already includes the offshore gain from the launch controls.
    update(h, command) {
      if (!(h > 0)) return;
      const force = finite(command.force);
      const angle = clamp(finite(command.rudder), -maxAngle, maxAngle);
      const bucket = force < 0 ? 1 : clamp(finite(command.bucket), 0, 1);
      this.angle = approach(this.angle, angle, angleRate * h);
      this.bucket = approach(this.bucket, bucket, bucketRate * h);

      // Negative slider commands used to specify net reverse thrust. Compensate
      // for bucket losses and inhibit an unintended forward kick when shifting.
      const rated = command.allowAstern ? 45 : 45 * 3.5;
      const requested = force < 0 ? -force / reverseEfficiency : force;
      const interlocked = (bucket - 0.5) * (this.bucket - 0.5) <= 0 && this.bucket !== bucket;
      const demand = interlocked ? 0 : Math.min(requested, rated);
      this.pump += (demand - this.pump) * (1 - Math.exp(-h / 0.19));
      if (this.pump < 1e-6) this.pump = 0;
      this.flow = Math.sqrt(this.pump / rated);
    }

    // Supply the instantaneous wave load from createBoat(). The optional
    // planar-callback path has only the last completed wave sample available.
    step(boat, h, command, wave = boat.lastWaveForce) {
      if (!(h > 0)) return;
      this.update(h, command);
      const scale = boat.mass / 30.51; // match the MMG control force scale
      const pump = this.pump * scale;
      const gate = 1 - 2 * this.bucket;
      const longitudinal = gate > 0 ? gate : gate * reverseEfficiency;
      this.fx = pump * longitudinal * Math.cos(this.angle);
      // Split discharge retains side force at neutral. A starboard jet pushes
      // the transom to port. The two equal longitudinal thrust moments cancel.
      this.fy = -pump * (1 - 0.4 * this.bucket) * Math.sin(this.angle);
      this.n = -(boat.length / 2) * this.fy;
      // Legacy negative throttle outside the marina is brake-only. Explicit
      // bucket position with positive throttle still permits intentional reverse.
      if (command.force < 0 && !command.allowAstern) {
        this.fx = clamp(-160 * scale * boat.u, -Math.abs(this.fx), Math.abs(this.fx));
      }

      // Add jet loads once, at the same point as wave loads. Zero rudder avoids
      // a second speed-squared turning force. Keep the existing RK4 integration,
      // added mass, sway/yaw coupling and dissipative reverse damping.
      const load = {
        fx: (wave?.fx ?? 0) + this.fx,
        fy: (wave?.fy ?? 0) + this.fy,
        n: (wave?.n ?? 0) + this.n
      };
      global.WaveDynamics.VesselWaveCoupler.prototype._stepMMG.call(boat, unpoweredHull, load, h);
    }
  }

  global.createWaterjetControl = () => new WaterjetControl();
})(window);
