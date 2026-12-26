// 6.50 m coastal workboat. ENU metres, bow +X, port +Y, z=0 at the waterline.
// Keep the outboard independent. All fixed fittings share four material batches.
(function (global) {
  'use strict';
  // The fixed shell is a sibling of the motor LOD, never a child of a
  // particular detail level. Keep the synchronous fallback until it loads.
  global.createTender = function (T, panorama, { detail = panorama?.isTexture ? 'auto' : 'full' } = {}) {
    const rig = buildRig(T, panorama, detail);
    if (typeof global.MarineRefit?.mount !== 'function') return rig;
    const group = new T.Group();
    group.name = rig.group.name;
    group.add(rig.group);
    global.MarineRefit.mount(T, group, 'tender-refit', () => {
      const legacy = [];
      rig.group.traverse(node => {
        if (node.name === 'Tender fallback') legacy.push(node);
      });
      for (const shell of legacy) {
        shell.parent.remove(shell);
        shell.geometry.dispose();
        shell.material.dispose();
      }
    });
    return { group, setPose: rig.setPose };
  };

  function buildRig(T, panorama, detail) {
    if (detail === 'full' || !T.InstancedMesh) return buildTender(T, panorama, false, false);
    const cruise = buildTender(T, panorama, true, true);
    if (detail === 'medium') return cruise;
    const close = buildTender(T, panorama, false, true);
    const group = new T.LOD();
    group.name = close.group.name;
    // Distance is measured from amidships. Even from astern a close inspection
    // of the propellers stays on the original tessellation. Avoid zoom chatter.
    group.addLevel(close.group, 0);
    group.addLevel(cruise.group, 6.6, 0.08);
    cruise.group.visible = false;
    return {
      group,
      setPose(...args) {
        close.setPose(...args);
        cruise.setPose(...args);
      }
    };
  }

  function buildTender(T, panorama, cruising, instanceMotors) {
    const group = new T.Group(),
      V = (...a) => new T.Vector3(...a);
    group.name = 'Coastal tender 6.5';
    const coat = (shininess, specular) =>
      new T.MeshPhongMaterial({ vertexColors: true, side: T.DoubleSide, shininess, specular });
    const paint = coat(33, 0x161b1c),
      metal = coat(72, 0x737777),
      windowPane = coat(61, 0x1d232b),
      deck = coat(14, 0x0d1216);
    windowPane.transparent=true;windowPane.opacity=.205;windowPane.depthWrite=false;
    const white = 0xcad3d5,
      light = 0xe2e7e6,
      grey = 0xaab5b8,
      steel = 0x929fa5,
      seal = 0x1b262c,
      dark = 0x3a484f,
      liner = 0x8a989e,
      black = 0x121c20,
      slate = 0x65747a;
    for (const material of [paint, windowPane, metal, deck]) {
      material.customProgramCacheKey = () => 'tender-' + [paint, windowPane, metal, deck].indexOf(material);
      material.onBeforeCompile = (shader) => {
        shader.uniforms.tenderSky = { value: panorama };
        shader.vertexShader =
          'varying vec3 panel;\n' +
          shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\npanel=position;');
        shader.fragmentShader =
          'varying vec3 panel; uniform sampler2D tenderSky;\n' +
          shader.fragmentShader.replace(
            '#include <output_fragment>',
            `
          vec3 eye=normalize(vViewPosition);
          vec3 ray=inverseTransformDirection(reflect(-eye,normal),viewMatrix);
          vec2 st=vec2(atan(ray.y,ray.x)*.159155+.22,.5+asin(clamp(abs(ray.z),0.,1.))*.31831);
          vec3 sky=mix(vec3(.046,.12,.16),texture2D(tenderSky,st).rgb,smoothstep(-.045,.062,ray.z));
          float fres=pow(1.-clamp(dot(eye,normal),0.,1.),3.);
          ${
            material === windowPane
              ? `
            outgoingLight=.17*outgoingLight+(.09+.48*fres)*sky+vec3(.003,.007,.01);
          `
              : material === metal
                ? `
            outgoingLight*=.69;
            outgoingLight+=sky*(.24+.38*fres);
          `
                : material === deck
                  ? `
            vec2 tile=mat2(.707,-.707,.707,.707)*panel.xy*44.;
            vec2 p=fract(tile)-.5;
            if(mod(floor(tile.x)+floor(tile.y),2.)>.5)p=p.yx;
            float grip=1.-smoothstep(.65,1.,length(p*vec2(2.8,8.)));
            float contact=min(min(panel.x+1.972,-.51-panel.x),.915-abs(panel.y));
            float blur=1.-smoothstep(.2,.96,max(fwidth(tile.x),fwidth(tile.y)));
            outgoingLight*=.62+.30*smoothstep(.0,.16,contact)+.26*grip*blur;
          `
                  : `
            float line=.043+.18*smoothstep(1.35,2.55,panel.x);
            float boot=1.-smoothstep(line-.005,line+.005,panel.z);
            outgoingLight*=mix(vec3(.97),vec3(.133,.166,.192),boot);
            float salt=1.-smoothstep(.024,.345,panel.z+.027*sin(9.*panel.x));
            float edge=.607+.30*smoothstep(-.48,2.97,panel.x);
            float gunwale=smoothstep(.701,.834,abs(panel.y))+smoothstep(1.35,1.84,panel.x);
            float rub=(1.-smoothstep(.018,.136,abs(panel.z-edge+.111)))*min(1.,gunwale);
            float lip=1.-smoothstep(.012,.099,abs(panel.z-1.56));
            float falloff=1.-smoothstep(.0,.38,abs(panel.x+.497));
            float stern=1.-smoothstep(.01,.31,abs(panel.x+2.37));
            float toe=1.-smoothstep(.228,.48,panel.z);
            outgoingLight*=.913-.244*salt-.191*rub-.16*lip-.236*toe*max(falloff,stern);
            outgoingLight+=sky*(.023+.076*fres);
          `
          }
          #include <output_fragment>
        `
          );
      };
    }
    const batches = new Map(),
      colors = new Map();
    function add(g, c, m = paint) {
      if (!batches.has(m)) batches.set(m, { pos: [], nor: [], rgb: [], idx: [] });
      if (!colors.has(c)) colors.set(c, new T.Color(c).convertSRGBToLinear());
      const b = batches.get(m),
        col = colors.get(c);
      const offset = b.pos.length / 3;
      const { position: p, normal: n } = g.attributes;
      for (let i = 0; i < p.count; i++) {
        b.pos.push(p.getX(i), p.getY(i), p.getZ(i));
        b.nor.push(n.getX(i), n.getY(i), n.getZ(i));
        b.rgb.push(col.r, col.g, col.b);
      }
      for (let i = 0; i < (g.index ? g.index.count : p.count); i++)
        b.idx.push(offset + (g.index ? g.index.getX(i) : i));
    }
    const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
    const shift = (p, d) => p.map((v, i) => v + d[i]);
    const curve = (p) => new T.CatmullRomCurve3(p.map((a) => V(...a)));
    function sheet(a, b, c, m) {
      const xyz = [],
        idx = [];
      for (let i = 0; i < a.length; i++) {
        xyz.push(...a[i], ...b[i]);
        const j = 2 * i;
        if (i) idx.push(j - 2, j - 1, j, j, j - 1, j + 1);
      }
      const g = new T.BufferGeometry();
      g.setAttribute('position', new T.Float32BufferAttribute(xyz, 3));
      g.setIndex(idx);
      g.computeVertexNormals();
      add(g, c, m);
    }
    const quad = (a, b, c, d, col, m) => sheet([a, b], [d, c], col, m);
    const box = (x, y, z, l, w, h, c, m, rx = 0, ry = 0, rz = 0) =>
      add(new T.BoxGeometry(l, w, h).rotateX(rx).rotateY(ry).rotateZ(rz).translate(x, y, z), c, m);
    function plate(x, y, z, l, w, h, r, c, m, rx = 0, ry = 0, rz = 0) {
      const a = l / 2,
        b = w / 2,
        s = new T.Shape();
      s.moveTo(-a + r, -b);
      s.lineTo(a - r, -b);
      s.quadraticCurveTo(a, -b, a, -b + r);
      s.lineTo(a, b - r);
      s.quadraticCurveTo(a, b, a - r, b);
      s.lineTo(-a + r, b);
      s.quadraticCurveTo(-a, b, -a, b - r);
      s.lineTo(-a, -b + r);
      s.quadraticCurveTo(-a, -b, -a + r, -b);
      const k = Math.min(0.004, h * 0.23, r * 0.45);
      const g = new T.ExtrudeGeometry(s, {
        depth: h,
        bevelSize: k,
        bevelThickness: k,
        bevelSegments: cruising ? 1 : 2,
        curveSegments: cruising ? 2 : 4
      });
      add(
        g
          .translate(0, 0, -h / 2)
          .rotateX(rx)
          .rotateY(ry)
          .rotateZ(rz)
          .translate(x, y, z),
        c,
        m
      );
    }
    function bar(a, b, r, c = steel, m = metal, tip = r, n = 9) {
      const p = V(...a),
        d = V(...b).sub(p),
        len = d.length();
      const steps = cruising ? Math.min(n, r < 0.02 ? 6 : r < 0.06 ? 9 : 22) : n;
      const geom = new T.CylinderGeometry(tip, r, len, steps).applyQuaternion(
        new T.Quaternion().setFromUnitVectors(V(0, 1, 0), d.normalize())
      );
      add(geom.translate(...mix(a, b, 0.5)), c, m);
    }
    function tube(points, r, c = steel, m = metal) {
      const steps = Math.max(cruising ? 7 : 10, (points.length - 1) * (cruising ? 3 : 5));
      add(new T.TubeGeometry(curve(points), steps, r, cruising ? 6 : 8, false), c, m);
    }
    function post(x, y, z, h, r, c, m = metal, tip = r, n = 16) {
      bar([x, y, z], [x, y, z + h], r, c, m, tip, n);
    }
    function flanged(x, y, z, r = 0.035) {
      post(x, y, z, 0.011, r, dark, paint);
      post(x, y, z + 0.011, 0.008, r * 0.9, steel);
      for (const s of [-1, 1]) post(x + r * 0.59 * s, y, z + 0.019, 0.003, 0.004, grey, metal, 0.004, 6);
    }
    // Build softly radiused bonded windows in the plane of each sloping facet.
    function pane(a, b, c, d, normal) {
      const ring = [];
      for (const [i, p] of [a, b, c, d].entries()) {
        const before = [d, a, b, c][i],
          after = [b, c, d, a][i];
        const edge = (q) => mix(p, q, Math.min(0.24, 0.044 / V(...p).distanceTo(V(...q))));
        const count = cruising ? 3 : 5;
        for (let j = 0; j <= count; j++) {
          const t = j / count;
          ring.push(mix(mix(edge(before), p, t), mix(p, edge(after), t), t));
        }
      }
      ring.push(ring[0]);
      const center = mix(mix(a, b, 0.5), mix(c, d, 0.5), 0.5);
      function layer(t, h) {
        return ring.map((p) =>
          shift(
            mix(center, p, t),
            normal.map((x) => x * h)
          )
        );
      }
      sheet(layer(1, 0.001), layer(0.97, 0.014), steel, metal);
      sheet(layer(0.97, 0.014), layer(0.9, 0.014), seal);
      sheet(layer(0.9, 0.014), layer(0.89, 0.009), black);
      sheet(layer(0.89, 0.009), layer(0, 0.009), 0x192932, windowPane);
    }

    // Former sections: longitudinal station, sheer half-beam, sheer height,
    // chine station, chine half-beam, chine height, keel station and rocker.
    const frames = [
      [-2.5, 1.034, 0.595, -2.5, 0.927, -0.084, -2.5, -0.237],
      [-1.91, 1.047, 0.599, -1.91, 0.937, -0.101, -1.91, -0.269],
      [-1.25, 1.062, 0.605, -1.25, 0.945, -0.116, -1.25, -0.302],
      [-0.55, 1.067, 0.619, -0.55, 0.942, -0.113, -0.55, -0.32],
      [0, 1.061, 0.642, 0, 0.917, -0.094, 0, -0.318],
      [0.52, 1.025, 0.679, 0.5, 0.848, -0.067, 0.48, -0.301],
      [1, 0.937, 0.727, 0.968, 0.728, -0.013, 0.92, -0.259],
      [1.42, 0.802, 0.777, 1.36, 0.569, 0.074, 1.27, -0.191],
      [1.78, 0.618, 0.823, 1.69, 0.405, 0.193, 1.55, -0.098],
      [2.08, 0.398, 0.862, 1.937, 0.246, 0.318, 1.786, 0.031],
      [2.34, 0.167, 0.892, 2.13, 0.093, 0.443, 1.996, 0.206],
      [2.5, 0, 0.915, 2.232, 0, 0.509, 2.145, 0.381]
    ];
    const fair = (coords) =>
      curve(frames.map(coords))
        .getPoints((frames.length - 1) * 7)
        .map((p) => p.toArray());
    const keel = fair((r) => [r[6], 0, r[7]]);
    for (const s of [-1, 1]) {
      const sheer = fair(([x, y, z]) => [x, s * y, z]);
      const chine = fair((r) => [r[3], s * r[4], r[5]]);
      const rail = fair(([x, y, z]) => [x, s * y, z - 0.036]);
      const inner = fair(([x, y, z]) => [x, s * y * 0.872, z + 0.008]);
      const bottom = inner.map(([x, y, z]) => [x, y, x < 0.1 ? 0.234 : Math.min(z - 0.04, 0.21 + 0.237 * x)]);
      const shoulder = sheer.map((p, i) => mix(p, chine[i], 0.91));
      sheet(keel, chine, slate);
      sheet(chine, shoulder, grey);
      sheet(shoulder, sheer, white);
      sheet(sheer, inner, grey);
      sheet(inner, bottom, liner);
      sheet(
        bottom,
        bottom.map(([x, , z]) => [x, 0, z]),
        liner,
        deck
      );
      const nose = sheer.findIndex((p) => p[0] > 1.27);
      const fore = inner.slice(nose);
      const [fx, fy, fz] = fore[0];
      quad(fore[0], [fx, 0, fz + 0.017], [fx, 0, bottom[nose][2]], bottom[nose], grey);
      sheet(
        fore,
        fore.map(([x, , z]) => [x, 0, z + 0.017]),
        grey
      );
      tube(
        rail.filter((_, i) => i % 3 === 0 || i === rail.length - 1),
        0.033,
        seal,
        paint
      );
      tube(
        rail
          .filter((_, i) => i % 4 === 0 || i === rail.length - 1)
          .map(([x, y, z]) => [x, y + s * 0.025, z + 0.012]),
        0.007,
        steel
      );
      tube(
        chine.filter((_, i) => i % 5 === 0).map(([x, y, z]) => [x, s * (Math.abs(y) + 0.006), z]),
        0.018,
        grey
      );
      const spray = chine
        .slice(4, -12)
        .filter((_, i) => i % 5 === 0)
        .map((p, j) => mix(p, sheer[j * 5 + 4], 0.31));
      for (const p of [spray[0], spray.at(-1)]) p[1] -= s * 0.026;
      tube(spray, 0.018, grey);
      // One reinforced transom spans the aft chines. Keep its top face clear for the clamps.
      const toe = [-2.5, inner[0][1], 0.234];
      quad(keel[0], chine[0], toe, [-2.5, 0, 0.234], grey);
      quad(chine[0], sheer[0], inner[0], toe, grey);
    }
    // The three motors share a 55 mm transom and a self-draining splashwell.
    // Leave the full first 460 mm of cockpit length clear for the cowlings at full trim.
    const offsets = [-0.655, 0, 0.655];
    box(-2.4725, 0, 0.367, 0.055, 1.804, 0.266, grey);
    box(-2.207, 0, 0.251, 0.476, 1.824, 0.034, slate);
    box(-1.99, 0, 0.398, 0.054, 1.84, 0.326, grey);
    plate(-1.99, 0, 0.565, 0.072, 1.846, 0.013, 0.016, light);
    for (const y of offsets) {
      // Local harnesses hook into individual gland fittings in the forward wall.
      const entry = y + 0.145;
      tube(
        [
          [-2.37, y + 0.205, 0.35],
          [-2.297, y + 0.201, 0.335],
          [-2.19, y + 0.143, 0.304],
          [-2.102, entry, 0.346],
          [-2.029, entry, 0.351]
        ],
        0.014,
        black,
        paint
      );
      bar([-2.04, entry, 0.351], [-2.016, entry, 0.351], 0.036, seal, paint, 0.031, 18);
      bar([-2.057, entry, 0.351], [-2.038, entry, 0.351], 0.022, steel, metal, 0.028, 12);
      // An individual access plate for the trim pump and connections.
      plate(-1.957, y, 0.405, 0.176, 0.356, 0.012, 0.021, dark, paint, 0, Math.PI / 2);
      plate(-1.949, y, 0.405, 0.162, 0.342, 0.011, 0.018, white, paint, 0, Math.PI / 2);
      for (const sign of [-1, 1]) {
        for (const h of [0.35, 0.46])
          bar([-1.942, y + sign * 0.144, h], [-1.937, y + sign * 0.144, h], 0.007, steel, metal, 0.007, 6);
        box(-2.23, y + sign * 0.117, 0.283, 0.438, 0.029, 0.041, grey);
      }
      plate(-1.939, y, 0.421, 0.032, 0.062, 0.011, 0.011, seal, paint, 0, Math.PI / 2);
    }
    for (const s of [-1, 1]) {
      const y = s * 0.323;
      bar([-2.5, y, 0.292], [-2.516, y, 0.292], 0.036, steel, metal, 0.036, 20);
      bar([-2.516, y, 0.292], [-2.52, y, 0.292], 0.025, black, paint, 0.025, 20);
      // Low lifting eyes outboard of the steering envelope.
      plate(-2.51, s * 0.851, 0.192, 0.124, 0.075, 0.015, 0.019, slate, paint, 0, Math.PI / 2);
      tube(
        [
          [-2.51, s * 0.851, 0.159],
          [-2.564, s * 0.851, 0.168],
          [-2.564, s * 0.851, 0.216],
          [-2.51, s * 0.851, 0.226]
        ],
        0.009
      );
      for (const z of [0.147, 0.237])
        bar([-2.52, s * 0.851, z], [-2.525, s * 0.851, z], 0.01, steel, metal, 0.01, 6);
    }
    // Flush deck hatches with a recessed seam, hinges and folding pulls.
    for (const x of [-1.58, -0.864]) {
      plate(x, 0, 0.244, 0.588, 0.823, 0.014, 0.038, dark);
      plate(x, 0, 0.255, 0.571, 0.801, 0.01, 0.034, 0x95a2a7, deck);
      for (const s of [-1, 1]) {
        box(x + s * 0.172, 0.386, 0.269, 0.087, 0.031, 0.009, steel, metal);
        bar([x + s * 0.214, 0.393, 0.275], [x + s * 0.132, 0.393, 0.275], 0.007);
      }
      plate(x, -0.31, 0.267, 0.124, 0.057, 0.01, 0.013, dark);
      bar([x - 0.042, -0.31, 0.274], [x + 0.042, -0.31, 0.274], 0.009, grey);
    }

    // Short raised wheelhouse, with a forward rake on the coachroof and a separate
    // bonded glazing strip on each face. Facet helpers keep the wipers on the glass.
    const stern = -0.505;
    const flank = (x, s, z) => [x, s * (0.694 - (z - 0.977) * 0.136), z];
    const screen = (y, z) => [1.353 - (z - 0.977) * 0.53, y, z];
    const aft = (y, z) => [stern, y, z];
    for (const s of [-1, 1]) {
      const A = flank(stern, s, 0.977),
        B = flank(1.353, s, 0.977),
        C = flank(screen(0, 1.59)[0], s, 1.59),
        D = flank(stern, s, 1.59);
      const band=(a,b,c,d,fn)=>quad(fn(a,c),fn(b,c),fn(b,d),fn(a,d),white);
      const side=(x,z)=>flank(x,s,z), front=(y,z)=>screen(s*y,z);
      const framing=(fn,l,r)=> {
        band(l,r,.977,1.053,fn);band(l,r,1.517,1.59,fn);
      };
      framing(side,stern,1.067);
      band(stern,-.429,1.04,1.54,side);band(.289,.377,1.04,1.54,side);
      quad(side(1.232,1.04),B,C,side(.966,1.54),white);
      quad(side(1.067,.977),B,side(1.272,1.053),side(1.067,1.053),white);
      // Follow the break in the cockpit sole where the foredeck starts to rise.
      sheet(
        [A, flank(0.1, s, 0.977), B],
        [
          [stern, s * 0.694, 0.224],
          [0.1, s * 0.694, 0.224],
          [1.353, s * 0.694, 0.508]
        ],
        grey
      );
      framing(front,0,.60);band(0,.047,1.04,1.54,front);
      quad(front(.606,.977),B,C,front(.537,1.59),white);
      quad(B, screen(0, 0.977), [1.353, 0, 0.508], [1.353, s * 0.694, 0.508], grey);
      const back=(y,z)=>aft(s*y,z);
      framing(back,.297,.618);band(.297,.329,1.04,1.54,back);
      quad(back(.62,.977),A,D,back(.54,1.59),white);
      quad(A, back(.297, 0.977), back(.297, 0.224), [stern, s * 0.694, 0.224], grey);
      bar(A, B, 0.016, steel);
      bar(A, D, 0.012, white, paint);
      bar(B, C, 0.015, white, paint);
      // Aft panes wrap the corners of the pilothouse.
      pane(flank(-0.456, s, 1.031), flank(0.313, s, 1.031), flank(0.313, s, 1.538), flank(-0.456, s, 1.538), [
        0,
        s,
        0.136
      ]);
      pane(flank(0.354, s, 1.031), flank(1.26, s, 1.031), flank(0.989, s, 1.538), flank(0.354, s, 1.538), [
        0,
        s,
        0.136
      ]);
      pane(aft(s * 0.301, 1.031), aft(s * 0.634, 1.031), aft(s * 0.564, 1.538), aft(s * 0.301, 1.538), [-1, 0, 0]);
      pane(
        screen(s * 0.024, 1.031),
        screen(s * 0.632, 1.031),
        screen(s * 0.571, 1.538),
        screen(s * 0.024, 1.538),
        [0.884, 0, 0.467]
      );
      const wipe = (y, z) => shift(screen(s * y, z), [0.025, 0, 0.013]);
      bar(wipe(0.537, 1.061), wipe(0.314, 1.272), 0.009, black, paint);
      bar(wipe(0.491, 1.046), wipe(0.28, 1.258), 0.006, seal, paint);
      bar(wipe(0.344, 1.116), wipe(0.245, 1.436), 0.012, seal, paint);
      tube(
        [
          [-0.3, s * 0.688, 0.885],
          [-0.272, s * 0.75, 0.885],
          [-0.208, s * 0.751, 0.885],
          [0.777, s * 0.751, 0.885],
          [0.837, s * 0.75, 0.885],
          [0.86, s * 0.688, 0.885]
        ],
        0.014
      );
      // Intake louvers in the lower aft side panels.
      plate(-0.177, s * 0.7, 0.76, 0.422, 0.148, 0.014, 0.019, dark, paint, Math.PI / 2);
      for (let i = 0; i < 5; i++)
        box(-0.177, s * 0.711, 0.71 + 0.026 * i, 0.39, 0.024, 0.012, steel, metal, -s * 0.39);
      for (const x of [-0.23, 0.847]) bar([x, s * 0.6, 1.663], [x, s * 0.6, 1.734], 0.012);
      tube(
        [
          [-0.361, s * 0.6, 1.661],
          [-0.33, s * 0.6, 1.725],
          [-0.251, s * 0.6, 1.733],
          [0.872, s * 0.6, 1.733],
          [0.949, s * 0.6, 1.725],
          [0.986, s * 0.6, 1.661]
        ],
        0.014
      );
    }
    // Open transom companionway, threshold and recovery ring.
    plate(-0.611, 0, 0.299, 0.197, 0.627, 0.072, 0.017, grey);
    const buoy = (r, c, start, arc) =>
      add(
        new T.TorusGeometry(0.173, r, cruising ? 7 : 10, cruising ? Math.max(5, Math.ceil(arc * 5)) : 48, arc)
          .rotateZ(start)
          .rotateY(Math.PI / 2)
          .translate(-0.601, 0.477, 0.837),
        c
      );
    for (const d of [-1, 1]) {
      box(-0.548, 0.477 + d * 0.158, 0.835, 0.09, 0.047, 0.123, slate);
      bar([-0.588, 0.477 + d * 0.158, 0.799], [-0.655, 0.477 + d * 0.158, 0.799], 0.009, steel);
    }
    buoy(0.048, 0xf3541d, 0, Math.PI * 2);
    for (let i = 0; i < 4; i++) buoy(0.05, light, 0.568 + (i * Math.PI) / 2, 0.394);
    tube(
      [
        [-0.506, -0.51, 0.522],
        [-0.565, -0.51, 0.583],
        [-0.565, -0.51, 0.899],
        [-0.506, -0.51, 0.96]
      ],
      0.013
    );
    // Weather lip, dogged escape hatch and foldable stainless radar arch.
    plate(0.266, 0, 1.603, 1.729, 1.411, 0.042, 0.095, seal);
    plate(0.266, 0, 1.633, 1.762, 1.434, 0.057, 0.097, white);
    plate(0.266, 0, 1.665, 1.672, 1.353, 0.013, 0.112, light);
    plate(0.658, 0, 1.687, 0.573, 0.734, 0.034, 0.07, dark);
    plate(0.658, 0, 1.705, 0.536, 0.696, 0.016, 0.06, steel, metal);
    plate(0.658, 0, 1.719, 0.484, 0.641, 0.009, 0.05, black, windowPane);
    for (const s of [-1, 1]) {
      box(0.371, 0.241 * s, 1.715, 0.078, 0.094, 0.025, grey, metal);
      // Down-angled LED working lights over the aft deck.
      box(-0.566, s * 0.381, 1.589, 0.097, 0.213, 0.073, seal, paint, 0, -0.31);
      box(-0.613, s * 0.381, 1.573, 0.011, 0.19, 0.054, steel, metal, 0, -0.31);
      for (let i = -2; i <= 2; i++)
        bar([-0.619, s * 0.381 + i * 0.033, 1.571], [-0.626, s * 0.381 + i * 0.033, 1.569], 0.014, light, paint);
      for (const x of [-0.376, 0.199]) {
        flanged(x, s * 0.439, 1.676, 0.044);
        bar([x, s * 0.439, 1.687], [-0.09, s * 0.104, 2.082], 0.021);
      }
      bar([-0.227, s * 0.272, 1.883], [0.056, s * 0.272, 1.883], 0.017);
      plate(0.736, s * 0.657, 1.697, 0.144, 0.093, 0.054, 0.021, seal);
      plate(0.753, s * 0.674, 1.737, 0.102, 0.069, 0.027, 0.013, s === 1 ? 0xc93932 : 0x209963);
      plate(0.741, s * 0.661, 1.756, 0.138, 0.09, 0.012, 0.018, dark);
    }
    plate(-0.09, 0, 2.081, 0.266, 0.341, 0.026, 0.058, steel, metal);
    post(-0.09, 0, 2.09, 0.037, 0.122, dark, paint, 0.162, 40);
    post(-0.09, 0, 2.127, 0.016, 0.173, seal, paint, 0.173, 40);
    post(-0.09, 0, 2.143, 0.088, 0.176, light, paint, 0.161, 40);
    post(-0.09, 0, 2.231, 0.021, 0.161, white, paint, 0.124, 40);
    post(-0.09, 0, 2.252, 0.008, 0.124, light, paint, 0.053, 40);
    // Dual whip bases and symmetric roof handholds. The all-round lamp
    // lives on the centreline, clear of both whips.
    for(const s of [-1,1]){
      flanged(-.398,s*.47,1.671,.041);
      post(-.398,s*.47,1.687,.105,.022,seal,paint,.015);
      bar([-.398,s*.47,1.792],[-.508,s*.47,2.62],.007,steel,metal,.003);
      tube([[.126,.578*s,1.67],[.172,.578*s,1.718],[.811,.578*s,1.718],[.875,.578*s,1.672]],.012);
      // Stainless tie-down points beside the cockpit hatches.
      for(const x of [-1.979,-1.205]){
        plate(x,s*.61,.265,.164,.096,.012,.022,slate);
        tube([[x-.049,s*.61,.27],[x-.035,s*.61,.312],[x+.035,s*.61,.312],[x+.049,s*.61,.27]],.009);
      }
    }
    post(-.435,0,1.675,.343,.015,steel);
    post(-.435,0,2.017,.028,.056,seal,paint);
    post(-.435,0,2.045,.058,.044,light,paint);
    post(-.435,0,2.103,.015,.05,seal,paint);
    // Entry rails terminate behind the deckhouse, leaving a boarding gap.
    function cleat(x, y, z, angle) {
      const point = (u, h) => [x + Math.cos(angle) * u, y + Math.sin(angle) * u, z + h];
      plate(x, y, z, 0.188, 0.05, 0.011, 0.014, steel, metal, 0, 0, angle);
      for (const s of [-1, 1]) {
        bar(point(0.048 * s, 0), point(0.056 * s, 0.05), 0.014);
        bar(point(0.055 * s, 0.05), point(0.105 * s, 0.067), 0.013, steel, metal, 0.009);
      }
      bar(point(-0.056, 0.05), point(0.056, 0.05), 0.013);
    }
    for (const s of [-1, 1]) {
      const stations = [
        [-0.55, 1.067, 0.619],
        [0.36, 1.039, 0.666],
        [1, 0.937, 0.727],
        [1.7, 0.671, 0.812],
        [2.19, 0.311, 0.875]
      ];
      const tops = [];
      for (const [x, b, z] of stations) {
        const y = s * b * 0.94;
        const a = [x, y, z + 0.008],
          e = [x + 0.048, y * 0.966, z + 0.289];
        flanged(...a, 0.03);
        bar(a, e, 0.013);
        tops.push(e);
      }
      tube(
        [
          [-0.745, s * 0.996, 0.616],
          [-0.688, s * 0.988, 0.852],
          ...tops,
          [2.396, 0.124 * s, 1.164],
          [2.413, 0.056 * s, 1.147],
          [2.392, 0.033 * s, 0.91]
        ],
        0.015
      );
      const grab = [
        [-1.972, s * 0.981, 0.605],
        [-1.957, s * 0.981, 0.761],
        [-1.916, s * 0.981, 0.789],
        [-1.877, s * 0.984, 0.793],
        [-1.553, s * 0.988, 0.798],
        [-1.499, s * 0.989, 0.796],
        [-1.451, s * 0.99, 0.768],
        [-1.442, s * 0.991, 0.605]
      ];
      tube(grab, 0.016);
      flanged(...grab[0], 0.031);
      flanged(...grab.at(-1), 0.031);
      cleat(-1.226, 0.995 * s, 0.616, s * 0.017);
      cleat(1.896, 0.386 * s, 0.868, -s * 0.51);
      for (const [x, b] of [
        [-1.765, 0.918],
        [-0.897, 0.928]
      ]) {
        box(x, (b - 0.029) * s, 0.415, 0.046, 0.078, 0.36, grey);
        box(x, (b - 0.061) * s, 0.414, 0.071, 0.016, 0.36, grey);
      }
    }
    plate(1.61, 0, 0.842, 0.313, 0.598, 0.026, 0.039, slate, paint, 0, -0.124);
    plate(1.61, 0, 0.864, 0.29, 0.567, 0.012, 0.032, white, paint, 0, -0.124);
    post(2.093, 0, 0.866, 0.069, 0.078, dark, paint);
    post(2.093, 0, 0.935, 0.026, 0.058, steel);
    bar([2.092, 0, 0.949], [2.481, 0, 0.949], 0.015);
    bar([2.429, -0.07, 0.94], [2.429, 0.07, 0.94], 0.033, seal, paint);
    for (const [material, b] of batches) {
      const g = new T.BufferGeometry();
      for (const [name, values] of [
        ['position', b.pos],
        ['normal', b.nor],
        ['color', b.rgb]
      ])
        g.setAttribute(name, new T.Float32BufferAttribute(values, 3));
      g.setIndex(b.idx);
      // Preserve the clamp and cable coordinates, stretching the cockpit
      // between the splashwell and door instead. Match the refit's sill.
      const p = g.attributes.position;
      for (let i = 0; i < p.count; ++i) {
        const x = p.getX(i), z = p.getZ(i);
        const fore = x <= -1.94 ? x - .75 :
          x <= -.505 ? -.65 + (x + .505) * 2.04 / 1.435 :
          x <= 1.353 ? -.65 + (x + .505) * 2.102 / 1.858 :
          1.452 + (x - 1.353) * 1.798 / 1.147;
        p.setX(i, fore);
        if (z > .977) p.setZ(i, z + .12 * Math.min(1, (z - .977) / .613));
      }
      const mesh = new T.Mesh(g, material);
      mesh.name = 'Tender fallback';
      if(material===windowPane)mesh.renderOrder=14;
      mesh.receiveShadow = true;
      group.add(mesh);
    }
    const motors = offsets.map((y, i) => {
      const motor = global.createOutboard(T, panorama, { detail: cruising ? 'medium' : 'full' });
      motor.group.name = ['Starboard 40', 'Centre 40', 'Port 40'][i];
      motor.group.position.set(-3.25, y, 0);
      if (!instanceMotors) group.add(motor.group);
      return motor;
    });
    // The rigs stay off scene in the live view. Each joint supplies one
    // transform buffer shared by the finishes that move together. This retains
    // independent screw phases while submitting all three copies in one draw.
    const joints = new Map();
    if (instanceMotors) {
      function batch(parts) {
        const first = parts[0];
        if (first.isMesh) {
          const mesh = new T.InstancedMesh(first.geometry, first.material, parts.length);
          mesh.name = first.name;
          mesh.castShadow = first.castShadow;
          mesh.receiveShadow = first.receiveShadow;
          mesh.frustumCulled = false;
          const shared = joints.get(first.parent);
          if (shared) mesh.instanceMatrix = shared.mesh.instanceMatrix;
          else {
            mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
            joints.set(first.parent, { mesh, parts });
          }
          group.add(mesh);
        }
        first.children.forEach((_, i) => batch(parts.map((node) => node.children[i])));
      }
      batch(motors.map((m) => m.group));
    }
    // The shaft phase differs, but the steering linkage and trim angle are common.
    function setPose(angleRad = 0, propAngle = 0, tilt01 = 0) {
      for (let i = 0; i < motors.length; i++) motors[i].setPose(angleRad, propAngle + (i - 1) * 0.43, tilt01);
      if (instanceMotors) {
        for (const motor of motors) motor.group.updateMatrixWorld();
        for (const { mesh, parts } of joints.values()) {
          for (let i = 0; i < parts.length; i++) mesh.setMatrixAt(i, parts[i].matrixWorld);
          mesh.instanceMatrix.needsUpdate = true;
        }
      }
    }
    setPose();
    return { group, setPose };
  }
})(window);
