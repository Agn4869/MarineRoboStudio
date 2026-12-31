// Each vehicle owns its draft, last submitted command, telemetry trail and camera.
function createFleet({$,extended=false,publish,refresh,isEditing,isChart,isFree=()=>false}){
 const selector=$('vehicle')
 selector.options[0].value='asv'
 selector.options[1].value='uvdms'
 selector.add(new Option('帆船 · Sailboat','sail'))
 selector.add(new Option(extended?'黄色 AUV · ARMs':'潜航器 · UUV','sub'))
 if(extended){
   selector.add(new Option('BlueROV2','blue'))
   selector.add(new Option('机械爪 ROV · Newton','work'))
   selector.add(new Option('四旋翼 · X500','drone'))
 }
 const names={asv:'无人艇',sail:'帆船',sub:'潜航器',uvdms:'UVDMS'}
 const colors={asv:'#56d8ff',sail:'#eeb8ff',sub:'#c0ed78',uvdms:'#ffd184'}
 if(extended)Object.assign(names,{blue:'BlueROV2',work:'机械爪 ROV',drone:'X500',sub:'巡航 AUV'})
 colors.blue='#68adff';colors.work='#ffb56b';colors.drone='#b5b2ff'
 const diving=id=>['sub','uvdms','blue','work','drone'].includes(id)
 const ids=Object.keys(names)
 function resetCamera(id){
   if(id==='drone')return {range:1.28,pitch:.48,azimuth:2.25}
   if(id==='work')return {range:.95,pitch:.24,azimuth:2.35}
   if(id==='blue')return {range:.77,pitch:.34,azimuth:2.42}
   if(extended&&id==='sub')return {range:3.15,pitch:.14,azimuth:1.81}
   return {range:id==='sub'?4.7:id==='sail'?13:3.8,pitch:id==='sub'?.025:.34,azimuth:id==='sub'?-1.18:-.42}
 }
 const craft=Object.fromEntries(ids.map(id=>[id,{
   id,route:[],active:null,mode:'manual',track:[],power:0,helm:0,depth:null,
   camera:resetCamera(id),wide:false,overview:{range:515,pitch:.85,azimuth:.02}
 }]))
 const selected=()=>craft[selector.value]
 const read=(state,id)=>id==='asv'?state:state?.fleet?.[id]
 const valid=b=>b&&[b.east,b.north,b.heading,b.speed].every(Number.isFinite)
 function update(state){
   for(const id of ids){
     const c=craft[id],b=read(state,id)
     c.removed=id!=='asv'&&!!state.fleet&&!Object.prototype.hasOwnProperty.call(state.fleet,id)
     if(c.removed){c.track.length=0;c.depth=null;c.power=c.helm=0}
     if(!valid(b)){c.active=null;c.data=null;continue}
     c.data=b
     const prev=c.track[c.track.length-1]
     if(!prev||Math.hypot(b.east-prev[0],b.north-prev[1])>.4){
       c.track.push([b.east,b.north])
       if(c.track.length>1500)c.track.shift()
     }
     if(diving(id)&&(c.depth==null||isEditing()))c.depth=b.target??b.depth??.55
   }
 }
 function vessels(){
   return ids.filter(id=>craft[id].data).map(id=>{
     const c=craft[id],b=c.data
     return {eastM:b.east,northM:b.north,heading_deg:b.heading,vessel_id:id,
             track:c.track,label:names[id],color:colors[id]}
   })
 }
 function submit(c,cmd){
   if(!c||!c.data)return
   c.active={...cmd,vehicle:c.id}
   publish(c.active)
 }
 function stop(c){
   if(!c)return
   c.active=null
   c.power=c.helm=0
   const cmd={mode:'stop',vehicle:c.id}
   if(diving(c.id)&&Number.isFinite(c.data?.depth)){
     cmd.depth=c.depth=Math.max(.55,Math.min(15,c.data.depth))
     c.active=cmd
   }
   publish(cmd)
 }
 function heartbeat(){
   if(isEditing())return
   for(const c of Object.values(craft))if(c.active&&c.data)publish(c.active)
 }
 function stopForEdit(){
   for(const c of Object.values(craft)){
     if(c.active||c.data)stop(c)
     c.active=null
   }
 }
 function disconnect(){
   for(const c of Object.values(craft))c.active=null
 }
 function shutdown(){
   for(const c of Object.values(craft))if(c.active)stop(c)
 }
 const ocean=$('view').parentElement
 ocean.insertAdjacentHTML('beforeend','<div id="orbit" class="glass" hidden><button id="orbitIn" title="放大" aria-label="放大三维视图">+</button><button id="orbitHome" title="恢复跟随视角">归位</button><button id="orbitOut" title="缩小" aria-label="缩小三维视图">−</button></div>')
 $('tabs').insertAdjacentHTML('beforebegin','<div id="diveControl" hidden><label>目标深度<input id="diveDepth" type="range" min="0.55" max="15" step="0.05" value="0.55"><output id="depthValue">0.55 m</output></label><div class="row"><button id="surface">上浮</button><button id="holdDepth">悬停</button><button id="applyDepth">下达深度</button></div></div>')
 function canOrbit(){return !isFree()&&!selected()?.removed&&selected()?.id!=='uvdms'&&!isEditing()&&!isChart()}
 function zoom(factor){
   if(!canOrbit())return
   const c=selected(),cam=c.wide?c.overview:c.camera
   cam.range=Math.max(c.wide?10:['blue','work','drone'].includes(c.id)?.38:.7,Math.min(1150,cam.range*factor))
   refresh()
 }
 $('orbitIn').onclick=()=>zoom(.78)
 $('orbitOut').onclick=()=>zoom(1.28)
 $('orbitHome').onclick=()=>{
   const c=selected()
   if(!c)return
   c.camera=resetCamera(c.id);c.wide=false
   c.overview={range:515,pitch:.85,azimuth:.02}
   refresh()
 }
 let bound=null
 function bind(v){
   const canvas=v.document.querySelector('canvas')
   if(!canvas||canvas===bound)return
   bound=canvas
   canvas.style.touchAction='none'
   let drag=null
   canvas.addEventListener('wheel',e=>{
     if(!canOrbit())return
     e.preventDefault()
     zoom(Math.exp(Math.max(-.7,Math.min(.7,e.deltaY*.0013))))
   },{passive:false})
   canvas.addEventListener('pointerdown',e=>{
     if(!canOrbit()||e.button!==0)return
     canvas.setPointerCapture(e.pointerId)
     drag={id:e.pointerId,x:e.clientX,y:e.clientY,c:selected()}
   })
   canvas.addEventListener('pointermove',e=>{
     if(!drag||drag.id!==e.pointerId||drag.c!==selected()||!canOrbit())return
     const c=drag.c,cam=c.wide?c.overview:c.camera
     cam.azimuth-=(e.clientX-drag.x)*.007
     cam.pitch=Math.min(1.54,Math.max(c.wide?.025:-1.44,cam.pitch+(e.clientY-drag.y)*.006))
     drag.x=e.clientX;drag.y=e.clientY
     refresh()
   })
   canvas.addEventListener('lostpointercapture',()=>{drag=null})
 }
 function view(c){
   const b=c.data,cam=c.wide?c.overview:c.camera
   const az=cam.azimuth+(c.wide?Math.PI/2:(90-b.heading)*Math.PI/180)
   const h=Math.cos(cam.pitch)*cam.range
   const target=c.wide?[0,33,0]:[b.east,b.north,diving(c.id)?(b.pose?.[2]??-b.depth):c.id==='sail'?2.25:.16]
   const z=Math.max(-19.5,target[2]+Math.sin(cam.pitch)*cam.range)
   return {target,eye:[target[0]-h*Math.cos(az),target[1]-h*Math.sin(az),z]}
 }
 function poses(){
   const b=craft.asv.data
   return {boat:b?[b.east,b.north,0,(90-b.heading)*Math.PI/180,0]:undefined,
           sail:craft.sail.data?.pose,sub:craft.sub.data?.pose,blue:craft.blue?.data?.pose,work:craft.work?.data?.pose,grip:craft.work?.data?.grip,drone:craft.drone?.data?.pose,skin:craft.sub.data?.skin||$('skin')?.value}
 }
 return {names,craft,selected,vessels,update,submit,stop,stopForEdit,heartbeat,disconnect,shutdown,bind,view,poses,diving}
}

