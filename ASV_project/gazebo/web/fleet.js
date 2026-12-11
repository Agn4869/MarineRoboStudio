// Each vehicle owns its draft, last submitted command, telemetry trail and camera.
function createFleet({$,publish,refresh,isEditing,isChart}){
 const selector=$('vehicle')
 selector.options[0].value='asv'
 selector.options[1].value='uvdms'
 selector.add(new Option('帆船 · Sailboat','sail'))
 selector.add(new Option('潜航器 · UUV','sub'))
 const names={asv:'无人艇',sail:'帆船',sub:'潜航器',uvdms:'UVDMS'}
 const colors={asv:'#56d8ff',sail:'#eeb8ff',sub:'#c0ed78',uvdms:'#ffd184'}
 const diving=id=>id==='sub'||id==='uvdms'
 const ids=Object.keys(names)
 function resetCamera(id){
   return {range:id==='sub'?28:id==='sail'?36:46,pitch:id==='sub'?.025:.34,azimuth:id==='sub'?-1.18:-.42}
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
     if(!valid(b)){c.active=null;c.data=null;continue}
     c.data=b
     const prev=c.track[c.track.length-1]
     if(!prev||Math.hypot(b.east-prev[0],b.north-prev[1])>.4){
       c.track.push([b.east,b.north])
       if(c.track.length>1500)c.track.shift()
     }
     if(diving(id)&&c.depth==null)c.depth=b.target??b.depth??.55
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
   for(const c of Object.values(craft))if(c.active&&c.data)publish(c.active)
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
 function canOrbit(){return selected()?.id!=='uvdms'&&!isEditing()&&!isChart()}
 function zoom(factor){
   if(!canOrbit())return
   const c=selected(),cam=c.wide?c.overview:c.camera
   cam.range=Math.max(c.wide?10:3,Math.min(1150,cam.range*factor))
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
   const target=c.wide?[0,33,0]:[b.east,b.north,c.id==='sub'?(b.pose?.[2]??-b.depth):c.id==='sail'?4:1]
   const z=Math.max(-19.5,target[2]+Math.sin(cam.pitch)*cam.range)
   return {target,eye:[target[0]-h*Math.cos(az),target[1]-h*Math.sin(az),z]}
 }
 function poses(){
   const b=craft.asv.data
   return {boat:b?[b.east,b.north,0,(90-b.heading)*Math.PI/180,0]:undefined,
           sail:craft.sail.data?.pose,sub:craft.sub.data?.pose}
 }
 return {names,craft,selected,vessels,update,submit,stop,heartbeat,disconnect,shutdown,bind,view,poses,diving}
}
