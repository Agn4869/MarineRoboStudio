// One operator, one vessel transform. Keep the G1 rig in the actual cabin
// even when the player switches to a chase camera.
window.createBridgePilot = function(ctx,showPrompt,hidePrompt,leave,release){
  const {T,camera,canvas,el}=ctx;
  const clamp=(x,a,b)=>Math.min(b,Math.max(x,a));
  let originalFov=null;
  let mode='',entry=null,x=0,y=0,phase=0,yaw=0,pitch=0,drag,orientation=0;
  let instruments=false,focus=0;
  const keys=new Set();
  const station=()=>ctx.currentBridge();
  const walks=()=>mode==='walk'||mode==='approach'||mode==='return';
  const cameraViews=el('views'),view=document.createElement('button');
  view.id='bridgeView';view.hidden=true;view.textContent='舱内驾驶';
  el('homeView').after(view);
  const bar=document.createElement('div');
  bar.id='bridgeControls';bar.hidden=true;
  bar.innerHTML='<button data-seat="v"></button><button data-seat="c"></button><button data-seat="e"></button><button data-seat="f"></button>';
  document.body.appendChild(bar);
  const button=id=>bar.querySelector('[data-seat="'+id+'"]');
  const label=(key,s)=>{
    const b=button(key);
    if(b.dataset.text===s)return;
    b.dataset.text=s;b.hidden=!s;
    b.innerHTML='<kbd>'+key.toUpperCase()+'</kbd>'+s;
  };
  function stop(){keys.clear();drag=null;release();}
  function change(next){
    stop();mode=next;yaw=0;instruments=false;focus=0;pitch=mode==='eye'?.177:.115;
    if(mode==='eye')originalFov??=camera.fov;
    else if(originalFov!==null){
      camera.fov=originalFov;originalFov=null;
      camera.updateProjectionMatrix();
    }
    bar.hidden=!mode;
    document.body.classList.toggle('inside-bridge',!!mode);
    view.textContent=walks()?'甲板漫步':mode==='shoulder'?'舱内跟随':'舱内驾驶';
    view.classList.toggle('active',!!mode);
    if(mode){
      el('homeView').classList.remove('active');
      el('viewName').textContent=walks()?'甲板漫步':mode==='eye'?'舱内驾驶':'舱内跟随';
      hidePrompt();
    }else{
      if(entry && (el('viewName').textContent.startsWith('舱内')||el('viewName').textContent==='甲板漫步')){
        el('viewName').textContent=el('homeView').textContent;
        el('homeView').classList.add('active');
      }
      entry=null;
    }
  }
  function begin(next){
    const bridge=station();if(!bridge||!ctx.env.harborMode)return;
    const c=bridge.cfg;
    entry=bridge;
    x=next==='walk'?c.stern:c.x;y=next==='walk'?0:c.y;
    orientation=0;phase=0;change(next);
  }
  function manage(key){
    const {boat}=ctx.current(),standing=Math.hypot(boat.u,boat.v)<.55;
    if(key==='v'&&mode==='eye'){instruments=!instruments;yaw=0;pitch=.177;return;}
    if(key==='escape'){change('');el('homeView').click();return;}
    if(key==='c'){
      if(walks())return;
      if(!mode)begin('eye');
      else if(mode==='eye')change('shoulder');
      else change('');
      return;
    }
    if(key==='e'){
      if(walks()){
        if(mode==='approach')change('walk');
        else if(x<entry.cfg.aft-.1){change('');leave();}
        else change('return');
      }else if(standing){
        ctx.secureAtPier();
        if(!mode)begin('eye');
        x=entry.cfg.x-.14;y=entry.cfg.y;change('walk');
      }else ctx.secureAtPier();
    }
    if(key==='f'){
      if(walks()){
        if(mode==='approach')change('walk');
        else change('approach');
      }else if(!standing)ctx.secureAtPier();
      else {change('');leave();}
    }
  }
  view.addEventListener('click',()=>{
    el('homeView').click();
    begin('eye');
    cameraViews.hidden=true;el('chooseView').setAttribute('aria-expanded','false');
  });
  cameraViews.addEventListener('click',e=>{if(mode&&e.target.closest('button')!==view)change('');},true);
  bar.onclick=e=>{const code=e.target.closest('button')?.dataset.seat;if(code)manage(code);};
  function keydown(e){
    if(!ctx.env.harborMode||!station()||ctx.freeView()||ctx.room?.visible)return false;
    const id=e.code;
    if(id==='KeyC'||id==='KeyE'||(mode==='eye'&&id==='KeyV')||mode&&(id==='KeyF'||id==='Escape')){
      e.preventDefault();e.stopImmediatePropagation();
      if(!e.repeat)manage(id==='Escape'?'escape':id[3].toLowerCase());
      return true;
    }
    if(walks()&&['KeyW','KeyS','KeyA','KeyD','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(id)){
      if(mode!=='walk'&&!e.repeat)change('walk');
      e.preventDefault();e.stopImmediatePropagation();keys.add(id);return true;
    }
    return false;
  }
  window.addEventListener('keyup',e=>keys.delete(e.code));
  window.addEventListener('blur',stop);
  canvas.addEventListener('pointerdown',e=>{
    if(!mode||e.button!==0)return;
    e.stopImmediatePropagation();canvas.setPointerCapture(e.pointerId);
    drag={x:e.clientX,y:e.clientY,id:e.pointerId};
  },true);
  canvas.addEventListener('pointermove',e=>{
    if(!mode||!drag||drag.id!==e.pointerId)return;
    yaw=clamp(yaw-(e.clientX-drag.x)*.005,-1.38,1.38);
    pitch=clamp(pitch+(e.clientY-drag.y)*.005,-.47,.75);
    drag.x=e.clientX;drag.y=e.clientY;
  },true);
  canvas.addEventListener('lostpointercapture',()=>drag=null);
  const forward=new T.Vector3(),up=new T.Vector3(),look=new T.Vector3();
  function update(avatar,t,dt){
    const b=station(),{boat}=ctx.current();
    view.hidden=!b||!ctx.env.harborMode;
    if(mode&&(!b||entry!==b||view.hidden||ctx.freeView()))change('');
    if(!b||!boat)return false;
    const c=b.cfg,unit=ctx.visualScale(),s=c.scale;
    const rud=Number(el('rudder')?.value||0)*Math.PI/180;
    b.update(t,boat,rud,!!mode||ctx.nearVessel(),Number(el('thrust').value));
    const frame=b.bridge;
    frame.updateWorldMatrix(true,false);
    let step=0,walk=walks();
    if(walk){
      const ox=x,oy=y,dx=dt*1.54;
      if(mode==='walk'){
        const f=Number(keys.has('KeyW')||keys.has('ArrowUp'))-Number(keys.has('KeyS')||keys.has('ArrowDown'));
        const side=Number(keys.has('KeyA')||keys.has('ArrowLeft'))-Number(keys.has('KeyD')||keys.has('ArrowRight'));
        x=clamp(x+dx*f,c.stern-.11,c.x+.05);
        y+=dx*side;
      }else{
        const dest=mode==='approach'?c.x:c.stern;
        x+=clamp(dest-x,-dx,dx);
        const u=clamp((x-c.aft-.065)/(c.x-c.aft-.065),0,1);
        y+=clamp(c.y*u-y,-dx,dx);
        if(Math.abs(x-dest)<.015&&Math.abs(y-(mode==='approach'?c.y:0))<.018){
          if(mode==='approach'){change('eye');walk=false;}
          else change('walk');
        }
      }
      const size=c.scale*.195;
      const limit=Math.abs(x-c.aft)<.4?c.door-size:x<c.aft?.32:c.w-.63;
      const width=Math.max(.135,limit);
      y=clamp(y,-Math.max(width,x>c.aft+.4?Math.abs(c.y)+.027:0),Math.min(width,.245));
      if(x>c.x-.55)y=Math.min(y,c.scale<1?.074:.09);
      const dist=Math.hypot(x-ox,y-oy);step=dist/Math.max(.001,dt);phase+=dist*6.6;
      orientation+=(clamp((y-oy)/Math.max(.05,Math.abs(x-ox)),-.59,.59)-orientation)*Math.min(1,dt*8);
    }
    if(!walk){x=c.x;y=c.y;orientation=0;}
    const ground=u=>{
      const f=clamp((u-c.aft+.16)/.47,0,1);
      if(c.code==='K 108')return c.deck+.147*f+.107*clamp((u+.92)/.62,0,1);
      return c.deck+(c.floor-c.deck)*f;
    };
    const z=ground(x),q=avatar.root;
    q.visible=true;q.scale.setScalar(unit*s);
    q.position.set(x,y,z).applyMatrix4(frame.matrixWorld);
    frame.getWorldQuaternion(q.quaternion);
    q.rotateZ(orientation);
    if(walk)avatar.walk(t,phase,step,0);
    else{
      avatar.steer(t,rud,boat.roll||0,boat.pitch||0,true,false,c.helmTilt);
      avatar.helm.visible=avatar.post.visible=false;
    }
    if(!mode){
      if(ctx.env.harborMode&&Math.hypot(boat.u,boat.v)<=.55)showPrompt('下船 · C 舱内驾驶 · E 离舵',true);
      else hidePrompt();
      return true;
    }
    const eye=mode==='eye',side=c.scale<1?.158:.302;
    // Look down from the same seat. Keep both lower arms on the physical wheel.
    focus+=((instruments?1:0)-focus)*(1-Math.exp(-10*dt));
    const rear=walk?1.13:s<1?.648:.903,offset=walk?0:eye?(.046+.058*focus)*s:side;
    const ahead=eye?(.066-.207*focus)*s:-rear*s;
    if(eye){
      // Frame the screen edges and both hands without losing the horizon.
      const fov=clamp(2*Math.atan(1.17/camera.aspect)*180/Math.PI,68-5*focus,86);
      if(Math.abs(camera.fov-fov)>.01){camera.fov=fov;camera.updateProjectionMatrix();}
    }
    const approach=clamp((c.aft-.21-x)*1.86,0,1);
    const h=eye?1.276+.014*focus:walk?1.157+.308*approach:s<1?1.267:1.328;
    camera.position.set(x+ahead,y+offset,z+h*s).applyMatrix4(frame.matrixWorld);
    const rot=frame.getWorldQuaternion(lookRotation);
    const tilt=pitch+.172*focus;
    forward.set(Math.cos(yaw)*Math.cos(tilt),Math.sin(yaw)*Math.cos(tilt),-Math.sin(tilt)).applyQuaternion(rot);
    const oldUp=up.copy(camera.up);
    camera.up.set(0,0,1).applyQuaternion(rot);
    camera.lookAt(look.copy(camera.position).add(forward));
    camera.up.copy(oldUp);
    if(eye){
      avatar.head.visible=false;
      // Exclude only the chest shell from the eye camera. Leave both arms
      // and hands in the same physical positions as in the following view.
      for(const child of avatar.torso.children)if(child.isMesh)child.visible=false;
    }
    const stopped=Math.hypot(boat.u,boat.v)<.55;
    label('v',eye?(instruments?'看航道':'看仪表'):'');
    label('c',walk?'':eye?'舱内跟随':'船外跟随');
    label('e',walk?(mode==='approach'?'':x<c.aft-.1?'下船':'返回甲板'):stopped?'离舵':'');
    label('f',walk?(mode==='approach'?'停下':x>c.x-.5?'掌舵':'走到舵位'):stopped?'下船':'停车');
    return true;
  }
  const lookRotation=new T.Quaternion();
  return {begin,update,keydown,close(){if(mode)change('');},get inside(){return !!mode;},get walking(){return walks();}};
};