// Both charts read live scene geometry, including ships added by the editor.
function drawStaticShips(g,geo,project,size){
 const labels={ShipYacht:'游艇',ShipAsv:'无人艇',ShipSail:'帆船',ShipSub:'潜航器',ShipBlue:'BlueROV2',ShipRobot:'UVDMS',
               moored_ship:'系泊船',sailboat:'帆船',surfaced_submarine:'潜航器'}
 g.save()
 for(const ship of geo.ships||[]){
   const [x,y]=project(ship.xy)
   const kind=ship.name?.replace(/\d+$/,'')
   const base=labels[kind]||labels[ship.kind]
   const label=ship.label||(base?base+(ship.name?.match(/\d+$/)?.[0]||''):ship.name||ship.kind)
   g.save();g.translate(x,y);g.scale(size,size)
   g.beginPath();g.moveTo(-9,-4);g.lineTo(5,-4);g.lineTo(10,0);g.lineTo(5,4);g.lineTo(-9,4);g.closePath()
   g.strokeStyle='#102e42';g.lineWidth=2;g.stroke();g.fillStyle='#b9d2e2';g.fill()
   g.font='12px sans-serif';g.textAlign='center';g.textBaseline='bottom'
   g.lineWidth=3;g.strokeText(label,0,-7);g.fillText(label,0,-7);g.restore()
 }
 g.restore()
}

