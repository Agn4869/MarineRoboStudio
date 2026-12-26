// Three synchronised, steerable 40 hp outboards for the 6.5 m launch. The MMG body axes
// are forward, starboard and clockwise yaw. Angles in radians, time in s.
(function (global) {
  'use strict';

  const maxAngle = Math.PI / 6;
  const servoSpeed = Math.PI / 3;
  const ratedPower = 40 * 745.7; // W per engine
  const transomOffsets = [-.655, 0, .655];
  const maxRPM = 2600;
  const propRadius = .145;
  const radPerRPM = Math.PI / 30;
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const unpowered = { force: 0, rudder: 0, allowAstern: true };
  // Approximate open-water coefficients. No measured motor/propeller map
  // is implied. F = Kt * rho * D^4 * n|n|, with n in revolutions per second.
  function thrustPerRPM2(direction) {
    return (direction < 0 ? .092 : .13) * 1025 * (2 * propRadius) ** 4 / 3600;
  }

  class OutboardDrive {
    constructor() {
      this.reset();
    }

    reset() {
      this.angle = this.propAngle = this.rpm = this.flow = this.gear = 0;
      this.immersion = 1;
      this.fx = this.fy = this.n = 0;
      this.shaftThrust = [0, 0, 0];
    }

    // Track the leg and shaft in every mode. The raw force is the same
    // reference-vessel control input as in VesselWaveCoupler._mmgDerivative.
    update(boat, h, force = 0, rudder = 0, automatic = false) {
      const target = clamp(rudder, -maxAngle, maxAngle);
      this.angle += clamp(target - this.angle, -servoSpeed * h, servoSpeed * h);
      const request = clamp(force, -20, 45);
      const direction = Math.sign(request);
      // Disengage the clutch before changing gear. The propeller coasts down
      // while the clutch is open, without applying an old-gear impulse.
      const changing = direction * this.rpm < 0 && Math.abs(this.rpm) > 35;
      this.gear = changing ? 0 : direction;
      // In manual mode the lever acts on each engine. In automatic mode
      // only the display shaft rate is derived from the total requested force.
      const demand = Math.abs(request) * (automatic ? boat.mass / (30.51 * transomOffsets.length) : 1100 / 30.51);
      const desired = this.gear * Math.min(maxRPM, Math.sqrt(demand / thrustPerRPM2(this.gear)));
      const old = this.rpm;
      const tau = this.gear ? .26 : .105;
      this.rpm += (desired - old) * (1 - Math.exp(-h / tau));
      if (!this.gear && Math.abs(this.rpm) < 1) this.rpm = 0;
      this.propAngle += (old + this.rpm) * .5 * h * radPerRPM;
      this.flow = this.gear ? Math.abs(this.rpm) / maxRPM : 0;
    }

    // The propeller and lower unit turn together. Reversing the shaft reverses
    // the complete thrust vector, including the moment about the hull centre.
    forces(boat, tilt01 = 0) {
      // Approximate the wetted disc fraction against the local design
      // waterline. Dimensions match the pivot and gear case on the model.
      const tilt = clamp(tilt01, 0, 1) * 1.16;
      const ct = Math.cos(tilt), st = Math.sin(tilt);
      const depth = .78 * ct - .405 * st - .49;
      const d = clamp(depth / (propRadius * ct), -1, 1);
      this.immersion = .5 + (Math.asin(d) + d * Math.sqrt(1 - d*d)) / Math.PI;
      this.flow *= this.immersion;
      const c = Math.cos(this.angle) * ct, s = Math.sin(this.angle);
      const arm = boat.length * .5 + .166;
      const staticThrust = thrustPerRPM2(this.gear) * this.rpm * this.rpm;
      this.fx = this.fy = this.n = 0;
      for (let i = 0; i < transomOffsets.length; i++) {
        const y = transomOffsets[i];
        const axialSpeed = (boat.u - y * boat.r) * c - (boat.v - arm * boat.r) * s;
        const powerLimit = ratedPower * .5 / Math.max(.1, this.gear * axialSpeed);
        const thrust = this.gear * this.immersion * Math.min(staticThrust, powerLimit);
        this.shaftThrust[i] = thrust;
        this.fx += thrust * c;
        this.fy -= thrust * s;
        this.n += thrust * (arm * s - y * c);
      }
    }

    // This subclass is local to the outboard launch. Existing MMG commands
    // and externally supplied planar callbacks still pass through unchanged.
    createBoat(Base, options) {
      this.reset();
      const drive = this;
      return new (class OutboardLaunch extends Base {
        step(field, t, dt, command = { force: 18, rudder: 0 }) {
          const heading = this.heading;
          const pose = super.step(field, t, dt, command);
          if (command.planar || !command.outboard) {
            drive.immersion = 1;
            const h = clamp(dt, .0001, .05);
            // Chart and formation controllers supply motion instead of throttle.
            // Use actual speed and wrapped yaw rate solely to animate the engine.
            if (command.planar) {
              const d = this.heading - heading;
              const yaw = Math.atan2(Math.sin(d), Math.cos(d)) / h;
              const angle = Math.atan2(yaw * this.length * .5, Math.max(.15, Math.abs(this.u)));
              drive.update(this, h, 1.62 * this.u * Math.abs(this.u), this.u < 0 ? -angle : angle, true);
            } else {
              drive.update(this, h, command.force, command.rudder, true);
            }
            drive.fx = drive.fy = drive.n = 0;
            drive.shaftThrust.fill(0);
          }
          return pose;
        }

        _stepMMG(command, wave, h) {
          if (!command.outboard) return super._stepMMG(command, wave, h);
          drive.update(this, h, command.force, command.rudder);
          drive.forces(this, command.tilt01);
          // Include all three wave loads exactly once and leave RK4, drag and
          // added mass to the base solver. A steered leg needs no extra rudder.
          super._stepMMG(unpowered, {
            fx: wave.fx + drive.fx,
            fy: wave.fy + drive.fy,
            n: wave.n + drive.n
          }, h);
        }
      })(options);
    }
  }

  global.createOutboardDrive = () => new OutboardDrive();
})(window);
