// A single drifting foam ribbon. Each row records a stern crossing in world
// coordinates. Only the surface height and the breaking waves move afterwards.
(function (global) {
  'use strict';

  global.createWakeTrack = function (T, scene, field, noiseTile, common) {
    const rows = 96, columns = 43, interval = 0.11;
    const waves = common?.uWaveData1 ? common : field.constructor.createUniforms();
    const uniforms = {
      uWaveData1: waves.uWaveData1, uWaveData2: waves.uWaveData2,
      air: common?.air || { value: new T.Vector4(0, 0, 0, 0) },
      sunlight: common?.sunlight || { value: new T.Vector3(0.55, -0.38, 0.74).normalize() },
      noiseTile: { value: noiseTile },
      seconds: { value: 0 }, startTime: { value: 0 }, distanceRun: { value: 0 },
      scaleM: { value: 1 }, triple: { value: 0 }
    };

    // Duplicate the index strip so the draw range can span the ring wrap.
    // No shifting history or rebuilding geometry each frame.
    const geometry = new T.BufferGeometry();
    const stride = 10, rowSize = columns * stride;
    const data = new T.InterleavedBuffer(new Float32Array(rows * rowSize), stride).setUsage(T.DynamicDrawUsage);
    geometry.setAttribute('position', new T.InterleavedBufferAttribute(data, 3, 0));
    geometry.setAttribute('station', new T.InterleavedBufferAttribute(data, 4, 3));
    geometry.setAttribute('profile', new T.InterleavedBufferAttribute(data, 3, 7));
    const rowIndices = 6 * (columns - 1);
    const index = new Uint16Array(2 * rows * rowIndices);
    for (let i = 0; i < rows; ++i) {
      for (let j = 0; j < columns - 1; ++j) {
        const a = i * columns + j, b = (i + 1) % rows * columns + j;
        index.set([a, b, a + 1, b, b + 1, a + 1], i * rowIndices + j * 6);
      }
    }
    index.set(index.subarray(0, rows * rowIndices), rows * rowIndices);
    geometry.setIndex(new T.BufferAttribute(index, 1));
    const material = new T.ShaderMaterial({
      uniforms, transparent: true, depthWrite: false, side: T.DoubleSide,
      extensions: { derivatives: true },
      vertexShader: `
        uniform vec4 uWaveData1[6], uWaveData2[6], air;
        uniform float seconds, startTime, distanceRun, scaleM, triple;
        attribute vec4 station; // left vector, distance travelled, strength
        attribute vec3 profile; // transverse coordinate, signed curvature, propulsion
        varying vec3 world;
        varying vec4 track;
        varying vec3 life;

        float bell(float x) { return exp(-x*x); }
        void main() {
          float age = max(0., seconds-position.z);
          float run = max(0., (distanceRun-station.z)/scaleM);
          float strength = station.w * (1.-smoothstep(2.05,10.1,age))
                         * (1.-smoothstep(38.,77.,run))
                         * smoothstep(0.,.31,position.z-startTime);
          float ridge = mix(1.61,1.03,triple) + .233*run;
          float span = ridge + 1.08 + .099*run;
          float y = profile.x * span;
          // Compress the inside of a turn before the transverse lines cross.
          float bend = max(0., y*scaleM*profile.y);
          float offset = y / sqrt(1.+bend*bend*1.22);
          vec2 p = position.xy + station.xy * (offset*scaleM);
          float dist = length(cameraPosition.xy-p);
          float atten = 1.-smoothstep(160.,260.,dist);
          float z = 0.;
          for (int i=0; i<6; ++i) {
            vec4 a = uWaveData1[i], b = uWaveData2[i];
            z += a.z * sin(a.w*dot(a.xy,p)-b.x*seconds+b.z);
          }

          // Keep the two troughs between the central boil and rolling shoulders.
          float s = station.z/scaleM;
          float curl = sin(.82*s+1.3*y-1.92*seconds) + .54*sin(2.7*s-3.3*y-3.7*seconds);
          float edge = (abs(y)-ridge)/(.31+.039*run);
          float core = bell(y/(.86+.064*run));
          float lift = (.22+.061*curl)*bell(edge+.21*curl)
                     + (.155+.078*curl)*core*profile.z - .043*bell(edge+1.69);
          float roll = smoothstep(.04,1.8,run) * strength * scaleM;
          world = vec3(p, z*atten + .008 + lift*roll);
          vec4 eye = viewMatrix * vec4(world, 1.);
          gl_Position = projectionMatrix * eye;
          float mist = air.z*length(eye.xyz);
          life = vec3(strength * exp(-mist*mist) * (1.-smoothstep(76.,142.,dist)), profile.xz);
          track = vec4(y,run,s,ridge);
        }`,
      fragmentShader: `
        uniform sampler2D noiseTile;
        uniform float seconds, triple;
        uniform vec3 sunlight;
        uniform vec4 air;
        varying vec3 world;
        varying vec4 track;
        varying vec3 life;
        float bell(float x) { return exp(-x*x); }

        void main() {
          // Arc-length coordinates keep patches of froth attached to their
          // original stretch of water even after the boat changes heading.
          float run = track.y, y = track.x;
          vec2 p = vec2(track.z,y);
          vec2 eddy = texture2D(noiseTile,p*vec2(.008,.016)+vec2(.008,-.003)*seconds).rg-.5;
          vec2 large = texture2D(noiseTile,p*vec2(.026,.047)+vec2(.022,-.006)*seconds+.036*eddy).rg-.5;
          vec2 mid = texture2D(noiseTile,p*vec2(.071,.142)+vec2(.051,.014)*seconds+.042*large).gr-.5;
          vec3 fizz = texture2D(noiseTile,p*vec2(.31,.55)+vec2(.084,-.034)*seconds+.064*mid).rgb-.5;
          vec2 fleck = texture2D(noiseTile,p*.086+.042*mid+vec2(.048,.013)*seconds).ba-.5;
          float chop = .79*large.x + .51*mid.y + .24*fizz.r;
          float grit = .53*mid.x + .42*fizz.g + .43*fleck.x + .28*fleck.y;
          float across = abs(y+(.09+.033*run)*chop+.036*run*eddy.y);

          // Three propellers on 0.65 m centres, or two jets 1.48 m apart.
          // Individual streams aerate, broaden and eventually coalesce.
          float opening = mix(.68,.34,triple);
          float fresh = smoothstep(opening,opening+mix(.86,.41,triple),run);
          float merge = smoothstep(.9,mix(6.5,4.,triple),run);
          float gap = mix(.74,.65,triple) * (1.-.39*merge);
          float nozzle = abs(across-gap);
          if (triple>.5) nozzle = min(nozzle,across);
          float jets = bell(nozzle/(.105+.105*run));
          float core = bell(across/(mix(.92,.84,triple)+.06*run));
          float boil = mix(jets*life.z,core*(.36+.64*life.z),merge) * fresh;
          float edge = (across-track.w+chop*(.26+.043*run)+eddy.x*(.19+.037*run))/(.29+.038*run);
          float rim = bell(edge+.04) + (.34+.49*eddy.y)*bell((edge-1.36)*1.94);
          float start = smoothstep(0.,.73,run);
          float wing = rim * start * (1.-smoothstep(12.,49.,run));
          float trench = bell((edge+1.48)*.88) * (1.-core) * smoothstep(.54,3.7,run);
          float foam = max(boil,wing*.85) * (.94+.77*large.y+.54*chop+.87*grit+.58*eddy.x);
          float lace = smoothstep(.27,.99,foam + .55*grit + .17*chop);
          float aeration = min(1.,boil+wing);
          float white = clamp(foam*.45 + lace*.78*smoothstep(.015,.46,aeration),0.,1.);
          float churn = min(1.,(aeration+.15*trench)*1.52);
          float ink = (.68*trench+.54*churn)*(1.-white);
          float opacity = life.x * (white+ink) * (1.-smoothstep(.81,1.,abs(life.y)));
          vec3 n = normalize(cross(dFdx(world), dFdy(world)));
          n *= n.z<0. ? -1. : 1.;
          float light = max(0., dot(n,sunlight));
          vec3 bubbles = vec3(.87,.96,1.) * (.56+.42*light+.19*chop+.24*grit+.14*eddy.y);
          vec3 water = mix(vec3(.009,.064,.093),vec3(.08,.37,.42),churn);
          vec3 color = mix(water,bubbles,white/max(.001,white+ink));
          color *= mix(vec3(1.), vec3(.48,.61,.7),air.x);
          gl_FragColor = vec4(color,opacity);
          #include <encodings_fragment>
        }`
    });
    material.forceSinglePass = true;
    const mesh = new T.Mesh(geometry, material);
    mesh.name = 'Stern track';
    mesh.frustumCulled = false;
    mesh.renderOrder = 10.5; // above the sea, below the nozzle spray
    mesh.visible = false;
    scene.add(mesh);

    let head = 0, count = 0, next, prevTime, prevLength, prevTender;
    let prevX, prevY, prevYaw, prevStrength, distance, curvature, lastEmission;
    const forward = new T.Vector3();
    function hide() {
      count = head = 0;
      mesh.visible = false;
      geometry.setDrawRange(0, 0);
    }
    function write(row, x, y, yaw, t, s, strength, turn, flow) {
      const leftX = -Math.sin(yaw), leftY = Math.cos(yaw);
      const buf = data.array;
      for (let j = 0, k = row * rowSize; j < columns; ++j) {
        buf[k++] = x; buf[k++] = y; buf[k++] = t;
        buf[k++] = leftX; buf[k++] = leftY; buf[k++] = s; buf[k++] = strength;
        buf[k++] = 2 * j / (columns - 1) - 1; buf[k++] = turn; buf[k++] = flow;
      }
    }
    function update(pivot, length, speed, flow, isTender, time, dt) {
      if (!(dt > 0)) return;
      forward.set(1, 0, 0).applyQuaternion(pivot.quaternion);
      const yaw = Math.atan2(forward.y, forward.x);
      const x = pivot.position.x - length * .5 * Math.cos(yaw);
      const y = pivot.position.y - length * .5 * Math.sin(yaw);
      const scale = length / (isTender ? 6.5 : 10.8);
      const strength = Math.min(1, Math.max(0, (speed - .09) * .84)) *
        Math.min(1, .07 + .68 * Math.sqrt(Math.max(0, speed) / 6) + .42 * flow);
      const power = Math.min(1, 1.84 * flow);
      if (strength > 0) lastEmission = time;
      else if (!count || time - lastEmission > 12) return hide();
      const moved = Math.hypot(x - prevX, y - prevY);
      if (length !== prevLength || isTender !== prevTender || moved > 4 || time < prevTime || time - prevTime > .4)
        hide();
      if (!count) {
        prevLength = length;
        prevTender = isTender;
        prevTime = time;
        prevX = x; prevY = y; prevYaw = yaw; prevStrength = strength;
        next = time + interval;
        distance = curvature = 0;
        uniforms.scaleM.value = scale;
        uniforms.triple.value = isTender ? 1 : 0;
        uniforms.startTime.value = time;
        write(0, x, y, yaw, time, 0, strength, 0, power);
        count = head = 1;
        return;
      }
      const deltaYaw = Math.atan2(Math.sin(yaw - prevYaw), Math.cos(yaw - prevYaw));
      const step = Math.max(0, (x - prevX) * Math.cos(yaw) + (y - prevY) * Math.sin(yaw));
      const turn = deltaYaw / Math.max(step, dt * .8);
      const newCurvature = curvature + (turn - curvature) * (1 - Math.exp(-dt * 4.8));
      const first = count === 1 ? 0 : head;
      while (next <= time) {
        const f = (next - prevTime) / (time - prevTime);
        write(head, prevX + (x - prevX) * f, prevY + (y - prevY) * f,
          prevYaw + deltaYaw * f, next, distance + step * f,
          prevStrength + (strength - prevStrength) * f, curvature + (newCurvature - curvature) * f, power);
        count = Math.min(rows - 1, count + 1);
        head = (head + 1) % rows;
        next += interval;
      }
      distance += step;
      curvature = newCurvature;
      write(head, x, y, yaw, time, distance, strength, curvature, power);
      prevX = x; prevY = y; prevYaw = yaw; prevTime = time; prevStrength = strength;
      if (waves !== common) field.fillUniforms(waves);
      uniforms.seconds.value = time;
      uniforms.distanceRun.value = distance;
      data.updateRange.offset = first <= head ? first * rowSize : 0;
      data.updateRange.count = first <= head ? (head - first + 1) * rowSize : -1;
      data.needsUpdate = true;
      geometry.setDrawRange(((head - count + rows) % rows) * rowIndices, count * rowIndices);
      mesh.visible = true;
    }
    return { update, hide };
  };
})(window);
