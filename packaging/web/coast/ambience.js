// Maritime ambience: procedural Web Audio soundscape, circling seagulls, and
// night navigation lights. Self-contained overlay (no edits to core physics).
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);

  let ctx = null,
    T = null,
    cam = null;

  // Both the standalone viewer and the cloud viewer supply the scene directly.
  window.bindMaritimeAmbience = (options) => {
    ctx = options;
    T = options.T;
    // Wildlife keeps this transform even when its detailed skin is culled.
    whale = ctx.scene?.getObjectByName('Humpback');
    // Keep light counts stable. Adding four lights on first nightfall forces
    // every visible material to compile a second program on the same frame.
    if (ctx.scene && T?.SpotLight) ensureNightRig(T,ctx.scene);
  };

  // The menu reuses these buttons and their existing event handlers.
  const actions = $('actions');
  const audioBtn = document.createElement('button');
  audioBtn.id = 'ambienceAudio';
  audioBtn.title = '开启或静音海事环境音效（海浪、船机、水下气泡与鲸鸣）';
  audioBtn.setAttribute('aria-pressed', 'false');
  audioBtn.innerHTML =
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M11 5L6 9H2v6h4l5 4zM15.5 8.5a5 5 0 0 1 0 7M19 5a9 9 0 0 1 0 14"/></svg><span>音效</span>';

  const nightBtn = document.createElement('button');
  nightBtn.id = 'ambienceNight';
  nightBtn.title = '切换黄昏/夜航模式（开启航行灯与船头探照灯）';
  nightBtn.setAttribute('aria-pressed', 'false');
  nightBtn.innerHTML =
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg><span>夜航</span>';

  if (actions) {
    const openPanel = $('openPanel');
    actions.insertBefore(nightBtn, openPanel || null);
    actions.insertBefore(audioBtn, nightBtn);
  }

  // ---------- 1. Procedural Web Audio Soundscape ----------
  let ac = null,
    master = null,
    surfFilter = null,
    surfGain = null,
    engOsc = null,
    engSub = null,
    engGain = null,
    engFilter = null,
    whale = null,
    whaleGain = null,
    hydrophone = null,
    audioOn = false,
    audible = false,
    submerged = false,
    sonarAt = null,
    nextWhale = 0;
  const tones = new Set();
  const track = { ms: 0, x: 0, y: 0, z: 0, mode: null };

  function initAudio() {
    if (ac) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ac = new AC();
    master = ac.createGain();
    master.gain.value = 0;
    master.connect(ac.destination);
    whaleGain = ac.createGain();
    whaleGain.gain.value = 0;
    whaleGain.connect(master);

    // Pink-ish noise buffer for ocean surf
    const len = ac.sampleRate * 3;
    const buf = ac.createBuffer(1, len, ac.sampleRate);
    const ch = buf.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      b0 = 0.997 * b0 + w * 0.029;
      b1 = 0.985 * b1 + w * 0.032;
      b2 = 0.950 * b2 + w * 0.048;
      ch[i] = (b0 + b1 + b2) * 1.4;
    }
    const surf = ac.createBufferSource();
    surf.buffer = buf;
    surf.loop = true;
    surfFilter = ac.createBiquadFilter();
    surfFilter.type = 'lowpass';
    surfFilter.frequency.value = 480;
    surfGain = ac.createGain();
    surfGain.gain.value = 0;
    surf.connect(surfFilter).connect(surfGain).connect(master);
    surf.start();

    // Boat engine / waterjet rumble
    engOsc = ac.createOscillator();
    engOsc.type = 'sawtooth';
    engOsc.frequency.value = 44;
    engSub = ac.createOscillator();
    engSub.type = 'triangle';
    engSub.frequency.value = 22;
    engFilter = ac.createBiquadFilter();
    engFilter.type = 'lowpass';
    engFilter.frequency.value = 140;
    engGain = ac.createGain();
    engGain.gain.value = 0;
    engOsc.connect(engFilter);
    engSub.connect(engFilter);
    engFilter.connect(engGain).connect(master);
    engOsc.start();
    engSub.start();
  }

  function playTone(bus, start, end, level, attack, duration) {
    const now = ac.currentTime;
    const o = ac.createOscillator();
    const g = ac.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(start, now);
    o.frequency.exponentialRampToValueAtTime(end, now + duration);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(level, now + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    o.connect(g).connect(bus);
    tones.add(o);
    o.onended = () => { tones.delete(o); o.disconnect(); g.disconnect(); };
    o.start(now);
    o.stop(now + duration + .03);
  }

  function leaveWater() {
    if (!submerged) return;
    submerged = false;
    track.mode = null;
    hydrophone?.(0, 0, 100, false);
    for (const tone of tones) tone.stop();
    tones.clear();
  }

  function syncAudio() {
    const live = audioOn && !document.hidden && !ctx?.isPaused?.() && !document.body.classList.contains('paused');
    if (live === audible) return;
    audible = live;
    const t = ac.currentTime;
    master.gain.cancelScheduledValues(t);
    if (live) master.gain.setTargetAtTime(.55, t, .11);
    else {
      master.gain.setValueAtTime(0, t);
      leaveWater();
    }
  }
  document.addEventListener('visibilitychange', syncAudio);

  audioBtn.onclick = () => {
    initAudio();
    if (!ac) return;
    audioOn = !audioOn;
    if (audioOn && ac.state === 'suspended') ac.resume();
    audioBtn.classList.toggle('active', audioOn);
    audioBtn.setAttribute('aria-pressed', String(audioOn));
    syncAudio();
  };

  function listenBelow(nowMs, boat, spec, depth) {
    // G1 and the sightseeing sub have their own world fix. Orbiting them
    // should not produce a rush of water from the parked surface vessel.
    const fix = ctx.captain?.fix;
    const mode = fix ? (ctx.trips?.depthZ != null ? 'sub' : 'swim')
      : !ctx.freeView?.() && spec?.mode === 'uuv' ? 'auv' : 'free';
    const p = fix || cam.position;
    const dt = (nowMs - track.ms) * .001;
    let speed = 0;
    if (mode === 'auv') speed = Math.abs(boat?.u || 0);
    else if (track.mode === mode && dt > 0 && dt < .5) {
      speed = Math.hypot(p.x - track.x, p.y - track.y, p.z - track.z) / dt;
      if (speed > 8) speed = 0; // camera cut
    }
    track.ms = nowMs; track.mode = mode;
    track.x = p.x; track.y = p.y; track.z = p.z;
    submerged = true;
    const range = whale?.visible && whale.parent?.visible !== false ? cam.position.distanceTo(whale.position) : 100;
    hydrophone?.(depth, speed, range, true);
    const t = ac.currentTime;
    const wet = Math.min(1, depth * 1.6);
    whaleGain.gain.setTargetAtTime(wet * Math.max(0, 1 - range / 46), t, .14);
    if (range < 46 && t >= nextWhale) {
      playTone(whaleGain, 175, 108, .073, .35, 2.2);
      nextWhale = t + 15 + Math.random() * 11;
    }
    // One quiet acknowledgement per sustained vehicle dive. No ping loop
    // during free swimming, whale encounters or a pause/resume cycle.
    if (mode !== 'sub' && mode !== 'auv') sonarAt = null;
    else if (sonarAt === null) sonarAt = t + 2;
    else if (t >= sonarAt) {
      if (range >= 46 && depth > .35) playTone(master, 950, 886, .018, .023, .59);
      sonarAt = Infinity;
    }
  }

  function updateAudio(nowMs, boat, spec, underwater) {
    if (!ac || !audioOn) return;
    syncAudio();
    if (!audible) return;
    const t = ac.currentTime;
    const depth = underwater ? -cam.position.z : 0;
    if (underwater) {
      if (!hydrophone && ac.createStereoPanner && window.createHydrophone)
        hydrophone = window.createHydrophone(ac, master);
      listenBelow(nowMs, boat, spec, depth);
    } else {
      leaveWater();
      sonarAt = null;
    }
    const hs = Number($('hs')?.value || 0.55);
    const swash=ctx?.sand?.active ? ctx.sand.surf : null;
    const waveMod = swash !== null ? .047+.19*swash : 0.08 + Math.min(0.28, hs * 0.15) + 0.03 * Math.sin(nowMs * 0.0011);
    surfFilter.frequency.setTargetAtTime(underwater ? 180 : swash !== null ? 350+610*swash : 420 + hs * 260, t, 0.15);
    const wet = Math.min(1, depth * 1.6);
    surfGain.gain.setTargetAtTime(waveMod * (1 - wet * (hydrophone ? .96 : .55)), t, .15);

    const motor = !underwater && swash === null && boat && spec && spec.mode !== 'uuv' && spec.mode !== 'sailboat';
    const spd = motor ? Math.min(8, Math.abs(boat.u || 0)) : 0;
    engOsc.frequency.setTargetAtTime(38 + spd * 7.5, t, 0.12);
    engSub.frequency.setTargetAtTime(19 + spd * 3.75, t, 0.12);
    engFilter.frequency.setTargetAtTime(underwater ? 90 : 110 + spd * 28, t, 0.12);
    engGain.gain.setTargetAtTime(motor && spd > 0.15 ? Math.min(0.11, 0.015 + spd * 0.014) : 0, t, 0.12);
  }

  // ---------- 2. Circling Seagulls (Lighthouse & Above Whale) ----------
  const gulls = [];
  const gullCount = 12;
  let gullTime = 0, prevGullMs = 0, nearGulls, farGulls;

  // One indexed mesh per level of detail, in metres. X runs from tail to bill.
  function gullShape(THREE, fine) {
    const xyz = [], rgb = [], indices = [], wing = [];
    const tau = Math.PI * 2;
    const tint = (hex) => {
      const c = new THREE.Color(hex);
      return THREE.ColorManagement.legacyMode ? c.convertSRGBToLinear() : c;
    };
    const ivory = tint(0xd9dcd9), silver = tint(0x97a7b5), slate = tint(0x667889);
    const pearl = tint(0xd0d7da), ink = tint(0x222834), black = tint(0x0d1016);
    const amber = tint(0xf5ae27), red = tint(0xcf4724), pink = tint(0xc78269);
    const blend = (a, b, t) => a.clone().lerp(b, Math.max(0, Math.min(1, t)));
    let moving = 0;

    // The rings share vertices at the seam so computed normals are continuous.
    function loft(rings, sides, vertex, flip = false) {
      const base = xyz.length / 3;
      rings.forEach((row, i) => {
        for (let j = 0; j < sides; j++) {
          const a = tau * j / sides;
          const [x, y, z, color] = vertex(row, Math.cos(a), Math.sin(a));
          xyz.push(x, y, z);
          rgb.push(color.r, color.g, color.b);
          wing.push(moving);
          if (!i) continue;
          const l = base + (i-1) * sides;
          const u = l + j, v = l + (j+1) % sides;
          if (flip) indices.push(u, u+sides, v, v, u+sides, v+sides);
          else indices.push(u, v, u+sides, v, v+sides, u+sides);
        }
      });
    }
    // Insert a Catmull-Rom midpoint between anatomical sections in the close mesh.
    function soften(rows) {
      if (!fine) return rows;
      const result = [rows[0]];
      for (let i = 1; i < rows.length; ++i) {
        const p = rows[i-2] || rows[0], q = rows[i-1], r = rows[i], s = rows[i+1] || r;
        result.push(q.map((v,k) => typeof v === 'number'
          ? (9*(v+r[k])-p[k]-s[k])/16 : blend(v,r[k],.5)),r);
      }
      return result;
    }
    const axial = (rows, n) => loft(soften(rows), n, ([x, z, width, height, color], c, s) =>
      [x, width*c, z + height*s, color]);

    // Breast, nape and crown, with a soft boundary to the blue-grey mantle.
    const body = [
      [-.238, .008, 0, 0], [-.175,.005,.034,.029], [-.106,.002,.056,.052],
      [-.04,-.001,.068,.066], [.026,-.002,.068,.068], [.08,0,.059,.062],
      [.117,.008,.044,.049], [.144,.023,.037,.04], [.163,.032,.039,.041],
      [.185,.039,.044,.045], [.205,.042,.043,.044], [.224,.042,.036,.037],
      [.24,.039,.024,.025], [.252,.037,0,0]
    ];
    loft(fine ? soften(body) : body.filter((_, i) => ![1,3,6,8,10,12].includes(i)), fine ? 22 : 8,
      ([x,z,w,h], c, s) => {
        const mantle = Math.min((.098-x)*16, (x+.174)*18, (s-.23)*2.1);
        return [x, w*c, z+h*s, blend(blend(pearl, ivory, .91+s*.38), silver, mantle)];
      });
    axial([
      [.222,.042,.014,.014,amber], [.248,.042,.012,.012,amber],
      [.279,.041,.009,.009,amber], [.294,.039,.007,.009,amber],
      [.302,.036,.004,.007,amber], [.306,.031,0,0,amber]
    ], fine ? 12 : 5);
    if (fine) {
      axial([[.224,.031,.012,.008,amber], [.258,.03,.011,.006,amber],
        [.28,.029,.009,.006,red], [.29,.029,.007,.005,red], [.302,.031,0,0,amber]], 10);
      axial([[.236,.035,.014,.001,slate],[.26,.034,.0117,.0008,slate],
        [.282,.033,.009,.0007,slate],[.3,.033,0,0,slate]], 6);
      for (const side of [-1,1]) {
        // Nested rings form the orbital rim, iris, pupil and corneal highlight.
        loft([[.04,.0084,slate],[.043,.0078,amber],[.044,.0061,black],[.045,.0048,black],
          [.0456,.002,black],[.0457,0,black]], 16, ([y,r,col], c, s) =>
          [.206+r*c, side*(y-r*(.165*c+.21*s)), .051+r*s, col], side > 0);
        for (const [x,y,z,w,h,col] of [[.208,.045,.053,.0013,.0012,ivory],[.258,.0103,.046,.004,.0013,slate]]) {
          loft([[y,1],[y+.0008,0]], 9, ([d,r],c,s) =>
            [x+w*r*c, side*d, z+h*r*s, col], side > 0);
        }
        // The tarsi trail close against the underside of the white rump.
        loft([[-.225,.043,.002,.001],[-.216,.041,.012,.003],[-.192,.034,.006,.005],
          [-.152,.027,.006,.006],[-.111,.022,.01,.012]], 7, ([x,y,w,h],c,s) =>
          [x,side*y+w*c,-.021-.018*(x+.24)/.13+h*s,pink]);
        for (let toe=-1; toe<=1; ++toe) {
          loft([[0,0],[.25,.0021],[1,.0025]], 5, ([t,r],c,s) =>
            [-.235+.04*t+.005*toe*toe, side*(.043+toe*.013*(1-t)-.008*t)+r*c,-.022-.006*t+r*s,pink]);
        }
      }
    }

    const vane = fine ? [0,.32,.7,.88,.96,.99,1] : [0,.97,1];
    const fan = fine ? 12 : 4;
    for (let i = 0; i < fan; ++i) {
      const f = (2*i+1)/fan-1;
      loft(vane, fine ? 6 : 4, (t,c,s) => {
        const w = fine ? Math.sqrt(1-t**25) : (t<1 ? 1 : 0);
        return [-.129-t*(.185-.019*f*f), (.026+.057*t)*f + .107/fan*c*w,
          .009-.017*t+.012*f*f+.0038*s*w, blend(pearl,ivory,t-.24*c)];
      }, true);
    }

    // A cambered arm wing transitions into a swept fan at the carpal joint.
    const dihedral = (y) => .025+.071*Math.sin(4.75*y)-.027*Math.sin(8.75*y)-.105*Math.max(0,y-.39);
    const arm = [[.018,.082,-.147,.031],[.068,.083,-.131,.028],[.125,.075,-.121,.024],
      [.19,.068,-.105,.018],[.26,.077,-.089,.016],[.316,.091,-.085,.015],[.36,.095,-.095,.014]];
    function primary(t, r) {
      const x = (.095-.19*r)*(1-t) + t*(-.163-.054*r+.104*r*r) + .245*t*(1-t)*(1-r);
      const y = .36 + t*(.351-.258*r*r);
      return [x,y];
    }
    function featherTone(t,r,s) {
      const base = blend(silver,pearl,-s*1.4);
      const dark = blend(base,ink,(t-.34-.38*r)*5.6);
      return blend(dark,ivory, (t-.953+.092*r)*17);
    }
    moving = 1;
    for (const side of [-1,1]) {
      const stations = fine ? [...soften(arm),.14,.27,.39,.51] : [arm[0],arm[3],arm[6],.27,.49,.69,.88,1];
      loft(stations, fine ? 18 : 8, (row,c,s) => {
        const r = .5-.5*c;
        const t = typeof row === 'number' ? row : 0;
        let [x,y] = t ? primary(t,r) : [row[1]+r*(row[2]-row[1]),row[0]];
        // The distant contour includes the trailing feathers in the wing itself.
        if (!fine) x -= .036*r*r*(1-t)*Math.min(1,y*6);
        const thickness = t ? .014*(1-t*(fine ? 1.9 : .96)) : row[3];
        const z = dihedral(y) + thickness*(1.25-.86*r)*s - .013*r*r;
        const mantle = blend(featherTone(t,r,s),slate,.19*r+.065*c);
        const col = !fine && !t ? blend(mantle,ivory,(r-.82)*5) : mantle;
        return [x,side*y,z,col];
      }, side > 0);
      if (!fine) continue;
      // Overlapping secondaries, with pale scalloped trailing margins.
      for (let i=0; i<13; ++i) {
        const y0 = .034 + i*.0256;
        loft(vane, 6, (t,c,s) => {
          const w = Math.sqrt(1-t**23);
          const y = y0 + .058*t + .018*c*w;
          return [.031-t*(.176-.027*Math.sin(i*.19)),side*y,
            dihedral(y)-.012*t+.0032*s*w,blend(silver,ivory,(t-.78)*4.7-.12*c)];
        }, side > 0);
      }
      const outer = [.16,.36,.48,.63,.74,.8,.86,.91,.95,.98,.992,1];
      for (let i=0; i<10; ++i) {
        loft(outer, 8, (t,c,s) => {
          const w = Math.sqrt(1-t**25);
          const r = (i+.5+.64*c*w)/10;
          const [x,y] = primary(t,r);
          let col = featherTone(t,r,s);
          if (i<2 && t>.74 && t<.91) col = blend(col,ivory, (1.16-c*c)*(1-i*.38));
          return [x,side*y,dihedral(y)-.013*r*r+.0038*s*w,blend(col,slate,.13*c+.075)];
        }, side < 0);
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(xyz, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(rgb, 3));
    geometry.setAttribute('wing', new THREE.Float32BufferAttribute(wing, 1));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    return geometry;
  }

  function buildGulls(THREE, scene) {
    const material = new THREE.MeshPhongMaterial({ vertexColors: true, shininess: 7, specular: 0x050505 });
    // The wrist lags the shoulder on recovery. Rotate normals with the feathers.
    material.onBeforeCompile = (shader) => {
      shader.vertexShader = `
        attribute float wing;
        attribute vec3 stroke;
        mat2 hinge(float a) { float s=sin(a), c=cos(a); return mat2(c,s,-s,c); }
      ` + shader.vertexShader
        .replace('#include <beginnormal_vertex>', `
          #include <beginnormal_vertex>
          float side = sign(position.y);
          float reach = abs(position.y);
          float wrist = smoothstep(.255,.42,reach);
          if (wing>.5) objectNormal.yz = hinge(side*(stroke.x+wrist*stroke.y))*objectNormal.yz;
        `)
        .replace('#include <begin_vertex>', `
          #include <begin_vertex>
          if (wing>.5) {
            vec2 p=vec2(reach,position.z);
            vec2 joint=vec2(.36,.1), shoulder=vec2(.034,.028);
            p=mix(p,joint+hinge(stroke.y)*(p-joint),wrist);
            p=shoulder+hinge(stroke.x)*(p-shoulder);
            transformed.yz=vec2(p.x*side,p.y);
            transformed.x-=stroke.z*max(0.,reach-.28);
          }
        `);
    };
    function batch(fine) {
      const geometry = gullShape(THREE, fine);
      const stroke = new THREE.InstancedBufferAttribute(new Float32Array(gullCount*3), 3);
      geometry.setAttribute('stroke', stroke.setUsage(THREE.DynamicDrawUsage));
      const birds = new THREE.InstancedMesh(geometry, material, gullCount);
      birds.name = fine ? 'Gulls close' : 'Gulls distant';
      birds.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      birds.frustumCulled = false;
      scene.add(birds);
      return birds;
    }
    nearGulls = batch(true);
    farGulls = batch(false);
    for (let i=0; i<gullCount; i++) {
      const pose = new THREE.Object3D();
      pose.scale.setScalar(.91+(i%3)*.073);
      gulls.push({
        pose, close: false, whaleFlock: i>=5, phase: (i*1.73)%(Math.PI*2),
        radius: i>=5 ? 7+(i%4)*2.5 : 13+(i%5)*3.2,
        height: i>=5 ? 10.5+(i%4)*1.8 : 13+(i%4)*2.2,
        speed: .34+(i%4)*.06
      });
    }
  }

  function updateGulls(nowMs, underwater) {
    if (prevGullMs && !document.body.classList.contains('paused')) {
      gullTime += Math.min(.05, Math.max(0, (nowMs-prevGullMs)*.001));
    }
    prevGullMs = nowMs;
    nearGulls.visible = farGulls.visible = false;
    if (underwater) return;
    nearGulls.count = farGulls.count = 0;
    const t = gullTime;
    const wp = ctx?.scene?.getObjectByName('Humpback')?.userData?.pos;
    for (const g of gulls) {
      const { pose, phase, speed, radius } = g;
      const cx = g.whaleFlock && wp ? wp.x : -44;
      const cy = g.whaleFlock && wp ? wp.y : 46;
      const ang = t*speed+phase;
      const rise = t*.79+phase;
      const beat = t*(15.1+speed*4)+phase;
      const flap = T.MathUtils.smoothstep(Math.sin(.97*t+phase),.28,.86);
      const shoulder = .026*Math.sin(rise) + flap*(.51*Math.sin(beat)+.063);
      const wrist = -.085+.052*Math.cos(rise) + flap*(.36*Math.sin(beat-.98)-.055);
      const sweep = .16*flap*(.5+.5*Math.cos(beat));
      const roll = -Math.atan(speed*speed*radius/9.81)+.04*Math.sin(rise);
      pose.position.set(cx+radius*Math.cos(ang), cy+radius*Math.sin(ang),
        g.height+.79*Math.sin(rise)-.022*flap*Math.sin(beat));
      pose.rotation.set(roll, -.077*Math.cos(rise), ang+Math.PI*.5, 'ZYX');
      pose.updateMatrix();
      // Hysteresis avoids flickering between silhouettes as the camera heaves.
      g.close = cam && pose.position.distanceToSquared(cam.position) < (g.close ? 14*14 : 12*12);
      const birds = g.close ? nearGulls : farGulls;
      birds.setMatrixAt(birds.count, pose.matrix);
      birds.geometry.attributes.stroke.setXYZ(birds.count++, shoulder, wrist, sweep);
    }
    for (const birds of [nearGulls, farGulls]) {
      birds.visible = birds.count>0;
      birds.instanceMatrix.needsUpdate = true;
      birds.geometry.attributes.stroke.needsUpdate = true;
    }
  }

  // ---------- 3. Night / Dusk Navigation Mode ----------
  let night = false,
    rig = null;

  function ensureNightRig(THREE, scene) {
    if (rig) return rig;
    const spotTarget = new THREE.Object3D();
    scene.add(spotTarget);
    const searchlight = new THREE.SpotLight(0xdaf6ff, 0, 75, 0.42, 0.55, 1.2);
    searchlight.target = spotTarget;
    scene.add(searchlight);

    const portLight = new THREE.PointLight(0xff3c2e, 0, 14, 1.6);
    const stbdLight = new THREE.PointLight(0x28f09c, 0, 14, 1.6);
    const pierLight = new THREE.PointLight(0xffc978, 0, 36, 1.3);
    pierLight.position.set(25, -38, 6.2);
    scene.add(portLight, stbdLight, pierLight);

    rig = { searchlight, spotTarget, portLight, stbdLight, pierLight };
    return rig;
  }

  function applyNightState() {
    if (!ctx?.scene || !T) return;
    const scene = ctx.scene;
    ensureNightRig(T, scene);

    // The viewer computes fog and sunlight for every camera, including CAM-01.
    // Let it combine night mode with the current weather instead of restoring
    // a stale snapshot of the lights on the next toggle.
    document.body.classList.toggle('night-nav', night);
    ctx.syncWeather(false);
    rig.searchlight.intensity = night ? 4.2 : 0;
    rig.portLight.intensity = night ? 1.8 : 0;
    rig.stbdLight.intensity = night ? 1.8 : 0;
    rig.pierLight.intensity = night ? 2.6 : 0;
  }

  nightBtn.onclick = () => {
    night = !night;
    nightBtn.classList.toggle('active', night);
    nightBtn.setAttribute('aria-pressed', String(night));
    applyNightState();
  };

  function updateNightLights(boat, spec) {
    if (!night || !rig || !boat || spec?.mode === 'uuv') {
      if (rig && !night) return;
      if (rig) rig.searchlight.intensity = rig.portLight.intensity = rig.stbdLight.intensity = 0;
      return;
    }
    rig.searchlight.intensity = 4.2;
    rig.portLight.intensity = 1.8;
    rig.stbdLight.intensity = 1.8;
    const fx = Math.sin(boat.heading),
      fy = Math.cos(boat.heading);
    const rx = Math.cos(boat.heading),
      ry = -Math.sin(boat.heading);
    const bow = Math.min(3.5, (boat.length || 5) * 0.35);
    const beam = Math.min(1.4, (boat.length || 5) * 0.14);
    rig.searchlight.position.set(boat.east + fx * bow, boat.north + fy * bow, boat.z + 1.6);
    rig.spotTarget.position.set(boat.east + fx * 34, boat.north + fy * 34, Math.max(-0.5, boat.z - 0.8));
    rig.portLight.position.set(boat.east - rx * beam, boat.north - ry * beam, boat.z + 1.2);
    rig.stbdLight.position.set(boat.east + rx * beam, boat.north + ry * beam, boat.z + 1.2);
  }

  // ---------- 4. Story & New-Player Intro Card ----------
  const INTRO_KEY = 'mrs.story.dismissed';
  const storyCard = document.createElement('aside');
  storyCard.id = 'storyIntroCard';
  storyCard.setAttribute('aria-label', '航海日志与玩法引导');
  storyCard.style.cssText =
    'position:fixed;left:var(--edge,20px);top:calc(var(--bar,68px) + 16px);z-index:4;width:min(324px,calc(100vw - 32px));' +
    'padding:14px 16px;border-radius:14px;background:#071d2bed;border:1px solid #68efcf55;' +
    'box-shadow:0 10px 30px #01131e66;backdrop-filter:blur(16px);color:#eaf6f9;font:12.5px/1.6 "Microsoft YaHei UI",sans-serif;';
  storyCard.innerHTML =
    '<div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:8px;">' +
    '<b style="font-size:13.5px;color:#68efcf;letter-spacing:.3px;">📖 守塔人的航海日志</b>' +
    '<button id="storyClose" type="button" style="padding:2px 8px;border:1px solid #cdeeff33;border-radius:6px;background:transparent;color:#a8c8d4;font-size:11.5px;cursor:pointer;">知道了</button>' +
    '</div>' +
    '<p style="margin:0 0 8px;color:#cbe0e8;">老守塔人把这片试验海域的鱼群与秘宝封进了卡册，依次完成冒险可解锁深海传说卡：</p>' +
    '<ol style="margin:0;padding-left:18px;color:#d9edf2;display:grid;gap:4px;">' +
    '<li><b style="color:#ffcb69;">码头海钓</b>：<code>WASD</code> 走到绿灯浮桥旁按 <code>空格</code> 抛竿，钓起鱼类收入卡册（<code>B</code> 打开）。</li>' +
    '<li><b style="color:#ffcb69;">潜艇与寻宝</b>：按 <code>F</code> 登船或坐南端 <code>G1</code> 潜艇（<code>C</code> 切第一人称），按藏宝图捡齐 <code>3</code> 处闪光信物。</li>' +
    '<li><b style="color:#ffcb69;">风机决斗</b>：驾船去南侧<b>海上风机</b>，抓梯登顶 5 米平台与守塔员卡牌对战。</li>' +
    '<li><b style="color:#7ee3ff;">隐藏巨鲸</b>：赢下牌局后前往灯塔西侧深海，靠近座头鲸背脊解锁无闪光限定卡！</li>' +
    '</ol>';
  document.body.appendChild(storyCard);

  const storyBtn = document.createElement('button');
  storyBtn.id = 'ambienceStory';
  storyBtn.title = '查看航海日志与玩法引导';
  storyBtn.innerHTML =
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></svg><span>指南</span>';
  if (actions) actions.insertBefore(storyBtn, audioBtn);

  function setStoryVisible(show) {
    storyCard.hidden = !show;
    storyBtn.classList.toggle('active', show);
  }
  let storyDismissed = false;
  try {
    storyDismissed = localStorage.getItem(INTRO_KEY) === '1';
  } catch {}
  setStoryVisible(!storyDismissed);

  storyCard.querySelector('#storyClose').onclick = () => {
    setStoryVisible(false);
    try {
      localStorage.setItem(INTRO_KEY, '1');
    } catch {}
  };
  storyBtn.onclick = () => setStoryVisible(storyCard.hidden);

  function syncStoryVisibility() {
    const blocked =
      document.body.classList.contains('teamMode') ||
      document.body.classList.contains('clean') ||
      document.body.classList.contains('chart-open') ||
      document.body.classList.contains('instruments');
    if (blocked) storyCard.style.display = 'none';
    else storyCard.style.display = '';
  }
  new MutationObserver(() => {
    syncStoryVisibility();
    syncAudio(); // The render loop can be throttled immediately after a pause.
  }).observe(document.body, { attributes: true, attributeFilter: ['class'] });
  syncStoryVisibility();

  // ---------- hook into animation loop via createExplorer ----------
  const origExplorer = window.createExplorer;
  if (typeof origExplorer === 'function') {
    window.createExplorer = function (THREE, camera) {
      cam = camera;
      const exp = origExplorer.apply(this, arguments);
      const origUpdate = exp.update;
      exp.update = function (nowMs) {
        origUpdate.apply(this, arguments);
        if (!ctx?.scene || !T) return;
        if (!gulls.length) buildGulls(T, ctx.scene);
        const info = ctx.current();
        const underwater = cam ? cam.position.z < 0 : false;
        updateGulls(nowMs, underwater);
        updateAudio(nowMs, info?.boat, info?.spec, underwater);
        updateNightLights(info?.boat, info?.spec);
      };
      return exp;
    };
  }
})();
