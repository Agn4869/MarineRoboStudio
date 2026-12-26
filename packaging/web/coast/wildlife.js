// Coastal wildlife. All distances are metres, +Z up. No rig, textures or extra render pass.
(function (root) {
  'use strict';
  const tau = 2 * Math.PI;
  function random(seed) {
    return () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
  }

  // Append to the END of each existing kelp patch. Restoring its original index
  // count hides the tall fronds including their bladders without another draw.
  function appendCanopy(env, patches) {
    const rnd = random(9472);
    for (const [id, patch] of patches) {
      const [cx, cy] = id.split(',').map((n) => 16 * Number(n));
      const { pos, uv, col, idx } = patch;
      patch.baseCount = idx.length;
      // Select fertile, rocky slopes away from the easement and the pier.
      if (Math.abs(cx) > 65 || cy > 32 || (cy < -26 && cx >= 0) || rnd() < 0.22) continue;
      let x, y, z;
      for (let attempt = 0; attempt < 16; attempt++) {
        x = cx + 2 + 12 * rnd();
        y = cy + 2 + 12 * rnd();
        z = env.seabedZ(x, y);
        if (
          z < -5.6 &&
          env._clearance(x, y) > 5.1 &&
          env._clearance(x, y) < 16 &&
          !env.reefs.some((r) => Math.hypot(x - r.x, y - r.y) < r.r + 1.4)
        )
          break;
        z = 0;
      }
      if (z >= 0) continue;
      for (let k = 0; k < 4; k++) {
        const px = x + 1.4 * (rnd() - 0.5),
          py = y + 1.4 * (rnd() - 0.5);
        const base = env.seabedZ(px, py) - 0.055;
        if (base > -5 || env._clearance(px, py) < 4.2) continue;
        const length = -base - 0.94 - rnd() * (k === 0 ? 0.28 : 1.85),
          phase = tau * rnd();
        function stipe(t) {
          return [
            px + t * (0.66 + 0.29 * Math.sin(7 * t + phase)),
            py + 0.35 * t * Math.sin(5 * t + phase),
            base + t * length
          ];
        }
        function vertex(x, y, z, u, t, light) {
          pos.push(x, y, z);
          uv.push(u, t);
          col.push(light * 0.28, light * 0.46, light * 0.105);
        }
        // A twisted central blade with offset, curling secondary blades.
        for (let j = 0; j < 12; j++) {
          const start = j === 0 ? 0 : 0.13 + 0.071 * j;
          const size = j === 0 ? length : Math.min(0.58 + rnd() * 0.86, length * (1 - start));
          const angle = phase + j * 2.4,
            steps = j === 0 ? 22 : 7;
          const [ox, oy, oz] = stipe(start);
          for (let i = 0; i <= steps; i++) {
            const s = i / steps,
              t = start + (s * size) / length;
            const d = size * 0.76 * s,
              a = angle + 0.52 * s,
              curl = 0.09 * Math.sin(7 * s + phase) * s;
            const [xx, yy, zz] =
              j === 0
                ? stipe(t)
                : [ox + d * Math.cos(a), oy + d * Math.sin(a), oz + size * (0.73 * s - 0.3 * s * s) + curl];
            const w =
              j === 0 ? 0.027 : 0.008 + 0.082 * Math.sin(Math.PI * s ** 0.8) * (0.94 + 0.21 * Math.sin(14 * s + j));
            const twist = a + s * 2.5;
            for (let side = -1; side <= 1; side++) {
              const v = pos.length / 3;
              vertex(
                xx - side * w * Math.sin(twist),
                yy + side * w * Math.cos(twist),
                zz + Math.abs(side) * w * 0.31,
                side * 0.5 + 0.5,
                j === 0 ? t : (zz - base) / length,
                (0.19 + 0.71 * t) * (side === 0 ? 1 : 0.66)
              );
              if (i && side > -1) idx.push(v - 4, v - 3, v, v - 4, v, v - 1);
            }
          }
        }
        const [tx, ty, tz] = stipe(1);
        for (let row = 0; row <= 5; row++)
          for (let j = 0; j <= 7; j++) {
            const a = (tau * j) / 7,
              b = (Math.PI * row) / 5,
              r = 0.083 * Math.sin(b),
              v = pos.length / 3;
            vertex(tx + r * Math.cos(a), ty + r * Math.sin(a), tz - 0.134 * Math.cos(b), j / 7, 1, 1.13);
            if (row && j) idx.push(v - 9, v - 8, v, v - 9, v, v - 1);
          }
      }
    }
  }

  function geometry(T, pos, idx, attributes) {
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
    for (const [key, [data, size]] of Object.entries(attributes))
      g.setAttribute(key, new T.Float32BufferAttribute(data, size));
    g.setIndex(idx);
    g.computeVertexNormals();
    g.computeBoundingSphere();
    return g;
  }

  // A juvenile humpback, nose along local +X. Indexed sections share normals
  // across the longitudinal seams. motion.x selects the paired flippers.
  function whaleGeometry(T) {
    const pos = [],
      idx = [],
      col = [],
      motion = [];
    const rnd = random(113);
    const vertex = (x, y, z, c, arm = 0) => {
      pos.push(x, y, z);
      col.push(...c);
      motion.push(arm);
    };
    function strip(n, m, fn, flip = false) {
      const base = pos.length / 3;
      for (let i = 0; i < n; i++)
        for (let j = 0; j < m; j++) {
          fn(i, (tau * j) / m, j);
          if (!i) continue;
          const v = base + i * m + j,
            w = base + i * m + ((j + 1) % m);
          if (flip) idx.push(v - m, w - m, w, v - m, w, v);
          else idx.push(v - m, v, w, v - m, w, w - m);
        }
    }
    const skin = [0.047, 0.086, 0.124],
      belly = [0.51, 0.61, 0.64],
      dark = [0.014, 0.023, 0.039];
    const tone = (a, q) => a.map((x) => x * q);
    // x, half breadth, back radius, belly radius, axis height
    const hull = [
      [-4.7, 0.015, 0.028, 0.02, -0.06],
      [-4.42, 0.23, 0.09, 0.078, -0.04],
      [-4.05, 0.135, 0.154, 0.13, 0],
      [-3.55, 0.17, 0.237, 0.2, 0.015],
      [-2.95, 0.238, 0.35, 0.29, 0.05],
      [-2.38, 0.325, 0.44, 0.38, 0.085],
      [-1.95, 0.385, 0.54, 0.43, 0.09],
      [-1.6, 0.47, 0.58, 0.51, 0.1],
      [-0.94, 0.605, 0.67, 0.65, 0.07],
      [-0.25, 0.712, 0.74, 0.76, 0.05],
      [0.54, 0.78, 0.765, 0.84, 0.025],
      [1.3, 0.82, 0.716, 0.848, 0.012],
      [1.92, 0.831, 0.623, 0.804, 0],
      [2.61, 0.79, 0.52, 0.72, 0.005],
      [3.22, 0.735, 0.412, 0.608, 0.017],
      [3.8, 0.6, 0.3, 0.45, 0.034],
      [4.18, 0.405, 0.225, 0.31, 0.065],
      [4.4, 0.23, 0.144, 0.19, 0.09],
      [4.49, 0.015, 0.01, 0.01, 0.105]
    ];
    strip(
      hull.length,
      40,
      (i, a, j) => {
        const [x, w, up, down, h] = hull[i],
          s = Math.sin(a),
          c = Math.cos(a);
        const pleat = x > 0 && s < -0.28 && j % 2 === 0;
        const tint = s < -0.34 ? (x > -0.9 ? belly : tone(belly, 0.55)) : s < 0.08 && x > 2.5 ? dark : skin;
        vertex(
          x,
          w * c,
          h + (s > 0 ? up : down) * s + (pleat ? 0.018 : 0),
          tone(tint, (pleat ? 0.52 : 1) * (0.84 + 0.23 * rnd()))
        );
      },
      true
    );
    function bead(x, y, z, rx, ry, rz, color) {
      strip(
        7,
        9,
        (i, a) => {
          const b = (Math.PI * i) / 6;
          vertex(x - rx * Math.cos(b), y + ry * Math.sin(b) * Math.cos(a), z + rz * Math.sin(b) * Math.sin(a), color);
        },
        true
      );
    }
    for (const side of [-1, 1]) {
      // Slender, swept and scalloped pectoral fins with pale leading edges.
      strip(
        22,
        10,
        (i, a) => {
          const f = i / 21;
          const chord = (0.32 + 0.23 * Math.sin(Math.PI * f)) * (1 - f ** 2.3) + 0.026;
          const edge = Math.cos(a);
          vertex(
            1.5 - 1.59 * f - 0.67 * f * f + chord * edge + 0.042 * Math.cos(i * 2.7) * Math.max(0, edge),
            side * (0.58 + 2.46 * f),
            -0.16 - 0.49 * Math.sin(2.26 * f) + 0.145 * f + 0.12 * Math.sin(a) * (1 - 0.94 * f),
            edge > 0.3 || Math.sin(a) < -0.15 || f > 0.84 ? tone(belly, 0.9 + 0.22 * rnd()) : tone(skin, 1.6),
            f
          );
        },
        side < 0
      );
      // Flukes taper from a small notch at the midline.
      strip(
        17,
        10,
        (i, a) => {
          const f = i / 16,
            r = 0.065 + 0.36 * Math.sin(Math.PI * (0.14 + 0.86 * f)) ** 0.76;
          vertex(
            -4.38 - 0.55 * f * f + r * Math.cos(a),
            side * 1.58 * f,
            -0.035 + 0.21 * f * f + 0.1 * Math.sin(a) * (1 - f * 0.92),
            Math.sin(a) < -0.25 ? tone(belly, 0.75) : skin
          );
        },
        side < 0
      );
      bead(2.52, side * 0.794, 0.014, 0.101, 0.04, 0.071, dark);
      bead(2.55, side * 0.832, 0.02, 0.023, 0.01, 0.022, belly);
      for (let i = 0; i < 6; i++) {
        const [x, w, h] = hull[12 + i];
        const u = 0.59 + 0.16 * rnd();
        bead(x, w * u * side, h * Math.sqrt(1 - u * u) + hull[12 + i][4] - 0.012, 0.078, 0.052, 0.032, tone(skin, 1.04));
      }
    }
    strip(
      8,
      10,
      (i, a) => {
        const f = i / 7;
        // The trailing edge scoops inward below a rounded, swept tip.
        const chord = 0.5 * (1 - f) ** 2.6 + 0.08 * Math.sqrt(1 - f);
        vertex(-1.81 - 0.51 * f ** 1.7 + chord * Math.cos(a), 0.103 * (1 - f) * Math.sin(a), 0.45 + 0.47 * f, skin);
      },
      true
    );
    const mesh = geometry(T, pos, idx, { color: [col, 3], finFlex: [motion, 1] });
    mesh.boundingSphere.radius += 1;
    return mesh;
  }

  function whaleFinish(T,env) {
    const material = env.submerged(
      new T.MeshPhongMaterial({ vertexColors: true, shininess: 24, specular: 0x46616e, side: T.DoubleSide }),
      false, 'waterline'
    );
    const wet = material.onBeforeCompile;
    material.customProgramCacheKey = () => 'humpback-spine-1';
    material.onBeforeCompile = (shader) => {
      wet(shader);
      // Broken fringe of aerated water where the moving back meets a crest.
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <output_fragment>',
        `
      if (cameraPosition.z > 0. && abs(aboveTide) < .11) {
        float silk = sin(22.*waterPos.x + 7.*seaTime + 4.*sin(33.*waterPos.y - 2.*seaTime));
        float rim = 1.-smoothstep(.004,.065+.027*silk,abs(aboveTide));
        outgoingLight += vec3(.38,.56,.61)*rim*(.63+.29*silk);
      }
      #include <output_fragment>`
      );
      shader.vertexShader =
        'attribute float finFlex;\n' +
        shader.vertexShader
          .replace(
            '#include <beginnormal_vertex>',
            `
     float phase=seaTime*1.74;
     float tail=smoothstep(-.62,4.68,-position.x);
     float spine=phase+position.x*.94;
     float pitch=.54*tail*cos(spine);
     float sweep=.14*tail*sin(spine-.76);
     float wing=.29*sign(position.y)*finFlex*cos(.82*phase+.64*finFlex);
     vec3 objectNormal=normalize(normal+vec3(-pitch*normal.z-sweep*normal.y,-wing*normal.z,pitch*normal.x+wing*normal.y));
   `
          )
          .replace(
            '#include <begin_vertex>',
            `
     vec3 transformed=position;
     transformed.y+=tail*.21*sin(spine-.56);
     transformed.z+=tail*(.22+.54*tail)*sin(spine)+.65*finFlex*finFlex*cos(.82*phase+.64*finFlex);
     transformed.x+=.13*finFlex*sin(.82*phase);
   `
          );
    };
    return material;
  }

  // Bake the clearance envelope once. Probe the whole swept body, including
  // the downstroke of the flippers, not just the centreline of the animal.
  function cruiseRoute(T, env) {
    const guide = [
      [-22, -6],
      [-15, -4],
      [-16, 4],
      [-25, 15],
      [-24, 25],
      [-16, 35],
      [-14, 48],
      [-25, 61],
      [-46, 70],
      [-69, 72],
      [-82, 50],
      [-78, 27],
      [-58, 21],
      [-40, 20],
      [-29, 12],
      [-24, 2]
    ];
    const curve = new T.CatmullRomCurve3(
      guide.map(([x, y]) => new T.Vector3(x, y, 0)),
      true
    );
    curve.arcLengthDivisions = 960;
    const length = curve.getLength(),
      N = Math.ceil(length * 2);
    const points = curve.getSpacedPoints(N);
    points.pop();
    const wrap = (i) => (i + N) % N;
    const samples = points.map((p, i) => {
      const dir = points[wrap(i + 1)]
        .clone()
        .sub(points[wrap(i - 1)])
        .normalize();
      let floor = -20;
      for (let j = -10; j <= 9; j++) {
        const x = 0.5 * j;
        const w = x >= -1.5 && x <= 2 ? 3.22 : x <= -4 ? 1.76 : 1;
        for (let k = -4; k <= 4; k++) {
          const y = k * w * 0.25;
          floor = Math.max(floor, env.seabedZ(p.x + x * dir.x - y * dir.y, p.y + x * dir.y + y * dir.x));
        }
      }
      return floor + 1.72;
    });
    for (let i = 0; i < N; i++) {
      let envelope = -20;
      for (let j = -28; j <= 28; j++) envelope = Math.max(envelope, samples[wrap(i + j)] - 0.074 * Math.abs(j));
      points[i].z = envelope;
    }
    const path = new T.CatmullRomCurve3(points, true);
    path.arcLengthDivisions = 2 * N;
    path.updateArcLengths();
    return { path, length };
  }

  // Ribbed bell, pearly internal lobes and curled oral arms in a single mesh.
  // Each instance carries its own ascent interval, phase and bell frequency.
  function makeMedusae(T, env) {
    const pos = [],
      idx = [],
      params = [];
    const vertex = (x, y, z, shell, opacity, flex) => {
      pos.push(x, y, z);
      params.push(shell, opacity, flex);
    };
    function stitch(v, stride) {
      idx.push(v - stride - 1, v - stride, v, v - stride - 1, v, v - 1);
    }
    for (let i = 0; i <= 9; i++)
      for (let j = 0; j <= 32; j++) {
        const q = i / 9,
          a = (tau * j) / 32;
        const r = Math.sin(q * 1.79) * (1 + 0.043 * Math.cos(8 * a) * q);
        const z = 0.84 * Math.cos(q * 1.79) + 0.047 * Math.cos(8 * a) * q;
        vertex(
          Math.cos(a) * r,
          Math.sin(a) * r,
          z,
          1,
          i === 9 ? 0.72 : 0.16 + 0.25 * q ** 6 + 0.13 * Math.max(0, Math.cos(a * 8)),
          0
        );
        if (i && j) stitch(pos.length / 3 - 1, 33);
      }
    // Four pale horseshoe-shaped organs under the crown.
    for (let k = 0; k < 4; k++)
      for (let i = 0; i <= 12; i++)
        for (let side of [-1, 1]) {
          const a = (k * tau) / 4,
            b = (4.9 * i) / 12 - 2.45,
            r = 0.205 + 0.035 * side;
          vertex(
            0.33 * Math.cos(a) + r * Math.cos(a + b),
            0.33 * Math.sin(a) + r * Math.sin(a + b),
            0.51,
            0.85,
            0.77,
            0
          );
          if (i && side === 1) stitch(pos.length / 3 - 1, 2);
        }
    for (let k = 0; k < 12; k++) {
      const a = (tau * k) / 12,
        thick = k % 3 === 0;
      for (let i = 0; i <= 12; i++)
        for (let side of [-1, 1]) {
          const q = i / 12,
            phase = 11 * q + a,
            w = (thick ? 0.117 : 0.028) * (1 - 0.92 * q);
          const r = thick ? 0.24 + 0.093 * Math.cos(phase) : 0.84 - 0.29 * q + 0.051 * Math.cos(phase);
          const b = a + 0.31 * Math.sin(phase) * q;
          vertex(
            r * Math.cos(b) - w * side * Math.sin(b),
            r * Math.sin(b) + w * side * Math.cos(b),
            (thick ? 0.26 : -0.09) - q * (thick ? 1.99 : 2.28 + 0.36 * Math.sin(7 * a)),
            thick ? 0.76 : 0.42,
            (1 - q * 0.88) * (thick ? 0.51 : 0.43),
            q
          );
          if (i && side === 1) stitch(pos.length / 3 - 1, 2);
        }
    }
    const g = geometry(T, pos, idx, { tissue: [params, 3] });
    const mat = env.submerged(
      new T.MeshBasicMaterial({ color: 0xffffff, transparent: true, depthWrite: false, side: T.DoubleSide })
    );
    mat.forceSinglePass = true;
    const wet = mat.onBeforeCompile;
    mat.customProgramCacheKey = () => 'medusa-pulse-1';
    mat.onBeforeCompile = (shader) => {
      wet(shader);
      shader.vertexShader =
        'attribute vec3 tissue; attribute vec4 drift; varying vec3 medusa;\n' +
        shader.vertexShader.replace(
          '#include <begin_vertex>',
          `
   // Skip remote colonies before evaluating the pulsation and tentacles.
   vec3 viewBase=(modelViewMatrix*instanceMatrix[3]).xyz;
   if(dot(viewBase,viewBase)>(22.+drift.z)*(22.+drift.z)){
     gl_Position=vec4(2.,2.,2.,1.); return;
   }
   float phase=seaTime*drift.y+drift.x;
   float squeeze=pow(.5+.5*sin(phase),3.);
   float q=tissue.z;
   vec3 transformed=position;
   transformed.xy*=1.-.235*squeeze*(1.-.68*q);
   transformed.z+=squeeze*(.16*position.z+.13);
   transformed.xy+=q*q*vec2(.55*sin(phase*.64+q*4.),.46*cos(phase*.51+q*4.4));
   float u=fract(drift.x*.317+seaTime*drift.w);
   float scale=length(instanceMatrix[0].xyz);
   transformed+=vec3(.27*sin(phase*.15),.21*cos(phase*.21),u*drift.z-.043*cos(phase))/scale;
   float visibility=smoothstep(0.,.08,u)*(1.-smoothstep(.91,1.,u));
   medusa=vec3(tissue.x,tissue.y*visibility*(.78+.21*squeeze),fract(.77*drift.x));
  `
        );
      // Basic materials need not receive cameraPosition from the renderer.
      // Use the actual eye-space vertex after the instance transform for fading.
      shader.vertexShader = shader.vertexShader.replace(
        '#include <project_vertex>',
        `
    #include <project_vertex>
    float eyeRange=length(mvPosition.xyz);
    medusa.y*=smoothstep(.6,2.,eyeRange)*(1.-smoothstep(12.,21.,eyeRange));
  `
      );
      shader.fragmentShader =
        'varying vec3 medusa;\n' +
        shader.fragmentShader.replace(
          '#include <output_fragment>',
          `
   vec3 glow=mix(vec3(.12,.92,1.),vec3(.85,.49,1.),medusa.z);
   outgoingLight=outgoingLight*.22+glow*(.8+medusa.x*1.04);
   diffuseColor.a*=medusa.y;
   #include <output_fragment>
  `
        );
    };
    const rnd = random(23513),
      drift = [],
      matrix = new T.Matrix4();
    const count = 22,
      swarm = new T.InstancedMesh(g, mat, count);
    let live = 0;
    // Two sides of the actual draped survey route. Stay outside the optical
    // corridor, including variable seabed relief over a whole drifting bell.
    for (let i = 0; i < 200 && live < count; i++) {
      const u = (live < 6 ? 0.028 : live < 11 ? 0.2 : live < 15 ? 0.46 : live < 19 ? 0.69 : 0.9) + 0.074 * rnd();
      const p = env.route.getPointAt(u),
        d = env.route.getTangentAt(u);
      const side = live === 9 || live % 5 === 4 ? -1 : 1;
      const shift = side * (3.35 + 3.65 * rnd());
      let x = p.x - shift * d.y,
        y = p.y + shift * d.x;
      if (live === 3) {
        x = -21.9;
        y = -14.2;
      }
      if (live === 5) {
        x = -23.15;
        y = -14.55;
      }
      if (live === 7) {
        x = -9.51;
        y = -5.46;
      }
      if (live === 10) {
        x = -9.88;
        y = -6.33;
      }
      if (env._clearance(x, y) < 3.2) continue;
      const s = (live < 6 ? 0.158 : 0.115) + 0.131 * rnd();
      let low = -20;
      for (let a = -1; a <= 1; a++)
        for (let b = -1; b <= 1; b++) low = Math.max(low, env.seabedZ(x + 0.7 * a, y + 0.7 * b));
      low += s * 3 + 0.27;
      const span = -low - 1.16;
      if (span < 1.7 || env.reefs.some((r) => Math.hypot(x - r.x, y - r.y) < r.r + 0.95)) continue;
      matrix.makeScale(s, s, s).setPosition(x, y, low);
      swarm.setMatrixAt(live++, matrix);
      const phase = tau * rnd();
      drift.push(
        live === 4 ? 1.46 : live === 6 ? 0.98 : phase,
        1.26 + 0.96 * rnd(),
        span,
        (0.064 + 0.048 * rnd()) / span
      );
    }
    swarm.count = live;
    g.setAttribute('drift', new T.InstancedBufferAttribute(new Float32Array(drift), 4));
    swarm.name = 'Moon jellies';
    swarm.frustumCulled = false;
    swarm.renderOrder = 13;
    // Retain the seeded layout and clock phase. Upload only bells that can
    // reach the eye, accounting for the full drifting skirt and tentacles.
    const matrices=swarm.instanceMatrix.clone(), phases=g.attributes.drift.clone();
    const selected=new Int16Array(live).fill(-1), bell=new T.Sphere(new T.Vector3(),1.7);
    swarm.select=(time,eye,view)=>{
      let count=0,changed=false;
      for(let i=0;i<live;i++){
        const u=time*drift[4*i+3]+.317*drift[4*i];
        bell.center.fromArray(matrices.array,16*i+12);
        bell.center.z+=(u-Math.floor(u))*drift[4*i+2];
        if(eye.distanceToSquared(bell.center)>23**2||!view.intersectsSphere(bell))continue;
        if(selected[count]!==i){
          selected[count]=i;
          swarm.instanceMatrix.copyAt(count,matrices,i);
          g.attributes.drift.copyAt(count,phases,i);
          changed=true;
        }
        count++;
      }
      swarm.count=count;
      swarm.visible=count>0;
      if(changed)swarm.instanceMatrix.needsUpdate=g.attributes.drift.needsUpdate=true;
    };
    return swarm;
  }

  // Sunlit shafts are world-space tapered curtains, not camera-space overlays.
  // The beam centres are fixed in the water and the cross-section faces the eye.
  function makeShafts(T, env, sun, air) {
    const pos = [],
      uv = [],
      idx = [],
      rnd = random(924);
    for (let k = 0; k < 41; k++) {
      const u = k / 41,
        p = env.route.getPointAt(u),
        d = env.route.getTangentAt(u);
      const side = k % 5 === 4 ? -1 : 1;
      const shift = side * (4 + 7 * rnd());
      const x = p.x - d.y * shift,
        y = p.y + d.x * shift;
      const floor = env.seabedZ(x, y);
      if (floor > -3.7 || env._clearance(x, y) < 3.65) continue;
      const phase = tau * rnd(),
        width = 0.61 + 1.71 * rnd(),
        start = pos.length / 3;
      for (const z of [floor + 0.19, -0.12])
        for (const s of [-1, 1]) {
          pos.push(x, y, z);
          uv.push(s, z < -1 ? 1 : 0, width, phase);
        }
      idx.push(start, start + 1, start + 2, start + 2, start + 1, start + 3);
    }
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
    g.setAttribute('beam', new T.Float32BufferAttribute(uv, 4));
    g.setIndex(idx);
    const mat = new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: T.DoubleSide,
      blending: T.AdditiveBlending,
      uniforms: { seaTime: env.time, sunlight: sun, air },
      vertexShader: `
    attribute vec4 beam;uniform vec3 sunlight;uniform float seaTime;
    varying vec4 shaft;
    void main(){
      vec3 p=position;
      vec2 line=p.xy-cameraPosition.xy;
      vec2 lateral=vec2(-line.y,line.x)*inversesqrt(max(.01,dot(line,line)));
      p.xy+=sunlight.xy*p.z*.73;
      p.xy+=lateral*beam.x*beam.z*(.54+beam.y*.66);
      float d=length(cameraPosition-p);
      shaft=vec4(beam.xy,beam.w,d);
      gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
    }`,
      fragmentShader: `
    uniform float seaTime;
    uniform vec4 air;
    varying vec4 shaft;
    void main(){
      float t=seaTime*.46+shaft.z;
      float u=shaft.x+.07*sin(t+shaft.y*1.55);
      float falloff=max(0.,1.-u*u);
      float bands=.45+.32*cos(12.*u+t*.45)+.12*sin(34.*u-t*.31)+.08*sin(69.*u+t*.69);
      float depth=smoothstep(0.,.15,shaft.y)*(1.-smoothstep(.44,1.,shaft.y));
      float visibility=smoothstep(1.8,5.2,shaft.w)*(1.-smoothstep(12.,25.,shaft.w));
      float light=falloff*falloff*depth*visibility*(.75+.25*cos(t))*(1.-.78*air.x);
      gl_FragColor=vec4(.33,.84,.96,.205*bands*light);
    }`
    });
    mat.forceSinglePass = true;
    const rays = new T.Mesh(g, mat);
    rays.renderOrder = 12;
    rays.name = 'Sunshafts';
    return rays;
  }

  function makeSpout(T) {
    const pos = [],
      rnd = random(165);
    for (let i = 0; i < 290; i++) pos.push(tau * rnd(), rnd(), rnd());
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
    const mat = new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { elapsed: { value: 0 } },
      vertexShader: `
      uniform float elapsed;varying float wet;
      void main(){
        float t=max(0.,elapsed-1.04*position.z);
        float age=min(1.,t*.61);
        vec2 fan=vec2(cos(position.x),sin(position.x))*t*(.16+position.y*.55);
        vec3 p=vec3(fan+vec2(.28*t*t,0.),max(0.,t*(4.8+position.y*1.48-2.98*t)));
        vec4 eye=modelViewMatrix*vec4(p,1.);
        wet=.19*smoothstep(0.,.021,age)*(1.-smoothstep(.23,1.,age));
        gl_PointSize=clamp((82.+age*295.)/max(.2,-eye.z),1.,32.);
        gl_Position=projectionMatrix*eye;
      }`,
      fragmentShader: `
      varying float wet;
      void main(){gl_FragColor=vec4(.86,.96,.99,wet*(1.-smoothstep(0.,.5,length(gl_PointCoord-.5))));}`
    });
    const spray = new T.Points(g, mat);
    spray.name = 'Breath';
    spray.renderOrder = 15;
    return spray;
  }

  function create(T, env, scene, common, wave, control) {
    const group = new T.Group();
    group.name = 'Ocean wildlife';
    scene.add(group);
    // Keep the chart, audio, follow camera and collectible attached to one
    // permanent transform. They do not require a tessellated whale.
    const whale=new T.Group(),view=new T.Frustum(),vp=new T.Matrix4();
    const bound=new T.Sphere(whale.position,7);
    whale.name='Humpback';
    whale.userData.pos={x:0,y:0,z:0,yaw:0};
    group.add(whale);
    let skin,jellies,rays,spray,finish;
    const prepareSkin=()=>live ? (finish??=whaleFinish(T,env)) : null;
    const { path, length } = cruiseRoute(T, env);
    const p = new T.Vector3(),
      ahead = p.clone(),
      behind = p.clone();
    let live;
    function toggle() {
      live = group.visible = control.checked;
      for (const { geometry, baseCount } of env.canopyPatches) {
        geometry.setDrawRange(0, live ? geometry.index.count : baseCount);
      }
    }
    toggle();
    control.addEventListener('change', toggle);
    function update(time, dt, eye, collective) {
      if (!live) return;
      const underwater = eye.position.z < 0;
      eye.updateMatrixWorld();
      view.setFromProjectionMatrix(vp.multiplyMatrices(eye.projectionMatrix,eye.matrixWorldInverse));
      const inRange=underwater&&env._clearance(eye.position.x,eye.position.y)<48;
      if(inRange){
        if(!jellies){
          jellies=makeMedusae(T,env);
          rays=makeShafts(T,env,common.sunlight,common.air);
          group.add(jellies,rays);
        }
        jellies.select(time,eye.position,view);
        rays.visible=true;
      }else if(jellies)jellies.visible=rays.visible=false;
      // Continuous arc-length parameter. Near the PL-01 camera the whale
      // crosses the far side of the trench before returning to the west shelf.
      const distance = (time * 1.32 + length - 11.2) % length;
      const u = distance / length;
      path.getPoint(u, p);
      path.getPoint((u + 0.001) % 1, ahead);
      path.getPoint((u + 0.999) % 1, behind);
      const yaw = Math.atan2(ahead.y - behind.y, ahead.x - behind.x);
      const fix=whale.userData.pos;
      fix.x=p.x;fix.y=p.y;fix.z=p.z;fix.yaw=yaw;
      const d2 = (eye.position.x - p.x) ** 2 + (eye.position.y - p.y) ** 2;
      const boat = common.vessel.value;
      const nearHull = boat.w !== 0 && Math.hypot(p.x - boat.x, p.y - boat.y) < 11;
      const northLane = collective && p.y > 49 && p.x > -55;
      whale.visible = !!whale.userData.follow || (!nearHull && !northLane && d2 < (underwater ? 55 * 55 : 150 * 150));
      if(spray)spray.visible=false;
      // Breathe in open water. Follow the analytic surface at the blowhole.
      const elapsed = (distance - (distance < 105 ? 53 : distance < 165 ? 134 : 193)) / 1.32;
      const rise = 1 - T.MathUtils.smoothstep(Math.abs(elapsed - 0.6), 1.55, 8.4);
      const depth = Math.max(p.z, -2.77 + 0.27 * Math.cos(time * 0.39));
      const bx = p.x + 1.92 * Math.cos(yaw),
        by = p.y + 1.92 * Math.sin(yaw);
      const waveZ = rise > 0 ? wave.sample(bx, by, time).z : 0;
      whale.position.set(p.x, p.y, Math.max(p.z, depth * (1 - rise) + rise * (waveZ - 0.47)));
      whale.rotation.set(0.046 * Math.sin(time * 0.78), 0.026 * Math.sin(time * 1.74 - 0.76), yaw, 'ZYX');
      if(!whale.visible)return;
      const inSight=view.intersectsSphere(bound);
      if(inSight&&!skin){
        skin=new T.Mesh(whaleGeometry(T),prepareSkin());
        skin.name='Humpback skin';
        whale.add(skin);
      }
      if(skin)skin.visible=inSight;
      if (inSight && !underwater && elapsed >= 0 && elapsed < 2.7) {
        if(!spray){spray=makeSpout(T);group.add(spray);}
        spray.visible=true;
        spray.position.set(bx, by, whale.position.z + 0.625);
        spray.material.uniforms.elapsed.value = elapsed;
      }
    }
    return { update, prepareSkin };
  }
  root.MarineWildlife = { appendCanopy, create };
})(window);
