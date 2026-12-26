// Kestrel 108. Walk-through wheelhouse, metres, +X forward and +Z up.
// All fixed parts share the same rigid body and are batched by finish.
(function (global) {
  'use strict';
  function createLaunch(T, sky, air, tile, unitOnly = false) {
    const root = new T.Group(),
      V = (...v) => new T.Vector3(...v);
    root.name = 'Kestrel 108';
    const paint = (shine, gloss) =>
      new T.MeshPhongMaterial({ vertexColors: true, side: T.DoubleSide, shininess: shine, specular: gloss });
    const deckCoat = paint(19, 0x131619);
    const hull = paint(31, 0x15191d),
      trims = paint(14, 0x0b0d0e),
      bright = paint(71, 0x757979),
      glass = paint(55, 0x2b3337);
    glass.transparent=true;glass.opacity=.195;glass.depthWrite=false;
    // Smoked laminated glass and satin marine aluminium reflect the same sky as the ocean.
    for (const m of [glass, bright, hull, deckCoat]) {
      m.customProgramCacheKey = () =>
        m === glass ? 'launchGlass' : m === bright ? 'launchInox' : m === deckCoat ? 'launchDeck' : 'launchPaint';
      m.onBeforeCompile = (sh) => {
        Object.assign(sh.uniforms, {
          lightVector,
          localDepth,
          localProjection: lightMatrix,
          hasDepth,
          patina: { value: tile }
        });
        sh.uniforms.skyImage = { value: sky };
        sh.uniforms.air = air;
        sh.vertexShader =
          'varying vec3 panel, panelNormal;\n' +
          sh.vertexShader.replace(
            '#include <begin_vertex>',
            '#include <begin_vertex>\npanel=position;panelNormal=normal;'
          );
        sh.fragmentShader =
          'varying vec3 panel, panelNormal; uniform sampler2D skyImage,patina,localDepth; uniform mat4 localProjection; uniform bool hasDepth; uniform vec3 lightVector; uniform vec4 air;\n' +
          sh.fragmentShader.replace(
            '#include <output_fragment>',
            `
            vec3 eye=normalize(vViewPosition);
            vec3 refl=inverseTransformDirection(reflect(-eye,normal),viewMatrix);
            float angle=pow(1.-clamp(dot(eye,normal),0.,1.),3.);
            float split=smoothstep(-.04,.092,refl.z);
            vec2 mapUV=vec2(atan(refl.y,refl.x)*.15915+.22,.5+asin(clamp(abs(refl.z),0.,1.))*.3183);
            vec3 env=mix(vec3(.071,.161,.19),texture2D(skyImage,mapUV).rgb,split);
            env=mix(env,vec3(.33,.43,.51),air.x*.57);
            ${
              m === glass
                ? `
              outgoingLight=min(vec3(.12),outgoingLight*.18)+env*(.115+.49*angle);
              outgoingLight+=min(vec3(.042),.08*reflectedLight.directSpecular);
            `
                : m === bright
                  ? `
              outgoingLight=outgoingLight*.65+env*(.23+.4*angle);
            `
                  : m === deckCoat
                    ? `
              vec2 courses=mat2(.707,.707,-.707,.707)*panel.xy*vec2(34.,34.);
              float blur=1.-smoothstep(.18,1.,max(fwidth(courses.x),fwidth(courses.y)));
              vec2 cell=fract(courses)-.5;
              float shift=mod(floor(courses.x)+floor(courses.y),2.);
              cell=mix(cell,cell.yx,shift);
              float tread=1.-smoothstep(.64,.96,length(cell*vec2(2.74,7.9)));
              float grains=texture2D(patina,panel.xy*1.45).b;
              float cabin=max(abs(panel.x+.33)-2.97,abs(panel.y)-1.3);
              float locker=max(abs(panel.x+4.14)-.589,abs(abs(panel.y)-.92)-.31);
              float contact=1.-smoothstep(-.015,.24,min(cabin,locker));
              float slip=smoothstep(.68,.98,abs(panelNormal.z))*(1.-smoothstep(1.2,1.26,panel.z));
              outgoingLight*=.865+grains*.15+blur*tread*.28-.36*contact*slip;
            `
                    : `
              float edge=1.-smoothstep(.05,.41,panel.z+.04*sin(panel.x*5.));
              vec2 uv=vec2(panel.x+panel.y*.79,panel.z);
              float grain=texture2D(patina,uv*.48).b;
              float salt=texture2D(patina,uv*vec2(.146,.024)).b;
              float run=texture2D(patina,uv*vec2(.71,.025)).b;
              float weathering=clamp((.52-salt)*.86+(.54-run)*.53,0.,1.);
              float side=1.-smoothstep(1.2,1.93,panel.z);
              float sheer=1.09+.86*smoothstep(-1.42,5.94,panel.x);
              float ledge=1.-smoothstep(.0,.183,abs(panel.z-sheer+.111));
              float rim=1.-smoothstep(.0,.25,abs(panel.z-2.97));
              outgoingLight*=.873+.054*grain-edge*.25-side*weathering*.131-ledge*.234-rim*.125;
              outgoingLight+=vec3(.015,.044,.053)*edge;
              float boot=1.-smoothstep(.061,.073,panel.z-smoothstep(2.,5.3,panel.x)*.27);
              outgoingLight*=mix(vec3(1.),vec3(.217,.26,.314),boot);
              outgoingLight+=env*(.023+.1*angle+.04*air.y);
            `
            }
            if(hasDepth){
              vec3 uvz=(localProjection*vec4(panel,1.)).xyz*.5+.5;
              float cosNL=abs(dot(normalize(panelNormal),lightVector));
              float bias=.00052+.00146*sqrt(max(0.,1.-cosNL*cosNL))/max(.085,cosNL);
              float shade=0.;
              for(int x=-1;x<=1;x++){
                for(int y=-1;y<=1;y++){
                  float d=texture2D(localDepth,uvz.xy+vec2(float(x),float(y))/512.).r;
                  shade+=step(d+bias,uvz.z);
                }
              }
              outgoingLight*=1.-shade*(.049-.04*air.x)*smoothstep(.05,.44,cosNL);
            }
            #include <output_fragment>
          `
          );
      };
    }
    const enamel = 0xc9d0d2,
      grey = 0xa6b0b1,
      white = 0xe9edeb,
      gun = 0x354349,
      black = 0x141d23,
      steel = 0x96a2a5,
      seal = 0x252d30,
      deck = 0x646f72,
      orange = 0xee6227;
    const batches = new Map(),
      colors = new Map();
    // Articulated fittings use their own local pivot rather than the hull batch.
    let component = null, coarse = false;
    const original=new Map(), placeholders=[];
    function add(g, c, m = trims) {
      const batch = coarse ? original : fine ? fittings : batches;
      if (!component && !batch.has(m)) batch.set(m, { p: [], n: [], c: [], i: [] });
      const b = component || batch.get(m),
        a = g.attributes,
        offset = b.p.length / 3;
      if (!colors.has(c)) colors.set(c, new T.Color(c).convertSRGBToLinear());
      const col = colors.get(c);
      for (let i = 0; i < a.position.count; i++) {
        b.p.push(a.position.getX(i), a.position.getY(i), a.position.getZ(i));
        b.n.push(a.normal.getX(i), a.normal.getY(i), a.normal.getZ(i));
        b.c.push(col.r, col.g, col.b);
      }
      if (g.index) for (const i of g.index.array) b.i.push(offset + i);
      else for (let i = 0; i < a.position.count; i++) b.i.push(offset + i);
    }
    function sheet(a, b, c, m = hull) {
      const p = [],
        idx = [];
      for (let i = 0; i < a.length; i++) {
        p.push(...a[i], ...b[i]);
        const j = i * 2;
        if (i) idx.push(j - 2, j - 1, j, j, j - 1, j + 1);
      }
      const g = new T.BufferGeometry();
      g.setAttribute('position', new T.Float32BufferAttribute(p, 3));
      g.setIndex(idx);
      g.computeVertexNormals();
      add(g, c, m);
    }
    const quad = (a, b, c, d, col, m) => sheet([a, b], [d, c], col, m);
    function box(x, y, z, l, w, h, c, m = trims, ry = 0, rz = 0, rx = 0) {
      add(new T.BoxGeometry(l, w, h).rotateX(rx).rotateY(ry).rotateZ(rz).translate(x, y, z), c, m);
    }
    function bar(a, b, r, c = steel, m = bright, r2 = r, n = 9) {
      const p = V(...a),
        d = V(...b).sub(p);
      const length = d.length(),
        geom = new T.CylinderGeometry(r2, r, length, n);
      geom.applyQuaternion(new T.Quaternion().setFromUnitVectors(V(0, 1, 0), d.normalize()));
      add(geom.translate(...p.addScaledVector(d, length * 0.5).toArray()), c, m);
    }
    function ball(x, y, z, r, c, m = trims, sy = 1, sz = 1) {
      add(new T.SphereGeometry(r, 16, 10).scale(1, sy, sz).translate(x, y, z), c, m);
    }
    function line(pts, r, c, m) {
      for (let i = 1; i < pts.length; i++) bar(pts[i - 1], pts[i], r, c, m);
    }
    function ring(x, y, z, R, r, c, rx = 0, ry = 0) {
      add(new T.TorusGeometry(R, r, 7, 32).rotateX(rx).rotateY(ry).translate(x, y, z), c, trims);
    }
    const mix = (a, b, f) => a.map((n, i) => n + (b[i] - n) * f);
    // Shared centripetal splines keep the sheer, hard chine and rails tangent
    // across stations. The bottom and topsides still have distinct normals.
    const spline = (pts) =>
      new T.CatmullRomCurve3(
        pts.map((p) => V(...p)),
        false,
        'centripetal'
      );
    const fair = (pts) =>
      spline(pts)
        .getPoints((pts.length - 1) * 5)
        .map((p) => p.toArray());
    function pipe(pts, r, c, m) {
      add(new T.TubeGeometry(spline(pts), Math.max(12, (pts.length - 1) * 5), r, 8, false), c, m);
    }
    function pane(points) {
      // Rounded bonded glazing. Build the pane, rubber gasket and metal reveal
      // on one perimeter so their corner radii and rake always agree.
      const centre = V();
      for (const p of points) centre.add(V(...p).multiplyScalar(0.25));
      const rim = [];
      for (let i = 0; i < 4; i++) {
        const corner = V(...points[i]);
        const side = (j) =>
          V(...points[(i + j) % 4])
            .sub(corner)
            .setLength(0.065)
            .add(corner);
        const arc = new T.QuadraticBezierCurve3(side(3), corner, side(1));
        rim.push(...arc.getPoints(6));
      }
      const edge = rim.map((p) => p.toArray());
      edge.push(edge[0]);
      const face = new T.BufferGeometry();
      const vertices = [...centre.toArray(), ...edge.flat()],
        indices = [];
      for (let i = 1; i < edge.length; i++) indices.push(0, i, i + 1);
      face.setAttribute('position', new T.Float32BufferAttribute(vertices, 3));
      face.setIndex(indices);
      face.computeVertexNormals();
      add(face, 0x152632, glass);
      // Build a stepped aluminium extrusion around the inset glazing, with
      // a sloped reveal, weather seal and outer flange. Each ring shares its
      // cross-section at every corner.
      const normal = V(...points[1])
        .sub(V(...points[0]))
        .cross(V(...points[3]).sub(V(...points[0])))
        .normalize();
      if (normal.dot(centre) < 0) normal.negate();
      function border(dist, out) {
        const curve = rim.map((p, i) => {
          const before = rim[(i + rim.length - 1) % rim.length],
            after = rim[(i + 1) % rim.length];
          const tangent = p.clone().sub(before).normalize().add(after.clone().sub(p).normalize()).normalize();
          const axis = tangent.cross(normal).normalize();
          if (axis.dot(p.clone().sub(centre)) < 0) axis.negate();
          return p.clone().addScaledVector(axis, dist).addScaledVector(normal, out).toArray();
        });
        curve.push(curve[0]);
        return curve;
      }
      let last = border(-0.006, 0.001);
      for (const [r, z, col, mat] of [
        [0.005, 0.016, black, trims],
        [0.014, 0.017, seal, trims],
        [0.022, 0.032, steel, bright],
        [0.036, 0.032, enamel, hull],
        [0.042, 0.026, grey, bright],
        [0.042, -0.031, deck, trims]
      ]) {
        const next = border(r, z);
        sheet(last, next, col, mat);
        last = next;
      }
      closeDetail(() => {
        const bolts = border(0.029, 0.032);

        for (let i = 0; i < rim.length; i += 7) screw(bolts[i + 3], 0.006, normal.toArray());
      });
    }
    // Loft the flared section between corresponding curves. Keep the longitudinal
    // waterline and the knuckle coincident on adjacent panels, but split normals
    // at the knuckle. Five subdivisions per station, 16 per section.
    function loft(base, edge, section, color) {
      const a = fair(base),
        b = fair(edge),
        n = 16,
        p = [],
        idx = [];
      for (let i = 0; i < a.length; i++) {
        for (let j = 0; j <= n; j++) {
          p.push(...section(a[i], b[i], j / n));
          if (i && j) {
            const k = i * (n + 1) + j;
            idx.push(k - n - 2, k - 1, k, k - n - 2, k, k - n - 1);
          }
        }
      }
      const g = new T.BufferGeometry();
      g.setAttribute('position', new T.Float32BufferAttribute(p, 3));
      g.setIndex(idx);
      g.computeVertexNormals();
      add(g, color, hull);
    }
    // A shallow compound bevel catches light on hatch covers and brackets.
    function cover(x, y, z, l, w, h, r, c, m = trims, ry = 0, rz = 0) {
      const X = l * 0.5,
        Y = w * 0.5,
        k = Math.min(r, X * 0.86, Y * 0.86);
      const outline = new T.Shape();
      outline.moveTo(X - k, Y);
      outline.lineTo(-X + k, Y);
      outline.quadraticCurveTo(-X, Y, -X, Y - k);
      outline.lineTo(-X, -Y + k);
      outline.quadraticCurveTo(-X, -Y, -X + k, -Y);
      outline.lineTo(X - k, -Y);
      outline.quadraticCurveTo(X, -Y, X, -Y + k);
      outline.lineTo(X, Y - k);
      outline.quadraticCurveTo(X, Y, X - k, Y);
      const bevel = Math.min(0.009, h * 0.29, k * 0.42);
      const g = new T.ExtrudeGeometry(outline, {
        curveSegments: 4,
        depth: h,
        bevelSegments: 2,
        bevelSize: bevel,
        bevelThickness: bevel
      });
      add(
        g
          .translate(0, 0, -h * 0.5)
          .rotateY(ry)
          .rotateZ(rz)
          .translate(x, y, z),
        c,
        m
      );
    }
    // Add fittings to separate batches for the near view.
    const fittings = new Map();
    let fine = false;
    function closeDetail(fn) {
      fine = true;
      fn();
      fine = false;
    }
    function screw(p, r = 0.012, axis = [0, 0, 1]) {
      const end = V(...p).addScaledVector(V(...axis), r * 0.64);
      bar(p, end.toArray(), r, steel, bright, r, 6);
    }
    function flange(x, y, z, r) {
      bar([x, y, z], [x, y, z + 0.023], r, gun, trims, r, 20);
      bar([x, y, z + 0.023], [x, y, z + 0.037], r * 0.94, steel, bright, r * 0.94, 20);
      for (let k = 0; k < 4; k++) {
        const a = 0.785 + (k * Math.PI) / 2;
        screw([x + r * 0.71 * Math.cos(a), y + r * 0.71 * Math.sin(a), z + 0.036], r * 0.117);
      }
    }
    function link(x, y, z, r, twist) {
      const g = new T.TorusGeometry(r, 0.004, 5, 12)
        .scale(0.72, 1.31, 1)
        .rotateX(Math.PI / 2)
        .rotateZ(twist);
      add(g.translate(x, y, z), steel, bright);
    }
    if (unitOnly) return buildJets();
    // Station table: x, half-beam at sheer, height, chine width, chine Z, keel Z.
    // Fine forward sections and a hard chine run aft into a shallow transom.
    const stations = [
      [-5.4, 1.435, 1.06, 1.32, 0.032, -0.45],
      [-4.76, 1.495, 1.07, 1.36, 0.016, -0.52],
      [-3.3, 1.54, 1.08, 1.403, 0.018, -0.594],
      [-1.58, 1.56, 1.105, 1.414, 0.042, -0.667],
      [0.15, 1.56, 1.16, 1.402, 0.086, -0.71],
      [1.14, 1.548, 1.263, 1.361, 0.135, -0.702],
      [2.05, 1.49, 1.385, 1.28, 0.183, -0.647],
      [2.87, 1.377, 1.537, 1.149, 0.255, -0.535],
      [3.57, 1.289, 1.676, 1.08, 0.379, -0.362],
      [4.21, 1.117, 1.784, 0.915, 0.532, -0.063],
      [4.73, 0.86, 1.858, 0.672, 0.698, 0.233],
      [5.07, 0.568, 1.898, 0.371, 0.827, 0.504],
      [5.29, 0.256, 1.925, 0.094, 0.975, 0.856],
      [5.4, 0, 1.935, 0, 1.793, 1.793]
    ];
    for (const s of [-1, 1]) {
      const strip = (wy, z) => stations.map(([x, w, h, v, k, b]) => [x, s * wy(w, v, x), z(h, k, b, x)]);
      const top = strip(
          (w) => w,
          (h) => h
        ),
        chine = strip(
          (w, v) => v,
          (_, k) => k
        ),
        keel = strip(
          () => 0,
          (_, k, b) => b
        ),
        gunnel = top.map(([x, y, z]) => [x, y * 0.995, z - 0.122]),
        deckEdge = top.map(([x, y, z]) => [x, y * 0.956, z - 0.02]),
        centre = top.map(([x, , z]) => [x, 0, z + 0.016]);
      const bottom = (a, b, t) => {
        const p = mix(a, b, t);
        const round = T.MathUtils.smoothstep(a[0], 1.8, 4.71);
        p[2] += Math.sin(t * Math.PI) * (0.036 + 0.095 * round) * Math.abs(b[1]);
        return p;
      };
      const topside = (a, b, t) => {
        const p = mix(a, b, t);
        const flare = T.MathUtils.smoothstep(a[0], 1.1, 4.82);
        p[1] += s * Math.sin(t * Math.PI) * (0.034 - 0.12 * flare) * Math.abs(b[1]);
        return p;
      };
      loft(keel, chine, bottom, 0x6c777f);
      loft(chine, gunnel, topside, enamel);
      sheet(fair(gunnel), fair(top), 0x2e393e, trims);
      sheet(fair(top), fair(deckEdge), steel, bright);
      sheet(fair(deckEdge), fair(centre), deck, deckCoat);
      pipe(
        top.map(([x, y, z]) => [x, y, z - 0.075]),
        0.056,
        seal,
        trims
      );
      pipe(
        top.map(([x, y, z]) => [x, y, z - 0.014]),
        0.018,
        steel,
        bright
      );
      pipe(chine.slice(0, 12), 0.023, 0x69777a, trims);
      for (const f of [0.42, 0.73]) {
        const runner = fair(chine.slice(0, 11).map((p, i) => bottom(keel[i], p, f)));
        sheet(
          runner,
          runner.map(([x, y, z]) => [x, y + s * 0.045, z - 0.023]),
          0x7f898a
        );
        line(runner, 0.012, 0x6b777b);
      }
      const stern = [keel[0], chine[0], gunnel[0], top[0], centre[0]];
      for (let i = 1; i < stern.length - 1; i++)
        quad(stern[0], stern[i], stern[i + 1], stern[0], i === 1 ? 0x415159 : grey);
      // Recessed fairleads, scuppers and welded coamings.
      for (const j of [1, 3, 6, 8, 9]) {
        const p = topside(chine[j], gunnel[j], j > 5 ? 0.741 : 0.67);
        const q = topside(chine[j + 1], gunnel[j + 1], j > 5 ? 0.741 : 0.67);
        const yaw = Math.atan2(q[1] - p[1], q[0] - p[0]);
        const mid = mix(p, q, 0.3);
        box(mid[0], mid[1] + s * 0.015, mid[2], 0.332, 0.048, 0.129, steel, bright, -0.077, yaw);
        box(mid[0], mid[1] + s * 0.042, mid[2], 0.271, 0.051, 0.083, black, trims, -0.077, yaw);
      }
      // Guardrails with an opening for boarding and a narrow foredeck pulpit.
      for (const run of [
        [0, 1, 2, 3],
        [5, 6, 7, 8, 9, 10, 11, 12]
      ]) {
        const hi = [],
          lo = [];
        for (const i of run) {
          const [x, y, z] = top[i],
            h = i < 4 ? 0.582 : 0.469 - 0.185 * T.MathUtils.smoothstep(x, 3.64, 5.33);
          const a = [x, y * 0.913, z],
            b = [x, y * 0.939, z + h];
          bar(a, b, 0.016);
          bar(a, mix(a, b, 0.13), 0.029, gun, trims);
          closeDetail(() => {
            flange(...a, 0.063);
            bar(mix(a, b, 0.09), mix(a, b, 0.166), 0.025, steel, bright, 0.018, 12);
            for (const f of [0.47, 0.984]) {
              const p = mix(a, b, f);
              bar([p[0], p[1], p[2] - 0.023], [p[0], p[1], p[2] + 0.023], 0.021, grey, bright, 0.021, 12);
            }
          });
          hi.push(b);
          lo.push(mix(a, b, 0.47));
        }
        pipe(hi, 0.018, steel, bright);
        pipe(lo, 0.009, grey, bright);
      }
      for (const j of [1, 3, 7, 10]) {
        const [x, y, z] = top[j];
        box(x, y * 0.79, z + 0.036, 0.352, 0.136, 0.028, black);
        for (const d of [-1, 1]) bar([x + 0.076 * d, y * 0.79, z], [x + 0.076 * d, y * 0.79, z + 0.139], 0.032);
        bar([x - 0.204, y * 0.79, z + 0.141], [x + 0.204, y * 0.79, z + 0.141], 0.028);
        closeDetail(() => {
          for (const d of [-1, 1]) {
            flange(x + 0.076 * d, y * 0.79, z + 0.031, 0.065);
            bar(
              [x + 0.076 * d, y * 0.79, z + 0.083],
              [x + 0.076 * d, y * 0.79, z + 0.145],
              0.035,
              steel,
              bright,
              0.052,
              12
            );
          }
        });
      }
    }

    // Six chamfered sides on the wheelhouse, with a step down to the aft working deck.
    // Pierced bulkheads behind the laminated windows, with an open centre companionway.
    const section = (x, w, corner, y, aft, z) => [
      [x, 0, z],
      [x, w, z],
      [corner, y, z],
      [aft, y, z],
      [aft, 0, z]
    ];
    const foot = section(2.68, 0.74, 2.12, 1.31, -3.39, 0.96),
      sill = section(2.57, 0.835, 1.982, 1.306, -3.29, 1.97),
      lintel = section(2.047, 0.736, 1.554, 1.172, -3.079, 2.89),
      eave = section(2.157, 0.804, 1.634, 1.264, -3.205, 2.94);
    for (const s of [-1, 1]) {
      const side = (pts) => pts.map(([x, y, z]) => [x, y * s, z]);
      for (let j = 0; j < 4; j++) {
        // The aft equipment compartment sits below the wheelhouse roof.
        // The two roof planes meet in a short swept transition aft of the pilothouse.
        const bays = j === 2 ? [0, 0.432, 0.51, 1] : [0, 1];
        const sample = (a, u) => {
          const p = mix(a[j], a[j + 1], u);
          const cut = j === 2 ? T.MathUtils.smoothstep(u, 0.432, 0.51) : j === 3 ? 1 : 0;
          p[2] -= 0.228 * cut * T.MathUtils.smoothstep(p[2], 1.98, 2.872);
          return p;
        };
        const trace = (a) => side(bays.map((t) => sample(a, t)));
        function strip(a, b, c, m) {
          const lo = trace(a),
            hi = trace(b);
          for (let i = 1; i < lo.length; i++) quad(lo[i - 1], lo[i], hi[i], hi[i - 1], c, m);
        }
        if(j!==3)strip(foot, sill, grey);
        else quad(side(foot)[3],[-3.39,.45*s,.96],[-3.29,.45*s,1.97],side(sill)[3],grey);
        strip(lintel, eave, gun, trims);
        const fascia = eave.map(([x, y, z]) => [x - 0.005, y * 0.997, z + 0.027]);
        const lid = eave.map(([x, y, z]) => [x - 0.016, y * 0.982, z + 0.096]);
        strip(eave, fascia, steel, bright);
        strip(fascia, lid, white);
        strip(
          lid,
          lid.map(([x]) => [x, 0, 3.094]),
          grey
        );
        // Parameterize each angled face separately so frames follow the rake.
        const at = (u, v, out = 0.018) => {
          const [x, y, z] = mix(sample(sill, u), sample(lintel, u), v);
          const dx = sill[j][1] - sill[j + 1][1],
            dy = sill[j + 1][0] - sill[j][0],
            len = Math.hypot(dx, dy);
          return [x - (dx * out) / len, s * (y - (dy * out) / len), z];
        };
        const windows = [
          [[0.065, 0.927]],
          [[0.105, 0.879]],
          [
            [0.021, 0.21],
            [0.249, 0.399],
            [0.538, 0.647],
            [0.68, 0.789],
            [0.822, 0.948]
          ],
          [[0.084, 0.53]]
        ][j];
        // Only aluminium between panes. Match the window rake on the two
        // long sides, including the step between the roof planes.
        const panel=(a,b,c,d)=>quad(at(a[0],a[1],0),at(b[0],b[1],0),at(c[0],c[1],0),at(d[0],d[1],0),enamel);
        const slope=j===2?.018:0;
        const end=j===3?.634:1;
        let last=0;
        for (const [a, b] of windows) {
          const v = j === 2 && a > 0.48 ? 0.18 : 0.139,
            t = j === 2 && a > 0.48 ? 0.853 : 0.862;
          const rake = j === 2 ? 0.018 : 0;
          if(j===2&&last===.399){
            panel([last,0],[.432,0],[.432,1],[last+slope,1]);
            panel([.432,0],[.51,0],[.51,1],[.432,1]);
            panel([.51,0],[a,0],[a+slope,1],[.51,1]);
          }else panel([last,0],[a,0],[a+slope,1],[last>0?last+slope:0,1]);
          panel([a,0],[b,0],[b,v],[a,v]);
          panel([a+rake,t],[b+rake,t],[b+rake,1],[a+rake,1]);
          last=b;
          pane([at(a, v), at(b, v), at(b + rake, t), at(a + rake, t)]);
        }
        panel([last,0],[end,0],[end,1],[last+slope,1]);

      }
      const belt = side([
        [-3.286, 1.314, 1.793],
        [-1.815, 1.325, 1.804],
        [-0.52, 1.325, 1.817],
        [0.965, 1.325, 1.857],
        [1.97, 1.319, 1.906],
        [2.57, 0.842, 1.942]
      ]);
      for (let i = 1; i < belt.length; i++) {
        const a = belt[i - 1],
          b = belt[i],
          up = (p) => [p[0], p[1], p[2] + 0.048];
        quad(a, b, up(b), up(a), gun, trims);
        bar(up(a), up(b), 0.011);
      }
      for (const x of [-3.138, -1.71, -0.42, 0.742, 1.82]) {
        bar([x, 1.339 * s, 1.27], [x, 1.312 * s, 1.842], 0.018, steel);
      }
      // Matching sheer-line beads, non-slip handrail and drain bezels.
      line([[1.88,1.308*s,1.952],[1.83,1.399*s,1.96],[.153,1.404*s,1.906],[.06,1.314*s,1.885]],.015);
      for(const x of [-2.87,-2.664,-2.458,-2.252,-2.046]){
        for(const z of [1.294,1.702])bar([x,s*1.348,z],[x,s*1.361,z],.016,steel,bright,.012,6);
      }
      // Exterior cable tray, vents and engine room air intakes.
      box(-2.503, s * 1.329, 1.498, 1.165, 0.049, 0.439, gun);
      for (let k = 0; k < 8; k++)
        box(-2.508, s * 1.372, 1.318 + k * 0.049, 1.113, 0.067, 0.024, steel, trims, 0, 0, s * 0.32);
      for (let k = 0; k < 2; k++) {
        const x = 0.227 + k * 0.824;
        box(x, s * 1.328, 1.581, 0.747, 0.031, 0.415, deck);
        box(x, s * 1.351, 1.581, 0.701, 0.026, 0.378, enamel);
        box(x, s * 1.373, 1.641, 0.1, 0.034, 0.035, gun);
      }
      // Navigation lights and searchlights.
      box(1.31, s * 1.032, 3.096, 0.424, 0.228, 0.094, gun);
      bar([1.34, s * 1.064, 3.137], [1.34, s * 1.064, 3.275], 0.082, s > 0 ? 0xbe3428 : 0x10a678, trims);
      box(1.31, s * 1.032, 3.286, 0.35, 0.22, 0.03, enamel);
      bar([1.75, 0.89 * s, 3.014], [1.75, 0.89 * s, 3.228], 0.044);
      bar([1.61, 0.89 * s, 3.245], [1.853, 0.89 * s, 3.245], 0.098, gun, trims, 0.146, 16);
      bar([1.86, 0.89 * s, 3.245], [1.878, 0.89 * s, 3.245], 0.118, white, bright, 0.118, 16);
      coarse = true;
      // Two raked A-frame supports and crossing tension members.
      for (const x of [0.43, -1.247]) {
        bar([x, 0.754 * s, 3.07], [-0.464, 0.544 * s, 4.24], 0.052, grey, bright);
        bar([x, 0.754 * s, 3.057], [x, 0.754 * s, 3.157], 0.106, gun, trims);
      }
      bar([-0.464, 0.544 * s, 4.24], [0.26, -0.663 * s, 3.106], 0.017);
      bar([-0.464, 0.544 * s, 4.24], [-0.46, 0.84 * s, 4.24], 0.028);
      bar([-0.466, 0.807 * s, 4.23], [-0.49, 0.807 * s, 4.46], 0.047, black, trims);
      bar([-0.49, 0.807 * s, 4.438], [-0.81, 0.821 * s, 5.714], 0.014, gun, trims, 0.006);
      bar([-2.938, 0.932 * s, 2.829], [-2.967, 0.932 * s, 3.39], 0.047);
      bar([-2.965, 0.932 * s, 3.31], [-3.435, 0.932 * s, 4.96], 0.013, enamel, trims, 0.007);
      // Aft storage and towing eyes.
      box(-4.141, 0.92 * s, 1.287, 1.166, 0.593, 0.413, grey, hull);
      box(-4.141, 0.92 * s, 1.502, 1.189, 0.608, 0.043, gun);
      box(-4.141, 0.92 * s, 1.542, 1.203, 0.632, 0.067, enamel, hull);
      for (const x of [-4.54, -3.769]) box(x, s * 1.232, 1.458, 0.058, 0.052, 0.12, steel, bright);
      coarse = false;
      line(
        [
          [-5.356, 1.311 * s, 1.63],
          [-5.356, 0.541 * s, 1.63],
          [-5.356, 0.541 * s, 1.082]
        ],
        0.022
      );
      line(
        [
          [-5.356, 1.311 * s, 1.355],
          [-5.356, 0.541 * s, 1.355]
        ],
        0.013
      );
      // Bow windlass, chain stopper, roller and paired horns.
      bar([4.25, 0.145 * s, 1.79], [4.25, 0.145 * s, 2.026], 0.089, steel);
      bar([4.25, 0.145 * s, 2.019], [4.25, 0.145 * s, 2.049], 0.113, gun);
      bar([4.76, 0.107 * s, 1.91], [5.354, 0.107 * s, 2.005], 0.041);
      bar([0.822, 0.365 * s, 3.17], [1.47, 0.365 * s, 3.165], 0.034, steel, bright, 0.087);
      bar([1.465, 0.365 * s, 3.165], [1.48, 0.365 * s, 3.165], 0.068, black, trims);
    }
    // Foredeck escape hatch, dog clamps, chain stopper and bow roller.
    cover(3.254, 0, 1.673, 0.913, 1.111, 0.083, 0.092, gun, trims, -0.177);
    cover(3.254, 0, 1.719, 0.864, 1.055, 0.061, 0.085, enamel, hull, -0.177);
    cover(4.417, 0, 1.876, 0.668, 0.59, 0.045, 0.055, deck, trims, -0.14);
    for (const s of [-1, 1]) {
      bar([4.209, 0.144 * s, 1.895], [4.209, 0.144 * s, 2.047], 0.103, steel, bright, 0.086, 20);
      bar([4.209, 0.144 * s, 2.041], [4.209, 0.144 * s, 2.066], 0.121, grey, hull, 0.121, 24);
      const profile = [
        [4.66, 1.882],
        [4.882, 2.021],
        [5.424, 2.067],
        [5.45, 1.91],
        [4.847, 1.875]
      ];
      const outer = profile.map(([x, z]) => [x, 0.123 * s, z]),
        inner = profile.map(([x, z]) => [x, 0.101 * s, z]);
      sheet([...outer, outer[0]], [...inner, inner[0]], steel, bright);
      for (const pts of [outer, inner]) {
        quad(pts[0], pts[1], pts[2], pts[3], grey, hull);
        quad(pts[0], pts[3], pts[4], pts[0], grey, hull);
      }
      const a = [5.435, 0.032 * s, 1.547],
        b = [5.41, 0.185 * s, 1.581],
        c = [5.367, 0.221 * s, 1.798],
        d = [5.365, 0.081 * s, 1.693];
      quad(a, b, c, d, steel, bright);
      bar(a, c, 0.018, gun, bright, 0.008);
      closeDetail(() => {
        for (const x of [2.944, 3.54]) {
          const z = 1.77 + 0.18 * (x - 3.254);
          box(x, s * 0.431, z, 0.134, 0.075, 0.033, steel, bright, -0.177);
          bar([x - 0.058, 0.435 * s, z + 0.021], [x + 0.068, 0.435 * s, z + 0.039], 0.014, black, trims);
        }
        for (let k = 0; k < 7; k++) {
          const x = 2.903 + k * 0.117;
          screw([x, 0.498 * s, 1.754 + 0.18 * (x - 3.254)]);
        }
        for (const x of [4.843, 5.363]) screw([x, 0.121 * s, 1.974], 0.044, [0, s, 0]);
        flange(4.488, 0.178 * s, 1.912, 0.074);
        const stop = [
          [4.521, 0.111 * s, 1.941],
          [4.53, 0.111 * s, 2.066],
          [4.67, 0.091 * s, 2.067]
        ];
        line(stop, 0.021);
      });
    }
    bar([5.379, -0.141, 1.964], [5.379, 0.141, 1.964], 0.067, gun, trims, 0.067, 22);
    bar([5.421, 0, 1.948], [5.438, 0, 1.568], 0.037, steel, bright, 0.026, 16);
    bar([5.428, -0.196, 1.576], [5.428, 0.196, 1.576], 0.031, steel, bright, 0.031, 16);
    closeDetail(() => {
      for (let i = 0; i < 22; i++) {
        const p = new T.TorusGeometry(0.028, 0.007, 6, 14).scale(1.4, 0.81, 1).rotateX(((i % 2) * Math.PI) / 2);
        add(p.translate(4.268 + i * 0.052, 0, 1.962 + (0.104 * i) / 22), gun, bright);
      }
      // Stem guard and its welded attachment eyes follow the actual forefoot.
      for (const s of [-1, 1]) {
        const guard = [
          [5.063, 0, 0.489],
          [5.192, 0, 0.662],
          [5.302, 0, 0.863],
          [5.36, 0, 1.139],
          [5.395, 0, 1.558]
        ];
        const edge = guard.map(([x, , z], i) => [x - 0.027, s * (0.061 + i * 0.008), z + 0.023]);
        sheet(fair(guard), fair(edge), steel, bright);
        for (let i = 0; i < 11; i++) {
          const t = i / 10;
          link(5.118 + 0.235 * t, s * (0.063 + 0.031 * t), 0.55 + 0.509 * t, 0.022, ((i % 2) * Math.PI) / 2);
        }
      }
    });
    // Rescue equipment remains clear of the companionway.
    for (const y of [0.631, 1.132]) bar([-3.516, y, 1.11], [-3.373, y, 2.986], 0.026);
    for (let i = 0; i < 7; i++)
      bar([-3.513 + 0.018 * i, 0.631, 1.252 + 0.273 * i], [-3.513 + 0.018 * i, 1.132, 1.252 + 0.273 * i], 0.023);
    ring(-3.443, -0.873, 1.79, 0.303, 0.077, orange, 0, Math.PI / 2);
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2 + 0.57;
      box(-3.443, -0.873 + 0.3 * Math.cos(a), 1.79 + 0.3 * Math.sin(a), 0.154, 0.157, 0.118, white, trims, 0, 0, a);
    }
    coarse = true;
    // Radar reflector, scanner and optical turret.
    box(-0.443, 0, 4.234, 0.668, 1.442, 0.082, gun);
    box(-0.443, 0, 4.292, 0.653, 1.422, 0.036, enamel);
    const stack = (x, z, h, r, c, r2 = r) => bar([x, 0, z], [x, 0, z + h], r, c, trims, r2, 24);
    stack(-0.446, 4.301, 0.115, 0.269, grey);
    stack(-0.446, 4.416, 0.227, 0.354, white, 0.333);
    ball(-0.446, 0, 4.622, 0.333, white, trims, 1, 0.42);
    ring(-0.446, 0, 4.45, 0.35, 0.016, gun);
    stack(-0.415, 3.086, 0.58, 0.159, gun);
    stack(-0.415, 3.66, 0.104, 0.224, grey);
    box(-0.415, 0, 3.84, 0.18, 1.793, 0.145, white, hull, 0, 0.33);
    stack(1.563, 3.073, 0.126, 0.211, gun);
    ball(1.563, 0, 3.351, 0.214, enamel, hull);
    bar([1.719, 0, 3.371], [1.802, 0, 3.371], 0.127, black, trims);
    bar([1.802, 0, 3.371], [1.818, 0, 3.371], 0.095, 0x112233, glass);
    box(-2.34, 0, 2.891, 0.877, 1.51, 0.103, gun);
    bar([-2.34, -0.686, 3.118], [-2.34, 0.686, 3.118], 0.229, enamel, hull, 0.229, 20);
    for (const y of [-0.431, 0.431]) ring(-2.34, y, 3.118, 0.229, 0.021, gun, Math.PI / 2);
    // Tapered equipment plinth, antenna insulators and power feeds.
    cover(-0.441, 0, 3.13, 1.22, 1.32, 0.119, 0.104, gun);

    cover(-0.441, 0, 3.205, 1.163, 1.251, 0.048, 0.093, grey, hull);
    for (const s of [-1, 1]) {
      const aft = [
        [-0.95, 0.507 * s, 3.229],
        [-0.689, 0.437 * s, 3.648],
        [-0.215, 0.437 * s, 3.648],
        [0.016, 0.507 * s, 3.229]
      ];
      quad(...aft, grey, hull);
      line(aft, 0.016);
      for (let i = 0; i < 5; i++)
        box(-0.732 + i * 0.136, 0.494 * s, 3.384, 0.072, 0.019, 0.136, gun, trims, 0, 0, 0.152 * s);
      bar([-0.431, 0.631 * s, 3.86], [-0.431, 0.929 * s, 3.86], 0.021);
      bar([-0.431, 0.909 * s, 3.842], [-0.455, 0.909 * s, 4.015], 0.036, steel, bright);
      bar([-0.455, 0.909 * s, 4.01], [-0.648, 0.918 * s, 4.899], 0.012, gun, trims, 0.004);
      for (let i = 0; i < 4; i++) {
        const z = 4.311 + i * 0.038;
        bar([-0.47, 0.807 * s, z], [-0.47, 0.807 * s, z + 0.018], 0.054, steel, bright);
      }
      // Rails are continuous over the lowered aft deck.
      const hand = [
        [-3.001, 1.064 * s, 2.776],
        [-2.886, 1.064 * s, 3.019],
        [-1.156, 1.064 * s, 3.019],
        [-0.457, 1.064 * s, 3.227],
        [0.886, 1.064 * s, 3.227],
        [1.031, 1.064 * s, 3.034]
      ];
      line(hand, 0.017);
      for (const x of [-2.644, -1.315, -0.381, 0.456])
        bar([x, 1.064 * s, x < -1 ? 2.81 : 3.04], [x, 1.064 * s, x < -1 ? 3.019 : 3.227], 0.014);
    }
    coarse = false;
    // Exterior details on the rear service deck and companionway.
    closeDetail(() => {
      cover(-4.498, 0, 1.105, 1.31, 0.972, 0.041, 0.095, gun);
      cover(-4.498, 0, 1.137, 1.261, 0.924, 0.026, 0.072, deck, deckCoat);
      for (const s of [-1, 1]) {
        for (const x of [-4.98, -4.02]) {
          cover(x, 0.335 * s, 1.156, 0.147, 0.089, 0.009, 0.016, gun);
          bar([x - 0.066, 0.335 * s, 1.163], [x + 0.066, 0.335 * s, 1.163], 0.012);
        }
        coarse = true;
        for (const x of [-4.519, -3.771]) {
          box(x, 0.617 * s, 1.479, 0.08, 0.039, 0.169, gun);
          box(x, 0.589 * s, 1.48, 0.063, 0.018, 0.115, steel, bright);
          screw([x, 0.577 * s, 1.466], 0.012, [0, -s, 0]);
        }
        // Spliced docking line on the two locker tops.
        for (let j = 0; j < 5; j++) {
          const pts = [];
          for (let i = 0; i <= 32; i++) {
            const a = (Math.PI * 2 * i) / 32;
            pts.push([
              -4.141 + (0.368 - 0.024 * j) * Math.cos(a),
              0.92 * s + (0.228 - j * 0.026) * Math.sin(a),
              1.596 + 0.004 * j + 0.003 * Math.sin(a * 4)
            ]);
          }
          line(pts, 0.014, s < 0 ? 0x313f46 : 0xb3a58a, trims);
        }
        pipe(
          [
            [-4.486, s * 0.874, 1.642],
            [-4.17, s * 0.818, 1.647],
            [-3.721, s * 0.927, 1.628],
            [-3.532, s * 1.01, 1.562],
            [-3.514, s * 1.121, 1.196]
          ],
          0.013,
          s < 0 ? gun : 0xb3a58a,
          trims
        );
        coarse = false;
        // Welded chainplate and a gusset at the aft boarding gap.
        const a = [-5.352, s * 0.536, 1.085];
        flange(...a, 0.076);
        bar(a, [-5.354, s * 0.854, 1.379], 0.016);
        const b = [-5.356, s * 1.297, 1.079];
        bar(b, [-5.352, s * 1.306, 1.628], 0.018);
        flange(...b, 0.063);
        for (let i = 0; i < 5; i++) {
          const y = s * (0.565 + i * 0.159);
          box(-5.414, y, 0.779, 0.032, 0.108, 0.049, seal);
        }
        // Door jamb and recessed drain around the sliding side panel.
        line(
          [
            [-0.469, s * 1.34, 1.152],
            [-0.458, s * 1.344, 1.866],
            [-0.576, s * 1.316, 1.911],
            [-0.622, s * 1.304, 2.035],
            [-0.872, s * 1.186, 2.645]
          ],
          0.009,
          gun,
          trims
        );
        line(
          [
            [-0.736, s * 1.337, 1.432],
            [-0.736, s * 1.391, 1.463],
            [-0.736, s * 1.391, 1.71],
            [-0.736, s * 1.331, 1.746]
          ],
          0.014
        );
        for (let i = 0; i < 3; i++) {
          const x = -1.071 - i * 0.17;
          box(x, s * 1.321, 1.566, 0.09, 0.052, 0.217, deck);
          for (let j = 0; j < 4; j++) box(x, s * 1.349, 1.498 + 0.041 * j, 0.073, 0.021, 0.019, gun);
        }
        for (const z of [1.539, 1.819])
          line(
            [
              [2.492, s * 0.993, z],
              [2.556, s * 0.998, z],
              [2.697, s * 0.734, z],
              [2.731, s * 0.423, z],
              [2.619, s * 0.423, z]
            ],
            0.014
          );
        for (const i of [0, 1, 2]) {
          const x = 3.68 + 0.307 * i;
          const y = [1.186, 1.108, 1.03][i] * s;
          const z = 1.719 + 0.049 * i;
          bar([x, y, z - 0.047], [x, y, z + 0.057], 0.031, gun, trims, 0.018);
        }
      }
    });
    // Close-range hardware grouped by finish. All dimensions are in metres.
    closeDetail(() => {
      for (const s of [-1, 1]) {
        // Recessed lamp reflector, lens, protective rim and mounting yoke.
        for (const [x, r, c, m] of [
          [1.868, 0.15, gun, trims],
          [1.881, 0.136, steel, bright],
          [1.893, 0.119, 0x536471, glass]
        ]) {
          bar([x, 0.89 * s, 3.245], [x + 0.014, 0.89 * s, 3.245], r, c, m, r, 28);
        }
        for (let k = 0; k < 8; k++) {
          const a = k * Math.PI * 0.25;
          bar(
            [1.907, 0.89 * s + 0.073 * Math.cos(a), 3.245 + 0.073 * Math.sin(a)],
            [1.918, 0.89 * s + 0.073 * Math.cos(a), 3.245 + 0.073 * Math.sin(a)],
            0.021,
            white,
            bright,
            0.021,
            10
          );
          screw([1.892, 0.89 * s + 0.13 * Math.cos(a), 3.245 + 0.13 * Math.sin(a)], 0.008, [1, 0, 0]);
        }
        for (const d of [-1, 1]) {
          bar([1.713, 0.89 * s + d * 0.144, 3.1], [1.713, 0.89 * s + d * 0.144, 3.263], 0.018);
          bar([1.713, 0.89 * s + d * 0.117, 3.256], [1.713, 0.89 * s + d * 0.174, 3.256], 0.039, gun, trims);
        }
        // Deck edge stanchion hardware, hinges, fold-down grips and hose racks.
        for (const x of [0.227, 1.051]) {
          for (const d of [-1, 1]) {
            bar([x + 0.289 * d, 1.39 * s, 1.454], [x + 0.211 * d, 1.39 * s, 1.454], 0.014);
            screw([x + 0.289 * d, 1.372 * s, 1.743], 0.012, [0, s, 0]);
            screw([x + 0.289 * d, 1.372 * s, 1.422], 0.012, [0, s, 0]);
          }
          line(
            [
              [x - 0.042, 1.37 * s, 1.641],
              [x - 0.042, 1.409 * s, 1.641],
              [x + 0.042, 1.409 * s, 1.641],
              [x + 0.042, 1.37 * s, 1.641]
            ],
            0.009
          );
        }
        for (let k = 0; k < 3; k++) {
          const x = -2.922 + 0.427 * k;
          bar([x, 1.41 * s, 1.297], [x, 1.41 * s, 1.704], 0.011);
        }
        for (const x of [-1.547, -0.458]) {
          for (let k = 0; k < 5; k++) screw([x, (1.313 - k * 0.027) * s, 2.014 + 0.18 * k], 0.008, [0, s, 0]);
        }
        coarse = true;
        // Quick-release clamps for the life raft and hinged mast bracing.
        for (const x of [-2.704, -2.028])
          box(x, 0.547 * s, 3.017, 0.062, 0.047, 0.217, grey, bright, 0, 0, s * 0.22);
        for (const x of [-1.247, 0.43]) {
          flange(x, 0.754 * s, 3.104, 0.115);
          const base = [x, 0.754 * s, 3.077],
            cap = [-0.464, 0.544 * s, 4.24];
          for (const t of [0.177, 0.255, 0.81, 0.885])
            bar(mix(base, cap, t), mix(base, cap, t + 0.018), 0.062, gun, trims, 0.062, 12);
          pipe(
            [base, [x - 0.063, 0.731 * s, 3.214], [-0.317 + x * 0.39, 0.568 * s, 3.83], cap],
            0.009,
            black,
            trims
          );
        }
        bar([-0.92, 0.74 * s, 3.608], [-0.083, 0.735 * s, 3.608], 0.022);
        line(
          [
            [-0.617, 0.498 * s, 4.206],
            [-0.91, 0.723 * s, 3.693],
            [-0.832, 0.723 * s, 3.239],
            [-0.67, 0.723 * s, 3.038]
          ],
          0.013,
          black,
          trims
        );
        coarse = false;
      }
      coarse = true;
      cover(-0.439, 0, 4.329, 0.691, 1.475, 0.035, 0.067, grey, hull);
      stack(-0.446, 4.337, 0.066, 0.317, gun);
      for (let k = 0; k < 20; k++) {
        const a = (k * Math.PI) / 10;
        screw([-0.446 + 0.324 * Math.cos(a), 0.324 * Math.sin(a), 4.424], 0.012);
      }
      for (const z of [4.48, 4.497]) ring(-0.446, 0, z, 0.346, 0.006, deck);
      cover(1.557, 0, 3.106, 0.512, 0.52, 0.058, 0.106, grey, hull);
      for (const [x, r, c, m] of [
        [1.808, 0.122, steel, bright],
        [1.818, 0.106, seal, trims],
        [1.828, 0.083, 0x163341, glass],
        [1.839, 0.048, 0x0e242f, glass]
      ]) {
        bar([x, 0, 3.371], [x + 0.012, 0, 3.371], r, c, m, r, 28);
      }
      coarse = false;
      for (const y of [-0.52, 0.52]) {
        line(
          [
            [-3.345, y, 1.436],
            [-3.517, y, 1.436],
            [-3.424, y, 2.317],
            [-3.273, y, 2.317]
          ],
          0.016
        );
      }
    });
    function geometryOf(b) {
      const g = new T.BufferGeometry();
      for (const [k, arr] of [
        ['position', b.p],
        ['normal', b.n],
        ['color', b.c]
      ])
        g.setAttribute(k, new T.Float32BufferAttribute(arr, 3));
      g.setIndex(b.i);
      return g;
    }
    const details = [];
    for (const batch of [batches, fittings, original])
      for (const [material, b] of batch) {
        const mesh = new T.Mesh(geometryOf(b), material);
        mesh.receiveShadow = true;
        if(material===glass)mesh.renderOrder=14;
        root.add(mesh);
        if (batch === fittings) details.push(mesh);
        if(batch===original)placeholders.push(mesh);
      }
    // Small, boat-local depth map. Reusing the island shadow map for a moving
    // vessel would require redrawing the whole coast at every change in heading.
    const depthScene = new T.Scene(),
      lightCam = new T.OrthographicCamera(-5.98, 5.98, 5.98, -5.98, 0.1, 24);
    const lastSun = V(),
      localSun = V(),
      inverse = new T.Quaternion(),
      center = V(0, 0, 1.63);
    const size = 512,
      depthTarget = new T.WebGLRenderTarget(size, size);
    depthTarget.depthTexture = new T.DepthTexture(size, size, T.UnsignedIntType);
    const lightVector = { value: lastSun },
      localDepth = { value: depthTarget.depthTexture },
      lightMatrix = { value: new T.Matrix4() },
      hasDepth = { value: false };
    lightCam.up.set(0, 0, 1);
    const silhouette = new T.MeshBasicMaterial({ side: T.DoubleSide, colorWrite: false });
    for (const m of root.children) if (!details.includes(m)) depthScene.add(new T.Mesh(m.geometry, silhouette));
    // Shadow proxies remain batched in boat space. Fine hardware is drawn at inspection range.
    let rig=null;
    const moulding=root.children.filter(m=>!placeholders.includes(m));
    const legacyFine=new Set(details);
    const pumpMaterials=new Set();
    let reflections;
    function pumpLight(material){
      material.envMap=reflections;
      material.envMapIntensity=material.metalness>.7?.87:.54;
      material.needsUpdate=true;
    }
    function rigShadow(){
      rig?.traverse(m=>{
        if(m.isMesh)depthScene.add(new T.Mesh(m.geometry,silhouette));
      });
      lastSun.set(0,0,0);
    }
    global.MarineRefit?.mount(T,root,'launch-refit',asset=>{
      rig=asset;
      rigShadow();
      for(const m of placeholders)m.visible=false;
    });
    // Only the original moulding and its fittings are superseded. The
    // independently loaded radar package, live bridge and waterjet pivots keep
    // their own attachment points, including when the network loads in reverse.
    global.MarineRefit?.mount(T,root,'launch-hull',asset=>{
      const parts=['K108_Hull','K108_Nonskid','K108_Panes','K108_Cabin']
        .map(id=>asset.getObjectByName(id));
      if(!parts.every(m=>m?.geometry?.attributes?.color))throw Error('Incomplete Kestrel shell');
      // Keep the wave-coupled clearcoat, local shadows and live sky reflection.
      reflections=parts[0].material.envMap;
      if(reflections)pumpMaterials.forEach(pumpLight);
      parts[0].material=hull;
      parts[1].material=deckCoat;
      parts[2].material=glass;
      parts[2].renderOrder=14;
      const shadow=[];
      asset.traverse(m=>{
        if(!m.isMesh)return;
        m.receiveShadow=true;
        if(['K108_Inox','K108_Fasteners'].includes(m.name))m.material=bright;
        if(['K108_Fasteners','K108_Lines'].includes(m.name))details.push(m);
        else if(m!==parts[2]&&m.name!=='K108_Livery')shadow.push(new T.Mesh(m.geometry,silhouette));
      });
      for(const m of moulding)root.remove(m);
      for(let i=details.length-1;i>=0;i--)if(legacyFine.has(details[i]))details.splice(i,1);
      depthScene.clear();
      depthScene.add(...shadow);
      rigShadow();
    });
    // Local metres, including the aft buckets and the mast. Test the complete
    // boat, not the origin, so an edge of the bow can still receive shadows.
    const shadeBounds = new T.Box3(V(-7.1,-2,-1), V(5.8,2,6.2));
    const shadeClip = new T.Matrix4(), shadeView = new T.Frustum();
    function shade(renderer, camera, pivot, sun, fast) {
      hasDepth.value = false;
      if (!pivot.visible || !root.visible) return;
      const range2 = camera.position.distanceToSquared(pivot.position);
      if(rig){
        rig.visible=range2<31**2;
        for(const m of placeholders)m.visible=!rig.visible;
      }
      for (const mesh of details) mesh.visible = range2 < 28 ** 2;
      if (fast || range2 >= 43 ** 2 ||
          !(renderer.capabilities.isWebGL2 || renderer.extensions.has('WEBGL_depth_texture'))) return;
      // Called before WebGLRenderer updates the scene. Only refresh the two
      // ancestor chains, including shipVisual's scale when under way.
      camera.updateWorldMatrix(true,false);
      root.updateWorldMatrix(true,false);
      shadeClip.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse).multiply(root.matrixWorld);
      if (!shadeView.setFromProjectionMatrix(shadeClip).intersectsBox(shadeBounds)) return;
      hasDepth.value = true;
      inverse.copy(pivot.quaternion).invert();
      localSun.copy(sun).applyQuaternion(inverse);
      if (localSun.distanceToSquared(lastSun) < 0.00032) return;
      lastSun.copy(localSun);
      lightCam.position.copy(center).addScaledVector(localSun, 12);
      lightCam.lookAt(center);
      lightCam.updateMatrixWorld();
      lightMatrix.value.multiplyMatrices(lightCam.projectionMatrix, lightCam.matrixWorldInverse);
      renderer.setRenderTarget(depthTarget);
      renderer.render(depthScene, lightCam);
      renderer.setRenderTarget(null);
    }
    return buildJets();

    function buildJets() {
      // Build the two units after the fixed shadow map. Hardware shared by both
      // sides is batched per moving part, never baked into the transom.
      const jetFinish = unitOnly
        ? new T.MeshStandardMaterial({ vertexColors: true, side: T.DoubleSide, metalness: 0.34, roughness: 0.585 })
        : new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,metalness:.52,roughness:.422});
      const polished = unitOnly
        ? new T.MeshStandardMaterial({ vertexColors: true, side: T.DoubleSide, metalness: 0.78, roughness: 0.26 })
        : new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,metalness:.81,roughness:.205});
      if(!unitOnly){
        for(const m of [jetFinish,polished]){
          pumpMaterials.add(m);
          if(reflections)pumpLight(m);
        }
        // Very fine cast-aluminium grain in local part coordinates. Avoid
        // sliding the patina on the bucket when it swings through reverse.
        jetFinish.onBeforeCompile=program=>{
          program.uniforms.castGrain={value:tile};
          program.vertexShader='varying vec3 castPoint;\n'+program.vertexShader.replace(
            '#include <begin_vertex>','#include <begin_vertex>\n castPoint=position;');
          program.fragmentShader='varying vec3 castPoint; uniform sampler2D castGrain;\n'+program.fragmentShader
            .replace('#include <color_fragment>',`
              #include <color_fragment>
              vec2 foundryUV=vec2(castPoint.x+castPoint.y*.785,castPoint.z-castPoint.x*.47);
              float castWear=texture2D(castGrain,foundryUV*1.47).g;
              float casting=smoothstep(-.28,.175,castPoint.z);
              diffuseColor.rgb*=mix(vec3(.47,.575,.63),vec3(.96,.985,1.),casting)*(.829+.353*castWear);`)
            .replace('#include <roughnessmap_fragment>',
              '#include <roughnessmap_fragment>\n roughnessFactor+=.234*(castWear-.43);');
        };
      }
      const iron = 0x58656e,
        alloy = 0x74818a,
        edge = 0xaab6c0,
        shaft = 0xc4c9ce;
      const lining = 0x101a20,
        bronze = 0xa98757;
      function rigidPart(name, fn, material = jetFinish) {
        component = { p: [], n: [], c: [], i: [] };
        fn();
        const mesh = new T.Mesh(geometryOf(component), material);
        mesh.castShadow = mesh.receiveShadow = unitOnly;
        component = null;
        mesh.name = name;
        return mesh;
      }
      // Axis of revolution is X, so the bore looks directly aft.
      function spun(section, color) {
        add(
          new T.LatheGeometry(
            section.map(([x, r]) => new T.Vector2(r, x)),
            48
          ).rotateZ(-Math.PI / 2),
          color
        );
      }
      function cheek(y, thickness, points, color) {
        const shape = new T.Shape(points.map(([x, z]) => new T.Vector2(x, z)));
        const g = new T.ExtrudeGeometry(shape, {
          depth: thickness,
          bevelSize: 0.004,
          bevelThickness: 0.003,
          bevelSegments: 2
        });
        add(g.rotateX(Math.PI / 2).translate(0, y + thickness / 2, 0), color);
      }
      const pump = rigidPart('Waterjet · stator and mounting saddle', () => {
        // The transom is at x=+.37 in the local pump frame.
        cover(0.364, 0, 0.05, 0.749, 0.69, 0.008, 0.043, seal, trims, Math.PI / 2);
        cover(0.342, 0, 0.05, 0.742, 0.682, 0.026, 0.044, edge, trims, Math.PI / 2);
        function stud(x, y, z, r) {
          bar([x, y, z], [x - 0.004, y, z], r * 1.31, iron, trims, r * 1.31, 20);
          bar([x - 0.004, y, z], [x - 0.014, y, z], r, 0x434c54, trims, r, 6);
          bar([x - 0.014, y, z], [x - 0.019, y, z], r * 0.54, shaft, trims, r * 0.51, 12);
        }
        for (const d of [-1, 1]) {
          for (const z of [-0.276, -0.125, 0.026, 0.183, 0.376]) stud(0.323, 0.309 * d, z, 0.012);
          for (const y of [-0.17, 0, 0.17]) stud(0.323, y, d > 0 ? 0.393 : -0.296, 0.012);
        }
        // Plumb the two port elbows to the stationary stern fittings,
        // keeping the loops above the nozzle's full steering envelope.
        for(const s of [-1,1]){
          const y=.27*s;
          const hose=[[.317,y,.344],[.196,y,.414],[.081,y+.033*s,.386],
            [.147,y+.093*s,.298],[.269,y+.109*s,.295]];
          pipe(hose,.016,0x162024,trims);
          for(const [i,j] of [[0,1],[4,3]]){
            const p=hose[i],q=mix(p,hose[j],.232);
            bar(p,q,.026,bronze,trims,.026,6);
            bar(q,mix(p,hose[j],.364),.021,shaft,trims,.022,12);
          }
        }
        // Gasket, inspection collar and tapered pump housing.
        bar([0.32, 0, 0], [0.29, 0, 0], 0.293, gun, trims, 0.293, 40);
        bar([0.29, 0, 0], [0.258, 0, 0], 0.286, alloy, trims, 0.283, 40);
        spun(
          [
            [0.26, 0.248],
            [0.235, 0.246],
            [0.145, 0.212],
            [0.079, 0.206],
            [0.022, 0.193]
          ],
          iron
        );
        for (const [x, r, c] of [
          [0.298, 0.291, seal],
          [0.262, 0.282, edge],
          [0.15, 0.214, gun],
          [0.078, 0.207, alloy],
          [0.035, 0.196, black]
        ]) {
          ring(x, 0, 0, r, 0.006, c, 0, Math.PI / 2);
        }
        for (let j = 0; j < 16; j++) {
          const a = (j * Math.PI) / 8,
            y = Math.cos(a),
            z = Math.sin(a);
          if (!(j % 2)) stud(0.258, 0.265 * y, 0.265 * z, 0.014);
        }
        for (const d of [-1, 1]) {
          // Split bearing forks, through pins, keeper caps and cotter bolts.
          cheek(
            0.32 * d,
            0.034,
            [
              [0.323, 0.16],
              [0.144, 0.126],
              [0.003, 0.104],
              [-0.039, 0.073],
              [-0.039, 0.026],
              [0.003, -0.003],
              [0.126, -0.019],
              [0.323, -0.097]
            ],
            iron
          );
          bar([0, 0.283 * d, 0.05], [0, 0.409 * d, 0.05], 0.032, bronze, trims, 0.032, 20);
          bar([0, 0.393 * d, 0.05], [0, 0.403 * d, 0.05], 0.049, edge, trims, 0.049, 20);
          screw([0, 0.403 * d, 0.05], 0.023, [0, d, 0]);
          // Vertical steering bearings, just clear of the moving mouth.
          bar([0, 0, 0.172 * d], [0, 0, 0.24 * d], 0.055, gun, trims, 0.048, 24);
          screw([0, 0, 0.241 * d], 0.025, [0, 0, d]);
          bar([0.14, 0, 0.19 * d], [0, 0, 0.212 * d], 0.041, iron, trims, 0.034, 14);
        }
        // Outboard lift ram clevis and steering servo base.
        cover(0.308, 0.368, 0.296, 0.122, 0.2, 0.021, 0.032, iron, trims, Math.PI / 2);
        for (const d of [-1, 1]) {
          cheek(
            0.431 + d * 0.032,
            0.012,
            [
              [0.307, 0.251],
              [0.307, 0.342],
              [0.26, 0.331],
              [0.232, 0.314],
              [0.23, 0.286],
              [0.247, 0.267]
            ],
            alloy
          );
          stud(0.293, 0.305, 0.296 + d * 0.034, 0.012);
        }
        bar([0.262, 0.383, 0.296], [0.262, 0.479, 0.296], 0.018, bronze, trims, 0.018, 24);
        screw([0.262, 0.479, 0.296], 0.017, [0, 1, 0]);
        cover(0.265, -0.252, 0.244, 0.122, 0.075, 0.053, 0.022, alloy);
        bar([0.219, -0.252, 0.232], [0.219, -0.252, 0.316], 0.021, steel, trims, 0.021, 24);
        screw([0.219, -0.252, 0.316], 0.018);
      });
      const nozzle = rigidPart('Waterjet · steerable nozzle', () => {
        // A true annular outlet with a dark tapered bore, stator vanes and hub.
        spun(
          [
            [0.032, 0.193],
            [-0.008, 0.203],
            [-0.046, 0.2],
            [-0.21, 0.167],
            [-0.267, 0.164],
            [-0.28, 0.169],
            [-0.29, 0.166]
          ],
          alloy
        );
        spun(
          [
            [-0.29, 0.166],
            [-0.29, 0.145],
            [-0.273, 0.145]
          ],
          edge
        );
        spun(
          [
            [-0.273, 0.145],
            [-0.195, 0.148],
            [-0.032, 0.163],
            [0.008, 0.163]
          ],
          0x222e36
        );
        bar([0.009, 0, 0], [0, 0, 0], 0.171, lining, trims, 0.171, 40);
        bar([0, 0, 0], [-0.109, 0, 0], 0.055, iron, trims, 0.027, 26);
        bar([-0.11, 0, 0], [-0.125, 0, 0], 0.027, steel, trims, 0.005, 16);
        for (let j = 0; j < 7; j++) {
          const a = (2 * Math.PI * j) / 7,
            c = Math.cos(a),
            s = Math.sin(a);
          box(-0.023, 0.097 * c, 0.097 * s, 0.039, 0.132, 0.006, gun, trims, 0, 0, a);
        }
        for (const [x, r, c] of [
          [-0.051, 0.199, gun],
          [-0.214, 0.167, iron],
          [-0.274, 0.166, edge]
        ])
          ring(x, 0, 0, r, 0.006, c, 0, Math.PI / 2);
        for (const d of [-1, 1]) {
          bar([-0.055, 0.197 * d, 0], [-0.227, 0.165 * d, 0], 0.011, iron, trims, 0.009, 6);
        }
        bar([-0.052, 0, -0.194], [-0.209, 0, -0.168], 0.009, iron, trims, 0.007, 6);
        // Steering arm and actuator rod eye.
        cheek(
          0,
          0.032,
          [
            [-0.048, 0.173],
            [-0.199, 0.154],
            [-0.174, 0.241],
            [-0.119, 0.25],
            [-0.096, 0.205]
          ],
          alloy
        );
        bar([-0.147, 0, 0.232], [-0.147, 0, 0.302], 0.018, edge, trims, 0.018, 18);
        screw([-0.147, 0, 0.302], 0.015);
      });
      const bucket = rigidPart('Waterjet · reversing bucket', () => {
        // Scalloped casting. Each section follows the water around the crown
        // and back under the nozzle. The outboard sections flare into scoops.
        const stations = [
          [0.0, [-0.351, 0.175], [-0.49, 0.166], [-0.632, 0.119], [-0.715, 0.024], [-0.733, -0.104], [-0.679, -0.23], [-0.563, -0.315], [-0.364, -0.361]],
          [0.09, [-0.346, 0.175], [-0.49, 0.166], [-0.633, 0.116], [-0.72, 0.019], [-0.737, -0.109], [-0.682, -0.235], [-0.56, -0.322], [-0.359, -0.367]],
          [0.205, [-0.312, 0.173], [-0.473, 0.166], [-0.625, 0.111], [-0.725, 0.007], [-0.742, -0.127], [-0.68, -0.253], [-0.543, -0.347], [-0.324, -0.388]],
          [0.304, [-0.244, 0.167], [-0.445, 0.157], [-0.606, 0.099], [-0.717, -0.01], [-0.737, -0.153], [-0.662, -0.289], [-0.51, -0.378], [-0.272, -0.415]],
          [0.366, [-0.249, 0.132], [-0.42, 0.135], [-0.583, 0.074], [-0.69, -0.033], [-0.71, -0.172], [-0.636, -0.314], [-0.48, -0.398], [-0.261, -0.435]],
          [0.433, [-0.251, 0.025], [-0.401, 0.047], [-0.548, 0.011], [-0.633, -0.083], [-0.645, -0.199], [-0.581, -0.328], [-0.438, -0.416], [-0.253, -0.443]],
          [0.484, [-0.235, -0.022], [-0.38, -0.018], [-0.493, -0.055], [-0.55, -0.135], [-0.55, -0.245], [-0.49, -0.355], [-0.38, -0.422], [-0.244, -0.451]],
          [0.54, [-0.236, -0.042], [-0.335, -0.066], [-0.412, -0.134], [-0.445, -0.225], [-0.446, -0.312], [-0.417, -0.37], [-0.374, -0.424], [-0.303, -0.452]]
        ];
        const profiles = stations.map(([y, ...profile]) => profile.map(([x, z]) => [x, y, z]));
        const controls = profiles
          .slice(1)
          .reverse()
          .map((row) => row.map(([x, y, z]) => [x, -y, z]))
          .concat(profiles);
        const nu = unitOnly ? 72 : 48,
          nv = unitOnly ? 42 : 28;
        const rails = controls[0].map((_, j) => spline(controls.map((row) => row[j])).getPoints(nu));
        const rows = Array.from({ length: nu + 1 }, (_, i) =>
          new T.CatmullRomCurve3(rails.map((r) => r[i])).getPoints(nv)
        );
        const positions = [],
          indices = [];
        for (let i = 0; i <= nu; i++)
          for (let j = 0; j <= nv; j++) {
            positions.push(...rows[i][j].toArray());
            if (!i || !j) continue;
            const a = i * (nv + 1) + j,
              b = a - nv - 1;
            indices.push(b - 1, a - 1, a, b - 1, a, b);
          }
        const skin = new T.BufferGeometry();
        skin.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
        skin.setIndex(indices);
        skin.computeVertexNormals();
        add(skin, alloy);
        // Cast wall thickness normal to the flow surface; the half-round
        // returns are tangent to both faces, including at the four corners.
        const outer = skin.attributes.position,
          normal = skin.attributes.normal;
        const point = (k, depth) =>
          V().fromBufferAttribute(outer, k).addScaledVector(V().fromBufferAttribute(normal, k), -depth);
        const bore = skin.clone();
        for (let k = 0; k < outer.count; k++) point(k, 0.018).toArray(bore.attributes.position.array, k * 3);
        bore.setIndex(indices.slice().reverse());
        bore.computeVertexNormals();
        add(bore, 0x37464b);
        const border = [];
        for (let i = 0; i < nu; i++) border.push(i * (nv + 1));
        for (let j = 0; j < nv; j++) border.push(nu * (nv + 1) + j);
        for (let i = nu; i > 0; i--) border.push(i * (nv + 1) + nv);
        for (let j = nv; j > 0; j--) border.push(j);
        const rim = new T.CatmullRomCurve3(
          border.map((k) => point(k, 0.009)),
          true
        );
        add(new T.TubeGeometry(rim, border.length * 2, 0.0105, 10, true), edge);
        // Low cast webs with a radiused root on each side. Sweep across
        // the actual surface so they stay seated along the curved return.
        function web(path, halfWidth, height) {
          const strips = [];
          const profile = [[-1.21,-.08],[-1,.16],[-.81,.72],[-.64,.94],[-.42,1],[.42,1],[.64,.94],[.81,.72],[1,.16],[1.21,-.08]];
          for (let j = 0; j < path.length; j++) {
            const k = path[j], p = point(k,0);
            const n = V().fromBufferAttribute(normal,k).normalize();
            const tangent = point(path[Math.min(path.length-1,j+1)],0)
              .sub(point(path[Math.max(j-1,0)],0)).normalize();
            const side = V().crossVectors(tangent,n).normalize();
            const soft = Math.min(1, .28 + Math.min(j,path.length-1-j)*.41);
            strips.push(profile.map(([dx,dz])=>p.clone().addScaledVector(side,dx*halfWidth)
              .addScaledVector(n,height*dz*soft).toArray()));
          }
          for(let i=1;i<profile.length;i++)
            sheet(strips.map(row=>row[i-1]),strips.map(row=>row[i]),i===5 ? 0x99a7af : 0x53616a);
        }
        for (const d of [-1,1]) {
          for (const section of [1.42,3.05,4.45]) {
            const i=nu/2+d*Math.round(section*nu/14);
            web(rows[i].map((_,j)=>i*(nv+1)+j),.013,.014);
          }
          const ix = d>0 ? nu : 0;
          const flange = rows[ix].map(p=>p.toArray());
          pipe(flange,.013,0x869098,trims);
          for (const f of [.105,.265,.515,.729,.91]) {
            const p = rows[ix][Math.round(f*nv)];
            const a = p.clone(), b = p.clone();
            a.y -= d*.004; b.y += d*.015;
            bar(a.toArray(),b.toArray(),.017,iron,trims,.016,20);
            a.y = b.y; b.y += d*.008;
            bar(a.toArray(),b.toArray(),.011,edge,trims,.011,6);
          }
        }
        for (const j of [1,nv-1])
          web(rows.map((_,i)=>i*(nv+1)+j),.012,.009);

        // Shallow foundry marks follow the slope of the crown.
        for (let i = -2; i <= 2; i++) {
          const p = rows[nu / 2 + i];
          const lineAt = (offset) => p.slice(nv / 7, (2 * nv) / 7 + 1).map(({ x, y, z }) => [x, y + offset, z]);
          pipe(lineAt(0.002), 0.0045, iron, trims);
          pipe(lineAt(-0.003), 0.0034, edge, trims);
        }
        // The central vane breaks the stream into the two returns.
        cheek(
          0,
          0.013,
          [
            [-0.389, 0.157],
            [-0.484, 0.154],
            [-0.624, 0.109],
            [-0.707, 0.021],
            [-0.722, -0.102],
            [-0.671, -0.222],
            [-0.559, -0.303],
            [-0.394, -0.345],
            [-0.381, -0.199],
            [-0.379, -0.065]
          ],
          iron
        );
        for (const d of [-1, 1]) {
          // Rounded cast links pivot on a fixed pin, independently of steering.
          const arm = new T.Shape();
          arm.moveTo(0.05, 0);
          arm.bezierCurveTo(0.05, 0.075, -0.105, 0.039, -0.148, 0.1);
          arm.bezierCurveTo(-0.189, 0.163, -0.247, 0.167, -0.327, 0.157);
          arm.bezierCurveTo(-0.423, 0.146, -0.468, 0.075, -0.46, -0.062);
          arm.bezierCurveTo(-0.45, -0.154, -0.341, -0.178, -0.233, -0.145);
          arm.bezierCurveTo(-0.088, -0.1, 0.05, -0.069, 0.05, 0);
          const cast = new T.ExtrudeGeometry(arm, {
            depth: 0.024,
            curveSegments: 10,
            bevelSize: 0.012,
            bevelThickness: 0.011,
            bevelSegments: 4
          });
          add(cast.rotateX(Math.PI / 2).translate(0, 0.365 * d + 0.012, 0), alloy);
          bar([0, 0.342 * d, 0], [0, 0.397 * d, 0], 0.06, iron, trims, 0.054, 32);
          bar([0, 0.393 * d, 0], [0, 0.401 * d, 0], 0.047, lining, trims, 0.046, 32);
          ring(0, 0.399 * d, 0, 0.045, 0.004, bronze, Math.PI / 2);
        }
        bar([-0.175, 0.364, -0.009], [-0.175, 0.465, -0.009], 0.024, bronze, trims, 0.024, 24);
        bar([-0.175, 0.374, -0.009], [-0.175, 0.401, -0.009], 0.041, iron, trims, 0.036, 24);
        screw([-0.175, 0.466, -0.009], 0.018, [0, 1, 0]);
      });

      // Both rams are built along X. Two rigid meshes telescope instead of
      // stretching the seals, barrel shoulders or polished piston rod.
      const sleeve = rigidPart(
        'Waterjet · hydraulic cylinder',
        () => {
          bar([0.007, 0, 0], [0.245, 0, 0], 0.019, shaft, trims, 0.019, 28);
          for (const x of [0.021, 0.198, 0.227]) bar([x, 0, 0], [x + 0.012, 0, 0], 0.024, iron, trims, 0.024, 24);
          bar([0.245, 0, 0], [0.253, 0, 0], 0.018, black, trims, 0.018, 24);
          bar([0, -0.024, 0], [0, 0.024, 0], 0.027, bronze, trims, 0.027, 24);
        },
        polished
      );
      const piston = rigidPart(
        'Waterjet · piston and rod eye',
        () => {
          bar([-0.284, 0, 0], [-0.017, 0, 0], 0.013, shaft, trims, 0.013, 24);
          bar([-0.066, 0, 0], [-0.027, 0, 0], 0.017, bronze, trims, 0.017, 6);
          bar([-0.073, 0, 0], [-0.064, 0, 0], 0.02, iron, trims, 0.02, 6);
          bar([0, -0.021, 0], [0, 0.021, 0], 0.029, bronze, trims, 0.029, 24);
        },
        polished
      );
      function ram(parent, base, vertical) {
        const a = sleeve.clone(),
          b = piston.clone();
        parent.add(a, b);
        if (!unitOnly) details.push(a, b);
        a.position.copy(base);
        const axis = V(1, 0, 0),
          direction = V();
        // Vertical actuator swings around a Y pin, steering around a Z pin.
        const spin = new T.Quaternion().setFromAxisAngle(axis, vertical ? 0 : Math.PI / 2);
        return function move(end) {
          direction.subVectors(end, base).normalize();
          a.quaternion.setFromUnitVectors(axis, direction).multiply(spin);
          b.position.copy(end);
          b.quaternion.copy(a.quaternion);
        };
      }
      if (unitOnly) root.name = 'Waterjet assembly';
      const drives = (unitOnly ? [-1] : [-1, 1]).map((side) => {
        const unit = new T.Group();
        if (unitOnly) unit.position.set(-0.37, 0, 0);
        else unit.position.set(-5.77, side * 0.74, 0.35);
        unit.name = side > 0 ? 'Waterjet · port' : 'Waterjet · starboard';
        root.add(unit);
        const saddle = pump.clone(),
          jet = nozzle.clone(),
          gate = bucket.clone();
        saddle.scale.y = gate.scale.y = side;
        gate.position.z = 0.05;
        unit.add(saddle, jet, gate);
        const lift = ram(unit, V(0.262, side * 0.431, 0.296), true);
        const helm = ram(unit, V(0.219, -side * 0.252, 0.273), false);
        const pin = V(),
          horn = V();
        return (steer, angle) => {
          jet.rotation.z = steer;
          gate.rotation.y = angle;
          lift(
            pin
              .set(-0.175, side * 0.431, -0.009)
              .applyQuaternion(gate.quaternion)
              .add(gate.position)
          );
          helm(horn.set(-0.147, 0, 0.273).applyQuaternion(jet.quaternion));
        };
      });
      let lastAngle, lastGate;
      function setJets(steerRadians = 0, bucket01 = 0) {
        // Positive heading command sends the aft jet to starboard (-Y).
        const angle = T.MathUtils.clamp(steerRadians, -Math.PI / 6, Math.PI / 6);
        const gate = 1.47 * (1 - T.MathUtils.clamp(bucket01, 0, 1));
        if (angle === lastAngle && gate === lastGate) return;
        for (const move of drives) move(angle, gate);
        lastAngle = angle;
        lastGate = gate;
      }
      setJets();
      return unitOnly ? { group: root, setJets } : { group: root, shade, setJets };
    }
  }

  // A wide, clear circuit west of the buoy field for the longer, faster launch.
  // Heading is measured clockwise from north. Feed forward the desired yaw rate,
  // then correct for waves and cross-track error.
  const orbit = { east: -56, north: 3, radius: 18 };
  function patrolLaunch(boat) {
    const x = boat.east - orbit.east,
      y = boat.north - orbit.north,
      r = Math.hypot(x, y),
      radius = orbit.radius;
    const target = Math.atan2(-y, x) - Math.atan((r - radius) * 0.092);
    const headingError = Math.atan2(Math.sin(target - boat.heading), Math.cos(target - boat.heading));
    const rate = -boat.u / radius;
    return {
      force: 20,
      rudder: Math.max(-0.52, Math.min(0.52, -0.29 + 1.35 * headingError + 1.1 * (rate - boat.r))),
      orbit,
      label: '西侧外海试航'
    };
  }
  class LaunchDrive extends global.WaveDynamics.VesselWaveCoupler {
    // Differential jet steering, scaled to the yaw inertia of the 10.8 m hull.
    // Low-speed berth practice uses the standard surface coupler.
    _mmgDerivative(s, cmd, wave) {
      const a = super._mmgDerivative(s, cmd, wave);
      a.r += 0.025 * s.u * Math.abs(s.u) * cmd.rudder;
      return a;
    }
  }
  global.LaunchDrive = LaunchDrive;
  global.patrolLaunch = patrolLaunch;
  // A fixed pool of splashes launched from the two chines. Once emitted,
  // droplets travel in world space so a turn leaves its spray behind.
  function createLaunchSpray(T, scene) {
    const count = 2600,
      g = new T.BufferGeometry(),
      positions = new Float32Array(count * 3),
      state = new Float32Array(count * 2),
      vel = new Float32Array(count * 3),
      ages = new Float32Array(count),
      life = new Float32Array(count),
      radii = new Float32Array(count);
    g.setAttribute('position', new T.BufferAttribute(positions, 3).setUsage(T.DynamicDrawUsage));
    g.setAttribute('bubble', new T.BufferAttribute(state, 2).setUsage(T.DynamicDrawUsage));
    const focal = { value: 1 },
      mat = new T.ShaderMaterial({
        uniforms: { focal },
        transparent: true,
        depthWrite: false,
        vertexShader: `
        attribute vec2 bubble; uniform float focal;
        varying float strength;
        void main(){
          vec4 p=modelViewMatrix*vec4(position,1.);
          gl_Position=projectionMatrix*p;
          gl_PointSize=clamp(bubble.x*focal/max(.2,-p.z),1.,82.);
          strength=bubble.y*(1.-smoothstep(38.,75.,-p.z));
        }`,
        fragmentShader: `
        varying float strength;
        void main(){
          vec2 p=gl_PointCoord*2.-1.;
          float a=max(0.,1.-dot(p,p));
          float grain=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.005837))));
          gl_FragColor=vec4(.91,.973,1.,strength*a*a*(.4+.89*grain));
          #include <encodings_fragment>
        }`
      });
    const points = new T.Points(g, mat);
    points.frustumCulled = false;
    points.visible = false;
    points.renderOrder = 12;
    scene.add(points);
    let seed = 45672,
      live = false;
    function rand() {
      seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
      return seed / 4294967296;
    }
    function reset() {
      live = false;
      points.visible = false;
      life.fill(0);
      state.fill(0);
    }
    function update(pose, u, field, t, dt, scale, height, camera) {
      focal.value = 0.5 * height * camera.projectionMatrix.elements[5];
      if (!dt) return;
      const v = Math.min(1.26, Math.max(0, (u - 0.95) / 5.86));
      if (!live && !v) return;
      const c = Math.cos(pose.yaw),
        s = Math.sin(pose.yaw);
      const sideZ = [-1, 1].map(
        (side) =>
          field.sample(pose.east + scale * (3.52 * c - side * s), pose.north + scale * (3.52 * s + side * c), t).z
      );
      let visible = false;
      for (let i = 0; i < count; i++) {
        const j = i * 3,
          k = i * 2;
        let step = dt;
        if (ages[i] >= life[i]) {
          if (!v) {
            state[k + 1] = 0;
            continue;
          }
          const side = i % 2 ? 1 : -1,
            z = sideZ[i % 2];
          const hit = Math.min(
            1.25,
            Math.max(0.28, 1 + (z - pose.z + pose.pitch * 3.52 - side * pose.roll) * 0.73)
          );
          const x = 2.27 + rand() * 1.98,
            y = side * (1.19 - (x - 2.27) * 0.247 + 0.19 * rand());
          const f = rand(),
            heightFactor = hit * v * (0.25 + 0.93 * f),
            spray = rand();
          const dx = u * (0.08 + 0.44 * rand()),
            dy = side * (1.32 + 5.04 * rand()) * v;
          vel[j] = dx * c - dy * s;
          vel[j + 1] = dx * s + dy * c;
          vel[j + 2] = 4.29 * heightFactor;
          step = rand() * (live ? dt : 0.52);
          positions[j] = pose.east + scale * (x * c - y * s) - step * u * c;
          positions[j + 1] = pose.north + scale * (x * s + y * c) - step * u * s;
          positions[j + 2] = z + 0.009;
          life[i] = 0.27 + 0.48 * heightFactor;
          ages[i] = 0;
          radii[i] = scale * (spray < 0.59 ? 0.019 + 0.034 * rand() : 0.17 + rand() * 0.48) * (1.22 - 0.61 * f);
        }
        ages[i] += step;
        positions[j] += vel[j] * step;
        positions[j + 1] += vel[j + 1] * step;
        positions[j + 2] += step * (vel[j + 2] - 4.905 * step);
        vel[j + 2] -= step * 9.81;
        const a = Math.min(1, ages[i] / life[i]);
        state[k] = radii[i] * (0.75 + a * 1.53);
        state[k + 1] = Math.min(1, v * 1.41) * (radii[i] < 0.1 ? 0.97 : 0.367) * (1 - a * a);
        visible = true;
      }
      g.attributes.position.needsUpdate = g.attributes.bubble.needsUpdate = true;
      live = points.visible = visible;
    }
    return { points, update, reset };
  }
  global.createLaunch = createLaunch;
  global.createJetUnit = (T) => createLaunch(T, null, null, null, true);
  global.createLaunchSpray = createLaunchSpray;
})(window);
