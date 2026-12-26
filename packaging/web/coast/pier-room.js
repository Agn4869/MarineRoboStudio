// PIER 02. Route the existing simulation camera to a physical display in the
// workshop. Only one ocean pass is made. The room owns no vessel or physics.
(function (global) {
  'use strict';
  const $ = id => document.getElementById(id);
  const body = document.body;
  const doors = {
    front:{x:28.60,y:-38.90,exit:{x:28.89,y:-38.05,yaw:-2.31}},
    side:{x:23.76,y:-40.38,exit:{x:22.91,y:-40.38,yaw:0}}
  };
  const names = {surface:'海面巡航',subsea:'海底巡检',team:'多艇协同',encounter:'多艇避碰'};
  const keys=['surface','subsea','team'];
  const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));

  global.createPierRoom = function (T,renderer,actions) {
    let mode='harbor',lastCase='surface',outside='front',inside=false,interior,screen,down;
    const canvas=renderer.domElement;
    canvas.addEventListener('webglcontextrestored',()=>interior?.backdrop.drop());
    const roomUI=document.createElement('div');
    roomUI.id='pierRoom';
    roomUI.innerHTML=`
      <div id="roomBar">
        <button id="roomLeave" title="回到观察室门外">
          <svg viewBox="0 0 24 24"><path d="M10 4H4v16h6m6-13 5 5-5 5m5-5H9"/></svg>走出小屋<kbd>Esc</kbd>
        </button>
        <button id="roomExpand" title="放大当前仿真，操作载具和仪表">
          <svg viewBox="0 0 24 24"><path d="M4 10V4h6m4 0h6v6m0 4v6h-6m-4 0H4v-6"/></svg>全屏观察<kbd>F</kbd>
        </button>
      </div>
      <button id="roomRestore" title="回到 PIER 02 观察室（Esc）">
        <svg viewBox="0 0 24 24"><path d="m9 7-5 5 5 5M4 12h10c4 0 6 2 6 6"/></svg>返回观察室
      </button>`;
    body.appendChild(roomUI);
    const beam=new T.Raycaster(),ndc=new T.Vector2();
    const doorBoxes={
      front:new T.Box3(new T.Vector3(27.98,-39.08,1.81),new T.Vector3(29.19,-38.82,4.27)),
      side:new T.Box3(new T.Vector3(23.62,-41.08,1.8),new T.Vector3(23.93,-39.70,4.66))
    };
    function ray(e,camera){
      const rect=canvas.getBoundingClientRect();
      ndc.set(2*(e.clientX-rect.left)/rect.width-1,1-2*(e.clientY-rect.top)/rect.height);
      beam.setFromCamera(ndc,camera);
      return beam;
    }
    function setView(show){
      inside=mode!=='harbor' && show;
      down=null;
      canvas.classList.remove('room-target');
      body.classList.toggle('room-view',inside);
      if(mode!=='harbor')$('exploreView').textContent=inside?'自由镜头':'自由探索 · F';
      roomUI.hidden=mode==='harbor';
      $('roomBar').hidden=!inside;
      $('roomRestore').hidden=inside;
      if(inside){
        $('views').hidden=true;
        $('chooseView').setAttribute('aria-expanded','false');
        if(!interior)interior=buildInterior(T);
      }else if(screen){
        screen.dispose();screen=null;
        interior.backdrop.drop();
        interior.monitor.material.uniforms.video.value=null;
      }
    }
    function expand(){
      if(!inside)return;
      setView(false);
      canvas.focus();
    }
    function restore(){
      if(mode==='harbor')return;
      if($('exploreHint') && !$('exploreHint').hidden)$('homeView').click();
      setView(true);
    }
    function leave(){actions.change('harbor',outside);}
    $('roomLeave').onclick=leave;
    $('roomExpand').onclick=expand;
    $('roomRestore').onclick=restore;
    $('harbor').title='海上场站 · 自由探索';
    for(const id of ['surface','subsea','teamNav']){
      $(id).title='在 PIER 02 观察室查看'+$(id).textContent.trim();
    }
    function blocked(){
      return body.classList.contains('chart-open') || !$('hud').hidden ||
        $('suiteMenu')?.hidden===false || !$('views').hidden;
    }
    // Drag and wheel on the monitor still use the original orbit controls.
    canvas.addEventListener('pointerdown',e=>{
      down=inside&&e.button===0&&!blocked()?{x:e.clientX,y:e.clientY}:null;
    });
    function roomHit(e){
      return ray(e,interior.camera).intersectObjects([interior.selector,interior.monitor],false)[0];
    }
    canvas.addEventListener('pointermove',e=>{
      if(inside&&!down && e.pointerType!=='touch')
        canvas.classList.toggle('room-target',!!roomHit(e));
    });
    canvas.addEventListener('pointercancel',()=>down=null);
    canvas.addEventListener('pointerup',e=>{
      if(!down)return;
      const moved=Math.hypot(down.x-e.clientX,down.y-e.clientY);down=null;
      if(!inside||moved>=5||blocked())return;
      const hit=roomHit(e);
      if(!hit)return;
      if(hit.object===interior.monitor){expand();return;}
      const chosen=keys[clamp(Math.floor(hit.uv.x*keys.length),0,keys.length-1)];
      if(chosen!==mode)actions.change(chosen);
    });
    window.addEventListener('keydown',e=>{
      if(mode==='harbor'||blocked()||e.ctrlKey||e.metaKey||e.altKey||
        e.target.matches?.('input,select,textarea,[contenteditable=true]'))return;
      // Free camera and instrument drawers own Escape until they close.
      if(body.classList.contains('exploring')||(e.code==='Escape' && body.classList.contains('instruments')))return;
      if(inside && (e.code==='KeyF'||e.code==='Escape')){
        e.preventDefault();e.stopImmediatePropagation();
        if(!e.repeat)(e.code==='KeyF'?expand:leave)();
      }else if(!inside && e.code==='Escape' && $('exploreHint').hidden && !body.classList.contains('clean')){
        e.preventDefault();e.stopImmediatePropagation();
        if(!e.repeat)restore();
      }
    },true);

    // Copy the sRGB back buffer like CAM-01. This avoids compiling a second
    // family of linear render-target shaders for the entire coast.
    function render(scene,camera,t,data){
      const dpr=renderer.getPixelRatio(),aspect=interior.aspect;
      const width=Math.min(innerWidth,Math.round(innerHeight*aspect),Math.ceil(1920/dpr));
      const w=Math.max(1,Math.round(width*.78)),h=Math.max(1,Math.round(w/aspect));
      const fw=Math.max(1,Math.floor(w*dpr)),fh=Math.max(1,Math.floor(h*dpr));
      if(!screen||screen.image.width!==fw||screen.image.height!==fh){
        screen?.dispose();
        screen=new T.FramebufferTexture(fw,fh,T.RGBAFormat);
        screen.minFilter=screen.magFilter=T.LinearFilter;
        interior.monitor.material.uniforms.video.value=screen;
      }
      renderer.setScissorTest(true);
      renderer.setViewport(0,0,w,h);
      renderer.setScissor(0,0,w,h);
      renderer.render(scene,camera);
      renderer.copyFramebufferToTexture(ndc.set(0,0),screen);
      renderer.setScissorTest(false);
      renderer.setViewport(0,0,innerWidth,innerHeight);
      interior.frame(t,mode,data);
      interior.render(renderer);
    }
    return {
      get visible(){return inside;},
      get aspect(){return inside ? interior.aspect : innerWidth/innerHeight;},
      get outside(){return doors[outside].exit;},
      get atDesk(){return mode!=='harbor';},
      sameCase(next){return mode===next || (mode==='team'&&next==='encounter') || (mode==='encounter'&&next==='team');},
      select(next,focused=false){
        mode=Object.hasOwn(names,next)?next:next==='harbor'?'harbor':'surface';
        if(mode!=='harbor')lastCase=mode;
        setView(!focused);
      },
      door(p){
        if(p.z<1.55 || p.z>2.25)return null;
        if(p.y> -38.94 && Math.hypot(p.x-doors.front.x,p.y-doors.front.y)<2.18)return 'front';
        if(p.x<23.87 && Math.hypot(p.x-doors.side.x,p.y-doors.side.y)<1.62)return 'side';
        return null;
      },
      hit(e,camera,door){return ray(e,camera).ray.intersectsBox(doorBoxes[door]);},
      enter(door){
        outside=door;
        actions.change(lastCase);
      },
      operator(robot,t){
        if(!inside){robot.root.visible=false;return;}
        if(robot.root.parent!==interior.scene)interior.scene.add(robot.root);
        interior.operator(robot,t);
      },
      render
    };
  };

  // The observer camera is fixed. Capture its opaque room once in the
  // existing sRGB back buffer, at the actual drawing-buffer size and with
  // the renderer's original antialiasing. Copying GPU-to-GPU works on
  // WebGL 1 too, with no CPU readback, depth texture or second colour space.
  function staticRoom(T,scene,camera,live){
    const fixed=[],depth=[];
    const saved={value:null},origin=new T.Vector2();
    const image=new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({
      uniforms:{saved},depthTest:false,depthWrite:false,blending:T.NoBlending,
      vertexShader:'varying vec2 tex; void main(){tex=uv;gl_Position=vec4(position.xy,0.,1.);}',
      fragmentShader:'varying vec2 tex;uniform sampler2D saved;void main(){gl_FragColor=texture2D(saved,tex);}'
    }));
    let dirty=true,active=false;
    function register(root){
      // Register the initial room and the late Blender furniture separately.
      // The G1 rig may enter or leave at any time and is never static.
      root.traverse(o=>{
        if(!o.isMesh||live.includes(o))return;
        const m=o.material;
        if(Array.isArray(m)||m.transparent||!m.depthWrite){live.push(o);return;}
        depth[m.side]??=new T.MeshBasicMaterial({colorWrite:false,side:m.side});
        fixed.push([o,m,o.renderOrder]);
      });
      dirty=true;
    }
    register(scene);
    image.frustumCulled=false;image.visible=false;image.renderOrder=-1001;
    scene.add(image);
    function setCached(on){
      // Reproduce the original per-sample depth in the default framebuffer.
      // The operator, switch panel and live screens still occlude each other
      // and the desk correctly, including along antialiased silhouettes.
      image.visible=active=on;
      for(const [o,m,order] of fixed){
        o.material=on?depth[m.side]:m;
        o.renderOrder=on?-1000:order;
      }
    }
    function drop(){
      if(active)setCached(false);
      saved.value?.dispose();saved.value=null;
      dirty=true;
    }
    function render(renderer,actor){
      const {width:w,height:h}=renderer.domElement;
      if(!w||!h||Math.max(w,h)>renderer.capabilities.maxTextureSize){
        if(saved.value)drop();
        renderer.render(scene,camera);
        return;
      }
      if(saved.value?.image.width!==w||saved.value.image.height!==h){
        drop();
        const tex=saved.value=new T.FramebufferTexture(w,h,T.RGBAFormat);
        tex.minFilter=tex.magFilter=T.NearestFilter;
      }
      if(dirty){
        if(active)setCached(false);
        const hidden=live.filter(o=>o.visible);
        if(actor?.parent===scene&&actor.visible)hidden.push(actor);
        for(const o of hidden)o.visible=false;
        try{
          renderer.render(scene,camera);
          renderer.copyFramebufferToTexture(origin,saved.value);
          setCached(true);dirty=false;
        }finally{
          for(const o of hidden)o.visible=true;
        }
      }
      renderer.render(scene,camera);
    }
    return {drop,register,render,invalidate(){dirty=true;}};
  }

  function buildInterior(T){
    const scene=new T.Scene(), camera=new T.PerspectiveCamera(44,1,.035,18);
    camera.up.set(0,0,1);
    scene.background=new T.Color(0x101e26);
    const aspect=1.94,sw=3.26,sh=sw/aspect,sz=1.82;
    // Folded steel cabinetry, extruded reveals and console keys share two
    // vertex-colour batches. Screen faces and the G1 joints remain separate.
    const steel={p:[],n:[],c:[]},lit={p:[],n:[],c:[]};
    const ink=0x101d24,trim=0x506471,aluminium=0x98a7ac,black=0x081217;
    const mint=0x68f9d4,gold=0xffbc60,warm=0xffefc7;
    const unit=new T.BoxGeometry(1,1,1).toNonIndexed();
    const tube=new T.CylinderGeometry(.5,.5,1,16).toNonIndexed();
    const point=new T.Vector3(),n=new T.Vector3(),rot=new T.Euler(),tint=new T.Color();
    function part(g,x,y,z,w,d,h,color,glow=false,rx=0,rz=0,bevel=0){
      const buf=glow?lit:steel;
      tint.setHex(color);
      if(T.ColorManagement.legacyMode)tint.convertSRGBToLinear();
      rot.set(rx,0,rz,'ZXY');
      for(let i=0;i<g.attributes.position.count;i++){
        point.fromBufferAttribute(g.attributes.position,i);
        n.fromBufferAttribute(g.attributes.normal,i);
        if(bevel){
          const a=Math.min(bevel,.46*Math.min(w,d,h));
          const dx=Math.abs(point.x)>.49,dy=Math.abs(point.y)>.49,dz=Math.abs(point.z)>.49;
          n.set(dx?Math.sign(point.x):0,dy?Math.sign(point.y):0,dz?Math.sign(point.z):0).normalize();
          point.set(Math.sign(point.x)*(w*.5-a),Math.sign(point.y)*(d*.5-a),Math.sign(point.z)*(h*.5-a)).addScaledVector(n,a);
        }else{
          point.set(point.x*w,point.y*d,point.z*h);
          n.set(n.x/w,n.y/d,n.z/h).normalize();
        }
        point.applyEuler(rot);n.applyEuler(rot);
        const ao=glow ? 1 : .82+.14*n.z+.09*clamp(point.z/Math.max(.004,h),-.5,.5);
        buf.p.push(x+point.x,y+point.y,z+point.z);
        buf.n.push(n.x,n.y,n.z);
        buf.c.push(tint.r*ao,tint.g*ao,tint.b*ao);
      }
    }
    const box=(...a)=>part(unit,...a),knob=(...a)=>part(tube,...a);
    // Small bevels catch the long overhead lights. A 3x3 box has two edge
    // strips and one flat section per axis; the central face stays planar.
    const cover=new T.BoxGeometry(1,1,1,3,3,3).toNonIndexed();
    const pi=Math.PI,half=pi/2;
    const shell=(x,y,z,w,d,h,r,color,rx=0,rz=0)=>part(cover,x,y,z,w,d,h,color,false,rx,rz,r);
    // The key bank uses one shared, bottomless moulding. Recessed edges
    // never face the camera, so only 18 triangles are needed per cap.
    function keyMould(){
      const p=[],verts=[];
      for(const [r,z] of [[.5,-.5],[.485,.28],[.413,.5]]){
        for(const [s,k] of [[1,-1],[1,1],[-1,1],[-1,-1]])
          verts.push([s*r,k*r,z]);
      }
      function face(a,b,c){p.push(...verts[a],...verts[b],...verts[c]);}
      for(let j=0;j<8;j++){
        const k=j%4===3?j-3:j+1;
        face(j,k,k+4);face(j,k+4,j+4);
      }
      face(8,9,10);face(8,10,11);
      const g=new T.BufferGeometry();
      g.setAttribute('position',new T.Float32BufferAttribute(p,3));
      g.computeVertexNormals();return g;
    }
    const cap=keyMould();
    // All cables, clips and bent grab handles have continuous swept sections.
    function wire(arr,r,color,segments=16,sides=7){
      const path=new T.CatmullRomCurve3(arr.map(a=>new T.Vector3(...a)));
      const tube=new T.TubeGeometry(path,segments,r,sides);
      const g=tube.toNonIndexed();
      part(g,0,0,0,1,1,1,color);
      g.dispose();tube.dispose();
    }
    function ring(x,y,z,major,r,col,rx=0){
      const torus=new T.TorusGeometry(major,r,5,24);
      const g=torus.toNonIndexed();
      part(g,x,y,z,1,1,1,col,false,rx);
      g.dispose();torus.dispose();
    }

    // One mipmapped atlas for fixed legends, key caps, labels and stationery.
    // Live data stays on the independent canvas repeaters.
    const atlas=document.createElement('canvas'),ink2=atlas.getContext('2d');
    atlas.width=atlas.height=1024;
    const decals={p:[],uv:[]};
    let ax=2,ay=2,row=0;
    function print(x,y,z,w,h,rx,rz,W,H,paint){
      if(ax+W>1022){ax=2;ay+=row+5;row=0;}
      ink2.save();ink2.translate(ax,ay);paint(ink2,W,H);ink2.restore();
      rot.set(rx,0,rz,'ZXY');
      for(const i of [0,1,2,2,3,0]){
        const u=+(i===1||i===2),v=+(i>=2);
        point.set((u-.5)*w,(v-.5)*h,0).applyEuler(rot);
        decals.p.push(x+point.x,y+point.y,z+point.z);
        decals.uv.push((ax+.5+(W-1)*u)/1024,1-(ay+.5+(H-1)*(1-v))/1024);
      }
      ax+=W+5;row=Math.max(row,H);
    }
    function mark(x,y,z,w,h,rx,text,color='#c4cdd0',rz=0){
      print(x,y,z,w,h,rx,rz,Math.ceil(18*w/h),20,(c,W,H)=>{
        c.font='bold 17px Consolas,monospace';c.fillStyle=color;
        c.textAlign='center';c.textBaseline='middle';c.fillText(text,W/2,H/2,W);
      });
    }
    function finishPrint(){
      const map=new T.CanvasTexture(atlas);
      map.encoding=T.sRGBEncoding;map.anisotropy=4;
      const geo=new T.BufferGeometry();
      geo.setAttribute('position',new T.Float32BufferAttribute(decals.p,3));
      geo.setAttribute('uv',new T.Float32BufferAttribute(decals.uv,2));
      const mat=new T.MeshBasicMaterial({map,alphaTest:.09,transparent:true,depthWrite:false});
      scene.add(new T.Mesh(geo,mat));
    }
    function batch(b,mat){
      const geo=new T.BufferGeometry();
      for(const [k,a] of [['position',b.p],['normal',b.n],['color',b.c]])
        geo.setAttribute(k,new T.Float32BufferAttribute(a,3));
      scene.add(new T.Mesh(geo,mat));
    }
    function plane(x,y,z,w,h,mat,rx=Math.PI/2,rz=0){
      const o=new T.Mesh(new T.PlaneGeometry(w,h),mat);
      o.position.set(x,y,z);o.rotation.set(rx,0,rz,'ZXY');scene.add(o);
      return o;
    }
    function display(x,y,z,w,h,W,H,angle=0,tilt=Math.PI/2){
      const c=document.createElement('canvas');
      c.width=W;c.height=H;
      const tex=new T.CanvasTexture(c);
      tex.encoding=T.sRGBEncoding;tex.generateMipmaps=false;tex.minFilter=T.LinearFilter;
      const mesh=plane(x,y,z,w,h,new T.MeshBasicMaterial({map:tex}),tilt,angle);
      return {mesh,c:c.getContext('2d'),tex};
    }
    const hemi=new T.HemisphereLight(0xd7e6fa,0x748698,.57);
    hemi.position.set(0,0,1);scene.add(hemi);
    const key=new T.DirectionalLight(0xffe2be,.76);
    key.position.set(-3,-2,6);scene.add(key);
    for(const [x,y,z,c,i,r] of [[-2.12,-1.1,2.81,0xffc174,1.35,2.75],
      [2.49,-1.56,2.42,0xb6dfff,1.72,3.16],[0,-.32,1.66,0x86dbff,1.72,2.7]]){
      const lamp=new T.PointLight(c,i,r,2);
      lamp.position.set(x,y,z);scene.add(lamp);
    }
    // Insulated bulkheads with recessed gaskets and cable races.
    box(0,.42,1.51,8,.18,3.8,black);
    for(let i=-7;i<=7;i++){
      box(i*.446,.308,1.63,.437,.056,3.37,i%2?0x364854:0x3b4d58);
      for(const z of [.92,2.70])for(const s of [-1,1])
        knob(i*.446+s*.19,.264,z,.019,.018,.019,aluminium);
    }
    box(0,-2.85,-.056,7,6.9,.1,0x25333c);
    box(0,-2.85,3.18,7,6.9,.12,0x45555f);
    // Local -Y points to the entrance. Match the west facade in offshore.js:
    // two twin sashes on 2 m centres with the sill 1.07 m above the slab.
    const glazing=new T.PlaneGeometry(1.78,1.58,1,5),sky=[];
    for(const col of [0x447888,0x85b0bc,0xb2cacd,0xc9ddda,0x67959e,0x245164]){
      const c=new T.Color(col);
      if(T.ColorManagement.legacyMode)c.convertSRGBToLinear();
      sky.push(c.r,c.g,c.b,c.r,c.g,c.b);
    }
    glazing.setAttribute('color',new T.Float32BufferAttribute(sky,3));
    const glass=new T.MeshBasicMaterial({vertexColors:true});
    for(const s of [-1,1]){
      const post=s*2.611;
      if(s<0){
        box(-2.744,-2.67,1.59,.126,6.15,3.18,0x344958);
        for(let i=0;i<10;i++)box(-2.677,-i*.43,1.52,.032,.019,3.02,0x4c606c);
        for(const z of [1.0,2.55,2.64,2.8])box(-2.637,-2.19,z,.072,4.82,.039,trim);
        box(-2.63,-1.5,2.72,.055,3.24,.025,warm,true);
        for(let i=0;i<10;i++)box(-2.605,-.1-i*.45,2.59,.038,.029,.171,ink);
        // Return-air louvres, condensate route and a vertical wiring chase.
        box(-2.655,-1.11,2.09,.096,1.298,.351,black);
        shell(-2.556,-1.11,2.09,.225,1.42,.469,.044,0x879597);
        shell(-2.44,-1.11,2.072,.032,1.288,.282,.014,ink);
        for(let i=-4;i<=4;i++)box(-2.422,-1.11,2.071+i*.029,.03,1.244,.011,trim);
        wire([[-2.556,-1.69,1.905],[-2.556,-1.69,1.72],[-2.556,-1.75,1.66],[-2.556,-1.98,1.66],[-2.556,-2.05,1.59],[-2.556,-2.05,.28]],.024,trim);
        for(const z of [.55,1.37])box(-2.6,-2.05,z,.158,.092,.034,aluminium);
      }else{
        box(2.744,-2.67,.535,.126,6.15,1.07,0x405561);
        box(2.744,-2.67,2.915,.126,6.15,.53,0x445964);
        for(const y of [-.08,-2.05,-4.02])box(2.744,y,1.86,.126,.27,1.58,0x374b56);
        box(2.74,-4.935,1.86,.126,1.68,1.58,0x374b56);
        for(const y of [-1.05,-3.05]){
          // Frosted safety glass and aluminium extrusions. Blinds are placed
          // on the real opening, not drawn on the wall as opaque stripes.
          const panel=new T.Mesh(glazing,glass);
          panel.position.set(2.79,y,1.86);panel.rotation.set(half,0,-half,'ZXY');
          scene.add(panel);
          for(const k of [-1,1]){
            box(2.696,y+.84*k,1.86,.226,.102,1.58,0x899998);
            box(2.691,y,1.86+.753*k,.226,1.735,.086,0x8c9a9d);
            box(2.616,y+.78*k,1.86,.044,.027,1.412,ink);
            box(2.652,y,1.86+k*.704,.053,1.562,.02,ink);
            box(2.675,y+.394*k,2.03,.077,.764,.037,0x7e8988);
            for(let i=0;i<(k<0?5:9);i++)
              box(2.592,y+.394*k,2.49-i*.061,.05,.737,.029,0x738287);
          }
          box(2.664,y,1.86,.189,.071,1.47,trim);
          shell(2.625,y,1.067,.36,1.85,.055,.015,0x8a989d);
          shell(2.561,y,2.603,.121,1.744,.087,.014,trim);
          for(const k of [-1,1])box(2.581,y+.741*k,1.86,.014,.014,1.49,aluminium);
          wire([[2.57,y,1.77],[2.518,y,1.806],[2.518,y,1.936],[2.57,y,1.96]],.014,black);
        }
      }
      // Box columns carry the overhead beam and a recessed cable race.
      box(post,.107,1.53,.15,.284,3.06,0x364a59);
      box(post,-.043,1.8,.104,.031,2.08,ink);
      box(post,-.064,1.8,.059,.016,2.05,trim);
      for(const z of [1,2.74])knob(post,-.08,z,.023,.035,.023,aluminium);
      shell(s*2.091,.087,2.635,.74,.256,.097,.013,ink);
      box(s*2.091,-.045,2.63,.58,.013,.013,0xffecc0,true);
      // Standard-width electronic inserts sit in wider shock-isolated racks.
      for(const [j,z] of [1.23,2.36].entries()){
        const x=s*2.075;
        shell(x,.121,z,.75,.227,.323,.019,ink);
        shell(x,-.013,z,.716,.036,.292,.011,0x32444e);
        for(const k of [-1,1]){
          for(const l of [-1,1])knob(x+.327*k,-.034,z+.114*l,.013,.012,.013,aluminium);
          wire([[x+k*.298,-.03,z-.092],[x+k*.298,-.083,z-.076],[x+k*.298,-.084,z+.076],[x+k*.298,-.03,z+.092]],.009,0x72838a);
        }
        if(j){
          shell(x,-.037,z,.496,.019,.174,.007,black);
          for(let i=-4;i<=4;i++)box(x,-.049,z+i*.018,.483,.017,.007,0x4c5b65,false,.16);
          mark(x,-.033,z-.115,.307,.028,half,s<0?'RX   /   PORT':'RX   /   STBD');
        }else{
          // Duplex power rails and paired data interfaces, each with a
          // keyed faceplate. The narrow lamps are hardware indicators.
          for(const k of [-1,1]){
            shell(x,-.042,z+k*.067,.526,.026,.114,.008,0x162731);
            for(let i=0;i<3;i++){
              knob(x-.21+i*.027,-.057,z+k*.067,.012,.012,.012,i===2?mint:0x395360,i===2);
            }
            for(let i=0;i<7;i++){
              box(x+.07+i*.024,-.062,z+k*.067,.011,.012,.074,black);
            }
            mark(x-.061,-.057,z+k*.067,.163,.029,half,k<0?'DC    24 V':'LAN    A/B');
          }
        }
      }
    }
    shell(0,.09,2.925,5.3,.42,.156,.012,ink);
    for(const z of [2.84,2.991])box(0,-.143,z,5.28,.088,.028,trim);
    for(const s of [-1,1]){
      box(s*1.72,-.128,2.905,1.12,.02,.017,0xb6ccd2,true);
      box(s*2.532,-.165,2.917,.194,.035,.352,0x475963);
      for(const z of [2.79,3.04])for(const k of [-1,1])knob(s*2.532+k*.063,-.184,z,.021,.02,.021,aluminium);
    }
    // A slim, bolted monitor surround, with a physical shadow gap and recessed glass.
    shell(0,.15,sz,3.44,.20,sh+.22,.028,black);
    shell(0,.03,sz,3.405,.122,sh+.152,.012,0x4e606b);
    shell(0,-.014,sz,3.383,.08,sh+.124,.008,ink);
    box(0,-.043,sz,3.31,.064,sh+.054,0x020508);
    for(const s of [-1,1]){
      for(let j=0;j<7;j++)for(const z of [sz-.89,sz+.89])
        knob(s*(1.12+.085*j),-.061,z,.014,.018,.014,aluminium);
      box(s*1.69,-.054,sz,.012,.012,sh+.05,trim);
      box(s*1.66,-.062,sz+.72,.009,.01,.17,0x588387,true);
    }
    const monitor=plane(0,-.077,sz,sw,sh,new T.ShaderMaterial({
      uniforms:{video:{value:null}},
      vertexShader:'varying vec2 coord;void main(){coord=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader:`uniform sampler2D video;varying vec2 coord;
        void main(){vec3 c=texture2D(video,coord).rgb;
          vec2 edge=smoothstep(vec2(0.),vec2(.012,.023),min(coord,1.-coord));
          gl_FragColor=vec4(c*(.92+.08*edge.x*edge.y)+vec3(.002,.006,.008),1.);
        }`
    }));
    // Side repeats contain live, simulated measurements. No placeholder contacts.
    for(const s of [-1,1]){
      shell(2.075*s,.074,1.8,.755,.24,.786,.024,black);
      shell(2.075*s,-.072,1.8,.728,.07,.745,.012,trim);
      shell(2.075*s,-.092,1.8,.704,.068,.723,.01,ink);
      for(let i=0;i<6;i++)box(2.075*s-.206+i*.082,-.136,1.467,.056,.015,.013,i===0?mint:trim,i===0);
    }
    const compass=display(-2.075,-.129,1.823,.641,.641,640,640);
    const plot=display(2.075,-.129,1.823,.641,.641,640,640);
    const header=display(0,-.084,2.763,3.27,.112,1920,66);
    box(0,.003,2.764,3.39,.15,.144,black);
    // Walnut worktop, dark rubber lip, sloping switch deck and desk lights.
    shell(0,-.72,.44,5.33,1.32,.704,.04,ink);
    shell(0,-.745,.814,5.31,1.48,.092,.013,0x754c31);
    shell(0,-1.471,.795,5.32,.064,.053,.014,0x281f1c);
    shell(0,-1.487,.833,5.29,.017,.017,.005,0xbf9667);
    const veneer=display(0,-.745,.861,5.31,1.48,1536,384,0,0);
    wood(veneer.c);
    for(const s of [-1,1]){
      box(s*1.7,-.23,.904,1.45,.18,.087,black);
      box(s*1.7,-.33,.93,1.36,.019,.015,0xffc376,true);
    }
    // Continuous folded rear housing. The three equipment trays sit on
    // one sloping fascia, above a service void that routes behind the desk.
    const angle=.25,ca=Math.cos(angle),sa=Math.sin(angle),deckY=-.568,deckZ=.946;
    const slope=(x,y,z)=>[x,deckY+y*ca-z*sa,deckZ+y*sa+z*ca];
    const inset=(x,y,z,w,d,h,r,c)=>shell(...slope(x,y,z),w,d,h,r,c,angle);
    const axis=(x,y,z,r,h,c)=>knob(...slope(x,y,z),r,h,r,c,false,angle+half);
    function housing(x,w,front,back,low,high){
      const shape=new T.Shape();
      shape.moveTo(.854,front);shape.lineTo(low,front);
      shape.lineTo(high,back);shape.lineTo(.854,back);shape.closePath();
      const geo=new T.ExtrudeGeometry(shape,{depth:w,bevelEnabled:true,bevelSegments:2,steps:1,bevelThickness:.009,bevelSize:.008});
      geo.rotateY(-half);
      part(geo,x+w*.5,0,0,1,1,1,ink);geo.dispose();
    }
    housing(-1.372,1.808,-.839,-.278,.855,1.002);
    housing(1.831,.903,-.839,-.278,.855,1.002);
    // The angled three-way selector is a real pickable screen.
    housing(.45,1.792,-.713,-.478,.859,1.113);
    shell(.45,-.561,.937,1.791,.326,.118,.018,ink,.85);
    shell(.45,-.608,.978,1.747,.294,.027,.009,trim,.85);
    const selector=display(.45,-.627,.998,1.713,.258,1200,180,0,.85);
    function dial(x,y,size){
      axis(x,y,.035,size*1.29,.015,0x0a131a);
      axis(x,y,.047,size*1.11,.016,0x87989a);
      axis(x,y,.068,size,.04,0x1c2930);
      axis(x,y,.088,size*.84,.007,0x61737b);
      box(...slope(x,y+size*.233,.093),.005,size*.41,.003,warm,true,angle);
    }
    for(const [j,x] of [-1.823,-.925,1.831].entries()){
      inset(x,0,.005,.874,.547,.033,.012,black);
      inset(x,0,.018,.848,.525,.019,.008,0x3c515e);
      for(const s of [-1,1])for(const k of [-1,1])
        axis(x+s*.396,k*.237,.027,.012,.009,aluminium);
      // Flush backlit legends and engraved dial scales share the atlas.
      for(const s of [-1,1]){
        const cx=x+s*.289;
        for(let i=-4;i<=4;i++){
          const a=i*.55;
          box(...slope(cx+.059*Math.sin(a),.143+.059*Math.cos(a),.029),.0025,.008,.001,0xa2adac,false,angle);
        }
        mark(...slope(cx,.075,.029),.112,.019,angle,
          [['VOLUME','SQUELCH'],['PORT','STBD'],['ZOOM','FOCUS']][j][s<0?0:1]);
      }
      if(j===2){
        for(let i=0;i<32;i++){
          const a=pi/16*i;
          box(...slope(x+.11*Math.sin(a),-.029+.11*Math.cos(a),.029),i%4?.002:.006,i%4?.003:.007,.002,0xb5bdba,false,angle);
        }
        mark(...slope(x,-.192,.029),.199,.023,angle,'PAN   /   TILT');
      }
      const names=['COMMS  /  AUDIO','MANUAL  /  TRIM','CAMERA  /  PTZ'];
      mark(...slope(x,.211,.029),.317,.03,angle,names[j]);
      for(const s of [-1,1]){
        // Removable key strips with small transparent legend windows.
        const center=x+s*.289;
        inset(center,-.074,.03,.181,.275,.013,.006,ink);
        for(let i=0;i<4;i++)for(const k of [-1,1]){
          const px=center+k*.041,py=-.18+i*.07;
          part(cap,...slope(px,py,.041),.071,.059,.014,0x14232b,false,angle);
          const on=(j+i+(s===k?1:0))%4===0;
          part(cap,...slope(px,py,.05),.063,.051,.016,on?0x667e7e:0x536977,false,angle);
          box(...slope(px,py+.009,.059),.031,.005,.002,on?(k===1?mint:gold):0x76868d,on,angle);
        }
        dial(center,.143,.067);
      }
      if(!j){
        for(let i=-2;i<=2;i++){
          const a=x+i*.061,b=-.064+.068*Math.cos(i*1.8);
          box(...slope(a,-.038,.032),.009,.295,.008,black,false,angle);
          for(let k=-4;k<=4;k++)box(...slope(a+.018,-.04+k*.033,.029),.01,.003,.003,aluminium,false,angle);
          inset(a,b,.047,.041,.042,.032,.006,0x263740);
          box(...slope(a,b,.064),.036,.004,.003,0xc2d0ce,false,angle);
        }
      }else if(j===1){
        for(const s of [-1,1]){
          inset(x+s*.085,-.04,.033,.134,.289,.016,.007,ink);
          box(...slope(x+s*.085,-.038,.044),.036,.264,.009,black,false,angle);
          inset(x+s*.085,-.05,.084,.021,.059,.095,.008,aluminium);
          inset(x+s*.085,-.05,.135,.114,.055,.048,.018,0x17282c);
          inset(x+s*.085,-.05,.16,.095,.008,.003,.001,s<0?0xc96944:0x91bda5);
        }
      }
    }
    // Non-slip operator's step and enclosed lower console.
    box(-.83,-1.756,.09,1.08,.828,.18,ink);
    for(let i=-5;i<=5;i++)box(-.83,-1.753+i*.066,.182,1.04,.031,.008,0x3c484e);
    for(const s of [-1,1])box(-.83+s*.51,-1.75,.184,.031,.801,.008,0xe4a13b);
    box(-.83,-2.17,.155,1.052,.014,.029,0xdf9135);
    // Rebated cabinet fronts with anti-rattle finger pulls and a lower
    // transfer grille. The front stops just short of the rubber bullnose.
    box(0,-1.407,.412,5.267,.05,.688,black);
    for(let j=-4;j<=4;j++){
      const x=.584*j;
      shell(x,-1.436,.409,.569,.036,.651,.008,0x425461);
      shell(x,-1.455,.655,.206,.012,.051,.005,0x11222c);
      shell(x,-1.462,.648,.178,.008,.029,.003,black);
      shell(x,-1.467,.668,.184,.016,.013,.004,0x637882);
      knob(x+.218,-1.461,.653,.022,.012,.022,trim);
      box(x+.218,-1.468,.653,.014,.002,.003,ink);
      if(j%2===0)for(let k=-2;k<=2;k++)
        box(x,-1.455,.18+.016*k,.277,.004,.006,ink);
    }
    for(let j=0;j<6;j++){
      const y=-.12-j*.652;
      box(0,y,3.11,5.27,.07,.095,0x25353f);
      for(const s of [-1,1]){
        box(1.12*s,y,3.064,1.13,.102,.052,ink);
        box(1.12*s,y,3.033,1.02,.078,.025,j%2?0xbacfd2:warm,true);
      }
      box(0,y-.3,0,5.4,.006,.009,black);
    }
    for(let i=-8;i<=8;i++)box(i*.326,-2.25,.006,.006,2.28,.008,black);
    // Auxiliary observer's draughting chair. A curved, continuous back shell
    // and low side bolsters leave the console sightline clear. The seat is
    // 460 mm wide at 560 mm above the finished deck, with a foot ring.
    const chairX=-1.546,chairY=-2.018;
    const textile=0x263c48,edge=0x536972;
    knob(chairX,chairY,.012,.373,.029,.373,ink,false,half);
    knob(chairX,chairY,.028,.32,.021,.32,trim,false,half);
    knob(chairX,chairY,.184,.087,.321,.087,ink,false,half);
    knob(chairX,chairY,.387,.053,.183,.053,aluminium,false,half);
    ring(chairX,chairY,.174,.198,.013,trim);
    for(let i=0;i<6;i++){
      const a=i*pi/3;
      if(i%2===0)box(chairX+.112*Math.cos(a),chairY+.112*Math.sin(a),.174,.168,.031,.018,trim,false,0,a);
      knob(chairX+.145*Math.cos(a),chairY+.145*Math.sin(a),.042,.016,.009,.016,aluminium,false,half);
    }
    shell(chairX,chairY,.479,.425,.39,.051,.018,black);
    shell(chairX,chairY,.531,.46,.417,.073,.03,textile);
    const back=new T.CylinderGeometry(.431,.395,.397,18,1,true,-.579,1.158).toNonIndexed();
    const p=back.attributes.position;
    const edgePath=[];
    for(let i=0;i<p.count;i++){
      const x=p.getX(i),q=Math.abs(x)/.231;
      p.setY(i,p.getY(i)*(.991-.199*q*q));
    }
    // The seat curves toward the desk on either side.
    for(let i=0;i<=18;i++){
      const a=pi-.579+1.158*i/18,x=.431*Math.sin(a),z=.754+.1985*(.991-.199*(x/.231)**2);
      edgePath.push([chairX+x,chairY+.20+.431*Math.cos(a),z]);
    }
    for(const [off,col] of [[-.014,textile],[.012,edge]]){
      if(off>0)back.scale(-1,1,1);
      part(back,chairX,chairY+.20+off,.754,1,1,1,col,false,half);
    }
    back.dispose();
    wire(edgePath,.016,edge,26);
    for(const i of [0,18]){
      const a=edgePath[i],s=i===0?1:-1;
      wire([a,[chairX+s*.226,chairY-.145,.66],[chairX+s*.216,chairY-.132,.55]],.015,edge,11);
    }
    for(const side of [-1,1]){
      const x=chairX+side*.207;
      wire([[x,chairY+.01,.478],[x,chairY-.135,.492],[x,chairY-.15,.696],[x,chairY-.16,.92]],.018,black);
      shell(x,chairY-.015,.712,.056,.282,.044,.018,ink);
      shell(x,chairY-.035,.6,.029,.078,.223,.012,trim);
    }
    // Threaded inspection lights on a pair of stanchions, with flexible
    // goosenecks and power leads passing through the rear tray.
    for(const sign of [-1,1]){
      const x=sign*2.42;
      knob(x,-.44,.883,.099,.044,.099,ink,false,half);
      knob(x,-.44,.907,.076,.012,.076,trim,false,half);
      knob(x,-.44,.971,.029,.133,.029,black,false,half);
      wire([[x,-.44,1.036],[x,-.44,1.215],[x-.038*sign,-.47,1.305],[x-.112*sign,-.55,1.336],[x-.20*sign,-.68,1.336]],.012,trim,22);
      for(const z of [1.011,1.043])knob(x,-.44,z,.036,.014,.036,aluminium,false,half);
      const tip=x-.219*sign;
      shell(tip,-.708,1.328,.257,.072,.043,.013,ink);
      shell(tip,-.708,1.312,.246,.069,.013,.005,trim);
      box(tip,-.709,1.303,.224,.054,.007,0xffe5b0,true);
      for(const side of [-1,1])knob(tip+.099*side,-.745,1.329,.009,.005,.009,trim);
      box(tip,-.745,1.329,.036,.003,.005,warm,true);
      wire([[x,-.413,.89],[x,-.399,.876],[x+.031*sign,-.331,.872],[x+.031*sign,-.294,.854]],.005,black);
    }
    // Twin control grips directly under G1's wrists.
    for(const side of [-1,1]){
      const x=-.83+.15*side;
      knob(x,-1.215,.875,.136,.029,.136,black,false,Math.PI/2);
      ring(x,-1.215,.886,.055,.006,aluminium);
      for(let i=0;i<4;i++)ring(x,-1.215,.892+i*.009,.042-i*.007,.007,0x162229);
      knob(x,-1.215,.938,.026,.12,.026,aluminium,false,Math.PI/2);
      knob(x,-1.215,1.01,.052,.097,.052,ink,false,Math.PI/2);
      knob(x,-1.215,1.064,.041,.012,.041,side<0?0xbc3925:0x5f817f,false,Math.PI/2);
    }
    // Keyboard with a 19 mm key pitch, separate navigation cluster and
    // a recessed trackball. All caps share the same material and label atlas.
    shell(.077,-1.141,.877,.45,.155,.03,.009,0x1f303a);
    shell(.077,-1.14,.891,.436,.144,.008,.003,black);
    const rows=['¹1234567890–=  ',' QWERTYUIOP[] ',' ASDFGHJKL;   ',' ZXCVBNM,./   ','              '];
    for(let j=0;j<6;j++)for(let i=0;i<22;i++){
      if(j===5&&i>2&&i<9||i===15||i===18||j>0&&j<4&&i>=16&&i<18)continue;
      const bar=j===5&&i===2,x=-.124+i*.019+(j%2)*.003+(bar ? .057 : 0),y=-1.088-.021*j;
      part(cap,x,y,.902,bar ? .13 : .016,.018,.014,i===21&&j===5?0xaf6c29:0x536572);
      const key=rows[j-1]?.[i];
      if(key&&key!==' ')mark(x,y,.9093,.011,.011,0,key);
    }
    shell(.437,-1.14,.884,.120,.180,.046,.012,ink);
    knob(.437,-1.13,.908,.079,.006,.079,trim,false,half);
    const ball=new T.SphereGeometry(.031,24,12).toNonIndexed();
    part(ball,.437,-1.13,.901,1,1,1,0x8c3527);ball.dispose();
    for(const k of [-1,1])shell(.437+k*.026,-1.2,.911,.046,.024,.012,.005,trim);
    for(const x of [.1,.437]){
      knob(x+.09,-.87,.864,.035,.005,.035,black,false,half);
      wire([[x,-1.075,.88],[x,-1.013,.878],[x+.06,-.965,.867],[x+.09,-.88,.868],[x+.09,-.868,.851]],.004,black);
    }

    // Radio case envelope 274 × 114 × 121.5 mm, measured at the fascia
    // and rear enclosure. Brackets, connector boots and knobs project.
    // Reference envelope IC-M605, with a custom station faceplate.
    const radioX=1.531,radioY=-1.104,radioZ=.941;
    for(const k of [-1,1]){
      shell(radioX+k*.127,radioY,.875,.012,.117,.028,.003,ink);
      shell(radioX+k*.128,radioY,.917,.011,.049,.088,.005,trim);
      knob(radioX+k*.143,radioY,.94,.037,.022,.037,ink,false,0,half);
      knob(radioX+k*.154,radioY,.94,.023,.004,.023,aluminium,false,0,half);
      box(radioX+k*.156,radioY,.94,.003,.014,.002,black);
    }
    shell(radioX,-1.07225,radioZ,.25,.0955,.091,.008,0x1e3037);
    shell(radioX,-1.134,radioZ,.274,.028,.114,.009,0x465760);
    shell(radioX,-1.145,radioZ,.268,.008,.109,.004,0x141d24);
    for(let j=0;j<7;j++)box(radioX,-1.049-.009*j,.986,.117,.004,.002,black);
    for(let j=-4;j<=4;j++)box(radioX+.019*j,-1.022,.94,.006,.014,.076,trim);
    for(const sign of [-1,1]){
      const x=radioX+sign*.094;
      knob(x,-1.153,.95,.046,.009,.046,trim);
      knob(x,-1.162,.95,.041,.015,.041,black);
      knob(x,-1.171,.95,.034,.004,.034,aluminium);
      knob(x,-1.174,.95,.03,.004,.03,ink);
      for(let i=0;i<14;i++){
        const r=2*pi*i/14;
        knob(x+.0205*Math.cos(r),-1.163,.95+.0205*Math.sin(r),.0025,.013,.0025,0x34414b);
      }
      box(x,-1.176,.959,.002,.002,.009,warm,true);
      for(const k of [-1,1])knob(radioX+sign*.125,-1.149,.941+.044*k,.005,.004,.005,aluminium);
    }
    shell(radioX,-1.15,.951,.129,.007,.06,.003,black);
    print(radioX,-1.154,.951,.12,.051,half,0,320,130,(c,w,h)=>{
      const g=c.createLinearGradient(0,0,w,h);
      g.addColorStop(0,'#092d37');g.addColorStop(1,'#166068');
      c.fillStyle=g;c.fillRect(0,0,w,h);
      c.fillStyle='#d0fff5';c.font='bold 109px Consolas';c.fillText('16',176,99);
      c.font='bold 23px Consolas';c.fillText('VHF   INT',17,33);c.fillText('WATCH',18,75);
      c.fillStyle='#94e5d6';c.fillText('RX',18,110);
      for(let i=0;i<6;i++)c.fillRect(61+14*i,107-4*i,9,6+4*i);
    });
    for(let k=-2;k<=2;k++)shell(radioX+k*.024,-1.152,.905,.019,.011,.011,.003,0x49606e);
    shell(radioX+.091,-1.153,.91,.036,.013,.022,.004,0xb62c1d);
    mark(radioX+.091,-1.161,.91,.027,.006,half,'DISTRESS');
    mark(radioX,-1.15,.988,.103,.009,half,'MARINE  /  VHF');
    mark(radioX-.094,-1.15,.981,.04,.008,half,'VOL');
    mark(radioX+.094,-1.15,.981,.04,.008,half,'CH');
    for(const dx of [-.065,.055]){
      const x=radioX+dx;
      knob(x,-1.014,.942,.026,.027,.026,aluminium);
      knob(x,-.998,.942,.023,.019,.023,black);
      wire([[x,-1,.942],[x,-.967,.934],[x+.025,-.923,.888],[x+.025,-.914,.846]],.006,black);
      knob(x+.025,-.914,.864,.035,.006,.035,black,false,half);
    }
    const micX=1.287;
    shell(micX,-1.046,.874,.122,.113,.026,.009,ink);
    shell(micX,-1.031,.975,.036,.022,.19,.008,trim);
    shell(micX,-1.063,.997,.092,.053,.057,.011,black);
    shell(micX,-1.093,1.038,.079,.043,.138,.016,0x121e25);
    shell(micX,-1.108,1.052,.076,.028,.091,.012,0x344956);
    for(let k=-3;k<=3;k++)box(micX,-1.123,1.056+k*.007,.05-Math.abs(k)*.004,.004,.003,black);
    shell(micX-.04,-1.091,1.039,.01,.027,.046,.004,0xb05022);
    mark(micX,-1.123,1.023,.043,.009,half,'VHF');
    knob(micX,-1.096,.958,.017,.036,.017,black,false,half);
    knob(1.442,-1.159,.906,.016,.024,.016,black);
    const lead=[[micX,-1.096,.954],[micX,-1.108,.923],[1.275,-1.166,.89],[1.274,-1.213,.881]];
    for(let i=0;i<=112;i++){
      const a=i*pi/4;
      lead.push([1.286+.0011*i,-1.243+.011*Math.cos(a),.875+.011*Math.sin(a)]);
    }
    lead.push([1.438,-1.229,.883],[1.442,-1.185,.904],[1.442,-1.164,.906]);
    wire(lead,.003,black,224,6);

    // Bound watch ledger, not simulated measurements. All pages, clips and
    // the pen follow one local transform so the ink stays inside the margins.
    const paper=.094;
    function log(x,y,z){
      return [.895+x*Math.cos(paper)-y*Math.sin(paper),-1.126+x*Math.sin(paper)+y*Math.cos(paper),z];
    }
    shell(...log(0,0,.867),.38,.26,.011,.004,0x643f2b,0,paper);
    for(const side of [-1,1]){
      shell(...log(side*.092,0,.876),.18,.249,.007,.003,0xd6ceaf,0,paper);
      print(...log(side*.092,0,.88),.178,.246,0,paper,225,312,(c,w,h)=>{
        const g=c.createLinearGradient(0,0,w,0);
        g.addColorStop(0,side>0?'#a59c88':'#ded5bd');
        g.addColorStop(.5,'#dfd8c4');g.addColorStop(1,side<0?'#a59c88':'#d6cbb3');
        c.fillStyle=g;c.fillRect(0,0,w,h);
        c.fillStyle='#3c494d';c.font='bold 13px Consolas';
        c.fillText(side<0?'PIER 02   /   LOG':'WATCH   /   NOTES',18,27);
        c.fillStyle='#647170';c.fillRect(15,37,195,2);
        for(let i=0;i<16;i++)c.fillRect(16,55+i*15,193,.8);
        if(side<0){
          for(const x of [15,62,144,207])c.fillRect(x,41,.8,239);
          c.font='bold 10px Consolas';c.fillText('UTC',21,52);c.fillText('VESSEL',70,52);c.fillText('SIGN',151,52);
        }
      });
    }
    knob(.981,-1.161,.886,.012,.155,.012,ink,false,0,1.09);
    knob(1.04,-1.192,.886,.013,.008,.013,aluminium,false,0,1.09);
    knob(.922,-1.13,.886,.013,.012,.013,aluminium,false,0,1.09);
    box(1.017,-1.18,.893,.048,.004,.002,aluminium,false,0,-.48);
    finishPrint();
    // Fixed luminaires are baked analytically, avoiding a second shadow
    // pass. All console metal shares one material and a single local frame.
    const housingMaterial=new T.MeshPhongMaterial({vertexColors:true,shininess:37,specular:0x13171c});
    housingMaterial.onBeforeCompile=shader=>{
      shader.vertexShader='varying vec3 shopP;\n'+shader.vertexShader.replace(
        '#include <begin_vertex>','#include <begin_vertex>\n shopP=position;'
      );
      shader.fragmentShader='varying vec3 shopP;\n'+shader.fragmentShader.replace('#include <output_fragment>',`
        vec3 p=shopP;
        float wall=abs(p.x);
        // The work surface, instruments and fascia receive cool window spill.
        float windowLight=smoothstep(0.25,2.68,p.x)*smoothstep(.56,1.61,p.z);
        float stripe=smoothstep(-.2,.7,sin(45.*(p.z-.26*p.x+.031*p.y)));
        outgoingLight*=vec3(.97,.99,1.01)+vec3(.06,.12,.17)*windowLight*(.52+.48*stripe);
        // Small ambient occlusion under the control desk, around the frames
        // and where the kickboard meets the floor.
        float px=min(abs(p.x-2.075),abs(p.x+2.075));
        float bezel=smoothstep(.69,.88,p.z)*(1.-smoothstep(2.85,3.,p.z));
        float cavity=bezel*smoothstep(-.16,.16,p.y)*(1.-smoothstep(2.46,2.8,wall));
        float under=(1.-smoothstep(.705,.795,p.z))*(1.-smoothstep(1.54,1.87,-p.y));
        float foot=(1.-smoothstep(.0,.08,p.z))*(1.-smoothstep(1.47,1.8,-p.y));
        float pad=(1.-smoothstep(.26,.49,length(p.xy-vec2(-1.546,-2.018))))*(1.-smoothstep(.0,.1,p.z));
        float deck=step(.87,p.z)*(1.-smoothstep(.94,1.16,p.z))*smoothstep(-1.,-.7,p.y);
        outgoingLight*=1.-.52*cavity-.42*under-.26*foot-.39*pad-.13*deck;
        // Soft warm pools under the twin line lights and a cool monitor edge.
        vec2 uv=vec2(px*2.6,(p.z-2.595)*4.7);
        float task=exp(-dot(uv,uv))*smoothstep(-.55,-.07,p.y)*(1.-smoothstep(2.62,2.66,p.z));
        float bounce=exp(-abs(p.z-.798)*13.)*smoothstep(-1.53,-1.44,p.y)*smoothstep(1.05,1.4,-p.y);
        outgoingLight+=vec3(1.,.72,.38)*(.085*task+.027*bounce);
        outgoingLight+=vec3(.015,.032,.049)*exp(-17.*abs(wall-1.69))*bezel*smoothstep(-.44,-.1,p.y);
        #include <output_fragment>
      `);
    };
    batch(steel,housingMaterial);
    batch(lit,new T.MeshBasicMaterial({vertexColors:true}));
    unit.dispose();tube.dispose();cover.dispose();cap.dispose();
    const backdrop=staticRoom(T,scene,camera,[monitor,selector.mesh,compass.mesh,plot.mesh,header.mesh]);
    global.MarineRefit?.mount(T,scene,'watch-refit',backdrop.register);
    let lastUpdate=-1,lastMode='',lastShape='',lastNight,actor;
    const trail=[];
    function frame(t,mode,d){
      const night=body.classList.contains('night-nav');
      if(night!==lastNight){
        lastNight=night;glass.color.setHex(night?0x17374b:0xffffff);
        backdrop.invalidate();
      }
      const shape=innerWidth+'x'+innerHeight;
      if(shape!==lastShape){
        lastShape=shape;
        backdrop.invalidate();
        const r=camera.aspect=innerWidth/innerHeight;
        const portrait=r<.9;
        const span=portrait?3.76/r:clamp(5.15/r,innerHeight<520?3.44:3.34,4.08);
        camera.fov=2*Math.atan(span/8)*180/Math.PI;
        camera.position.set(portrait?-1.05:.29,-4,portrait?1.27:1.76);
        camera.lookAt(portrait?-.086:0,0,portrait?1.33:innerHeight<520?1.71:1.67);
        camera.updateProjectionMatrix();
      }
      if(lastMode!==mode||t<lastUpdate||d.boat!==trail.boat){
        drawSelector(selector,mode);
        trail.length=0;trail.boat=d.boat;lastUpdate=-1;lastMode=mode;
      }
      if(t-lastUpdate>.16||d.paused!==trail.paused || lastUpdate<0){
        lastUpdate=t;trail.paused=d.paused;
        instruments(compass,plot,header,mode,d,trail);
      }
    }
    function operator(robot,t){
      actor=robot.root;
      robot.root.visible=true;
      robot.root.position.set(-.83,-1.61,.186);
      robot.root.rotation.set(0,0,Math.PI/2);
      robot.root.scale.setScalar(1);
      robot.steer(t,0,0,0,true,true);
      robot.head.rotation.set(.01*Math.sin(.7*t),-.09+.045*Math.sin(1.15*t),-.22+.135*Math.sin(t*.69));
    }
    return {scene,camera,monitor,selector:selector.mesh,frame,operator,aspect,backdrop,
      render:renderer=>backdrop.render(renderer,actor)};
  }

  function drawSelector(panel,mode){
    const c=panel.c;
    c.fillStyle='#080f14';c.fillRect(0,0,1200,180);
    for(const [i,key] of keys.entries()){
      const on=key===mode||(mode==='encounter'&&key==='team');
      c.save();c.translate(i*400,0);
      const a=on?'#91ecd7':'#9fb3c1';
      const g=c.createLinearGradient(0,0,0,180);
      g.addColorStop(0,on?'#235561':'#20313b');g.addColorStop(1,on?'#0b2732':'#0a1923');
      c.fillStyle=g;c.fillRect(10,9,380,162);
      c.lineWidth=2;c.strokeStyle=on?'#77ebd6':'#516172';c.strokeRect(14,12,372,156);
      c.fillStyle=a;c.font='600 19px Consolas,monospace';c.textBaseline='middle';
      c.fillText(['01   SURFACE','02   SUBSEA','03   FLEET'][i],36,40);
      c.fillStyle=on?'#fff':'#cbdbdf';
      c.font='600 39px "Microsoft YaHei",sans-serif';
      c.fillText(names[key],135,101);
      c.strokeStyle=a;c.lineJoin='round';c.lineCap='round';c.lineWidth=4;
      function stroke(pts){c.beginPath();for(const p of pts)c.lineTo(...p);c.stroke();}
      if(i===0){
        stroke([[36,103],[108,103],[94,119],[47,119],[36,103]]);
        stroke([[52,102],[57,83],[84,83],[93,102]]);
        stroke([[67,82],[67,66],[78,66]]);
        stroke([[38,132],[106,132]]);
      }else if(i===1){
        stroke([[40,91],[61,101],[41,112],[38,92]]);
        c.beginPath();c.ellipse(80,101,31,14,0,0,2*Math.PI);c.stroke();
        stroke([[75,86],[75,74],[83,74]]);stroke([[63,122],[55,134],[102,134],[93,122]]);
      }else for(const [x,y] of [[74,73],[53,115],[95,115]]){
        stroke([[x,y-14],[x+13,y+16],[x,y+10],[x-13,y+16],[x,y-14]]);
      }
      c.fillStyle=on?'#75efc4':'#516672';c.beginPath();c.arc(352,40,7,0,Math.PI*2);c.fill();
      c.restore();
    }
    panel.tex.needsUpdate=true;
  }

  function wood(c){
    let seed=2927;
    const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
    const g=c.createLinearGradient(0,0,0,384);
    g.addColorStop(0,'#372a21');g.addColorStop(.45,'#63472f');g.addColorStop(.93,'#936541');g.addColorStop(1,'#725339');
    c.fillStyle=g;c.fillRect(0,0,1536,384);
    for(let i=0;i<4100;i++){
      const x=rand()*1900-410,y=rand()*384;
      c.strokeStyle=rand()<.48?'#170b0420':'#f8d69412';
      c.lineWidth=.28+rand()*.77;
      c.beginPath();c.moveTo(x,y);c.quadraticCurveTo(x+146,y-5,x+rand()*500,y+2);c.stroke();
    }
    for(let i=0;i<5;i++){
      const x=i*345+74;
      const shade=c.createRadialGradient(x,107,4,x,107,154);
      shade.addColorStop(0,'#170d07cc');shade.addColorStop(1,'#15080800');
      c.fillStyle=shade;c.fillRect(x-155,0,310,266);
    }
    // Bake contact shadows into the wood once at the same scale as the desk.
    // This avoids a second shadow pass and keeps the simulated view independent.
    c.save();
    c.scale(1536/5.31,-384/1.48);c.translate(2.655,-.005);
    function contact(x,y,w,d,blur,alpha,angle=0){
      c.save();c.translate(x,y);c.rotate(angle);
      c.shadowBlur=blur;c.shadowColor='rgba(10,12,13,'+alpha+')';
      c.fillStyle='rgba(15,13,11,.61)';
      c.fillRect(-w/2,-d/2,w,d);
      c.restore();
    }
    for(const sign of [-1,1]){
      contact(2.42*sign,-.44,.079,.077,8,.78);
      const x=2.19*sign;
      const glow=c.createRadialGradient(x,-.745,.04,x,-.745,.568);
      glow.addColorStop(0,'#ffdf9828');glow.addColorStop(1,'#ffc05b00');
      c.fillStyle=glow;c.fillRect(x-.57,-1.33,1.15,1.16);
    }
    contact(1.356,-1.242,.139,.016,4,.91);
    for(const x of [.1,.437])contact(x+.06,-.951,.009,.208,3,.34,-.42);
    contact(0,-.515,4.56,.65,30,.93);
    for(const [x,y,w,d,angle] of [
      [.077,-1.141,.45,.155],[.437,-1.14,.12,.18],[.895,-1.126,.377,.26,.094],
      [1.531,-1.089,.274,.132],[1.287,-1.05,.116,.111],[-.98,-1.216,.115,.085],[-.68,-1.216,.115,.085]
    ]){
      contact(x,y,w,d,19,.86,angle);
      contact(x+.006,y-.005,w,d,5,.96,angle);
    }
    c.restore();
  }
  function instruments(compass,plot,header,mode,d,trail){
    const boat=d.boat;
    const white='#e7f3f5',amber='#ffbf66',mint='#59edd5';
    const label=(c,s,x,y,size,color=white,align='left')=>{
      c.fillStyle=color;c.font='600 '+size+'px Consolas,"Microsoft YaHei",sans-serif';
      c.textBaseline='middle';c.textAlign=align;c.fillText(s,x,y);
    };
    const c=header.c;
    c.fillStyle='#101e26';c.fillRect(0,0,1920,66);
    label(c,'PIER  02',24,35,37,amber);
    label(c,'海事观察室',225,35,32);
    label(c,names[mode]+'   /   '+d.title,960,35,34,white,'center');
    label(c,d.paused?'Ⅱ  暂停':'●  LIVE',1894,35,32,d.paused?amber:mint,'right');
    header.tex.needsUpdate=true;
    const dAngle=+document.getElementById('rudder').value*Math.PI/180;
    global.MarineElectronics.conning(compass.c,boat,dAngle,0,true);
    global.MarineElectronics.chart(plot.c,boat,trail,true);
    plot.tex.needsUpdate=compass.tex.needsUpdate=true;
  }
})(window);
