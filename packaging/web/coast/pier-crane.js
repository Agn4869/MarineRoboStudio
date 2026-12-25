// Pier 02, ENU metres. The cargo array is shared with the captain's collision
// queries. Every drive is rate limited, including assisted pick and place.
(function(global){
  'use strict';
  const X=24.37,Y=-31.7,deck=1.82;
  const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
  const towards=(a,b,step)=>a+clamp(b-a,-step,step);
  const polar=(x,y)=>({radius:Math.hypot(x-X,y-Y),yaw:Math.atan2(y-Y,x-X)});
  const gap=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);

  // Raising the lower arm as the sleeves retract keeps the cable clear
  // of the winch. Solve backwards for outreach in metres, not screen pixels.
  function linkage(t){
    const angle=.56*t,slide=2.14*t,c=Math.cos(angle),s=Math.sin(angle);
    function project(x,z){
      return {r:-.144+(x+.144)*c-(z-3.932)*s,z:3.932+(x+.144)*s+(z-3.932)*c};
    }
    const tip=project(6.342-slide,6.155+slide*.245);
    return {angle,slide,tip,pin:project(3.26,6.807)};
  }
  function poseAt(r){
    let a=0,b=1;
    for(let j=0;j<17;j++){
      const m=(a+b)*.5;
      if(linkage(m).tip.r>r)a=m;else b=m;
    }
    return linkage((a+b)*.5);
  }

  function makeDrive(cargo){
    const slots=cargo.map(([x,y])=>({x,y}));
    slots.push({x:26.87,y:-30.83},{x:28.49,y:-30.83});
    const boxes=cargo.map(([x,y,h],i)=>({i,x,y,h,z:deck,bay:i}));
    const state={...polar(boxes[0].x,boxes[0].y),z:4.48,x:boxes[0].x,y:boxes[0].y,
      load:null,job:null,placed:0,message:'',notice:0};
    const reach=(yaw)=>Math.min(5.45,4.76/Math.cos(yaw),
      Math.sin(yaw)<0 ? -3.56/Math.sin(yaw) : 2.08/Math.sin(yaw));
    const align=b=>b.h+.18+.54;
    const pickLevel=b=>deck+align(b);
    const nearest=items=>items.reduce((best,b)=>!best||gap(state,b)<gap(state,best)?b:best,null);
    const height=()=>state.z-(state.load?align(state.load):.165)-deck;
    const clear=(p,b=state.load)=>boxes.every(q=>b===q||Math.abs(p.x-q.x)>1.31||Math.abs(p.y-q.y)>1.26);
    const legal=p=>{
      const q=polar(p.x,p.y);
      // atan2/hypot round trips at a hard stop can differ by a few ulps.
      const eps=1e-8;
      return q.yaw>=-1.40-eps && q.yaw<=.62+eps && q.radius>=2.39-eps && q.radius<=reach(q.yaw)+eps;
    };
    function warn(message){state.message=message;state.notice=1.65;return false;}
    function aim(index){
      const load=state.load;
      const dest=load?slots[index]:boxes[index];
      if(!dest||!legal(dest))return warn('超出作业范围');
      if(load&&!clear(dest))return warn('此处有货物，请选择空位');
      const onSpot=gap(state,dest)<.035;
      state.job={dest,index,drop:!!load,phase:onSpot?'lower':'clear',...polar(dest.x,dest.y)};
      state.notice=0;
      return true;
    }
    function action(){
      if(state.job){state.job=null;return warn('已制动 · 可重新选点');}
      const list=state.load?slots:boxes;
      const choice=nearest(list);
      if(gap(state,choice)>.53)return warn(state.load?'请对准空货位，或点选空位':'请对准木箱，或点选箱号');
      return aim(list.indexOf(choice));
    }
    function follow(){
      const d=state;
      d.x=X+d.radius*Math.cos(d.yaw);d.y=Y+d.radius*Math.sin(d.yaw);
      if(d.load){
        const b=d.load;
        b.x=d.x;b.y=d.y;b.z=Math.max(deck,d.z-align(b));
        cargo[b.i][0]=b.x;cargo[b.i][1]=b.y;
      }
    }
    // Elevate before traversing. Compare the complete crate footprint, so
    // travelling over its neighbour cannot lower a pallet through the stack.
    function lowerLimit(){
      if(state.load){
        const b=state.load;
        let floor=deck;
        for(const q of boxes)if(q!==b&&Math.abs(q.x-state.x)<1.31&&Math.abs(q.y-state.y)<1.26)
          floor=Math.max(floor,q.z+.18+q.h+.135);
        return floor+align(b);
      }
      let z=deck+.18;
      for(const q of boxes)if(Math.abs(q.x-state.x)<.78&&Math.abs(q.y-state.y)<.75)
        z=Math.max(z,pickLevel(q));
      return z;
    }
    function tick(dt,turn=0,extension=0,lift=0){
      const d=state;
      d.notice=Math.max(0,d.notice-dt);
      if(turn||extension||lift){d.job=null;d.notice=0;}
      const job=d.job;
      const travel=d.load?5.52:4.35;
      if(job){
        if(job.phase==='clear'){
          d.z=towards(d.z,travel,1.46*dt);
          if(d.z===travel)job.phase='swing';
        }else if(job.phase==='swing'){
          d.yaw=towards(d.yaw,job.yaw,.64*dt);
          d.radius=Math.min(reach(d.yaw),towards(d.radius,job.radius,1.58*dt));
          if(d.yaw===job.yaw&&d.radius===job.radius)job.phase='lower';
        }else if(job.phase==='lower'){
          const box=job.drop?d.load:job.dest;
          d.yaw=towards(d.yaw,job.yaw,.42*dt);
          d.radius=towards(d.radius,job.radius,dt);
          const level=pickLevel(box);
          d.z=towards(d.z,level,dt*1.13);
          follow();
          if(d.z===level&&d.yaw===job.yaw&&d.radius===job.radius){
            if(job.drop){
              if(!clear(job.dest)){d.job=null;return warn('货位已占用');}
              job.returned=box.bay===job.index;
              if(!job.returned)d.placed++;
              box.bay=job.index;
              d.load=null;
            }else d.load=box;
            job.phase='raise';
          }
        }else{
          const level=d.load?5.52:4.36;
          d.z=towards(d.z,level,1.28*dt);
          if(d.z===level){
            d.job=null;
            if(job.drop)warn(job.returned?'已放回原位':'已放稳 · 可继续吊运');
          }
        }
      }else if(turn||extension||lift){
        if(turn||extension){
          if(d.z<travel-.001){
            d.z=towards(d.z,travel,1.32*dt);
            warn('正在起升至横移高度');
          }else{
            d.yaw=clamp(d.yaw+turn*dt*.54,-1.40,.62);
            d.radius=clamp(d.radius+extension*dt*1.23,2.39,reach(d.yaw));
          }
        }
        follow();
        const min=lowerLimit(),max=Math.min(5.78,poseAt(d.radius).tip.z-.99);
        const z=d.z+(turn||extension?Math.max(lift,0):lift)*dt*1.13;
        if(z<min-.001)warn(d.load?'已到下限 · 对准货位后落箱':'已到下限 · 对准箱顶后挂钩');
        d.z=clamp(z,min,max);
      }else return false;
      follow();
      return true;
    }
    return {state,slots,boxes,aim,action,clear,legal,height,tick};
  }
  global.createHoistDrive=makeDrive;

  global.createPierCrane=function({T,env,pier,cargo,crates,turn,shoulder,mid,end,wire,fall,hook,rams,sling}){
    const drive=makeDrive(cargo),d=drive.state;
    let castAge=0,pendingShadow=false;
    function sync(){
      const {angle,slide,tip,pin}=poseAt(d.radius);
      turn.rotation.z=d.yaw;
      shoulder.rotation.y=-angle;
      mid.position.set(-slide*.5,0,slide*.1225);
      end.position.set(-slide,0,slide*.245);
      const dx=4.573-slide,dz=-1.164+slide*.245;
      wire.rotation.y=-Math.atan2(dz,dx);wire.scale.x=Math.hypot(dx,dz);
      rams.rotation.y=-Math.atan2(pin.z-3.741,pin.r-.545);
      rams.scale.x=Math.hypot(pin.z-3.741,pin.r-.545);
      hook.position.set(d.radius,0,d.z);
      fall.position.set(d.radius,0,d.z+.49);
      fall.scale.z=tip.z-d.z-.49;
      sling.visible=!!d.load;sling.position.set(d.x,d.y,d.z);
      for(const b of drive.boxes)crates[b.i].position.set(b.x,b.y,b.z);
    }
    sync();
    // The two clear positions and each vacated pallet become landing bays.
    const guides=new T.Group();
    guides.name='Crane landing marks';guides.visible=false;pier.add(guides);
    const guideMaterial=new T.MeshBasicMaterial({color:0xffbd3e});
    const padGeometry=new T.BoxGeometry(.32,.055,.012);
    const pads=drive.slots.map(({x,y})=>{
      const pad=new T.Group();pad.position.set(x,y,deck+.012);
      for(const a of [-1,1])for(const b of [-1,1]){
        for(const upright of [false,true]){
          const bar=new T.Mesh(padGeometry,guideMaterial);
          bar.position.set(a*(upright ? .653 : .52),b*(upright ? .49 : .624),0);
          if(upright)bar.rotation.z=Math.PI/2;
          pad.add(bar);
        }
      }
      guides.add(pad);return pad;
    });
    const sight=new T.Mesh(new T.RingGeometry(.185,.218,28),new T.MeshBasicMaterial({
      color:0xffdc85,transparent:true,opacity:.93,depthTest:false,depthWrite:false
    }));
    sight.renderOrder=32;guides.add(sight);

    const ui=document.createElement('div');
    ui.id='pierHoist';ui.hidden=true;
    const moves=[['a','左转'],['d','右转'],['w','伸臂'],['s','收臂'],['q','降钩'],['e','升钩']];
    ui.innerHTML=`
      <section id="hoistReadout">
        <div><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 3v5l4 3 4-3V3M8 6h8M12 11v3c7 2 2 10-3 6-1-1-1-2-1-4l2 1"/></svg>码头吊机 <small>PIER 02</small></div>
        <span>作业半径 <b></b></span><span id="hoistLevel"><em>吊钩净高</em> <b></b></span><span>已搬运 <b></b></span>
      </section>
      <button id="hoistExit">退出操作 <kbd>Esc</kbd></button>
      <div id="hoistTags"></div>
      <div id="hoistControls">
        <span role="status" id="hoistHelp"></span>
        <div>${moves.map(([key,label])=>'<button data-hoist="'+key+'"><kbd>'+key.toUpperCase()+'</kbd>'+label+'</button>').join('')}
          <button id="hoistLatch"><kbd>空格</kbd><span></span></button>
        </div>
      </div>`;
    document.body.appendChild(ui);
    const el=id=>ui.querySelector('#'+id);
    const readout=ui.querySelectorAll('#hoistReadout b');
    const help=el('hoistHelp'),action=el('hoistLatch').querySelector('span');
    const labelZ=new T.Vector3(),touch=new Set(),buttons=Array.from(ui.querySelectorAll('[data-hoist]'));
    let active=false,exit,orbit=-2.12,pitch=.73,distance=10.9,drag=null,halted=false;
    function choose(i){
      if(halted||d.job)return;
      drive.aim(i);
    }
    const tags=drive.slots.map((_,i)=>{
      const node=document.createElement('button');
      node.type='button';node.dataset.bay=i;
      node.onclick=()=>choose(i);
      el('hoistTags').appendChild(node);
      return node;
    });
    for(const b of buttons){
      const code='Key'+b.dataset.hoist.toUpperCase();
      b.onpointerdown=e=>{
        if(e.button!==0)return;
        e.preventDefault();b.setPointerCapture(e.pointerId);touch.add(code);
      };
      b.onlostpointercapture=b.onpointercancel=b.onpointerup=()=>touch.delete(code);
    }
    el('hoistExit').onclick=()=>exit?.();
    el('hoistLatch').onclick=()=>{if(!halted)drive.action();};
    const set=(node,value)=>{if(node.textContent!==value)node.textContent=value;};
    function display(camera,keys){
      const carrying=!!d.load,job=d.job;
      set(readout[0],d.radius.toFixed(2)+' m');
      set(el('hoistLevel').firstElementChild,carrying?'箱底净高':'吊钩净高');
      set(readout[1],Math.max(0,drive.height()).toFixed(2)+' m');
      set(readout[2],String(d.placed)+' 箱次');
      set(action,job?'制动':carrying?'落箱':'挂钩');
      const phase={clear:'起升避让',swing:'回转对位',lower:job?.drop?'下放货物':'下降挂钩',raise:job?.drop?'收回吊钩':'起吊木箱'};
      const instruction=carrying?'点击空位落箱，或手动对位后按空格':'点击木箱自动起吊，或手动对位后按空格';
      set(help,halted?'仿真已暂停 · 点击顶栏继续':job?phase[job.phase]+'  ·  空格制动':d.notice>0?d.message:instruction);
      for(const b of buttons)b.classList.toggle('held',keys.has('Key'+b.dataset.hoist.toUpperCase()));
      let under=deck;
      for(const b of drive.boxes)if(b!==d.load&&Math.abs(b.x-d.x)<.6&&Math.abs(b.y-d.y)<.58)under=b.z+b.h+.19;
      sight.position.set(d.x,d.y,under+.02);sight.visible=!job;
      for(let i=0;i<tags.length;i++){
        const node=tags[i],slot=drive.slots[i],b=drive.boxes[i];
        const empty=drive.clear(slot);
        pads[i].visible=empty;
        const show=carrying?empty:!!b;
        node.hidden=!show || !!job || halted;
        if(node.hidden)continue;
        const item=carrying?slot:b;
        labelZ.set(item.x,item.y,carrying?deck+.05:b.z+b.h+.26).project(camera);
        node.hidden=Math.abs(labelZ.x)>.97||Math.abs(labelZ.y)>.92||Math.abs(labelZ.z)>1;
        const label=carrying?(i===d.load.bay?'归位':'放置'):String(i+1).padStart(2,'0');
        set(node,label);
        node.title=carrying?'将木箱放到此处':'起吊木箱 '+label;
        node.classList.toggle('drop',carrying);
        node.classList.toggle('ready',gap(item,d)<.53);
        node.style.left=(50+50*labelZ.x)+'%';node.style.top=(50-50*labelZ.y)+'%';
      }
    }
    const cast=new T.Raycaster(),pointer=new T.Vector2();
    function pointRay(e,camera){
      const rect=e.target.getBoundingClientRect();
      pointer.set((e.clientX-rect.left)/rect.width*2-1,1-(e.clientY-rect.top)/rect.height*2);
      cast.setFromCamera(pointer,camera);
    }
    // Pick the rotating ladder as a continuous surface, including the gaps
    // between rungs. The fixed column shares a material batch with the pier.
    const ladder=new T.Box3(new T.Vector3(-1.24,-1.20,1.82),new T.Vector3(-.98,-.50,3.27));
    const column=new T.Box3(new T.Vector3(-.73,-.73,1.82),new T.Vector3(.73,.73,3.23));
    function hitMachine(e,camera){
      pointRay(e,camera);
      const local=cast.ray.clone().applyMatrix4(new T.Matrix4().copy(turn.matrixWorld).invert());
      return local.intersectsBox(ladder)||local.intersectsBox(column)||cast.intersectObject(turn,true).length>0;
    }
    function tap(e,camera){
      if(!active||d.job||halted)return;
      pointRay(e,camera);
      if(!d.load){
        const hit=cast.intersectObjects(crates,true)[0];
        if(hit)choose(crates.indexOf(hit.object.parent));
      }else{
        const v=new T.Vector3();
        if(!cast.ray.intersectPlane(new T.Plane(new T.Vector3(0,0,1),-deck),v))return;
        const i=drive.slots.findIndex(s=>gap(v,s)<.794);
        if(i>=0)choose(i);
      }
    }
    function frame(dt,t,camera,keys,model,pos,paused){
      halted=paused||document.body.classList.contains('chart-open');
      if(halted){keys.clear();touch.clear();}
      const input=code=>Number(keys.has(code)||touch.has(code));
      const speed=keys.has('ShiftLeft')||keys.has('ShiftRight') ? .34 : 1;
      const moved=!halted && drive.tick(dt*speed,input('KeyA')-input('KeyD'),input('KeyW')-input('KeyS'),input('KeyE')-input('KeyQ'));
      if(moved){sync();pendingShadow=true;}
      castAge+=dt;
      if(pendingShadow&&(castAge>=.17||!moved)){
        env.islandShadowsDirty=true;
        pendingShadow=false;castAge=0;
      }
      const c=Math.cos(d.yaw),s=Math.sin(d.yaw);
      pos.x=X-.404*c+.932*s;pos.y=Y-.404*s-.932*c;pos.z=3.257;pos.yaw=d.yaw;
      model.root.visible=true;model.root.position.set(pos.x,pos.y,pos.z);
      model.root.rotation.set(0,0,d.yaw);model.root.scale.setScalar(1);
      model.steer(t,0,0,0,true,true);
      const r=distance*Math.max(1,1.32/camera.aspect);
      camera.position.set(26.31+r*Math.cos(orbit)*Math.cos(pitch),-32.6+r*Math.sin(orbit)*Math.cos(pitch),4.62+r*Math.sin(pitch));
      camera.lookAt(26.31,-32.6,4.62);camera.updateMatrixWorld();
      display(camera,keys);
    }
    return {
      get active(){return active;},
      hitMachine,
      near(pos){return pos.z>1.5&&pos.z<2.25&&pos.x>22.2&&pos.y> -36&&Math.hypot(pos.x-X,pos.y-Y)<5.25;},
      enter(onExit){
        active=true;exit=onExit;ui.hidden=false;guides.visible=true;
        document.body.classList.add('hoist-mode');
      },
      leave(){
        if(!active)return;
        active=false;exit=null;ui.hidden=true;guides.visible=false;
        d.job=null;d.notice=0;drag=null;touch.clear();
        env.islandShadowsDirty=true;
        document.body.classList.remove('hoist-mode');
      },
      action(){if(!halted)drive.action();},
      stop(){touch.clear();drag=null;d.job=null;},
      cancelDrag(){drag=null;},
      dragStart(e){drag={sx:e.clientX,sy:e.clientY,x:e.clientX,y:e.clientY};},
      dragMove(e){
        if(!drag)return;
        orbit-=(e.clientX-drag.x)*.005;
        pitch=clamp(pitch+(e.clientY-drag.y)*.005,.19,1.42);
        drag.x=e.clientX;drag.y=e.clientY;
      },
      dragEnd(e,camera){
        if(drag&&Math.hypot(e.clientX-drag.sx,e.clientY-drag.sy)<5)tap(e,camera);
        drag=null;
      },
      zoom(delta){distance=clamp(distance*Math.exp(delta*.001),6.2,17);},
      frame
    };
  };
})(window);
