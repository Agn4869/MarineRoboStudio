// PL-01 service spur. The removable spool is separate from the live pipeline.
window.createSpoolTransfer = function(T, {scene,env,kit,el,aim,drive,paint}) {
  const V=(...a)=>new T.Vector3(...a);
  const {origin:p, angle, offset}=env.serviceBay;
  const root=new T.Group(), scale=kit.group.scale.x;
  root.name='PL-01 • service cradles';
  scene.add(root);
  root.rotation.z=angle;
  root.position.set(p.x,p.y,0);
  root.translateY(offset);
  root.scale.setScalar(scale);
  root.updateMatrixWorld(true);
  const world=(...xyz)=>V(...xyz).applyMatrix4(root.matrixWorld);
  const bed=(x,y)=>{const v=world(x,y,0);return env.seabedZ(v.x,v.y)/scale;};
  kit.group.traverse(m=>{if(m.material)env.submerged(m.material);});

  const spool=new T.Group(), saddles=new T.Group();
  root.add(spool,saddles);
  function add(group,geometry,c,x,y,z){
    const obj=new T.Object3D();
    obj.position.set(x,y,z);
    obj.geometry=geometry;
    obj.tint=c;
    group.add(obj);
    return obj;
  }
  const steel=0x9ba1a5,edge=0xc2c8c8,iron=0x444b50,coal=0x182832,amber=0xde982a;
  const tube=(y,r,d,c,x=0,z=0,n=48)=>add(spool,new T.CylinderGeometry(r,r,d,n),c,x,y,z);
  const block=(g,x,y,z,w,d,h,c)=>add(g,new T.BoxGeometry(w,d,h),c,x,y,z);
  tube(0,.087,1.245,0x565a5d);
  tube(0,.089,.456,0x42494c);
  tube(0,.09,.078,amber);
  for(const s of [-1,1]){
    tube(s*.258,.092,.074,steel);tube(s*.258,.094,.044,amber);
    tube(s*.466,.089,.019,0x80b1ad);
    tube(s*.552,.092,.07,steel);tube(s*.598,.103,.024,iron);
    tube(s*.624,.131,.044,edge);tube(s*.648,.125,.006,steel);
    tube(s*.652,.084,.012,edge);
    tube(s*.66,.076,.008,coal);
    tube(s*.666,.032,.012,0x5b4a33);
    tube(s*.673,.025,.006,0x9f773d);
    for(let k=0;k<6;k++){
      let v=k*Math.PI/3;
      tube(s*.666,.004,.01,edge,.051*Math.cos(v),.051*Math.sin(v),10);
    }
    for(let i=0;i<12;i++){
      let a=i*Math.PI/6;
      tube(s*.625,.0105,.082,iron,.106*Math.cos(a),.106*Math.sin(a),6);
      tube(s*.665,.007,.005,edge,.106*Math.cos(a),.106*Math.sin(a),10);
    }
    tube(s*.1256,.0265,.174,amber,0,.236);
    for(const q of [-1,1]){
      const y=s*.1256+q*.066;
      tube(y,.039,.016,steel,0,.236);
      block(spool,0,y,.146,.078,.016,.18,steel);
      tube(y,.016,.023,iron,0,.236,6);
      tube(y,.092,.026,iron);
    }
  }
  const travel=2.45;
  const base=[0,travel].map(x=>{
    const top=Math.max(...[-.66,-.45,0,.45,.66].map(y=>bed(x,y)))+.22;
    for(const s of [-1,1]){
      const y=s*.407;
      const h=top-bed(x,y)+.064;
      block(saddles,x,y,top-h/2-.171,.185,.086,h+.12,iron);
      block(saddles,x,y,top-.116,.312,.119,.045,steel);
      block(saddles,x,y,top-.092,.174,.105,.012,coal);
      for(const side of [-1,1]){
        block(saddles,x+side*.117,y,top-.068,.038,.123,.119,amber).rotation.y=side*.37;
        block(saddles,x+side*.094,y,top-.066,.014,.126,.094,coal).rotation.y=side*.37;
      }
    }
    return top;
  });
  // Single draw for each rigid assembly, including the fasteners.
  for(const group of [spool,saddles]){
    const mat=env.submerged(new T.MeshPhongMaterial({vertexColors:true,shininess:36,specular:0x2a3032}));
    window.bakeVesselParts(T,group,mat);
  }
  const cn=document.createElement('canvas');
  cn.width=cn.height=96;
  const ctx=cn.getContext('2d'), gr=ctx.createRadialGradient(48,48,0,48,48,48);
  gr.addColorStop(0,'#000');gr.addColorStop(.67,'#0005');gr.addColorStop(1,'#0000');
  ctx.fillStyle=gr;ctx.fillRect(0,0,96,96);
  const sm=new T.Mesh(new T.PlaneGeometry(.69,1.95,8,16),
    new T.MeshBasicMaterial({map:new T.CanvasTexture(cn),transparent:true,opacity:.34,depthWrite:false}));
  root.add(sm);
  // Bake a narrow strip of bathymetry once. Interpolate the moving shadow
  // on that strip rather than re-evaluating the terrain every frame.
  const pos=sm.geometry.attributes.position;
  const ground=Array.from({length:25},(_,i)=>Float32Array.from({length:pos.count},(_,k)=>
    bed(travel*i/24+pos.getX(k),pos.getY(k))+.014));
  function shadow(x,h){
    sm.material.opacity=.42-.32*h;
    if(sm.userData.x===x)return;
    sm.userData.x=sm.position.x=x;
    const t=T.MathUtils.clamp(x*24/travel,0,24), i=Math.min(23,Math.floor(t));
    for(let k=0;k<pos.count;k++)pos.setZ(k,T.MathUtils.lerp(ground[i][k],ground[i+1][k],t-i));
    pos.needsUpdate=true;
    sm.geometry.computeBoundingSphere();
  }

  const panel=document.createElement('section');
  panel.id='spoolWork';
  panel.setAttribute('aria-label','水下双臂作业');
  panel.innerHTML='<div><strong>双臂搬运</strong><output aria-live="polite"></output>'+
    '<button data-zoom title="切换作业镜头"></button></div>'+
    '<footer><button data-next></button><button data-auto></button><button data-free>自由航行</button></footer>'+
    '<button data-enter>进入管段搬运</button>';
  el('sceneTasks').prepend(panel);
  const find=attr=>panel.querySelector('[data-'+attr+']');
  const status=panel.querySelector('output');
  const actions=['下探','合爪','提起','移送','落座','松爪','收臂'];
  const times=[1.45,.91,1.56,4.8,1.52,.92,1.4];
  const tcp=['A','B'].map(a=>kit.group.getObjectByName(a+'_gripper_tcp'));
  const focus=V(), inv=new T.Matrix4(), centre=V();
  let boat, inputs, active=false, auto=false, moving=false, closeup=false;
  let phase=0, elapsed=0, from=0, error=false;
  function display(){
    panel.classList.toggle('working',active);
    find('zoom').textContent=closeup?'全景':'特写';
    find('next').disabled=moving;
    find('next').textContent=phase===7?'反向搬运':actions[phase];
    find('auto').textContent=moving?'暂停':phase===7?'自动返回':elapsed?'继续搬运':'自动搬运';
    const route=from?'B → A':'A → B';
    status.textContent=route+'   '+(error?'未对准':phase===7?'已完成':elapsed&&!moving?'暂停':
      moving?actions[phase]+'中':['待命','已对准','已夹紧','已提起','已移送','已落座','已释放'][phase]);
  }
  function joint(i,q){
    const input=inputs[i], val=Math.round(q*180/Math.PI);
    if(+input.value===val)return;
    input.value=val;
    input.nextElementSibling.value=input.value+'°';
    paint(input);
  }
  // Solve the vehicle's station-keeping offset from the real tool frames.
  // Both jaws must be on their own lifting bar before moving the load.
  function frame(dt){
    const k=Math.min(1,elapsed/(times[phase]||1));
    const ease=k*k*(3-2*k);
    const part=i=>phase>i?1:phase===i?ease:0;
    const lift=part(2)-part(4), grip=part(1)-part(5), away=1-part(0)+part(6);
    const t=from?1-part(3):part(3), x=travel*t;
    const z=T.MathUtils.lerp(base[0],base[1],t)+.504*lift;
    const j2=-.562-.364*lift-.092*away, j3=1.504-.137*lift-.182*away;
    for(let i=0;i<2;i++){
      const q=[0,i?-j2:j2,j3,Math.PI/2,.63-.68*grip];
      kit.setArmPose(i?'B':'A',q);
      q.forEach((v,k)=>joint(i*5+k,v));
    }
    kit.group.updateWorldMatrix(true,false);
    inv.copy(kit.group.matrixWorld).invert();
    const tips=tcp.map(link=>link.localToWorld(V(-.005,.0009,.001)).applyMatrix4(inv));
    centre.copy(tips[0]).lerp(tips[1],.5);
    const body=V(x-.11*away,0,z+.236+.192*away).sub(centre);
    const here=world(body.x,body.y,body.z);
    const dx=here.x-boat.east, dy=here.y-boat.north;
    boat.u=dt?(dx*Math.cos(angle)+dy*Math.sin(angle))/dt:0;
    boat.vz=dt?(here.z-boat.z)/dt:0;
    boat.v=boat.r=boat.roll=boat.pitch=boat.vRoll=boat.vPitch=0;
    boat.east=here.x;boat.north=here.y;boat.z=here.z;
    boat.heading=Math.PI/2-angle;
    if(phase===1 && k===1){
      const contacts=tips.map(v=>v.add(body).sub(spool.position));
      error=contacts[0].y*contacts[1].y>=0 || contacts.some(v=>
        Math.hypot(v.x,Math.abs(v.y)-.1256,v.z-.236)>.021);
    }
    if(!error && phase>=2 && phase<=4){
      spool.position.copy(centre).add(body);
      spool.position.z-=.236;
    }
    shadow(spool.position.x,lift);
    focus.copy(world(x-(closeup ? .04 : .29),0,z+(closeup ? .27 : .67-.2*lift)));
  }
  function step(dt){
    if(!active||!moving||!dt)return;
    elapsed+=dt;
    frame(dt);
    if(elapsed<times[phase])return;
    elapsed=0;
    if(!error)phase++;
    if(error||!auto||phase===7){
      auto=moving=false;
      boat.u=boat.vz=0;
    }
    display();
  }
  function start(continuous){
    if(phase===7){from=1-from;phase=0;}
    auto=continuous;
    moving=true;
    display();
  }
  function run(enabled){
    if(enabled===active)return;
    active=root.visible=enabled;
    auto=moving=closeup=false;
    phase=elapsed=from=0;
    error=false;
    inputs=[...el('manipulator').querySelectorAll('input')];
    for(const e of [...inputs,el('manipulator').querySelector('button')])e.disabled=active;
    drive(enabled);
    if(active){
      spool.position.set(0,0,base[0]);
      frame(0);
      aim(angle,false);
    }
    display();
  }
  find('zoom').onclick=()=>{closeup=!closeup;frame(0);aim(angle,closeup);display();};
  find('next').onclick=()=>start(false);
  find('auto').onclick=()=>{
    if(!moving)return start(true);
    moving=auto=false;boat.u=boat.vz=0;display();
  };
  find('free').onclick=()=>run(false);
  find('enter').onclick=()=>run(true);
  return {
    focus,step,
    get active(){return active;},
    select(b,enabled){
      boat=b;
      panel.hidden=false;
      root.visible=false;
      run(enabled);
      display();
    },
    leave(){
      run(false);
      panel.hidden=true;
      boat=null;
    }
  };
};
