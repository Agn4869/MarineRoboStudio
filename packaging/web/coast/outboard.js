// 40 hp outboard. Coordinates are in metres, relative to the transom at the waterline.
// +X forward, +Y port, +Z up. Each articulated part has its own GLB-ready pivot.
(function (global) {
  'use strict';
  // The template is never inserted into a scene. Clones share geometry and
  // finishes while retaining independent steering, trim and propeller pivots.
  const templates = new WeakMap();
  const cruisingTemplates = new WeakMap();
  function createOutboard(T, panorama, { detail = 'full' } = {}) {
    const cruising = detail === 'medium';
    const library = cruising ? cruisingTemplates : templates;
    if (!library.has(T)) library.set(T, new WeakMap());
    const cache = library.get(T);
    const sky = panorama && panorama.isTexture ? panorama : T;
    if (!cache.has(sky)) cache.set(sky, buildOutboard(T, panorama, cruising));
    const group = cache.get(sky).clone(true);
    const tilt = group.getObjectByName('Trim hinge');
    const engine = group.getObjectByName('Steering spindle');
    const rotor = group.getObjectByName('Three blade propeller');
    function setPose(angleRad = 0, propAngle = 0, tilt01 = 0) {
      engine.rotation.z = angleRad;
      rotor.rotation.x = propAngle;
      tilt.rotation.y = 1.16 * T.MathUtils.clamp(tilt01, 0, 1);
    }
    return { group, setPose };
  }
  function buildOutboard(T, panorama, cruising) {
    const V = (...v) => new T.Vector3(...v),
      tau = Math.PI * 2;
    const gloss = 0x141821,
      graphite = 0x252a33,
      carbon = 0x171c24,
      rubber = 0x0b1015,
      black = 0x04070a;
    const nickel = 0x99a2af,
      inox = 0xd4dbe0,
      white = 0xf4f7fc,
      gold = 0xd5a656,
      red = 0xe12029;
    const finishes = [
      [0.2, 0.41],
      [0.4, 0.36],
      [0.235, 0.81],
      [0.69, 0.06],
      [0.31, 0.12]
    ].map(
      ([roughness, metalness]) =>
        new T.MeshStandardMaterial({ roughness, metalness, vertexColors: true, side: T.DoubleSide })
    );
    // The simulation's panorama uses a Z-up horizon. Retain real PBR materials
    // for the model viewer / GLB export, and reuse that same sky at sea.
    if (panorama && panorama.isTexture)
      for (const i of [0, 2]) {
        const mat = finishes[i];
        mat.customProgramCacheKey = () => 'outboardSky' + i;
        mat.onBeforeCompile = (shader) => {
          shader.uniforms.outboardSky = { value: panorama };
          shader.fragmentShader =
            'uniform sampler2D outboardSky;\n' +
            shader.fragmentShader.replace(
              '#include <output_fragment>',
              `
          vec3 eye=normalize(vViewPosition);
          vec3 reflec=inverseTransformDirection(reflect(-eye,normal),viewMatrix);
          vec2 coord=vec2(atan(reflec.y,reflec.x)*.159155+.22,.5+asin(clamp(abs(reflec.z),0.,1.))*.31831);
          vec3 sky=texture2D(outboardSky,coord).rgb;
          vec3 env=mix(vec3(.045,.101,.131),sky,smoothstep(-.025,.075,reflec.z));
          float rim=pow(1.-max(dot(eye,normal),0.),3.);
          outgoingLight+=env*(${i === 0 ? '.085+.29*rim' : '.45+.33*rim'});
          #include <output_fragment>
        `
            );
        };
      }
    function node(parent, name, pivot = [0, 0, 0], origin = [0, 0, 0]) {
      const g = new T.Group();
      g.name = name;
      g.position.copy(V(...pivot).sub(V(...origin)));
      if (parent) parent.add(g);
      return g;
    }
    const hinge = [-0.04, 0, 0.49],
      axis = [-0.166, 0, 0],
      hub = [-0.445, 0, -0.29];
    const group = node(null, 'Outboard 40');
    const tilt = node(group, 'Trim hinge', hinge);
    const engine = node(tilt, 'Steering spindle', axis, hinge);
    const rotor = node(engine, 'Three blade propeller', hub, axis);
    const batches = new Map(),
      colors = new Map();
    // In the cruising view the fasteners and conduit share the satin finish of
    // the bracket. Preserve their vertex colours, the lacquer and the decals.
    const cruisingFinish = [0, 1, 1, 1, 4];
    function add(g, color, finish = 1) {
      if (cruising) finish = cruisingFinish[finish];
      if (!batches.has(finish)) batches.set(finish, { pos: [], norm: [], rgb: [], idx: [] });
      const b = batches.get(finish),
        a = g.attributes,
        base = b.pos.length / 3;
      if (!colors.has(color)) colors.set(color, new T.Color(color).convertSRGBToLinear());
      const c = colors.get(color);
      for (let i = 0; i < a.position.count; i++) {
        b.pos.push(a.position.getX(i), a.position.getY(i), a.position.getZ(i));
        b.norm.push(a.normal.getX(i), a.normal.getY(i), a.normal.getZ(i));
        b.rgb.push(c.r, c.g, c.b);
      }
      if (g.index) for (const i of g.index.array) b.idx.push(i + base);
      else for (let i = 0; i < a.position.count; i++) b.idx.push(i + base);
    }
    function finish(parent, pivot, name) {
      for (const [f, b] of batches) {
        const geo = new T.BufferGeometry();
        for (const [role, data] of [
          ['position', b.pos],
          ['normal', b.norm],
          ['color', b.rgb]
        ])
          geo.setAttribute(role, new T.Float32BufferAttribute(data, 3));
        geo.setIndex(b.idx);
        geo.translate(-pivot[0], -pivot[1], -pivot[2]);
        const mesh = new T.Mesh(geo, finishes[f]);
        mesh.name = name + ' ' + ['enamel', 'casting', 'steel', 'rubber', 'graphics'][f];
        mesh.castShadow = mesh.receiveShadow = true;
        parent.add(mesh);
      }
      batches.clear();
    }
    function tube(points, r, c = black, f = 3, n = 28) {
      const curve = new T.CatmullRomCurve3(points.map((p) => V(...p)));
      const sections = cruising ? Math.max(4, Math.ceil(n / 3)) : n;
      add(new T.TubeGeometry(curve, sections, r, cruising ? 5 : 10, false), c, f);
    }
    function rod(a, b, r, c = nickel, f = 2, r2 = r, n = 20) {
      const v = V(...a),
        d = V(...b).sub(v);
      const steps = cruising ? Math.min(n, r < 0.015 ? 6 : r < 0.033 ? 8 : 12) : n;
      const geo = new T.CylinderGeometry(r2, r, d.length(), steps);
      geo.applyQuaternion(new T.Quaternion().setFromUnitVectors(V(0, 1, 0), d.normalize()));
      add(geo.translate(...v.lerp(V(...b), 0.5).toArray()), c, f);
    }
    function plate(points, y, t, r, c = graphite, f = 1, flat = false) {
      const shape = new T.Shape(points.map((p) => new T.Vector2(...p)));
      const geo = new T.ExtrudeGeometry(shape, {
        depth: t,
        bevelSize: r,
        bevelThickness: r,
        bevelSegments: cruising ? 1 : 3
      });
      geo.translate(0, 0, -t / 2);
      if (flat) geo.translate(0, 0, y);
      else geo.rotateX(Math.PI / 2).translate(0, y, 0);
      add(geo, c, f);
    }
    function grid(n, m, sample, c, f, wrap = false) {
      if (cruising && f === 4) {
        n = Math.max(2, Math.round(n / 2));
        m = Math.max(1, Math.round(m / 2));
      }
      const p = [],
        idx = [];
      for (let j = 0; j <= m; j++)
        for (let i = 0; i < (wrap ? n : n + 1); i++) {
          p.push(...sample(i / n, j / m, j, i));
          if (!j || (!i && !wrap)) continue;
          const w = wrap ? n : n + 1,
            a = j * w + i,
            b = i ? a - 1 : a + w - 1;
          idx.push(b - w, a - w, a, b - w, a, b);
        }
      const geo = new T.BufferGeometry();
      geo.setAttribute('position', new T.Float32BufferAttribute(p, 3));
      geo.setIndex(idx);
      geo.computeVertexNormals();
      add(geo, c, f);
    }
    // Sections are [height, aft edge, forward edge, half beam, squareness].
    function shell(rows, c, f = 0, n = 72) {
      grid(
        cruising ? Math.max(16, 4 * Math.round(n / 12)) : n,
        rows.length - 1,
        (u, v, j) => {
          const [z, a, b, w, k = 3] = rows[j];
          const x = Math.cos(u * tau),
            y = Math.sin(u * tau),
            q = Math.pow(Math.abs(x) ** k + Math.abs(y) ** k, -1 / k);
          return [(a + b + (b - a) * x * q) / 2, w * y * q, z];
        },
        c,
        f,
        true
      );
    }
    const sides = [-1, 1];
    const trimPin = (y) => [hinge[0], y, hinge[2]];
    // Fixed clamp jaws, stainless pressure pads and transverse trim pin.
    for (const d of sides) {
      const y = 0.088 * d;
      plate(
        [
          [-0.002, 0.244],
          [-0.021, 0.249],
          [-0.049, 0.335],
          [-0.097, 0.431],
          [-0.082, 0.477],
          [-0.052, 0.509],
          [0.062, 0.509],
          [0.073, 0.497],
          [0.073, 0.435],
          [0.064, 0.421],
          [0.061, 0.422],
          [0.061, 0.504],
          [-0.004, 0.504]
        ],
        y,
        0.032,
        0.0025
      );
      for (const z of [0.284, 0.391]) {
        rod([-0.011, y, z], [0.063, y, z], 0.008, inox);
        rod([0.055, y, z], [0.06, y, z], 0.017, nickel);
        rod([0.06, y, z], [0.069, y, z], 0.012, inox, 2, 0.012, 6);
      }
      rod([0.055, y, 0.453], [0.115, y, 0.453], 0.007, inox);
      rod([0.055, y, 0.453], [0.061, y, 0.453], 0.018, carbon);
      rod([0.111, y - 0.038, 0.453], [0.111, y + 0.038, 0.453], 0.007, nickel);
      for (const sign of sides)
        rod([0.111, y + 0.022 * sign, 0.453], [0.111, y + 0.044 * sign, 0.453], 0.009, rubber, 3);
      rod(trimPin(d * 0.098), trimPin(d * 0.117), 0.024, carbon, 1);
      rod(trimPin(d * 0.116), trimPin(d * 0.127), 0.016, inox, 2, 0.016, 6);
    }
    rod(trimPin(-0.123), trimPin(0.123), 0.013, nickel);
    rod([-0.035, -0.103, 0.32], [-0.035, 0.103, 0.32], 0.01, nickel);
    // Rigging conduit enters the well from the port side of the trim pin.
    tube(
      [
        [0.145, 0.205, 0.35],
        [0.097, 0.205, 0.371],
        [0.077, 0.205, 0.515],
        [0.027, 0.17, 0.522],
        [-0.023, 0.086, 0.523],
        trimPin(0.038)
      ],
      0.014,
      rubber,
      3,
      42
    );
    rod([0.109, 0.205, 0.353], [0.146, 0.205, 0.35], 0.02, carbon, 1);
    for (let i = 0; i < 4; i++)
      rod([0.106 + i * 0.008, 0.205, 0.354], [0.11 + i * 0.008, 0.205, 0.354], 0.021, graphite, 1);
    finish(group, [0, 0, 0], 'Transom clamp');
    for (const d of sides) {
      plate(
        [
          [-0.028, 0.471],
          [-0.045, 0.499],
          [-0.138, 0.478],
          [-0.18, 0.445],
          [-0.18, 0.234],
          [-0.142, 0.218],
          [-0.119, 0.246],
          [-0.109, 0.352]
        ],
        d * 0.043,
        0.014,
        0.006
      );
      rod(trimPin(0.057 * d), trimPin(0.072 * d), 0.024, graphite, 1);
    }
    rod([-0.166, 0, 0.217], [-0.166, 0, 0.474], 0.055, carbon, 1);
    for (const z of [0.23, 0.425]) rod([-0.166, 0, z], [-0.166, 0, z + 0.024], 0.061, graphite, 1);
    rod([-0.166, 0, 0.196], [-0.166, 0, 0.51], 0.029, inox);
    // Split the cable at both axes so it remains connected during trim and yaw.
    tube([trimPin(0.038), [-0.104, 0.031, 0.482], [-0.14, 0.025, 0.49], [-0.166, 0, 0.469]], 0.011, rubber, 3, 14);
    finish(tilt, hinge, 'Swivel bracket');
    // Lower pan, gasket, lacquered cowl and a separate crown with raised shoulders.
    shell(
      [
        [0.356, -0.288, -0.25, 0.01],
        [0.36, -0.36, -0.224, 0.061],
        [0.383, -0.392, -0.211, 0.091],
        [0.458, -0.491, -0.123, 0.129],
        [0.493, -0.543, -0.093, 0.153],
        [0.505, -0.559, -0.081, 0.164, 3.7],
        [0.549, -0.58, -0.066, 0.19, 4.1],
        [0.559, -0.58, -0.064, 0.192, 4.3],
        [0.563, -0.569, -0.074, 0.18, 4.3]
      ],
      graphite
    );
    function seam(z, h, a, b, w, k = 4.2) {
      shell(
        [
          [z, a + 0.006, b - 0.006, w - 0.005, k],
          [z + 0.003, a, b, w, k],
          [z + h - 0.003, a, b, w, k],
          [z + h, a + 0.006, b - 0.006, w - 0.005, k]
        ],
        rubber,
        3
      );
    }
    seam(0.558, 0.021, -0.584, -0.06, 0.195);
    const hood = [
      [0.571, -0.564, -0.079, 0.18, 4.4],
      [0.58, -0.589, -0.055, 0.198, 4.5],
      [0.589, -0.593, -0.052, 0.201, 4.5],
      [0.614, -0.594, -0.051, 0.202, 4.5],
      [0.7, -0.59, -0.055, 0.201, 4.5],
      [0.805, -0.58, -0.072, 0.196, 4.5],
      [0.869, -0.571, -0.087, 0.19, 4.5],
      [0.895, -0.567, -0.097, 0.187, 4.5],
      [0.902, -0.558, -0.1, 0.184, 4.5]
    ];
    shell(hood, gloss, 0, 112);
    seam(0.894, 0.012, -0.565, -0.098, 0.186, 4.5);
    const crown = [
      [0.9, -0.563, -0.098, 0.186, 4.5],
      [0.913, -0.561, -0.106, 0.185, 4.4],
      [0.939, -0.552, -0.121, 0.182, 4.1],
      [0.973, -0.539, -0.149, 0.171, 3.9],
      [1.004, -0.52, -0.182, 0.15, 3.9],
      [1.018, -0.492, -0.213, 0.121, 4.1],
      [1.028, -0.456, -0.24, 0.082, 4.4],
      [1.031, -0.398, -0.31, 0.018, 4.4],
      [1.0311, -0.355, -0.352, 0.001, 4]
    ];
    shell(crown, graphite, 0, 96);
    // Sample the same loft for flush inlaid graphics and recessed seam lines.
    function section(rows, z) {
      const j = Math.max(
          1,
          rows.findIndex((row) => row[0] >= z)
        ),
        a = rows[j - 1],
        b = rows[j];
      return a.map((v, i) => v + ((b[i] - v) * (z - a[0])) / (b[0] - a[0]));
    }
    function surface(d, t, z, depth = 0.0016, rows = hood) {
      const [, a, b, w, k] = section(rows, z),
        mid = (a + b) * 0.5,
        l = (b - a) * 0.5;
      const curve = (q) => Math.max(0, 1 - Math.abs(q) ** k) ** (1 / k);
      return d ? [t, d * (w * curve((t - mid) / l) + depth), z] : [mid - l * curve(t / w) - depth, t, z];
    }
    for (const d of sides) {
      for (const [low, high, c] of [
        [0, 0.039, red],
        [0.043, 0.048, gold]
      ]) {
        grid(
          30,
          3,
          (u, v) => surface(d, -0.517 + 0.39 * u, 0.675 + 0.038 * u + (low + (high - low) * v) * (1 - 0.7 * u)),
          c,
          4
        );
      }
      tube(
        [0.602, 0.7, 0.805, 0.86, 0.891].map((z) => surface(d, -0.523 + (z - 0.602) * 0.063, z, 0.0006)),
        0.002,
        black
      );
      for (let i = 0; i < 3; i++) {
        grid(
          2,
          4,
          (u, v) => surface(d, -0.273 + i * 0.022 + 0.011 * u + 0.027 * v, 0.752 + 0.044 * v),
          i === 0 ? red : nickel,
          4
        );
      }
      tube(
        [0.906, 0.934, 0.964, 0.992, 1.007, 1.013].map((z) => surface(0, 0.123 * d, z, 0.001, crown)),
        0.0022,
        black
      );
    }
    grid(20, 2, (u, v) => surface(0, -0.133 + 0.266 * u, 0.703 + 0.009 * v), red, 4);
    // Two slanted numeric glyphs in geometry, including the open counters.
    function badge(d, origin, z, h) {
      const uv = (x, y) => surface(d, origin + (d === 1 || !d ? -1 : 1) * h * (x + 0.11 * y), z + h * y, 0.0025);
      const stroke = (a, b, c, e) =>
        grid(
          4,
          6,
          (u, v) =>
            uv(
              (1 - v) * (a[0] + u * (b[0] - a[0])) + v * (e[0] + u * (c[0] - e[0])),
              (1 - v) * (a[1] + u * (b[1] - a[1])) + v * (e[1] + u * (c[1] - e[1]))
            ),
          white,
          4
        );
      stroke([0.38, 0], [0.61, 0], [0.61, 1], [0.38, 1]);
      stroke([0, 0.23], [0.72, 0.23], [0.72, 0.42], [0, 0.42]);
      stroke([0, 0.42], [0.231, 0.42], [0.53, 1], [0.38, 1]);
      grid(
        40,
        3,
        (u, v) => {
          const x = Math.cos(tau * u),
            y = Math.sin(tau * u),
            q = (Math.abs(x) ** 3 + Math.abs(y) ** 3) ** (-1 / 3);
          return uv(1.17 + (0.383 - 0.216 * v) * x * q, 0.5 + (0.502 - 0.204 * v) * y * q);
        },
        white,
        4,
        true
      );
    }
    badge(0, 0.078, 0.745, 0.093);
    for (const d of sides) badge(d, d > 0 ? -0.319 : -0.479, 0.752, 0.09);
    // Aft induction scoop, moulded lip and four inset intake vanes.
    const port = (u, v, depth) => surface(0, (2 * u - 1) * (0.088 + v * 0.014), 0.917 + v * 0.075, depth, crown);
    grid(cruising ? 12 : 24, cruising ? 6 : 12, (u, v) => port(u, v, 0.003), black, 3);
    const edge = [];
    for (let i = 0; i <= 14; i++) edge.push(port(i / 14, 0, 0.007));
    for (let i = 1; i <= 6; i++) edge.push(port(1, i / 6, 0.008));
    for (let i = 1; i <= 14; i++) edge.push(port(1 - i / 14, 1, 0.008));
    for (let i = 1; i <= 6; i++) edge.push(port(0, 1 - i / 6, 0.008));
    tube(edge, 0.007, graphite, 0, 80);
    for (let j = 1; j < 5; j++)
      tube(
        Array.from({ length: 11 }, (_, i) => port(i / 10, j / 5, 0.005)),
        0.0024,
        carbon,
        1
      );
    // The top spine has a shallow recessed service cap with a coin slot.
    rod([-0.321, 0, 1.027], [-0.321, 0, 1.033], 0.039, rubber, 3, 0.039, 48);
    rod([-0.321, 0, 1.033], [-0.321, 0, 1.035], 0.034, graphite, 0, 0.033, 48);
    rod([-0.337, 0, 1.035], [-0.305, 0, 1.035], 0.002, black, 3);
    for (const d of sides) {
      plate(
        [
          [-0.591, 0.54],
          [-0.584, 0.534],
          [-0.575, 0.544],
          [-0.576, 0.584],
          [-0.596, 0.584]
        ],
        0.081 * d,
        0.024,
        0.002,
        rubber,
        3
      );
      rod([-0.592, 0.081 * d, 0.547], [-0.596, 0.081 * d, 0.547], 0.005, nickel);
      // Cooling slits are projected onto the crown instead of a floating plane.
      for (let j = 0; j < 3; j++) {
        const t = -0.253 + j * 0.024;
        const slit = (u, v) => surface(d, t + u * 0.009 + 0.015 * v, 0.924 + v * 0.035, 0.0015, crown);
        grid(2, 5, slit, black, 3);
      }
    }
    for (const z of [0.621, 0.642]) {
      const [x] = surface(0, 0, z);
      rod([x + 0.003, 0, z], [x - 0.001, 0, z], 0.006, rubber, 3);
      rod([x - 0.001, 0, z], [x - 0.003, 0, z], 0.004, nickel, 2, 0.004, 6);
    }
    // Set back the cowl 60 mm to clear the clamp at full lock and full tilt.
    finish(engine, [axis[0] + 0.06, 0, 0], 'Powerhead');
    // Cast driveshaft housing; the fore edge is rounded, the aft edge tapers.
    const leg = [
      [-0.281, -0.365, -0.189, 0.037, 2],
      [-0.233, -0.377, -0.192, 0.044, 2],
      [-0.142, -0.413, -0.189, 0.046, 2],
      [-0.102, -0.412, -0.191, 0.05, 2.5],
      [-0.073, -0.385, -0.194, 0.049, 2.7],
      [0.014, -0.355, -0.191, 0.047, 2.6],
      [0.071, -0.34, -0.185, 0.051, 2.5],
      [0.19, -0.344, -0.174, 0.061, 2.5],
      [0.32, -0.366, -0.18, 0.073, 2.9],
      [0.366, -0.38, -0.188, 0.08, 3],
      [0.392, -0.382, -0.188, 0.083, 3]
    ];
    shell(leg, graphite);
    for (const z of [0.19, 0.345]) {
      rod([-0.166, 0, z], [-0.166, 0, z + 0.016], 0.048, gloss, 1);
      rod([-0.167, 0, z], [-0.257, 0, z], 0.032, carbon, 1);
    }
    for (const d of sides) {
      tube(
        leg.slice(3).map(([z]) => surface(d, -0.256 + 0.049 * z, z, -0.0003, leg)),
        0.004,
        gloss,
        0
      );
      const anode = surface(d, -0.274, 0.285, 0.001, leg);
      rod(anode, [-0.274, d * 0.079, 0.285], 0.013, carbon, 1);
      rod([-0.274, d * 0.079, 0.285], [-0.274, d * 0.082, 0.285], 0.008, inox, 2, 0.008, 6);
      for (let j = 0; j < 6; j++) {
        const z = -0.156 - 0.011 * j;
        tube(
          [-0.263, -0.291, -0.316, -0.337].map((x) => surface(d, x, z + 0.04 * (x + 0.263), 0.0003, leg)),
          0.003,
          black,
          3,
          8
        );
      }
    }
    tube(
      [
        [-0.465, -0.097, 0.49],
        [-0.5, -0.138, 0.424],
        [-0.456, -0.134, 0.325],
        [-0.374, -0.099, 0.253],
        [-0.339, -0.029, 0.132],
        [-0.327, -0.01, 0.112]
      ],
      0.007,
      rubber,
      3
    );
    rod([-0.332, -0.021, 0.123], [-0.346, -0.036, 0.144], 0.011, graphite, 1);
    tube(
      [
        [-0.166, 0, 0.469],
        [-0.169, 0.108, 0.494],
        [-0.221, 0.169, 0.513],
        [-0.276, 0.155, 0.536]
      ],
      0.011,
      rubber
    );
    for (const [z, x1, x2, w] of [
      [-0.111, -0.523, -0.149, 0.095],
      [0.018, -0.383, -0.138, 0.075]
    ]) {
      const contour = [
        [x2, 0.012],
        [x2 - 0.026, 0.05],
        [x2 - 0.092, w * 0.78],
        [x1 + 0.067, w],
        [x1 + 0.01, w * 0.95],
        [x1, w * 0.81]
      ];
      plate(
        contour.concat(
          contour
            .slice()
            .reverse()
            .map(([x, y]) => [x, -y])
        ),
        z,
        0.006,
        0.002,
        carbon,
        0,
        true
      );
      for (const d of sides)
        for (const x of [-0.242, -0.344])
          rod([x, w * d * 0.74, z + 0.004], [x, w * d * 0.74, z + 0.009], 0.007, nickel, 2, 0.007, 6);
    }
    // Tapered skeg, torpedo gear case, shaft seal, anode and trim tab.
    function turned(profile, c, f = 1) {
      const geo = new T.LatheGeometry(
        profile.map(([x, r]) => new T.Vector2(r, x)),
        cruising ? 16 : 48
      );
      add(geo.rotateZ(-Math.PI / 2).translate(0, 0, -0.29), c, f);
    }
    shell(
      [
        [-0.488, -0.358, -0.342, 0.002, 2],
        [-0.48, -0.362, -0.327, 0.004, 2],
        [-0.409, -0.366, -0.26, 0.009, 2],
        [-0.351, -0.372, -0.222, 0.016, 2],
        [-0.316, -0.373, -0.211, 0.022, 2]
      ],
      carbon,
      0,
      32
    );
    turned(
      [
        [-0.395, 0.05],
        [-0.384, 0.056],
        [-0.365, 0.057],
        [-0.259, 0.057],
        [-0.205, 0.052],
        [-0.165, 0.041],
        [-0.138, 0.026],
        [-0.127, 0.011],
        [-0.125, 0]
      ],
      graphite,
      0
    );
    turned(
      [
        [-0.404, 0.023],
        [-0.396, 0.051],
        [-0.39, 0.051]
      ],
      rubber,
      3
    );
    rod([-0.328, 0, -0.126], [-0.328, 0, -0.114], 0.038, nickel);
    plate(
      [
        [-0.353, -0.12],
        [-0.305, -0.12],
        [-0.338, -0.165],
        [-0.372, -0.164]
      ],
      0,
      0.005,
      0.002,
      nickel,
      2
    );
    finish(engine, axis, 'Lower unit');
    // Keep the propeller's polished blades and dark hub distinct at every range.
    cruisingFinish[2] = 2;
    cruisingFinish[3] = 3;
    // Through-hub exhaust, drive bushing and the captive castellated nut.
    turned(
      [
        [-0.406, 0.043],
        [-0.482, 0.044],
        [-0.5, 0.047],
        [-0.5, 0.05],
        [-0.496, 0.053],
        [-0.481, 0.05],
        [-0.427, 0.049],
        [-0.403, 0.05],
        [-0.401, 0.047],
        [-0.401, 0.04]
      ],
      inox,
      2
    );
    turned(
      [
        [-0.498, 0.045],
        [-0.453, 0.04],
        [-0.418, 0.04],
        [-0.418, 0.008]
      ],
      rubber,
      3
    );
    turned(
      [
        [-0.498, 0.014],
        [-0.484, 0.019],
        [-0.428, 0.022],
        [-0.413, 0.026]
      ],
      nickel,
      2
    );
    rod([-0.496, 0, -0.29], [-0.514, 0, -0.29], 0.014, gold, 2, 0.014, 6);
    rod([-0.514, 0, -0.29], [-0.523, 0, -0.29], 0.008, nickel, 2);
    rod([-0.519, -0.014, -0.29], [-0.519, 0.014, -0.29], 0.0018, inox, 2);
    for (let i = 0; i < 3; i++) {
      const a = (i * tau) / 3;
      const vane = (x, r) => [x, r * Math.cos(a), -0.29 + r * Math.sin(a)];
      rod(vane(-0.47, 0.014), vane(-0.464, 0.044), 0.004, nickel, 2);
      // Constant pitch at each radius. The two faces share the rounded
      // leading edge and thin trailing edge of a cambered foil section.
      grid(
        cruising ? 14 : 36,
        cruising ? 12 : 32,
        (u, v) => {
          const r = 0.045 + 0.1 * Math.sin((v * Math.PI) / 2);
          const s = (r - 0.045) / 0.1,
            phi = u * tau;
          const pitch = Math.atan2(0.279, tau * r);
          const chord = (0.067 + 0.084 * s) * Math.sqrt(Math.max(0, 1 - s ** 3));
          const q = 0.5 * (1 - Math.cos(phi));
          const arc = (q - 0.46) * chord;
          const thickness = 0.055 * chord * Math.sin(phi) * (1.47 - 0.99 * q);
          const camber = 0.16 * chord * q * (1 - q) + thickness;
          const x = -0.443 - 0.023 * s ** 2 + arc * Math.sin(pitch) + camber * Math.cos(pitch);
          const angle = a - 0.56 * s ** 1.5 + (arc * Math.cos(pitch) - camber * Math.sin(pitch)) / r;
          return [x, r * Math.cos(angle), -0.29 + r * Math.sin(angle)];
        },
        inox,
        2,
        true
      );
    }
    finish(rotor, hub, 'Propeller');
    return group;
  }
  global.createOutboard = createOutboard;
})(window);
