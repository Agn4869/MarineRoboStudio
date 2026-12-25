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
      renderer.render(interior.scene,interior.camera);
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
    function part(g,x,y,z,w,d,h,color,glow=false,rx=0,rz=0){
      const buf=glow?lit:steel;
      tint.setHex(color);
      if(T.ColorManagement.legacyMode)tint.convertSRGBToLinear();
      rot.set(rx,0,rz,'ZXY');
      for(let i=0;i<g.attributes.position.count;i++){
        point.fromBufferAttribute(g.attributes.position,i);
        const ao=glow ? 1 : .89+.17*point.z;
        point.set(point.x*w,point.y*d,point.z*h).applyEuler(rot);
        n.fromBufferAttribute(g.attributes.normal,i).applyEuler(rot);
        buf.p.push(x+point.x,y+point.y,z+point.z);
        buf.n.push(n.x,n.y,n.z);
        buf.c.push(tint.r*ao,tint.g*ao,tint.b*ao);
      }
    }
    const box=(...a)=>part(unit,...a),knob=(...a)=>part(tube,...a);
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
    const hemi=new T.HemisphereLight(0xe5f4ff,0x8b999f,.66);
    hemi.position.set(0,0,1);scene.add(hemi);
    const key=new T.DirectionalLight(0xffebca,.69);
    key.position.set(-3,-2,6);scene.add(key);
    for(const [x,y,z,c,i,r] of [[-2.12,-1.1,2.81,0xffc174,1.35,2.75],
      [1.9,-1.3,2.5,0x87d4ff,1.05,2.8],[0,-.32,1.66,0x86dbff,1.72,2.7]]){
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
    box(0,-1.4,-.056,7,5,.1,0x192733);
    box(0,-1.62,3.18,7,4.2,.12,0x425462);
    for(const s of [-1,1]){
      box(s*2.745,-1.7,1.59,.13,4.5,3.18,0x273f4d);
      for(let i=0;i<10;i++)box(s*2.663,-i*.43,1.52,.04,.029,3.02,0x415361);
      for(const z of [1.0,2.52,2.59,2.81]){
        box(s*2.63,-1.6,z,.075,3.6,.044,trim);
      }
      for(let i=0;i<7;i++)box(s*2.605,-.1-i*.45,2.57,.05,.04,.19,ink);
      box(s*2.602,-1.66,2.67,.055,3.7,.055,s<0?warm:0xa8e4ff,true);
      box(s*2.51,.12,1.73,.09,.23,2.64,ink);
      box(s*2.49,-.013,1.78,.015,.02,2.34,s<0?gold:mint,true);
      box(s*2.09,.09,2.62,.74,.22,.093,black);
      box(s*2.09,-.036,2.6,.64,.033,.022,warm,true);
      // Equipment bays with separate vent fins, quarter-turn latches and status LEDs.
      for(const [j,z] of [1.23,2.36].entries()){
        box(s*2.075,.123,z,.735,.18,.32,ink);
        box(s*2.075,.019,z,.70,.046,.283,0x30434f);
        for(let i=-3;i<=3;i++)box(s*2.11,-.01,z+i*.028,.41,.034,.014,black);
        for(let i=0;i<3;i++)knob(s*1.8,-.018,z+.054-i*.052,.015,.022,.015,(i===j)?gold:mint,true);
        for(const k of [-1,1])knob(s*2.385,-.005,z+k*.109,.016,.02,.016,aluminium);
      }
    }
    box(0,.09,2.925,5.3,.42,.156,ink);
    for(const z of [2.84,2.92])box(0,-.14,z,5.2,.08,.028,trim);
    for(const s of [-1,1])box(s*1.75,-.145,2.905,1.18,.02,.017,0xbbd8de,true);
    // A slim, bolted monitor surround, with a physical shadow gap and recessed glass.
    box(0,.15,sz,3.44,.20,sh+.22,black);
    box(0,.03,sz,3.405,.122,sh+.152,0x4e606b);
    box(0,-.014,sz,3.383,.08,sh+.124,ink);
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
      box(2.075*s,.074,1.8,.755,.24,.786,black);
      box(2.075*s,-.072,1.8,.728,.07,.745,trim);
      box(2.075*s,-.092,1.8,.704,.068,.723,ink);
      for(let i=0;i<6;i++)box(2.075*s-.206+i*.082,-.136,1.467,.056,.015,.013,i===0?mint:trim,i===0);
    }
    const compass=display(-2.075,-.129,1.823,.641,.641,384,384);
    const plot=display(2.075,-.129,1.823,.641,.641,384,384);
    const header=display(0,-.084,2.763,3.27,.112,1920,66);
    box(0,.003,2.764,3.39,.15,.144,black);
    // Walnut worktop, dark rubber lip, sloping switch deck and desk lights.
    box(0,-.72,.44,5.33,1.32,.704,ink);
    box(0,-.745,.814,5.31,1.48,.092,0x754c31);
    box(0,-1.471,.795,5.32,.064,.053,0x281f1c);
    box(0,-1.50,.833,5.29,.017,.017,0xbf9667);
    const veneer=display(0,-.745,.861,5.31,1.48,1536,384,0,0);
    wood(veneer.c);
    for(const s of [-1,1]){
      box(s*1.7,-.23,.904,1.45,.18,.087,black);
      box(s*1.7,-.33,.93,1.36,.019,.015,0xffc376,true);
    }
    // The angled three-way selector is a real pickable screen, not a HUD.
    box(.45,-.561,.937,1.786,.32,.118,ink,false,.85);
    box(.45,-.608,.978,1.747,.294,.027,trim,false,.85);
    const selector=display(.45,-.627,.998,1.713,.258,1200,180,0,.85);
    for(const j of [-2,-1,2]){
      const x=j*.898;
      box(x,-.577,.941,.869,.514,.082,ink,false,.18);
      box(x,-.577,.977,.832,.495,.038,0x243843,false,.18);
      for(const s of [-1,1])for(const k of [-1,1])knob(x+s*.389,-.58+k*.21,1.004+k*.04,.019,.008,.019,aluminium,false,Math.PI/2);
      for(let i=-2;i<=2;i++){
        const a=x+i*.137;
        for(let k=0;k<3;k++){
          const y=-.722+k*.08,z=.975+k*.015;
          box(a,y,z,.112,.062,.019,black,false,.18);
          box(a,y,z+.009,.096,.047,.018,i===1&&k===1?0x976634:0x3f5462,false,.18);
          box(a,y+.012,z+.021,.057,.009,.006,((i+j+k)%4===0)?gold:mint,true,.18);
        }
        knob(a,-.448,1.041,.068,.066,.068,black,false,Math.PI/2);
        knob(a,-.448,1.077,.058,.009,.058,aluminium,false,Math.PI/2);
        box(a,-.43,1.083,.006,.021,.005,black);
      }
    }
    // Non-slip operator's step and enclosed lower console.
    box(-.83,-1.756,.09,1.08,.828,.18,ink);
    for(let i=-5;i<=5;i++)box(-.83,-1.753+i*.066,.182,1.04,.031,.008,0x3c484e);
    for(const s of [-1,1])box(-.83+s*.51,-1.75,.184,.031,.801,.008,0xe4a13b);
    box(-.83,-2.17,.155,1.052,.014,.029,0xdf9135);
    for(let j=-4;j<=4;j++){
      box(.584*j,-1.41,.404,.557,.049,.652,0x29373c);
      box(.584*j,-1.44,.661,.153,.031,.027,trim);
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
    // Twin control grips directly under G1's wrists.
    for(const side of [-1,1]){
      const x=-.83+.15*side;
      knob(x,-1.215,.875,.136,.029,.136,black,false,Math.PI/2);
      knob(x,-1.215,.938,.026,.12,.026,aluminium,false,Math.PI/2);
      knob(x,-1.215,1.01,.052,.097,.052,ink,false,Math.PI/2);
      knob(x,-1.215,1.064,.041,.012,.041,side<0?0xbc3925:0x5f817f,false,Math.PI/2);
    }
    // Compact keyboard with staggered keys and palm rest.
    box(.15,-1.127,.883,.805,.321,.036,0x142027);
    for(let j=0;j<5;j++)for(let i=0;i<15;i++){
      if(!j&&i>3&&i<11)continue;
      box(-.2+.05*i+(j%2)*.008,-1.237+j*.055,.909,.044,.045,.019,i===14?0xac7b36:0x485965);
    }
    box(.15,-1.237,.909,.325,.046,.019,trim);
    // VHF base, channel display, handset cord, and work log.
    box(1.71,-1.058,.941,.51,.312,.164,0x101d23);
    box(1.71,-1.22,.947,.481,.025,.127,0x2c3945);
    box(1.70,-1.238,.972,.18,.011,.046,0x328b82,true);
    for(const x of [1.525,1.901])knob(x,-1.253,.95,.072,.051,.072,0x101719);
    knob(1.886,-.96,1.23,.015,.506,.015,black,false,Math.PI/2);
    for(let i=0;i<11;i++)knob(1.43,-1.22,1.025+.031*i,.033,.019,.033,black,false,Math.PI/2);
    box(1.43,-1.22,1.415,.14,.075,.206,ink);
    for(let i=-2;i<=2;i++)box(1.43,-1.263,1.43+.019*i,.083,.011,.008,black);
    box(.924,-1.128,.873,.55,.432,.023,0x675344,false,0,.09);
    box(.924,-1.128,.888,.522,.41,.009,0xb7b69d,false,0,.09);
    for(let i=0;i<9;i++)box(.943,-1.244+i*.035,.895,.38,.003,.004,0x676f6e,false,0,.09);
    box(.97,-1.216,.902,.33,.016,.018,ink,false,0,-.24);
    batch(steel,new T.MeshPhongMaterial({vertexColors:true,shininess:27,specular:0x121719}));
    batch(lit,new T.MeshBasicMaterial({vertexColors:true}));
    unit.dispose();tube.dispose();
    let lastUpdate=-1,lastMode='',lastShape='';
    const trail=[];
    function frame(t,mode,d){
      const shape=innerWidth+'x'+innerHeight;
      if(shape!==lastShape){
        lastShape=shape;
        const r=camera.aspect=innerWidth/innerHeight;
        const portrait=r<.9;
        const span=portrait?3.76/r:clamp(5.15/r,innerHeight<520?3.33:3.10,4.08);
        camera.fov=2*Math.atan(span/8)*180/Math.PI;
        camera.position.set(portrait?-1.05:.095,-4,portrait?1.27:1.59);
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
      robot.root.visible=true;
      robot.root.position.set(-.83,-1.61,.186);
      robot.root.rotation.set(0,0,Math.PI/2);
      robot.root.scale.setScalar(1);
      robot.steer(t,0,0,0,true,true);
      robot.head.rotation.set(.01*Math.sin(.7*t),-.09+.045*Math.sin(1.15*t),-.22+.135*Math.sin(t*.69));
    }
    return {scene,camera,monitor,selector:selector.mesh,frame,operator,aspect};
  }

  function drawSelector(panel,mode){
    const c=panel.c;
    c.fillStyle='#050c11';c.fillRect(0,0,1200,180);
    for(const [i,key] of keys.entries()){
      const on=key===mode || (mode==='encounter'&&key==='team');
      const x=i*400;
      c.fillStyle=on?'#134546':'#14252f';c.fillRect(x+6,6,388,168);
      c.fillStyle=on?'#79fada':'#395663';c.fillRect(x+7,7,386,8);
      c.fillStyle=on?'#7bf9d8':'#81a4b1';
      c.textBaseline='middle';c.textAlign='left';
      c.font='600 46px Consolas,monospace';
      c.fillText('0'+(i+1),x+36,95);
      c.fillStyle=on?'#e3fff4':'#cadce0';c.font='600 56px "Microsoft YaHei",sans-serif';
      c.fillText(names[key],x+121,94);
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
  }
  function instruments(compass,plot,header,mode,d,trail){
    const boat=d.boat,heading=boat.heading||0,deg=(heading*180/Math.PI%360+360)%360;
    const speed=Math.hypot(boat.u||0,boat.v||0);
    const white='#e7f3f5',amber='#ffbf66',mint='#59edd5',mid='#86a9b7';
    const label=(c,s,x,y,size,color=white,align='left')=>{
      c.fillStyle=color;c.font='600 '+size+'px Consolas,"Microsoft YaHei",sans-serif';
      c.textBaseline='middle';c.textAlign=align;c.fillText(s,x,y);
    };
    const line=(c,x,y,u,v,col,width=1)=>{
      c.strokeStyle=col;c.lineWidth=width;c.beginPath();c.moveTo(x,y);c.lineTo(u,v);c.stroke();
    };
    const circle=(c,x,y,r,col,width=1)=>{
      c.strokeStyle=col;c.lineWidth=width;c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.stroke();
    };
    const c=header.c;
    c.fillStyle='#101e26';c.fillRect(0,0,1920,66);
    label(c,'PIER  02',24,35,37,amber);
    label(c,'海事观察室',225,35,32);
    label(c,names[mode]+'   /   '+d.title,960,35,34,white,'center');
    label(c,d.paused?'Ⅱ  暂停':'●  LIVE',1894,35,32,d.paused?amber:mint,'right');
    header.tex.needsUpdate=true;
    const a=compass.c,b=plot.c;
    for(const panel of [a,b]){
      panel.fillStyle='#071822';panel.fillRect(0,0,384,384);
      line(panel,18,48,366,48,'#315363',2);
      line(panel,18,316,366,316,'#315363',2);
    }
    label(a,'HDG',17,25,26,mid);
    label(a,deg.toFixed(1)+'°',365,26,32,mint,'right');
    circle(a,192,181,109,'#476b78',2);
    for(let i=0;i<72;i++){
      const theta=Math.PI*i/36,x=Math.sin(theta),y=-Math.cos(theta);
      const len=i%9===0?91:i%3===0?96:102;
      line(a,192+len*x,181+len*y,192+109*x,181+109*y,mid,2);
      if(i%18===0)label(a,'NESW'[i/18],192+77*x,181+77*y,23,i?white:amber,'center');
    }
    function marker(ctx,x,y,h,col,s){
      ctx.save();ctx.translate(x,y);ctx.rotate(h);ctx.fillStyle=col;
      ctx.beginPath();ctx.moveTo(0,-s);ctx.lineTo(.47*s,.72*s);ctx.lineTo(0,.46*s);
      ctx.lineTo(-.47*s,.72*s);ctx.closePath();ctx.fill();ctx.restore();
    }
    marker(a,192,181,heading,mint,46);
    label(a,'SOG',17,350,26,mid);
    label(a,speed.toFixed(2)+' m/s',365,350,33,white,'right');
    compass.tex.needsUpdate=true;
    label(b,mode==='subsea'?'PL-01':'TRACK',17,25,26,mid);
    const range=mode==='encounter'?60:mode==='team'?22:mode==='subsea'?18:42;
    label(b,range+' m',365,24,26,mint,'right');
    b.save();b.beginPath();b.rect(0,51,384,262);b.clip();
    for(let j=-5;j<=5;j++){
      line(b,192+j*42,49,192+j*42,314,'#1c3b48',1);
      line(b,0,182+j*42,384,182+j*42,'#1c3b48',1);
    }
    for(const radius of [42,84,126])circle(b,192,182,radius,'#30616a',2);
    const x=e=>192+(e-boat.east)*126/range,y=n=>182-(n-boat.north)*126/range;
    const path=(pts,color,w)=>{
      b.strokeStyle=color;b.lineWidth=w;b.beginPath();
      for(const p of pts)b.lineTo(x(p[0]),y(p[1]));
      b.stroke();
    };
    if(mode==='subsea')path(d.env.pipelinePoints,amber,5);
    const last=trail[trail.length-1];
    if(!last || Math.hypot(last[0]-boat.east,last[1]-boat.north)>.15)trail.push([boat.east,boat.north]);
    if(trail.length>180)trail.shift();
    path(trail,'#60bdbe',3);
    for(const m of d.env.escortMembers||[]){
      const vessel=m.boat||m;
      if(vessel!==boat&&Number.isFinite(vessel.east+vessel.north))
        marker(b,x(vessel.east),y(vessel.north),vessel.heading,amber,13);
    }
    marker(b,192,182,heading,mint,17);
    b.restore();
    if(mode==='subsea'){
      label(b,'DEPTH',17,350,24,mid);label(b,Math.max(0,-boat.z).toFixed(1)+' m',365,350,32,white,'right');
    }else {
      label(b,'E '+boat.east.toFixed(1),17,350,26,white);
      label(b,'N '+boat.north.toFixed(1),365,350,26,white,'right');
    }
    plot.tex.needsUpdate=true;
  }
})(window);
