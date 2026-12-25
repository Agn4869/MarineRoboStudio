// Existing project equipment, now mounted on the coastal viewer's vehicle pivot.
// See vehicles/NOTICE.md and ASV_project/gazebo/web/uvdms/NOTICE.md for asset credits.
(function (global) {
  'use strict';
  const angle = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  const clamp = (v, max) => Math.min(max, Math.max(-max, v));
  // Kinematic flight preview. The X500 is not an underwater or MMG hull.
  class X500Flight {
    constructor() {
      Object.assign(this, {
        east: -24,
        north: 26,
        heading: 0,
        u: 0,
        v: 0,
        r: 0,
        z: 9,
        vz: 0,
        roll: 0,
        pitch: 0,
        length: 0.64,
        beam: 0.64,
        lastProbes: [],
        lastWaveForce: { fx: 0, fy: 0, fz: 0 }
      });
    }
    step(field, t, h, cmd) {
      const x = this.east + 44,
        y = this.north - 46;
      const course = Math.atan2(y, -x) + Math.atan((Math.hypot(x, y) - 28) * 0.09);
      const speed = cmd.autoFlight ? 3.5 : cmd.force / 8;
      const turn = cmd.autoFlight ? clamp(1.75 * angle(course - this.heading), 1.2) : cmd.rudder * 2.2;
      const acceleration = clamp((speed - this.u) * 1.85, 3);
      this.u += acceleration * h;
      this.r += (turn - this.r) * h * 4;
      this.heading = angle(this.heading + this.r * h);
      this.east += this.u * Math.sin(this.heading) * h;
      this.north += this.u * Math.cos(this.heading) * h;
      this.vz += clamp((cmd.altitude - this.z) * 3 - this.vz * 2.9, 4) * h;
      this.z += this.vz * h;
      this.pitch += (Math.atan(acceleration / 9.81) - this.pitch) * h * 4;
      this.roll += (Math.atan((this.u * this.r) / 9.81) - this.roll) * h * 4;
      return {
        east: this.east,
        north: this.north,
        z: this.z,
        yaw: Math.PI / 2 - this.heading,
        pitch: this.pitch,
        roll: this.roll
      };
    }
  }

  function createEquipment(T, loadObj, rigPath) {
    const assembly = async (name) => {
      const group = new T.Group();
      if (name === 'newton') {
        const [rov, mount, jaw] = await Promise.all(['bluerov2', 'newton', 'jaw'].map(loadObj));
        rov.scale.setScalar(0.45);
        const other = jaw.clone();
        for (const [part, side] of [
          [jaw, -1],
          [other, 1]
        ]) {
          part.position.set(0.334, side * 0.012, -0.088);
          part.rotation.order = 'ZYX';
          part.rotation.x = side === 1 ? Math.PI : 0;
        }
        group.add(rov, mount, jaw, other);
        return {
          group,
          adjust(value) {
            jaw.rotation.z = 0.14 - value * 0.91;
            other.rotation.z = -jaw.rotation.z;
          }
        };
      }
      if (name === 'x500') {
        const [frame, p0, p2] = await Promise.all(['x500', 'prop0', 'prop2'].map(loadObj));
        group.add(frame);
        const motors = [];
        for (const [prop, sign] of [
          [p0, -1],
          [p2, 1]
        ]) {
          const opposite = prop.clone();
          prop.position.set(0.174, sign * 0.174, 0.06);
          opposite.position.set(-0.174, -sign * 0.174, 0.06);
          motors.push({ prop, opposite, sign });
          group.add(prop, opposite);
        }
        return {
          group,
          update(time) {
            for (const { prop, opposite, sign } of motors) prop.rotation.z = opposite.rotation.z = sign * time * 38;
          }
        };
      }
      // UVDMS rig, Agn4869, CC BY-NC 4.0. Preserve the source pivots and mimic ratios.
      async function read(file, type) {
        const response = await fetch(rigPath + file);
        if (!response.ok) throw new Error(file + ' ' + response.status);
        return response[type]();
      }
      const [rig, bytes] = await Promise.all([read('rig.json', 'json'), read('parts.bin', 'arrayBuffer')]);
      const links = {},
        geometry = {},
        values = {},
        joints = [];
      const origin = (obj, [xyz, rpy]) => {
        obj.position.fromArray(xyz);
        obj.rotation.set(...rpy, 'ZYX');
      };
      for (const [key, [offset, n, f]] of Object.entries(rig.meshes)) {
        const geo = (geometry[key] = new T.BufferGeometry());
        geo.setAttribute('position', new T.BufferAttribute(new Float32Array(bytes, offset, 3 * n), 3));
        geo.setIndex(new T.BufferAttribute(new Uint32Array(bytes, offset + 12 * n, 3 * f), 1));
        geo.computeVertexNormals();
      }
      // All pressure vessels and the frame share a single STL. Project the
      // paint bands in link space to keep them crisp across long triangles.
      const body = geometry[rig.links.base_link[0]];
      const p = body.attributes.position, uv = new Float32Array(p.count * 2);
      for (let i = 0; i < p.count; i++) {
        uv[2*i] = (p.getX(i) + .86) / 1.2;
        uv[2*i+1] = (p.getZ(i) + .14) / .74;
      }
      body.setAttribute('uv', new T.BufferAttribute(uv, 2));
      const swatch = document.createElement('canvas');
      swatch.width = 1024;
      swatch.height = 512;
      const ctx = swatch.getContext('2d');
      ctx.setTransform(1024 / 1.2, 0, 0, -512 / .74, 1024 * .86 / 1.2, 512 * .60 / .74);
      const band = (x, z, w, h, c) => {
        ctx.fillStyle = c;
        ctx.fillRect(x, z, w, h);
      };
      const white = 0xb2bfc6, graphite = '#4a5661';
      band(-.9, -.16, 1.3, .8, '#b2bfc6');
      band(-.86, .419, .116, .18, graphite);  // port and starboard impellers
      band(.193, -.045, .026, .108, graphite); // optical ports only
      for (const x of [-.4825, .0825]) band(x - .047, .308, .094, .096, graphite);
      const coating = new T.CanvasTexture(swatch);
      coating.encoding = T.sRGBEncoding;
      coating.anisotropy = 4;
      for (const [key, spec] of Object.entries(rig.links)) {
        const link = (links[key] = new T.Group());
        link.name = key;
        if (!spec) continue;
        const [file, xyz, rpy] = spec;
        const color = key === 'base_link' ? 0xffffff : white;
        const mesh = new T.Mesh(
          geometry[file],
          new T.MeshPhongMaterial({
            color: new T.Color(color).convertSRGBToLinear(), map: key === 'base_link' ? coating : null,
            shininess: 42, specular: 0x24292c, side: T.DoubleSide
          })
        );
        origin(mesh, [xyz, rpy]);
        link.add(mesh);
      }
      // The export is open on one float at x = -0.62 m and the opposite
      // impeller has no nozzle. Rebuild both ends from one axial profile.
      const support = [], indices = [];
      const append = g => {
        const offset = support.length / 3;
        for (const v of g.attributes.position.array) support.push(v);
        for (const i of g.index.array) indices.push(offset + i);
      };
      const shell = profile => new T.LatheGeometry(profile.map(([a, r]) => new T.Vector2(r, a)), 48);
      const brace = (a, b, r) => {
        const start = new T.Vector3(...a), end = new T.Vector3(...b);
        const axis = end.clone().sub(start), centre = start.lerp(end, .5);
        const turn = new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), axis.clone().normalize());
        append(new T.CylinderGeometry(r, r, axis.length(), 12).applyQuaternion(turn).translate(...centre.toArray()));
      };
      for (const side of [-1, 1]) {
        const y = side * .25;
        // Continuous rounded outlet lip, annular duct and tapered sleeve
        // overlap the complete section of each pressure tube at x = -0.50.
        append(shell([
          [-.853,.061],[-.855,.064],[-.853,.067],[-.845,.069],
          [-.807,.068],[-.762,.066],[-.73,.066],[-.69,.068],
          [-.652,.071],[-.629,.072],[-.537,.072],[-.513,.071],
          [-.504,.069],[-.504,.064],[-.622,.064],[-.702,.059],
          [-.773,.058],[-.818,.059],[-.853,.061]
        ]).rotateZ(-Math.PI / 2).translate(0, y, .5));
        for (const x of [-.755, -.544]) {
          const r = x < -.7 ? .066 : .072;
          append(new T.TorusGeometry(r, .0024, 8, 48).rotateY(Math.PI / 2).translate(x, y, .5));
        }
        for (let i = 0; i < 4; i++) {
          const a = i * Math.PI / 2 + Math.PI / 4;
          brace([-.751, y, .5], [-.739, y + .064 * Math.cos(a), .5 + .064 * Math.sin(a)], .0035);
        }
      }
      // Both transverse thrusters hang from the bridge between the floats.
      // Wrap their rotor tips in matching open ducts without covering the bores.
      for (const x of [-.4825, .0825]) {
        append(shell([
          [-.047,.05],[-.049,.053],[-.045,.056],[-.024,.054],
          [.024,.054],[.045,.056],[.049,.053],[.047,.05],
          [.031,.0495],[-.031,.0495],[-.047,.05]
        ]).translate(x, 0, .3558));
        brace([x, -.229, .455], [x, .229, .455], .013);
        for (const sign of [-1, 1]) {
          brace([x, sign * .025, .402], [x, sign * .068, .455], .007);
          brace([x, sign * .155, .455], [x, sign * .188, .455], .017);
        }
      }
      const assemblyGeo = new T.BufferGeometry();
      assemblyGeo.setAttribute('position', new T.Float32BufferAttribute(support, 3));
      assemblyGeo.setIndex(indices);
      assemblyGeo.computeVertexNormals();
      const ducts = new T.Mesh(assemblyGeo, new T.MeshPhongMaterial({
        color: new T.Color(white).convertSRGBToLinear(), shininess: 42, specular: 0x24292c, side: T.DoubleSide
      }));
      ducts.name = 'UVDMS • shrouds and crossmembers';
      links.base_link.add(ducts);
      for (const j of rig.joints) {
        const pivot = new T.Group();
        origin(pivot, j.origin);
        links[j.parent].add(pivot);
        pivot.add(links[j.child]);
        if (j.axis) joints.push([j, new T.Vector3(...j.axis).normalize()]);
      }
      group.add(links.base_link);
      // Scale the assembled rig once, including all tool centres. Preserve the
      // exported joint offsets, and the existing 1.55 m collision envelope.
      group.scale.setScalar(1.18);
      function pose() {
        for (const [j, axis] of joints) {
          const a = j.mimic ? (values[j.mimic[0]] || 0) * j.mimic[1] + j.mimic[2] : values[j.name] || 0;
          links[j.child].quaternion.setFromAxisAngle(axis, a);
        }
      }
      function controls(container, paint) {
        container.replaceChildren();
        for (const arm of ['A', 'B']) {
          const details = document.createElement('details');
          const summary = document.createElement('summary');
          summary.textContent = '机械臂 ' + arm;
          details.append(summary);
          container.append(details);
          details.open = arm === 'A';
          for (let i = 1; i <= 5; i++) {
            const key = i === 5 ? arm + '_gripper_right_D' : 'joint_' + i + arm;
            const [min, max] = rig.limits[key];
            const row = document.createElement('label');
            row.className = 'row';
            row.textContent = i === 5 ? '夹爪' : '关节 ' + i;
            const input = document.createElement('input'),
              out = document.createElement('output');
            out.className = 'val';
            input.type = 'range';
            input.min = Math.ceil((min * 180) / Math.PI);
            input.max = Math.floor((max * 180) / Math.PI);
            input.value = Math.round(((values[key] || 0) * 180) / Math.PI);
            input.setAttribute('aria-label', '机械臂 ' + arm + ' ' + row.textContent);
            input.oninput = () => {
              values[key] = (Number(input.value) * Math.PI) / 180;
              out.value = input.value + '°';
              paint(input);
              pose();
            };
            row.append(input, out);
            details.append(row);
            input.oninput();
          }
        }
        const reset = document.createElement('button');
        reset.textContent = '关节归零';
        reset.onclick = () =>
          container.querySelectorAll('input').forEach((input) => {
            input.value = 0;
            input.oninput();
          });
        container.append(reset);
      }
      // Radian inputs, in the same order and limits as the two arm panels.
      // Both the panel and the capture rig use the original mimic linkage.
      function setArmPose(arm, angles) {
        if (arm !== 'A' && arm !== 'B') throw new RangeError('UVDMS arm');
        for (let i = 0; i < 5; i++) {
          if (!Number.isFinite(angles[i])) continue;
          const key = i === 4 ? arm + '_gripper_right_D' : 'joint_' + (i + 1) + arm;
          const [min, max] = rig.limits[key];
          values[key] = Math.min(max, Math.max(min, angles[i]));
        }
        pose();
      }
      return { group, controls, setArmPose };
    };
    return assembly;
  }
  global.X500Flight = X500Flight;
  global.createEquipment = createEquipment;
})(window);
