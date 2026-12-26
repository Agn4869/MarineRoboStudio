// First-person keeper's quarters. Positions match export_keeper_interior.py,
// in metres, before the lighthouse's world translation and rotation.
(function (global) {
  'use strict';
  const pi = Math.PI;
  const clamp = (x,lo,hi) => Math.max(lo,Math.min(hi,x));
  const ease = n => n*n*(3-2*n);
  const mix = (a,b,f) => a+(b-a)*f;
  const objects = [
    ['bed', '躺下休息', [-1.79,-1.31,.025],[-.949,.686,.58]],
    ['bed', '躺下休息', [-1.72,.083,.50],[-1.075,.55,.652]],
    ['bed', '躺下休息', [-1.79,.554,.49],[-.946,.68,.778]],
    ['door','走出小屋',[-.30,-1.688,0],[.30,-1.565,1.23]],
    ['door','走出小屋',[.121,-1.57,.513],[.273,-1.485,.654]],
    ['log','翻看值班簿',[.13,.965,.735],[.628,1.358,.812]],
    ['chart','查看墙上海图',[-.965,1.496,.748],[.161,1.61,1.395]],
    ['paper','查看航线图',[-.672,.921,.73],[.119,1.469,.778]],
    ['scope','用望远镜看海',[1.51,.463,.893],[1.838,.757,1.043]],
    ['books','近看藏书',[1.505,.377,.194],[1.997,1.286,.895]],
    ['lamp','床头灯',[-1.657,.191,.737],[-1.349,.482,.951]],
    ['lamp','床头灯',[-1.826,.411,1.29],[-1.698,.58,1.475]],
    ['desk','台灯',[.605,1.108,1.061],[.872,1.371,1.35]]
  ];
  // All eye positions remain inside the room. +Y faces the writing desk.
  const eyes = {
    bed:   [-1.39,.282,.681,-1.25,.035],
    log:   [.398,.916,1.193,pi/2+.063,-1.032],
    chart: [-.398,.694,1.076,pi/2,-.02],
    paper: [-.298,.824,1.317,pi/2-.09,-1.006],
    scope: [1.164,-1.495,.969,-pi/2,-.17],
    books: [.839,.833,.621,-.025,-.111]
  };
  const label = {bed:'起身',log:'合上值班簿',chart:'收起海图',paper:'放下航线图',scope:'放下望远镜',books:'离开书架'};

  global.createKeeperVisit = function(T,room,camera,lights) {
    const zoom=camera.zoom;
    const ray=new T.Raycaster(),pointer=new T.Vector2(),inverse=new T.Matrix4(),hit=new T.Vector3();
    const targets=objects.map(([key,name,min,max])=>({
      key,name,box:new T.Box3(new T.Vector3(...min),new T.Vector3(...max))
    }));
    let mode='',phase=0,returning=false,fade=0,turned=false,rested=false,dx=0,dy=0;
    let focus=null, cursor=null, tick=0, lastMs=0;
    const night=()=>document.body.classList.contains('night-nav');
    const hud=document.createElement('div');
    hud.id='keeperVisit';
    hud.innerHTML='<div class="keeperVeil"></div><div class="keeperMask"></div>'+
      '<div class="keeperActions"><button type="button"><kbd>E</kbd><span></span></button>'+
      '<button type="button" hidden></button></div>';
    document.body.appendChild(hud);
    document.body.classList.add('keeper-inside');
    const [use,sleep]=hud.querySelectorAll('button');
    const caption=use.querySelector('span');
    const veil=hud.querySelector('.keeperVeil');
    function drawHint(target){
      focus=target;
      let action=target?.name;
      if(target && (target.key==='lamp'||target.key==='desk'))
        action=(lights[target.key].value?'关闭':'打开')+action;
      const title=mode?label[mode]:action || '点击物品互动 · 拖动环顾';
      if(caption.textContent!==title)caption.textContent=title;
      use.disabled=!mode&&!target;
      hud.classList.toggle('canUse',!!target);
      sleep.hidden=mode!=='bed'||!document.getElementById('ambienceNight');
      if(!sleep.hidden)sleep.textContent=night()?'睡到天亮':'睡到夜晚';
    }
    function pick(x=0,y=0){
      camera.updateMatrixWorld(true);
      room.updateWorldMatrix(true,false);
      ray.setFromCamera(pointer.set(x,y),camera);
      ray.ray.applyMatrix4(inverse.copy(room.matrixWorld).invert());
      let nearest=null,dist=Infinity;
      for(const item of targets){
        if(!ray.ray.intersectBox(item.box,hit))continue;
        const d=hit.distanceToSquared(ray.ray.origin);
        if(d<dist){dist=d;nearest=item;}
      }
      return nearest;
    }
    function point(event){
      if(!event)return null;
      const r=event.target.getBoundingClientRect();
      return {x:2*(event.clientX-r.left)/r.width-1,y:1-2*(event.clientY-r.top)/r.height};
    }
    function hover(event){
      if(mode)return;
      cursor=point(event);
      drawHint(cursor?pick(cursor.x,cursor.y):pick());
    }
    function back(){
      if(!mode)return false;
      fade=0;veil.style.opacity='0';returning=true;
      hud.classList.remove('sleeping','scope');
      return true;
    }
    function interact(event){
      if(mode){back();return;}
      const pt=point(event)||cursor;
      const target=pt?pick(pt.x,pt.y):pick();
      if(!target)return;
      const key=target.key;
      if(key==='door')return 'exit';
      if(key==='lamp'||key==='desk'){
        lights[key].value=1-lights[key].value;
        drawHint(target);return;
      }
      mode=key;phase=dx=dy=0;cursor=null;returning=false;
      hud.classList.toggle('bed',mode==='bed');
      drawHint(null);
    }
    function setZoom(z){
      if(Math.abs(camera.zoom-z)<1e-6)return;
      camera.zoom=z;camera.updateProjectionMatrix();
    }
    // Let the viewer perform its normal day/night switch behind closed eyes.
    // The simulation clock, routes and vehicle dynamics are never fast-forwarded.
    sleep.onclick=()=>{
      if(mode!=='bed'||returning||fade)return;
      turned=false;fade=.001;hud.classList.add('sleeping');
    };
    use.onclick=()=>{
      if(interact()==='exit')document.getElementById('captainPrompt')?.click();
    };
    function update(dt,place,yaw,pitch){
      // A sleep transition is a UI action. The physics loop caps dt on
      // slow GPUs, which must not extend the time spent looking at black.
      const now=performance.now();
      dt=lastMs?clamp((now-lastMs)/1000,0,.5):clamp(dt,0,.1);
      lastMs=now;
      lights.day.value=night()?0:1;
      if(!mode){
        tick-=dt;
        if(tick<=0){tick=.105;drawHint(cursor?pick(cursor.x,cursor.y):pick());}
        return null;
      }
      phase=clamp(phase+(returning?-1:1)*dt/(mode==='bed'?.81:.6),0,1);
      if(fade && phase===1){
        fade+=dt;
        veil.style.opacity=String(ease(clamp(Math.min(fade/.72,(1.95-fade)/1.01),0,1)));
        if(!turned&&fade>.80){turned=true;document.getElementById('ambienceNight')?.click();}
        if(fade>=1.95){rested=true;back();}
      }
      if(returning&&phase===0){
        mode='';returning=false;setZoom(zoom);hud.classList.remove('bed');
        drawHint(pick());return null;
      }
      const [x,y,z,a,b]=eyes[mode],f=ease(phase);
      const turn=Math.atan2(Math.sin(a-yaw),Math.cos(a-yaw));
      const lens=mode==='scope'?ease(clamp((phase-.64)/.36,0,1)):0;
      hud.classList.toggle('scope',lens>.4);
      setZoom(zoom*(1+2.4*lens));
      // Cross the aisle first before lowering onto the mattress.
      const lower=mode==='bed'?ease(clamp((phase-.28)/.72,0,1)):f;
      return {x:mix(place.x,x,f),y:mix(place.y,y,f),z:mix(1.107,z,lower),
        yaw:yaw+(turn+dx)*f,pitch:mix(pitch,b+dy,f)};
    }
    drawHint(null);
    return {
      get rested(){return rested;},get looking(){return mode==='scope'&&phase===1&&!returning;},
      get active(){return !!mode;},get mode(){return mode;},get focus(){return focus?.key;},
      hover,interact,back,update,
      drag(x,y){
        cursor=null;
        if(!mode)return false;
        const scope=mode==='scope';
        const limit=scope?.76:mode==='bed'?1.25:.28;
        dx=clamp(dx-x*(scope?.0016:.004),-limit,limit);
        dy=clamp(dy-y*(scope?.0014:.0035),scope?-.33:-limit,scope?.36:limit);
        return true;
      },
      close(){
        setZoom(zoom);
        document.body.classList.remove('keeper-inside');
        hud.remove();
      }
    };
  };
})(window);
