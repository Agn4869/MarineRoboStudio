// Isolated location viewer. No mainland, wave controller or formation state is shared with the test harbour.
(async function(T){
  const id=s=>document.getElementById(s),buttons=[...id('places').children],q=new URLSearchParams(location.search);
  const place=['yujiahu','zuiwan','hongkong'].includes(q.get('place'))?q.get('place'):'rothesay';
  const pier=place==='rothesay',pond=place==='zuiwan',hk=place==='hongkong',lake=place==='yujiahu';
  for(const a of buttons)if(a.href.endsWith(place)){a.setAttribute('aria-current','true');document.title=a.textContent+' · MarineRoboStudio';}
  id('credits').innerHTML=hk?
    '尖沙咀天星码头 · 局部复原 · <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© OpenStreetMap contributors</a> · <a href="https://github.com/tilezen/joerd/blob/master/docs/attribution.md" target="_blank" rel="noopener">Mapzen</a>':lake?'岸线与道路 © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap contributors</a> · 湖滨局部复原':pier?
    'Rothesay · 外港浮桥按设计尺寸 · 港镇局部复原 · <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© OpenStreetMap contributors</a>':'华中科技大学 · 醉晚亭局部复原 · <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© OpenStreetMap contributors</a>';
  const renderer=new T.WebGLRenderer({antialias:true,powerPreference:'high-performance'});
  renderer.outputEncoding=T.sRGBEncoding;renderer.shadowMap.enabled=true;renderer.shadowMap.autoUpdate=false;renderer.shadowMap.type=T.PCFSoftShadowMap;
  const el=renderer.domElement; document.body.append(el);MarineRefit.init(T,renderer);
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(52,1,.06,4800),V=(...p)=>new T.Vector3(...p);
  camera.up.set(0,0,1);
  scene.background=new T.Color(0xc4d4d9);scene.fog=hk?new T.FogExp2(0xb5d0e2,.00051):new T.Fog(0xc4d6dc,lake?72:pond?39:64,lake?1490:pond?330:520);
  const sky=new T.TextureLoader().load('coast/kloofendal_48d.jpg');
  sky.encoding=T.sRGBEncoding;
  sky.wrapS=T.RepeatWrapping;
  const dome=new T.Mesh(new T.SphereGeometry(3100,45,32),new T.ShaderMaterial({
    side:T.BackSide,depthWrite:false,uniforms:{sky:{value:sky},sunHaze:{value:hk?.48:pond?.68:lake?.36:.23}},
    vertexShader:`varying vec3 dir;
    void main(){dir=position;gl_Position=projectionMatrix*viewMatrix*vec4(position+cameraPosition,1.);
      gl_Position.z=gl_Position.w*.999999;}`,
    fragmentShader:`uniform sampler2D sky;uniform float sunHaze;varying vec3 dir;
    void main(){
      vec3 d=normalize(dir);float z=clamp(d.z,0.,1.);
      vec2 uv=vec2(atan(d.y,d.x)*.159155+.245,.503+asin(z)*.31831);
      vec3 c=texture2D(sky,uv,(d.x<0.&&abs(d.y)<.015)?-9.:0.).rgb;
      c=mix(vec3(.62,.739,.815),pow(c,vec3(1.25,1.075,1.)),.21+.79*smoothstep(0.,.17,z));
      c=mix(c,mix(vec3(.70,.87,.92),vec3(.15,.48,.82),smoothstep(.08,.6,z)),sunHaze);
      gl_FragColor=vec4(c,1.);
      #include <encodings_fragment>
    }`}));
  dome.frustumCulled=false;dome.renderOrder=-90;scene.add(dome);
  const hemi=new T.HemisphereLight(0xe1eeff,0x756c63,pier?.67:pond?.51:.69);
  hemi.position.set(0,0,1);scene.add(hemi);
  const sun=new T.DirectionalLight(pier?0xffe1ba:0xffedce,hk?1.37:pier?1.19:pond?1.54:1.08);
  const keyLight=hk?V(-45,-91,78):pier?V(61,23,40):pond?V(59.6,33.85,54):V(-48,-52,73);
  sun.target.position.set(0,pier?12:0,0); sun.position.copy(sun.target.position).add(keyLight);
  const D=hk?85:pier?61:pond?41:44;
  keyLight.setLength(208);sun.position.copy(sun.target.position).add(keyLight);
  Object.assign(sun.shadow.camera,{top:D,left:-D,right:D,bottom:-D,near:.1,far:480});
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.mapSize.set(2048,2048);sun.shadow.bias=-.00023;sun.shadow.normalBias=.019;
  sun.castShadow=true;scene.add(sun,sun.target);
  let views=[],hook=null;
  const moving=[];
  const script=file=>new Promise((resolve,reject)=>{
    const a=document.createElement('script');a.onload=resolve;a.onerror=reject;a.src='coast/'+file+'.js?v=27r8';document.head.appendChild(a);
  });
  try{
    if(hk){
      await Promise.all(['hk-pier','hk-island','hk-front','hk-kowloon','hk-ferry','hk-terminus'].map(script));
      const [pierSet,ferry]=await Promise.all([window.buildHKPier(T,scene),window.buildHKFerry(T)]);
      window.buildHKTerminus(T,scene);
      // East and north coordinates of the land meet the pier's local deck axis.
      const h=.663,C=Math.cos(h),S=Math.sin(h);
      for(const build of [window.buildHKIsland,window.buildKowloon,window.buildHKFront]){
        const land=build(T,scene);
        land.rotation.z=h;land.position.set(-26*C+32*S,-26*S-32*C,0);
      }
      const boats=[ferry,ferry.clone(true),ferry.clone(true)];
      boats.forEach((o,i)=>{
        o.position.set(i===0?-27.3:27.3,-43.5,0);
        o.rotation.z=i===2?0:Math.PI/2;
        o.traverse(n=>{if(n.isMesh)n.userData.moving=true;});
        scene.add(o);moving.push(o);
      });
      const crossing=boats[2];
      const start=performance.now()*.001;
      hook=(camera,t)=>{
        for(let j=0;j<3;j++){
          const o=boats[j];
          o.position.z=.057*Math.sin(1.43*t+j*1.9);
          o.rotation.order='ZYX';o.rotation.x=.009*Math.cos(t*1.02+j);
          o.rotation.y=.0032*Math.sin(t*1.69+j);
        }
        // Keep the third ferry on a continuous offshore circuit. Its wake
        // is evaluated in hull coordinates, never across a scene cut.
        const a=(t-start)*.009- .174;
        crossing.position.x=503*Math.sin(a);crossing.position.y=-133-276*(1-Math.cos(a));
        crossing.rotation.z=Math.atan2(-276*Math.sin(a),503*Math.cos(a));
        uniforms.hkWake.value.set(crossing.position.x,crossing.position.y,Math.cos(crossing.rotation.z),Math.sin(crossing.rotation.z));
      };
      views=[
        {name:'尖沙咀',eye:[-118,-235,29.5],look:[15,-18,10.5],fov:30},
        {name:'天星小轮',eye:[3,-85,5.68],look:[-26.3,-45,4.54],fov:34},
        {name:'海旁钟楼',eye:[71,-44,6.14],look:[81,35,25.8],fov:39},
        {name:'中环天际线',eye:[-18,-80,6.1],look:[144,-1480,150],fov:31},
        {name:'维港全景',eye:[175,-216,111],look:[6,12,12],fov:42},
        ...pierSet.views.slice(1,3),
        {name:'巴士总站',eye:[-40,39,6.4],look:[-24,14,5.5],fov:47}];
    }else if(lake){
      await script(place);
      const s=await window.buildYujiahu(T,scene);views=s.views;hook=s.update?.bind(s);
    }else if(pier){
      const [port,creeler,ferry]=await Promise.all(['rothesay','creeler','clyde-ferry'].map(MarineRefit.load));
      scene.add(port);
      await script('daysailer');
      const sailing=window.createDaysailer(T,null,sky).group,craft=[];
      const moorings=[],strands=new T.LineBasicMaterial({vertexColors:true});
      function moor(a,b,sag,colour){
        const mid=a.clone().lerp(b,.5);mid.z-=sag;
        const points=new T.QuadraticBezierCurve3(a,mid,b).getPoints(7);
        const tint=new T.Color(colour).convertSRGBToLinear();
        for(let i=1;i<points.length;i++)moorings.push([points[i-1],tint],[points[i],tint]);
      }
      function float(model,x,y,angle,scale,paint){
        const node=model.clone(true);
        node.position.set(x,y,0);node.rotation.order='ZXY';node.rotation.z=angle;
        node.scale.setScalar(scale);
        if(paint)node.traverse(o=>{
          if(!o.isMesh)return;
          if(o.material.name==='HullPaint'){
            o.material=o.material.clone();o.material.color.set(paint).convertSRGBToLinear();
          }
        });
        scene.add(node);craft.push(node);moving.push(node);return node;
      }
      // Sea wall and ferry quay. Avoid repeating the same silhouette beside the floating berths.
      for(const [x,y,a,size,c] of [[-33.44,14,-Math.PI*.5,1,null],[17,57.86,Math.PI,.89,0x25587a],
        [-87,-18.61,0,.97,0x23423e],[18,-18.51,Math.PI,.89,0x265965]]){
        const hull=float(creeler,x,y,a,size,c);
        for(const s of [-1,1]){
          const abeam=y<0?-1:y>55?1:0;
          const end=abeam?V(x+6.55*s,y+abeam*2.86,2.55):V(x-3.2,y+6.3*s,2.56);
          moor(abeam?V(x+4.4*s,y+1.32*abeam,1.5):V(x-1.5,y+4.1*s,1.3),end,.52,0x97896b);
        }
      }
      // The 72 m double-ended car ferry lies outside the visitor marina.
      const liner=float(ferry,-16,91.75,0,1);
      for(const [j,sg,f,size] of [[0,1,1,1.16],[1,-1,-1,1.08],[2,-1,1,1.24],[2,1,-1,.95],[3,1,1,1.12],[5,-1,-1,1.31],[4,-1,-1,.987]]){
        const x=5.14*sg,y=9.5+j*8+1.91*f;
        float(sailing,x,y,sg<0?Math.PI:0,size);
        for(const end of [-1,1])moor(V(x+end*1.92*size,y-.66*f*size,.49*size),V(x+end*2.4*size,y-1.59*f,.65),.23,0xab9b7c);
      }
      for(const y of [23.8,28.1,49.5,54.3]){
        for(const x of [-105,-91,-84]){
          if(x===-91&&y===23.8)continue;
          float(sailing,x,y,x===-91?Math.PI:0,1.04+.32*Math.abs(Math.sin(x+y)));
        }
      }
      const geom=new T.BufferGeometry().setFromPoints(moorings.map(p=>p[0]));
      geom.setAttribute('color',new T.Float32BufferAttribute(moorings.flatMap(p=>p[1].toArray()),3));
      scene.add(new T.LineSegments(geom,strands));
      hook=(_,t)=>craft.forEach((o,i)=>{o.position.z=(o===liner?.009:.026)*Math.sin(t*1.49+i);o.rotation.x=(o===liner?.0013:i<4?.009:.017)*Math.sin(t+2*i);});
      views=[{"name":"渔港","eye":[-15,34,3.98],"look":[-33.42,11.7,3.33]},
        {"name":"布特号","eye":[66,121,6.9],"look":[-9,91,8.4]},
        {"name":"外港全景","eye":[24,50,13],"look":[-5,8,3.4]},
        {"name":"湾区","eye":[89,136,34],"look":[-26,44,3]},
        {"name":"维多利亚街","eye":[27,33,3.4],"look":[-5,-23,5.8]},
        {"name":"钟楼码头","eye":[26,18,3.7],"look":[-16,64,5.07]},
        {"name":"闸口","eye":[-81,57,4.2],"look":[-54,39,5.5]},
        {"name":"指廊","eye":[9,9.49,2.04],"look":[-4,9.72,0.97]}];
    }else{
      await Promise.all(['zuiwan','campus-courts','campus-garden','pond-botany'].map(script));
      const s=await window.buildZuiwan(T,scene);views=s.views;
      const garden=await window.addCampusGardenDetails(T,scene);
      views.push(garden?.view || {name:'名人园',eye:[-20.2,24.6,3.54],look:[-22.12,41.99,4.25]});
      views.push({name:'两塘环看',eye:[-101,-91,106],look:[-64,23,0],orbit:true});
      // Map elongated lotus beds as loosely overlapping colonies along the shore.
      const patches=s.patches.flatMap(p=>p.kind==='sedge'?[p]:[-1,1].map(dir=>({
        kind:'lotus',x:p.x+dir*p.r*.46,y:p.y+dir*.16,r:p.ry
      })));
      const plants=window.buildPondBotany(T,scene,patches);
      s.setPatchesEnabled(false);
      hook=(camera,t,dt)=>{s.update(camera,t);plants.update(camera,t,dt);};
    }
  }catch(e){id('loading').textContent='场景加载失败，请刷新重试';throw e;}
  scene.traverse(o=>{if(o.isMesh&&o!==dome&&!o.material?.transparent){o.castShadow=!o.userData.moving;o.receiveShadow=true;}});
  renderer.shadowMap.needsUpdate=true;
  // Reflected camera is rendered below the water, clipping submerged geometry.
  const mirror=new T.PerspectiveCamera(),normal=V(0,0,1);
  const rt=new T.WebGLRenderTarget(800,450,{depthBuffer:true});
  const uniforms={hkWake:{value:new T.Vector4(0,0,1,0)},shadeMap:{value:null},sunVP:{value:sun.shadow.matrix},greenPond:{value:pond?1:0},mirrorMap:{value:rt.texture},vp:{value:new T.Matrix4()},sec:{value:0},surface:{value:new T.Color(hk?0x095664:pier?0x122e38:pond?0x303d20:0x17382e).convertSRGBToLinear()},sunDirection:{value:keyLight.clone().normalize()},wind:{value:hk?.83:pier?.72:pond?.22:.385}};
  const mat=new T.ShaderMaterial({uniforms,defines:hk?{VICTORIA_HARBOUR:1}:{},
    vertexShader:`varying vec3 vP; void main(){vP=position;gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}`,
    fragmentShader:`
    #include <packing>
    uniform vec4 hkWake;
    uniform sampler2D shadeMap; uniform mat4 sunVP;uniform float greenPond;
    varying vec3 vP;uniform mat4 vp;uniform sampler2D mirrorMap;uniform float sec,wind;uniform vec3 surface,sunDirection;
    float hash(vec2 p){vec3 t=fract(p.xyx*.1031);t+=dot(t,t.yzx+33.33);return fract((t.x+t.y)*t.z);}
    float val(vec2 p){vec2 v=floor(p),u=fract(p);u=u*u*(3.-2.*u);
       return mix(mix(hash(v),hash(v+vec2(1,0)),u.x),mix(hash(v+vec2(0,1)),hash(v+1.),u.x),u.y);}
    float rip(vec2 p){float t=sec*(.46+.54*wind);p=mat2(.93,.37,-.37,.93)*p;
      vec2 f=p*vec2(1.6,4.1);
      return (.57*val(f+vec2(.5*t,t))+.31*val(f*2.15-vec2(.63*t,t))+.12*val(f*4.42+t));}
    // Read the cached terrain depth once per water pixel, especially beneath the stone discs.
    float shade(vec3 p){
      vec3 uv=(sunVP*vec4(p,1.)).xyz;
      if(uv.x<0.||uv.x>1.||uv.y<0.||uv.y>1.)return 1.;
      return step(uv.z-.0002,unpackRGBAToDepth(texture2D(shadeMap,uv.xy)));
    }
    void main(){
      vec3 V=normalize(cameraPosition-vP);float range=length(cameraPosition-vP);
      vec2 q=vP.xy;float w=rip(q);float direct=shade(vP);
      vec2 slope=(vec2(rip(q+vec2(.035,0)),rip(q+vec2(0,.035)))-w)*wind;
      float near=1.-smoothstep(26.,127.,range);slope*=(.19+.81*near)*mix(1.,.29+1.25*val(q*.37+sec*.056),greenPond);
      #ifdef VICTORIA_HARBOUR
        // World-scale chop disturbs the long reflections but attenuates
        // sub-pixel capillary ripples before they turn to salt and pepper.
        float t=sec*.83;
        vec2 swell=vec2(cos(dot(q,vec2(1.24,.64))+t),sin(dot(q,vec2(-.47,2.32))+t*1.68));
        float attenuation=1.-smoothstep(98.,420.,range);
        slope=slope*(.28+.57*near)+(.024*swell+.016*(val(q*.32+t*.21)-.5))*attenuation;
      #endif
      vec3 N=normalize(vec3(slope*.84,1.));
      vec4 uv=vp*vec4(vP,1.);vec2 p=uv.xy/uv.w*.5+.5;
      vec2 offset=vec2(slope.x*.24,slope.y*.44);
      #ifdef VICTORIA_HARBOUR
        offset*=vec2(.56,1.29);
      #endif
      offset*=smoothstep(0.,.06,min(min(p.x,1.-p.x),min(p.y,1.-p.y)));
      vec3 r=texture2D(mirrorMap,clamp(p+offset,.001,.999)).rgb;
      float F=mix(.182,.125,min(wind,1.))+.57*pow(1.-max(0.,dot(V,N)),2.55);
      vec3 base=surface*(.78+.43*w)*mix(.32,1.,direct);
      // Pond water appears warm olive in sunlight and deep cool green under the trees.
      F=mix(F,.17+.51*pow(1.-clamp(dot(V,N),0.,1.),2.6),greenPond);
      vec3 c=mix(base,r,F);
      c+=greenPond*direct*vec3(.011,.009,.002)*smoothstep(.26,.78,w);
      float sun=clamp(dot(reflect(-V,N),sunDirection),0.,1.);
      c+=direct*vec3(1.,.88,.65)*(pow(sun,260.)*.32+pow(sun,1690.)*1.61);
      c=mix(c,vec3(.58,.68,.73),smoothstep(530.,2500.,range)*.38);
      #ifdef VICTORIA_HARBOUR
        c=mix(c,base,.16+.17*smoothstep(60.,240.,range));
        vec2 d=q-hkWake.xy;
        float x=dot(d,hkWake.zw),y=abs(dot(d,vec2(-hkWake.w,hkWake.z)));
        if(x<20. && x>-158. && y<52.){
          float a=max(0.,15.-x),b=max(0.,-x-13.);
          float band=y-min(4.,.5*a)-.16*a;
          float churn=exp(-pow(abs(band+.8*w)/(.8+.024*a),2.))*smoothstep(-2.,3.,a);
          float wash=exp(-y*y/(10.+b*1.5))*smoothstep(-6.,-1.,-13.-x);
          float froth=smoothstep(.24,.84,w+.35*val(.73*q+sec*.32));
          c=mix(c,vec3(.76,.92,.93),min(.89,.76*churn+.85*wash)*froth*exp(-a*.021));
        }
      #endif
      gl_FragColor=vec4(c,1.);
      #include <encodings_fragment>
    }`});
  const water=new T.Mesh(new T.PlaneGeometry(...(pond?[640,640,24,24]:[5400,5400,48,48])),mat);scene.add(water);
  // Static meshes share the same world transforms in both camera passes.
  // Only the vessels move, and pond foliage is animated by vertex uniforms.
  scene.updateMatrixWorld(true);
  scene.matrixWorldAutoUpdate=false;
  // Three r149 does not cull individual instances. Keep the complete source
  // batches for shadow refreshes and the lake's camera-dependent vegetation.
  // The regular passes share one compact draw list, including reflected trees.
  const direct=new T.Frustum(),reflected=new T.Frustum(),viewProjection=new T.Matrix4();
  const sphere=new T.Sphere(),batches=[];
  const waterBounds=new T.Box3().setFromObject(water);
  scene.traverseVisible(o=>{
    if(!o.isInstancedMesh||o.userData.moving||!window.MarineViewBatch)return;
    const g=o.geometry,n=o.instanceMatrix.count;
    if(n<8||n*(g.index||g.attributes.position).count<9000)return;
    if(!g.boundingSphere)g.computeBoundingSphere();
    const bound=g.boundingSphere.clone();
    // The pond grass shader bends by at most 0.102 * 1.32 * local height.
    if(pond)bound.radius+=.14*(Math.abs(bound.center.z)+bound.radius);
    batches.push(new window.MarineViewBatch(T,o,bound));
  });
  for(const b of batches)b.source.parent.add(b.subset);
  function fullBatches(full){
    for(const {source,subset} of batches){
      source.visible=full;
      subset.visible=!full&&subset.count>0;
    }
  }
  // Vessel groups rotate around their waterline. Enclose the whole rigid
  // assembly, including lines flagged as uncullable in the sailing sim.
  const vessels=moving.map(node=>{
    new T.Box3().setFromObject(node).getBoundingSphere(sphere);
    return {node,radius:sphere.radius+sphere.center.distanceTo(node.position)+.5};
  });
  function positionVessels(shadow,reflection){
    for(const v of vessels){
      const {node,radius}=v;
      sphere.center.copy(node.position);sphere.radius=radius;
      v.onScreen=direct.intersectsSphere(sphere);
      node.visible=shadow||(reflection?reflected.intersectsSphere(sphere):v.onScreen);
      if(v.onScreen||node.visible)node.updateMatrixWorld();
    }
  }
  const target=V(),axis=V(),keys=new Set();
  const clip=new T.Plane(),C=new T.Vector4(),Q=new T.Vector4();
  let lens=pier?40:52,yaw=0,pitch=0,r=1,dirty=true,then=0,lastReflect=-1,orbit=false,coverage=D;
  const tour=id('tour'),cut=id('cut'),reduced=window.matchMedia?.('(prefers-reduced-motion: reduce)');
  const shotDuration=7500,fadeTime=380;
  let touring=false,view=0,shotTime=0,freeView=false,fade=0;
  let visited=false,chosen=false,visibleTime=0,lastVisible=null;
  // Start timing only after a successful draw. A trip through a hidden tab
  // or a slow model download must not earn an arrival by itself.
  function recordVisit(){
    if(visited||document.hidden)return;
    const now=performance.now();
    if(lastVisible!==null)visibleTime+=now-lastVisible;
    lastVisible=now;
    if(!chosen&&visibleTime<3000)return;
    visited=true;
    try{localStorage.setItem('marine.harbor.visit.'+place,'1');}catch{/* Storage may be disabled. */}
  }
  function shade(amount){
    if(amount===fade)return;
    fade=amount;
    cut.setAttribute('style','opacity:'+amount.toFixed(3));
  }
  function setTour(on){
    touring=on;
    tour.setAttribute('aria-pressed',String(on));
    id('tourLabel').textContent=on?'暂停':'导览';
    tour.title=on?'暂停导览，保留当前画面':'自动轮播本景区的机位';
    if(on){
      keys.clear();
      if(freeView||orbit)snap(view);
    }else shade(0);
  }
  function takeControl(){
    if(touring)setTour(false);
    orbit=false;
    freeView=true;
  }
  function snap(i){
    view=i;shotTime=0;freeView=false;camera.zoom=1;
    id('tourCount').textContent=String(i+1).padStart(2,'0')+' / '+String(views.length).padStart(2,'0');
    tour.setAttribute('style','--step:0');
    const p=views[i],d=V(...p.eye).sub(V(...p.look));target.set(...p.look);yaw=Math.atan2(d.y,d.x);r=d.length();pitch=Math.asin(d.z/r);dirty=true;
    lens=p.fov||(pier?40:52);
    camera.fov=lens+Math.max(0,.97-camera.aspect)*43;camera.updateProjectionMatrix();
    orbit=!!p.orbit&&!touring&&!reduced?.matches;
    [...id('views').children].forEach((b,j)=>b.setAttribute('aria-current',i===j?'true':'false'));
    const current=id('views').children[i];
    if(current.offsetLeft<id('views').scrollLeft||current.offsetLeft+current.clientWidth>id('views').scrollLeft+id('views').clientWidth)
      current.scrollIntoView({block:'nearest',inline:'nearest'});
    sun.target.position.copy(target);sun.position.copy(target).add(keyLight);
    renderer.shadowMap.needsUpdate=true;
  }
  // The eye stays at a preset position, even inside the pier or pavilion.
  // A small optical push only narrows the original frustum, so the idle draw
  // list and cached water reflection remain valid until the next cut.
  function advanceTour(elapsed){
    shotTime+=Math.min(elapsed,1000);
    if(shotTime>=shotDuration)snap((view+1)%views.length);
    const t=shotTime/shotDuration;
    tour.setAttribute('style','--step:'+t.toFixed(3));
    if(reduced?.matches){shade(0);return;}
    const edge=shotTime<fadeTime&&fade>0?shotTime:shotDuration-shotTime;
    // Skip the fade on very slow GPUs to avoid a prolonged dark frame.
    shade(elapsed>fadeTime/2?0:Math.max(0,1-edge/fadeTime));
    camera.zoom=1+.064*t*t*(3-2*t);
    camera.updateProjectionMatrix();
  }
  views.forEach((p,i)=>{
    const a=document.createElement('button');a.textContent=p.name;
    a.onclick=()=>{
      if(i!==view&&!document.hidden)chosen=true;
      setTour(false);snap(i);
    };
    id('views').appendChild(a);
  });
  tour.onclick=()=>setTour(!touring);
  setTour(q.get('tour')==='1');
  snap(q.get('view')==='tour'&&pond?views.length-1:Math.max(0,Math.min(views.length-1,Number(q.get('view'))|0)));
  function resize(){
    const w=innerWidth,h=innerHeight;renderer.setPixelRatio(Math.min(1.6,devicePixelRatio));renderer.setSize(w,h);camera.aspect=w/h;
    camera.fov=lens+Math.max(0,.97-camera.aspect)*43;camera.updateProjectionMatrix();
    const k=Math.min(.94,1520/w);rt.setSize(Math.round(w*k),Math.round(h*k));dirty=true;lastReflect=-1;
  }
  resize();addEventListener('resize',resize);
  id('clean').onclick=()=>{id('clean').textContent=document.body.classList.toggle('clean')?'恢复':'净景';};
  addEventListener('keydown',e=>{
    if(/^Key[WASDQE]$/.test(e.code))takeControl();
    keys.add(e.code);if(e.code==='KeyH'&&!e.repeat)id('clean').click();
  });
  addEventListener('keyup',e=>keys.delete(e.code));addEventListener('blur',()=>keys.clear());
  const fingers=new Map();
  el.onpointerdown=e=>{
    if(orbit)takeControl();
    el.setPointerCapture(e.pointerId);fingers.set(e.pointerId,[e.clientX,e.clientY]);
  };
  el.onlostpointercapture=e=>fingers.delete(e.pointerId);
  el.onpointermove=e=>{
    const p=fingers.get(e.pointerId);if(!p)return;const dx=e.clientX-p[0],dy=e.clientY-p[1];
    if(!dx&&!dy)return;
    takeControl();
    if(fingers.size>1){
      const a=[...fingers.values()].find(v=>v!==p);
      r*=Math.max(.5,Math.min(2,Math.hypot(a[0]-p[0],a[1]-p[1])/Math.max(1,Math.hypot(a[0]-e.clientX,a[1]-e.clientY))));
    }else{yaw-=dx*.005;pitch=Math.max(-1.42,Math.min(1.56,pitch+dy*.005));}
    p[0]=e.clientX;p[1]=e.clientY;dirty=true;
  };
  el.addEventListener('wheel',e=>{takeControl();e.preventDefault();r=Math.max(.65,Math.min(hk?2350:lake?1850:pond?255:175,r*Math.exp(e.deltaY*.001)));dirty=true;},{passive:false});
  const loading=id('loading'),held=key=>Number(keys.has(key));
  let frame=0,lastTick=0,lastInput=0,interval=16,slow=false,pending=false;
  function invalidate(){
    dirty=true;
    renderer.shadowMap.needsUpdate=true;
  }
  // The lake texture atlases and sky can finish after the initial draw.
  // Refresh the static reflection and alpha-tested shadows when they arrive.
  const manager=T.DefaultLoadingManager,done=manager.onLoad;
  manager.onLoad=function(){done?.call(this);invalidate();};
  el.addEventListener('webglcontextrestored',invalidate);
  function visibility(){
    cancelAnimationFrame(frame);
    lastTick=then=0;
    lastVisible=null;
    keys.clear();fingers.clear();
    if(!document.hidden){dirty=true;lastReflect=-1;frame=requestAnimationFrame(animate);}
  }
  document.addEventListener('visibilitychange',visibility);
  function animate(ms){
    if(document.hidden)return;
    frame=requestAnimationFrame(animate);
    // Sample RAF before the idle cap, otherwise our own throttle would
    // look like a slow GPU. Hysteresis filters first-load and GC stalls.
    const elapsed=ms-lastTick;
    if(lastTick&&elapsed<250)interval+=.085*(elapsed-interval);
    lastTick=ms;
    slow=interval>(slow?26:37);
    const ahead=held('KeyS')-held('KeyW'),side=held('KeyD')-held('KeyA'),up=held('KeyE')-held('KeyQ');
    if(ahead||side||up)orbit=false;
    const movingView=orbit||ahead||side||up;
    if(dirty||movingView)lastInput=ms;
    if(!pending&&ms-lastInput>450&&ms-then<1000/30-.75)return;
    if(touring&&then)advanceTour(ms-then);
    const changed=dirty||movingView;
    const dt=then?Math.min(.065,(ms-then)*.001):0;then=ms;
    if(orbit)yaw+=.048*dt;
    if(changed){
      const v=(held('ShiftLeft')||held('ShiftRight')?4:1)*dt*Math.max(2,.44*r),cx=Math.cos(yaw),cy=Math.sin(yaw);
      target.x+=v*(ahead*cx-side*cy);
      target.y+=v*(ahead*cy+side*cx);
      target.z=Math.max(-.5,Math.min(520,target.z+v*up));
      camera.position.set(cx*Math.cos(pitch),cy*Math.cos(pitch),Math.sin(pitch)).multiplyScalar(r).add(target);
      camera.position.z=Math.max(.26,camera.position.z);camera.lookAt(target);camera.updateMatrixWorld();
      dome.position.copy(camera.position);dome.updateMatrixWorld();
    }
    uniforms.sec.value=ms*.001;
    if(!lake||changed)hook?.(camera,ms*.001,dt);
    // Maintain detail at eye level and extend the cached shadows on overview shots.
    const span=hk?(r>160?190:r>105?123:85):r>105?141:r>52?83:D;
    if(span!==coverage){
      coverage=span;
      const shadow=sun.shadow.camera;
      Object.assign(shadow,{top:span,left:-span,right:span,bottom:-span});
      shadow.updateProjectionMatrix();renderer.shadowMap.needsUpdate=true;dirty=true;
    }
    if(pond){
      scene.fog.near=39+.65*r;
      scene.fog.far=342+1.09*r;
    }
    if(sun.target.position.distanceToSquared(target)>coverage*coverage*.3){
      sun.target.position.copy(target);sun.position.copy(target).add(keyLight);renderer.shadowMap.needsUpdate=true;dirty=true;
    }
    if(renderer.shadowMap.needsUpdate){
      sun.updateMatrixWorld();sun.target.updateMatrixWorld();
    }
    // The lake shoreline is static. Waves still sample the full-resolution
    // reflection each frame. Boats and wind-blown leaves need periodic updates.
    // Under load reuse the previous texture AND its projection between draws.
    const age=ms-lastReflect;
    const period=lake?Infinity:(pond?200:125)*(slow?2:1);
    const shadow=renderer.shadowMap.needsUpdate;
    if(changed){
      direct.setFromProjectionMatrix(viewProjection.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
      // The camera is roll-free. An upward view can pass a coarse box
      // test against the kilometre-wide plane even with no horizon in frame.
      water.visible=axis.set(0,-1,1).unproject(camera).z<=.01&&direct.intersectsBox(waterBounds);
      if(!water.visible)lastReflect=-1;
    }
    const refresh=water.visible&&(shadow||age>=period||(!changed&&pending)||
        (changed&&(!slow||age>=72||lastReflect<0)));
    if(refresh){
      mirror.copy(camera,false);mirror.position.z*=-1;
      mirror.zoom=.935;mirror.updateProjectionMatrix();
      axis.set(0,1,0).applyQuaternion(camera.quaternion);axis.z*=-1;mirror.up.copy(axis);
      mirror.lookAt(target.x,target.y,-target.z);mirror.updateMatrixWorld();
      // Oblique projection near-plane clipping keeps real pile reflections and cuts off submerged supports.
      const plane=clip.set(normal,.003).applyMatrix4(mirror.matrixWorldInverse);
      const P=mirror.projectionMatrix.elements;
      C.set(plane.normal.x,plane.normal.y,plane.normal.z,plane.constant);
      Q.set(Math.sign(C.x)/P[0],Math.sign(C.y)/P[5],-1,(1+P[10])/P[14]);
      C.multiplyScalar(2/C.dot(Q));P[2]=C.x;P[6]=C.y;P[10]=C.z+1;P[14]=C.w;
      uniforms.vp.value.multiplyMatrices(mirror.projectionMatrix,mirror.matrixWorldInverse);
      reflected.setFromProjectionMatrix(uniforms.vp.value);
    }
    const repack=changed||pending;
    if(repack)for(const b of batches)b.select(direct,water.visible?reflected:null);
    if(repack||shadow)fullBatches(shadow);
    positionVessels(shadow,refresh);
    if(refresh){
      water.visible=false;renderer.setRenderTarget(rt);renderer.render(scene,mirror);renderer.setRenderTarget(null);water.visible=true;
      uniforms.shadeMap.value=sun.shadow.map.texture;
      pending=false;lastReflect=ms;
      for(const v of vessels)v.node.visible=v.onScreen;
      if(shadow)fullBatches(false);
    }else pending=!!(changed&&water.visible);
    dirty=false;
    renderer.render(scene,camera);
    // When looking away from the water, the main draw refreshed the shadow.
    if(shadow&&!refresh)fullBatches(false);
    if(!loading.hidden){loading.hidden=true;tour.disabled=false;}
    recordVisit();
  }
  visibility();
})(THREE);
