/* Offshore service base. ENU metres, Z up. All geometry and materials are local. */
'use strict';
(function (global) {
  const PI = Math.PI,
    tau = 2 * PI;
  function OffshoreStation(env) {
    const T = env.T;
    const V = (...p) => new T.Vector3(...p);
    const root = new T.Group();
    root.name = 'Offshore service base';
    env.root.add(root);
    const station = this;
    const piles = (this.piles = []),
      footprints = (this.footprints = []);
    const pad = (x, y, w, d) => footprints.push({ x, y, w: w * 0.5, d: d * 0.5 });
    const mooring = (x, y, r) => piles.push({ x, y, r });

    this.views = {
      overview: [3, -52, 9, 1.94, 0.51, 112],
      berth: [14.1, -38.74, 0, -PI / 2, 1.518, 45.5],
      apron: [24.2, -37.96, 3.82, 3.08, 0.113, 17.35],
      fender: [8.47, -25.38, 0.532, -2.46, 0.162, 3.68],
      dock: [17.92, -38.4, 1.22, -2.57, 0.625, 39.6],
      wind: [11, -78, 20, 2.94, 0.125, 62],
      solar: [-44, -56, 0.65, -1.04, 0.54, 29],
      piles: [15, -36.31, -4.2, 2.79, 0.24, 8.3]
    };
    const paint = (opts = {}) =>
      new T.MeshPhongMaterial({ vertexColors: true, specular: 0x1e2329, shininess: 24, ...opts });
    const steel = paint(),
      wet = env.submerged(paint(), false, true);
    const surface = (id, strength) =>
      paint({
        map: env._texture('coast/' + id + '_diff_1k.jpg'),
        normalMap: env._texture('coast/' + id + '_nor_gl_1k.jpg', 1, false),
        normalScale: new T.Vector2(strength, strength),
        shininess: 10
      });
    const planks = surface('weathered_planks', 0.75),
      tin = surface('worn_corrugated_iron', 0.66);
    this.air = { value: new T.Vector4() };
    function wetDeck(mat) {
      mat.customProgramCacheKey = () => 'pier-wet';
      mat.onBeforeCompile = (shader) => {
        shader.uniforms.weatherState = station.air;
        shader.uniforms.seconds = env.time;
        shader.fragmentShader =
          'uniform vec4 weatherState; uniform float seconds;\n' +
          shader.fragmentShader.replace(
            '#include <output_fragment>',
            `
          vec2 board=vUv*vec2(3.3,6.11);
          float wetness=weatherState.y;
          float noise=sin(board.y*3.15+sin(board.x*.9))*.37+sin(board.x*3.68+board.y*.8)*.17+sin(board.x*.82+2.82*board.y)*.31;
          float lowSpot=smoothstep(-.24,.35,noise+(wetness-.7)*.65);
          float gloss=wetness*(.26+.74*lowSpot);
          vec3 sight=normalize(vViewPosition);
          float grazing=pow(1.-clamp(dot(normal,sight),.0,1.),3.);
          vec3 skyTint=vec3(.39,.51,.57);
          float ripple=sin(.8*seconds+board.y*21.+noise)*sin(board.x*32.-seconds*.85);
          outgoingLight*=1.-.56*gloss;
          outgoingLight+=skyTint*gloss*(.036+.64*grazing+.018*ripple);
          #include <output_fragment>
        `
          );
      };
    }
    wetDeck(planks);

    const concrete = env.submerged(
      paint({
        map: env._texture('coast/concrete_Diffuse.jpg'),
        normalMap: env._texture('coast/concrete_nor_gl.jpg', 1, false),
        shininess: 6
      }),
      false,
      true
    );
    const light = new T.MeshBasicMaterial({ vertexColors: true });
    const windowMat = paint({ specular: 0x869ea2, emissive: 0x07141c, shininess: 60 });
    const ivory = 0xf3f0dc,
      alloy = 0xaebec6,
      zinc = 0x657989,
      ink = 0x182731,
      coal = 0x11191e,
      teal = 0x14616b,
      gold = 0xffb220,
      vermilion = 0xec4816;
    // Merge small, fixed details per material and moving part. No draw call per plank, rung or bolt.
    let batches = new Map();
    const up = V(0, 0, 1);
    const colorCache = new Map();
    // The same hulls and piers are rendered in two very different size ranges.
    // Decimate the parametric surfaces, keeping the attachment points intact.
    const batchesLOD = [];
    this.selectDetail = (camera, mini = false) => {
      for (const part of batchesLOD) {
        const { mesh, far, near, focus } = part;
        const coarse = mini || camera.position.distanceToSquared(focus) > part.cutoff;
        mesh.geometry = coarse ? far : near;
      }
    };
    function distantIndices(g, offset, indices, from, out) {
      const p = g.parameters;
      if (!p) return copy();
      function copy() {
        for (let i = from; i < indices.length; i++) out.push(indices[i]);
      }
      if (g.type === 'TorusGeometry' || g.type === 'LatheGeometry') {
        const tyre = g.type === 'LatheGeometry';
        if (!tyre && p.radius < 0.07) return;
        const rows = tyre ? p.segments : p.radialSegments;
        const cols = tyre ? p.points.length - 1 : p.tubularSegments;
        for (let r = 0; r < rows; r += tyre ? 3 : 2) {
          for (let c = 0; c < cols; c += tyre ? 4 : 3) {
            const q = Math.min(cols, c + (tyre ? 4 : 3)) - c;
            const a = offset + r * (cols + 1) + c,
              b = offset + Math.min(rows, r + (tyre ? 3 : 2)) * (cols + 1) + c;
            if (tyre) out.push(a, b, a + q, b, b + q, a + q);
            else out.push(b, a, b + q, a, a + q, b + q);
          }
        }
        return;
      }
      if (
        g.type === 'CylinderGeometry' &&
        p.heightSegments === 1 &&
        p.radialSegments >= 9 &&
        p.radiusTop > 0 &&
        p.radiusBottom > 0
      ) {
        const n = p.radialSegments,
          step = Math.max(2, Math.floor(n / 7));
        for (let j = 0; j < n; j += step) {
          const a = offset + j,
            b = a + n + 1,
            d = Math.min(step, n - j);
          out.push(a, b, a + d, b, b + d, a + d);
          if (!p.openEnded) {
            const top = offset + 2 * (n + 1),
              bot = top + 2 * n + 1;
            out.push(top + n + j, top + n + j + d, top, bot + n + j + d, bot + n + j, bot);
          }
        }
        return;
      }
      if (g.type === 'BoxGeometry' && Math.max(p.width, p.height, p.depth) < 0.17) return;
      copy();
    }

    function emit(geometry, color, material = steel) {
      if (!batches.has(material)) batches.set(material, { p: [], n: [], c: [], uv: [], indices: [], low: [] });
      const b = batches.get(material),
        a = geometry.attributes,
        offset = b.p.length / 3;
      if (!colorCache.has(color)) colorCache.set(color, new T.Color(color).convertSRGBToLinear());
      const tint = colorCache.get(color);
      for (let i = 0; i < a.position.count; i++) {
        b.p.push(a.position.getX(i), a.position.getY(i), a.position.getZ(i));
        b.n.push(a.normal.getX(i), a.normal.getY(i), a.normal.getZ(i));
        b.c.push(tint.r, tint.g, tint.b);
        b.uv.push(a.uv?.getX(i) || 0, a.uv?.getY(i) || 0);
      }
      const from = b.indices.length;
      if (geometry.index) for (let i of geometry.index.array) b.indices.push(offset + i);
      else for (let i = 0; i < a.position.count; i++) b.indices.push(offset + i);
      distantIndices(geometry, offset, b.indices, from, b.low);
    }
    function finish(parent, staticPart = true, articulated = false) {
      for (const [mat, b] of batches) {
        const geo = new T.BufferGeometry();
        for (const [key, attr, size] of [
          ['position', b.p, 3],
          ['normal', b.n, 3],
          ['color', b.c, 3],
          ['uv', b.uv, 2]
        ])
          geo.setAttribute(key, new T.Float32BufferAttribute(attr, size));
        geo.setIndex(b.indices);
        const m = new T.Mesh(geo, mat);
        if (staticPart && !articulated && b.indices.length > 3000 && b.low.length < b.indices.length * 0.8) {
          const low = new T.BufferGeometry();
          for (const [k, v] of Object.entries(geo.attributes)) low.setAttribute(k, v);
          low.setIndex(b.low);
          geo.computeBoundingSphere();
          const focus = geo.boundingSphere.center.clone().applyMatrix4(parent.matrixWorld);
          batchesLOD.push({ mesh: m, near: geo, far: low, focus, cutoff: mat === rubber ? 15 ** 2 : 23 ** 2 });
        }
        m.castShadow = staticPart && mat !== light;
        m.userData.moving = !staticPart;
        m.receiveShadow = true;
        parent.add(m);
      }
      batches.clear();
    }
    function box(x, y, z, w, d, h, c, m, rx = 0, ry = 0, rz = 0, u = 1, v = 1) {
      const g = new T.BoxGeometry(w, d, h);
      if (u !== 1 || v !== 1) {
        const uv = g.attributes.uv;
        for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * u, uv.getY(i) * v);
      }
      emit(g.rotateX(rx).rotateY(ry).rotateZ(rz).translate(x, y, z), c, m);
    }
    function cyl(x, y, z, r, h, c, m, top = r, segments = 20) {
      emit(new T.CylinderGeometry(top, r, h, segments).rotateX(PI / 2).translate(x, y, z), c, m);
    }
    function line(a, b, r, c, m, rect = 0) {
      const A = V(...a),
        B = V(...b),
        dir = B.clone().sub(A),
        l = dir.length(),
        center = A.lerp(B, 0.5);
      const g = rect ? new T.BoxGeometry(r, rect, l) : new T.CylinderGeometry(r, r, l, 9).rotateX(PI / 2);
      emit(
        g
          .applyQuaternion(new T.Quaternion().setFromUnitVectors(up, dir.normalize()))
          .translate(...center.toArray()),
        c,
        m
      );
    }
    function ring(x, y, z, r, w, c, m, rx = 0, ry = 0, arc = tau, phase = 0) {
      emit(new T.TorusGeometry(r, w, 8, 32, arc).rotateZ(phase).rotateX(rx).rotateY(ry).translate(x, y, z), c, m);
    }
    function rope(points, r, c, m) {
      emit(new T.TubeGeometry(new T.CatmullRomCurve3(points.map((p) => V(...p))), 16, r, 6, false), c, m);
    }
    function label(text, x, y, z, w, h, angle, bg, fg) {
      const canvas = document.createElement('canvas');
      canvas.width = 768;
      canvas.height = 192;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, 768, 192);
      ctx.strokeStyle = fg;
      ctx.lineWidth = 5;
      ctx.strokeRect(10, 10, 748, 172);
      ctx.fillStyle = fg;
      ctx.font = 'bold 112px Arial';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, 384, 102, 690);
      const map = new T.CanvasTexture(canvas);
      map.encoding = T.sRGBEncoding;
      map.anisotropy = 4;
      emit(
        new T.PlaneGeometry(w, h)
          .rotateX(PI / 2)
          .rotateZ(angle)
          .translate(x, y, z),
        0xffffff,
        paint({ map })
      );
    }
    function ladder(x, y, z0, z1) {
      for (const sign of [-1, 1]) {
        const Y = y + 0.28 * sign;
        line([x, Y, z0], [x, Y, z1], 0.041, gold, wet);
        for (let z = z0 + 0.4; z < z1; z += 1.45) line([x, Y, z], [x + 0.34, Y, z], 0.033, zinc, wet);
        rope(
          [
            [x, Y, z1],
            [x, Y, z1 + 0.64],
            [x + 0.24, Y, z1 + 0.8],
            [x + 0.47, Y, z1 + 0.62],
            [x + 0.47, Y, z1]
          ],
          0.041,
          gold,
          wet
        );
      }
      for (let z = z0 + 0.1; z < z1; z += 0.295) line([x, y - 0.28, z], [x, y + 0.28, z], 0.026, alloy, wet);
    }
    function lifeRing(x, y, z, front) {
      const rx = front ? PI / 2 : 0,
        ry = front ? 0 : PI / 2;
      ring(x, y, z, 0.316, 0.082, vermilion, steel, rx, ry);
      for (let i = 0; i < 4; i++) ring(x, y, z, 0.316, 0.086, ivory, steel, rx, ry, 0.31, (i * PI) / 2 + 0.65);
      ring(x, y, z, 0.424, 0.009, ivory, steel, rx, ry);
    }
    // Main quay and trestle. Foundations continue into the sand.
    function pile(x, y, h, r = 0.29) {
      const bed = env.seabedZ(x, y) - 0.42;
      mooring(x, y, r);
      cyl(x, y, (h + bed) * 0.5, r, h - bed, 0xb0b8af, concrete);
      cyl(x, y, 0.02, r + 0.025, 0.82, 0x524d39, wet);
      for (const z of [h - 0.28, -0.66, bed + 0.55]) cyl(x, y, z, r + 0.042, 0.12, 0x494538, wet);
      cyl(x, y, bed + 0.36, r * 1.9, 0.72, 0x89958e, concrete);
      env._shadow(x, y, 1.52, 1.33, 0.96);
    }
    // ENU metres. Dimensions stop at the rubber contact faces, clear of fenders.
    const quay = 17.88,
      land = 18.16,
      width = 1.56;
    const sizes = [
      { code: 'L', length: 12.4, beam: 4.0, signal: 0xffb632 },
      { code: 'S', length: 5.2, beam: 1.7, signal: 0x42d6c3 }
    ];
    const plan = [0, 0, 0, 1, 1, 1].map((k) => sizes[k]);
    const extent = plan.reduce((sum, s) => sum + s.beam + width, 0);
    let north = -38 + extent / 2;
    const fingersPlan = (this.fingers = []);
    this.berths = plan.map((size, i) => {
      const pitch = size.beam + width;
      const slip = { ...size, id: size.code + ((i % 3) + 1), y: north - pitch / 2, tip: quay - size.length, quay };
      fingersPlan.push({ y: north, tip: quay - Math.max(size.length, plan[i - 1]?.length || 0), width, land });
      north -= pitch;
      return slip;
    });
    fingersPlan.push({ y: north, tip: this.berths.at(-1).tip, width, land });
    this.berth = this.berths[4];

    // Recess the support rail and suspend the tyre in the reserved fender strip.
    // The sidewall must not protrude beyond the +/- 0.78 m navigation envelope.
    const rubber = env.submerged(paint({ shininess: 12, specular: 0x171918 }), false, true);
    // Corroded backing plates and UV-independent salt deposits along the water line.
    const rail = env.submerged(
      paint({
        map: env._texture('coast/concrete_Diffuse.jpg'),
        normalMap: env._texture('coast/concrete_nor_gl.jpg', 1, false),
        normalScale: new T.Vector2(0.86, 0.86),
        shininess: 7
      }),
      false,
      true
    );
    for (const surface of [rubber, rail]) {
      const hook = surface.onBeforeCompile;
      const tyre = surface === rubber;
      surface.customProgramCacheKey = () => (tyre ? 'oldRubber' : 'brine');
      surface.onBeforeCompile = (shader) => {
        hook(shader);
        shader.uniforms.poreMap = { value: planks.map };
        shader.fragmentShader =
          'uniform sampler2D poreMap;\n' +
          shader.fragmentShader.replace(
            '#include <output_fragment>',
            `
          vec2 grainUV=vec2(waterPos.x+.47*waterPos.y,waterPos.z+.52*waterPos.y);
          float pore=texture2D(poreMap,grainUV*vec2(.78,1.21)).r;
          float stain=texture2D(poreMap,grainUV*vec2(3.1,1.6)).g;
          float crust=(1.-smoothstep(.14,.57,waterPos.z+.19*sin(waterPos.x*7.)+.21*stain));
          outgoingLight*=.71+1.42*pore;
          outgoingLight+=vec3(.045,.038,.023)*smoothstep(.16,.51,stain)*crust;
          ${
            tyre
              ? 'outgoingLight+=vec3(.016,.017,.017)*smoothstep(.13,.52,stain);'
              : 'outgoingLight=mix(outgoingLight,vec3(.142,.067,.027),.67*smoothstep(.22,.45,.73*pore+.52*stain));'
          }
          #include <output_fragment>
        `
          );
      };
    }
    windowMat.customProgramCacheKey = () => 'quayWindows';
    windowMat.onBeforeCompile = (shader) => {
      shader.uniforms.skyImage = station.panorama;
      shader.uniforms.air = station.air;
      shader.fragmentShader =
        'uniform sampler2D skyImage;uniform vec4 air;\n' +
        shader.fragmentShader.replace(
          '#include <output_fragment>',
          `
        vec3 v=normalize(vViewPosition);
        vec3 reflected=inverseTransformDirection(reflect(-v,normal),viewMatrix);
        vec2 skyUV=vec2(atan(reflected.y,reflected.x)*.159155+.22, .5+asin(clamp(abs(reflected.z),0.,1.))*.31831);
        vec3 glass=texture2D(skyImage,skyUV).rgb;
        float fraction=.12+.36*pow(1.-abs(dot(v,normal)),3.);
        outgoingLight=outgoingLight*.34+glass*fraction*(.29+.71*smoothstep(-.04,.14,reflected.z))*(1.-air.x*.5);
        #include <output_fragment>
      `
        );
    };

    const profiles = new Map();
    function tyre(x, y, side, small) {
      const R = small ? 0.296 : 0.363;
      const cy = y + side * 0.682,
        z = 0.353 + 0.044 * Math.sin(7 * x + y * 13);
      const color = [0x323436, 0x292e30, 0x373939][Math.abs(Math.floor(x * 27 + y * 7)) % 3];
      if (!profiles.has(R)) {
        const points = [
          [0.56, -0.067],
          [0.59, -0.079],
          [0.68, -0.091],
          [0.84, -0.093],
          [0.94, -0.084],
          [0.99, -0.068],
          [1, -0.059],
          [1, -0.031],
          [0.978, -0.027],
          [0.978, -0.022],
          [1, -0.018],
          [1, 0.018],
          [0.978, 0.022],
          [0.978, 0.027],
          [1, 0.031],
          [1, 0.059],
          [0.99, 0.068],
          [0.94, 0.084],
          [0.84, 0.093],
          [0.68, 0.091],
          [0.59, 0.079],
          [0.56, 0.067],
          [0.56, 0.052],
          [0.62, 0.047],
          [0.79, 0.05],
          [0.86, 0.031],
          [0.86, -0.031],
          [0.79, -0.05],
          [0.62, -0.047],
          [0.56, -0.052],
          [0.56, -0.067]
        ];
        profiles.set(
          R,
          new T.LatheGeometry(
            points.map(([r, w]) => new T.Vector2(R * r, w)),
            40
          )
        );
      }
      emit(profiles.get(R).clone().translate(x, cy, z), color, rubber);
      for (const size of [0.676, 0.855]) ring(x, cy + 0.092 * side, z, size * R, 0.004, 0x46474a, rubber, PI / 2);
      for (let j = 0; j < 32; j++) {
        const a = (j * tau) / 32 + x;
        const tread = new T.BoxGeometry(0.027, 0.13, 0.007).rotateZ(0.24).rotateY(a);
        emit(tread.translate(x + R * Math.sin(a), cy, z + R * Math.cos(a)), 0x202224, rubber);
      }
      for (const d of [-1, 1]) {
        const anchor = x + d * 0.185;
        box(anchor, y + 0.548 * side, 0.883, 0.122, 0.042, 0.183, 0x7e573b);
        line([anchor, y + side * 0.556, 0.92], [anchor, y + side * 0.607, 0.92], 0.031, alloy);
        const start = V(anchor, y + 0.587 * side, 0.915),
          end = V(x + d * 0.092, cy + side * 0.082, z + R * 0.548);
        const count = Math.ceil(start.distanceTo(end) / 0.048);
        for (let j = 0; j <= count; j++) {
          const p = start.clone().lerp(end, j / count);
          p.y += 0.043 * side * Math.sin((PI * j) / count);
          const link = new T.TorusGeometry(0.021, 0.0068, 5, 10)
            .scale(1, 1.65, 1)
            .rotateX(PI / 2)
            .rotateZ(j % 2 ? 0.16 : 1.38);
          emit(link.translate(p.x, p.y, p.z), j % 3 === 1 ? 0x9a714d : 0x675743, steel);
        }
        rope(
          [
            end.toArray(),
            [end.x, cy, z + R * 0.45],
            [end.x, cy - side * 0.068, z + R * 0.5],
            [anchor, y + side * 0.58, 0.87]
          ],
          0.011,
          0x635647
        );
      }
    }

    function fingers() {
      const signMap = document.createElement('canvas');
      signMap.width = 512;
      signMap.height = 1536;
      const pen = signMap.getContext('2d');
      pen.font = 'bold 193px Arial';
      pen.textAlign = 'center';
      pen.textBaseline = 'middle';
      for (let i = 0; i < station.berths.length; i++) {
        pen.fillStyle = i < 3 ? '#ffdb8a' : '#9ffff0';
        pen.fillText(station.berths[i].id, 256, i * 256 + 132);
      }
      const map = new T.CanvasTexture(signMap);
      map.encoding = T.sRGBEncoding;
      map.anisotropy = 8;
      const letters = paint({ map, alphaTest: 0.47 });
      for (const [i, { y, tip }] of fingersPlan.entries()) {
        const span = land - tip,
          middle = tip + span / 2;
        const short = span < 8;
        const signal = short ? sizes[1].signal : sizes[0].signal;
        pad(middle, y, land - tip, width);
        env._shadow(middle, y, span * 0.61, 1.42, 0.83);
        const bays = Math.ceil((span - 1.1) / 3.45);
        for (let j = 0; j <= bays; j++) {
          const x = tip + 0.55 + ((span - 1.1) * j) / bays;
          pile(x, y, 0.62, 0.188);
          box(x, y, 0.545, 0.245, 1.084, 0.217, 0x576362, wet);
        }
        // Perpendicular boards on the same level as the access walk.
        box(middle, y, 0.719, land - tip - 0.1, 1.056, 0.358, 0x667472, wet);
        box(
          middle + 0.025,
          y,
          0.95,
          land - tip - 0.065,
          1.113,
          0.109,
          [0xfff6df, 0xe8dfcd, 0xf0ece2, 0xeae7da][i % 4],
          planks,
          0,
          0,
          0,
          span / 2,
          1
        );
        for (let s of [-1, 1]) {
          box(middle, y + s * 0.495, 1.016, land - tip - 0.14, 0.066, 0.018, 0xdab675);
          box(
            middle,
            y + s * 0.506,
            0.694,
            land - tip - 0.053,
            0.132,
            0.467,
            0x766852,
            rail,
            0,
            0,
            0,
            span * 0.63,
            0.57
          );
          for (const h of [0.527, 0.849])
            box(middle, y + s * 0.552, h, land - tip - 0.06, 0.052, 0.061, 0x3d4546, wet);
          // Paired hanging tyre fenders and inboard cleats.
          for (const fraction of short ? [0.17, 0.48, 0.78] : [0.089, 0.282, 0.466, 0.665, 0.844]) {
            const x = tip + span * fraction;
            box(x, y + s * 0.501, 0.493, 0.155, 0.169, 0.89, 0x293035, wet);
            for (const sign of [-1, 1]) {
              const pos = x + sign * 0.326;
              const sy = y + s * 0.56;
              box(pos, sy, 0.686, 0.079, 0.051, 0.394, 0x4c4036);
              for (const z of [0.576, 0.796]) line([pos, sy, z], [pos, sy + 0.046 * s, z], 0.023, 0xa28566);
            }
            tyre(x, y, s, short || (i === 3 && s < 0));
            box(x, y + s * 0.39, 1.034, 0.433, 0.152, 0.054, ink);
            for (let d of [-0.096, 0.096]) cyl(x + d, y + s * 0.39, 1.102, 0.043, 0.139, alloy);
            line([x - 0.218, y + s * 0.39, 1.173], [x + 0.218, y + s * 0.39, 1.173], 0.039, 0xf2d683);
          }
        }
        box(tip + 0.075, y, 0.719, 0.15, 1.54, 0.502, 0x252e33, wet);
        box(tip + 0.131, y, 1.012, 0.17, 1.384, 0.048, signal);
        for (const offset of [-0.47, 0, 0.47]) box(tip + 0.13, y + offset, 1.04, 0.162, 0.215, 0.017, ink);
        for (const x of [tip + 0.39, tip + 0.54]) box(x, y, 1.021, 0.068, 1.146, 0.015, 0xeae4cf);
        // Expansion plates, recessed bolts and line coils lie inside the rub rail.
        const nSections = short ? 2 : 4;
        for (let k = 1; k < nSections; k++) {
          const joint = tip + (k * span) / nSections;
          box(joint, y, 1.007, 0.028, 1.084, 0.009, 0x343e3f);
          for (const side of [-1, 1]) {
            const sy = y + 0.423 * side;
            box(joint, sy, 1.011, 0.243, 0.127, 0.013, 0x7e847e);
            for (const dx of [-0.083, 0.083]) cyl(joint + dx, sy, 1.022, 0.023, 0.014, ink, steel, 0.022, 6);
          }
        }
        if (i === 1 || i === 3 || i === 5) {
          const x = tip + span * (short ? 0.38 : 0.19),
            ty = y - 0.285;
          for (let k = 0; k < 6; k++) ring(x, ty, 1.025, 0.064 + 0.026 * k, 0.014, k % 2 ? 0xc09d6b : 0xdbba85);
          rope(
            [
              [x + 0.19, ty, 1.026],
              [x + 0.17, ty + 0.14, 1.026],
              [x - 0.16, ty + 0.21, 1.027],
              [x - 0.36, ty + 0.05, 1.029],
              [x - 0.39, ty - 0.12, 1.04]
            ],
            0.014,
            0xc39f71
          );
        }
        // Rescue stations on the outsides of the two end pontoons.
        if (i === 0 || i === fingersPlan.length - 1) {
          const x = tip + span * 0.63,
            sign = i === 0 ? 1 : -1;
          const edge = y + 0.431 * sign;
          cyl(x, edge, 1.596, 0.052, 1.17, zinc);
          box(x, edge, 1.81, 0.55, 0.08, 0.32, 0xc8c7bb);
          lifeRing(x, edge - 0.109 * sign, 1.76, true);
          box(x, edge, 2.205, 0.54, 0.148, 0.041, vermilion);
        }

        // Slim light on the centreline, clear of both hull envelopes.
        cyl(tip + 0.787, y, 1.045, 0.134, 0.085, ink);
        cyl(tip + 0.787, y, 1.33, 0.086, 0.507, 0x566a70);
        cyl(tip + 0.787, y, 1.604, 0.094, 0.152, signal, light);
        cyl(tip + 0.787, y, 1.707, 0.111, 0.05, ink);
        // Utility pedestal by the root, outside the walking line.
        const side = i === fingersPlan.length - 1 ? -0.39 : 0.39;
        box(17.32, y + side, 1.374, 0.316, 0.28, 0.748, 0xe3e3d7);
        box(17.32, y + side, 1.768, 0.354, 0.323, 0.066, teal);
        box(17.15, y + side, 1.555, 0.033, 0.187, 0.211, ink);
        for (let k of [-1, 1]) box(17.14, y + side + k * 0.042, 1.562, 0.04, 0.046, 0.092, 0x74daec, light);
        if (i < station.berths.length) {
          const { y: cy, beam, signal: mark } = station.berths[i];
          const stamp = new T.PlaneGeometry(1.89, 1.16),
            uv = stamp.attributes.uv;
          for (let k = 0; k < uv.count; k++) uv.setY(k, (uv.getY(k) + 5 - i) / 6);
          emit(stamp.rotateZ(0).translate(19.78, cy, 1.018), 0xffffff, letters);
          box(18.256, cy, 1.021, 0.192, beam, 0.031, mark);
          for (const d of [-1, 1]) {
            box(18.629, cy + d * (beam / 2 - 0.16), 1.021, 0.81, 0.066, 0.024, ivory);
            box(18.509, cy + d * 0.175, 1.041, 0.638, 0.086, 0.025, ivory, steel, 0, 0, d * 0.539);
          }
          box(18.049, cy, 1.035, 0.172, 0.445, 0.078, 0x93efd3, light);
        }
      }
    }

    function landing() {
      pad((quay + 22) / 2, -38, 22 - quay, 30);
      env._shadow(19.75, -38, 3.8, 20, 0.94);
      const polygon = new T.Shape();
      polygon.moveTo(18.15, -52);
      polygon.lineTo(19.15, -53);
      polygon.lineTo(22, -53);
      polygon.lineTo(22, -23);
      polygon.lineTo(19.15, -23);
      polygon.lineTo(18.15, -24);
      polygon.closePath();
      function slab(z, h, c, mat) {
        const geo = new T.ExtrudeGeometry(polygon, { depth: h, bevelEnabled: false }).translate(0, 0, z);
        const pos = geo.attributes.position,
          uv = geo.attributes.uv;
        for (let k = 0; k < pos.count; k++) uv.setXY(k, pos.getY(k) / 2.15, (pos.getX(k) + pos.getZ(k)) / 3.88);
        emit(geo, c, mat);
      }
      for (let i = 0; i < 11; i++) {
        const y = -52.35 + i * 2.87;
        for (let x of [18.85, 21.56]) pile(x, y, 0.59, 0.212);
        box(20.13, y, 0.52, 3.24, 0.27, 0.26, 0xa2aaab, concrete);
        if (i < 10 && i % 2 === 0)
          for (let d of [1, -1])
            line([18.85, y + 1.435 + d * 1.435, 0.44], [18.85, y + 1.435 - d * 1.435, -2.15], 0.076, 0x535545, wet);
      }
      slab(0.57, 0.322, 0xc2c3bb, concrete);
      slab(0.89, 0.114, 0xffffff, planks);
      // Replace dangling tires with two flush rails and serviceable modular rub pads.
      for (const z of [0.175, 0.756]) {
        box(18.081, -38, z, 0.18, 28, 0.172, ink, wet);
        for (let side of [-1, 1]) {
          box(18.6, -38 + side * 14.54, z, 1.47, 0.174, 0.172, ink, wet, 0, 0, (side * PI) / 4);
          box(20.56, -38 + side * 15, z, 2.9, 0.18, 0.172, ink, wet);
        }
      }
      for (let i = 0; i < 14; i++) {
        let y = -51 + i * 2;
        box(18.013, y, 0.451, 0.19, 1.974, 0.646, 0x292f33, wet);
        for (let z of [0.22, 0.67]) box(17.91, y, z, 0.052, 1.978, 0.057, 0x121920, wet);
        for (let d of [-0.74, 0.74]) {
          line([17.909, y + d, 0.45], [17.921, y + d, 0.45], 0.047, alloy, wet);
        }
      }
      fingers();
      for (const sign of [-1, 1]) {
        box(18.74, -38 + sign * 14.46, 1.017, 1.36, 0.14, 0.027, gold, steel, 0, 0, (sign * PI) / 4);
        box(20.6, -38 + sign * 14.89, 1.018, 2.8, 0.132, 0.026, gold);
        const y = -38 + sign * 14.28;
        cyl(21.48, y, 1.75, 0.077, 1.52, ink);
        cyl(21.48, y, 2.48, 0.116, 0.21, sign > 0 ? 0x42ffbb : 0xff6135, light);
        cyl(21.48, y, 2.604, 0.129, 0.05, ink);
        for (const x of [19.21, 19.59]) {
          box(x, -38 + sign * 13.32, 1.014, 0.162, 1.13, 0.021, ivory);
        }
        // Rescue ladders are recessed on the landward returns.
        ladderReturn(-38 + sign * 11.74);
      }
      for (const start of [-46.14, -35.2]) {
        for (let i = 0; i < 5; i++) {
          const x = 20.72 + i * 0.288,
            z = 1.084 + i * 0.163;
          box(x, start, z, 0.297, 1.93, 0.171, 0xadb4b3);
          box(x - 0.102, start, z + 0.092, 0.066, 1.93, 0.015, gold);
        }
        for (let sign of [-1, 1]) {
          const y = start + sign * 0.945;
          line([20.71, y, 1.12], [20.71, y, 2.08], 0.037, zinc);
          line([20.71, y, 2.08], [22, y, 2.831], 0.042, gold);
          line([22, y, 2.831], [22, y, 1.8], 0.037, zinc);
        }
      }
      // Guard the elevated back edge, leaving the two access stairs clear.
      for (let [lo, hi] of [
        [-45.12, -36.15],
        [-34.2, -28.67],
        [-52.76, -50.25],
        [-49.22, -47.6],
        [-28.55, -26.79],
        [-25.73, -23.27]
      ]) {
        const outer = lo < -47 || lo > -29;
        const x = outer ? 21.845 : 22.146,
          H = outer ? 1.01 : 1.82;
        const count = Math.ceil((hi - lo) / 1.65);
        for (let i = 0; i <= count; i++) cyl(x, lo + (i / count) * (hi - lo), H + 0.49, 0.032, 0.995, zinc);
        for (let h of [0.51, 1]) line([x, lo, H + h], [x, hi, H + h], 0.029, h === 1 ? ivory : zinc);
      }
    }
    function ladderReturn(y) {
      for (let dy of [-0.28, 0.28]) {
        line([22.245, y + dy, -1.2], [22.245, y + dy, 1.6], 0.036, gold, wet);
        rope(
          [
            [22.245, y + dy, 1.6],
            [22.02, y + dy, 1.8],
            [21.81, y + dy, 1.6],
            [21.81, y + dy, 1]
          ],
          0.038,
          gold,
          wet
        );
      }
      for (let h = -1.14; h < 1; h += 0.28) line([22.245, y - 0.28, h], [22.245, y + 0.28, h], 0.023, alloy, wet);
    }
    function deck() {
      landing();
      box(22.15, -38, 1.26, 0.263, 18.74, 0.51, 0x697169, concrete);
      pad(26, -38, 8, 18.8);
      pad(37.5, -38, 15, 3.45);
      env._shadow(25.4, -38, 7.3, 13.5, 0.93);
      for (let i = 0; i <= 6; i++) {
        const y = -47 + i * 3;
        for (let x of [22.55, 26, 29.45]) pile(x, y, 1.29);
        box(26, y, 1.23, 7.83, 0.39, 0.44, 0xbcc6c9, concrete);
      }
      box(26, -38, 1.55, 8, 18.8, 0.32, 0xc6c3b9, concrete, 0, 0, 0, 3, 5);
      box(26, -38, 1.765, 7.92, 18.75, 0.11, 0xffffff, planks, 0, 0, 0, 4, 5);
      for (const y of [-47.31, -28.69]) {
        box(26, y, 1.78, 8, 0.15, 0.14, gold);
        for (let i = 0; i < 8; i++) box(22.25 + i, y, 1.856, 0.46, 0.155, 0.017, ink);
      }
      // Timber approach on a sloping steel truss, up to the island path.
      const slope = 0.177;
      for (let side of [-1, 1]) {
        let Y = -38 + side * 1.53;
        box(37.5, Y, 2.91, 15.25, 0.18, 0.35, 0x42545b, steel, 0, -slope);
        for (let j = 0; j < 10; j++) {
          let x = 30 + j * 1.47,
            z = 1.82 + (x - 30) * Math.tan(slope);
          if (j % 2 === 1) pile(x, Y, z - 0.2, 0.22);
          line([x, Y, z - 0.3], [x, Y, z + 1.01], 0.043, 0x33484d);
          if (j < 9)
            for (let h of [0.54, 1])
              line([x, Y, z + h], [x + 1.47, Y, z + h + 0.263], 0.031, h === 1 ? gold : alloy);
        }
      }
      box(37.5, -38, 3.074, 15.25, 3, 0.164, 0xffffff, planks, 0, -slope, 0, 7, 1);
      for (let y of [-44.64, -38.13, -32.9]) {
        const x = 22.5;
        cyl(x, y, 2.42, 0.045, 1.24, alloy);
        lifeRing(x - 0.085, y, 2.65, false);
      }
      for (const y of [-46.7, -29.4]) {
        const x = 29.54;
        cyl(x, y, 4.08, 0.087, 4.52, zinc, steel, 0.052);
        for (let sign of [-1, 1]) {
          line([x, y, 6.24], [x + 0.56 * sign, y, 6.54], 0.038, ink);
          box(x + 0.56 * sign, y, 6.53, 0.55, 0.32, 0.12, ink, steel, 0, sign * 0.29);
          box(x + 0.56 * sign, y, 6.46, 0.48, 0.28, 0.025, 0xffefc4, light, 0, sign * 0.29);
        }
      }
    }

    const cargo = this.cargo = [
      [28.5, -34.3, 1.27],
      [28.48, -32.86, 1.14],
      [27, -34.41, 0.88],
      [27, -32.86, 0.79]
    ];
    const pier = new T.Group(), crates=[];
    root.add(pier);
    function joint(parent,name){
      const node=new T.Group();node.name=name;parent.add(node);return node;
    }
    // Keep the original per-material batching inside each movable assembly.
    function movingPart(parent,name,x=0,y=0,z=0){
      const group=joint(parent,name);
      finish(group,true,true);
      if(x||y||z)for(const m of group.children)m.geometry.translate(-x,-y,-z);
      return group;
    }
    function workshop() {
      // Long axis of the gable runs north-south. The working door opens onto the crane apron.
      const z = 1.82,
        x = 26.75,
        y = -42.48;
      box(x, y, 2, 5.66, 6.96, 0.36, 0xabb3b2, concrete);
      box(x, y, 3.93, 5.48, 6.82, 3.6, 0x779d95, tin, 0, 0, 0, 2.4, 1);
      for (let sign of [-1, 1]) {
        const side = x + sign * 2.74;
        for (let yy of [-45.87, -39.08]) box(side, yy, 3.96, 0.145, 0.145, 3.78, ivory);
        for (let h of [2.29, 5.68]) box(side, y, h, 0.131, 6.92, 0.13, ivory);
        box(x + sign * 1.49, y, 6.17, 3.23, 7.34, 0.146, 0x665951, tin, 0, sign * 0.344, 0, 1.64, 2);
        for (let yy of [-46.14, -38.82]) {
          line([x, yy, 6.773], [x + 3.06 * sign, yy, 5.668], 0.135, ivory, steel, 0.17);
        }
        for (let i = 0; i < 17; i++)
          line([x, y - 3.56 + i * 0.445, 6.79], [x + 2.995 * sign, y - 3.56 + i * 0.445, 5.72], 0.026, 0x4b646f);
        line([side + sign * 0.27, -46, 5.56], [side + sign * 0.27, -38.96, 5.56], 0.064, zinc);
        line([side + sign * 0.19, -45.7, 5.55], [side + sign * 0.19, -45.7, 1.95], 0.06, alloy);
        // Close the gable with a triangular end wall.
        const gable = new T.Shape();
        gable.moveTo(-2.74, 0);
        gable.lineTo(2.74, 0);
        gable.lineTo(0, 1);
        emit(
          new T.ShapeGeometry(gable)
            .rotateX(PI / 2)
            .rotateZ(sign > 0 ? PI : 0)
            .translate(x, y + sign * 3.4, 5.73),
          teal
        );
      }
      box(x, y, 6.786, 0.2, 7.43, 0.071, alloy);
      box(26.1, -39.023, 3.54, 3.03, 0.11, 3.38, ink);
      box(26.1, -38.95, 3.53, 2.87, 0.054, 3.27, 0x8e9c9b);
      for (let j = 0; j < 23; j++) box(26.1, -38.91, 2.01 + j * 0.139, 2.865, 0.043, 0.034, 0x5e716f);
      for (const xx of [24.55, 27.65]) box(xx, -38.94, 3.54, 0.117, 0.17, 3.46, ivory);
      box(28.6, -39.02, 3.03, 1.1, 0.11, 2.38, ivory);
      box(28.6, -38.942, 2.99, 0.987, 0.069, 2.28, 0xba431b);
      box(28.6, -38.9, 3.5, 0.67, 0.051, 0.73, 0x223f4c, windowMat);
      box(28.95, -38.866, 2.93, 0.17, 0.07, 0.048, ivory);
      box(28.6,-38.97,4.51,1.29,.105,.385,ink);
      label('海事观察室',28.6,-38.905,4.51,1.23,.328,PI,'#0b303a','#f6f4d8');
      box(28.6,-38.9,4.743,.81,.08,.038,0xfff2cb,light);
      box(x, -38.74, 5.28, 5.16, 0.87, 0.11, 0x254047);
      for (let xx of [24.45, 27.78, 29.14]) line([xx, -39, 4.71], [xx, -38.36, 5.26], 0.04, ink);
      label('PIER   02', 26.75, -38.96, 5.909, 2.71, 0.68, PI, '#103640', '#f4f1df');
      // Ribbed cladding with sill flashing, drain pipes and a utility bay.
      const trim = 0xa2aca4;
      for (let j = 0; j < 43; j++) {
        const yy = -45.81 + j * 0.158;
        box(23.994, yy, 3.941, 0.058, 0.034, 3.288, j % 4 === 0 ? 0x517674 : 0x416265);
        if (j % 3 === 0) for (const z of [2.46, 5.39]) line([23.95, yy, z], [23.97, yy, z], 0.017, 0x775f47);
      }
      box(23.94, y, 2.398, 0.142, 6.69, 0.25, 0x36484b);
      for (const yy of [-44.56, -42.56]) {
        box(23.94, yy, 4.04, 0.153, 1.776, 1.578, 0x202e35);
        box(23.85, yy, 4.04, 0.075, 1.69, 1.512, trim);
        for (const sign of [-1, 1]) {
          box(23.8, yy + 0.395 * sign, 4.04, 0.042, 0.751, 1.378, sign < 0 ? 0x142c38 : 0x203c48, windowMat);
          for (let k = 0; k < (sign < 0 ? 5 : 9); k++)
            box(23.771, yy + 0.395 * sign, 4.668 - k * 0.061, 0.019, 0.735, 0.031, 0x798781);
          box(23.76, yy + 0.395 * sign, 4.209, 0.042, 0.76, 0.037, trim);
        }
        box(23.805, yy, 3.245, 0.422, 1.872, 0.094, 0x758081);
        box(23.68, yy, 4.934, 0.663, 1.94, 0.056, 0x425457, tin, 0, -0.18);
        for (const sign of [-1, 1])
          line([23.938, yy + 0.786 * sign, 4.616], [23.45, yy + 0.786 * sign, 4.88], 0.022, ink);
      }
      const doorY = -40.383;
      box(23.929, doorY, 3.352, 0.16, 1.367, 2.53, ink);
      box(23.829, doorY, 3.354, 0.061, 1.209, 2.398, 0x8a432b, tin);
      box(23.786, doorY, 3.879, 0.071, 0.739, 0.862, trim);
      box(23.74, doorY, 3.879, 0.044, 0.646, 0.762, 0x162c35, windowMat);
      box(23.74, doorY, 2.364, 0.062, 1.154, 0.341, 0x646f70);
      line([23.667, -40.834, 3.27], [23.667, -40.834, 3.58], 0.023, alloy);
      for (const zz of [3.28, 3.57]) line([23.667, -40.834, zz], [23.819, -40.834, zz], 0.025, alloy);
      box(23.619, doorY, 1.912, 0.78, 1.493, 0.177, 0x9a9990, concrete);
      box(23.726, doorY, 2.085, 0.572, 1.453, 0.161, 0x858985, concrete);
      box(23.4, doorY, 2.159, 0.052, 1.416, 0.022, gold);
      box(23.507, doorY, 4.868, 1.06, 1.92, 0.093, 0x657275, tin, 0, -0.14);
      for (const side of [-1, 1])
        line([23.91, doorY + 0.86 * side, 4.339], [23.032, doorY + 0.86 * side, 4.774], 0.022, zinc);
      box(23.844, doorY, 4.652, 0.092, 0.63, 0.065, 0xffe9c8, light);
      label('观察室',23.708,-40.383,3.174,.76,.201,-PI/2,'#092633','#fff4d5');
      label('02', 23.679, -39.449, 3.892, 0.41, 0.32, -PI / 2, '#1c3238', '#fbdf93');
      // Cast fan grille, HVAC brackets, cable tray and a junction box.
      box(23.719, -44.974, 2.82, 0.452, 1.003, 0.681, 0xbcc2b9);
      const fan = [23.477, -45.116, 2.83];
      ring(...fan, 0.26, 0.026, zinc, steel, 0, PI / 2);
      line([23.47, -45.116, 2.83], [23.496, -45.116, 2.83], 0.242, ink);
      for (let j = 1; j < 7; j++) ring(23.447, -45.116, 2.83, j * 0.037, 0.006, alloy, steel, 0, PI / 2);
      for (let j = 0; j < 8; j++) box(23.477, -44.653, 2.59 + 0.06 * j, 0.046, 0.215, 0.027, zinc);
      for (const yy of [-45.339, -44.681]) box(23.72, yy, 2.46, 0.56, 0.06, 0.09, zinc);
      for (const z of [2.633, 2.72]) line([23.856, -44.69, z], [23.856, -41.477, z], 0.023, alloy);
      box(23.834, -41.488, 3.062, 0.263, 0.417, 0.804, 0x7d8986);
      line([23.856, -41.488, 3.38], [23.856, -41.488, 5.39], 0.029, ink);
      label('HV', 23.68, -41.488, 3.18, 0.226, 0.147, -PI / 2, '#cc9631', '#202323');
      line([23.83, -39.286, 2.0], [23.83, -39.286, 5.576], 0.063, 0x7b6759);
      for (let j = 0; j < 6; j++) cyl(23.83, -39.286, 2.344 + j * 0.59, 0.077, 0.05, alloy);
      label('PIER   02', 23.874, -43.582, 5.271, 1.864, 0.396, -PI / 2, '#213239', '#e9e6cf');

      cyl(28.4, -44.55, 6.6, 0.15, 1.69, zinc);
      cyl(28.4, -44.55, 7.49, 0.254, 0.106, ink);
      cyl(25.46, -45, 7.43, 0.028, 2.77, ink);
      for (let j = 0; j < 3; j++) box(25.46, -45, 8.72 - j * 0.23, 0.64 + j * 0.18, 0.024, 0.031, alloy);
      // Cargo on skids, including bands and protective corner strips.
      // Leave a straight passage between the gangway and the west apron.
      finish(pier);
      for (const [X, Y, H] of cargo) {
        box(X, Y, 1.91, 1.27, 1.22, 0.18, 0x725538);
        box(X, Y, 2 + H / 2, 1.15, 1.1, H, 0xffcd8b, tin);
        for (const dy of [-0.39, 0.39]) box(X, Y + dy, 2 + H / 2, 1.17, 0.053, H + 0.016, ink);
        for (const h of [2.05, 1.95 + H]) box(X, Y, h, 1.198, 1.118, 0.093, 0x98653b);
        for(const dx of [-.48,.48])for(const dy of [-.39,.39]){
          box(X+dx,Y+dy,2.014+H,.118,.112,.028,zinc);
          ring(X+dx,Y+dy,2.046+H,.047,.013,ink,steel,PI/2);
        }
        const crate=movingPart(pier,'Cargo '+(crates.length+1),X,Y,1.82);
        crate.position.set(X,Y,1.82);
        crates.push(crate);
      }
      for (let i = 0; i < 4; i++) {
        const X = 28.73 - (i % 2) * 0.64,
          Y = -36.34 - Math.floor(i / 2) * 0.65;
        cyl(X, Y, 2.285, 0.284, 0.92, i % 2 ? 0xcd5729 : 0x175d76);
        for (let z of [1.85, 2.14, 2.45, 2.73]) cyl(X, Y, z, 0.297, 0.044, z === 2.45 ? ivory : ink);
      }
    }
    function hoist() {
      const X = 24.37,
        Y = -31.7;
      const point = (s, z, offset = 0) => [s,offset,z];
      const turn=joint(pier,'Pier 02 • slewing table');
      turn.position.set(X,Y,0);
      // Slewing pedestal, bolted flange, articulated boom and hydraulic lines.
      const ochre = 0xe5a12d,
        oxide = 0x785133,
        graphite = 0x263235;
      const shell = paint({ map: env._texture('coast/concrete_Diffuse.jpg'), shininess: 9 });
      const part = (s, z, w, ds, dh, dw, c, m = steel) => box(...point(s, z, w), ds, dw, dh, c, m);
      const pin = (s, z, a, b, r, c) => line(point(s, z, a), point(s, z, b), r, c);
      cyl(X, Y, 2.415, 0.598, 1.18, 0x9f8463, shell, 0.507);
      for (const h of [1.929, 2.856, 3.018, 3.141]) cyl(X, Y, h, 0.729, 0.102, h === 3.141 ? ochre : graphite);
      for (let j = 0; j < 20; j++) {
        const a = (j * tau) / 20;
        for (const h of [2.936, 2.02])
          cyl(X + 0.64 * Math.sin(a), Y + 0.64 * Math.cos(a), h, 0.043, 0.087, oxide, steel, 0.035, 6);
      }
      finish(pier);
      part(-0.195, 3.552, 0, 1.611, 0.702, 1.238, ochre);
      part(-0.944, 3.634, 0, 0.658, 0.983, 1.412, graphite);
      for (let j = 0; j < 7; j++) part(-0.948, 3.307 + j * 0.092, -0.72, 0.49, 0.038, 0.034, 0x536061);
      part(-0.936, 4.157, 0, 0.762, 0.071, 1.456, ochre);
      // Service platform and control console on the seaward side.
      part(-0.24, 3.206, -0.951, 1.712, 0.097, 0.763, graphite);
      part(0.18, 3.531, -0.94, 0.451, 0.616, 0.543, 0x9f7731);
      part(0.164, 3.857, -0.936, 0.449, 0.059, 0.538, ink);
      for (let j = 0; j < 4; j++) {
        const off = -0.765 - j * 0.116;
        line(point(0.105, 3.855, off), point(0.034, 4.012, off), 0.016, alloy);
        cyl(...point(0.034, 4.015, off), 0.03, 0.078, j === 0 ? vermilion : graphite);
      }
      for (const s of [-1.048, 0.58]) {
        for (const off of [-1.28, -0.605]) cyl(...point(s, 3.72, off), 0.021, 1.033, ochre);
        for (const z of [3.775, 4.228]) pin(s, z, -1.28, -0.605, 0.019, ochre);
      }
      for (const z of [3.766, 4.223]) line(point(-1.05, z, -1.28), point(0.59, z, -1.28), 0.023, ochre);
      for (const off of [-0.577, -1.112]) line(point(-1.133, 1.899, off), point(-1.083, 3.231, off), 0.022, alloy);
      for (let i = 0; i < 5; i++) pin(-1.12, 1.974 + i * 0.252, -1.112, -0.577, 0.022, zinc);
      for(const side of [-1,1])pin(.545,3.741,.19*side,.49*side,.165,graphite);
      finish(turn,true,true);
      const shoulder=joint(turn,'Boom hinge');
      shoulder.position.set(-.144,0,3.932);
      const arm=joint(shoulder,'Derrick');
      arm.position.copy(shoulder.position).multiplyScalar(-1);
      for (const sign of [-1, 1]) {
        const d = sign * 0.314;
        line(point(-0.21, 3.854, d), point(1.73, 7.198, d), 0.324, ochre, steel, 0.191);
        for (const [s, z] of [
          [-0.144, 3.932],
          [1.73, 7.183],
          [3.26, 6.807]
        ]) {
          pin(s, z, d * 0.64, d * 1.39, 0.174, 0xab762a);
          pin(s, z, d * 1.38, d * 1.46, 0.119, graphite);
          pin(s, z, d * 1.46, d * 1.502, 0.055, alloy);
        }
        for (let i = 0; i < 3; i++) {
          const o = d * 1.52 + sign * 0.027 * i;
          rope(
            [
              point(-0.438, 3.77, o),
              point(-0.46, 4.304 + i * 0.043, o),
              point(0.35, 5.114, o),
              point(1.334, 6.864, o),
              point(1.805, 7.396 + i * 0.042, o),
              point(2.56, 7.227 + i * 0.042, o),
              point(3.201, 6.983, d)
            ],
            0.014,
            graphite
          );
        }
      }
      // Winch barrel, wire rope, guide pulleys and telescopic wear pads.
      pin(0.097, 4.388, -0.294, 0.294, 0.197, graphite);
      for (let i = 0; i < 13; i++) pin(0.097, 4.388, -0.231 + i * 0.036, -0.209 + i * 0.036, 0.201, 0x6c7371);
      pin(1.737, 7.168, -0.32, 0.32, 0.215, ink);
      line(point(1.709,7.16),point(3.88,6.628),.475,ochre,steel,.488);
      line(point(3.658,6.682),point(3.90,6.623),.52,graphite,steel,.533);
      for (const off of [-0.276, 0.276]) {
        line(point(1.989, 7.215, off), point(3.711, 6.807, off), 0.026, 0xba7e1e);
        for (let j = 0; j < 4; j++)
          line(
            point(3.188 + j * 0.123, 6.98 - j * 0.03, off),
            point(3.153 + j * 0.123, 6.65 - j * 0.03, off),
            0.057,
            ink,
            steel,
            0.025
          );
      }
      for(const off of [-.082,.082])line(point(.022,4.466,off),point(1.748,7.521,off),.013,graphite);
      finish(arm,true,true);

      // Two nested sections retract along the upper boom. The wire on the
      // boom, the vertical fall and the hook block each have their own pivot.
      line(point(3.57,6.70),point(5.08,6.33),.382,ochre,steel,.396);
      line(point(4.914,6.37),point(5.09,6.328),.427,graphite,steel,.435);
      const mid=movingPart(arm,'Telescoping sleeve');
      line(point(4.86,6.385),point(6.26,6.041),.31,0x948366,steel,.315);
      line(point(5.846,6.157),point(6.342,6.023),.34,0xe8a631,steel,.345);
      pin(6.342,6.155,-.206,.206,.202,ink);
      pin(6.342,6.155,-.229,.229,.113,ochre);
      const end=movingPart(arm,'Outer pulley');
      for(const off of [-.082,.082])line([0,off,0],[1,off,0],.013,graphite);
      const wire=movingPart(arm,'Hoist rope');
      wire.position.set(1.748,0,7.521);
      for(const off of [-.082,.082])line([0,off,0],[0,off,1],.017,ink);
      const fall=movingPart(turn,'Suspension');
      part(0,.415,0,.243,.334,.292,ochre);
      for(const h of [.331,.502])part(0,h,0,.246,.069,.296,ink);
      cyl(0,0,.183,.068,.152,alloy);
      ring(0,0,0,.128,.037,oxide,steel,PI/2,0,PI*1.622,PI/2);
      const hook=movingPart(turn,'Swivel hook');
      for(const y of [-.314,.314]){
        line([0,y,0],[.51,y,0],.108,graphite);
        line([.04,y,0],[.48,y,0],.116,0xc98d30);
        line([.48,y,0],[1,y,0],.062,alloy);
      }
      const rams=movingPart(turn,'Lift cylinders');
      rams.position.set(.545,0,3.741);
      for(const dx of [-.48,.48])for(const dy of [-.39,.39])
        line([0,0,-.088],[dx,dy,-.494],.016,graphite);
      ring(0,0,-.096,.067,.014,ochre,steel,0,PI/2);
      const sling=movingPart(pier,'Four leg sling');sling.visible=false;
      station.crane=global.createPierCrane({T,env,pier,cargo,crates,turn,shoulder,mid,end,wire,fall,hook,rams,sling});
    }
    deck();
    workshop();
    hoist();

    // Offshore turbine. The nacelle faces NW. The rotor spins about its own slightly inclined shaft.
    function turbine() {
      const tower = new T.Group();
      tower.position.set(11, -78, 0);
      root.add(tower);
      mooring(11, -78, 1.21);
      env._shadow(11, -78, 5, 4, 0.93);
      cyl(0, 0, -7.54, 2.5, 1.62, 0x9ba49e, concrete, 2.05, 36);
      cyl(0, 0, -2.59, 1.215, 10.61, 0x59584c, wet, 1.05, 40);
      cyl(0, 0, 2.83, 1.143, 5.5, gold, wet, 1.02, 48);
      cyl(0, 0, 16.71, 1.03, 22.39, 0xf6f6f2, steel, 0.534, 56);
      for (const z of [5.5, 12.53, 20.7, 27.54]) {
        const r = 1.07 - 0.022 * (z - 5.5);
        cyl(0, 0, z, r, 0.079, alloy, steel, r, 48);
      }
      for (let h of [-0.83, 1.94, 3.69]) cyl(0, 0, h, 1.19, 0.131, ink, wet);
      cyl(0, 0, 4.91, 2.05, 0.24, zinc, steel, 2.05, 40);
      cyl(0, 0, 4.97, 2.069, 0.109, gold, steel, 2.069, 40);
      for (let i = 0; i < 20; i++) {
        const a = (tau * i) / 20,
          X = Math.cos(a),
          Y = Math.sin(a);
        if (i !== 10) cyl(1.935 * X, 1.935 * Y, 5.54, 0.034, 1.1, gold);
        if (i % 2 === 0) line([X, Y, 3.54], [1.91 * X, 1.91 * Y, 4.84], 0.079, gold);
      }
      for (let h of [5.59, 6.09]) ring(0, 0, h, 1.94, 0.038, gold, steel, 0, 0, tau - 0.53, PI + 0.265);
      box(-1.05, 0, 6.5, 0.145, 0.91, 1.91, 0x304455);
      ladder(-2.05, 0, -0.79, 5.04);
      for (let s of [-1, 1]) {
        line([-1.67, s * 0.66, -0.8], [-1.67, s * 0.66, 4.85], 0.11, gold, wet);
        for (let h of [0.62, 2.32, 3.8]) line([-0.8, s * 0.66, h], [-1.67, s * 0.66, h], 0.086, ink);
      }
      lifeRing(-1.39, 1.4, 5.57, false);
      finish(tower);
      const yaw = new T.Group();
      yaw.rotation.z = 2.39;
      yaw.position.z = 28;
      tower.add(yaw);
      box(-0.54, 0, 0.18, 3.87, 1.69, 1.46, 0xeff1ee);
      box(-0.52, 0, 0.91, 3.95, 1.77, 0.195, 0xa5b3b9);
      box(-0.52, 0, -0.48, 3.69, 1.71, 0.13, 0x1d8486);
      for (let i = 0; i < 8; i++) box(-2.481, 0, -0.22 + i * 0.117, 0.048, 1.11, 0.047, ink);
      for (let i of [-0.56, 0.56]) {
        cyl(-1.94, i, 1.44, 0.03, 0.93, zinc);
        cyl(-1.94, i, 1.955, 0.073, 0.122, vermilion);
      }
      line([1.15, 0, 0.17], [2.53, 0, 0.24], 0.591, alloy);
      finish(yaw);
      const rotor = (this.rotor = new T.Group());
      const shaft = new T.Group();
      shaft.position.set(2.29, 0, 0.23);
      shaft.rotation.y = -0.052;
      yaw.add(shaft);
      shaft.add(rotor);
      emit(new T.SphereGeometry(0.97, 32, 16).scale(1.43, 1, 1).translate(0.26, 0, 0), ivory);
      // Airfoil stations: span, chord, twist (rad), thickness ratio, aft sweep.
      const profiles = [
        [0.62, 0.78, 0, 1, 0],
        [1.27, 0.77, 0.38, 0.9, 0],
        [2.26, 1.08, 0.4, 0.44, 0.06],
        [3.68, 1.38, 0.32, 0.26, 0.12],
        [5.6, 1.29, 0.23, 0.194, 0.11],
        [9.4, 0.95, 0.135, 0.16, 0.04],
        [13.33, 0.615, 0.074, 0.13, -0.16],
        [14.34, 0.513, 0.038, 0.115, -0.29],
        [15.26, 0.408, 0.026, 0.12, -0.45],
        [15.96, 0.252, 0, 0.15, -0.61],
        [16.15, 0.028, 0, 0.19, -0.69]
      ];
      for (let i = 0; i < 3; i++) {
        const a = (i * tau) / 3;
        for (const [start, end, color] of [
          [0, 6, 0xfaf9f2],
          [6, 7, 0xe2472a],
          [7, 8, ivory],
          [8, 10, 0xe2472a]
        ]) {
          const pts = [],
            idx = [];
          for (let k = start; k <= end; k++) {
            const [r, w, tw, thick, sweep] = profiles[k];
            for (let j = 0; j < 24; j++) {
              const phase = (j * tau) / 24,
                t = (1 - Math.cos(phase)) / 2;
              const side = w * (t - 0.41),
                depth = w * thick * 0.5 * Math.sin(phase) * (1.25 - 0.5 * t);
              pts.push(
                depth * Math.cos(tw) + side * Math.sin(tw) + r * 0.032,
                side * Math.cos(tw) - depth * Math.sin(tw) + sweep,
                r
              );
              if (k > start) {
                const m = (k - start) * 24 + j,
                  n = (k - start) * 24 + ((j + 1) % 24);
                idx.push(m - 24, n - 24, m, n - 24, n, m);
              }
            }
          }
          const geo = new T.BufferGeometry();
          geo.setAttribute('position', new T.Float32BufferAttribute(pts, 3));
          geo.setIndex(idx);
          geo.computeVertexNormals();
          geo.rotateX(a);
          emit(geo, color);
        }
      }
      finish(rotor, false);
    }
    turbine.call(this);

    function solar() {
      const c = document.createElement('canvas');
      c.width = 1024;
      c.height = 576;
      const ctx = c.getContext('2d');
      ctx.fillStyle = '#92a4bb';
      ctx.fillRect(0, 0, 1024, 576);
      for (let i = 0; i < 12; i++)
        for (let j = 0; j < 6; j++) {
          const x = i * 85.333 + 1,
            y = j * 96 + 1;
          const grad = ctx.createLinearGradient(x, y, x + 83, y + 94);
          const t = 6 * Math.sin(i * 27 + j * 4);
          grad.addColorStop(0, 'rgb(13,39,' + (78 + t) + ')');
          grad.addColorStop(1, 'rgb(18,58,' + (109 + t) + ')');
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.roundRect(x, y, 83.4, 94, 6);
          ctx.fill();
          ctx.fillStyle = 'rgba(195,217,255,.48)';
          for (let s of [14, 41, 68]) ctx.fillRect(x + s, y + 4, 1.21, 86);
          ctx.fillStyle = 'rgba(193,219,255,.16)';
          for (let k = 0; k < 30; k++) ctx.fillRect(x + 3, y + 4 + k * 3, 77, 0.8);
        }
      const map = new T.CanvasTexture(c);
      map.encoding = T.sRGBEncoding;
      map.anisotropy = 8;
      const glass = paint({ map, specular: 0x202937, shininess: 32 });
      glass.onBeforeCompile = (shader) => {
        shader.fragmentShader = shader.fragmentShader.replace(
          '#include <output_fragment>',
          `
      float f=pow(1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.),3.);
      vec3 skyRay=inverseTransformDirection(reflect(-normalize(vViewPosition),normal),viewMatrix);
      outgoingLight+=mix(vec3(.37,.56,.72),vec3(.044,.16,.33),smoothstep(.03,.62,skyRay.z))*(.026+.43*f);
      #include <output_fragment>
    `
        );
      };
      // One twin-pontoon section supports three tilted pairs of framed modules.
      for (let x of [-1.58, 1.58]) {
        box(x, 0, 0.049, 0.49, 4.56, 0.47, 0x303e47, wet);
        box(x, 0, 0.294, 0.54, 4.58, 0.067, 0x7d8c91);
        for (let y of [-2, -0.95, 0, 0.95, 2]) box(x, y, 0.055, 0.514, 0.081, 0.48, ink, wet);
      }
      for (let i = 0; i < 3; i++) {
        const y = (i - 1) * 1.48;
        for (const x of [-1.55, 1.55]) {
          line([x, y - 0.54, 0.3], [x, y + 0.55, 0.72], 0.057, alloy, steel, 0.065);
          line([x, y + 0.55, 0.29], [x, y + 0.55, 0.73], 0.055, zinc, steel, 0.064);
        }
        box(0, y - 0.54, 0.35, 3.92, 0.1, 0.097, alloy);
        box(0, y + 0.54, 0.72, 3.92, 0.1, 0.097, alloy);
        for (let x of [-0.959, 0.959]) {
          box(x, y, 0.589, 1.892, 1.144, 0.066, 0xbac9cb, steel, 0.32);
          emit(new T.PlaneGeometry(1.838, 1.087).rotateX(0.32).translate(x, y - 0.014, 0.628), 0xffffff, glass);
        }
      }
      for (let s of [-1, 1]) {
        box(0, s * 2.105, 0.346, 3.95, 0.27, 0.106, 0x9aabac);
        for (let x of [-1.6, 1.6]) box(x, s * 2.11, 0.215, 0.44, 0.31, 0.265, gold);
        for (let i = 0; i < 17; i++) box(-1.86 + i * 0.233, s * 2.105, 0.404, 0.086, 0.246, 0.016, 0x56626c);
      }
      for (let x of [-1.43, 1.43]) {
        box(x, -2.063, 0.517, 0.29, 0.221, 0.224, 0xf8ab28);
        box(x, -2.063, 0.637, 0.32, 0.25, 0.037, ink);
        rope(
          [
            [x, -2, 0.56],
            [x * 0.94, -1.87, 0.42],
            [x * 0.89, -1.66, 0.49]
          ],
          0.027,
          ink
        );
      }
      const template = new T.Group();
      finish(template, false);
      const frames = [],
        parts = [];
      for (let i = -2; i <= 2; i++)
        for (let j = -1; j <= 1; j++) {
          const x = -44 + i * 4.24,
            y = -56 + j * 4.86;
          frames.push({ x, y });
          env._shadow(x, y, 3.15, 3.62, 0.7);
          if (Math.abs(i) === 2 && Math.abs(j) === 1) {
            const X = x + (2.6 * i) / 2,
              Y = y + 3.05 * j;
            const bed = env.seabedZ(X, Y);
            box(X, Y, bed + 0.09, 1.14, 1.1, 0.61, 0xb2b9b9, concrete);
            rope(
              [
                [X, Y, bed + 0.2],
                [X - 0.04 * i, Y - 0.098 * j, bed + 1.32],
                [x + 0.9 * i, y + 1.94 * j, -0.11]
              ],
              0.038,
              0x3e3833,
              wet
            );
            mooring(X, Y, 0.12);
          }
        }
      finish(root);
      for (const part of template.children) {
        const instances = new T.InstancedMesh(part.geometry, part.material, frames.length);
        instances.instanceMatrix.setUsage(T.DynamicDrawUsage);
        instances.userData.moving = true;
        instances.receiveShadow = true;
        parts.push(instances);
        root.add(instances);
      }
      pad(-44, -56, 21, 14.52);
      const o = new T.Object3D();
      const sample = (field, t, x, y) => field.sample(x, y, t).z;
      return (field, t) => {
        // Four support heights damp short chop while retaining the pitch and roll of long waves.
        for (let i = 0; i < frames.length; i++) {
          const { x, y } = frames[i];
          const l = sample(field, t, x - 1.52, y),
            r = sample(field, t, x + 1.52, y),
            a = sample(field, t, x, y - 1.86),
            b = sample(field, t, x, y + 1.86);
          o.position.set(x, y, 0.25 * (l + r + a + b));
          o.rotation.set(Math.atan2(b - a, 3.72), Math.atan2(l - r, 3.04), 0, 'ZYX');
          o.updateMatrix();
          for (const m of parts) m.setMatrixAt(i, o.matrix);
        }
        for (const m of parts) m.instanceMatrix.needsUpdate = true;
      };
    }
    // Work deck outfit is in physical metres. Batch it once with the OBJ,
    // separate from the static jetty, so it travels with the existing pivot.
    this.outfitBoat = (hull) => {
      const boat = new T.Group();
      boat.add(hull);
      const palette = {
        Mtl: 0xc5cace,
        Mtl1: 0x233749,
        Mtl2: 0x873728,
        Mtl3: 0x144352,
        Mtl7: 0xc9d4cf,
        Mtla: 0xe0dacc,
        Mtl9: 0x283e49,
        Mtl4: 0x949e9b,
        Mtl5: 0xbe522e,
        Mtlb: 0x194352,
        Mtl6: 0x8c989c,
        Mtl8: 0x1b323d
      };
      const deck = new T.MeshPhongMaterial({
        color: 0xe2dfce,
        map: planks.map,
        normalMap: planks.normalMap,
        normalScale: new T.Vector2(0.61, 0.61),
        shininess: 10
      });
      wetDeck(deck);
      hull.traverse((part) => {
        if (!part.isMesh) return;
        const key = part.material.name;
        if (key in palette) part.material.color.setHex(palette[key]).convertSRGBToLinear();
        if (key === 'Mtla') {
          const pos = part.geometry.attributes.position,
            uv = [];
          for (let i = 0; i < pos.count; i++) {
            uv.push((pos.getX(i) * hull.scale.x - 4.5) / 2.8, (pos.getY(i) * hull.scale.y) / 2.2);
          }
          part.geometry.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
          part.material = deck;
        }
      });
      const rubber = 0x273035,
        metal = 0xa8b6b7,
        brass = 0xaa8757;
      for (const side of [-1, 1]) {
        const y = side * 1.184;
        // Open centre gate for line handling between the two stanchion runs.
        for (const xs of [
          [-4.27, -3.57, -2.86],
          [-2, -1.34, -0.72]
        ]) {
          for (const x of xs) {
            cyl(x, y, 0.27, 0.063, 0.073, rubber);
            cyl(x, y, 0.578, 0.022, 0.625, metal);
          }
          for (const z of [0.57, 0.895]) line([xs[0], y, z], [xs.at(-1), y, z], z > 0.6 ? 0.025 : 0.013, metal);
        }
        // Bow rail follows the flare of the foredeck.
        const sheer = [
          [1.36, 1.162],
          [2.3, 1.156],
          [3.08, 1.09],
          [3.62, 0.867],
          [4.06, 0.49],
          [4.32, 0]
        ];
        for (const [x, w] of sheer) line([x, w * side, 0.27], [x, w * side, 0.855], 0.019, metal);
        for (const z of [0.618, 0.855])
          rope(
            sheer.map(([x, w]) => [x, side * w, z]),
            0.021,
            metal
          );
        for (const x of [-4.03, -2.43, 2.34]) {
          const by = side * 1.022;
          box(x, by, 0.248, 0.353, 0.142, 0.032, rubber);
          for (const d of [-0.082, 0.082]) cyl(x + d, by, 0.322, 0.036, 0.125, metal);
          line([x - 0.189, by, 0.384], [x + 0.189, by, 0.384], 0.032, metal);
        }
        for (const x of [-3.56, -1.35]) {
          const fy = 1.258 * side;
          rope(
            [
              [x, y, 0.89],
              [x - 0.027, fy, 0.785],
              [x + 0.021, fy, 0.58]
            ],
            0.012,
            brass
          );
          cyl(x, fy, 0.364, 0.082, 0.413, ivory, steel, 0.082, 12);
          for (const z of [0.144, 0.584]) cyl(x, fy, z, 0.073, 0.052, teal);
        }
        // A slim louvered locker on each side of the aft working area.
        const x = -1.456,
          sy = side * 0.729;
        box(x, sy, 0.446, 0.709, 0.448, 0.4, 0x889798);
        box(x, sy, 0.666, 0.749, 0.48, 0.066, ivory);
        box(x, sy, 0.626, 0.735, 0.46, 0.024, ink);
        for (let k = 0; k < 4; k++) box(x - 0.358, sy, 0.377 + k * 0.045, 0.017, 0.27, 0.022, rubber);
        line([-4.27, y, 0.885], [-4.27, side * 0.57, 0.885], 0.022, metal);
        cyl(-4.27, side * 0.57, 0.559, 0.022, 0.65, metal);
      }
      // Two gasketed service hatches and their flush rectangular catches.
      for (const x of [-3.61, -2.373]) {
        box(x, 0, 0.247, 0.933, 1.016, 0.024, rubber);
        box(x, 0, 0.268, 0.883, 0.964, 0.031, 0x819092);
        box(x, 0, 0.287, 0.773, 0.857, 0.011, 0x687d80);
        for (let j = 0; j < 11; j++) box(x - 0.353 + j * 0.071, 0, 0.295, 0.016, 0.805, 0.008, 0x849394);
        for (const sign of [-1, 1]) {
          box(x + 0.289, 0.26 * sign, 0.309, 0.11, 0.113, 0.019, ink);
          box(x + 0.287, 0.26 * sign, 0.321, 0.074, 0.023, 0.012, metal);
          box(x - 0.44, 0.26 * sign, 0.287, 0.083, 0.159, 0.029, metal);
        }
      }
      // Coiled mooring lines, capstan and a recovery ring.
      for (const sy of [-0.794, 0.794]) {
        const x = -3.452;
        for (let j = 0; j < 6; j++) ring(x, sy, 0.264, 0.071 + j * 0.021, 0.012, brass);
        rope(
          [
            [x - 0.18, sy, 0.267],
            [x - 0.35, sy + 0.039, 0.261],
            [-4.038, sy * 1.24, 0.283]
          ],
          0.012,
          brass
        );
      }
      ring(-1.425, -0.72, 0.759, 0.221, 0.057, vermilion);
      for (let j = 0; j < 4; j++)
        ring(-1.425, -0.72, 0.759, 0.221, 0.06, ivory, steel, 0, 0, 0.33, (PI * j) / 2 + 0.5);
      for (const x of [-3.015, -2.946, -2.877]) box(x, 0.77, 0.256, 0.033, 0.247, 0.023, 0xe9b440);
      for (const x of [-1.072, -0.963]) cyl(x, 0, 0.297, 0.036, 0.117, metal);
      cyl(2.869, 0, 0.401, 0.209, 0.106, ink);
      cyl(2.869, 0, 0.505, 0.125, 0.148, metal);
      cyl(2.869, 0, 0.59, 0.167, 0.037, rubber);
      for (const sign of [-1, 1])
        rope(
          [
            [2.9, 0.11 * sign, 0.526],
            [3.33, 0.088 * sign, 0.46],
            [4.06, 0.144 * sign, 0.434]
          ],
          0.026,
          0x5e655e
        );
      finish(boat, false);
      return boat;
    };

    const floatSolar = solar();
    this.update = (field, t) => {
      station.rotor.rotation.x = 0.27 - 0.93 * t;
      floatSolar(field, t);
    };
    this.obstacles = [
      ...footprints.flatMap(({ x, y, w, d }) => {
        const count = Math.ceil(Math.max(w, d) / Math.min(w, d));
        return Array.from({ length: count }, (_, i) => {
          const s = (2 * (i + 0.5)) / count - 1;
          return { x: x + (w > d ? w * s : 0), y: y + (d >= w ? d * s : 0), r: Math.min(w, d) + 6 };
        });
      }),
      { x: 11, y: -78, r: 8 }
    ];
  }
  global.OffshoreStation = OffshoreStation;
})(window);
