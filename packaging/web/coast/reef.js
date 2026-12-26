// Positive Y follows the reef. All depths, sight lines and velocities use metres.
(function () {
  'use strict';
  const T=window.THREE, $=id=>document.getElementById(id);
  const query=new URLSearchParams(location.search);
  const {sin,cos,atan2,min,max,PI}=Math, clamp=T.MathUtils.clamp;
  const vec=(...p)=>new T.Vector3(...p), ease=(a,b,x)=>T.MathUtils.smoothstep(x,a,b);
  const channel=y=>2.6*sin(.105*y);
  function floor(x,y){
    const deep=ease(12,63,y), u=Math.abs(x-channel(y));
    const bank=ease(1.3,6.8,u+.48*sin(y*.95)+.3*sin(.66*x));
    return -6.1-11.7*deep+bank*(2.05+deep*3.8+.63*sin(.42*y+x*.29)+.35*sin(x*1.2+y))
      +.115*sin(.75*x+y*.25)+.1*sin(y*.62)+.045*sin(y*2.3+x*.65);
  }

  let renderer;
  try {renderer=new T.WebGLRenderer({antialias:true,powerPreference:'high-performance'});}
  catch(err){$('loading').textContent='无法打开三维海域，请启用浏览器硬件加速后重试。';return;}
  renderer.outputEncoding=T.sRGBEncoding;
  const canvas=renderer.domElement;
  document.body.prepend(canvas);
  const tier=query.get('quality'), ultra=tier==='ultra';
  const low=tier==='low'||(!tier&&(innerWidth<760||navigator.hardwareConcurrency<=4));
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(55,1,.029,155);
  camera.up.set(0,0,1);
  scene.background=new T.Color(.003,.132,.285);
  const sky=new T.HemisphereLight(0xc8f5ff,0x56748a,.71);
  sky.position.set(0,0,1);
  const sun=new T.DirectionalLight(0xfff7e4,1.22);
  sun.position.set(7,4.25,25);
  scene.add(sky,sun);
  const optics=createReefOptics(T,scene,floor,low);
  const garden=createReefGarden(T,scene,optics.finish,floor,low);
  optics.bake(renderer);
  const fauna=createReefFauna(T,scene,optics.finish);
  const schools=createReefSchools(T,scene,optics.finish,floor,garden.anchors,low);
  const animals=[fauna.turtle,...fauna.rays,fauna.shark,...fauna.dolphins,fauna.reefShark].map(a=>a.position);

  // Constant phase trajectories continue even when leaving the guided dive.
  // Tangents drive the attitude, independent of display cadence and seeking.
  const delta=vec();
  function swim(body,path,t,bank){
    path(body.position,t);path(delta,t+.025);delta.sub(body.position);
    body.rotation.set(atan2(delta.z,Math.hypot(delta.x,delta.y)),bank,atan2(-delta.x,delta.y),'ZXY');
  }
  function turtle(p,t){
    // Peel away above the left wall, well clear of the subsequent manta pass.
    const cruise=max(t-13,0)*.105;
    const y=1.14+min(t,13)*.995+9.48*sin(cruise);
    p.set(channel(y)+1.27*sin(t*.50-1.38)+.69*(1-ease(0,3.2,t))-2.28*ease(11,16,t)-8*(1-cos(cruise)),y,-3.82+.49*(1-ease(0,3.5,t))+.38*sin(.59*t)+2.34*ease(10,16,t));
  }
  const rays=fauna.rays.map((_,i)=>(p,t)=>{
    const a=(t-30-i*1.78)*.058;
    p.set(-21*sin(a)+.4,33.52+i*2.18+11*(1-cos(a)),-2.56+.49*sin(t*.41+i)-.23*i);
  });
  const dolphins=fauna.dolphins.map((_,i)=>(p,t)=>{
    const a=(t-36.5-i*1.05)*.14;
    p.set(18*sin(a),48+i*1.4+7*(cos(a)-1),-4.16+.67*sin(t*1.45-i));
  });
  const shark=(p,t)=>{const a=.079*(t-48);p.set(23*sin(a),64-10*sin(a)+9*(1-cos(a)),-6.1+.46*sin(t*.46));};
  const grey=(p,t)=>p.set(-12*sin(.092*(t-38)),52+7*cos(.092*(t-38)),-10+.45*sin(t*.65));
  function fleet(t){
    swim(fauna.turtle,turtle,t,.098*sin(.76*t));
    fauna.rays.forEach((body,i)=>swim(body,rays[i],t,.16*sin(t*.4+i)));
    fauna.dolphins.forEach((body,i)=>swim(body,dolphins[i],t,.09*sin(t*.48-i)));
    swim(fauna.shark,shark,t,.065*sin(.69*t));swim(fauna.reefShark,grey,t,.12);
    fauna.update(t);
  }

  const home=garden.anchors[3];
  // Two splines with timed knots allow the lens to linger independently
  // of the diver, in particular on the anemone and the overhead pass.
  function path(rows){
    const curve=new T.CatmullRomCurve3(rows.map(([,x,y,z])=>vec(x,y,z)),false,'centripetal');
    return (t,out)=>{
      let i=0;while(i<rows.length-2&&t>rows[i+1][0])i++;
      const u=clamp((t-rows[i][0])/(rows[i+1][0]-rows[i][0]),0,1);
      return curve.getPoint((i+u)/(rows.length-1),out);
    };
  }
  const eye=path([
    [0,.36,-2.39,-4.28],[4,.1,1.59,-3.78],[9,3.26,6.46,-4.11],
    [13,2.57,11.5,-3.7],[16,2.5,16.63,-4.86],[18,2,20.94,home.z+1.02],
    [20,home.x-1.04,23.17,home.z+.6],[21.6,home.x-1.03,23.65,home.z+.43],
    [24,1.29,25.17,-6.85],[27,.08,28.74,-5.66],[31,-1.12,31.74,-5.31],
    [34,-1.84,37,-6.7],[37,-1.72,42.8,-7.6],[41,-1.75,48.8,-8.83],
    [45,-.95,53,-9.35],[48,.4,56,-9.95],[51,1.6,59.8,-10.12],
    [54,3.8,62,-8.65],[57,5.45,63.85,-6.38],[60,6.48,65.55,-4.64]
  ]);
  const target=path([
    [0,.25,2,-4.1],[5,1.9,8,-4.02],[10,2.92,12,-4],[14,2.41,17,-4.86],
    [17,2.52,21.7,home.z+.26],[19,home.x,home.y,home.z+.085],[21.6,home.x,home.y,home.z+.085],
    [23.5,2.35,27,-6.67],[26,1.72,33,-3.48],[29,1.5,33.6,-2.33],[31,-1.12,34.24,-2.37],
    [33,-2.14,40,-3.8],[36,-1.4,48,-4.54],[38,1.08,50,-5.83],
    [42,-.5,56,-7.44],[45,-2.6,62,-6.66],[48,1,64,-6.3],[51,5.5,62.7,-6],
    [54,10.3,61.2,-5.21],[57,10.45,65.7,-.52],[60,7.55,66.12,0]
  ]);
  let scale=1;
  function resize(){
    const w=innerWidth,h=innerHeight;
    camera.aspect=w/h;camera.fov=clamp(55+max(0,1.45-w/h)*23,55,82);
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(min(devicePixelRatio,Math.sqrt((ultra?8294400:low?990000:2359296)/(w*h)))*scale);
    renderer.setSize(w,h);
  }
  resize();window.addEventListener('resize',()=>{resize();dirty=true;});
  const music=$('music');
  let ac,hydro,wet=false,score=false,started=false,playing=false,free=false;
  function audio(){
    if(!ac && window.AudioContext){
      ac=new AudioContext();
      if(ac.createStereoPanner)hydro=createHydrophone(ac,ac.destination);
      const bed=ac.createGain();bed.gain.value=1.7;
      ac.createMediaElementSource(music).connect(bed).connect(ac.destination);
    }
    if(ac?.state==='suspended')ac.resume();
  }
  // Local previews can be served by servers without byte ranges. A single
  // compressed object URL also permits immediate seeking on those servers.
  let scoreReady=false,loadingScore=false;
  function prepareScore(){
    if(loadingScore)return;
    loadingScore=true;
    fetch(music.src).then(r=>{
      if(!r.ok)throw new Error('Score unavailable');
      return r.blob();
    }).then(blob=>{
      music.addEventListener('loadedmetadata',()=>{scoreReady=true;sync();},{once:true});
      music.src=URL.createObjectURL(blob);
      music.load();
    }).catch(()=>{loadingScore=false;score=false;sync();});
  }
  music.addEventListener('error',()=>{score=false;sync();});
  function sync(){
    const active=started&&playing&&!document.hidden;
    if(score&&active&&!scoreReady)prepareScore();
    if(score&&active&&scoreReady){
      music.volume=1;
      if(!free&&Math.abs(music.currentTime-time)>.24)music.currentTime=time;
      if(free&&music.ended)music.currentTime=0;
      music.play().catch(()=>{if(!music.paused||!playing||document.hidden)return;score=false;sync();});
    }else music.pause();
    if(!wet||!active)hydro?.(0,0,100,false);
    $('score').setAttribute('aria-pressed',score);
    $('sound').setAttribute('aria-pressed',wet);
    $('free').setAttribute('aria-pressed',free);
    $('free').textContent=free?'回导览':'自由潜水';
    $('play').textContent=playing?'暂停':time>=60?'重播':'继续';
  }
  const look=vec(),sight=vec(),velocity=vec(),wish=vec(),last=vec(),blend=vec();
  const keys=new Set(),nav=[...document.querySelectorAll('[data-t]')];
  let time=clamp(Number(query.get('t'))||0,0,60),yaw=0,pitch=0,drag,previous=0;
  let dirty=true,segment=-1,avg=0,frames=0,runTime=time;
  function toggleFree(on){
    if(on===free)return;
    if(on){
      camera.getWorldDirection(sight);
      yaw=atan2(sight.x,sight.y);pitch=Math.asin(clamp(sight.z,-1,1));
      velocity.set(0,0,0);playing=true;
    }else{
      yaw=pitch=0;
      // A short dip to black hides the return across an arbitrary distance.
      if(canvas.animate)canvas.animate([{opacity:0},{opacity:1}],{duration:530});
      runTime=time;dirty=true;if(time>=60)playing=false;
    }
    free=on;document.body.classList.toggle('free',on);sync();
  }
  function seek(t){
    toggleFree(false);runTime=time=t;playing=true;yaw=pitch=0;sync();
  }
  function play(){
    if(!free&&time>=60)seek(0);
    else {playing=!playing;sync();}
  }
  function start(sound){
    if(sound)audio();
    wet=score=sound;started=true;
    $('welcome').classList.add('rolling');document.querySelector('footer').hidden=false;
    playing=time<60;previous=performance.now();sync();
  }
  $('enter').onclick=()=>start(true);$('silent').onclick=()=>start(false);
  $('play').onclick=play;$('free').onclick=()=>toggleFree(!free);
  $('sound').onclick=()=>{audio();wet=!wet;sync();};
  $('score').onclick=()=>{audio();score=!score;sync();};
  $('view').onclick=()=>document.body.classList.toggle('still');
  nav.forEach(b=>b.onclick=()=>seek(Number(b.dataset.t)));
  document.addEventListener('visibilitychange',()=>{previous=performance.now();sync();});
  window.addEventListener('blur',()=>{keys.clear();drag=null;});
  window.addEventListener('keydown',e=>{
    if(!started||e.ctrlKey||e.metaKey||e.altKey)return;
    if(e.code==='Space'){e.preventDefault();if(!e.repeat)play();}
    if(e.repeat)return;
    if(e.code==='KeyH')$('view').click();
    if(e.code==='Escape'){
      if(document.body.classList.contains('still'))$('view').click();else toggleFree(false);
    }
    if(/^Key[WASDQE]$/.test(e.code)){toggleFree(true);keys.add(e.code);}
  });
  window.addEventListener('keyup',e=>keys.delete(e.code));
  document.querySelectorAll('[data-key]').forEach(b=>{
    b.onpointerdown=e=>{b.setPointerCapture(e.pointerId);keys.add(b.dataset.key);};
    b.onlostpointercapture=()=>keys.delete(b.dataset.key);
  });
  canvas.onpointerdown=e=>{
    if(!started)return;
    canvas.setPointerCapture(e.pointerId);drag=[e.clientX,e.clientY];
  };
  canvas.onpointermove=e=>{
    if(!drag)return;
    const f=2.2/min(innerWidth,innerHeight);
    yaw-=(e.clientX-drag[0])*f;
    pitch=clamp(pitch+(e.clientY-drag[1])*f,-1.5,1.5);
    dirty=true;drag[0]=e.clientX;drag[1]=e.clientY;
  };
  canvas.onlostpointercapture=()=>{drag=null;};
  canvas.onclick=()=>document.body.classList.remove('still');
  function swimView(dt){
    const val=k=>Number(keys.has('Key'+k));
    const forward=val('W')-val('S'),right=val('D')-val('A');
    const s=sin(yaw),c=cos(yaw);
    sight.set(s*cos(pitch),c*cos(pitch),sin(pitch));
    wish.copy(sight).multiplyScalar(forward);
    wish.x+=right*c;wish.y-=right*s;wish.z+=val('E')-val('Q');
    velocity.lerp(wish.clampLength(0,1).multiplyScalar(2.6),1-Math.exp(-5.7*dt));
    const p=camera.position;
    const x=clamp(p.x+velocity.x*dt,-13,13),y=clamp(p.y+velocity.y*dt,-5,74);
    const bottom=optics.clearance(p.x,p.y);
    const limit=max(p.z+.07,bottom);
    // Slide past obstructions instead of snapping to the top of the coral.
    if(optics.clearance(x,p.y)<=limit)p.x=x;
    if(optics.clearance(p.x,y)<=limit)p.y=y;
    p.z=clamp(p.z+velocity.z*dt,min(optics.clearance(p.x,p.y),p.z+dt*.85),-.44);
    look.copy(p).add(sight);
  }
  function guide(dt){
    const p=eye(time,camera.position);
    target(time,look);
    p.z+=.054*sin(time*1.14);p.x+=.07*sin(time*.67);
    turtle(blend,time);
    look.lerp(blend,.87*(1-ease(10,15,time)));
    // Keep the lead animal in view on portrait screens.
    if(camera.aspect<1){
      const k=clamp((1-camera.aspect)*1.6,0,1);
      rays[0](blend,time);
      look.lerp(blend,k*.8*ease(24,27,time)*(1-ease(30.8,32.4,time)));
      shark(blend,time);
      look.lerp(blend,k*.75*ease(43,45,time)*(1-ease(50,53,time)));
    }
    if(!drag){
      yaw*=Math.exp(-dt*1.7);pitch*=Math.exp(-dt*1.7);
    }
    if(yaw||pitch){
      sight.subVectors(look,p).normalize();
      const y=atan2(sight.x,sight.y)+yaw,r=clamp(Math.asin(sight.z)+pitch,-1.56,1.56);
      look.set(sin(y)*cos(r),cos(y)*cos(r),sin(r)).add(p);
    }
  }
  function frame(now){
    requestAnimationFrame(frame);
    const dt=clamp((now-previous)*.001,0,.12);previous=now;
    if(document.hidden||(!playing&&frames>=2&&!dirty))return;
    dirty=false;
    if(started&&playing){
      if(!free){
        time=min(60,time+dt);
        if(time<59.9&&score&&!music.paused&&music.readyState>=3&&Math.abs(time-music.currentTime)>.35)time+=clamp(music.currentTime-time,-dt*.3,dt*.3);
        if(time>=60){playing=false;sync();}
        runTime=time;
      }else runTime+=dt;
    }
    last.copy(camera.position);
    if(free)swimView(playing?dt:0);else guide(playing?dt:0);
    camera.lookAt(look);camera.updateMatrixWorld();
    fleet(runTime);
    garden.update(runTime,camera);schools.update(runTime,camera,animals);
    optics.update(runTime,fauna.shark.position,fauna.turtle.position);
    renderer.render(scene,camera);
    if(wet&&playing)hydro?.(-camera.position.z,last.distanceTo(camera.position)/max(.001,dt),camera.position.distanceTo(fauna.shark.position));
    if(++frames%6===1)$('depth').textContent=(-camera.position.z).toFixed(1)+' m';
    const index=free?-1:nav.filter(b=>+b.dataset.t<=time).length-1;
    if(index!==segment){segment=index;nav.forEach((b,i)=>b.setAttribute('aria-current',i===segment));}
    if(frames===2){$('launch').hidden=false;$('loading').hidden=true;}
    if(playing&&!ultra&&frames>25){
      avg+=.05*(dt-avg);
      if(frames%100===0&&avg>.037&&scale>.66){scale*=.86;resize();}
    }
  }
  requestAnimationFrame(frame);
})();
