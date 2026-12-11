(async()=>{
const $=id=>document.getElementById(id),cfg=await (await fetch('/config.json')).json()
const client=mqtt.connect('ws://127.0.0.1:29001/mqtt',{username:'marine',password:cfg.key,queueQoSZero:false})
const prefix='marine/asv/',m=$('map'),g=m.getContext('2d')
let state,pts=[],last=0,scan=0,arms=false,robot=null,loading=false
if(cfg.blueROV){
 $('tabs').insertAdjacentHTML('beforebegin','<label id="gripControl" hidden>夹爪开度<input type="range" id="grip" min="0" max="100" value="65"><output id="opening">65%</output></label>')
 $('grip').oninput=()=>{
   const c=current()
   if(c.id!=='work'||!live()||editor.enabled||!c.data)return
   $('opening').value=$('grip').value+'%'
   client.publish('marine/asv/cmd',JSON.stringify({vehicle:'work',mode:'grip',grip:+$('grip').value/100,epoch:c.data.epoch}))
 }
 $('tabs').insertAdjacentHTML('beforebegin','<label id="skinControl" hidden>艇身外观<select id="skin"><option value="survey">黄色 AUV</option><option value="classic">经典灰色</option></select></label>')
 try{$('skin').value=localStorage.getItem('agnsim.skin')==='classic'?'classic':'survey'}catch{}
 $('skin').onchange=()=>{try{localStorage.setItem('agnsim.skin',$('skin').value)}catch{};frame()}
}
const fleet=createFleet({$,extended:cfg.blueROV,publish:cmd=>{
 if(client.managed)cmd.epoch??=fleet.craft[cmd.vehicle].data?.epoch
 if(client.connected)client.publish(prefix+'cmd',JSON.stringify(cmd))
},refresh:()=>{layout();frame()},isEditing:()=>editor.enabled,isChart:()=>nav.on,isFree:()=>free.on})
const current=fleet.selected,vehicle=()=>$('vehicle').value
const live=()=>client.connected&&Date.now()-last<2500
const submitted=()=>current().active?.mode==='auto'&&JSON.stringify(current().route)===JSON.stringify(current().active.route)
const isRobot=()=>vehicle()==='uvdms'
const activeDepth=()=>fleet.diving(vehicle())
$('edit').insertAdjacentHTML('afterend','<button id="armToggle" class="glass" hidden>双臂</button>')
$('boatStats').insertAdjacentHTML('beforeend','<div class="vesselDepth" id="depthStat" hidden>实际 / 目标深度<span><b id="depthReadout">—</b> m</span></div>')
function prepareEdit(){
 cancelPlan()
 free.set(null)
 fleet.stopForEdit()
 nav.close();nav.deselect();arms=false
 $('vehicle').value='asv'
 $('asv').scrollTop=0
 layout();sliders();tab(current().mode);routeLabel();report()
}
const editor=createEditor({$,cfg,client,m,fleet,stop:prepareEdit,refresh:()=>{frame();draw()},boat:()=>state,points:()=>pts})
const nav=createNavigation({$,cfg,submitted,getRoute:()=>current().route,boat:()=>current().data,cloud:()=>pts,
 vessels:fleet.vessels,vehicle,editor,refresh:()=>{draw();frame()},change:()=>{tab('auto');routeLabel();draw()}})
const free=createFreeCamera({$,refresh:frame,follow})
function follow(){
 free.set(null);current().wide=false;layout();frame()
}
$('freeCamera').onclick=()=>{
 if(free.on)return follow()
 if(editor.enabled)return
 nav.close()
 const c=current(),u=fleet.craft.uvdms
 const pose=isRobot()&&u.data&&robot?robot(u.data.pose):c.data?fleet.view(c):{eye:[-100,-130,55],target:[0,0,0]}
 arms=false
 free.set(pose);layout();frame()
}
const xy=([x,y])=>editor.enabled?editor.mapXY(x,y):[300+x*1.13,298-y*1.13]
function path(a,color,fill,width=3){
 if(!a.length)return
 g.beginPath();a.forEach((p,i)=>g[i?'lineTo':'moveTo'](...xy(p)))
 if(fill){g.fillStyle=color;g.fill()}else{g.strokeStyle=color;g.lineWidth=width;g.stroke()}
}
function dot(p,r,color){g.beginPath();g.arc(...xy(p),r,0,7);g.fillStyle=color;g.fill()}
function draw(){
 nav.draw()
 g.clearRect(0,0,636,504)
 if(editor.enabled&&state){
   const [x,y]=xy([state.east,state.north])
   g.strokeStyle='#95d9fa40';g.lineWidth=1.5
   for(const r of [20,40,60,80,100]){
     g.beginPath();g.arc(x,y,r*editor.scale,0,Math.PI*2);g.stroke()
   }
   g.fillStyle='#c3e0ef';g.font='22px Segoe UI'
   g.fillText('20 m',24,476)
   g.fillRect(24,484,20*editor.scale,3)
 }
 for(let i=-300;i<=300;i+=editor.enabled?20:50){path([[i,-300],[i,300]],'#ffffff0d');path([[-300,i],[300,i]],'#ffffff0d')}
 for(const a of cfg.geo.islands)path(a,'#526f67',true)
 path(cfg.geo.harbor,'#7495a7',true)
 cfg.geo.buoys.forEach(p=>dot(p,3,'#fdb345'))
 cfg.course.obstacles.forEach(o=>dot(o.center_enu,o.radius_m*(editor.enabled?editor.scale:1.13),'#f67758'))
 drawStaticShips(g,cfg.geo,xy,1.55)
 editor.paint(g)
 pts.forEach(p=>dot(p,3,'#36ffdf'))
 const c=current(),b=c.data
 if(!editor.enabled&&b){
   path([[b.east,b.north],...c.route],'#ffd467')
   c.route.forEach(p=>dot(p,6,'#ffd467'))
 }
 const markers=fleet.vessels().map(v=>({...v,p:xy([v.eastM,v.northM])}))
 markers.sort((a,b)=>Number(a.vessel_id===c.id)-Number(b.vessel_id===c.id))
 for(const v of markers){
   const focus=v.vessel_id===c.id
   const [x,y]=xy([v.eastM,v.northM])
   g.save();g.translate(x,y)
   g.fillStyle=focus?'#fff':v.color
   g.font='bold 18px sans-serif';g.textAlign='center'
   if(focus||!markers.some(o=>o!==v&&Math.abs(o.p[0]-x)<110&&Math.abs(o.p[1]-y)<39))g.fillText(v.label,0,-21)
   if(focus){g.beginPath();g.arc(0,0,17,0,Math.PI*2);g.strokeStyle='#ffffffa0';g.lineWidth=2;g.stroke()}
   g.rotate(v.heading_deg*Math.PI/180)
   g.beginPath();g.moveTo(0,-14);g.lineTo(-8,10);g.lineTo(8,10);g.fill();g.restore()
 }
}
function frame(){
 const v=$('view').contentWindow
 $('orbit').hidden=free.on||isRobot()||!!current().removed||editor.enabled||nav.on
 $('freeCamera').hidden=editor.enabled
 if(!v.ready||nav.on)return
 fleet.bind(v)
 free.bind(v)
 if(!robot&&!loading&&!fleet.craft.uvdms.removed&&(isRobot()||fleet.craft.uvdms.data)){
   loading=true
   mountRobot(v,$('rig')).then(fn=>{robot=fn;frame()}).catch(e=>{$('rig').textContent='加载失败 '+e.message})
 }
 const robotView=robot?.(fleet.craft.uvdms.data?.pose||[-76,-84,-6,0,0])
 const poses=fleet.poses(),time=state?.sim??performance.now()/1000
 if(editor.enabled){
   v.renderFrame(poses)
   editor.render(v,state)
   return
 }
 editor.render(v,state)
 client.visibility?.(v)
 if(free.on)v.renderFrame({...poses,...free.view(),time})
 else if(current().removed&&state)v.renderFrame({...poses,...fleet.view(fleet.craft.asv),time})
 else if(isRobot()){
   if(robotView)v.renderFrame({...poses,...robotView,time})
 }else if(current().data)v.renderFrame({...poses,...fleet.view(current()),time})
}
function layout(){
 const c=current()
 if(cfg.blueROV)$('skinControl').hidden=c.id!=='sub'||!!client.managed
 if(cfg.blueROV){
   $('gripControl').hidden=c.id!=='work'
   const air=c.id==='drone',metric=air?'高度':'深度'
   $('diveDepth').parentElement.firstChild.textContent='目标'+metric
   $('depthStat').firstChild.textContent='实际 / 目标'+metric
   $('applyDepth').textContent='下达'+metric
   $('surface').textContent=air?'低空悬停':'上浮'
 }
 $('edit').hidden=!!client.managed
 if(client.managed){$('consoleLink').hidden=true;document.querySelector('.token-ad').hidden=true}
 $('armToggle').hidden=!isRobot()
 $('armToggle').textContent=arms?'航行':'双臂'
 $('armToggle').classList.toggle('active',arms)
 $('asv').hidden=arms
 $('rig').style.display=arms?'block':'none'
 $('credit').style.display=arms?'flex':'none'
 $('boatStats').style.display=arms?'none':'flex'
 $('diveControl').hidden=$('depthStat').hidden=!activeDepth()
 $('hits').parentElement.parentElement.hidden=activeDepth()
 $('camera').hidden=free.on||isRobot()||!!c.removed||editor.enabled||nav.on
 $('camera').textContent=c.wide?'切换跟随':'切换全景'
 $('viewTitle').textContent=nav.on?'航海图':editor.enabled?'俯视编辑':c.removed?'已移除 · 无人艇视角':isRobot()?'水下视角':c.wide?'全景视角':'跟随视角'
 if(free.on)$('viewTitle').textContent='自由视角'
 if(!editor.enabled)$('mapTitle').textContent=fleet.names[c.id]+' · 航线'
 document.querySelector('.key span').textContent=fleet.names[c.id]
 document.querySelector('.key span:last-child').textContent='无人艇回波'
 $('power').parentElement.firstChild.textContent=c.id==='sail'?'推进':'油门'
 $('stop').textContent=activeDepth()?'停车悬停':'停车'
 $('armToggle').title=arms?'返回航线与深度控制':'调节双臂关节'
}
function routeLabel(){
 const c=current()
 $('count').textContent=c.route.length?c.route.length+' 个航点 · '+(submitted()?'已提交':'草稿'):c.mode==='auto'?'点图添加航点或试跑示例':'点击海图添加航点'
}
function report(){
 const c=current(),d=c.data
 if(c.id==='work'){
   $('grip').disabled=!d||editor.enabled||!live()||d.enabled===false||d.source==='external'
   if(d&&document.activeElement!==$('grip')){
     $('grip').value=Math.round(100*d.grip)
     $('opening').value=$('grip').value+'%'
   }
 }
 $('pos').textContent=d?d.east.toFixed(1)+' / '+d.north.toFixed(1):'—'
 $('speed').textContent=d?d.speed.toFixed(2):'—'
 $('heading').textContent=d?d.heading.toFixed(1):'—'
 $('depthReadout').textContent=activeDepth()&&d?d.depth.toFixed(2)+' / '+d.target.toFixed(2):'—'
 if(!d){$('note').textContent=c.removed?fleet.names[c.id]+'已移除，可在场景编辑中添加同类船只恢复。':'等待'+fleet.names[c.id]+'遥测';return}
 let message={auto:'自动航行',manual:'手动驾驶',stop:'停车'}[d.mode]||'等待回执'
 if(d.complete)message='航线完成'
 else if(d.mode==='auto'){
   if(['no_safe_route','near_obstacle'].includes(d.reason))message='前方受阻，请检查航线'
   else if(c.active?.route?.length)message+=(client.plan&&c.id==='asv'?' · ROS 2 路线':'')+' · 航点 '+(d.route_index+1)+' / '+c.active.route.length
 }
 if(Number.isInteger(d.seq)&&d.seq>=0)message+=' · 回执 '+d.seq
 if(client.managed){
   if(!d.enabled)message='已停用 · 请在航行器管理中启用'
   else if(d.source==='external')message='外部 MQTT 控制中'
   else message=(d.source==='web'?'网页手动':'自动航线')+' · '+message
 }
 $('note').textContent=fleet.names[c.id]+'　'+message
}
let planning=null
function cancelPlan(){
 planning?.abort()
 planning=null
}
function controls(){
 const c=current(),ok=!!c.data&&live()&&!editor.enabled&&(!client.managed||c.data.enabled&&c.data.source!=='external')
 if(client.managed){
   $('manual').disabled=!ok||c.data.source!=='web'
   $('auto').disabled=!ok||c.data.source!=='route'
 }
 $('armToggle').disabled=!!c.removed||!!client.managed&&!c.data?.enabled
 $('diveDepth').disabled=!ok
 $('helm').disabled=$('power').disabled=c.mode==='auto'||!!c.removed||!ok
 $('send').disabled=!ok||!!planning
 $('send').textContent=planning?'ROS 2 规划中…':c.mode!=='auto'?'下达指令':!c.route.length?'试跑示例航线':c.id==='asv'&&client.plan?'ROS 2 规划并执行':'执行航线'
 $('power').parentElement.hidden=$('helm').parentElement.hidden=c.mode==='auto'
 $('stop').disabled=!ok
 for(const k of ['surface','holdDepth','applyDepth'])$(k).disabled=!ok||!activeDepth()
}
function sliders(){
 const c=current()
 for(const k of ['power','helm']){
   $(k).value=c[k]
   $(k).nextElementSibling.value=c[k]+(k==='power'?'%':'°')
 }
 $('diveDepth').value=c.depth??.55
 $('depthValue').value=(c.depth??.55).toFixed(2)+' m'
}
function tab(k){
 current().mode=k
 for(const id of ['manual','auto'])$(id).classList.toggle('active',k===id)
 $('helm').disabled=$('power').disabled=k==='auto'
 $('send').textContent=k==='auto'?'执行航线':'下达指令'
 controls()
}
function stop(c){
 cancelPlan()
 fleet.stop(c)
 if(c===current()){sliders();routeLabel();controls();draw()}
}
function depthCommand(depth){
 const c=current()
 if(editor.enabled||!activeDepth()||!live()||!c.data||!Number.isFinite(depth))return
 c.depth=Math.max(.55,Math.min(15,depth))
 fleet.submit(c,{...(c.active?.mode!=='stop'&&c.active||{mode:client.managed?'depth':'stop'}),depth:c.depth})
 sliders()
}
$('surface').onclick=()=>depthCommand(.55)
$('holdDepth').onclick=()=>depthCommand(current().data?.depth)
$('applyDepth').onclick=()=>depthCommand(+$('diveDepth').value)
$('diveDepth').oninput=()=>{current().depth=+$('diveDepth').value;sliders()}
for(const k of ['power','helm'])$(k).oninput=()=>{current()[k]=+$(k).value;sliders()}
$('auto').onclick=()=>{
 tab('auto')
 if(!nav.on&&!current().route.length)$('nav').click()
 routeLabel()
}
$('manual').onclick=()=>{
 if(current().mode==='auto'||current().active?.mode==='auto')stop(current())
 nav.close();tab('manual');layout();frame()
}
$('camera').onclick=()=>{current().wide=!current().wide;layout();frame()}
$('armToggle').onclick=()=>{if(!isRobot())return;free.set(null);nav.close();arms=!arms;layout();frame()}
$('nav').addEventListener('click',()=>{free.set(null);arms=false;layout();frame()})
$('edit').addEventListener('click',()=>{layout();controls();frame()})
m.addEventListener('click',e=>{
 const r=current().route
 if(client.managed&&current().data?.source!=='route')return
 if(editor.enabled||r.length>=32||current().removed||e.button!==0)return
 const hit=(p,radius=0)=>{
   const [x,y]=xy(p)
   return Math.hypot(e.offsetX-x*m.clientWidth/636,e.offsetY-y*m.clientHeight/504)<=Math.max(7,radius*1.13*m.clientWidth/636)
 }
 if(cfg.geo.buoys.some(p=>hit(p))||cfg.course.obstacles.some(o=>hit(o.center_enu,o.radius_m))||
    cfg.geo.ships?.some(ship=>hit(ship.xy)))return
 r.push([Math.round((e.offsetX*636/m.clientWidth-300)/1.13),Math.round((298-e.offsetY*504/m.clientHeight)/1.13)])
 tab('auto');routeLabel();draw()
})
$('clear').onclick=()=>{stop(current());nav.deselect();current().route=[];routeLabel();controls();draw()}
$('send').onclick=async()=>{
 const c=current()
 if(!live()||!c.data||editor.enabled||planning||$('send').disabled)return
 if(c.mode==='auto'){
   if(!client.managed)stop(c)
   if(!c.route.length){
     const a=(90-c.data.heading)*Math.PI/180
     c.route=[8,16].map(r=>[c.data.east+r*Math.cos(a),c.data.north+r*Math.sin(a)])
   }
   if(client.plan&&c.id==='asv'){
     const controller=planning=new AbortController(),draft=JSON.stringify(c.route),epoch=c.data.epoch
     const timer=setTimeout(()=>controller.abort(),8500)
     controls()
     try{
       const path=await client.plan([c.data.east,c.data.north],c.route,controller.signal)
       if(c.data?.epoch!==epoch||planning!==controller||c!==current()||editor.enabled||draft!==JSON.stringify(c.route))return
       c.route=path
     }catch(err){
       if(planning===controller)$('count').textContent=controller.signal.aborted?'规划超时，请重试':err.message
       return
     }finally{
       clearTimeout(timer)
       if(planning===controller)planning=null
       controls()
     }
   }
   nav.close();layout();frame()
 }
 const cmd=c.mode==='auto'?{mode:'auto',route:c.route.map(p=>p.slice())}:{mode:'manual',power:c.power/100,helm:c.helm/30}
 if(activeDepth())cmd.depth=c.depth??c.data.target
 fleet.submit(c,cmd)
 routeLabel();draw()
}
$('stop').onclick=()=>stop(current())
$('vehicle').onchange=()=>{
 cancelPlan()
 $('asv').scrollTop=0
 nav.deselect()
 if(editor.enabled)editor.toggle(false)
 arms=false
 layout();sliders();tab(current().mode);routeLabel();report();frame();draw()
}
client.on('connect',()=>client.subscribe([prefix+'points',prefix+'state','marine/scene/snapshot','marine/scene/ack']))
client.on('offline',()=>{fleet.disconnect();last=0;controls()})
let checking=false
client.on('reconnect',async()=>{
 if(checking)return
 checking=true
 try{
   const config=await (await fetch('/config.json',{cache:'no-store'})).json()
   if(config.key!==cfg.key)location.reload()
 }catch{}finally{checking=false}
})
client.on('message',(topic,b)=>{
 const d=JSON.parse(b.toString())
 if(topic.startsWith('marine/scene/')){editor.receive(topic,d);return}
 if(topic===prefix+'points'){pts=d.xy;scan=Date.now();$('hits').textContent=d.count;draw();return}
 if(topic!==prefix+'state')return
 const initial=current().depth==null,wasRemoved=!!current().removed
 last=Date.now();state=d;fleet.update(d)
 if(client.managed){
  for(const c of Object.values(fleet.craft)){
   if(c.active&&c.active.epoch!==c.data?.epoch){
     c.active=null;c.power=c.helm=0;c.depth=c.data?.target
     if(c===current()){sliders();routeLabel()}
   }
  }
  const mode=current().data?.source==='route'?'auto':'manual'
  if(current().mode!==mode){cancelPlan();tab(mode);routeLabel()}
 }
 if(wasRemoved!==!!current().removed){
   arms=false;layout();sliders();routeLabel()
 }else if(initial&&activeDepth()&&current().data)sliders()
 report();controls();frame();draw()
})
$('view').addEventListener('load',frame)
window.addEventListener('hashchange',()=>{
 const target=location.hash.slice(1)
 if(target==='free'){if(editor.enabled)editor.toggle(false);if(!free.on)$('freeCamera').click();return}
 if(!['asv','uvdms','sail','sub',...(cfg.blueROV?['blue','work','drone']:[]),'edit','nav'].includes(target))return
 free.set(null)
 nav.close()
 $('vehicle').value=['edit','nav'].includes(target)?'asv':target
 $('vehicle').onchange()
 if(target==='edit'&&!client.managed)editor.toggle(true)
 if(target==='nav')$('nav').click()
})
$('vehicle').onchange()
if(location.hash==='#free')$('freeCamera').click()
if(location.hash==='#nav')$('nav').click()
if(location.hash==='#edit'&&!client.managed)editor.toggle(true)
if(['#uvdms','#sail','#sub',...(cfg.blueROV?['#blue','#work','#drone']:[])].includes(location.hash)){
 $('vehicle').value=location.hash.slice(1);$('vehicle').onchange()

}
setInterval(()=>{if(isRobot()&&!nav.on)frame()},50)
window.addEventListener('pagehide',()=>fleet.shutdown())
setInterval(()=>{
 editor.tick()
 const ok=live()
 if(!ok)fleet.disconnect()
 if(Date.now()-scan>2000){pts=[];$('hits').textContent='—';draw()}
 $('online').classList.toggle('live',ok)
 $('online').textContent=ok?(client.managed?'MQTT · ':'MQTT 在线　')+state.sim.toFixed(1)+' s':'遥测离线 · 控制暂停'
 controls()
 if(ok)fleet.heartbeat()
},350)
draw()
})()