// World coordinates are ENU, with Z measured from the sea surface.
function createFreeCamera({$,refresh,follow}){
 $('camera').insertAdjacentHTML('afterend','<button id="freeCamera" class="glass" aria-pressed="false">自由视角</button>')
 $('view').parentElement.insertAdjacentHTML('beforeend',`<div id="freeHint" class="glass" hidden>
   <output id="freeHeight"></output><span>左拖转向 · 右拖平移 · 滚轮推拉</span>
   <span>WASD 移动 · Q 下潜 / E 上升 · Shift 加速</span></div>
   <div id="freeLift" class="glass" hidden><button id="freeUp" aria-label="相机上升">上升</button><button id="freeDown" aria-label="相机下潜">下潜</button></div>`)
 const keys=new Set()
 let on=false,canvas,drag,eye,yaw,pitch,raf=0,last=0
 const clamp=(x,a,b)=>Math.min(b,Math.max(a,x))
 function view(){
   const h=Math.cos(pitch)
   return {eye:eye.slice(),target:[eye[0]+h*Math.cos(yaw),eye[1]+h*Math.sin(yaw),eye[2]+Math.sin(pitch)]}
 }
 function move(forward,right,up){
   const cs=Math.cos(yaw),sn=Math.sin(yaw)
   eye[0]+=forward*cs+right*sn
   eye[1]+=forward*sn-right*cs
   eye[2]=clamp(eye[2]+up,-19.5,1200)
   $('freeHeight').textContent=(eye[2]<0?'水深 ':'高度 ')+Math.abs(eye[2]).toFixed(1)+' m'
   refresh()
 }
 function clear(){
   keys.clear();drag=null
   cancelAnimationFrame(raf);raf=0
 }
 function set(pose){
   clear()
   on=!!pose
   $('freeHint').hidden=$('freeLift').hidden=!on
   $('freeCamera').setAttribute('aria-pressed',String(on))
   $('freeCamera').textContent=on?'回到跟随':'自由视角'
   if(!on)return
   eye=pose.eye.slice()
   const [x,y,z]=pose.target.map((n,i)=>n-eye[i])
   yaw=Math.atan2(y,x);pitch=Math.atan2(z,Math.hypot(x,y))
   move(0,0,0)
 }
 function tick(now){
   raf=0
   if(!on||!keys.size)return
   const speed=clamp(Math.abs(eye[2])*.65,4,80)*(keys.has('ShiftLeft')||keys.has('ShiftRight')?4:1)
   const d=clamp((now-last)/1000,0,.08)*speed
   last=now
   const axis=(a,b)=>Number(keys.has(a))-Number(keys.has(b))
   move(d*axis('KeyW','KeyS'),d*axis('KeyD','KeyA'),d*axis('KeyE','KeyQ'))
   raf=requestAnimationFrame(tick)
 }
 function listen(w){
   w.addEventListener('blur',clear)
   w.addEventListener('keyup',e=>keys.delete(e.code))
   w.addEventListener('keydown',e=>{
     if(!on||e.altKey||e.ctrlKey||e.metaKey||e.target?.matches?.('input,textarea,select,[contenteditable]'))return
     if(e.code==='Escape'){follow();return}
     if(!/^(Key[WASDQE]|ShiftLeft|ShiftRight)$/.test(e.code))return
     e.preventDefault();keys.add(e.code)
     if(!raf){last=performance.now();raf=requestAnimationFrame(tick)}
   })
 }
 listen(window)
 $('freeUp').onclick=()=>move(0,0,2)
 $('freeDown').onclick=()=>move(0,0,-2)
 function bind(v){
   const c=v.document.querySelector('canvas')
   if(!c||c===canvas)return
   canvas=c;listen(v)
   c.addEventListener('contextmenu',e=>{if(on)e.preventDefault()})
   c.addEventListener('pointerdown',e=>{
     if(!on)return
     c.setPointerCapture(e.pointerId)
     drag={id:e.pointerId,x:e.clientX,y:e.clientY,pan:e.button!==0||e.shiftKey}
   })
   c.addEventListener('lostpointercapture',()=>{drag=null})
   c.addEventListener('pointermove',e=>{
     if(!on||drag?.id!==e.pointerId)return
     const dx=e.clientX-drag.x,dy=e.clientY-drag.y
     drag.x=e.clientX;drag.y=e.clientY
     if(drag.pan){
       const scale=clamp(Math.abs(eye[2])*.002,.015,1.5)
       move(dy*scale,-dx*scale,0)
     }else{
       yaw-=dx*.005;pitch=clamp(pitch-dy*.005,-1.565,1.565);refresh()
     }
   })
   c.addEventListener('wheel',e=>{
     if(!on)return
     e.preventDefault()
     const d=-clamp(e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?500:1),-240,240)*clamp(Math.abs(eye[2])*.0013,.006,.9)
     move(d*Math.cos(pitch),0,d*Math.sin(pitch))
   },{passive:false})
 }
 return {get on(){return on},set,view,bind}
}
