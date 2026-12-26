// Two steerable nozzles on the launch. Distances here use the unscaled 10.8 m hull.
// Only fresh water follows a nozzle. Once released, the parcels live in ENU space.
(function (global) {
  'use strict';
  global.createJetWash = function (T, scene, waveField) {
    const capacity = 1024;
    const geometry = new T.InstancedBufferGeometry();
    geometry.setAttribute('position', new T.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
    geometry.setIndex([0, 1, 2, 0, 2, 3]);
    function stream(name, size) {
      const a = new T.InstancedBufferAttribute(new Float32Array(capacity * size), size);
      geometry.setAttribute(name, a.setUsage(T.DynamicDrawUsage));
      return a;
    }
    const centers = stream('parcel', 3);
    const shapes = stream('plume', 4);
    const slopes = stream('slope', 2);
    const material = new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: T.DoubleSide,
      vertexShader: `
        attribute vec3 parcel;
        attribute vec4 plume;
        attribute vec2 slope;
        varying vec2 uvFoam;
        varying vec3 tint;
        void main() {
          // Airborne spray faces the eye. Surface foam lies on the wave tangent.
          vec4 eye = viewMatrix * vec4(parcel, 1.);
          vec2 xy = position.xy * plume.x;
          vec3 surface = mat3(viewMatrix) * vec3(xy, dot(xy, slope));
          eye.xyz += mix(vec3(xy, 0.), surface, plume.z);
          gl_Position = projectionMatrix * eye;
          uvFoam = position.xy;
          tint = vec3(plume.y * (1.-smoothstep(43., 85., -eye.z)), plume.z, plume.w);
        }`,
      fragmentShader: `
        varying vec2 uvFoam;
        varying vec3 tint;
        void main() {
          vec2 uv = uvFoam;
          float r2 = dot(uv, uv);
          if (r2 > 1.) discard;
          // Irregular, parcel-locked flecks avoid screen-space shimmer when paused.
          vec2 cell = floor(uv * (7.+tint.z*11.) + tint.z*52.);
          float grain = fract(52.982 * fract(dot(cell,vec2(.06711,.005837))));
          float soft = 1.-r2;
          float alpha = tint.x * soft * soft * (.6+.84*grain);
          vec3 color = mix(vec3(.81,.93,.98), vec3(.58,.83,.87), tint.y);
          gl_FragColor = vec4(color * (.86+.14*tint.z), alpha);
          #include <encodings_fragment>
        }`
    });
    const wash = new T.Mesh(geometry, material);
    wash.name = 'Twin waterjet wash';
    wash.frustumCulled = false;
    wash.renderOrder = 11;
    wash.visible = false;
    geometry.instanceCount = 0;
    scene.add(wash);

    // Dense active prefix in a reusable pool. Six outlets share a fixed flow
    // budget, including when the bucket splits the stream at neutral.
    const pool = Array.from({ length: capacity }, () => ({
      p: new T.Vector3(),
      v: new T.Vector3(),
      age: 0,
      life: 0,
      size: 0,
      foamAge: -1,
      tint: 0,
      mist: false,
      reverse: false,
      core: false,
      skip: 0,
      power: 0
    }));
    const outlets = [];
    for (const side of [-1, 1])
      for (const branch of [0, -1, 1]) {
        // A short-lived dense core carries the unbroken stream across the air gap.
        for (const core of [true, false]) outlets.push({ side, branch, core, carry: 0 });
      }
    const origin = new T.Vector3(),
      aim = new T.Vector3(),
      velocity = new T.Vector3();
    const prev = new T.Vector3(),
      previousRotation = new T.Quaternion(),
      rotation = new T.Quaternion();
    // Match WaveField.sample3D at z=0, preserving its operation order. Each
    // parcel needs the tangent and elevation, but no velocity or acceleration.
    const baseField = global.WaveDynamics?.WaveField?.prototype;
    const terms = [], surface = { z: 0, dzdx: 0, dzdy: 0 };
    let termCount = 0;
    function prepareSurface(time) {
      if (!baseField || waveField.sample !== baseField.sample ||
          waveField.sample3D !== baseField.sample3D || !Array.isArray(waveField.waves)) return false;
      // Weather changes can replace the entire spectrum between frames.
      termCount = 0;
      for (const w of waveField.waves) {
        if (w.amp <= 1e-6) continue;
        const a = terms[termCount] || (terms[termCount] = {});
        a.amp = w.amp;
        a.k = w.k;
        a.dx = w.dx;
        a.dy = w.dy;
        a.omegaT = w.omega * time;
        a.phase = w.phase;
        a.gradient = w.amp * w.k;
        termCount++;
      }
      return true;
    }
    function sampleSurface(x, y) {
      let z = 0, dx = 0, dy = 0;
      for (let i = 0; i < termCount; i++) {
        const w = terms[i];
        const phase = w.k * (w.dx * x + w.dy * y) - w.omegaT + w.phase;
        const slope = w.gradient * Math.cos(phase);
        z += w.amp * Math.sin(phase);
        dx += slope * w.dx;
        dy += slope * w.dy;
      }
      surface.z = z;
      surface.dzdx = dx;
      surface.dzdy = dy;
      return surface;
    }
    let live = 0,
      initialized = false,
      seed = 582207,
      previousScale;
    function random() {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    }
    function hide() {
      wash.visible = initialized = false;
      geometry.instanceCount = live = 0;
      for (const out of outlets) out.carry = 0;
    }
    function update(pivot, scale, steerRadians, bucket01, power01, time, dt) {
      if (!(dt > 0)) return;
      const h = Math.min(0.12, dt);
      const power = power01 < 0.025 ? 0 : Math.min(1, power01);
      const bucket = Math.min(1, Math.max(0, bucket01));
      const a = Math.max(-Math.PI / 6, Math.min(Math.PI / 6, steerRadians));
      const sin = Math.sin(a),
        cos = Math.cos(a);
      const angle = (1 - bucket) * 1.47,
        sy = Math.sin(angle),
        cy = Math.cos(angle);
      if (previousScale !== scale || prev.distanceToSquared(pivot.position) > 16) hide();
      if (!initialized) {
        prev.copy(pivot.position);
        previousRotation.copy(pivot.quaternion);
        previousScale = scale;
        initialized = true;
      }
      velocity.subVectors(pivot.position, prev).divideScalar(h).clampLength(0, 13);
      const speed = (6.1 + 10.6 * Math.sqrt(power)) * Math.sqrt(scale);
      for (const out of outlets) {
        const { side, branch, core } = out;
        const reverse = branch !== 0;
        const fraction = reverse ? bucket * 0.5 : 1 - bucket;
        if (!power || !fraction) {
          out.carry = 0;
          continue;
        }
        const rate = core ? 420 * Math.sqrt(fraction) : (128 + 196 * Math.sqrt(power)) * fraction;
        out.carry += rate * h;
        // The model's origin is 0.25 m below the pivot. The bucket pivots
        // around local Y; positive jet yaw sends the aft stream to starboard.
        if (reverse) {
          origin.set(-5.77 - 0.26 * cy - 0.407 * sy, 0.74 * side + 0.38 * branch, 0.15 + 0.26 * sy - 0.407 * cy);
          aim.set(0.78, 0.58 * branch - 0.6 * sin, -0.37);
        } else {
          origin.set(-5.77 - 0.29 * cos, 0.74 * side - 0.29 * sin, 0.1);
          aim.set(-cos, -sin, -0.045);
        }
        while (out.carry >= 1) {
          out.carry--;
          if (live === capacity) continue;
          const f = pool[live++];
          const lag = out.carry / rate;
          const alpha = 1 - lag / h;
          rotation.copy(previousRotation).slerp(pivot.quaternion, alpha);
          const phi = random() * Math.PI * 2,
            spread = Math.sqrt(random());
          const radius = (reverse ? 0.063 : 0.122) * spread * (core ? 0.36 : 1);
          const lateral = Math.cos(phi) * radius,
            vertical = Math.sin(phi) * radius;
          f.p.set(reverse ? 0 : -lateral * sin, reverse ? lateral : lateral * cos, vertical);
          f.p.add(origin).multiplyScalar(scale).applyQuaternion(rotation);
          f.p.addScaledVector(prev, 1 - alpha).addScaledVector(pivot.position, alpha);
          f.core = core;
          f.mist = !core && random() < 0.24;
          const scatter = core ? 0.024 : f.mist ? 0.18 : 0.057;
          f.v.copy(aim);
          f.v.y += (random() - 0.5) * scatter * 2;
          f.v.z += (random() - 0.45) * scatter * 2;
          f.v
            .multiplyScalar(speed * (core ? 0.98 + 0.04 * random() : 0.84 + 0.24 * random()))
            .applyQuaternion(rotation)
            .add(velocity);
          f.age = 0;
          f.skip = h - lag;
          f.foamAge = -1;
          f.reverse = reverse;
          f.power = power;
          f.tint = random();
          f.life = f.mist ? 0.25 + 0.32 * random() : (0.75 + 0.76 * random()) * (reverse ? 0.73 : 1);
          f.size = scale * (f.mist ? 0.012 + 0.044 * random() : 0.105 + 0.107 * random()) * (reverse ? 0.84 : 1);
          if (core) {
            f.life = (reverse ? 0.091 : 0.144) * Math.sqrt(scale);
            f.size = scale * (reverse ? 0.108 : 0.148);
          }
        }
      }
      prev.copy(pivot.position);
      previousRotation.copy(pivot.quaternion);
      const local = live > 0 && prepareSurface(time);
      for (let i = 0; i < live; ) {
        const f = pool[i],
          p = f.p,
          v = f.v;
        const step = h - f.skip;
        f.skip = 0;
        f.age += step;
        if (f.age >= f.life) {
          pool[i] = pool[--live];
          pool[live] = f;
          continue;
        }
        if (f.foamAge < 0) {
          p.addScaledVector(v, step);
          p.z -= 4.905 * step * step;
          v.z -= 9.81 * step;
        } else {
          // Exponential drag lets a turned or stopped boat leave its wash behind.
          const drag = f.reverse ? 3.9 : 3.1;
          const decay = Math.exp(-drag * step);
          p.x += (v.x * (1 - decay)) / drag;
          p.y += (v.y * (1 - decay)) / drag;
          v.x *= decay;
          v.y *= decay;
          f.foamAge += step;
        }
        const sea = local ? sampleSurface(p.x, p.y) : waveField.sample(p.x, p.y, time);
        if (f.foamAge < 0 && p.z <= sea.z) {
          // The submerged reverse ports aerate both sides of the transom.
          f.foamAge = 0;
          const scatter = (f.core ? 0.35 : 2.2) * scale;
          v.x = 0.67 * v.x + (random() - 0.5) * scatter;
          v.y = 0.67 * v.y + (random() - 0.5) * scatter;
          v.z = f.mist ? (0.5 + 1.68 * random()) * Math.sqrt(scale) : 0;
        }
        let flat = 0,
          radius = f.size,
          opacity = f.mist ? 0.82 : 0.55;
        if (f.foamAge >= 0) {
          const t = f.foamAge;
          const rise = f.mist ? Math.max(0, v.z * t - 4.905 * t * t) : 0;
          p.z = sea.z + 0.018 * scale + rise;
          flat = f.mist ? 0 : Math.min(0.96, 0.22 + 4 * t);
          radius *= f.mist ? 1.12 : 1 + 1.86 * Math.sqrt(t);
          opacity *= f.mist ? 1 : 0.78 / (1 + 3 * t);
        }
        const fade = f.age / f.life;
        if (f.core) {
          opacity = 0.33 * Math.sqrt(f.power);
          radius = f.size * (1 + 0.34 * fade);
        }
        centers.setXYZ(i, p.x, p.y, p.z);
        slopes.setXY(i, sea.dzdx || 0, sea.dzdy || 0);
        shapes.setXYZW(i, radius, opacity * (1 - fade * fade) * (0.5 + 0.5 * f.power), flat, f.tint);
        i++;
      }
      geometry.instanceCount = live;
      wash.visible = live > 0;
      if (live) centers.needsUpdate = slopes.needsUpdate = shapes.needsUpdate = true;
    }
    return { update, hide };
  };
})(window);
