// ENU metres. The survey vehicle's local X axis points forward.
(function (global) {
  'use strict';
  const PI = Math.PI,
    TAU = PI * 2,
    SURVEY_LENGTH = 2.8;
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
  // Habitat stays in world space. Reuse the same per-species buffers and
  // cull distant schools before any per-fish terrain and collision sampling.
  global.createShoals = function (T, env, scene) {
    let seed = 1977;
    const rand = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
    // Length, min/max group size, clearance over sand, orbit axes and angular speed.
    // These are fixed territories, not a timed emitter or a cloud following the vehicle.
    const traits=[
      [.33,2,3,1.48,1.68,.83,.23], [.28,2,4,1.78,1.89,.96,.28],
      [.52,1,2,2.12,2.56,.92,.31], [.37,2,3,1.62,1.78,1.12,.19],
      [.182,4,5,3.24,2.45,.89,.43],[.298,3,4,3.68,2.77,1.33,.4],
      [.48,1,2,.89,1.05,.61,.13], [.348,2,3,2.48,2.35,1.41,.28],
      [.264,2,3,1.15,1.32,.87,.185],[.55,1,3,5.4,3.2,.72,.36]
    ];
    const schools=[],capacity=traits.map(()=>0);
    function habitat(species,origin,a,side,pipe=false){
      const [size,min,max,level,rx,ry,speed]=traits[species];
      const n=min+Math.floor((max-min+1)*rand());
      schools.push({
        species,origin,c:Math.cos(a),s:Math.sin(a),side,pipe,size,rx,ry,
        height:level*(.92+.19*rand()),phase:rand()*TAU,
        rate:speed*(.87+.25*rand()),seed,n,members:null,reach:0
      });
      capacity[species]+=n;
    }
    const order=[4,1,2,0,5,7,3,6,8,9,5];
    for(let j=0;j<order.length;j++){
      const s=(j+.41+.18*rand())/order.length;
      const dir=env.route.getTangentAt(s);
      habitat(order[j],env.route.getPointAt(s),Math.atan2(dir.y,dir.x),j%2?1:-1,true);
    }
    function offshore(id,x,y,a,spacing=11){
      if(schools.some(q=>(x-q.origin.x)**2+(y-q.origin.y)**2<spacing**2))return;
      if(env.reefs.some(r=>(r.x-x)**2+(r.y-y)**2<(r.r+4.4)**2))return;
      if(env.islands?.some(r=>((x-r.x)/(r.rx+6))**2+((y-r.y)/(r.ry+6))**2<1))return;
      habitat(id,new T.Vector3(x,y,0),a,rand()<.5?1:-1);
    }
    if(env.reefs){
      // Harbour swimming lanes, the lee of the lighthouse and the wind foundation.
      for(const [x,y,id] of [[20,-38,7],[11,-29,1],[10,-48,9],[33,-35,4],[-44,17,8],
        [-64,43,6],[-45,65,3],[-32,-48,2],[18,-73,5]])offshore(id,x,y,.5,10);
      for(const [i,r] of env.reefs.entries()){
        for(let k=0;k<6;k++){
          const a=k*TAU/6+1.43*i,d=r.r+6.5;
          const n=schools.length;
          offshore([6,8,0,1][i%4],r.x+d*Math.cos(a),r.y+d*Math.sin(a),a+TAU/4);
          if(schools.length!==n)break;
        }
      }
      // Fixed, jittered open-water patches fill the gaps between those landmarks.
      // No terrain or body data is sampled while placing the sparse map.
      for(let y=-84;y<=84;y+=17)for(let x=-84;x<=84;x+=17){
        if(rand()<.14)continue;
        offshore([2,3,4,5,7,9][Math.floor(rand()*6)],x+rand()*8-4,y+rand()*8-4,rand()*TAU,13);
      }
    }
    function populate(school){
      seed=school.seed;
      const species=school.species,small=species===4;
      school.members=Array.from({length:school.n},()=>({
          along:(rand()+rand()-1)*1.48,
          across:(rand()-.5)*(small?.83:1.24),
          z:(rand()-.5)*(small?.59:.71),
          t:rand()*TAU,
          len:school.size*(.79+.42*rand()),
          evade:0,yaw:0,pitch:0
      }));
    }
    const batches=[];
    function batch(id){
      if(batches[id])return batches[id];
      const mesh=global.CoastalFish.school(T,id,env,capacity[id]);
      batches[id]=mesh;
      scene.add(mesh);
      return mesh;
    }
    const frustum=new T.Frustum(),vp=new T.Matrix4(),lastVP=new T.Matrix4();
    const region=new T.Box3(),body=new T.Sphere();
    let previousCamera=false,lastYaw,lastPitch,epoch=0;
    const item = new T.Object3D();
    const last = new T.Vector3();
    let lastTime = -1,
      lastScale = 0,
      lastLength = 0;
    function hide(){
      for(const mesh of batches)if(mesh)mesh.visible=false;
    }
    function update(time, dt, pose, scale, length = SURVEY_LENGTH, camera=null) {
      if(camera){
        if(camera.position.z>=0){hide();return;}
        camera.updateMatrixWorld();
        vp.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
        frustum.setFromProjectionMatrix(vp);
      }
      const hx = Math.cos(pose.yaw),
        hy = Math.sin(pose.yaw),
        slope = Math.tan(pose.pitch);
      const moved = Math.hypot(pose.east - last.x, pose.north - last.y, pose.z - last.z);
      const same=time===lastTime && scale===lastScale && length===lastLength &&
        !moved && lastYaw===pose.yaw && lastPitch===pose.pitch;
      if(same&&previousCamera===!!camera&&(!camera||lastVP.equals(vp))){
        for(const mesh of batches)if(mesh)mesh.visible=mesh.count>0;
        return;
      }
      if(!same)epoch++;
      previousCamera=!!camera;
      if(camera)lastVP.copy(vp);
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
      lastYaw=pose.yaw;lastPitch=pose.pitch;
      for(const mesh of batches)if(mesh)mesh.count=0;
      for (const school of schools) {
        const { origin, c, s, phase, rate, side, height, rx, ry, pipe } = school;
        const ex=camera?camera.position.x:pose.east, ey=camera?camera.position.y:pose.north;
        if ((origin.x - ex) ** 2 + (origin.y - ey) ** 2 > 18 ** 2) continue;
        const angle=phase+time*rate,off=pipe?1.41:0;
        if(camera){
          // Bound the current group, including body lengths and lateral evasion.
          const ax=rx*Math.sin(angle),ay=side*(off+ry*Math.cos(angle));
          const x=origin.x+c*ax-s*ay,y=origin.y+s*ax+c*ay;
          const r=2.68+Math.max(clearance+.82,school.reach);
          region.min.set(x-r,y-r,pipe?origin.z+height-1.86:-13);
          region.max.set(x+r,y+r,0);
          if(!frustum.intersectsBox(region))continue;
        }
        if(!pipe && !school.depthKnown){
          origin.z=env.seabedZ(origin.x,origin.y)+.51;
          school.depthKnown=true;
        }
        if(origin.z>-1.42)continue;
        if(!school.members)populate(school);
        // The FPV may see different fish. Never advance the avoidance solver
        // again when drawing the same simulation instant from a second eye.
        const reuse=school.epoch===epoch;
        const fresh=reset||school.seen===undefined||time-school.seen>dt+.001;
        school.seen = time;
        school.epoch=epoch;
        if(!reuse)school.reach=0;
        for (const f of school.members) {
          if(!reuse){
            const beat = time * 0.72 + f.t;
            const u = angle + 0.12 * Math.sin(beat);
            const x = rx * Math.sin(u) + f.along,
              y = side * (off + ry * Math.cos(u)) + f.across + 0.09 * Math.sin(beat * 0.83);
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
            const bottomGap=pipe?1.28:school.species===6?.62:.88;
            const floor = Math.max(env.seabedZ(px, py) + bottomGap,
              (env.livingReefs?.height(px,py)??-Infinity)+.33);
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
            const minZ=offset?Math.max(env.seabedZ(east,north)+bottomGap,
              (env.livingReefs?.height(east,north)??-Infinity)+.33):floor;
            f.shallow=minZ>-.63;
            const z = Math.min(-0.63, Math.max(pz,minZ));
            if (fresh) {
              f.yaw = Math.atan2(s, c) + Math.atan2(-side * ry * Math.sin(u), rx * Math.cos(u));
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
            school.reach=Math.max(school.reach,f.evade);
          }
          if(f.shallow)continue;
          if(camera){
            body.center.set(f.east,f.north,f.depth);
            body.radius=.76*f.len;
            if(!frustum.intersectsSphere(body))continue;
          }
          const mesh=batch(school.species);
          item.position.set(f.east,f.north,f.depth);
          item.rotation.set(0.12 * Math.sin(time * 2 + f.t), f.pitch, f.yaw, 'ZYX');
          item.scale.set(f.len, f.len, f.len * (1 + 0.12 * Math.sin(f.t)));
          item.updateMatrix();
          mesh.setMatrixAt(mesh.count++, item.matrix);
        }
      }
      for(const mesh of batches){
        if(!mesh)continue;
        mesh.visible=mesh.count>0;
        if(mesh.visible){
          mesh.instanceMatrix.updateRange.count=mesh.count*16;
          mesh.instanceMatrix.needsUpdate=true;
        }
      }
    }
    return {update,hide};
  };
})(window);
