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
    const top=b=>b.z+.18+b.h;
    const align=b=>b.h+.18+.54;
    const ceiling=r=>poseAt(r).tip.z-.75;
    const exposed=b=>b!==state.load&&!boxes.some(q=>q!==state.load&&q!==b&&q.z>b.z&&gap(q,b)<.01);
    const nearest=items=>items.reduce((best,b)=>!best||gap(state,b)<gap(state,best)?b:best,null);
    const overlaps=(p,b)=>Math.abs(p.x-b.x)<1.31&&Math.abs(p.y-b.y)<1.26;
    const clear=(p,b=state.load)=>boxes.every(q=>b===q||!overlaps(p,q));
    const legal=p=>{
      const q=polar(p.x,p.y), eps=1e-8;
      return q.yaw>=-1.40-eps && q.yaw<=.62+eps && q.radius>=2.39-eps && q.radius<=reach(q.yaw)+eps;
    };
    // The timber skids straddle the lifting eyes. Only a centred stack
    // has a bearing surface. Partial overlaps are never treated as a floor.
    function landing(p){
      const base=boxes.find(b=>exposed(b)&&gap(p,b)<=.28);
      const {x,y}=base||p;
      const dest={x,y,z:base?top(base):deck,base};
      if(!legal(dest))dest.error='超出吊臂范围，请向内选点';
      else if(nearLamp(dest))dest.error='请避开甲板灯柱';
      else if(!base&&!clear(dest))dest.error='木箱边缘重叠，请点箱顶叠放或移到空地';
      else if(state.load&&dest.z+align(state.load)+.16>ceiling(polar(x,y).radius))
        dest.error='这里吊臂净高不足，请在靠近吊机处堆叠';
      return dest;
    }
    function warn(message){state.message=message;state.notice=1.65;return false;}
    // Plan each outer leg towards the inner arc. At the edge of the work
    // area a radial shortcut can run through the side of a tall stack.
    // Test both directions along the arc and take the first clear approach.
    function approach(point,inner,required){
      const r=point.radius;
      if(r<=inner||ceiling(r)>=required)return [];
      let limit=inner,hi=r;
      for(let i=0;i<12;i++){
        const mid=(limit+hi)/2;
        if(ceiling(mid)>=required)limit=mid;else hi=mid;
      }
      const safe=(radius,yaw)=>{
        if(yaw< -1.4||yaw>.62||radius>reach(yaw)+1e-8)return false;
        const p=position(radius,yaw);
        return !nearLamp(p)&&lowerLimit(p)+.035<=ceiling(radius);
      };
      // Go in as far as possible before slewing, leaving room for the
      // corner of the pallet. Below limit all azimuths have headroom.
      let pivot=r;
      while(pivot>limit&&safe(pivot-.04,point.yaw))pivot-=.04;
      if(pivot<=limit)return [];
      pivot=Math.min(r,pivot+.08);
      const directions=[-1,1];
      for(let step=1;directions.length;step++){
        for(let i=directions.length-1;i>=0;i--){
          const yaw=point.yaw+directions[i]*step*.018;
          if(!safe(pivot,yaw)){directions.splice(i,1);continue;}
          let radius=pivot;
          while(radius>limit&&safe(radius,yaw))radius-=.04;
          if(radius<=limit)return [
            {radius:pivot,yaw:point.yaw},{radius:pivot,yaw},{radius:inner,yaw}
          ];
        }
      }
      return null;
    }
    function start(dest){
      if(!dest||!legal(dest))return warn('超出作业范围');
      if(dest.error)return warn(dest.error);
      const target=polar(dest.x,dest.y);
      const waypoints=[];
      // A tall load can pass above a stack with the jib retracted, yet
      // run out of headroom on the outer arc. Slew on the inside in that case.
      const outer=Math.max(state.radius,target.radius);
      const required=travelHeight();
      if(required>ceiling(outer)||dest.y>-30.12||state.y>-30.12){
        const radius=Math.min(3.1,state.radius,target.radius);
        const from=approach(state,radius,required),to=approach(target,radius,required);
        if(!from||!to)return warn('吊臂净高不足，请换个方向再试');
        if(!from.length)from.push({yaw:state.yaw,radius});
        if(!to.length)to.push({yaw:target.yaw,radius});
        waypoints.push(...from,...to.reverse());
      }
      waypoints.push(target);
      state.job={dest,drop:!!state.load,phase:gap(state,dest)<1e-6?'lower':'clear',waypoints};
      state.notice=0;
      return true;
    }
    function place(x,y){
      if(!state.load||state.job)return false;
      return start(landing({x,y}));
    }
    // Keep numeric bay commands unambiguous for scripted transfers.
    // Point, touch and keyboard use actual world coordinates instead.
    function aim(index){
      if(state.job)return false;
      if(state.load){
        const slot=slots[index];
        if(!slot||!clear(slot))return warn('货位已占用');
        return place(slot.x,slot.y);
      }
      const box=boxes[index];
      if(!box||!exposed(box))return warn('请先吊走上面的木箱');
      return start(box);
    }
    function action(){
      if(state.job){state.job=null;return warn('已制动 · 可重新选点');}
      if(state.load)return place(state.x,state.y);
      const box=nearest(boxes.filter(exposed));
      if(!box||gap(state,box)>.53)return warn('请对准木箱，或点选箱号');
      return aim(box.i);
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
    function floorAt(p,load){
      let floor=deck;
      for(const b of boxes)if(b!==load&&(load?overlaps(p,b):
          Math.abs(p.x-b.x)<.78&&Math.abs(p.y-b.y)<.75))floor=Math.max(floor,top(b));
      return floor;
    }
    const height=()=>state.z-(state.load?align(state.load):.165)-floorAt(state,state.load);
    function lowerLimit(p){
      const floor=floorAt(p,state.load);
      if(state.load)return floor+align(state.load)+(floor>deck ? .135 : 0);
      return floor+(floor>deck ? .54 : .18);
    }
    // Swing above the highest stack. The cable shortens as the outreach
    // increases, so limit the elevation by the actual moving sheave.
    function travelHeight(){
      let z=state.load?5.52:4.35;
      for(const b of boxes)if(b!==state.load)
        z=Math.max(z,top(b)+(state.load?align(state.load):.54)+.18);
      return z;
    }
    const travel=()=>Math.min(travelHeight(),ceiling(state.radius));
    const position=(radius,yaw)=>({x:X+radius*Math.cos(yaw),y:Y+radius*Math.sin(yaw)});
    const nearLamp=p=>p.x>28.76&&p.y>-30.12;
    function traverse(yaw,radius,dt){
      const d=state,p=position(radius,yaw);
      const min=lowerLimit(p),max=ceiling(radius);
      if(nearLamp(p)){
        d.job=null;return warn('请收臂绕开灯柱');
      }
      if(min>max){
        d.job=null;return warn('前方堆垛过高，请收臂绕行');
      }
      if(d.z<min||d.z>max){
        d.z=towards(d.z,clamp(d.z,min,max),1.32*dt);
        if(d.z<min||d.z>max)return false;
      }
      d.yaw=yaw;d.radius=radius;
      return true;
    }
    function tick(dt,turn=0,extension=0,lift=0){
      const d=state;
      d.notice=Math.max(0,d.notice-dt);
      if(turn||extension||lift){d.job=null;d.notice=0;}
      const job=d.job;
      if(job){
        if(job.phase==='clear'){
          const z=travel();
          d.z=towards(d.z,z,1.46*dt);
          if(d.z===z)job.phase='swing';
        }else if(job.phase==='swing'){
          const target=job.waypoints[0];
          const yaw=towards(d.yaw,target.yaw,.64*dt);
          traverse(yaw,Math.min(reach(yaw),towards(d.radius,target.radius,1.58*dt)),dt);
          if(Math.abs(d.yaw-target.yaw)<1e-8&&Math.abs(d.radius-target.radius)<1e-8){
            job.waypoints.shift();
            if(!job.waypoints.length)job.phase='lower';
          }
        }else if(job.phase==='lower'){
          const box=job.drop?d.load:job.dest;
          const level=job.dest.z+align(box);
          d.z=towards(d.z,level,dt*1.13);
          follow();
          if(d.z===level){
            if(job.drop){
              job.returned=gap(box,d.origin)<.01&&Math.abs(box.z-d.origin.z)<.01;
              if(!job.returned)d.placed++;
              box.bay=slots.findIndex(s=>gap(s,box)<.01);
              d.load=null;
            }else{
              d.origin={x:box.x,y:box.y,z:box.z};
              d.load=box;
            }
            job.phase='raise';
          }
        }else{
          const level=travel();
          d.z=towards(d.z,level,1.28*dt);
          if(d.z===level){
            d.job=null;
            if(job.drop)warn(job.returned?'已放回原位':job.dest.base?'已叠放 · 可从顶层继续吊运':'已放稳 · 可继续吊运');
          }
        }
      }else if(turn||extension||lift){
        if(turn||extension){
          const z=travel();
          if(d.z<z-.001){
            d.z=towards(d.z,z,1.32*dt);
            warn('正在起升至横移高度');
          }else{
            const yaw=clamp(d.yaw+turn*dt*.54,-1.40,.62);
            traverse(yaw,clamp(d.radius+extension*dt*1.23,2.39,reach(yaw)),dt);
          }
        }
        follow();
        // A brake can stop during the last centimetres of a set-down.
        // Resume at winch speed without snapping up to transit clearance.
        const min=Math.min(d.z,lowerLimit(d)),max=ceiling(d.radius);
        const z=d.z+(turn||extension?Math.max(lift,0):lift)*dt*1.13;
        if(z<min-.001)warn(d.load?'按空格落箱或叠放':'已到下限 · 对准箱顶后挂钩');
        d.z=clamp(z,min,max);
      }else return false;
      follow();
      return true;
    }
    // Captain clearance is a vertical capsule in deck coordinates. Test the
    // rotating access ladder in its own frame and the actual hoisted height.
    function blocks(x,y,bottom=deck,top=bottom+1.35,pad=.2){
      const dx=x-X,dy=y-Y;
      if(bottom<3.28&&top>deck){
        if(dx*dx+dy*dy<(.73+pad)**2)return true;
        const c=Math.cos(state.yaw),s=Math.sin(state.yaw);
        const u=Math.max(0,Math.abs(dx*c+dy*s+1.11)-.13);
        const v=Math.max(0,Math.abs(dy*c-dx*s+.85)-.35);
        if(u*u+v*v<pad*pad)return true;
      }
      for(const b of boxes){
        if(bottom>=b.z+b.h+.21||top<=b.z)continue;
        const u=Math.max(0,Math.abs(x-b.x)-.624);
        const v=Math.max(0,Math.abs(y-b.y)-.585);
        if(u*u+v*v<pad*pad)return true;
      }
      return false;
    }
    return {state,slots,boxes,aim,place,landing,exposed,top,action,clear,legal,height,tick,blocks};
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
    // One projected footprint follows the pointer or the manually driven hook.
    const guides=new T.Group();
    guides.name='Crane landing preview';guides.visible=false;pier.add(guides);
    const corners=[];
    for(const a of [-1,1])for(const b of [-1,1]){
      const x=a*.624,y=b*.585;
      corners.push(x,y,0,x-a*.39,y,0,x,y,0,x,y-b*.39,0);
    }
    const outline=new T.BufferGeometry();
    outline.setAttribute('position',new T.Float32BufferAttribute(corners,3));
    const pad=new T.LineSegments(outline,new T.LineBasicMaterial({
      color:0x76ffcc,depthTest:false,transparent:true,opacity:.95,depthWrite:false
    }));
    pad.renderOrder=31;guides.add(pad);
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
    let hover=null;
    function choose(i){
      if(halted||d.job)return;
      const b=drive.boxes[i];
      hover=null;
      if(d.load)drive.place(b.x,b.y);
      else drive.aim(i);
    }
    const tags=drive.boxes.map((_,i)=>{
      const node=document.createElement('button');
      node.type='button';node.dataset.bay=i;
      node.onclick=()=>choose(i);
      node.onpointerenter=()=>{hover=drive.boxes[i];};
      node.onpointerleave=()=>{hover=null;};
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
      const target=carrying&&!job&&!halted?drive.landing(hover||d):null;
      const instruction=carrying?'点空地落箱，点木箱叠放 · 空格在吊钩下方放置':'点击木箱起吊，或对准箱顶按空格';
      const hint=target?.error||instruction;
      set(help,halted?'仿真已暂停 · 点击顶栏继续':job?phase[job.phase]+'  ·  空格制动':d.notice>0?d.message:hint);
      for(const b of buttons)b.classList.toggle('held',keys.has('Key'+b.dataset.hoist.toUpperCase()));
      let under=deck;
      for(const b of drive.boxes)if(b!==d.load&&Math.abs(b.x-d.x)<.624&&Math.abs(b.y-d.y)<.585)
        under=Math.max(under,drive.top(b));
      sight.position.set(d.x,d.y,under+.02);sight.visible=!job&&!halted;
      pad.visible=!!target&&drive.legal(target);
      if(pad.visible){
        pad.position.set(target.x,target.y,target.z+.025);
        pad.material.color.setHex(target.error?0xff745c:target.base?0xffc35a:0x76ffcc);
      }
      for(let i=0;i<tags.length;i++){
        const node=tags[i],b=drive.boxes[i];
        node.hidden=!!job||halted||!drive.exposed(b);
        if(node.hidden)continue;
        labelZ.set(b.x,b.y,drive.top(b)+.09).project(camera);
        node.hidden=Math.abs(labelZ.x)>.97||Math.abs(labelZ.y)>.92||Math.abs(labelZ.z)>1;
        const label=carrying?'叠放':String(i+1).padStart(2,'0');
        set(node,label);
        node.title=carrying?'对齐并放到这只木箱上':'起吊木箱 '+label;
        node.classList.toggle('drop',carrying);
        node.classList.toggle('ready',carrying?target?.base===b:gap(b,d)<.53);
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
    const deckPlane=new T.Plane(new T.Vector3(0,0,1),-deck),point=new T.Vector3();
    let view=null;
    function hit(e,camera){
      pointRay(e,camera);
      // Ignore the suspended load. A click on any visible face of a
      // stack selects the top pallet, even if its label is occluded.
      const objects=crates.filter((_,i)=>drive.boxes[i]!==d.load);
      const picked=cast.intersectObjects(objects,true)[0];
      if(picked){
        let group=picked.object;
        while(group&&!crates.includes(group))group=group.parent;
        const b=drive.boxes[crates.indexOf(group)];
        if(b)return drive.boxes.find(q=>drive.exposed(q)&&gap(q,b)<.01);
      }
      return cast.ray.intersectPlane(deckPlane,point);
    }
    function tap(e,camera){
      if(!active||d.job||halted)return;
      const p=hit(e,camera);
      hover=null;
      if(!p)return;
      if(d.load)drive.place(p.x,p.y);
      else if(p.i!=null)choose(p.i);
    }
    function frame(dt,t,camera,keys,model,pos,paused){
      halted=paused||document.body.classList.contains('chart-open');
      if(halted){keys.clear();touch.clear();}
      const input=code=>Number(keys.has(code)||touch.has(code));
      const speed=keys.has('ShiftLeft')||keys.has('ShiftRight') ? .34 : 1;
      view=camera;
      if(halted||d.job||keys.size||touch.size)hover=null;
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
      hitMachine,blocks:drive.blocks,
      near(pos){return pos.z>1.5&&pos.z<2.25&&pos.x>22.2&&pos.y> -36&&Math.hypot(pos.x-X,pos.y-Y)<5.25;},
      enter(onExit){
        active=true;exit=onExit;ui.hidden=false;guides.visible=true;
        document.body.classList.add('hoist-mode');
      },
      leave(){
        if(!active)return;
        active=false;exit=null;ui.hidden=true;guides.visible=false;
        d.job=null;d.notice=0;drag=null;touch.clear();hover=null;view=null;
        env.islandShadowsDirty=true;
        document.body.classList.remove('hoist-mode');
      },
      action(){if(!halted)drive.action();},
      stop(){touch.clear();drag=null;d.job=null;},
      cancelDrag(){drag=null;},
      dragStart(e){drag={sx:e.clientX,sy:e.clientY,x:e.clientX,y:e.clientY};},
      dragMove(e){
        if(!drag){
          if(view&&d.load&&!d.job&&!halted&&e.target.tagName==='CANVAS')hover=hit(e,view);
          return;
        }
        hover=null;
        orbit-=(e.clientX-drag.x)*.005;
        pitch=clamp(pitch+(e.clientY-drag.y)*.005,.19,1.42);
        drag.x=e.clientX;drag.y=e.clientY;
      },
      dragEnd(e,camera){
        if(drag&&Math.hypot(e.clientX-drag.sx,e.clientY-drag.sy)<5)tap(e,camera);
        drag=null;
      },
      zoom(delta){hover=null;distance=clamp(distance*Math.exp(delta*.001),6.2,17);},
      frame
    };
  };
})(window);
