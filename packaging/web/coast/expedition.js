// Harbour excursions use the same ENU metres and G1 rig as shore-walk.
(function(global){
  'use strict';
  const PI=Math.PI, {sin,cos,hypot}=Math;
  const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
  const turn=a=>Math.atan2(sin(a),cos(a));
  const eased=(a,b,t)=>a+(b-a)*t*t*(3-2*t);
  const dock={x:20.1,y:-55.4,yaw:-PI/2}, gate={x:20.1,y:-52.05,z:1.01,yaw:-PI/2};
  const wind={x:6.96,y:-78.56,yaw:.32};
  const trail=[[20,-61],[10,-63],[-2,-57],[-5,-37],[-6,-21],[-3,-8],[12,1],[24,10],[32,9],[26,2],[12,-4],[0,-12],[-13,-15],[-17,-10],[-8,-5]];
  // Negative route indices are the northbound channel lead-in. Rejoin
  // the original patrol west of the pipe, without changing the dock tour.
  const reefLead=[[-19,-63],[-19,-45],[-19,-28]];
  function createPierTrips(ctx,canvas){
    const {T,env,site}=ctx;
    const hud=document.createElement('section');
    hud.id='pierTrip';hud.hidden=true;
    hud.innerHTML='<div class="trip-data"><b></b><span></span></div><div class="trip-bar"></div>';
    document.body.appendChild(hud);
    const [title,reading]=hud.querySelectorAll('b,span'),bar=hud.lastElementChild;
    const keys=new Set(),target=new T.Vector3();
    let mode='',finish,sub,inside=false,az=0,el=0,zoom=1,drag=null;
    let progress=0,dir=1,phi=PI,step=0,travel=0,auto=false,surface=false,speed=0,heave=0,helm=0;
    let route=0,hatch=1,angle=0,limit=false;
    let seal,deckCamera;
    let room,doorMark,headingIn=false,inspect=false,previousView=false,look=0,walk=0;
    const vessel={...dock,z:0};
    const water=(x,y)=>ctx.waterAt(x,y).z;
    const flotation=(x,y)=>.315+clamp(water(x,y)*.78,-.33,.33);
    const atSurface=()=>vessel.z>=flotation(vessel.x,vessel.y)-.15;
    const disabled=()=>ctx.fishDeck.active||ctx.isPaused()||document.body.classList.contains('chart-open');
    function readout(name,detail){
      if(title.textContent!==name)title.textContent=name;
      if(reading.textContent!==detail)reading.textContent=detail;
    }
    const axis=(pos,neg)=>Number(keys.has(pos))-Number(keys.has(neg));
    function stop(){keys.clear();drag=null;for(const b of bar.children)b.classList.remove('held');}
    function view(){
      az=el=0;zoom=1;
      if(mode==='sub'&&!inside)az=.84;
    }
    function controls(){
      const list=mode==='sub'?
        [['W','前进'],['S','后退'],['A','左转'],['D','右转'],['Q','下潜'],['E','上浮'],['R',auto?'手动驾驶':'自动巡游'],['C',inside?'艇外视角':'第一人称'],['F',surface?'上浮中':atSurface()?'离艇':'升至水面'],['Esc','回码头']]:
        mode==='service'?[['W','前进'],['S','后退'],['A','左移'],['D','右移'],['R',inspect?'自由环视':'查看仪表'],['E','回平台']]:
        mode==='deck'?[['A','左行'],['D','右行'],['C',inside?'外景':'眺望'],['E',headingIn?'取消进门':'进检修室'],['T','潮汐碑 · 对战'],['B','背包'],['F','下梯']]:
        [['W','攀升'],['S','下降'],['空格',hold?'继续':'停稳'],['C',inside?'外景':'第一视角'],['F',dir===1?'返回水面':'返回平台']];
      bar.replaceChildren();
      for(const [key,label] of list){
        const b=document.createElement('button');
        const code=key==='Esc'?'Escape':key==='空格'?'Space':'Key'+key;
        b.type='button';b.dataset.code=code;
        b.innerHTML='<kbd>'+key+'</kbd>'+label;
        if('WASD'.includes(key)||(mode==='sub'&&'QE'.includes(key))){
          b.onpointerdown=e=>{e.preventDefault();b.setPointerCapture(e.pointerId);keys.add(code);b.classList.add('held');};
          b.onlostpointercapture=()=>{keys.delete(code);b.classList.remove('held');};
        }else b.onclick=()=>action(code);
        bar.append(b);
      }
    }
    function leave(){
      if(!mode)return;
      mode='';inside=auto=surface=headingIn=false;stop();
      finish=deckCamera=null;
      approaching=hold=inspect=previousView=false;
      progress=step=pace=rate=elapsed=travel=look=walk=0;
      if(room)room.visible=false;
      if(doorMark)doorMark.visible=false;
      document.body.classList.remove('trip-mode');hud.hidden=true;
      if(sub){sub.update(ctx.simTime(),0,0,false);sub.setHatch(1);}
    }
    function exit(p,wet){
      const done=finish; leave(); done?.(p,wet);
    }
    function land(home){
      if(home||hypot(vessel.x-dock.x,vessel.y-dock.y)<1.1){
        Object.assign(vessel,dock);exit(gate,false);return;
      }
      // Pick a clear side when surfacing next to a quay.
      for(const d of [PI/2,-PI/2,0,PI]){
        const yaw=vessel.yaw+d,x=vessel.x+2.1*cos(yaw),y=vessel.y+2.1*sin(yaw);
        if(!solid(x,y,.42)){exit({x,y,z:water(x,y)-1,yaw:yaw+PI},true);return;}
      }
      land(true);
    }
    function action(code){
      if(!mode)return;
      if(mode==='service'){
        if(['KeyE','KeyF','Escape'].includes(code)){
          room.visible=false;mode='deck';inside=previousView;phi=PI;pace=0;
          stop();view();controls();
        }else if(code==='KeyR'){
          inspect=!inspect;controls();
        }
        return;
      }
      if(mode==='deck'&&code==='KeyE'){
        stop();headingIn=!headingIn;controls();return;
      }
      if(mode==='ladder'&&code==='Space'){hold=!hold;controls();return;}
      if(mode==='deck'&&(code==='KeyT'||code==='KeyB'))ctx.fishDeck.open(code==='KeyT');
      else if(code==='Escape'){
        if(mode==='sub')land(true);
        else exit({...wind,z:water(wind.x,wind.y)-1},true);
      }else if(code==='KeyC'){
        inside=!inside;view();controls();
      }else if(code==='KeyR'&&mode==='sub'){
        auto=!auto;surface=false;
        if(auto)route=nearestRoute();
        controls();
      }else if(code==='KeyF'){
        if(mode==='sub'){
          if(!atSurface()){auto=false;surface=true;controls();}
          else land(false);
        }else{
          stop();hold=headingIn=false;dir=mode==='deck'?-1:-dir;inside=false;mode=dir>0&&progress===22?'deck':'ladder';view();controls();
        }
      }
    }
    const handled=['KeyW','KeyS','KeyA','KeyD','KeyQ','KeyE','KeyC','KeyF','KeyR','Escape'];
    window.addEventListener('keydown',e=>{
      if(!mode||ctx.fishDeck.active||(!handled.includes(e.code)&&!(mode==='ladder'&&e.code==='Space'))||e.metaKey||e.ctrlKey||e.altKey||
          document.body.classList.contains('chart-open')||ctx.el('suiteMenu')?.hidden===false||
          e.target.matches?.('textarea,select,input:not([type=range])'))return;
      e.preventDefault();e.stopImmediatePropagation();
      if(e.repeat)return;
      if(e.code==='KeyE'&&mode!=='sub')action(e.code);
      else if(handled.indexOf(e.code)>=0&&handled.indexOf(e.code)<6)keys.add(e.code);else action(e.code);
    },true);
    window.addEventListener('keyup',e=>keys.delete(e.code),true);
    window.addEventListener('blur',stop);
    canvas.addEventListener('pointerdown',e=>{
      if(!mode||e.button!==0)return;
      canvas.setPointerCapture(e.pointerId);
      drag={x:e.clientX,y:e.clientY,id:e.pointerId,sx:e.clientX,sy:e.clientY};
    });
    canvas.addEventListener('pointermove',e=>{
      if(!mode||e.pointerId!==drag?.id)return;
      az+=(e.clientX-drag.x)*(inside?-.005:.006);
      el=clamp(el+(e.clientY-drag.y)*(inside?-.004:.004),-.75,.95);
      if(inside)az=mode==='sub'?clamp(az,-1.39,1.39):turn(az);
      drag.x=e.clientX;drag.y=e.clientY;
    });
    canvas.addEventListener('pointerup',e=>{
      if(mode==='deck' && drag?.id===e.pointerId && !disabled() && deckCamera &&
         Math.hypot(e.clientX-drag.sx,e.clientY-drag.sy)<6 && seal?.hit(e,deckCamera)){
        stop();action('KeyT');
      }
    });
    canvas.addEventListener('lostpointercapture',()=>drag=null);
    canvas.addEventListener('wheel',e=>{if(mode&&!inside)zoom=clamp(zoom*Math.exp(e.deltaY*.001),.61,1.9);},{passive:true});
    function near(p){
      if(!env.harborMode||mode)return null;
      if(hypot(p.x-11,p.y+78)<4.65)return 'ladder';
      if(hypot(p.x-vessel.x,p.y-vessel.y)<4.3&&p.z<1.4)return 'board';
      return null;
    }
    function blocked(x,y){
      return hypot(x-11,y+78)<1.49||(x>8.48&&x<9.88&&Math.abs(y+78)<.99)||
        hypot(x-vessel.x,y-vessel.y)<1.48;
    }
    function ensure(){
      if(sub)return;
      sub=global.createBubbleSub(T,ctx.panorama,env);
      ctx.scene.add(sub.group);
    }
    function passive(on){
      if(!on){if(sub)sub.group.visible=false;return;}
      ensure();sub.group.visible=true;
      if(mode==='sub')return;
      const {x,y,yaw}=vessel,t=ctx.simTime();
      vessel.z=flotation(x,y);
      sub.group.position.set(x,y,vessel.z);
      sub.group.rotation.set(.02*sin(t*1.6),.016*sin(t),yaw,'ZYX');
      sub.setHatch(1);sub.update(t,0,0,false);
    }
    function enter(name,p,done){
      if(mode)leave();
      ensure();finish=done;inside=name==='cockpit'||name==='reefsub';step=0;stop();
      if(name==='ladder'){
        if(!doorMark){
          doorMark=new T.Group();ctx.scene.add(doorMark);
          seal=global.createTideSeal?.(T,doorMark);
          plaque(T,doorMark,9.851,-78,6.312,.244,.199,'#efad27',(rect,text)=>{
            rect(0,0,768,234,'#1b303d');text('WT-01',153,181,175,'#ffffff');
            text('塔底检修室',119,408,105,'#142530');text('SERVICE  ACCESS',117,534,60,'#142530');
          });
        }
        doorMark.visible=true;
        mode='ladder';dir=1;progress=0;phi=PI;approaching=true;hold=false;elapsed=rate=pace=0;
        // Approach around the monopile, then align on the west face.
        p.z=water(p.x,p.y);
        angle=Math.atan2(p.y+78,p.x-11);travel=hypot(p.x-11,p.y+78);
      }else{
        mode='sub';auto=true;surface=false;hatch=1;heave=helm=speed=0;
        if(name==='reefsub'){
          Object.assign(vessel,{x:-19.18,y:-79.2,yaw:1.64,z:-5.9});
          route=nearestRoute();hatch=0;speed=0;auto=false;
        }else if(name==='dive'||inside){
          Object.assign(vessel,{x:7,y:-2,yaw:.58,z:floor(7,-2)+1.08});
          route=6;hatch=0;speed=1.2;
        }else route=nearestRoute();
      }
      hud.hidden=false;document.body.classList.add('trip-mode');view();controls();
      if(name==='reefsub')el=.238;
    }
    // WT-01 ENU metres, from offshore.js ladder() and the west grating.
    const X=11,Y=-78,rail=X-2.05,pitch=.295,deck=5.03;
    const sole=i=>-.79+.1+pitch*i+.026;
    const mix=(a,b,t)=>a+(b-a)*t;
    const smooth=t=>eased(0,1,clamp(t,0,1));
    const wrist=new T.Vector3(),bend=new T.Vector3(),elbow=new T.Vector3(),inv=new T.Quaternion();
    const startPos=new T.Vector3(),startRot=new T.Quaternion(),swimBody=new T.Vector3(),rotations=[];
    let approaching=false,hold=false,rate=0,elapsed=0,pace=0;
    // Two rigid links per limb. Targets are relative to the unrotated pelvis
    // frame; the neutral ankle sits 52.9 mm above the G1 sole.
    function legIK(hip,x,z){
      const {knee,foot}=hip.userData;
      const a=-knee.position.z,b=-foot.position.z,dz=hip.position.z-z-.0529;
      const k=Math.acos(clamp((x*x+dz*dz-a*a-b*b)/(2*a*b),-1,1));
      hip.rotation.set(0,-Math.atan2(x,dz)-Math.atan2(b*sin(k),a+b*cos(k)),0);
      knee.rotation.set(0,k,0);foot.rotation.set(0,-hip.rotation.y-k,0);
    }
    function grasp(rig,a,x,y,z){
      wrist.set(x,y,z).sub(rig.torso.position)
        .applyQuaternion(inv.copy(rig.torso.quaternion).invert()).sub(a.pivot.position);
      const l=a.fore.position.length(),r=hypot(.295,.026,.01);
      const d=clamp(wrist.length(),r-l+.0001,l+r-.0001);
      const axial=(l*l-r*r+d*d)/(2*d);
      wrist.normalize();
      bend.set(-.55,.27*a.side,-1);
      bend.addScaledVector(wrist,-bend.dot(wrist)).normalize();
      elbow.copy(wrist).multiplyScalar(axial).addScaledVector(bend,Math.sqrt(Math.max(0,l*l-axial*axial)));
      wrist.multiplyScalar(d).sub(elbow).normalize();
      a.pivot.quaternion.setFromUnitVectors(a.axis,elbow.normalize());
      wrist.applyQuaternion(inv.copy(a.pivot.quaternion).invert());
      a.fore.quaternion.setFromUnitVectors(a.hand,wrist);
    }
    function ladderPose(rig,p,u){
      const n=Math.min(17,Math.floor(u)),f=u-n;
      const top=clamp(u-18,0,4),land=smooth(top/2),stand=smooth((top-2)/2);
      const baseZ=sole(n)+.308+pitch*smooth(Math.min(1,f));
      // Keep the knee drive behind the nearest rung, even at peak flexion.
      const x=8.528+.207*smooth(top)+.365*smooth(top-1)+.42*smooth(top-2)+.085*smooth(top-3);
      const z=baseZ-.6903+.229*smooth(top)+.315*smooth(top-1)+(deck+.6903-baseZ-.544)*stand;
      p.x=x;p.y=Y;p.z=z;p.yaw=0;
      rig.body.rotation.set(0,0,0);rig.body.position.set(0,0,0);
      rig.torso.rotation.set(0,.135*(1-land),0);
      rig.head.rotation.set(0,-.32*(1-land),0);
      for(const a of [rig.armL,rig.armR]){
        const s=a.side,hip=s>0?rig.legL:rig.legR;
        const swing=(n%2===0)===(s<0);
        const lift=swing?smooth((f-.19)/.62):0;
        const arc=swing?smooth(f/.21)*(1-smooth((f-.79)/.21)):0;
        let fx=rail-.123-.115*arc;
        let fz=sole(n)+(swing?pitch*(2*lift-1):0);
        if(top>0){
          // Lift the leading toe clear of the steel lip before moving east.
          const lead=s<0,t=top-(lead?0:1);
          const start=lead?sole(17):sole(18);
          const step=smooth((t-.52)/.48);
          fx= mix(rail-.123,lead?9.076:9.412,step)-.126*smooth(t/.18)*(1-step);
          fz=mix(start,deck+.092,smooth((t-.1)/.51))-.092*smooth((t-.78)/.22);
          const stride=clamp(top-(lead?2:3),0,1);
          fx=mix(fx,9.605,smooth(stride));fz+=.083*sin(PI*stride);
        }
        legIK(hip,fx-x,fz-z);
        // Opposite hand leads each step. Keep the other palm on the upright.
        const slide=swing?0:smooth((f-.03)/.86);
        const hz=sole(n)+.924+(swing?0:pitch*(2*slide-1));
        const reach=smooth((top-.24)/1.32);
        const handX=rail+.39*reach-(swing?0:.074*sin(PI*slide));
        const handZ=mix(Math.min(5.628,hz),5.72,reach);
        const release=smooth((top-1.38)/.69);
        grasp(rig,a,mix(handX-x,.115,release),s*mix(.28,.157,release),
              mix(handZ-z,.667,release));
      }
    }

    function mount(rig,p,t,u){
      const blend=smooth(u);
      const joints=[rig.body,rig.torso,rig.head];
      for(const a of [rig.armL,rig.armR])joints.push(a.pivot,a.fore);
      for(const h of [rig.legL,rig.legR])joints.push(h,h.userData.knee,h.userData.foot);
      rig.swim(t,step,0);
      swimBody.copy(rig.body.position);
      joints.forEach((j,i)=>(rotations[i]??=new T.Quaternion()).copy(j.quaternion));
      ladderPose(rig,p,1);
      joints.forEach((j,i)=>j.quaternion.slerp(rotations[i],1-blend));
      rig.body.position.lerp(swimBody,1-blend);
      p.x=mix(X-2.93,p.x,blend);
      p.z=mix(water(p.x,Y),p.z,blend);
    }

    function tower(dt,t,cam,rig,p){
      if(!elapsed){startPos.copy(cam.position);startRot.copy(cam.quaternion);}
      elapsed+=dt;
      const drive=axis('KeyW','KeyS'),delta=clamp(axis('KeyD','KeyA')+drive,-1,1);
      const off=turn(PI-phi);
      let status='',heading=phi,focus=.81,pull=0;
      if(hold)dt=0;
      if(approaching){
        const diff=turn(PI-angle);
        // Stay outside both rubber piles until facing the ladder head on.
        travel+=clamp(2.93-travel,-dt*2.05,dt*2.05);
        if(travel>2.84)angle+=clamp(diff,-dt*.93,dt*.93);
        p.x=X+travel*cos(angle);p.y=Y+travel*sin(angle);p.z=water(p.x,p.y);
        const targetYaw=angle+PI-clamp(turn(PI-angle)*3,-PI/2,PI/2);
        p.yaw+=clamp(turn(targetYaw-p.yaw),-dt*4,dt*4);
        const gap=hypot(travel-2.93,turn(PI-angle)*travel);
        step+=dt*4.1;rig.swim(t,step,Math.min(1.65,gap*3));
        heading=angle;focus=.27;status='靠近西侧梯口';
        if(gap<.001&&Math.abs(turn(p.yaw))<.01)approaching=false;
        if(dir<0||drive<0){exit({...p,z:p.z-1},true);return;}
      }else if(mode==='deck'||Math.abs(off)>.0001||pace>.001){
        const returning=mode!=='deck'||headingIn;
        const change=returning?clamp(off,-dt*.92,dt*.92):delta*dt*.86;
        phi+=change;heading=phi;
        pace+=clamp((Math.abs(change)>.00001?1:0)-pace,-dt*6,dt*6);
        step+=Math.abs(change)*5.5;
        // Tuck in between the door and curved handrail returns, then
        // follow the annulus between the monopile and outer guard rail.
        const corridor=smooth((Math.abs(turn(PI-phi))-.33)/.38);
        const r=mix(1.395,1.49,corridor);
        p.x=X+r*cos(phi);p.y=Y+r*sin(phi);p.z=deck;
        const yaw=phi+PI+(change?Math.sign(change)*(-PI/2)*corridor:0);
        p.yaw+=clamp(turn(yaw-p.yaw),-dt*5,dt*5);
        rig.walk(t,step,1.14*pace,0);
        // Short side steps at the narrow gate, with elbows inside the rails.
        for(const a of [rig.armL,rig.armR]){
          const h=a.side>0?rig.legL:rig.legR;
          const tuck=1-corridor;
          const footLift=.076*pace*Math.max(0,sin(step)*a.side);
          if(tuck){
            const k=h.userData.knee,f=h.userData.foot;
            const old=[h.rotation.y,k.rotation.y,f.rotation.y];
            legIK(h,0,footLift-rig.body.position.z);
            [h,k,f].forEach((j,i)=>j.rotation.y=mix(old[i],j.rotation.y,tuck));
          }
          grasp(rig,a,.115-.07*pace*sin(step)*a.side,.157*a.side,.667);
        }
        status=headingIn?'前往西侧塔门':returning?'返回梯口':pace>.01?'沿平台环行':'E 进入塔底检修室';pull=1;
        if(headingIn&&Math.abs(turn(PI-phi))<.0001){
          if(!room){room=serviceLevel(T);ctx.scene.add(room);}
          previousView=inside;headingIn=inspect=false;inside=room.visible=true;
          mode='service';stop();view();look=walk=0;controls();
          p.x=X-.50;p.y=Y;p.z=deck+.57;p.yaw=0;
          rig.root.visible=false;
          service(0,t,cam,rig,p);return;
        }
      }else{
        // One reversible parameter drives all four contacts, including
        // mounting and dismounting. The lip masks rung 19, so use rung 18.
        const goal=(drive||dir)*(drive?2.96:2.22);
        rate+=clamp(goal-rate,-dt*16,dt*16);
        const factor=progress<1?.52:progress>=18?.64:1;
        progress=clamp(progress+dt*rate*factor,0,22);
        if(!progress&&rate<0){
          exit({x:X-2.93,y:Y,yaw:0,z:water(X-2.93,Y)-1},true);return;
        }
        if(progress<1){
          mount(rig,p,t,progress);focus=mix(.27,.81,smooth(progress));status='抓紧扶手';
        }else{
          ladderPose(rig,p,progress);
          pull=smooth((progress-17)/5);
          status=progress>=18?'跨越梯口':rate<0?'下梯':'向上攀爬';
        }
        if(progress===22){
          mode='deck';phi=PI;rate=0;stop();view();controls();status='E 进入塔底检修室';
        }
      }
      rig.root.position.set(p.x,p.y,p.z);rig.root.rotation.set(0,0,p.yaw);
      if(inside){
        const climb=mode==='ladder'&&progress<22;
        const lip=smooth((progress-18)/4),a=(climb?PI*smooth((progress-20.5)/1.5):phi)+az;
        const h=approaching?.26:mix(.26,1.27,smooth(progress));
        cam.position.set(p.x,p.y,p.z+h);
        cam.lookAt(p.x+cos(a),p.y+sin(a),cam.position.z+Math.tan(el+(climb?(dir*.40*(1-lip)):-.16)));
        lens(cam,78);
      }else{
        const a=heading+clamp(.55+az,-1.08,1.08),d=(3.28+.2*pull)*zoom;
        cam.position.set(p.x+d*cos(a),p.y+d*sin(a),Math.max(1.05,p.z+1.5+.99*pull+d*el));
        cam.lookAt(p.x,p.y,p.z+focus);
        const blend=1-smooth(elapsed/.53);
        cam.position.lerp(startPos,blend);cam.quaternion.slerp(startRot,blend);
      }
      readout(mode==='deck'?'WT-01 检修平台':'WT-01 检修梯',
        '高度 '+Math.max(0,p.z).toFixed(1)+' m  ·  '+(hold?'已停稳':status));
    }

    function lens(cam,fov){
      if(cam.fov!==fov||cam.near!==.026){cam.fov=fov;cam.near=.026;cam.updateProjectionMatrix();}
    }

    function service(dt,t,cam,rig,p){
      const f=axis('KeyW','KeyS'),s=axis('KeyA','KeyD'),distance=.67*dt/Math.max(1,hypot(f,s));
      if((f||s)&&inspect){inspect=false;controls();}
      // The shell ID is just under two metres. Keep shoulders outside the
      // switchboard, west door and the ladder on the starboard wall.
      const x=clamp(p.x-X+distance*(f*cos(az)-s*sin(az)),-.598,.305);
      const bound=Math.sqrt(.682*.682-x*x);
      const y=clamp(p.y-Y+distance*(f*sin(az)+s*cos(az)),Math.max(-bound,-.484),Math.min(bound,.507));
      walk+=hypot(p.x-X-x,p.y-Y-y)*10;
      Object.assign(p,{x:X+x,y:Y+y,yaw:az});
      rig.root.position.set(p.x,p.y,p.z);rig.root.rotation.set(0,0,p.yaw);
      look+=clamp(Number(inspect)-look,-dt*2.2,dt*2.2);
      const a=smooth(look);
      cam.position.set(mix(p.x,X-.031,a),mix(p.y,Y+.014,a),p.z+mix(1.29+.008*sin(walk),1.343,a));
      const yaw=az*(1-a);
      cam.lookAt(cam.position.x+cos(yaw),cam.position.y+sin(yaw),cam.position.z+Math.tan(mix(el-.102,0,a)));
      lens(cam,mix(cam.aspect<1?91:79,cam.aspect<1?65:48,a));
      readout('WT-01 塔底检修室',inspect?'就地控制柜  ·  R 返回环视':'拖动环视  ·  R 查看仪表');
    }


    // The pressure hull's lowest skid is 0.91 m below its origin. Sample
    // the footprint, not just the centre, and reserve space above PL-01.
    function floor(x,y){
      let z=env.seabedZ(x,y),reef=env.livingReefs?.height(x,y)??-Infinity;
      for(let i=0;i<8;++i){
        const a=i*PI/4;
        z=Math.max(z,env.seabedZ(x+1.49*cos(a),y+1.49*sin(a)));
        if(env.livingReefs)reef=Math.max(reef,env.livingReefs.height(x+1.82*cos(a),y+1.82*sin(a)));
      }
      return Math.max(reef+1.21,z+1.24+clamp((3.6-env._clearance(x,y))*.74,0,1.17));
    }
    function solid(x,y,r=1.72){
      if(Math.max(Math.abs(x),Math.abs(y))>98)return true;
      for(const b of site.footprints)if(hypot(Math.max(0,Math.abs(b.x-x)-b.w),Math.max(0,Math.abs(b.y-y)-b.d))<r)return true;
      for(const b of site.piles)if(hypot(x-b.x,y-b.y)<b.r+r)return true;
      for(const b of env.reefs)if(hypot(x-b.x,y-b.y)<b.r+r+.65)return true;
      for(const b of env.islands)if(hypot((x-b.x)/(b.rx+r+3),(y-b.y)/(b.ry+r+3))<1)return true;
      for(const b of env.buoyCoords)if(hypot(x-b.x,y-b.y)<r+.6)return true;
      for(const b of ctx.getDockedVessels())if(hypot(x-b.east,y-b.north)<b.length*.51+r)return true;
      return false;
    }
    function nearestRoute(){
      if(Math.abs(vessel.x+19)<3.5&&vessel.y< -31){
        const k=reefLead.findIndex(p=>p[1]>vessel.y+2.6);
        return (k<0?reefLead.length-1:k)-reefLead.length;
      }
      let best=Infinity,index=0;
      for(let i=0;i<trail.length;i++){
        const d=hypot(vessel.x-trail[i][0],vessel.y-trail[i][1]);
        if(d<best){best=d;index=i;}
      }
      return index;
    }
    function dive(dt,t,cam,rig,p){
      const v=vessel,throttle=axis('KeyW','KeyS'),steer=axis('KeyA','KeyD'),rise=axis('KeyE','KeyQ');
      if((throttle||steer||rise)&&(auto||surface)){
        auto=surface=false;
        bar.querySelector('[data-code=KeyR]').lastChild.textContent='自动巡游';
      }
      let desired=throttle>0?3.25:throttle*1.73,command=steer,vertical=rise*1.34;
      const minZ=floor(v.x,v.y),top=flotation(v.x,v.y);
      if(auto){
        const [x,y]=route<0?reefLead[route+reefLead.length]:trail[route];
        if(hypot(x-v.x,y-v.y)<2.65)route=route===-1?4:route===trail.length-1?6:route+1;
        const diff=turn(Math.atan2(y-v.y,x-v.x)-v.yaw);
        command=clamp(diff*1.88,-1,1);desired=(route<0?1.75:2.54)*Math.max(0,cos(diff));
        // Read ahead under the skids. A short rise at a coral shoulder
        // should lead to a gentle climb before, not after, the bow reaches it.
        let targetZ=minZ+1.08;
        if(route<0){
          const dx=cos(v.yaw),dy=sin(v.yaw);
          targetZ=minZ+.53;
          for(let k=1;k<=4;k++){
            const d=.74*k;
            targetZ=Math.max(targetZ,floor(v.x+d*dx,v.y+d*dy)+.49-.08*d);
          }
          desired*=clamp(1.32-(targetZ-v.z)*.75,.3,1);
        }
        vertical=clamp((targetZ-v.z)*1.22,-.95,1.15);
      }else if(surface)vertical=1.39;
      hatch=Math.max(0,hatch-dt*1.5);
      if(hatch>0)desired=vertical=0;
      speed+=clamp(desired-speed,-dt*2.4,dt*1.65);
      helm+=(command-helm)*(1-Math.exp(-dt*4.6));
      v.yaw+=helm*dt*.91;
      heave+=clamp(vertical-heave,-dt*2.85,dt*2.85);
      const dx=dt*speed*cos(v.yaw),dy=dt*speed*sin(v.yaw);
      const next=floor(v.x+dx,v.y+dy);
      const blocked=solid(v.x+dx,v.y+dy)||next>top;
      limit=blocked||next>Math.max(minZ,v.z)+dt*1.75;
      if(!limit){v.x+=dx;v.y+=dy;}
      else{
        speed=0;
        if(auto&&(blocked||route>=0)){auto=false;controls();}
      }
      const ground=limit?minZ:next;
      v.z=clamp(v.z+dt*heave,ground,top);
      if(!auto&&!rise&&!surface&&v.z>top-.20&&Math.abs(heave)<.04)v.z=top;
      if(v.z<=ground||v.z>=top)heave=0;
      if(surface&&v.z>=top-.015){surface=false;controls();}
      sub.setHatch(hatch);sub.update(t,dt,speed/3.25,inside);
      const g=sub.group;
      g.position.set(v.x,v.y,v.z);
      g.rotation.set(-.066*helm+.013*sin(t*.98),-.092*heave+.012*sin(t*.78),v.yaw,'ZYX');
      rig.steer(t,-.37*helm,0,0,false);
      rig.root.position.set(...sub.seat).applyQuaternion(g.quaternion).add(g.position);
      rig.root.quaternion.copy(g.quaternion);
      Object.assign(p,v);
      if(inside){
        cam.position.set(...sub.eye).applyQuaternion(g.quaternion).add(g.position);
        target.set(cos(az),sin(az),Math.tan(el-.32)).applyQuaternion(g.quaternion).add(cam.position);
        cam.lookAt(target);
        if(cam.fov!==69){cam.fov=69;cam.updateProjectionMatrix();}
      }else{
        const emergence=clamp((v.z+1.5)/1.67,0,1);
        const a=v.yaw+az,d=5.04*zoom,q=clamp(.25+.37*emergence+el,-.72,1.21);
        // Lift above any intervening ridge as well as the endpoint. The
        // sight line stays clear when orbiting past a table coral at depth.
        const x=v.x+cos(a)*cos(q)*d,y=v.y+sin(a)*cos(q)*d;
        let z=Math.max(env.seabedZ(x,y)+.5,v.z+sin(q)*d);
        if(v.z< -1.47&&env.livingReefs){
          for(let i=1;i<=16;i++){
            const f=i/16,h=env.livingReefs.height(v.x+(x-v.x)*f,v.y+(y-v.y)*f);
            z=Math.max(z,v.z-.11+(h+.46-v.z)/f);
          }
        }
        cam.position.set(x,y,v.z< -1.47?Math.min(-.18,z):Math.max(.18,z));
        cam.lookAt(v.x,v.y,v.z-.11);
      }
      env.lamp.value.set(v.x+1.06*cos(v.yaw),v.y+1.06*sin(v.yaw),v.z,1);
      env.lampDir.value.set(cos(v.yaw),sin(v.yaw),-.31).normalize();
      const status=hatch?'关闭舱盖':limit?'前方受限':surface?'上浮中':auto?'自动巡游':v.z<=ground+.01?'离底保护':'手动驾驶';
      readout(inside?'全景观察舱':'观光潜艇',status+'  ·  深度 '+Math.max(0,-v.z).toFixed(1)+' m  ·  离底 '+Math.max(0,v.z-.91-env.seabedZ(v.x,v.y)).toFixed(1)+' m  ·  '+Math.abs(speed).toFixed(1)+' m/s');
      const label=bar.querySelector('[data-code=KeyF]').lastChild;
      const nextLabel=surface?'上浮中':atSurface()?'离艇':'升至水面';
      if(label.nodeValue!==nextLabel)label.nodeValue=nextLabel;
    }
    function frame(dt,time,cam,rig,p){
      if(disabled()){stop();dt=0;}
      deckCamera=mode==='deck'?cam:null;
      if(doorMark){
        doorMark.visible=mode==='deck'||mode==='ladder';
        if(doorMark.visible)seal?.update(time,!!deckCamera);
      }
      rig.root.visible=!inside;rig.root.scale.setScalar(1);
      (mode==='sub'?dive:mode==='service'?service:tower)(dt,ctx.simTime(),cam,rig,p);
    }
    return {get active(){return !!mode;},get onDeck(){return mode==='deck';},
      get swimming(){return mode==='ladder'&&(approaching||progress<1);},
      get inCabin(){return mode==='sub'&&inside;},get depthZ(){return mode==='sub'?vessel.z:null;},
      gate,wind,near,blocked,passive,enter,frame,leave,stop};
  }
  // West entry rises over the 5.58 m transition cap. The entire insert is
  // internal to the taper and exists only while visiting the service floor.
  function serviceLevel(T){
    const room=new T.Group(),points=[],colors=[],indices=[];
    room.name='WT-01 / tower base';room.position.set(11,-78,5.6);
    const silver=0xabbac1,ivory=0xd4dbd9,coal=0x17262c,ink=0x34434a,gold=0xfeb432;
    // Bake the strip lights and seam occlusion once. Avoid adding a light to
    // the ocean renderer or one draw per washer and control.
    function emit(g,c){
      const {position:v,normal:n}=g.attributes,base=points.length/3,hue=new T.Color(c);
      for(let i=0;i<v.count;i++){
        const x=v.getX(i),y=v.getY(i),z=v.getZ(i);
        const ao=clamp(.56+Math.min(z,2.38-z)*2,.46,1);
        let dim=c===0xf6ffff?1:ao*clamp(.55-.14*n.getX(i)-.14*n.getY(i)+.22*n.getZ(i)+.28*z/2.3,.24,1.04);
        if(c===0xc4cece){
          const uprights=Math.abs(Math.abs(x)-.223);
          const shadow=x>.45?1-smoothstep((Math.abs(y)-.40)*3.5):
            x<-.50?1-smoothstep((Math.abs(y)-.38)*4):y>0?1-smoothstep((Math.abs(x)-.23)*3):
            Math.max(.65*Math.exp(-uprights*13),.56*Math.exp(-Math.abs(x)*10));
          dim*=.76*(1-.62*shadow);
        }
        points.push(x,y,z);colors.push(hue.r*dim*.91,hue.g*dim*.96,hue.b*dim);
      }
      for(const index of g.index.array)indices.push(base+index);
      g.dispose();
    }
    const box=(x,y,z,w,d,h,c,a=0)=>emit(new T.BoxGeometry(w,d,h).rotateZ(a).translate(x,y,z),c);
    const pin=(x,y,z,r,len,c,axis=0,n=12)=>emit(new T.CylinderGeometry(r,r,len,n)
      .rotateX(axis===0?PI/2:0).rotateZ(axis===1?PI/2:0).translate(x,y,z),c);
    const ring=(z,r,t,c)=>emit(new T.TorusGeometry(r,t,6,56).translate(0,0,z),c);
    // Liner and circumferential bolting flanges.
    const smoothstep=v=>eased(0,1,clamp(v,0,1));
    emit(new T.CylinderGeometry(.935,.969,2.36,96,8,true).rotateX(PI/2).translate(0,0,1.18),0xc4cece);
    pin(0,0,2.33,.94,.055,0xadb9bc,0,56);
    pin(0,0,-.009,.959,.018,0x596c74,0,56);
    for(const z of [.048,2.221]){
      ring(z,.933,.051,ink);ring(z+.024,.911,.025,silver);
      for(let i=0;i<40;i++){
        const a=PI*i/20;pin(.887*cos(a),.887*sin(a),z,.017,.061,silver,0,6);
      }
    }
    for(let i=-14;i<=14;i++){
      const x=i*.064;box(x,0,.002,.007,2*Math.sqrt(.926**2-x*x),.004,ink);
    }
    for(const s of [-1,1]){
      box(0,s*.372,2.256,.99,.164,.093,ink);
      box(0,s*.372,2.204,.95,.144,.041,silver);
      box(0,s*.372,2.179,.91,.103,.018,0xf6ffff);
      for(let i=-2;i<=2;i++)box(.21*i,s*.372,2.167,.006,.114,.009,ivory);
    }
    // Rear of the sealed hatch, latch wheel and exit light.
    box(-.824,0,.922,.12,.828,1.844,ink);
    box(-.756,0,.908,.037,.779,1.813,silver);
    box(-.732,0,.902,.024,.708,1.761,ivory);
    for(const z of [.273,1.523])box(-.71,0,z,.022,.719,.044,silver);
    pin(-.675,0,.886,.039,.12,ink,1);
    emit(new T.TorusGeometry(.119,.012,7,32).rotateY(PI/2).translate(-.61,0,.886),gold);
    for(const a of [0,PI/3,2*PI/3])emit(new T.BoxGeometry(.014,.236,.012).rotateX(a).translate(-.61,0,.886),gold);
    box(-.817,0,1.951,.111,.335,.125,0x127b5a);
    box(-.753,0,1.951,.027,.179,.019,ivory);
    for(const a of [-.72,.72])emit(new T.BoxGeometry(.025,.068,.019).rotateX(a).translate(-.753,.077,1.951+.019*Math.sign(a)),ivory);
    // Galvanized fixed ladder and fall-arrest rail pass through the upper deck.
    box(0,-.652,2.292,.569,.461,.022,coal);
    for(const x of [-.224,.224]){
      box(x,-.746,1.17,.038,.068,2.34,silver);
      for(const z of [.124,1.821])box(x,-.822,z,.032,.165,.034,ink);
    }
    box(0,-.793,1.16,.036,.028,2.32,gold);
    for(let i=0;i<8;i++){
      pin(0,-.743,.215+.273*i,.016,.43,silver,1);
      box(0,-.741,.232+.273*i,.412,.022,.005,ink);
    }
    // Vertical cable ladder, power conductors and bonded green earth.
    for(const x of [-.321,.238])box(x,.792,1.17,.027,.052,2.34,silver);
    for(let i=0;i<14;i++)box(-.041,.787,.106+.165*i,.559,.014,.031,ink);
    for(let i=0;i<8;i++){
      const x=-.268+.065*i;
      pin(x,.741,1.15,.024,2.30,[coal,coal,coal,0x975341,0x248a83,ink,ink,ink][i]);
      for(const z of [.331,1.083,1.944]){
        pin(x,.741,z,.027,.021,silver);
        pin(x,.741,z+.041,.025,.043,i===4?gold:ivory);
      }
    }
    // Recessed local controller. Lipped cover, lock barrels, pushbuttons,
    // mushroom stop and lower intake with separate horizontal louvres.
    box(.743,0,1.008,.228,.836,1.822,ink);
    box(.646,0,1.009,.143,.826,1.798,silver);
    box(.571,0,1.018,.021,.798,1.736,coal);
    box(.542,0,1.212,.048,.784,1.322,ivory);
    box(.542,0,.343,.048,.784,.386,ivory);
    box(.516,0,.373,.017,.483,.191,silver);
    for(let i=0;i<10;i++)box(.501,0,.297+.016*i,.018,.444,.007,ink);
    for(const z of [.268,.654,1.723]){
      pin(.506,-.346,z,.018,.027,ink,1);pin(.49,-.346,z,.011,.009,silver,1,6);
      pin(.532,.389,z,.013,.064,silver);
    }
    box(.499,.045,1.351,.046,.505,.355,ink);
    box(.473,.045,1.351,.021,.482,.33,coal);
    for(const [i,c] of [0x40d9ae,0xebb332,0x83433a].entries()){
      pin(.502,-.294,1.46-i*.106,.025,.042,ink,1);
      pin(.476,-.294,1.46-i*.106,.019,.016,c,1);
    }
    for(const [i,c] of [0x11855b,0xe8eded,coal,0xca1d10].entries()){
      const y=.245-i*.155;
      pin(.508,y,.926,i===3?.079:.039,.029,i===3?gold:ink,1);
      pin(.482,y,.926,.029,.044,c,1);
      if(i===3)pin(.451,y,.926,.052,.031,c,1);
      if(i===2)box(.448,y,.926,.024,.018,.074,ink,.08);
    }
    for(let i=0;i<6;i++){
      const y=.276-i*.111;
      pin(.679,y,2.081,.018,.391,i<3?ink:coal);
      pin(.679,y,1.942,.026,.054,silver,0,6);
    }
    box(.432,.005,.006,.084,1.165,.007,gold);
    for(let i=-6;i<=6;i++)box(.432,.079*i,.011,.084,.033,.005,coal,.43);
    const shell=new T.BufferGeometry();
    shell.setAttribute('position',new T.Float32BufferAttribute(points,3));
    shell.setAttribute('color',new T.Float32BufferAttribute(colors,3));
    shell.setIndex(indices);
    room.add(new T.Mesh(shell,new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide})));
    plaque(T,room,.5175,0,1.212,.781,1.321,'#b9c4c8',(rect,text,pen)=>{
      const finish=pen.createLinearGradient(0,0,275,1299);
      for(const [v,c] of [[0,'#a5afb5'],[.13,'#dbe2de'],[.52,'#c6d0cf'],[1,'#95a5ab']])finish.addColorStop(v,c);
      rect(0,0,768,1300,finish);
      pen.shadowBlur=20;pen.shadowOffsetY=14;pen.shadowColor='rgba(7,29,40,.6)';
      rect(96,344,479,339,'#243541');
      for(let i=0;i<7;i++){
        pen.beginPath();
        pen.arc(i<4?143+i*152:674,i<4?934:406+(i-4)*104,i===3?71:i<4?36:22,0,2*PI);
        pen.fill();
      }
      pen.shadowBlur=0;pen.shadowOffsetY=0;
      rect(62,1140,295,90,'#dae2e0');rect(62,1140,70,90,'#f1b63c');
      text('⚡',71,1206,54,'#283641');text('注意触电',151,1178,30,'#243541');text('ELECTRIC SHOCK',151,1210,18,'#243541');
      for(let i=0;i<43;i++)rect(573+i*3.4,1166,1+i%3,48,'#344348');
    });
    plaque(T,room,.461,.045,1.351,.435,.278,'#112631',(rect,text)=>{
      rect(0,0,768,68,'#145167');
      text('WT-01   /   就地监控',21,47,32,'#e2f3f5');text('●   演示数据',587,45,25,'#9cf6bc');
      for(const [i,[name,value]] of [['发电机转速','1 428  rpm'],['机舱温度','32.6  °C'],['输出频率','50.0  Hz'],['偏航状态','已对正']].entries()){
        rect(21,100+88*i,726,72,i%2?'#233b47':'#284553');
        text(name,47,146+88*i,31,'#d9e6eb');text(value,437,146+88*i,34,'#87e8dc');
      }
    });
    plaque(T,room,.516,0,1.704,.63,.104,'#223747',(rect,text)=>{
      text('WT-01',23,84,70,'white');text('塔底控制柜',334,59,43,'white');text('LOCAL  CONTROL  PANEL',335,97,24,'#a0bec7');
    });
    plaque(T,room,.516,.012,1.058,.618,.057,'#c0c8c7',(rect,text)=>{
      for(const [i,k] of ['启动','复位','远程 / 就地','紧急停止'].entries())text(k,[62,255,407,612][i],48,30,i===3?'#9d2110':'#20303b');
    });
    return room;
  }
  function plaque(T,room,x,y,z,w,h,bg,draw){
      const sheet=document.createElement('canvas');
      sheet.width=768;sheet.height=Math.round(768*h/w);
      const pen=sheet.getContext?.('2d');if(!pen)return;
      const rect=(u,v,a,b,c)=>{pen.fillStyle=c;pen.fillRect(u,v,a,b);};
      const text=(label,u,v,size,c)=>{pen.font='600 '+size+'px Arial,sans-serif';pen.fillStyle=c;pen.fillText(label,u,v);};
      rect(0,0,768,sheet.height,bg);draw(rect,text,pen);
      const map=new T.CanvasTexture(sheet);map.encoding=T.sRGBEncoding;map.anisotropy=4;
      const sign=new T.Mesh(new T.PlaneGeometry(w,h).rotateX(PI/2).rotateZ(-PI/2),
        new T.MeshBasicMaterial({map}));
      sign.position.set(x,y,z);room.add(sign);
  }
  global.createPierTrips=createPierTrips;
})(window);
