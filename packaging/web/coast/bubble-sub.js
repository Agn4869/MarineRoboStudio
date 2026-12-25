// Single-seat panoramic tourist submersible, metres, +X ahead / +Z up.
// Fixed parts are batched by finish. Only the hatch, glass and rotors move.
(function (global) {
  'use strict';
  function createBubbleSub(T, panorama, env) {
    const V = (...p) => new T.Vector3(...p),
      tau = Math.PI * 2,
      sides = [-1, 1];
    const group = new T.Group();
    group.name = 'Panoramic submersible';
    const seat = [-0.21, 0, -0.58],
      eye = [0.01, 0, 0.42];
    const white = 0xeff3f5,
      pearl = 0xc2cdd2,
      ink = 0x0c141c,
      coal = 0x25323d,
      black = 0x06090b,
      steel = 0x96a6b1,
      chrome = 0xd1e0e8;
    const cyan = 0x6ce5eb,
      amber = 0xffb763;
    const coat = (shine, gloss) =>
      new T.MeshPhongMaterial({ vertexColors: true, side: T.DoubleSide, shininess: shine, specular: gloss });
    const paint = coat(68, 0x414a50),
      trim = coat(36, 0x21252a),
      alloy = coat(95, 0x8f959e);
    const cabin = coat(24, 0x171b1f),
      lit = new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide });
    if (env && env.submerged) for (const m of [paint, trim, alloy]) env.submerged(m);
    const batches = new Map(),
      colors = new Map();
    function add(g, c, m = paint) {
      if (!batches.has(m)) batches.set(m, { p: [], n: [], c: [], i: [] });
      const b = batches.get(m),
        a = g.attributes,
        off = b.p.length / 3;
      if (!colors.has(c)) colors.set(c, new T.Color(c).convertSRGBToLinear());
      const color = colors.get(c);
      for (let i = 0; i < a.position.count; i++) {
        b.p.push(a.position.getX(i), a.position.getY(i), a.position.getZ(i));
        b.n.push(a.normal.getX(i), a.normal.getY(i), a.normal.getZ(i));
        b.c.push(color.r, color.g, color.b);
      }
      if (g.index) for (const j of g.index.array) b.i.push(off + j);
      else for (let i = 0; i < a.position.count; i++) b.i.push(off + i);
    }
    function finish(parent, name, pivot = [0, 0, 0]) {
      for (const [material, b] of batches) {
        const g = new T.BufferGeometry();
        for (const [key, vals] of [
          ['position', b.p],
          ['normal', b.n],
          ['color', b.c]
        ])
          g.setAttribute(key, new T.Float32BufferAttribute(vals, 3));
        g.setIndex(b.i);
        g.translate(-pivot[0], -pivot[1], -pivot[2]);
        const mesh = new T.Mesh(g, material);
        mesh.name = name + ' ' + parent.children.length;
        mesh.receiveShadow = mesh.castShadow = material !== lit;
        parent.add(mesh);
      }
      batches.clear();
    }
    function patch(nx, ny, point, c, m = paint, flip = false) {
      const g = new T.BufferGeometry(),
        p = [],
        i = [];
      for (let j = 0; j <= ny; j++)
        for (let k = 0; k <= nx; k++) {
          p.push(...point(k / nx, j / ny, k, j));
          if (j && k) {
            const a = j * (nx + 1) + k,
              b = a - nx - 1;
            i.push(b - 1, b, a, b - 1, a, a - 1);
          }
        }
      g.setAttribute('position', new T.Float32BufferAttribute(p, 3));
      g.setIndex(flip ? i.reverse() : i);
      g.computeVertexNormals();
      add(g, c, m);
    }
    function roundBox(pos, l, w, h, r, c, m = trim, rotation = null) {
      if (r <= 0.005) {
        const g = new T.BoxGeometry(l, w, h);
        if (rotation) g.applyQuaternion(rotation);
        add(g.translate(...pos), c, m);
        return;
      }
      const x = l / 2 - r,
        y = w / 2 - r;
      const b = Math.min(r * 0.75, h * 0.32);
      const shape = new T.Shape();
      shape.moveTo(x + r - b, y);
      for (let j = 0; j < 4; j++) {
        shape.absarc(j === 1 || j === 2 ? -x : x, j < 2 ? y : -y, r - b, (j * tau) / 4, ((j + 1) * tau) / 4, false);
      }
      const g = new T.ExtrudeGeometry(shape, {
        depth: h - 2 * b,
        bevelSize: b,
        bevelThickness: b,
        bevelSegments: r > 0.025 ? 2 : 1,
        curveSegments: r > 0.025 ? 3 : 2
      });
      g.translate(0, 0, b - h / 2);
      if (rotation) g.applyQuaternion(rotation);
      add(g.translate(...pos), c, m);
    }
    function rod(a, b, r, c = steel, m = alloy, r2 = r, n = 12) {
      const v = V(...a),
        d = V(...b).sub(v);
      const g = new T.CylinderGeometry(r2, r, d.length(), r < 0.008 ? Math.min(n, 7) : n);
      g.applyQuaternion(new T.Quaternion().setFromUnitVectors(V(0, 1, 0), d.normalize()));
      add(g.translate(...v.lerp(V(...b), 0.5).toArray()), c, m);
    }
    function post(x, y, z, r, h, c = steel, m = alloy, n = 24) {
      rod([x, y, z], [x, y, z + h], r, c, m, r, n);
    }
    function hose(points, r, c = steel, m = alloy, n = 22) {
      const path = new T.CatmullRomCurve3(points.map((p) => V(...p)));
      add(new T.TubeGeometry(path, n, r, 7, false), c, m);
    }
    function torus(x, y, z, r, t, c = steel, m = alloy, ry = 0, n = 48) {
      add(new T.TorusGeometry(r, t, 7, n).rotateY(ry).translate(x, y, z), c, m);
    }
    function lathe(path, c, m = paint, n = 72) {
      add(
        new T.LatheGeometry(
          path.map(([r, z]) => new T.Vector2(r, z)),
          n
        ).rotateX(Math.PI / 2),
        c,
        m
      );
    }
    function studs(r, z, n, size = 0.009) {
      for (let i = 0; i < n; i++)
        post(r * Math.cos((tau * i) / n), r * Math.sin((tau * i) / n), z, size, 0.006, steel, alloy, 6);
    }
    // Acrylic pressure sphere, with an uninterrupted forward and lateral field of view.
    const R = 0.93,
      low = -0.504,
      high = 0.835;
    const edgeAt = (z) => Math.sqrt(R * R - z * z);
    const acrylic = new T.MeshPhongMaterial({
      color: 0x152634,
      shininess: 128,
      specular: 0x78959f,
      transparent: true,
      opacity: 0.225,
      depthWrite: false,
      side: T.FrontSide
    });
    // Restrict sky reflections to grazing angles. Looking through the centre the
    // pilot stays visible, even with the dark ocean behind the cabin.
    const hasSky = !!(panorama && panorama.isTexture);
    acrylic.customProgramCacheKey = () => 'bubbleAcrylic' + hasSky;
    acrylic.onBeforeCompile = (sh) => {
      if (hasSky) sh.uniforms.portSky = { value: panorama };
      sh.fragmentShader =
        (hasSky ? 'uniform sampler2D portSky;\n' : '') +
        sh.fragmentShader.replace(
          '#include <output_fragment>',
          `
      vec3 gaze=normalize(vViewPosition);
      vec3 refl=inverseTransformDirection(reflect(-gaze,normal),viewMatrix);
      float rim=pow(1.-clamp(dot(gaze,normal),0.,1.),2.35);
      float wet=1.-smoothstep(-.69,.04,cameraPosition.z);
      vec3 horizon=vec3(.24,.4,.46);
      ${
        hasSky
          ? `vec2 domeUV=vec2(atan(refl.y,refl.x)*.159155+.22,.5+asin(clamp(abs(refl.z),0.,1.))*.31831);
        horizon=texture2D(portSky,domeUV).rgb;`
          : ''
      }
      horizon=mix(vec3(.012,.047,.066),horizon,smoothstep(-.045,.245,refl.z));
      vec3 tint=mix(vec3(1.),vec3(.25,.54,.62),wet);
      outgoingLight=.53*outgoingLight+horizon*tint*(.18+.46*rim)+vec3(.009,.023,.03);
      diffuseColor.a=clamp(.285-.117*wet+.78*rim+.14*smoothstep(.68,.98,refl.z),.12,.94);
      #include <output_fragment>
    `
        );
    };
    const top = Math.acos(high / R);
    const dome = new T.Mesh(
      new T.SphereGeometry(R, 96, 42, 0, tau, top, Math.acos(low / R) - top).rotateX(Math.PI / 2),
      acrylic
    );
    dome.name = 'Panoramic acrylic';
    dome.renderOrder = 2;
    group.add(dome);
    // Formed pressure hull, polished retaining rings and thin compression seals.
    lathe(
      [
        [0, -0.782],
        [0.322, -0.763],
        [0.501, -0.714],
        [0.638, -0.654],
        [0.743, -0.581],
        [0.786, -0.524],
        [0.795, -0.485]
      ],
      white
    );
    lathe(
      [
        [0.793, -0.548],
        [0.806, -0.524],
        [0.815, -0.479],
        [0.818, -0.455],
        [0.799, -0.453],
        [0.769, -0.481],
        [0.731, -0.527],
        [0.66, -0.593],
        [0, -0.61]
      ],
      ink,
      cabin
    );
    torus(0, 0, -0.457, 0.811, 0.012, coal, trim, 0, 96);
    torus(0, 0, -0.52, 0.803, 0.008, chrome, alloy, 0, 96);
    lathe(
      [
        [0.428, 0.816],
        [0.443, 0.829],
        [0.443, 0.852],
        [0.427, 0.86],
        [0.356, 0.86],
        [0.336, 0.839]
      ],
      ink,
      trim
    );
    lathe(
      [
        [0.439, 0.837],
        [0.457, 0.844],
        [0.456, 0.866],
        [0.431, 0.885],
        [0.374, 0.903],
        [0.332, 0.903],
        [0.328, 0.832],
        [0.337, 0.819]
      ],
      white
    );
    torus(0, 0, 0.904, 0.345, 0.009, black, trim);
    torus(0, 0, 0.842, 0.448, 0.006, steel, alloy);
    studs(0.394, 0.895, 20);
    // Form a pair of asymmetric torpedo hulls around the viewing sphere. The
    // split surfaces leave actual open wells for the two vertical thrusters.
    const wellX = 0.574,
      wellY = 0.985,
      bore = 0.143;
    const stations = [
      [-1.425, 0.948, 0.19, -0.305, 0.191],
      [-1.335, 0.955, 0.273, -0.285, 0.315],
      [-1.17, 0.96, 0.298, -0.277, 0.361],
      [-0.61, 0.952, 0.303, -0.266, 0.362],
      [0.04, 0.966, 0.29, -0.27, 0.359],
      [0.574, 0.985, 0.268, -0.279, 0.342],
      [0.862, 0.958, 0.246, -0.283, 0.31],
      [1.12, 0.89, 0.205, -0.318, 0.257],
      [1.35, 0.812, 0.148, -0.367, 0.188],
      [1.506, 0.756, 0.066, -0.414, 0.102],
      [1.55, 0.746, 0.002, -0.434, 0.003]
    ];
    function station(x) {
      const j = Math.max(
        1,
        stations.findIndex((p) => p[0] >= x)
      );
      const a = stations[j - 1],
        b = stations[j],
        prev = stations[Math.max(0, j - 2)],
        next = stations[Math.min(stations.length - 1, j + 1)];
      const span = b[0] - a[0],
        f = (x - a[0]) / span;
      return a.map((val, i) => {
        const u = (b[i] - prev[i]) / (b[0] - prev[0]),
          v = (next[i] - val) / (next[0] - a[0]);
        return val + (b[i] - val) * f * f * (3 - 2 * f) + f * (1 - f) * span * ((1 - f) * u - f * v);
      });
    }
    const sections = [];
    function rows(a, b, n) {
      for (let i = 0; i < n; i++) sections.push(station(a + ((b - a) * i) / n));
    }
    rows(-1.425, -1.17, 7);
    rows(-1.17, wellX - bore, 17);
    for (let i = 0; i < 24; i++) sections.push(station(wellX - bore * Math.cos((Math.PI * i) / 24)));
    rows(wellX + bore, 1.35, 13);
    rows(1.35, 1.55, 10);
    sections.push(station(1.55));
    const propellers = [];
    for (const d of sides) {
      for (const flank of sides) {
        patch(
          22,
          sections.length - 1,
          (v, u, k, j) => {
            const [x, y, w, z, h] = sections[j];
            const dx = x - wellX;
            const gap =
              Math.abs(dx) <= bore
                ? Math.asin((Math.sqrt(Math.max(0, bore * bore - dx * dx)) + flank * (wellY - y)) / w)
                : 0;
            const t = gap + (Math.PI - 2 * gap) * v;
            return [
              x,
              d * (y + flank * w * Math.sin(t)),
              z + h * Math.sign(Math.cos(t)) * Math.abs(Math.cos(t)) ** 0.78
            ];
          },
          white,
          paint,
          d * flank > 0
        );
      }
      const y = wellY * d;
      patch(
        48,
        1,
        (u, t) => [wellX + 0.143 * Math.cos(tau * u), y + 0.143 * Math.sin(tau * u), -0.627 + t * 0.716],
        ink,
        trim,
        true
      );
      const wellLips = [
        [-0.626, -0.565],
        [0.015, 0.089]
      ];
      for (const [bottom, z] of wellLips) {
        patch(
          48,
          1,
          (u, t) => [
            wellX + (0.145 + t * 0.028) * Math.cos(tau * u),
            y + (0.145 + t * 0.028) * Math.sin(tau * u),
            z + (bottom - z) * t
          ],
          coal,
          trim
        );
        torus(wellX, y, z, 0.144, 0.009, coal, trim);
      }
      for (let j = -3; j <= 3; j++) {
        const span = Math.sqrt(0.14 ** 2 - (j * 0.032) ** 2);
        rod(
          [wellX - span, y + j * 0.032, 0.084],
          [wellX + span, y + j * 0.032, 0.084],
          0.0045,
          ink,
          trim,
          0.0045,
          6
        );
      }
      post(wellX, y, -0.338, 0.039, 0.353, coal, trim);
      for (const offset of sides) rod([wellX, y, -0.22], [wellX, y + 0.15 * offset, -0.23], 0.014, coal, trim);
      propellers.push({ p: [wellX, y, 0.008], r: 0.133, lift: true, d });
      // Rubber rubbing strip and narrow polished hull seam.
      for (const [zShift, r, c, mat] of [
        [-0.046, 0.022, ink, trim],
        [-0.012, 0.005, steel, alloy]
      ]) {
        hose(
          sections.filter((p, j) => !(j % 3)).map(([x, cy, w, z]) => [x, d * (cy + w - 0.001), z + zShift]),
          r,
          c,
          mat,
          56
        );
      }
      for (const x of [-1.23, 1.173]) {
        const [, cy, w, z, h] = station(x);
        hose(
          Array.from({ length: 29 }, (_, j) => {
            const a = (tau * j) / 28;
            return [x, d * (cy + w * Math.sin(a)), z + h * Math.sign(Math.cos(a)) * Math.abs(Math.cos(a)) ** 0.78];
          }),
          0.004,
          steel,
          trim,
          42
        );
      }
      // Rear tunnel thruster with fairing, stator vanes and protective grille.
      const aft = 0.948 * d;
      const ring = [
        [-1.319, 0.226],
        [-1.383, 0.238],
        [-1.585, 0.23],
        [-1.634, 0.223],
        [-1.648, 0.207],
        [-1.646, 0.184],
        [-1.616, 0.177],
        [-1.39, 0.18]
      ];
      patch(
        52,
        ring.length - 1,
        (u, v, k, j) => {
          const [x, r] = ring[j];
          return [x, aft + r * Math.cos(tau * u), -0.305 + r * Math.sin(tau * u)];
        },
        pearl,
        paint,
        true
      );
      torus(-1.644, aft, -0.305, 0.2, 0.012, coal, trim, Math.PI / 2);
      rod([-1.436, aft, -0.305], [-1.361, aft, -0.305], 0.193, black, trim, 0.2, 44);
      rod([-1.615, aft, -0.305], [-1.394, aft, -0.305], 0.062, steel, trim, 0.075, 24);
      for (let j = 0; j < 6; j++) {
        const a = (tau * j) / 6;
        rod(
          [-1.63, aft, -0.305],
          [-1.633, aft + 0.19 * Math.cos(a), -0.305 + 0.19 * Math.sin(a)],
          0.006,
          coal,
          trim
        );
      }
      torus(-1.632, aft, -0.305, 0.086, 0.005, ink, trim, Math.PI / 2, 36);
      propellers.push({ p: [-1.543, aft, -0.305], r: 0.174, lift: false, d });

      // White cast dive lights. Each lamp has a fluted bezel, glint and 7 LEDs.
      const ly = 0.86 * d;
      roundBox([1.056, ly, -0.124], 0.169, 0.119, 0.104, 0.018, pearl, paint);
      const lamp = (a, b, r, c, m, r2 = r) =>
        rod([a, ly, -0.034 - (a - 1.16) * 0.29], [b, ly, -0.034 - (b - 1.16) * 0.29], r, c, m, r2, 32);
      lamp(0.954, 1.121, 0.072, white, paint, 0.089);
      lamp(0.945, 0.957, 0.068, steel, alloy);
      lamp(0.941, 0.949, 0.058, coal, trim);
      lamp(0.931, 0.945, 0.027, ink, trim);
      lamp(0.921, 0.934, 0.016, steel, alloy);
      hose(
        [
          [0.93, ly, 0.033],
          [0.891, ly, 0.04],
          [0.867, ly, 0.029],
          [0.856, ly, -0.006]
        ],
        0.009,
        black,
        trim,
        9
      );
      for (const a of [0.98, 1.008, 1.036]) lamp(a, a + 0.008, 0.077 + (a - 0.98) * 0.094, pearl, paint);
      for (let j = 0; j < 6; j++) {
        const a = (j * tau) / 6,
          vy = ly + 0.048 * Math.cos(a),
          vz = 0.048 * Math.sin(a);
        rod(
          [0.939 + 0.279 * vz, vy, 0.029 + 0.96 * vz],
          [0.944 + 0.279 * vz, vy, 0.028 + 0.96 * vz],
          0.005,
          chrome,
          alloy,
          0.005,
          6
        );
      }
      lamp(1.119, 1.147, 0.09, coal, trim, 0.086);
      lamp(1.146, 1.16, 0.077, chrome, alloy, 0.074);
      lamp(1.16, 1.164, 0.067, ink, trim);
      for (let j = 0; j < 7; j++) {
        const a = (tau * j) / 6,
          r = j === 6 ? 0 : 0.041,
          v = r * Math.sin(a);
        const p = [1.166 + v * 0.279, ly + r * Math.cos(a), -0.036 + v * 0.96];
        rod(p, [p[0] + 0.005, p[1], p[2] - 0.001], 0.014, 0xc7f4ff, lit, 0.012, 10);
      }
      // Twin landing runners, pressure hull attachment saddles and tow eyes.
      const sy = 0.652 * d;
      hose(
        [
          [-1.303, d * 0.814, -0.438],
          [-1.264, sy, -0.741],
          [-1.139, sy, -0.815],
          [-0.22, sy, -0.815],
          [0.933, sy, -0.815],
          [1.095, sy, -0.731],
          [1.16, d * 0.817, -0.45]
        ],
        0.038,
        steel,
        alloy,
        36
      );
      for (const x of [-1.08, -0.37, 0.416, 0.947]) {
        rod([x, sy, -0.796], [x, 0.809 * d, -0.451], 0.032, steel);
        if (Math.abs(x) < 0.5) rod([x, sy, -0.806], [x, 0.444 * d, -0.542], 0.027, coal, trim);
        rod([x, sy, -0.806], [x, 0.679 * d, -0.748], 0.043, coal, trim);
      }
      roundBox([-0.094, sy, -0.847], 2.125, 0.102, 0.02, 0.009, ink, trim);
      torus(1.324, 0.792 * d, -0.165, 0.031, 0.008, chrome, alloy, Math.PI / 2, 24);
      rod([1.294, 0.792 * d, -0.225], [1.324, 0.792 * d, -0.188], 0.021, steel);
      // Deck seams, lateral navigation lights and flush inspection fittings.
      const railLine = [];
      for (let j = 0; j <= 18; j++) {
        const x = -1.21 + j * 0.12,
          [, cy, w, z, h] = station(x);
        railLine.push([x, d * (cy + 0.79 * w), z + h * 0.684]);
      }
      hose(railLine, 0.004, steel, trim, 36);
      rod([0.055, 1.225 * d, -0.161], [0.055, 1.253 * d, -0.161], 0.049, coal, trim, 0.044, 20);
      rod(
        [0.055, 1.253 * d, -0.161],
        [0.055, 1.261 * d, -0.161],
        0.029,
        d === 1 ? 0x54e3ab : 0xff694c,
        lit,
        0.026,
        16
      );
      for (let i = 0; i < 5; i++) {
        const x = -1.089 + 0.046 * i;
        rod([x, d * 1.246, -0.23], [x + 0.039, d * 1.234, -0.141], 0.007, ink, trim);
      }
      // Tapered roof rails extend down the aft shoulders to form the white arch.
      const arch = [
        [-1.492, 0.772, -0.041, 0.175],
        [-1.454, 0.761, 0.047, 0.2],
        [-1.304, 0.711, 0.23, 0.209],
        [-1.05, 0.62, 0.452, 0.219],
        [-0.783, 0.518, 0.696, 0.225],
        [-0.61, 0.443, 0.833, 0.2],
        [-0.472, 0.395, 0.891, 0.163],
        [-0.264, 0.337, 0.898, 0.136],
        [-0.136, 0.312, 0.865, 0.121]
      ];
      const rail = new T.CatmullRomCurve3(arch.map(([x, y, z]) => V(x, y, z)));
      const width = new T.CatmullRomCurve3(arch.map(([x, y, z, w]) => V(x, w, z)));
      patch(
        24,
        48,
        (u, v) => {
          const p = rail.getPoint(v),
            t = rail.getTangent(v),
            w = width.getPoint(v).y;
          const k = Math.cos(tau * u),
            l = Math.sin(tau * u),
            a = Math.sign(k) * Math.abs(k) ** 0.46,
            b = Math.sign(l) * Math.abs(l) ** 0.46;
          return [p.x - t.z * b * 0.084, d * (p.y + a * w * 0.5), p.z + t.x * b * 0.084];
        },
        white,
        paint,
        d < 0
      );
      const railAt = (v, across, up) => {
        const p = rail.getPoint(v),
          t = rail.getTangent(v);
        return [p.x - t.z * up, d * (p.y + across * width.getPoint(v).y * 0.5), p.z + t.x * up];
      };
      hose(
        [0.33, 0.37, 0.56, 0.754, 0.789].map((v, j) => railAt(v, 0.59, j === 0 || j === 4 ? 0.069 : 0.124)),
        0.012,
        chrome,
        alloy,
        24
      );
      for (const j of [0, 1, 2, 3]) {
        const u = 0.474 + j * 0.035;
        hose(
          [railAt(u, 1, -0.047), railAt(u + 0.012, 1.018, 0.002), railAt(u + 0.025, 1, 0.048)],
          0.008,
          ink,
          trim,
          6
        );
      }
      // Dark aft flank, subdivided into a recessed induction panel.
      const panel = new T.Shape();
      panel.moveTo(-1.361, 0.007);
      panel.quadraticCurveTo(-1.396, 0.049, -1.269, 0.151);
      panel.lineTo(-0.627, 0.713);
      panel.quadraticCurveTo(-0.546, 0.756, -0.531, 0.683);
      panel.lineTo(-0.39, 0.012);
      panel.closePath();
      const infill = new T.ExtrudeGeometry(panel, {
        bevelThickness: 0.007,
        bevelSize: 0.012,
        bevelSegments: 3,
        depth: 0.036
      });
      infill.rotateX(Math.PI / 2);
      const pos = infill.attributes.position;
      for (let k = 0; k < pos.count; k++) pos.setY(k, pos.getY(k) + d * (0.778 - 0.38 * pos.getZ(k)));
      infill.computeVertexNormals();
      add(infill, ink, trim);
      for (const x of [-1.248, -1.15, -1.052, -0.954, -0.856]) {
        const top = 0.03 + (x + 1.292) * 0.777;
        rod(
          [x, d * (0.778 - 0.38 * 0.073) + 0.015 * d, 0.073],
          [x + 0.063, d * (0.778 - 0.38 * top) + 0.016 * d, top],
          0.008,
          coal,
          trim
        );
      }
    }
    // The aft maintenance deck bridges the floats behind the pressure sphere.
    roundBox([-1.02, 0, -0.259], 0.911, 1.752, 0.533, 0.127, white, paint);
    roundBox([-1.189, 0, 0.045], 0.55, 1.395, 0.107, 0.026, pearl, paint);
    for (const d of sides) {
      rod([-1.481, 0.55 * d, -0.29], [-1.486, 0.55 * d, -0.29], 0.069, black, trim, 0.069, 28);
      rod([-1.486, 0.55 * d, -0.29], [-1.492, 0.55 * d, -0.29], 0.054, 0xa52c23, paint, 0.05, 28);
    }
    roundBox([-1.462, 0, -0.246], 0.062, 0.72, 0.216, 0.023, ink, trim);
    for (let i = 0; i < 5; i++) roundBox([-1.496, 0, -0.33 + 0.041 * i], 0.023, 0.686, 0.017, 0.005, coal, trim);
    // Arched service fairing, inset carbon spine and removable inspection lid.
    const roof = [
      [-1.456, 0.775, 0.047],
      [-1.304, 0.711, 0.23],
      [-1.05, 0.62, 0.452],
      [-0.783, 0.518, 0.696],
      [-0.61, 0.443, 0.833],
      [-0.472, 0.395, 0.891],
      [-0.346, 0.358, 0.893]
    ];
    const spine = new T.CatmullRomCurve3(roof.map((p) => V(...p)));
    const onRoof = (u, v, z) => {
      const p = spine.getPoint(v);
      return [p.x, (u * 2 - 1) * p.y, p.z + z + 0.048 * Math.sin(Math.PI * u)];
    };
    patch(18, 28, (u, v) => onRoof(u, v, 0.023), white, paint, true);
    patch(16, 25, (u, v) => onRoof(u, v, -0.066), coal, trim);
    patch(18, 1, (u, v) => onRoof(u, 0, 0.023 - 0.089 * v), pearl, paint);
    patch(18, 1, (u, v) => onRoof(u, 1, 0.023 - 0.089 * v), pearl, paint, true);
    for (const d of sides) {
      hose(
        [0, 0.3, 0.54, 0.72, 0.89, 0.96].map((s) => onRoof(d < 0 ? 0.095 : 0.905, s, 0.037)),
        0.005,
        steel,
        trim,
        28
      );
    }
    patch(12, 12, (u, v) => onRoof(0.22 + 0.56 * u, 0.51 + 0.335 * v, 0.028), pearl, paint, true);
    const cap = V(...onRoof(0.5, 0.714, 0.029));
    const axis = spine
      .getTangent(0.714)
      .cross(V(0, 1, 0))
      .normalize();
    rod(
      cap.clone().addScaledVector(axis, -0.012).toArray(),
      cap.clone().addScaledVector(axis, 0.009).toArray(),
      0.074,
      ink,
      trim,
      0.074,
      36
    );
    rod(
      cap.clone().addScaledVector(axis, 0.009).toArray(),
      cap.clone().addScaledVector(axis, 0.016).toArray(),
      0.058,
      steel,
      alloy,
      0.055,
      36
    );
    for (const d of sides) {
      patch(8, 12, (u, v) => onRoof(0.5 + d * (0.063 + 0.273 * u), 0.1 + 0.257 * v, 0.026), coal, trim, true);
      for (let i = 0; i < 8; i++) {
        const v = 0.12 + i * 0.031;
        hose(
          [0.077, 0.151, 0.235, 0.326].map((u) => onRoof(0.5 + d * u, v, 0.03)),
          0.006,
          0x565d60,
          trim,
          6
        );
      }
    }
    // Seat frame and footwell. Sitting hip reference is 80 mm above the cushion.
    post(0, 0, -0.62, 0.659, 0.041, coal, cabin, 64);
    post(0, 0, -0.583, 0.624, 0.005, 0x192328, cabin, 64);
    for (const d of sides) {
      roundBox([0.171, d * 0.116, -0.574], 0.426, 0.159, 0.012, 0.008, 0x33424a, cabin);
      for (let j = 0; j < 7; j++)
        rod([0.083 + j * 0.043, d * 0.064, -0.566], [0.083 + j * 0.043, d * 0.171, -0.566], 0.004, steel);
      rod([-0.389, d * 0.187, -0.564], [-0.357, d * 0.187, -0.173], 0.024, steel);
      rod([-0.079, d * 0.181, -0.57], [-0.105, d * 0.181, -0.174], 0.019, steel);
      roundBox([-0.249, d * 0.185, -0.531], 0.398, 0.049, 0.072, 0.018, ink, cabin);
      roundBox([-0.249, d * 0.185, -0.559], 0.407, 0.066, 0.015, 0.007, steel, alloy);
    }
    roundBox([-0.214, 0, -0.207], 0.452, 0.511, 0.069, 0.043, ink, cabin);
    roundBox([-0.193, 0, -0.162], 0.451, 0.479, 0.084, 0.047, 0x39444a, cabin);
    const tilt = new T.Quaternion().setFromAxisAngle(V(0, 1, 0), -0.092);
    roundBox([-0.461, 0, 0.072], 0.087, 0.508, 0.536, 0.042, ink, cabin, tilt);
    roundBox([-0.434, 0, 0.072], 0.078, 0.469, 0.498, 0.036, 0x394655, cabin, tilt);
    for (let j = 0; j < 5; j++)
      roundBox([-0.398 - j * 0.007, 0, -0.068 + j * 0.078], 0.046, 0.32, 0.069, 0.019, 0x414f5a, cabin, tilt);
    for (const d of sides) {
      rod([-0.472, 0.087 * d, 0.224], [-0.488, 0.087 * d, 0.414], 0.012, steel);
      roundBox([-0.396, d * 0.226, 0.064], 0.096, 0.083, 0.423, 0.039, 0x202d34, cabin, tilt);
      roundBox([-0.184, d * 0.304, -0.023], 0.39, 0.103, 0.071, 0.037, ink, cabin);
      rod([-0.297, d * 0.246, -0.2], [-0.297, d * 0.305, -0.023], 0.021, steel);
      post(0.008, d * 0.31, 0, 0.045, 0.021, coal, cabin);
      rod([0.008, d * 0.31, 0.02], [0.052, d * 0.304, 0.132], 0.018, ink, cabin, 0.024);
      post(0.051, d * 0.304, 0.125, 0.024, 0.01, d > 0 ? amber : cyan, lit);
    }
    roundBox([-0.47, 0, 0.423], 0.103, 0.311, 0.165, 0.048, coal, cabin, tilt);
    // Two angled instrument pods, below the direct sightline to the sea floor.
    for (const d of sides) {
      const p = V(0.346, d * 0.415, 0.002),
        n = V(...eye)
          .sub(p)
          .normalize();
      const right = V(0, 0, 1).cross(n).normalize(),
        up = n.clone().cross(right);
      const q = new T.Quaternion().setFromRotationMatrix(new T.Matrix4().makeBasis(right, up, n));
      const on = (x, y, z) =>
        p.clone().addScaledVector(right, x).addScaledVector(up, y).addScaledVector(n, z).toArray();
      roundBox(on(0, 0, -0.027), 0.302, 0.206, 0.051, 0.022, coal, cabin, q);
      roundBox(on(-0.012, 0.007, 0.001), 0.245, 0.164, 0.008, 0.006, black, cabin, q);
      roundBox(on(-0.012, 0.007, 0.005), 0.23, 0.15, 0.003, 0.003, 0x0e2a32, cabin, q);
      rod(on(0, 0, -0.048), [0.284, 0.399 * d, -0.568], 0.047, coal, cabin, 0.072);
      if (d > 0) {
        for (const r of [0.019, 0.038, 0.057]) {
          const g = new T.TorusGeometry(r, 0.0008, 4, 36).applyQuaternion(q);
          add(g.translate(...on(-0.046, 0.005, 0.008)), 0x478690, lit);
        }
        rod(on(-0.046, 0.005, 0.009), on(-0.083, 0.049, 0.009), 0.001, cyan, lit, 0.001, 5);
        for (const [x, y] of [
          [-0.078, 0.035],
          [-0.066, -0.012],
          [-0.009, 0.02]
        ])
          rod(on(x, y, 0.008), on(x, y, 0.01), 0.0027, amber, lit, 0.0027, 8);
        for (let i = 0; i < 7; i++) {
          const y = 0.032 - i * 0.012;
          rod(on(0.034, y, 0.008), on(0.055 + 0.021 * Math.cos(i * 0.87), y, 0.008), 0.002, cyan, lit, 0.002, 6);
        }
      } else {
        for (let i = 0; i < 15; i++) {
          const x = -0.101 + i * 0.0125,
            y = 0.008 + 0.024 * Math.sin(0.77 * i + d);
          rod(
            on(x, y, 0.008),
            on(x + 0.0125, 0.008 + 0.024 * Math.sin(0.77 * (i + 1) + d), 0.008),
            0.0016,
            cyan,
            lit,
            0.0016,
            6
          );
          roundBox(
            on(x, -0.046, 0.009),
            0.007,
            0.008 + 0.013 * Math.abs(Math.sin(i * 0.7)),
            0.001,
            0.0003,
            i > 11 ? amber : cyan,
            lit,
            q
          );
        }
      }
      for (let j = 0; j < 4; j++) {
        if (d < 0)
          rod(
            on(-0.105 + 0.047 * j, 0.061, 0.009),
            on(-0.073 + 0.047 * j, 0.061, 0.009),
            0.0024,
            j === 0 ? amber : cyan,
            lit
          );
        rod(
          on(0.127, 0.065 - j * 0.041, 0.001),
          on(0.127, 0.065 - j * 0.041, 0.014),
          0.009,
          j === 3 ? amber : steel,
          j === 3 ? lit : alloy
        );
        const x = j % 2 ? 0.128 : -0.131,
          y = j < 2 ? 0.089 : -0.088;
        rod(on(x, y, -0.001), on(x, y, 0.003), 0.0042, steel, alloy, 0.0042, 6);
      }
    }
    finish(group, 'Shell and cockpit');

    // O-ring, split hinges, coaming and locking handwheel are independent of the glass.
    const hatch = new T.Group(),
      pivot = [-0.36, 0, 0.919];
    hatch.name = 'Egress hatch';
    group.add(hatch);
    hatch.position.set(...pivot);
    lathe(
      [
        [0, 0.915],
        [0.323, 0.906],
        [0.357, 0.907],
        [0.363, 0.932],
        [0.346, 0.955],
        [0.287, 0.978],
        [0.161, 0.992],
        [0, 0.998]
      ],
      white
    );
    post(0, 0, 0.89, 0.316, 0.022, ink, cabin, 56);
    post(0, 0, 0.887, 0.276, 0.009, coal, cabin, 56);
    torus(0, 0, 0.895, 0.302, 0.009, black, trim);
    torus(0, 0, 0.846, 0.154, 0.012, steel, alloy);
    post(0, 0, 0.826, 0.036, 0.067, pearl, alloy);
    for (let i = 0; i < 4; i++)
      rod([0, 0, 0.847], [0.153 * Math.cos((i * tau) / 4), 0.153 * Math.sin((i * tau) / 4), 0.847], 0.009, steel);
    post(0, 0, 0.991, 0.126, 0.008, ink, trim, 48);
    post(0, 0, 0.998, 0.101, 0.008, pearl, alloy, 48);
    rod([-0.065, 0, 1.011], [0.065, 0, 1.011], 0.012, coal, trim);
    studs(0.294, 0.977, 12, 0.008);
    for (const d of sides) {
      rod([-0.358, d * 0.058, 0.917], [-0.358, d * 0.163, 0.917], 0.027, chrome);
      roundBox([-0.322, d * 0.114, 0.926], 0.09, 0.065, 0.037, 0.012, coal, trim);
    }
    finish(hatch, 'Hatch', pivot);
    function setHatch(open01 = 0) {
      hatch.rotation.y = -1.54 * T.MathUtils.clamp(open01, 0, 1);
    }
    // One shared swept-blade rotor for both stern thrusters and both lift ducts.
    for (let j = 0; j < 5; j++) {
      patch(
        14,
        8,
        (u, v) => {
          const r = 0.284 + 0.688 * Math.sin(0.5 * Math.PI * v);
          const chord = (0.231 + 0.334 * v) * Math.sqrt(Math.max(0, 1 - v ** 4));
          const a = u * tau;
          const t = (j * tau) / 5 + 0.53 * v + (0.5 * chord * Math.cos(a)) / r;
          return [r * Math.cos(t), r * Math.sin(t), 0.23 * chord * Math.cos(a) + 0.04 * chord * Math.sin(a)];
        },
        steel,
        alloy
      );
    }
    post(0, 0, -0.17, 0.305, 0.34, coal, alloy, 20);
    post(0, 0, 0.166, 0.194, 0.081, chrome, alloy, 12);
    const fan = new T.Group();
    finish(fan, 'Rotor');
    const units = propellers.map(({ p, r, lift, d }) => {
      const part = fan.clone();
      part.name = lift ? 'Lift thruster' : 'Cruise thruster';
      part.position.set(...p);
      part.scale.setScalar(r);
      if (!lift) part.rotation.y = -Math.PI / 2;
      group.add(part);
      return { part, d, lift };
    });
    function update(t = 0, dt = 0, throttle = 0, inside = false) {
      dome.visible = !inside;
      const speed = T.MathUtils.clamp(throttle, -1, 1);
      for (const { part, d, lift } of units) {
        const rpm = lift ? 3.5 + 1.2 * Math.sin(t * 0.8 + d) : speed * 20;
        part.rotation.z = (part.rotation.z + d * rpm * dt) % tau;
      }
    }
    return { group, seat, eye, update, setHatch };
  }
  global.createBubbleSub = createBubbleSub;
})(window);
