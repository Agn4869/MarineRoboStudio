// Otter trial. The lead boat has its own camera, sensors and full model.
// All other poses are in the same east/north/up frame as the wave field.
(function (global) {
  'use strict';
  const followers = 19,
    segments = 10,
    stations = segments + 1;
  const interval = 0.17,
    stern = 0.91,
    halfTrack = 0.395;

  // A single transparent pass for 38 propeller trails. The paired ribbons
  // retain the positions where the two propellers crossed each wave.
  function createWakes(T, root, field, scene) {
    const count = followers * 2 * stations * 2;
    const geometry = new T.BufferGeometry();
    const vertices = new T.BufferAttribute(new Float32Array(count * 3), 3).setUsage(T.DynamicDrawUsage);
    const strength = new T.BufferAttribute(new Float32Array(count), 1).setUsage(T.DynamicDrawUsage);
    const uv = [],
      triangles = [];
    for (let strip = 0; strip < followers * 2; strip++) {
      for (let k = 0; k < stations; k++) {
        const base = (strip * stations + k) * 2;
        uv.push(-1, k / segments, 1, k / segments);
        if (k) triangles.push(base - 2, base, base - 1, base - 1, base, base + 1);
      }
    }
    geometry.setAttribute('position', vertices);
    geometry.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
    geometry.setAttribute('throttle', strength);
    geometry.setIndex(triangles);
    const material = new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: T.DoubleSide,
      uniforms: { seconds: { value: 0 }, haze: { value: 0 } },
      vertexShader: `
        uniform float haze;
        attribute float throttle;
        varying vec3 foam;
        varying vec2 patchXY;
        void main() {
          vec4 viewPoint=modelViewMatrix*vec4(position,1.);
          foam=vec3(uv, throttle*exp(-dot(viewPoint.xyz,viewPoint.xyz)*haze*haze));
          patchXY=position.xy;
          gl_Position=projectionMatrix*viewPoint;
        }`,
      fragmentShader: `
        uniform float seconds;
        varying vec3 foam;
        varying vec2 patchXY;
        float grain(vec2 p) {
          vec3 q=fract(p.xyx*vec3(.1031,.1030,.0973));
          q+=dot(q,q.yzx+33.33);
          return fract((q.x+q.y)*q.z);
        }
        void main(){
          if(cameraPosition.z<0. || foam.z<.015) discard;
          float age=foam.y;
          float wiggle=sin(dot(patchXY,vec2(5.1,7.9))-seconds*2.2);
          float jet=1.-smoothstep(.08,1.,abs(foam.x+.19*wiggle));
          float fade=(1.-smoothstep(.18,1.,age))*smoothstep(.0,.065,age);
          float flecks=grain(floor(34.*patchXY+seconds*.9));
          float alpha=foam.z*fade*jet*(.27+.55*flecks+.14*wiggle);
          gl_FragColor=vec4(.72,.92,.97,alpha);
          #include <encodings_fragment>
        }`
    });
    material.forceSinglePass = true;
    const trails = new T.Mesh(geometry, material);
    trails.name = 'Otter · Twin wakes';
    // The transparent ocean draws at 10, spray at 12.
    trails.renderOrder = 11;
    trails.frustumCulled = false;
    root.add(trails);

    // Cached centreline and normal, sampled at regular simulation intervals.
    // Moving each sample toward its predecessor leaves a curved trace on turns.
    const history = Array.from({ length: followers * stations }, () => ({
      x: 0,
      y: 0,
      nx: 0,
      ny: 0,
      thrust: 0
    }));
    let previous = NaN,
      previousCount = 0,
      spectrum;
    function update(members, n, time) {
      const dt = time - previous;
      material.uniforms.haze.value = scene.fog?.density || 0;
      if (dt === 0 && previousCount === n && spectrum === field.waves) {
        // A paused simulation can still receive a new fleet layout.
        let unchanged = true;
        for (let i = 0; i < n; i++) {
          const b = members[i + 1].boat,
            h = history[i * stations];
          if (b.east !== h.east || b.north !== h.north || b.heading !== h.heading || b.u !== h.speed) {
            unchanged = false;
            break;
          }
        }
        if (unchanged) return;
      }
      spectrum = field.waves;
      const blend = Math.min(1, dt / interval);
      const reset = !Number.isFinite(dt) || dt <= 0 || dt > 0.5;
      previous = time;
      material.uniforms.seconds.value = time;
      let live = false;
      for (let i = 0; i < n; i++) {
        const boat = members[i + 1].boat;
        const hx = Math.sin(boat.heading),
          hy = Math.cos(boat.heading);
        const x = boat.east - stern * hx,
          y = boat.north - stern * hy;
        const thrust = Math.min(1, Math.max(0, ((boat.u || 0) - 0.08) / 1.45));
        const start = i * stations,
          head = history[start];
        head.east = boat.east;
        head.north = boat.north;
        head.heading = boat.heading;
        head.speed = boat.u;
        const fresh = reset || i >= previousCount || (x - head.x) ** 2 + (y - head.y) ** 2 > 4;
        for (let k = segments; k >= 0; k--) {
          const p = history[start + k];
          if (fresh || k === 0) {
            const lag = k * interval * Math.max(0, boat.u || 0);
            p.x = x - hx * lag;
            p.y = y - hy * lag;
            p.nx = -hy;
            p.ny = hx;
            p.thrust = thrust;
          } else {
            const prev = history[start + k - 1];
            p.x += blend * (prev.x - p.x);
            p.y += blend * (prev.y - p.y);
            p.nx += blend * (prev.nx - p.nx);
            p.ny += blend * (prev.ny - p.ny);
            p.thrust += blend * (prev.thrust - p.thrust);
          }
          const age = k / segments;
          const width = 0.087 + 0.37 * age;
          live = live || p.thrust > 0.015;
          for (let side = 0; side < 2; side++) {
            const offset = (side ? 1 : -1) * (halfTrack + 0.23 * age);
            const cx = p.x + offset * p.nx,
              cy = p.y + offset * p.ny;
            const base = ((i * 2 + side) * stations + k) * 2;
            const water = field.sample(cx, cy, time);
            const dx = width * p.nx,
              dy = width * p.ny;
            const dz = dx * (water.dzdx || 0) + dy * (water.dzdy || 0);
            vertices.setXYZ(base, cx - dx, cy - dy, water.z + 0.012 - dz);
            vertices.setXYZ(base + 1, cx + dx, cy + dy, water.z + 0.012 + dz);
            strength.setX(base, p.thrust);
            strength.setX(base + 1, p.thrust);
          }
        }
      }
      previousCount = n;
      trails.visible = live;
      geometry.setDrawRange(0, n * 2 * segments * 6);
      vertices.needsUpdate = strength.needsUpdate = true;
    }
    return {
      update,
      reset() {
        previous = NaN;
      }
    };
  }

  global.createOtterGroup = function (T, scene, field) {
    const root = new T.Group();
    root.name = 'Otter · 19 followers';
    root.visible = false;
    scene.add(root);
    const batches = [],
      pose = new T.Object3D(),
      matrix = new T.Matrix4();
    const wakes = createWakes(T, root, field, scene);
    let source = null;
    function hide() {
      root.visible = false;
      wakes.reset();
    }
    function attach(group) {
      if (source === group) return;
      hide();
      for (const { mesh } of batches) {
        root.remove(mesh);
        mesh.dispose(); // Instance buffers only. Geometry and materials belong to the lead.
      }
      batches.length = 0;
      source = group;
      // Compose the authored hierarchy without adopting the lead boat's
      // parent pose, reparenting nodes, or mutating its cached matrices.
      function visit(node, parent) {
        if (!node.visible) return;
        const local = new T.Matrix4();
        if (node.matrixAutoUpdate) local.compose(node.position, node.quaternion, node.scale);
        else local.copy(node.matrix);
        local.premultiply(parent);
        if (node.isMesh) {
          const mesh = new T.InstancedMesh(node.geometry, node.material, followers);
          mesh.name = node.name;
          mesh.frustumCulled = false;
          mesh.renderOrder = node.renderOrder;
          mesh.receiveShadow = node.receiveShadow;
          mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
          batches.push({ mesh, local });
          root.add(mesh);
        }
        for (const child of node.children) visit(child, local);
      }
      visit(group, new T.Matrix4());
    }
    function update(members, t = 0) {
      const n = Math.min(followers, members.length - 1);
      if (!batches.length || n <= 0) {
        hide();
        return;
      }
      for (let i = 0; i < n; i++) {
        const b = members[i + 1].boat;
        pose.position.set(b.east, b.north, b.z);
        pose.rotation.set(b.roll, b.pitch, Math.PI / 2 - b.heading, 'ZYX');
        pose.updateMatrix();
        for (const { mesh, local } of batches) mesh.setMatrixAt(i, matrix.multiplyMatrices(pose.matrix, local));
      }
      for (const { mesh } of batches) {
        mesh.count = n;
        mesh.instanceMatrix.needsUpdate = true;
      }
      wakes.update(members, n, t);
      root.visible = true;
    }
    return { attach, update, hide };
  };
})(window);
