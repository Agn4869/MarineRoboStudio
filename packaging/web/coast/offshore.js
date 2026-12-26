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
      workshop: [26.75,-42,4.03,.95,.21,12.9],
      island: [-44,46,6.23,-1.02,.178,40.5],
      beach: [-40.58,35,1.76,-1.47,.315,14.4],
      apron: [24.2, -37.96, 3.82, 3.08, 0.113, 17.35],
      fender: [8.47, -25.38, 0.532, -2.46, 0.162, 3.68],
      dock: [17.92, -38.4, 1.22, -2.57, 0.625, 39.6],
      wind: [11, -78, 20, 2.94, 0.125, 62],
      drive: [11.314, -78.294, 28.12, .45, .37, 3.94],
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
    planks.color.setRGB(1.82,1.72,1.55);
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
    let workshopShell, workshopDetail, impeller;
    const refitLOD = [], fingerCentre = V(13,-38,1);
    let fingerShell, fingerModules;
    const workshopCentre=V(26.75,-42.48,4);
    this.selectDetail = (camera, mini = false) => {
      if(workshopDetail){
        const distance=camera.position.distanceToSquared(workshopCentre);
        workshopDetail.visible=!mini && distance<86**2;
        workshopShell.visible=!workshopDetail.visible;
        workshopDetail.getObjectByName('PierHardware').visible=distance<32**2;
      }
      if(fingerModules){
        fingerModules.visible=!mini && camera.position.distanceToSquared(fingerCentre)<61**2;
        fingerShell.visible=!fingerModules.visible;
        for(const {part,centre,cutoff} of refitLOD)
          part.visible=!mini && camera.position.distanceToSquared(centre)<cutoff;
      }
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
      // A reflective band spans only 18 degrees of the ring.
      for (let i=0;i<4;i++)
        emit(new T.TorusGeometry(.316,.086,8,4,.31).rotateZ(i*PI/2+.65)
          .rotateX(rx).rotateY(ry).translate(x,y,z),ivory);
      ring(x, y, z, 0.424, 0.009, ivory, steel, rx, ry);
    }
    // Main quay and trestle. Foundations continue into the sand.
    function pile(x, y, h, r = 0.29) {
      const bed = env.seabedZ(x, y) - 0.42;
      mooring(x, y, r);
      // Buried ends are inside the footing and crosshead. Match the facets
      // of all sleeves so the wet line stays continuous at both LODs.
      const sides=r<.25?12:16;
      emit(new T.CylinderGeometry(r,r,h-bed,sides,1,true).rotateX(PI/2)
        .translate(x,y,(h+bed)*.5),0xb0b8af,concrete);
      cyl(x,y,.02,r+.025,.82,0x524d39,wet,r+.025,sides);
      for(const z of [h-.28,-.66]) cyl(x,y,z,r+.042,.12,0x494538,wet,r+.042,sides);
      cyl(x,y,bed+.36,r*1.9,.72,0x89958e,concrete,r*1.9,sides);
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

    // The EPDM fender uses the same waterline and wet salt mottling as the piles.
    const rubber = env.submerged(paint({ shininess: 12, specular: 0x171918 }), false, true);
    const underwater = rubber.onBeforeCompile;
    rubber.customProgramCacheKey = () => 'pierEPDM';
    rubber.onBeforeCompile = shader => {
      underwater(shader);
      shader.uniforms.poreMap = { value: planks.map };
      shader.fragmentShader = 'uniform sampler2D poreMap;\n' +
        shader.fragmentShader.replace('#include <output_fragment>', `
          vec2 grainUV=vec2(waterPos.x+.47*waterPos.y,waterPos.z+.52*waterPos.y);
          float pore=texture2D(poreMap,grainUV*vec2(.78,1.21)).r;
          float stain=texture2D(poreMap,grainUV*vec2(3.1,1.6)).g;
          float crust=1.-smoothstep(.14,.57,waterPos.z+.19*sin(waterPos.x*7.)+.21*stain);
          outgoingLight*=.78+1.32*pore;
          outgoingLight+=vec3(.045,.038,.023)*smoothstep(.16,.51,stain)*crust;
          #include <output_fragment>
        `);
    };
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

    function fingers() {
      // The inset signs face arriving vessels. Keep berth IDs in the same plan
      // as the guard and the boarding code, including the shared transition pier.
      const signMap = document.createElement('canvas');
      signMap.width = 512;
      signMap.height = 256 * station.berths.length;
      const pen = signMap.getContext('2d');
      pen.textAlign = 'center';
      pen.textBaseline = 'middle';
      for (const [i,slip] of station.berths.entries()) {
        const y = i*256;
        pen.fillStyle = '#24414a';
        pen.fillRect(0,y,512,256);
        pen.fillStyle = slip.code==='L' ? '#e5bd75' : '#98cebf';
        pen.fillRect(12,y+13,22,230);
        pen.fillStyle = '#fcf8e7';
        pen.font = 'bold 197px Arial';
        pen.fillText(slip.id,269,y+136);
      }
      const map = new T.CanvasTexture(signMap);
      map.encoding = T.sRGBEncoding;
      map.anisotropy = 8;
      const letters = paint({ map });
      for (const [i, { y, tip }] of fingersPlan.entries()) {
        const span = land - tip, middle = tip + span / 2;
        pad(middle, y, span, width);
        env._shadow(middle, y, span * 0.61, 1.42, 0.83);
        const bays = Math.ceil((span - 1.1) / 3.45);
        for (let j = 0; j <= bays; j++) {
          const x = tip + 0.55 + ((span - 1.1) * j) / bays;
          pile(x, y, 0.62, 0.188);
          box(x,y,.586,.25,1.084,.188,0x36464b,wet);
          cyl(x,y,.435,.223,.115,0x415059,wet,.223,12);
          cyl(x,y,.496,.244,.027,0x869493,wet,.244,12);
          for(const s of [-1,1])
            line([x,y+s*.16,.23],[x,y+s*.485,.525],.035,0x505e60,wet);
        }
        // A coiled spring line lies inboard, away from the walking line.
        if (i === 1 || i === 3 || i === 5) {
          const x = tip + (span<8 ? 2.17 : 2.56), ty = y-.296;
          for(let k=0;k<6;k++)
            emit(new T.TorusGeometry(.042+.023*k,.012,5,12+k*2)
              .translate(x,ty,1.022),k%2?0xd8c69b:0xc6b58e);
          rope([[x+.154,ty,1.022],[x+.12,ty+.117,1.022],[x-.12,ty+.143,1.022],
                [x-.26,ty+.07,1.023],[x-.4,ty-.064,1.023]],.012,0xd3c098);
        }
        if (i === 0 || i === fingersPlan.length - 1) {
          const x = tip + span * .58, side = i === 0 ? 1 : -1, edge = y + .431 * side;
          cyl(x, edge, 1.596, .052, 1.18, zinc);
          cyl(x,edge,1.027,.115,.042,channel,steel,.106,12);
          cyl(x,edge,1.075,.082,.058,satin,steel,.055,12);
          box(x, edge, 1.81, .55, .08, .32, 0xc8c7bb);
          lifeRing(x, edge - .109 * side, 1.76, true);
          box(x, edge, 2.205, .54, .148, .041, vermilion);
        }
        const slip = station.berths[i];
        if (!slip) continue;
        const { y: cy, beam } = slip;
        const stamp = new T.PlaneGeometry(1.019,.509), uv = stamp.attributes.uv;
        const n = station.berths.length;
        for (let k = 0; k < uv.count; k++) uv.setY(k,(uv.getY(k)+n-1-i)/n);
        box(18.799,cy,1.014,.565,1.077,.009,channel);
        box(18.799,cy,1.02,.553,1.065,.006,0xa8b7b6);
        emit(stamp.rotateZ(-PI/2).translate(18.799,cy,1.025),0xffffff,letters);
        // Recessed nosing and two low opal lenses in stainless bezels.
        box(18.218,cy,1.007,.123,beam,.012,0x8b999a);
        box(18.198,cy,1.014,.038,beam,.005,0x374448);
        for(const d of [-1,1]){
          const y = cy + d*(beam/2-.198);
          cyl(18.384,y,1.014,.091,.009,ink,steel,.088,16);
          cyl(18.384,y,1.022,.084,.01,alloy,steel,.073,16);
          cyl(18.384,y,1.027,.057,.006,channel,steel,.057,16);
          cyl(18.384,y,1.031,.049,.008,slip.code==='L'?0xf6d9a0:0x91cfbe,light,.043,16);
          for(const s of [-1,1]) cyl(18.384,y+s*.065,1.028,.006,.003,ink,steel,.006,6);
        }
      }
      finish(root);
      // Coarse deck until the packed fittings arrive, also used on the chart.
      fingerShell = joint(root,'Pontoon silhouettes');
      for(const {y,tip} of fingersPlan) {
        const span=land-tip, x=tip+span/2;
        box(x,y,.75,span,1.23,.402,0x48585c,wet);
        box(x,y,.981,span,1.104,.058,0xffffff,planks,0,0,0,span/2.72,.62);
        for(const side of [-1,1]){
          box(x,y+side*.572,.979,span,.115,.059,alloy);
          box(x,y+side*.688,.658,span,.164,.32,0x30383a,wet);
        }
      }
      finish(fingerShell);
    }

    // Detail is local to each finger length. Share its buffers across all
    // matching pontoons and cull each copy at the hinge, not the site origin.
    function finishFinger(span) {
      const x=span-.795, y=.385;
      const graphite=0x31464c, seal=0x192b30, pale=0xd9dfd9;
      // Back of the power pedestal faces the quay. Recessed panel, lintel
      // light, flush latch and aluminium louvers behind the spray lip.
      box(x,y,1.014,.332,.39,.018,seal);
      box(x,y,1.096,.254,.341,.017,satin);
      box(x+.119,y,1.395,.012,.256,.503,graphite);
      box(x+.127,y,1.395,.008,.236,.483,0xb7c6c4);
      box(x+.134,y,1.534,.008,.19,.112,seal);
      for(let j=0;j<5;j++)
        box(x+.142,y,1.49+j*.021,.023,.179,.011,pale,steel,0,.30);
      box(x+.132,y-.079,1.321,.012,.034,.091,graphite);
      line([x+.138,y-.079,1.323],[x+.148,y-.079,1.323],.012,satin);
      box(x+.119,y,1.679,.031,.286,.044,seal);
      box(x+.135,y,1.679,.004,.251,.023,0xffedbc);
      box(x+.134,y,1.786,.006,.281,.009,satin);
      for (const s of [-1,1]) {
        box(x+.136,y+.116*s,1.227,.013,.023,.073,satin);
        cyl(x+.13,y+s*.147,1.101,.012,.014,graphite,steel,.012,6);
        // Opposed hinge leaves across the black expansion joint. Keep the
        // through-pin and anchor studs out of the walking strip.
        const v=s*.404;
        box(span+.105,v,1.013,.193,.224,.016,graphite);
        box(span+.103,v,1.022,.181,.21,.009,0x92a4a5);
        line([span,v-.129,1.032],[span,v+.129,1.032],.015,seal);
        for (const d of [-1,1]) {
          const q=v+d*.067;
          cyl(span+.151,q,1.028,.019,.005,channel,steel,.019,10);
          cyl(span+.151,q,1.033,.012,.008,pale,steel,.012,6);
          box(span-.047,q,1.025,.096,.051,.014,channel);
          line([span,q-.028,1.032],[span,q+.028,1.032],.025,satin);
          line([span,v+d*.123,1.032],[span,v+d*.135,1.032],.021,channel);
        }
        box(span+.048,v,1.031,.096,.067,.014,zinc);
        line([span,v-.037,1.032],[span,v+.037,1.032],.026,channel);
        // Isolate each cast cleat from the aluminium track. The timber
        // side of the foot used to hang above the edge of the last stave.
        for (const u of span>8 ? [1.186,4.986,8.79,11.49] : [1.146,3.638]) {
          box(u,s*.474,1.009,.325,.086,.01,graphite);
          box(u,s*.506,1.016,.334,.141,.006,seal);
        }
        const bays=span>8 ? 6:3;
        for (let j=0;j<bays;j++) {
          const u=.208+(j+.5)*(span-.268)/bays;
          box(u,.634*s,.859,.266,.014,.059,graphite);
          for(const d of [-1,1])
            line([u+.097*d,.639*s,.856],[u+.097*d,.652*s,.856],.014,satin);
        }
      }
      // Serrated, low-profile walking plate spans the centre gap.
      box(span+.027,0,1.006,.225,.56,.011,channel);
      for(let j=-3;j<=3;j++)
        box(span+.027+.029*j,0,1.012,.021,.554,.002,satin);
      const template=new T.Group();
      finish(template,false);
      return template;
    }

    function installRefit(asset){
      const long=asset.getObjectByName('FingerL'), short=asset.getObjectByName('FingerS');
      // Reuse the shared wood pair and weather uniforms. Bright, sanded staves
      // contrast with the older tongue-and-groove timber on the main walk.
      const iroko=paint({map:planks.map,normalMap:planks.normalMap,
        normalScale:new T.Vector2(.49,.49),shininess:19});
      iroko.color.setRGB(4.35,3.81,3.18);
      wetDeck(iroko);
      const modules=joint(asset,'Finger pontoons');
      const fittings=new Map();
      for(const {tip,y} of fingersPlan){
        const part=(land-tip>8 ? long : short).clone(true);
        // The exported staves top out at 1.005 m. Move the complete assembly
        // together so the fasteners, rubber feet and board surfaces stay mated.
        part.position.set(tip,y,.005);
        modules.add(part);
        const centre=V((land+tip)*.5,y,1);
        for(const m of part.children){
          const kind=m.name.split('_')[1];
          if(kind==='staves')m.material=iroko;
          if(kind==='rubber')m.material=rubber;
          if(kind==='fixings' || kind==='labels' || kind==='cleats')
            refitLOD.push({part:m,centre,cutoff:(kind==='cleats'?28:13)**2});
          m.castShadow=kind==='shore'||kind==='cleats';
        }
        const span=land-tip;
        if(!fittings.has(span)) fittings.set(span,finishFinger(span));
        const hardware=fittings.get(span).clone(true);
        hardware.name='Shore pedestal and hinge';
        part.add(hardware);
        refitLOD.push({part:hardware,centre,cutoff:13**2});
      }
      asset.remove(long,short);
      const ac=asset.getObjectByName('CondensingUnit');
      impeller=ac.getObjectByName('AC_impeller');
      impeller.userData.moving=true;
      const flashing=asset.getObjectByName('WorkshopFlashing');
      flashing.getObjectByName('House_glass').material=windowMat;
      for(const part of [...ac.children,...flashing.children]){
        const close = /guard|fasteners|plates|hardware|impeller/.test(part.name);
        // Fan opening and heat exchanger remain dark at every viewing distance.
        refitLOD.push({part,centre:workshopCentre,cutoff:(close?32:86)**2});
        part.castShadow=/panels|flashing|services/.test(part.name);
      }
      fingerModules=modules;
      fingerShell.visible=false;
      env.islandShadowsDirty=true;
    }

    // Six equal rises. Centre each flat tread on shore-walk's 1.44 m ramp,
    // including half a going at each landing. ENU dimensions in metres.
    const stairCentres = [-46.14, -35.2], toe = 20.56, run = .24, rise = .135;
    const level = i => 1.01 + i * rise;
    this.stairHeight = (x,y) => {
      if (x < toe || x > 22.18 ||
          (Math.abs(y-stairCentres[0])>=.84 && Math.abs(y-stairCentres[1])>=.84)) return null;
      return level(Math.min(6, Math.round((x-toe)/run)));
    };
    // Repeating recessed grid with a sunlit arris and dark web. Mipmaps
    // average the mesh at distance without hundreds of narrow shadow casters.
    const grate = document.createElement('canvas');
    grate.width = grate.height = 64;
    const grid = grate.getContext('2d');
    for (const [inset,color] of [[0,'#a2b1b4'],[2,'#e2e6df'],[5,'#74888e'],
                                 [8,'#45555d'],[12,'#243039'],[18,'#17232b']]) {
      grid.fillStyle = color;
      grid.fillRect(inset,inset,64-inset*1.5,64-inset*1.5);
    }
    const meshMap = new T.CanvasTexture(grate);
    meshMap.wrapS = meshMap.wrapT = T.RepeatWrapping;
    meshMap.encoding = T.sRGBEncoding;
    meshMap.anisotropy = 4;
    const grating = paint({map:meshMap, shininess:36});
    const satin = 0xb9c7c8, channel = 0x425862, treadYellow = 0xeeb239;
    function accessFlight(cy) {
      const slope = Math.atan2(rise,run);
      const height = x => 1.01+(x-toe)*rise/run;
      // Cross bearers and open risers. The uppermost pan laps onto the timber.
      for (let i=1;i<=6;i++) {
        const edge=toe+(i-.5)*run, z=level(i);
        const depth=i===6 ? .16 : run, x=edge+depth/2;
        box(x+.003,cy,z-.031,depth-.01,1.84,.045,channel);
        box(x+.016,cy,z-.012,depth-.060,1.78,.024,0xffffff,grating,0,0,0,i===6?3:5,48);
        box(edge+.023,cy,z-.009,.046,1.808,.018,treadYellow);
        box(edge+.005,cy,z-.028,.01,1.81,.023,0xb47824);
        box(edge+.023,cy,z-.042,.044,1.81,.009,satin);
        box(edge+depth-.007,cy,z-.022,.014,1.809,.044,zinc);
        for (const s of [-1,1]) {
          box(x,cy+s*.895,z-.033,depth,.026,.065,satin);
          box(x,cy+s*.858,z-.068,depth-.036,.081,.017,zinc);
        }
      }
      for (const s of [-1,1]) {
        const y=cy+s*.945;
        // Rolled channels, sole plate, return leg and bolted head plate.
        for (const [off,w,h,col] of [[-.055,.055,.173,channel],[.032,.105,.017,satin],[-.139,.103,.015,zinc]])
          box(21.31,y,height(21.31)+off,1.62,w,h,col,steel,0,-slope);
        box(20.715,y,1.024,.33,.182,.028,zinc);
        for(const d of [-1,1]){
          cyl(20.805,y+d*.064,1.047,.014,.018,satin,steel,.014,6);
          cyl(22.157,y+d*.057,1.851,.014,.018,satin,steel,.014,6);
        }
        for(let j=1;j<=5;j++){
          const x=toe+run*j, z=level(j)-.06;
          line([x,y+s*.026,z],[x,y+s*.042,z],.018,satin);
        }
        box(22.008,y,1.677,.05,.182,.279,channel);
        box(22.108,y,1.831,.191,.169,.022,zinc);
        for(const x of [20.714,21.39,22.116]){
          const base=x>22?1.82:height(x)-.036;
          const top=Math.min(height(x),1.82)+.973;
          cyl(x,y,(base+top)/2,.026,top-base,zinc,steel,.026,12);
          cyl(x,y,base+.061,.043,.141,channel,steel,.043,12);
          cyl(x,y,base+.135,.046,.021,satin,steel,.046,12);
          cyl(x,y,top-.027,.033,.062,satin,steel,.033,12);
        }
        line([20.714,y,height(20.714)+.459],[22,y,2.279],.019,satin);
        line([22,y,2.279],[22.116,y,2.279],.019,satin);
        // Continuous rounded pipe with a return to the first upright.
        rope([[20.714,y,1.81],[20.63,y,1.81],[20.585,y,1.868],[20.587,y,1.963],
              [20.62,y,2.03],[20.714,y,height(20.714)+.973]],.032,treadYellow);
        line([20.714,y,height(20.714)+.973],[21.941,y,height(21.941)+.973],.032,treadYellow);
        rope([[21.941,y,height(21.941)+.973],[22.015,y,2.791],[22.116,y,2.793],
              [22.186,y,2.765],[22.196,y,2.683],[22.116,y,2.623]],.032,treadYellow);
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
      slab(0.89, 0.12, 0xffffff, planks);
      // Replace dangling tires with two flush rails and serviceable modular rub pads.
      for (const z of [0.175, 0.756]) {
        box(18.081, -38, z, 0.18, 28, 0.172, ink, wet);
        for (let side of [-1, 1]) {
          box(18.6, -38 + side * 14.54, z, 1.47, 0.174, 0.172, ink, wet, 0, 0, (side * PI) / 4);
          box(20.56, -38 + side * 15, z, 2.9, 0.18, 0.172, ink, wet);
        }
      }
      // D-section rubbing faces, moulded grooves and recessed fixings.
      // Extrude along -Y. The outer tangent stays on the charted quay line.
      const profile=new T.Shape();
      profile.moveTo(18.125,.13);
      for(const [x,z] of [[18.003,.13],[17.934,.162],[17.895,.232],[quay,.30],
        [quay,.324],[17.898,.338],[17.898,.356],[quay,.37],[quay,.535],
        [17.898,.549],[17.898,.567],[quay,.581],[quay,.604],[17.895,.672],
        [17.934,.742],[18.003,.774],[18.125,.774]])profile.lineTo(x,z);
      profile.closePath();
      const guard=new T.ExtrudeGeometry(profile,{depth:1.93,bevelEnabled:true,
        bevelSize:.009,bevelThickness:.022,bevelSegments:1}).rotateX(PI/2).translate(.009,0,0);
      for (let i=0;i<14;i++) {
        const y=-51+i*2;
        emit(guard.clone().translate(0,y+.965,0),0x343b3d,rubber);
        for(const d of [-.74,.74]){
          line([quay-.002,y+d,.452],[quay+.008,y+d,.452],.056,coal,wet);
          line([quay-.004,y+d,.452],[quay,y+d,.452],.028,0x707974,wet);
        }
      }
      fingers();
      for (const sign of [-1, 1]) {
        box(18.74, -38 + sign * 14.46, 1.017, 1.36, 0.098, 0.022, 0xc5a775, steel, 0, 0, (sign * PI) / 4);
        box(20.6, -38 + sign * 14.89, 1.018, 2.8, 0.098, 0.022, 0xc5a775);
        const y = -38 + sign * 14.28;
        cyl(21.48,y,1.038,.173,.056,channel,steel,.157,12);
        cyl(21.48,y,1.139,.112,.162,zinc,steel,.081,12);
        cyl(21.48,y,1.784,.079,1.224,ink,steel,.058,12);
        cyl(21.48,y,2.35,.08,.086,channel,steel,.136,16);
        cyl(21.48,y,2.48,.106,.192,sign>0?0x6cffca:0xff7847,light);
        for(const h of [2.404,2.478,2.55])cyl(21.48,y,h,.113,.012,channel,steel,.113,16);
        cyl(21.48,y,2.597,.136,.053,ink,steel,.123,16);
        cyl(21.48,y,2.644,.12,.045,zinc,steel,.037,16);
        // Rescue ladders are recessed on the landward returns.
        ladderReturn(-38 + sign * 11.74);
      }
      for (const start of stairCentres) accessFlight(start);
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
        for (let i=0;i<=count;i++) {
          const y=lo+(i/count)*(hi-lo);
          cyl(x,y,H+.49,.032,.995,zinc,steel,.032,12);
          cyl(x,y,H+.025,.072,.05,channel,steel,.058,10);
          cyl(x,y,H+.518,.039,.059,satin,steel,.039,10);
        }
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
        box(26, y, 1.78, 8, 0.15, 0.14, 0x59686c);
        for (let i = 0; i < 8; i++) box(22.25 + i, y, 1.856, 0.276, 0.057, 0.017, 0xd8b074);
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
      finish(pier);
      workshopShell=joint(pier,'PIER 02 • distant shell');
      box(x, y, 2, 5.66, 6.96, 0.36, 0xabb3b2, concrete);
      // Align the rainscreen, glazing and entrance with the observation
      // room. A fine, non-directional grain avoids crossed corrugations.
      const enamel = paint({ map: concrete.map, normalMap: concrete.normalMap,
        normalScale: new T.Vector2(.135, .135), shininess: 22 });
      enamel.color.setRGB(2.5,2.46,2.45);
      const gasket = 0x202d31;
      box(x, y, 3.93, 5.48, 6.82, 3.6, 0xb9c9bc, enamel, 0, 0, 0, 2.4, 1.5);
      for (const side of [-1, 1]) {
        for (let i = -20; i <= 20; ++i) {
          const yy = y + .16 * i;
          box(x + side * 2.749, yy, 3.96, .025, .033, 3.26, 0x507472);
        }
        for (let i = -16; i <= 16; ++i) {
          const xx = x + i * .16;
          const h = 4.31 - Math.abs(i) * .056;
          box(xx, y + side * 3.419, 2.319 + h/2, .032, .027, h, 0x486b68);
        }
      }
      for (let sign of [-1, 1]) {
        const side = x + sign * 2.74;
        for (let yy of [-45.87, -39.08]) box(side, yy, 3.96, 0.145, 0.145, 3.78, ivory);
        for (let h of [2.29, 5.68]) box(side, y, h, 0.131, 6.92, 0.13, ivory);
        box(x + sign * 1.49, y, 6.17, 3.23, 7.34, .146, 0x994e39, enamel, 0, sign * .344, 0, 1.5, 3.2);
        for (let yy of [-46.14, -38.82]) {
          line([x, yy, 6.773], [x + 3.06 * sign, yy, 5.668], 0.135, ivory, steel, 0.17);
        }
        for (let i = 0; i < 17; i++) {
          const yy = y - 3.56 + i * .445;
          box(x + sign * 1.509, yy, 6.252, 3.20, .035, .043, 0x7d4035, steel, 0, sign * .344);
        }
        const outlet = side + sign * .219;
        line([side + sign * .27, -46, 5.57], [side + sign * .27, -38.96, 5.57], .07, zinc);
        for (let i = 0; i < 9; i++) {
          const yy = -45.9 + i * .85;
          box(side + sign * .151, yy, 5.51, .331, .031, .034, zinc);
          box(side + sign * .151, yy, 5.582, .281, .041, .124, 0x43565b);
        }
        cyl(outlet, -45.7, 3.743, .053, 3.65, alloy);
        cyl(outlet, -45.7, 5.501, .077, .115, zinc);
        for (let i = 0; i < 4; i++) {
          const z = 2.25 + i * .98;
          cyl(outlet,-45.7,z,.061,.041,zinc);
          box(side + sign * .1, -45.7, z, .199, .068, .022, zinc);
        }
        line([outlet, -45.7, 1.947], [outlet + sign * .137,-45.7,1.86],.053,zinc);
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
      finish(workshopShell);
      // Only replace the envelope. Access points, roller door, signage,
      // utilities, equipment and the crane remain in the local pier frame.
      // mount() registers its clone immediately after workshop(). Wait for that
      // registration before reading the shared load promise. The distant shell
      // remains visible if the GLB is unavailable.
      if(global.MarineRefit?.load) queueMicrotask(()=>{
        global.MarineRefit.load('pier-refit').then(()=>{
          const assembly=pier.getObjectByName('OfficeEnvelope');
          if(!assembly)return;
          for(const panel of assembly.children){
            panel.castShadow=panel.name!=='Window reflection';
            panel.receiveShadow=true;
          }
          workshopDetail=assembly;
          workshopShell.visible=false;
          env.islandShadowsDirty=true;
        }).catch(()=>{ /* mount reports the error and leaves the fallback up */ });
      });
      // Facade-local X runs along the wall, Y points out. Both insulated
      // steel personnel doors have a nominal 1.0 x 2.1 m passage.
      function access(west, sill) {
        const face = (u, v, h, w, d, height, color, mat) => west
          ? box(23.926-v, -40.383+u, sill+h, d, w, height, color, mat)
          : box(28.6+u, -38.958+v, sill+h, w, d, height, color, mat);
        const hinge = west ? 1 : -1;
        face(0, 0, 1.081, 1.16, .194, 2.185, 0xc4cbc2);
        face(0, .103, 1.05, 1.027, .027, 2.113, gasket);
        face(0, .122, 1.049, .993, .041, 2.073, 0x386d82, enamel);
        face(0, .145, .138, .972, .009, .241, 0x889590);
        face(0, .16, .011, 1.096, .109, .031, zinc);
        // Deep rebate, rubber glazing bead and four-sided aluminium frame.
        face(0, .151, 1.493, .516, .043, .729, collar);
        face(0, .171, 1.493, .472, .013, .686, gasket);
        face(0, .18, 1.493, .436, .009, .65, 0x17323b, windowMat);
        for (const u of [-.229, .229]) face(u, .188, 1.493, .014, .022, .704, alloy);
        for (const h of [1.151, 1.835]) face(0, .188, h, .469, .022, .018, alloy);
        for (const h of [.235, 1.09, 1.88]) {
          face(.491*hinge, .148, h, .138, .027, .079, alloy);
          face(.507*hinge, .172, h, .032, .041, .128, zinc);
        }
        face(-.405*hinge, .155, .978, .074, .02, .219, zinc);
        face(-.405*hinge, .204, 1.023, .031, .083, .033, alloy);
        face(-.341*hinge, .241, 1.023, .164, .031, .029, ivory);
        face(-.405*hinge, .171, .916, .025, .018, .033, ink);
        face(.263*hinge, .17, 2.021, .286, .075, .09, zinc);
        face(.181*hinge, .179, 2.085, .175, .019, .039, alloy);
        face(0, .087, 2.19, 1.225, .248, .039, 0x738388);
      }
      const collar = 0xcfd6cc;
      access(false, 1.832);
      box(26.1, -38.959, 3.536, 3.038, .139, 3.399, ink);
      box(26.1, -38.872, 3.493, 2.89, .046, 3.294, 0xc3d0cf, enamel, 0, 0, 0, 1.5, 2);
      for (let j = 0; j < 38; j++) {
        const h = 1.916 + j * .085;
        box(26.1, -38.845, h, 2.865, .014, .009, 0x43565b);
        box(26.1, -38.836, h-.013, 2.865, .022, .009, 0xa8b5b1, steel, -.34);
      }
      box(26.1,-38.829,1.876,2.894,.058,.068,gasket);
      for (const xx of [24.57, 27.63]) {
        box(xx, -38.889, 3.54, .139, .19, 3.46, collar);
        for (let j = 0; j < 6; ++j) box(xx, -38.784, 2.041+j*.554, .024,.023,.024,zinc);
      }
      box(26.1,-38.814,5.104,3.247,.321,.248,0x576a72);
      box(26.1,-38.641,5.139,3.193,.032,.027,alloy);
      // Roller control post and weatherproof call station.
      box(27.87,-38.916,3.029,.184,.126,.341,gasket);
      box(27.87,-38.847,3.029,.146,.023,.306,collar);
      for (const [h, color] of [[2.954,vermilion],[3.075,teal]])
        line([27.87,-38.846,h],[27.87,-38.809,h],.039,color);
      line([27.87,-38.930,3.18],[27.87,-38.930,5.245],.017,zinc);
      box(28.6,-38.886,4.689,.808,.173,.091,zinc);
      box(28.6,-38.82,4.654,.732,.093,.058,0xfff2cb,light);
      box(x, -38.74, 5.28, 5.16, 0.87, 0.11, 0x254047);
      for (let xx of [24.45, 27.78, 29.14]) line([xx, -39, 4.71], [xx, -38.36, 5.26], 0.04, ink);
      label('PIER   02', 26.75, -38.865, 5.909, 2.71, 0.68, PI, '#103640', '#f4f1df');
      // Ribbed cladding with sill flashing, drain pipes and a utility bay.
      const trim = 0xadbcb8;
      box(23.94, y, 2.398, 0.142, 6.69, 0.25, 0x36484b);
      for (const yy of [-44.56, -42.56]) {
        // The slab is at 2.18 m; interior glazing starts 1.07 m above it.
        box(23.94, yy, 4.04, .161, 1.792, 1.594, gasket);
        box(23.856, yy, 4.04, .036, 1.709, 1.518, 0x0f2430);
        for (const sign of [-1, 1]) {
          const centre = yy + .394 * sign;
          box(23.813, centre, 4.04, .036, .753, 1.39, sign < 0 ? 0x182932 : 0x25404a, windowMat);
          // Sloping louvres run inside a deep aluminium perimeter return.
          for (let k = 0; k < (sign < 0 ? 5 : 9); k++)
            box(23.775, centre, 4.67-k*.061, .05, .748, .021, 0x899493, steel, 0, -.335);
          box(23.744, centre, 4.209, .081, .756, .037, trim);
          box(23.793, yy+.834*sign, 4.04, .186, .098, 1.579, trim);
          box(23.791, yy, 4.04+.75*sign, .191, 1.743, .082, trim);
          box(23.714, yy+.776*sign, 4.04, .026, .023, 1.45, gasket);
          box(23.705, yy, 4.04+.697*sign, .021, 1.57, .019, gasket);
        }
        box(23.784, yy, 4.04, .177, .066, 1.474, trim);
        box(23.693, yy, 4.04, .018, .036, 1.453, 0x849796);
        box(23.686, yy-.051, 3.95, .05, .062, .032, zinc);
        box(23.656, yy-.051, 3.90, .026, .032, .126, ivory);
        box(23.957, yy, 5.004, .086, 1.956, .139, 0x304951);
        box(23.805, yy, 3.245, 0.422, 1.872, 0.094, 0x758081);
        box(23.68, yy, 4.934, 0.663, 1.94, 0.056, 0x425457, tin, 0, -0.18);
        for (const sign of [-1, 1])
          line([23.938, yy + 0.786 * sign, 4.616], [23.45, yy + 0.786 * sign, 4.88], 0.022, ink);
      }
      const doorY = -40.383;
      access(true, 2.165);
      for (const h of [1.994, 2.167]) {
        const edge = h < 2 ? 23.252 : 23.461;
        box(edge, doorY, h+.008, .039, 1.42, .011, gold);
        for (let i = 0; i < 3; i++) box(edge+.049+i*.03, doorY, h+.009, .014, 1.419, .009, ink);
      }
      box(23.619, doorY, 1.912, 0.78, 1.493, 0.177, 0x9a9990, concrete);
      box(23.726, doorY, 2.085, 0.572, 1.453, 0.161, 0x858985, concrete);

      box(23.507, doorY, 4.868, 1.06, 1.92, 0.093, 0x657275, tin, 0, -0.14);
      for (const side of [-1, 1])
        line([23.91, doorY + 0.86 * side, 4.339], [23.032, doorY + 0.86 * side, 4.774], 0.022, zinc);
      box(23.852, doorY, 4.699, .18, .764, .119, gasket);
      box(23.774, doorY, 4.66, .085, .667, .062, 0xffe9c8, light);
      box(23.86,-39.449,3.892,.263,.423,.333,0x44545b);
      label('02', 23.724, -39.449, 3.892, 0.41, 0.32, -PI / 2, '#1c3238', '#fbdf93');
      // The outdoor unit, disconnect and insulated lines are in pier-refit.
      line([23.866,-41.485,3.38],[23.866,-41.485,5.46],.024,ink);
      line([23.866,-41.485,5.46],[23.866,-39.755,5.46],.024,ink);
      line([23.866,-39.755,5.46],[23.866,-39.755,4.708],.024,ink);
      line([23.866,-39.755,4.708],[23.866,-40.071,4.708],.024,ink);
      for(const h of [3.71,4.35,5.39])box(23.902,-41.485,h,.145,.067,.032,zinc);
      line([23.83, -39.286, 2.0], [23.83, -39.286, 5.576], 0.063, 0x7b6759);
      for (let j = 0; j < 6; j++) cyl(23.83, -39.286, 2.344 + j * 0.59, 0.077, 0.05, alloy);
      line([23.83,-39.286,5.576],[23.738,-39.286,5.576],.064,zinc);
      for (let h=2.344;h<5.31;h+=.59)box(23.928,-39.286,h,.204,.073,.05,zinc);
      box(23.931,-43.582,5.271,.133,1.911,.427,0x43535b);
      label('PIER   02', 23.855, -43.582, 5.271, 1.864, 0.396, -PI / 2, '#213239', '#e9e6cf');

      box(28.4,-44.55,6.206,.61,.594,.056,alloy,steel,0,.344);
      cyl(28.4,-44.55,6.308,.217,.231,zinc,steel,.164);
      cyl(25.46,-45,6.413,.11,.24,gasket,steel,.066);
      cyl(28.4, -44.55, 6.6, 0.15, 1.69, zinc);
      cyl(28.4, -44.55, 7.49, 0.254, 0.106, ink);
      cyl(25.46, -45, 7.43, 0.028, 2.77, ink);
      for (let j = 0; j < 3; j++) box(25.46, -45, 8.72 - j * 0.23, 0.64 + j * 0.18, 0.024, 0.031, alloy);
      // Cargo on skids, including bands and protective corner strips.
      // Leave a straight passage between the gangway and the west apron.
      finish(pier);
      for (const [X, Y, H] of cargo) {
        // Four-way timber skid with tine openings, tongue-and-groove sides
        // and two tension straps. Retain the crane's original lifting eyes.
        for (const dy of [-.456, 0, .456]) {
          box(X,Y+dy,1.834,1.247,.138,.028,0x79553a);
          for (const dx of [-.521,0,.521]) box(X+dx,Y+dy,1.904,.14,.138,.112,0x906c43);
        }
        for(let j=-3;j<=3;j++)box(X+j*.174,Y,1.98,.166,1.17,.04,j%2?0x986d42:0x7f5a3f);
        box(X,Y,2+H/2,1.14,1.095,H,0xfac491,planks,0,0,0,.51,.38);
        for(const dx of [-.548,.548])for(const dy of [-.529,.529]) {
          box(X+dx,Y+dy,2+H/2,.075,.071,H,0xad7c50);
          for (const z of [2.05,1.95+H]) box(X+dx*1.097,Y+dy,z,.013,.019,.019,zinc);
        }
        for (const h of [2.05, 1.95 + H]) box(X, Y, h, 1.198, 1.118, .093, 0x98653b);
        // Put the straps and lifting eyes between the skids of the next pallet.
        for (const dy of [-.324,.324]) {
          for(const dx of [-.606,.606]) box(X+dx,Y+dy,2+H/2,.012,.039,H+.023,gasket);
          box(X,Y+dy,2.008+H,1.216,.039,.016,ink);
          box(X,Y+dy,2.019+H,.071,.061,.016,zinc);
        }
        for(const dx of [-.48,.48])for(const dy of [-.324,.324]){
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
        cyl(X, Y, 2.285, .284, .92, i % 2 ? 0xcd5729 : 0x175d76, enamel,.284,36);
        for (const h of [1.842, 2.14, 2.45, 2.738])
          cyl(X,Y,h,.296,h===2.45?.044:.025,h===2.45?ivory:ink,steel,.296,36);
        cyl(X,Y,2.749,.275,.014, i % 2 ? 0xb75131 : 0x344d5e,steel,.275,36);
        for(const s of [-1,1]) {
          cyl(X+s*.185,Y+.036*s,2.764,s>0?.04:.027,.019,gasket);
          cyl(X+s*.185,Y+.036*s,2.775,s>0?.034:.021,.012,alloy,steel,s>0?.034:.021,6);
        }
        box(X,Y+.282,2.295,.124,.008,.136,ivory);
        for (let j=0;j<4;j++)box(X,Y+.288,2.332-.02*j,.077,.008,.007,ink);
      }
      finish(pier);
      // Contact occlusion on the apron and under the drip edges. One small
      // texture and one non-shadow-casting batch for every fixed footprint.
      const tile=document.createElement('canvas');
      tile.width=tile.height=96;
      const mask=tile.getContext('2d');
      for(let i=0;i<16;i++){
        mask.fillStyle='rgba(0,0,0,.055)';
        mask.fillRect(i,i,96-2*i,96-2*i);
      }
      const occlusion=new T.MeshBasicMaterial({
        map:new T.CanvasTexture(tile), transparent:true, opacity:.82, depthWrite:false,
        polygonOffset:true, polygonOffsetFactor:-1, color:0x08151b
      });
      function shade(x,y,z,w,d,vertical=0){
        const face=new T.PlaneGeometry(w,d);
        if(vertical)face.rotateX(PI/2).rotateZ(vertical);
        emit(face.translate(x,y,z),0xffffff,occlusion);
      }
      shade(x,y,1.824,7.05,8.17);
      for(const c of stairCentres) {
        shade(21.366,c,1.012,1.975,2.364);
        for(const d of [-1,1]) {
          shade(20.715,c+d*.945,1.013,.508,.306);
          shade(22.132,c+d*.945,1.823,.319,.278);
        }
      }
      for(const {y:c,tip} of fingersPlan) {
        shade(land-.795,c+.385,1.012,.477,.526);
        shade(tip+.483,c+.429,1.012,.303,.273);
        shade(land+.036,c,1.012,.295,1.19);
        for(const s of [-1,1]) {
          for(const u of land-tip>8 ? [1.186,4.986,8.79,11.49] : [1.146,3.638])
            shade(tip+u,c+s*.455,1.012,.413,.237);
        }
      }
      shade(23.586,-40.383,1.824,1.16,1.911);
      shade(28.432,-36.668,1.824,1.719,1.67);
      shade(x,-38.882,5.172,5.458,1.064,PI);
      shade(23.944,y,5.353,6.745,.662,-PI/2);
      for(const yy of [-44.56,-42.56]) {
        shade(23.949,yy,4.861,2.499,.726,-PI/2);
        shade(23.949,yy,3.207,2.319,.412,-PI/2);
      }
      shade(23.948,-44.974,2.777,1.411,.984,-PI/2);
      finish(joint(pier,'PIER 02 contact shadows'),false);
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
      const pedestal=movingPart(pier,'Pier 02 crane pedestal',X,Y,0);
      pedestal.position.set(X,Y,0);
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
      for(const dx of [-.48,.48])for(const dy of [-.324,.324])
        line([0,0,-.088],[dx,dy,-.494],.016,graphite);
      ring(0,0,-.096,.067,.014,ochre,steel,0,PI/2);
      const sling=movingPart(pier,'Four leg sling');sling.visible=false;
      station.crane=global.createPierCrane({T,env,pier,cargo,crates,turn,shoulder,mid,end,wire,fall,hook,rams,sling});
      // The drive owns every pivot, including the normalized wire and ram.
      // Keep its original meshes as a distance proxy and offline fallback.
      global.MarineRefit?.mount(T,pier,'pier-crane',asset=>{
        const pivots={Pedestal:pedestal,Table:turn,Derrick:arm,Sleeve:mid,Pulley:end,
          Span:wire,Fall:fall,Sheave:hook,Cylinder:rams};
        const groups=Object.entries(pivots).map(([id,pivot])=>({
          id,pivot,meshes:asset.children.filter(m=>m.isMesh&&m.name.startsWith(id))
        }));
        if(groups.some(g=>!g.meshes.length)){pier.remove(asset);return;}
        for(const {id,pivot,meshes} of groups){
          const near=joint(pivot,id+' working detail'),far=joint(pivot,id+' silhouette');
          for(const m of pivot.children.slice())if(m.isMesh)far.add(m);
          for(const m of meshes){m.castShadow=true;m.receiveShadow=true;near.add(m);}
          const lod=new T.LOD();
          lod.addLevel(near,0);lod.addLevel(far,46);
          pivot.add(lod);
        }
        pier.remove(asset);
      });
    }
    deck();
    workshop();
    global.MarineRefit?.mount(T,pier,'pier-refit',installRefit);
    hoist();

    // WT-01 • 32.3 m upwind rotor. World ENU, hub forward along nacelle +X.
    // Compact geared layout after the V27 general arrangement, scaled to this
    // station. The apron height, ladder pitch and transfer path belong to G1.
    function turbine() {
      const tower = joint(root, 'WT-01 Transition piece');
      tower.position.set(11, -78, 0);
      tower.updateWorldMatrix(true, false);
      mooring(11, -78, 1.21);
      env._shadow(11, -78, 5, 4, 0.93);
      const enamel = 0xf2f4ee, yellow = 0xffb422, collar = 0xc0cacf, gasket = 0x354550;
      const datum = env.seabedZ(11, -78);
      const sole = Math.min(-1.8, datum - 0.4);
      cyl(0, 0, sole, 2.5, 1.62, 0x9ba49e, concrete, 2.05, 36);
      cyl(0, 0, (sole + 2.72) / 2, 1.215, 2.72 - sole, 0x59584c, wet, 1.05, 40);
      cyl(0, 0, 2.83, 1.143, 5.5, yellow, wet, 1.02, 48);
      for (const z of [-.83, 1.94, 3.69]) {
        const r = 1.145 - (z + .1) * .022;
        cyl(0, 0, z, r, .088, 0xd38413, wet, r, 48);
      }
      // A continuous tapered mast. Narrow joint lines, no protruding rings
      // through the access door or through the rotating bedplate.
      cyl(0, 0, 16.485, 1.03, 21.95, enamel, steel, .534, 64);
      for (const z of [12.53, 20.7]) {
        const r = 1.035 - .0226 * (z - 5.51);
        cyl(0, 0, z, r, .026, collar, steel, r, 64);
      }
      // yaw bearing / service collar
      cyl(0, 0, 27.452, .594, .066, alloy, steel, .604, 40);
      cyl(0, 0, 27.514, .563, .069, gasket, steel, .563, 40);
      cyl(0, 0, 27.553, .603, .046, zinc, steel, .603, 40);
      finish(tower);

      // Keep the landing independent of the mast's much higher LOD centre.
      const landing = joint(tower, 'WT-01 Boat landing');
      landing.updateWorldMatrix(true, false);
      // Mipmapped grating pattern over the dark support frame.
      const grid = document.createElement('canvas');
      grid.width = grid.height = 64;
      const ctx = grid.getContext('2d');
      ctx.fillStyle = '#25323c';
      ctx.fillRect(0, 0, 64, 64);
      ctx.fillStyle = '#83949c';
      ctx.fillRect(0, 0, 13, 64);
      ctx.fillRect(0, 0, 64, 6);
      ctx.fillStyle = '#b7c6ca';
      ctx.fillRect(0, 0, 8, 64);
      ctx.fillRect(0, 0, 64, 3);
      const grating = new T.CanvasTexture(grid);
      grating.wrapS = grating.wrapT = T.RepeatWrapping;
      grating.repeat.set(96, 44);
      grating.encoding = T.sRGBEncoding;
      grating.anisotropy = 4;
      emit(new T.RingGeometry(1.02, 2.037, 80).translate(0, 0, 5.03), 0xffffff, paint({ map: grating }));
      cyl(0, 0, 4.932, 2.045, .126, 0x536570, steel, 2.045, 64);
      cyl(0, 0, 4.87, 2.069, .047, 0xd58611, steel, 2.069, 64);
      // West edge opening: clear the fixed x=-2.05 ladder and the step through.
      emit(new T.CylinderGeometry(2.055, 2.055, .26, 80, 1, true, PI * 1.5 + .22, tau - .44)
        .rotateX(PI / 2).translate(0, 0, 5.016), yellow, paint({ side: T.DoubleSide }));
      for (let i = 0; i < 20; i++) {
        const a = (tau * i) / 20,
          X = Math.cos(a), Y = Math.sin(a);
        if (i !== 10) {
          cyl(1.935 * X, 1.935 * Y, 5.54, .027, 1.1, yellow, steel, .027, 10);
          cyl(1.935 * X, 1.935 * Y, 5.071, .063, .082, zinc, steel, .054, 8);
        }
        if (i % 2 === 0) {
          line([X, Y, 3.54], [1.93 * X, 1.93 * Y, 4.86], .073, yellow, wet);
          line([1.06 * X, 1.06 * Y, 5.029], [2 * X, 2 * Y, 5.029], .022, collar, steel, .01);
        }
      }
      for (const [z, r, w] of [[5.15, 2.052, .014], [5.59, 1.937, .03], [6.09, 1.937, .032]]) {
        emit(new T.TorusGeometry(r, w, 6, 80, tau - .46).rotateZ(PI + .23).translate(0, 0, z), yellow);
      }
      // Weathertight access door, coaming, dogs, lamp and drop cable.
      box(-1.005, 0, 6.057, .165, .938, 2.014, 0x83939a);
      box(-1.093, 0, 6.057, .032, .84, 1.937, gasket);
      box(-1.116, 0, 6.057, .029, .804, 1.891, 0xdee4df);
      box(-1.088, 0, 7.092, .201, 1.036, .046, zinc);
      box(-1.113, 0, 7.151, .16, .345, .086, 0xffefca, light);
      box(-1.131, 0, 6.312, .012, .246, .201, 0xf0b120);
      box(-1.141, 0, 6.34, .012, .195, .042, ink);
      box(-1.141, 0, 6.266, .012, .195, .026, ink);
      for (const z of [5.358, 6.696]) {
        cyl(-1.132, .408, z, .024, .136, zinc);
        box(-1.142, .337, z, .023, .114, .061, alloy);
      }
      for (const z of [5.89, 6.084]) line([-1.12, -.312, z], [-1.19, -.312, z], .016, zinc);
      line([-1.19, -.312, 5.89], [-1.19, -.312, 6.084], .017, zinc);
      line([-.876, .55, 5.05], [-.876, .55, 7.154], .019, zinc);
      line([-.876, .55, 7.154], [-1.1, .145, 7.154], .019, zinc);
      ladder(-2.05, 0, -.79, 5.04);
      for (const s of [-1, 1]) {
        const y = s * .657;
        line([-1.71, .28*s, -.39], [-1.71, .28*s, 4.88], .032, zinc, wet);
        // Two rubber-clad contact piles project beyond the boarding ladder.
        cyl(-2.126, y, 1.945, .095, 5.67, yellow, wet);
        for (let k = 0; k < 3; k++) {
          const z = -.271 + k * 1.226;
          cyl(-2.126, y, z, .143, 1.148, 0x293039, rubber);
          for (const dz of [-.518, .518]) cyl(-2.126, y, z + dz, .15, .049, 0x141d24, rubber);
        }
        for (const z of [.62, 2.32, 3.8]) {
          line([-.816, y, z], [-2.113, y, z], .065, yellow, wet);
          line([-1.174, y, z], [-2.1, y, z + .592], .038, yellow, wet);
          line([-1.71, y, z], [-1.71, .28*s, z], .034, zinc, wet);
        }
        line([-2.126, y, 4.74], [-1.761, y, 4.873], .095, yellow, wet);
        emit(new T.SphereGeometry(.096, 12, 8).translate(-2.126, y, 4.74), yellow, wet);
        line([-1.93, s * .447, 5.05], [-1.886, s * .442, 6.09], .032, yellow);
      }
      // Face the buoy outwards, tangent to the rail and clear of the G1 path.
      function buoy(r, tube, color, span = tau, turn = 0) {
        emit(new T.TorusGeometry(r, tube, 10, Math.ceil(48 * span / tau), span)
          .rotateZ(turn).rotateX(PI / 2).rotateZ(-PI * .75).translate(-1.5, 1.5, 5.61), color);
      }
      buoy(.316, .082, vermilion);
      for (let i = 0; i < 4; i++) buoy(.316, .086, ivory, .31, i * PI / 2 + .65);
      buoy(.424, .009, ivory);
      for (const d of [-.216, .216]) {
        line([-1.37 + d, 1.37 + d, 5.59], [-1.479 + d, 1.479 + d, 5.49], .024, zinc);
        line([-1.461 + d, 1.461 + d, 5.48], [-1.531 + d, 1.531 + d, 5.48], .024, zinc);
        line([-1.531 + d, 1.531 + d, 5.48], [-1.549 + d, 1.549 + d, 5.601], .024, zinc);
      }
      finish(landing);

      const yaw = joint(tower, 'WT-01 Nacelle');
      yaw.rotation.z = 2.39;
      yaw.position.z = 28;
      yaw.updateWorldMatrix(true, false);
      const tilt = .052, shaftZ = .23 - 2.29 * Math.tan(tilt);
      const axis = joint(yaw, 'WT-01 Drivetrain axis');
      axis.position.z = shaftZ;
      axis.rotation.y = -tilt;

      // Loft transverse Y/Z stations, varying the corner radius as the shell
      // transitions from a soft rectangle to a circular forward fairing.
      function fairing(rows, color, segments = 48) {
        const pts = [], ids = [];
        rows.forEach(([x, ry, rz, z, exponent = 1], i) => {
          const corner = t => Math.sign(t) * Math.abs(t) ** exponent;
          for (let j = 0; j < segments; j++) {
            const a = j * tau / segments;
            pts.push(x, ry * corner(Math.cos(a)), z + rz * corner(Math.sin(a)));
            if (i) {
              const u = i * segments + j, v = i * segments + (j + 1) % segments;
              ids.push(u - segments, v - segments, u, v - segments, v, u);
            }
          }
        });
        const g = new T.BufferGeometry();
        g.setAttribute('position', new T.Float32BufferAttribute(pts, 3));
        g.setIndex(ids);
        g.computeVertexNormals();
        emit(g, color);
      }
      function axle(x, z, r, length, color, sides = 28, y = 0) {
        emit(new T.CylinderGeometry(r, r, length, sides).rotateZ(-PI / 2).translate(x, y, z), color);
      }
      function boltCircle(x, z, r, count, color, size = .014) {
        for (let i = 0; i < count; i++) {
          const a = tau * (i + .5) / count;
          axle(x, z + r * Math.cos(a), size, .028, color, 6, r * Math.sin(a));
        }
      }
      // The underside stays on the yaw bearing even with the cowl lifted.
      fairing([
        [-2.41, .001, .001, -.42], [-2.37, .572, .077, -.42, .38],
        [-2.21, .744, .091, -.42, .3], [-1.94, .785, .095, -.417, .29],
        [-.54, .785, .076, -.39, .29], [.545, .782, .104, -.357, .29],
        [1.08, .694, .095, -.332, .32], [1.27, .554, .072, -.304, .34],
        [1.34, .001, .001, -.29]
      ], 0x256a74);
      finish(yaw);
      const cowl = joint(yaw, 'WT-01 Removable composite cowl');
      const coverSections = [
        [-2.514, .002, .002, .265], [-2.51, .594, .484, .265, .29],
        [-2.485, .681, .562, .268, .30], [-2.411, .765, .622, .27, .32],
        [-2.251, .833, .655, .273, .327], [-1.84, .865, .668, .279, .33],
        [.38, .865, .681, .29, .33], [.741, .849, .676, .286, .37],
        [.982, .801, .659, .265, .48], [1.193, .718, .616, .229, .65],
        [1.382, .61, .553, .197, .86], [1.488, .526, .508, .188],
        [1.514, .49, .49, .189], [1.52, .002, .002, .189]
      ];
      fairing(coverSections, enamel, 64);
      // Flush louvres at the rear, side intake and composite seam trim.
      const badge = document.createElement('canvas');
      badge.width = 512; badge.height = 128;
      const stencil = badge.getContext('2d');
      stencil.fillStyle = '#214956';
      stencil.textBaseline = 'middle';
      stencil.font = 'bold 86px Arial';
      stencil.fillText('WT–01', 155, 67);
      stencil.fillStyle = '#247b81';
      stencil.transform(1, 0, -.4, 1, 57, 0);
      for (let i = 0; i < 3; i++) stencil.fillRect(32*i, 27 + 12*i, 24, 75 - 12*i);
      const badgeMap = new T.CanvasTexture(badge);
      badgeMap.encoding = T.sRGBEncoding;
      badgeMap.anisotropy = 4;
      const marking = paint({ map:badgeMap, alphaTest:.48 });
      box(-2.52, 0, .262, .027, 1.092, .716, gasket);
      for (let i = 0; i < 11; i++) box(-2.547, 0, -.048 + .062 * i, .058, 1.038, .024, alloy, steel, 0, -.31);
      for (const side of [-1, 1]) {
        const y = .865 * side;
        emit(new T.PlaneGeometry(1.076, .269).rotateX(PI/2).rotateZ(side > 0 ? PI : 0)
          .translate(.055, side * .868, .345), 0xffffff, marking);
        box(-1.382, y, .326, .623, .019, .371, gasket);
        for (let i = 0; i < 6; i++) box(-1.382, y + side * .018, .18 + i * .057, .601, .042, .018, collar, steel, side * .28);
        box(-.589, y * .992, .024, 2.578, .018, .014, zinc);
        for (const x of [-1.766, -.89, .049, .641]) {
          box(x, y * .999, .056, .068, .018, .062, collar);
          box(x, y * 1.009, .046, .046, .015, .032, gasket);
        }
      }
      // Roof service hatch, grab rails, wind vane, cups and obstacle beacon.
      box(-.397, 0, .963, .944, .826, .04, zinc);
      box(-.397, 0, .992, .967, .85, .052, enamel);
      for (const s of [-1, 1]) {
        const y = .523 * s;
        for (const x of [-1.034, .182]) cyl(x, y, 1.016, .019, .175, zinc);
        line([-1.034, y, 1.1], [.182, y, 1.1], .019, alloy);
        cyl(-1.852, y, .94, .073, .079, gasket);
        cyl(-1.852, y, 1.383, .024, .858, alloy);
        cyl(-1.852, y, 1.841, .035, .124, zinc);
      }
      line([-2.11, -.523, 1.883], [-1.611, -.523, 1.883], .014, gasket);
      box(-2.069, -.523, 1.907, .145, .012, .129, zinc);
      for (let i = 0; i < 3; i++) {
        const a = i * tau / 3, x = .133 * Math.cos(a), y = .133 * Math.sin(a);
        line([-1.852, .523, 1.866], [-1.852 + x, .523 + y, 1.866], .009, gasket);
        emit(new T.SphereGeometry(.044, 10, 6).scale(1, .7, 1).rotateZ(a)
          .translate(-1.852 + x, .523 + y, 1.866), ink);
      }
      cyl(.51, 0, 1.016, .084, .114, gasket);
      cyl(.51, 0, 1.121, .069, .115, vermilion, light, .061);
      cowl.updateWorldMatrix(true, false);
      finish(cowl);

      // The fixed labyrinth seal spans the gap left by removing the cover.
      axle(1.371, 0, .426, .421, zinc);
      axle(1.513, 0, .47, .079, collar);
      axle(1.592, 0, .448, .113, gasket);
      finish(axis, true, true);
      const rotor = station.rotor = joint(axis, 'WT-01 Rotor');
      rotor.position.x = 2.29 / Math.cos(tilt);
      fairing([
        [-.68, .45, .45, 0], [-.642, .533, .533, 0], [-.55, .628, .628, 0],
        [-.369, .739, .739, 0], [-.106, .815, .815, 0], [.17, .821, .821, 0],
        [.434, .777, .777, 0], [.722, .694, .694, 0], [.997, .562, .562, 0],
        [1.219, .415, .415, 0], [1.385, .248, .248, 0], [1.458, .126, .126, 0],
        [1.482, .001, .001, 0]
      ], enamel);
      ring(.438, 0, 0, .774, .009, 0x82979e, steel, 0, PI / 2);
      // Span, chord, pitch, thickness ratio, aft sweep and circular-root blend.
      // +Y is the leading edge at the top of the clockwise rotor.
      const profiles = [
        [.977, .71, .44, 1, 0, 1], [1.26, .706, .44, 1, 0, 1],
        [1.57, .753, .43, .862, -.012, .77], [1.94, .914, .412, .63, -.034, .43],
        [2.26, 1.083, .4, .44, -.056, .17], [2.89, 1.273, .36, .303, -.094, .025],
        [3.68, 1.38, .32, .26, -.12, 0], [4.62, 1.373, .27, .222, -.124, 0],
        [5.6, 1.29, .23, .194, -.11, 0], [7.48, 1.118, .18, .17, -.07, 0],
        [9.4, .95, .135, .16, -.04, 0], [11.46, .762, .104, .144, -.065, 0],
        [13.33, .615, .074, .13, -.16, 0], [14.34, .513, .038, .115, -.29, 0],
        [15.26, .408, .026, .12, -.45, 0], [15.96, .252, 0, .15, -.61, 0],
        [16.09, .18, 0, .16, -.656, 0], [16.15, .012, 0, .19, -.69, 0]
      ];
      for (let i = 0; i < 3; i++) {
        const angle = i * tau / 3;
        for (const [z, h, base, tip, color] of [[.774,.29,.475,.393,enamel],[.932,.036,.394,.394,gasket],
          [.978,.058,.392,.371,collar],[1.036,.062,.371,.355,enamel]]) {
          emit(new T.CylinderGeometry(tip, base, h, 32).rotateX(PI / 2).translate(0, 0, z).rotateX(angle), color);
        }
        for (const [start, end, color] of [[0,12,enamel],[12,13,0xe6472c],[13,14,enamel],[14,17,0xe6472c]]) {
          const pts = [], idx = [], count = 28;
          for (let k = start; k <= end; k++) {
            const [r, w, pitch, thickness, sweep, root] = profiles[k];
            for (let j = 0; j < count; j++) {
              const a = j * tau / count, t = (1 - Math.cos(a)) * .5;
              const chord = w * (.4 + .1 * root - t);
              const foil = 5 * (.2969 * Math.sqrt(t) - .126 * t - .3516 * t*t + .2843 * t**3 - .1036 * t**4);
              const normal = w * thickness * (root * .5 * Math.sin(a) + (1-root) * Math.sign(Math.sin(a)) * foil);
              pts.push(normal * Math.cos(pitch) + chord * Math.sin(pitch) + (r-1) * .032,
                chord * Math.cos(pitch) - normal * Math.sin(pitch) + sweep, r);
              if (k > start) {
                const m = (k-start) * count + j, n = (k-start) * count + (j+1) % count;
                idx.push(m-count, m, n-count, n-count, m, n);
              }
            }
          }
          const g = new T.BufferGeometry();
          g.setAttribute('position', new T.Float32BufferAttribute(pts, 3));
          g.setIndex(idx);
          g.computeVertexNormals();
          emit(g.rotateX(angle), color);
        }
      }
      finish(rotor, false);

      // Build the inspection model once on demand. No hidden machinery is
      // submitted or allocated in ordinary navigation and mirror passes.
      let equipment, spindle, coupling;
      function installDrive() {
        equipment = joint(axis, 'WT-01 Main bearings • gearbox • generator');
        const cast = 0x43626a, machined = 0xc9d3d3, enamelBlue = 0x276286;
        // Bedplate, flanges and torque stays.
        for (const s of [-1, 1]) {
          const y = s * .457;
          box(-.512, y, -.345, 3.46, .059, .109, gasket);
          box(-.512, y, -.303, 3.46, .157, .036, zinc);
          box(-.512, y, -.398, 3.46, .146, .028, ink);
          for (let i = 0; i < 13; i++) cyl(-2.126 + .268 * i, y, -.273, .022, .027, collar, steel, .022, 6);
        }
        for (const x of [-1.97, -1.304, -.32, .46, .976]) box(x, 0, -.365, .185, .905, .117, zinc);
        for (const x of [.46, .976]) {
          box(x, 0, -.266, .256, .83, .079, cast);
          box(x, 0, -.153, .212, .531, .179, cast);
          axle(x, 0, .263, .22, cast);
          for (const s of [-1,1]) {
            axle(x + .112*s, 0, .227, .023, machined);
            axle(x + .13*s, 0, .174, .022, gasket);
            boltCircle(x+.125*s, 0, .206, 12, zinc, .012);
            box(x, s*.245, 0, .235, .113, .061, cast);
            for (const dx of [-.069, .069]) cyl(x + dx, s*.257, .046, .021, .042, machined, steel, .021, 6);
          }
          cyl(x, 0, .278, .023, .051, 0xb38140);
        }
        // Two-stage reducer and service covers. Offset high speed shaft.
        axle(-.121, 0, .372, .579, cast);
        axle(-.391, .134, .274, .493, cast);
        for (const x of [.169, -.393]) {
          axle(x, 0, .388, .041, zinc);
          boltCircle(x + (x > 0 ? .03 : -.03), 0, .351, 18, machined);
        }
        for (let k = 0; k < 6; k++) axle(.097 - .082*k, 0, .382, .016, 0x658086);
        axle(-.639, .134, .287, .039, alloy);
        boltCircle(-.665, .134, .253, 14, gasket);
        axle(-.666, .134, .188, .043, gasket);
        for (const s of [-1,1]) {
          box(-.159, s*.36, -.133, .332, .281, .089, cast);
          cyl(-.159, s*.448, -.231, .061, .162, gasket);
          cyl(-.159, s*.448, -.076, .045, .037, machined, steel, .045, 6);
        }
        box(-.344, 0, .401, .295, .209, .04, alloy);
        cyl(-.295, 0, .46, .04, .095, ink);
        cyl(-.295, 0, .521, .05, .043, 0xc38f42);
        // Spring brake and flexible, split coupling.
        box(-.753, 0, .345, .12, .209, .082, 0xb44226);
        box(-.752, .167, .316, .112, .147, .09, zinc);
        spindle = joint(equipment, 'WT-01 Low speed shaft');
        finish(equipment, true, true);
        axle(.7, 0, .139, 1.012, machined);
        axle(.24, 0, .19, .062, gasket);
        boltCircle(.279, 0, .164, 12, alloy, .015);
        finish(spindle, false);
        coupling = joint(equipment, 'WT-01 High speed shaft');
        coupling.position.z = .134;
        axle(-.919, 0, .064, .52, zinc);
        axle(-.75, 0, .201, .03, machined);
        axle(-.941, 0, .132, .128, 0xe9a522);
        for (const x of [-1.012, -.87]) {
          axle(x, 0, .142, .035, gasket);
          boltCircle(x + (x < -.9 ? -.025 : .025), 0, .109, 8, machined);
        }
        finish(coupling, false);
        axle(-1.638, .134, .316, .984, enamelBlue);
        for (let i = 0; i < 28; i++) {
          const a = i * tau/28;
          box(-1.62, Math.cos(a)*.332, .134 + Math.sin(a)*.332, .722, .049, .016, 0x437da0, steel, a);
        }
        for (const x of [-2.037, -1.212]) {
          axle(x, .134, .353, .052, 0x234861);
          boltCircle(x + (x < -1.5 ? -.03 : .03), .134, .321, 14, machined);
          box(x, 0, -.245, .151, .757, .123, enamelBlue);
          for (const s of [-1,1]) cyl(x, .341*s, -.175, .026, .052, alloy, steel, .026, 6);
        }
        axle(-2.155, .134, .298, .179, gasket);
        for (let j=-4; j<=4; j++) box(-2.251, 0, .134+j*.052, .017, .516-.012*j*j, .012, zinc);
        box(-1.632, 0, .53, .351, .28, .167, enamelBlue);
        box(-1.632, 0, .621, .365, .299, .031, alloy);
        for (const dy of [-.03, .03]) {
          rope([[-1.647+dy, -.129,.525],[-1.647+dy,-.398,.415],[-1.515+dy,-.469,-.068],
            [-.788,-.48,-.201+dy],[-.495,-.482,-.198+dy],[.043,-.288,-.249],[.012,-.168,-.413]], .018, coal);
          rope([[-.4+dy,.076,.376],[-.48+dy,.298,.237],[-.666+dy,.363,.081],[-.755+dy,.197,.312]], .009, 0xb48548);
        }
        finish(equipment, true, true);
      }
      station.setTurbineCutaway = yaw.userData.setCutaway = (enabled = true) => {
        if (enabled && !equipment) installDrive();
        cowl.visible = !enabled;
        if (equipment) equipment.visible = !!enabled;
      };
      return (t) => {
        rotor.rotation.x = .27 - .93 * t;
        if (equipment?.visible) {
          spindle.rotation.x = rotor.rotation.x;
          coupling.rotation.x = rotor.rotation.x * 18;
        }
      };
    }
    const turnRotor = turbine();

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
      if(impeller?.visible)impeller.rotation.x=t*6.7;
      turnRotor(t);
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
