// ENU metres. The survey vehicle's local X axis points forward.
(function (global) {
  'use strict';
  const PI = Math.PI,
    TAU = PI * 2,
    SURVEY_LENGTH = 2.8;
  // Keep the indexed body and eyes so each instance can reuse shared vertices.
  function batch(T) {
    const xyz = [],
      normal = [],
      rgb = [],
      indices = [];
    function add(g, hex) {
      const base = xyz.length / 3;
      if (!g.attributes.normal) g.computeVertexNormals();
      const p = g.attributes.position,
        n = g.attributes.normal;
      const c = new T.Color();
      const paint = typeof hex === 'function' ? hex : null;
      if (!paint) c.setHex(hex).convertSRGBToLinear();
      for (let i = 0; i < p.count; i++) {
        xyz.push(p.getX(i), p.getY(i), p.getZ(i));
        normal.push(n.getX(i), n.getY(i), n.getZ(i));
        if (paint) c.setHex(paint(i, p.getZ(i))).convertSRGBToLinear();
        rgb.push(c.r, c.g, c.b);
      }
      if (g.index) for (const i of g.index.array) indices.push(base + i);
      else for (let i = 0; i < p.count; i++) indices.push(base + i);
    }
    function finish() {
      const g = new T.BufferGeometry();
      for (const [key, data] of [
        ['position', xyz],
        ['normal', normal],
        ['color', rgb]
      ])
        g.setAttribute(key, new T.Float32BufferAttribute(data, 3));
      g.setIndex(indices);
      return g;
    }
    return { add, finish };
  }
  function grid(T, rows, cols, point, flip = false) {
    const g = new T.BufferGeometry(),
      xyz = [],
      ids = [];
    for (let i = 0; i <= rows; i++)
      for (let j = 0; j <= cols; j++) {
        xyz.push(...point(i, j / cols));
        if (!i || !j) continue;
        const c = i * (cols + 1) + j,
          a = c - cols - 2,
          b = a + 1,
          d = c - 1;
        if (flip) ids.push(a, d, b, b, d, c);
        else ids.push(a, b, d, b, c, d);
      }
    g.setIndex(ids);
    g.setAttribute('position', new T.Float32BufferAttribute(xyz, 3));
    g.computeVertexNormals();
    return g;
  }
  // Agn4869, MarineRoboAssets / studio / survey. The OBJ is normalized to unit length.
  global.prepareSurveyAUV = function (T, body, length = SURVEY_LENGTH) {
    const axis = -0.01818266;
    const colors = [0xffdd0b, 0x95a3a7, 0x758391, 0xb28443, 0x3b474f, 0xffd010];
    // The lamp proxy is inside this hull. Its cone only lights the surroundings.
    const shielded = { value: new T.Vector4(0, 0, 0, 0) };
    for (const mesh of body.children) {
      const m = mesh.material,
        i = Number(m.name.slice(4));
      const enamel = i === 0 || i === 5;
      m.color.setHex(colors[i]).convertSRGBToLinear();
      m.shininess = enamel ? 65 : 40;
      m.specular.setRGB(0.12, 0.14, 0.15);
      if (enamel) m.emissive.setRGB(0.31, 0.105, 0.001);
      const compile = m.onBeforeCompile;
      m.customProgramCacheKey = () => (enamel ? 'armsEnamel' : 'armsFittings');
      m.onBeforeCompile = (shader) => {
        compile(shader);
        shader.uniforms.lamp = shielded;
        if (!enamel) return;
        // The two transverse ducts run through a barrel of radius .06234.
        // Darken their flooded interiors by depth from the outer skin.
        const varying = 'varying vec3 hullPos;\n';
        shader.vertexShader =
          varying +
          shader.vertexShader.replace(
            '#include <begin_vertex>',
            `
          #include <begin_vertex>
          hullPos=position-vec3(0.,0.,${axis});
        `
          );
        shader.fragmentShader =
          varying +
          shader.fragmentShader.replace(
            '#include <output_fragment>',
            `
          float bore=min(abs(hullPos.x+.229),abs(hullPos.x-.308));
          float exposure=smoothstep(.034,.061,length(hullPos.yz));
          float occlusion=(1.-smoothstep(.023,.031,bore))*(1.-exposure);
          float nearHull=1.-smoothstep(4.,14.,distance(cameraPosition,waterPos));
          outgoingLight.r*=1.+1.27*nearHull;
          outgoingLight=mix(outgoingLight,vec3(.005,.022,.029),occlusion);
          #include <output_fragment>`
          );
      };
    }
    // part3 includes a fixed shoe below the nozzle. Rotate only the inboard
    // triangles around the shaft line, offset from the OBJ bounding-box centre.
    const hardware = body.children.find((m) => m.material.name === 'part3');
    const pos = hardware.geometry.attributes.position,
      fixed = [],
      spinning = [];
    for (let i = 0; i < pos.count; i += 3) {
      const ids = [i, i + 1, i + 2];
      (ids.every((j) => pos.getZ(j) > axis - 0.038) ? spinning : fixed).push(...ids);
    }
    const rotor = hardware.geometry.clone();
    rotor.setIndex(spinning);
    rotor.translate(0, 0, -axis);
    hardware.geometry.setIndex(fixed);
    const spinProp = new T.Mesh(rotor, hardware.material);
    spinProp.position.z = axis;
    body.add(spinProp);
    body.name = 'ARMs AUV';
    body.scale.setScalar(length);
    // Keep the shaft line coincident with the pose and centre-mounted light.
    body.position.z = -axis * length;
    // The OBJ groups both tail-plane pairs with fixed fittings. Partition the
    // indexed triangles at the shaft, preserving the original surface normals.
    const planes=[new T.Group(),new T.Group()];
    for(const joint of planes){
      joint.position.set(-.321,0,axis);
      body.add(joint);
    }
    for(const mesh of body.children.filter(m=>['part1','part4'].includes(m.material?.name))){
      const v=mesh.geometry.attributes.position;
      const indices=[[],[],[]];
      for(let i=0;i<v.count;i+=3){
        const ids=[i,i+1,i+2];
        const x=ids.reduce((n,j)=>n+v.getX(j)/3,0);
        const y=Math.max(...ids.map(j=>Math.abs(v.getY(j))));
        const z=Math.max(...ids.map(j=>Math.abs(v.getZ(j)-axis)));
        const moving=x<-.302 && x>-.366 && Math.max(y,z)>.031;
        indices[moving?(z>y?0:1):2].push(...ids);
      }
      mesh.geometry.setIndex(indices[2]);
      planes.forEach((joint,i)=>{
        if(!indices[i].length)return;
        const shape=mesh.geometry.clone();
        shape.setIndex(indices[i]);
        const fin=new T.Mesh(shape,mesh.material);
        fin.position.copy(joint.position).multiplyScalar(-1);
        joint.add(fin);
      });
    }
    return { group:body,spinProp,setFins(yaw,pitch){
      planes[0].rotation.z=yaw;
      planes[1].rotation.y=-pitch;
    } };
  };
  function baitfish(T) {
    const fish = batch(T);
    const outline = [
      [-0.32, 0.012, 0.021],
      [-0.24, 0.022, 0.038],
      [-0.16, 0.036, 0.067],
      [-0.03, 0.055, 0.099],
      [0.12, 0.066, 0.114],
      [0.2, 0.059, 0.103],
      [0.28, 0.048, 0.081],
      [0.351, 0.027, 0.047],
      [0.395, 0.007, 0.009]
    ];
    const flank = grid(T, outline.length - 1, 16, (i, t) => {
      const [x, w, h] = outline[i];
      return [x, w * Math.cos(TAU * t), h * Math.sin(TAU * t)];
    });
    fish.add(flank, (i, z) => {
      const h = outline[Math.floor(i / 17)][2];
      return z / h > 0.48
        ? 0x304e61
        : z / h > 0.2
          ? 0x699499
          : z / h > -0.06
            ? 0xe0d2a5
            : z / h > -0.6
              ? 0xc4d5d6
              : 0xe1e9e7;
    });
    function fin(points, color) {
      const s = new T.Shape(points.map(([x, z]) => new T.Vector2(x, z)));
      fish.add(new T.ShapeGeometry(s).rotateX(PI / 2), color);
    }
    fin(
      [
        [-0.282, 0.025],
        [-0.386, 0.068],
        [-0.538, 0.154],
        [-0.48, 0.062],
        [-0.428, 0],
        [-0.48, -0.063],
        [-0.524, -0.14],
        [-0.375, -0.062],
        [-0.278, -0.019]
      ],
      0xb0a865
    );
    fin(
      [
        [-0.18, 0.056],
        [-0.164, 0.103],
        [-0.184, 0.16],
        [0.006, 0.089]
      ],
      0x778a80
    );
    fin(
      [
        [-0.237, -0.038],
        [-0.251, -0.086],
        [-0.1, -0.067]
      ],
      0x96966a
    );
    for (const side of [-1, 1]) {
      for (const [r, y, color] of [
        [0.025, 0.045, 0xe5cc74],
        [0.017, 0.055, 0x0c1522],
        [0.005, 0.063, 0xe5ffff]
      ])
        fish.add(new T.SphereGeometry(r, 8, 5).scale(1, 0.54, 1).translate(0.275, y * side, 0.021), color);
      const g = new T.BufferGeometry();
      g.setAttribute(
        'position',
        new T.Float32BufferAttribute(
          [0.159, 0.059 * side, -0.001, 0.019, 0.092 * side, -0.074, 0.073, 0.075 * side, -0.009],
          3
        )
      );
      fish.add(g, 0x8b936f);
    }
    return fish.finish();
  }

  // One instanced draw for the nearby schools. Each one lives at a pipeline
  // station in world space, with a different orbit and individual tail phases.
  global.createShoals = function (T, env, scene) {
    let seed = 1977;
    const rand = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
    // A smaller school cruises below the first group, on the far side of
    // the pipe. The two remain visible at different points in their turns.
    const schools = [0.024, 0.075, 0.158, 0.246, 0.339, 0.412, 0.51, 0.607, 0.67, 0.772, 0.86, 0.955, 0.043].map(
      (s, j) => {
        const origin = env.route.getPointAt(s),
          dir = env.route.getTangentAt(s);
        const a = Math.atan2(dir.y, dir.x);
        const lower = s === 0.043;
        return {
          origin,
          c: Math.cos(a),
          s: Math.sin(a),
          phase: lower ? 1.26 : j ? rand() * TAU : -0.4,
          side: j % 3 === 1 ? -1 : 1,
          rate: 0.21 + 0.09 * rand(),
          height: lower ? 1.31 : j ? 0.79 + rand() * 1.62 : 2.36,
          members: Array.from({ length: lower ? 7 : 8 + Math.floor(8 * rand()) }, () => ({
            along: (rand() + rand() - 1) * 1.83,
            across: rand() - 0.5,
            z: (rand() - 0.5) * 0.89,
            t: rand() * TAU,
            len: 0.135 + 0.166 * rand(),
            evade: 0,
            yaw: 0,
            pitch: 0
          }))
        };
      }
    );
    const material = env.submerged(
      new T.MeshPhongMaterial({
        side: T.DoubleSide,
        vertexColors: true,
        shininess: 39,
        specular: 0x273637
      })
    );
    const base = material.onBeforeCompile;
    material.customProgramCacheKey = () => 'coastalFish';
    material.onBeforeCompile = (shader) => {
      base(shader);
      shader.vertexShader = shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
        #include <begin_vertex>
        float size=length(instanceMatrix[0].xyz);
        float phase=(21.-size*20.)*seaTime+size*47.;
        float sweep=clamp(.37-position.x,0.,1.);
        float bend=sin(phase-5.7*sweep);
        transformed.y+=sweep*sweep*.155*bend;
        transformed.x+=sweep*sweep*sweep*.036*bend*bend;
      `
      );
    };
    const mesh = new T.InstancedMesh(
      baitfish(T),
      material,
      schools.reduce((n, s) => n + s.members.length, 0)
    );
    mesh.name = '近海鱼群';
    mesh.frustumCulled = false;
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    scene.add(mesh);
    const item = new T.Object3D();
    const last = new T.Vector3();
    let lastTime = -1,
      lastScale = 0,
      lastLength = 0;
    function update(time, dt, pose, scale, length = SURVEY_LENGTH) {
      let n = 0;
      const hx = Math.cos(pose.yaw),
        hy = Math.sin(pose.yaw),
        slope = Math.tan(pose.pitch);
      const moved = Math.hypot(pose.east - last.x, pose.north - last.y, pose.z - last.z);
      if (!dt && time === lastTime && scale === lastScale && length === lastLength && !moved) {
        mesh.visible = mesh.count > 0;
        return;
      }
      const reset =
        moved > 1 ||
        length !== lastLength ||
        Math.abs(lastScale - scale) > 0.2 ||
        Math.abs(time - lastTime - dt) > 0.001;
      const halfLength = 0.5 * length * scale;
      // Allow for the survey craft's wide tail fins and the shorter, boxy ROV.
      const clearance = Math.max(0.35, 0.14 * length) * scale;
      const margin = 0.75 + 0.25 * scale;
      const gain = 1 - Math.exp(-7 * dt);
      const escape = 1 - Math.exp(-8 * dt);
      const recover = 1 - Math.exp(-2.2 * dt);
      last.set(pose.east, pose.north, pose.z);
      lastTime = time;
      lastScale = scale;
      lastLength = length;
      for (const school of schools) {
        const { origin, c, s, phase, rate, side, height } = school;
        if ((origin.x - pose.east) ** 2 + (origin.y - pose.north) ** 2 > 21 ** 2) continue;
        const fresh = reset || school.seen === undefined || time - school.seen > dt + 0.001;
        school.seen = time;
        for (const f of school.members) {
          const beat = time * 0.72 + f.t;
          const u = phase + time * rate + 0.12 * Math.sin(beat);
          const x = 2.04 * Math.sin(u) + f.along,
            y = side * (1.41 + 0.79 * Math.cos(u)) + f.across + 0.09 * Math.sin(beat * 0.83);
          const px = origin.x + c * x - s * y,
            py = origin.y + s * x + c * y;
          const pz = origin.z - 0.51 + height + f.z + 0.14 * Math.sin(1.7 * u + f.t);
          // Pick an escape side once on approach. Turning toward the other side
          // as the hull passes through the school would drive fish across it.
          const dx = px - pose.east,
            dy = py - pose.north;
          const along = dx * hx + dy * hy,
            across = dy * hx - dx * hy;
          const nearest = Math.max(-halfLength, Math.min(halfLength, along));
          const floor = env.seabedZ(px, py) + 1.28;
          const vertical = Math.max(pz, floor) - pose.z + nearest * slope;
          // Offset along the lateral axis, with extra room for changing
          // altitude on sloping ridges as the shoal fans out.
          const d = Math.hypot(along - nearest, vertical * 0.65);
          const radius = clearance + 0.52 * f.len;
          const evade = T.MathUtils.smoothstep(radius + margin - d, 0, margin);
          if (fresh || (!evade && f.evade < 0.01)) f.turn = Math.sign(across) || side;
          const goal = evade * Math.max(0, radius + 0.41 - f.turn * across);
          if (fresh) f.evade = goal;
          else f.evade += (goal - f.evade) * (goal > f.evade ? escape : recover);
          // A hard minimum protects the hull at low frame rates and after a reset.
          if (d < radius) f.evade = Math.max(f.evade, radius - f.turn * across);
          const offset = f.evade * f.turn;
          const east = px - hy * offset,
            north = py + hx * offset;
          // Pipe centreline is 0.51 m above the seabed. Its largest flange
          // has radius 0.445 m, with clearance left for the fish and terrain.
          const z = Math.min(-0.63, Math.max(pz, offset ? env.seabedZ(east, north) + 1.28 : floor));
          if (fresh) {
            f.yaw = Math.atan2(s, c) + Math.atan2(-side * 0.79 * Math.sin(u), 2.04 * Math.cos(u));
            f.pitch = 0;
          } else if (dt) {
            const vx = east - f.east,
              vy = north - f.north;
            const delta = Math.atan2(vy, vx) - f.yaw;
            f.yaw += Math.atan2(Math.sin(delta), Math.cos(delta)) * gain;
            const pitch = Math.atan2(f.depth - z, Math.hypot(vx, vy));
            f.pitch += (Math.max(-0.36, Math.min(0.36, pitch)) - f.pitch) * gain;
          }
          f.east = east;
          f.north = north;
          f.depth = z;
          item.position.set(east, north, z);
          item.rotation.set(0.12 * Math.sin(time * 2 + f.t), f.pitch, f.yaw, 'ZYX');
          item.scale.set(f.len, f.len, f.len * (1 + 0.12 * Math.sin(f.t)));
          item.updateMatrix();
          mesh.setMatrixAt(n++, item.matrix);
        }
      }
      mesh.visible = !!n;
      mesh.count = n;
      if (n) {
        mesh.instanceMatrix.updateRange.count = n * 16;
        mesh.instanceMatrix.needsUpdate = true;
      }
    }
    return {
      update,
      hide() {
        mesh.visible = false;
      }
    };
  };
})(window);
