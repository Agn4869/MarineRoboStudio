// Three recoverable glints. The chart and the 3D pass use these same ENU fixes.
(function (global) {
  'use strict';
  global.createSeaSparks = function (ctx) {
    const { T, scene, env, site, shore } = ctx;
    const live = [], pending = [], empty = [];
    const random = (lo, hi) => lo + (hi-lo)*Math.random();
    const distance = (a,b) => Math.hypot(a.x-b.x, a.y-b.y);
    let serial = 0, started = false, next = 0;

    // One transparent pass, occluded by buildings, hulls and terrain.
    const geometry = new T.BufferGeometry();
    const positions = new T.Float32BufferAttribute(new Float32Array(9), 3);
    geometry.setAttribute('position', positions.setUsage(T.DynamicDrawUsage));
    const uniforms = { time: { value: 0 }, haze: { value: 0 }, pixels: { value: 1 } };
    const glints = new T.Points(geometry, new T.ShaderMaterial({
      uniforms, depthWrite: false, transparent: true,
      vertexShader: `
        uniform float time, haze, pixels;
        varying float pulse, clarity;
        void main() {
          vec4 p = viewMatrix * vec4(position, 1.);
          float t = time*2.35 + dot(position.xy,vec2(.82,.37));
          pulse = pow(.5+.5*sin(t+.27*sin(t*.73)),3.);
          float mist = haze*length(p.xyz);
          clarity = exp(-mist*mist);
          gl_PointSize = pixels * (1.+.29*pulse)*clamp(12.+94./max(2.,-p.z),12.,42.);
          gl_Position = projectionMatrix * p;
        }`,
      fragmentShader: `
        varying float pulse, clarity;
        void main() {
          vec2 d = abs(gl_PointCoord*2.-1.);
          d.x *= 1.21;
          float star = d.x+d.y+9.*d.x*d.y;
          float rays = 1.-smoothstep(.68,1.,star);
          float core = 1.-smoothstep(.13,.61,star);
          float halo = exp(-6.6*dot(d,d))*(.51+.35*pulse);
          vec3 gold = mix(vec3(1.,.44,.025),vec3(1.,.94,.58),core);
          gl_FragColor = vec4(gold,clarity*min(1.,halo+rays*(.83+.17*pulse)));
          #include <encodings_fragment>
        }`
    }));
    glints.name = 'Treasure glints';
    glints.frustumCulled = false;
    glints.visible = false;
    glints.renderOrder = 14;
    scene.add(glints);

    function sample(kind) {
      if (kind === 'sea') return { x: random(-78,78), y: random(-72,71) };
      if (kind === 'pier') {
        if (Math.random()<.28) return { x: random(24,40), y: -38+random(-.32,.32) };
        const f = site.fingers[Math.floor(Math.random()*site.fingers.length)];
        return { x: random(f.tip+1.2,f.land-1.1), y: f.y };
      }
      const island = env.islands[Math.floor(Math.random()*env.islands.length)];
      const a = random(0,2*Math.PI), r = random(island.lighthouse ? .4 : .2,.51);
      return { x: island.x+island.rx*r*Math.cos(a), y: island.y+island.ry*r*Math.sin(a) };
    }
    function clearSea(x,y) {
      return env.seabedZ(x,y)<-2.6 &&
        Math.hypot(x-11,y+78)>9 &&
        !site.footprints.some(f=>Math.abs(x-f.x)<f.w+7 && Math.abs(y-f.y)<f.d+7) &&
        !env.reefs.some(r=>Math.hypot(x-r.x,y-r.y)<r.r+9) &&
        !env.islands.some(i=>Math.hypot(x-i.x,y-i.y)<Math.max(i.rx,i.ry)+8) &&
        !env.buoyCoords.some(b=>Math.hypot(x-b.x,y-b.y)<6);
    }
    function add(kind, actor, previous) {
      const wet = kind==='sea';
      const vessels = ctx.getDockedVessels();
      for (let i=0; i<54; i++) {
        const p = sample(kind), {x,y} = p;
        if (distance(p,actor)<5 || live.some(q=>distance(q,p)<21) ||
            (previous && distance(previous,p)<8)) continue;
        if (wet && !clearSea(x,y)) continue;
        if (shore.blocked(x,y) || ctx.trips?.blocked(x,y)) continue;
        if (vessels.some(v=>Math.hypot(x-v.east,y-v.north)<(wet ? v.length*.5+4 : v.beam*.5+.55))) continue;
        const z = shore.surface(x,y);
        if (!Number.isFinite(z) || (wet ? z>-.9 : z<.8)) continue;
        if (kind==='pier' && shore.deck(x,y)==null) continue;
        if (!wet && [[.3,0],[-.3,0],[0,.3],[0,-.3]].some(([dx,dy])=>
          shore.blocked(x+dx,y+dy) || Math.abs(shore.surface(x+dx,y+dy)-z)>.32)) continue;
        // A chart jump to a star must not snap to another side of an obstacle.
        if (ctx.captain.fix) {
          const landing = ctx.captain.landing(x,y);
          if (!landing || landing.wet!==wet || distance(landing,p)>.02) continue;
        }
        live.push({ x,y,z,wet,kind,id:++serial });
        return true;
      }
      return false;
    }

    function aboard(p,boat) {
      if (!p.wet) return false;
      const dx=p.x-boat.east, dy=p.y-boat.north;
      const s=Math.sin(boat.heading), c=Math.cos(boat.heading);
      return Math.abs(dx*s+dy*c)<boat.length*.5+.85 && Math.abs(dx*c-dy*s)<boat.beam*.5+1;
    }
    function update(t,dt,camera) {
      glints.visible = false;
      if (!env.harborMode || !ctx.fishDeck?.treasure || ctx.room?.atDesk) return null;
      const fix = ctx.captain.fix, boat = ctx.current().boat;
      const actor = fix || {x:boat.east,y:boat.north};
      if (!started) {
        started = true;
        for (const kind of ['island','pier','sea']) if (!add(kind,actor)) pending.push({kind});
        next = t+7;
      } else if (dt>0 && pending.length && t>=next) {
        const previous = pending[0];
        if (add(previous.kind,actor,previous.x==null ? null : previous)) pending.shift();
        next = t+random(52,82);
      }

      let reward = null;
      if (dt>0 && !site.crane?.active && (!ctx.trips?.active || (ctx.trips.depthZ!=null && ctx.trips.depthZ>-.3))) {
        const index = live.findIndex(p=>fix
          ? ((!!fix.swimming || ctx.trips?.depthZ!=null)===p.wet && distance(fix,p)<1.45 &&
             (!p.wet || ctx.trips?.depthZ!=null || fix.z>=ctx.waterAt(fix.x,fix.y).z-.30))
          : aboard(p,boat));
        if (index>=0) {
          reward = ctx.fishDeck.treasure();
          if (reward) {
            if (!pending.length) next = t+random(52,82);
            pending.push(live.splice(index,1)[0]);
          }
        }
      }
      glints.visible = live.length>0 && camera.position.z>=0;
      geometry.setDrawRange(0,live.length);
      uniforms.time.value = t;
      uniforms.haze.value = scene.fog?.density || 0;
      uniforms.pixels.value = Math.min(1.75,global.devicePixelRatio || 1);
      for (let j=0; j<live.length; j++) {
        const p = live[j];
        const base = p.wet ? ctx.waterAt(p.x,p.y).z : p.z;
        positions.setXYZ(j,p.x,p.y,base+.74+.095*Math.sin(2.24*t+p.id));
      }
      positions.needsUpdate = true;
      return reward;
    }
    return { update, get points() { return env.harborMode ? live : empty; } };
  };
})(window);
