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
      for (const [key, spec] of Object.entries(rig.links)) {
        const link = (links[key] = new T.Group());
        link.name = key;
        if (!spec) continue;
        const [file, xyz, rpy] = spec;
        const color =
          key === 'base_link'
            ? 0xcc8d15
            : key.includes('jaw')
              ? 0x263541
              : key.includes('gripper')
                ? 0x8197a2
                : 0x85969d;
        const mesh = new T.Mesh(
          geometry[file],
          new T.MeshPhongMaterial({ color, shininess: 34, side: T.DoubleSide })
        );
        origin(mesh, [xyz, rpy]);
        link.add(mesh);
      }
      for (const j of rig.joints) {
        const pivot = new T.Group();
        origin(pivot, j.origin);
        links[j.parent].add(pivot);
        pivot.add(links[j.child]);
        if (j.axis) joints.push([j, new T.Vector3(...j.axis).normalize()]);
      }
      group.add(links.base_link);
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
      return { group, controls };
    };
    return assembly;
  }
  global.X500Flight = X500Flight;
  global.createEquipment = createEquipment;
})(window);
