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
        mode==='deck'?[['A','左行'],['D','右行'],['C',inside?'外景':'眺望'],['T','卡牌对战'],['B','背包'],['F','下梯']]:
        [['W','攀升'],['S','下降'],['F',dir===1?'返回水面':'返回平台']];
      bar.replaceChildren();
      for(const [key,label] of list){
        const b=document.createElement('button');
        const code=key==='Esc'?'Escape':'Key'+key;
        b.type='button';b.dataset.code=code;
        b.innerHTML='<kbd>'+key+'</kbd>'+label;
        if('WASDQE'.includes(key)){
          b.onpointerdown=e=>{e.preventDefault();b.setPointerCapture(e.pointerId);keys.add(code);b.classList.add('held');};
          b.onlostpointercapture=()=>{keys.delete(code);b.classList.remove('held');};
        }else b.onclick=()=>action(code);
        bar.append(b);
      }
    }
    function leave(){
      if(!mode)return;
      mode='';inside=auto=surface=false;stop();
      document.body.classList.remove('trip-mode');hud.hidden=true;
      if(sub){sub.update(ctx.simTime(),0,0,false);sub.setHatch(1);}
    }
    function exit(p,wet){
      const done=finish; leave(); done(p,wet);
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
      if(mode==='deck'&&(code==='KeyT'||code==='KeyB'))ctx.fishDeck.open(code==='KeyT');
      else if(code==='Escape'){
        if(mode==='sub')land(true);
        else exit({...wind,z:water(wind.x,wind.y)-1},true);
      }else if(code==='KeyC'&&mode!=='ladder'){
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
          dir=mode==='deck'?-1:-dir;mode='ladder';inside=false;view();controls();
        }
      }
    }
    const handled=['KeyW','KeyS','KeyA','KeyD','KeyQ','KeyE','KeyC','KeyF','KeyR','Escape'];
    window.addEventListener('keydown',e=>{
      if(!mode||!handled.includes(e.code)||e.metaKey||e.ctrlKey||e.altKey||
          document.body.classList.contains('chart-open')||ctx.el('suiteMenu')?.hidden===false||
          e.target.matches?.('textarea,select,input:not([type=range])'))return;
      e.preventDefault();e.stopImmediatePropagation();
      if(e.repeat)return;
      if(handled.indexOf(e.code)<6)keys.add(e.code);else action(e.code);
    },true);
    window.addEventListener('keyup',e=>keys.delete(e.code),true);
    window.addEventListener('blur',stop);
    canvas.addEventListener('pointerdown',e=>{
      if(!mode||e.button!==0)return;
      canvas.setPointerCapture(e.pointerId);drag={x:e.clientX,y:e.clientY,id:e.pointerId};
    });
    canvas.addEventListener('pointermove',e=>{
      if(!mode||e.pointerId!==drag?.id)return;
      az+=(e.clientX-drag.x)*(inside?-.005:.006);
      el=clamp(el+(e.clientY-drag.y)*(inside?-.004:.004),-.75,.95);
      if(inside)az=clamp(az,-1.39,1.39);
      drag.x=e.clientX;drag.y=e.clientY;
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
      return hypot(x-11,y+78)<1.45||(x>8.67&&x<9.88&&Math.abs(y+78)<.89)||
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
      ensure();finish=done;inside=name==='cockpit';step=0;stop();
      if(name==='ladder'){
        mode='ladder';dir=1;progress=0;phi=PI;
        // Approach around the monopile, then align on the west face.
        angle=Math.atan2(p.y+78,p.x-11);travel=hypot(p.x-11,p.y+78);
      }else{
        mode='sub';auto=true;surface=false;hatch=1;heave=helm=speed=0;
        if(name==='dive'||inside){
          Object.assign(vessel,{x:7,y:-2,yaw:.58,z:floor(7,-2)+1.08});
          route=6;hatch=0;speed=1.2;
        }else route=nearestRoute();
      }
      hud.hidden=false;document.body.classList.add('trip-mode');view();controls();
    }
    function tower(dt,t,cam,rig,p){
      const delta=axis('KeyD','KeyA')+axis('KeyW','KeyS');
      let moving=false, climbing=false;
      if(mode==='ladder'&&dir===1&&progress===0&&
          (Math.abs(turn(PI-angle))>.001||Math.abs(travel-2.34)>.001)){
        const diff=turn(PI-angle);
        angle+=clamp(diff,-dt*1.55,dt*1.55);
        travel+=clamp(2.34-travel,-dt*3,dt*3);
        p.x=11+travel*cos(angle);p.y=-78+travel*sin(angle);p.z=water(p.x,p.y)-1;
        p.yaw=Math.abs(diff)>.04?angle+Math.sign(diff)*PI/2:0;
        step+=dt*5;rig.swim(t,step,2);
        rig.root.position.set(p.x,p.y,p.z+1);rig.root.rotation.set(0,0,p.yaw);
        cam.position.set(p.x+3*cos(angle+.46),p.y+3*sin(angle+.46),1.96);
        cam.lookAt(p.x,p.y,.66);readout('风机检修梯','靠近西侧梯口');return;
      }
      if(mode==='deck'||(dir<0&&Math.abs(turn(PI-phi))>.001)){
        if(mode==='deck'){
          phi+=clamp(delta,-1,1)*dt*.91;moving=!!delta;
        }else{
          phi+=clamp(turn(PI-phi),-1.32*dt,1.32*dt);moving=true;
        }
        p.yaw=phi+(moving?Math.sign(mode==='deck'?delta:turn(PI-phi))*PI/2:0);
        p.x=11+1.53*cos(phi);p.y=-78+1.53*sin(phi);p.z=5.031;
      }else{
        const drive=axis('KeyW','KeyS');
        progress=clamp(progress+(drive||dir)*dt*(drive?2.01:1.39),0,6.84);
        if(progress===0&&(dir<0||drive<0)){
          exit({x:8.13,y:-78,yaw:0,z:water(8.13,-78)-1},true);return;
        }
        p.yaw=0;p.z=Math.min(progress-1,5.031);
        p.x=eased(8.66,9.47,clamp((progress-6.031)/.809,0,1));p.y=-78;
        climbing=progress<6.031;moving=!climbing;
        if(progress>=6.84){mode='deck';phi=PI;controls();}
      }
      step+=dt*(moving?5.4:0);rig.walk(t,step,moving?1.5:0,0);
      if(climbing){
        const phase=PI*(p.z+.69)/.295;
        rig.body.position.z=-.036;rig.torso.rotation.y=.064;
        rig.head.rotation.set(0,-.23,0);
        for(const [arm,leg] of [[rig.armL,rig.legL],[rig.armR,rig.legR]]){
          const lift=.5+.5*arm.side*cos(phase);
          const knee=.58+1.23*lift;
          leg.rotation.y=-knee*.5-.26;
          leg.userData.knee.rotation.y=knee;
          leg.userData.foot.rotation.y=.26-knee*.5;
          arm.pivot.rotation.set(.19*arm.side,-2.42+.98*lift,0);
          arm.fore.rotation.set(0,1.28+.36*lift,0);
        }
      }
      rig.root.position.set(p.x,p.y,p.z);rig.root.rotation.set(0,0,p.yaw);
      if(inside){
        const a=phi+az;cam.position.set(p.x,p.y,p.z+1.27);
        cam.lookAt(p.x+cos(a),p.y+sin(a),cam.position.z+Math.tan(el-.16));
      }else{
        const a=phi+clamp(.55+az,-1.08,1.08);
        const d=(climbing?3.28:3.48)*zoom;
        cam.position.set(p.x+d*cos(a),p.y+d*sin(a),Math.max(1.05,p.z+(climbing?1.5:2.49)+d*el));
        cam.lookAt(p.x,p.y,p.z+.81);
      }
      readout(mode==='deck'?'风机观景平台':'风机检修梯',
        '高度 '+Math.max(0,p.z).toFixed(1)+' m  ·  '+(mode==='deck'?'沿平台环行':dir>0?'向上攀爬':'返回水面'));
    }

    // The pressure hull's lowest skid is 0.91 m below its origin. Sample
    // the footprint, not just the centre, and reserve space above PL-01.
    function floor(x,y){
      let z=env.seabedZ(x,y);
      for(let i=0;i<8;++i)z=Math.max(z,env.seabedZ(x+1.49*cos(i*PI/4),y+1.49*sin(i*PI/4)));
      return z+1.24+clamp((3.6-env._clearance(x,y))*.74,0,1.17);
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
        const [x,y]=trail[route];
        if(hypot(x-v.x,y-v.y)<2.65)route=route===trail.length-1?6:route+1;
        const diff=turn(Math.atan2(y-v.y,x-v.x)-v.yaw);
        command=clamp(diff*1.88,-1,1);desired=2.54*Math.max(0,cos(diff));
        vertical=clamp((minZ+1.08-v.z)*1.22,-.95,1.15);
      }else if(surface)vertical=1.39;
      hatch=Math.max(0,hatch-dt*1.5);
      if(hatch>0)desired=vertical=0;
      speed+=clamp(desired-speed,-dt*2.4,dt*1.65);
      helm+=(command-helm)*(1-Math.exp(-dt*4.6));
      v.yaw+=helm*dt*.91;
      heave+=clamp(vertical-heave,-dt*2.85,dt*2.85);
      const dx=dt*speed*cos(v.yaw),dy=dt*speed*sin(v.yaw);
      const next=floor(v.x+dx,v.y+dy);
      limit=solid(v.x+dx,v.y+dy)||next>top||next>Math.max(minZ,v.z)+dt*1.75;
      if(!limit){v.x+=dx;v.y+=dy;}
      else{
        speed=0;
        if(auto){auto=false;controls();}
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
        const x=v.x+cos(a)*cos(q)*d,y=v.y+sin(a)*cos(q)*d;
        const z=Math.max(env.seabedZ(x,y)+.5,v.z+sin(q)*d);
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
      rig.root.visible=!inside;rig.root.scale.setScalar(1);
      (mode==='sub'?dive:tower)(dt,ctx.simTime(),cam,rig,p);
    }
    return {get active(){return !!mode;},get onDeck(){return mode==='deck';},get inCabin(){return mode==='sub'&&inside;},get depthZ(){return mode==='sub'?vessel.z:null;},gate,wind,near,blocked,passive,enter,frame,leave,stop};
  }
  global.createPierTrips=createPierTrips;
})(window);
