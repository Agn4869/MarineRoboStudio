(async()=>{
const $=id=>document.getElementById(id),cfg=await (await fetch('/config.json')).json()
const client=mqtt.connect('ws://127.0.0.1:29001/mqtt',{username:'marine',password:cfg.key,queueQoSZero:false})
const prefix='marine/asv/',m=$('map'),g=m.getContext('2d')
let active=null,mode='manual',route=[],state,pts=[],last=0,scan=0,wide=false
client.on('connect',()=>client.subscribe([prefix+'points',prefix+'state','marine/scene/snapshot','marine/scene/ack']))
client.on('offline',()=>{active=null;last=0})
let checking=false
client.on('reconnect',async()=>{
 if(checking)return
 checking=true
 try{
   const config=await (await fetch('/config.json',{cache:'no-store'})).json()
   if(config.key!==cfg.key)location.reload()
 }catch{}finally{checking=false}
})
const editor=createEditor({$,cfg,client,m,stop,refresh:()=>{frame();draw()},boat:()=>state,points:()=>pts})
const xy=([x,y])=>editor.enabled?editor.mapXY(x,y):[300+x*1.13,298-y*1.13]
function path(a,color,fill){
 if(!a.length)return
 g.beginPath();a.forEach((p,i)=>g[i?'lineTo':'moveTo'](...xy(p)))
 if(fill){g.fillStyle=color;g.fill()}else{g.strokeStyle=color;g.lineWidth=3;g.stroke()}
}
function dot(p,r,color){g.beginPath();g.arc(...xy(p),r,0,7);g.fillStyle=color;g.fill()}
const nav=createNavigation({$,cfg,submitted:()=>active?.mode==='auto'&&JSON.stringify(active.route)===JSON.stringify(route),getRoute:()=>route,boat:()=>state,cloud:()=>pts,editor,refresh:()=>{draw();frame()},change:()=>{
 tab('auto');$('count').textContent=route.length?route.length+' 个航点 · 草稿':'点击海图添加航点';draw()
}})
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
 editor.paint(g)
 if(state){
 const p=[state.east,state.north]
 path([p,...route],'#ffd467');route.forEach(p=>dot(p,6,'#ffd467'))
 pts.forEach(p=>dot(p,3,'#36ffdf'))
 g.save();g.translate(...xy(p));g.rotate(state.heading*Math.PI/180);g.fillStyle='white';g.beginPath();g.moveTo(0,-14);g.lineTo(-8,10);g.lineTo(8,10);g.fill();g.restore()
 }
}
let robot=null,loading=false
function frame(){
 const v=$('view').contentWindow
 if(!v.ready||nav.on)return
 if($('vehicle').selectedIndex===1){
   if(!robot&&!loading){
     loading=true
     mountRobot(v,$('rig')).then(fn=>{robot=fn}).catch(e=>{$('rig').textContent='加载失败 '+e.message})
   }
   if(robot)v.renderFrame({...robot(),time:performance.now()/1000})
   return
 }
 if(editor.render(v,state))return
 if(!state)return
 const {east:x,north:y,heading,sim}=state,a=(90-heading)*Math.PI/180
 v.renderFrame({boat:[x,y,0,a,0],time:sim,eye:wide?[8,-346,390]:[x-43*Math.cos(a-.42),y-43*Math.sin(a-.42),16],target:wide?[0,33,0]:[x,y,1]})
}
client.on('message',(topic,b)=>{
 const d=JSON.parse(b.toString())
 if(topic.startsWith("marine/scene/")){editor.receive(topic,d);return}
 if(topic===prefix+'points'){pts=d.xy;scan=Date.now();$('hits').textContent=d.count;draw();return}
 last=Date.now();state=d
 $('pos').textContent=d.east.toFixed(1)+' / '+d.north.toFixed(1)
 $('speed').textContent=d.speed.toFixed(2);$('heading').textContent=d.heading.toFixed(1)
 $('note').textContent=d.complete&&d.mode==='auto'?'航线完成':['no_safe_route','near_obstacle'].includes(d.reason)&&d.mode==='auto'?'前方受阻，请检查航线':({auto:'自动航行',manual:'手动驾驶',stop:'停车'})[d.mode]+(d.seq<0?'':'　·　回执 '+d.seq)
 if(!$('vehicle').selectedIndex)frame()
 draw()
})
function transmit(){if(active&&client.connected)client.publish(prefix+'cmd',JSON.stringify(active))}
function stop(){active={mode:'stop'};transmit();active=null;$('power').value=$('helm').value=0;sliders()}
function sliders(){for(const k of ['power','helm'])$(k).nextElementSibling.value=$(k).value+(k==='power'?'%':'°')}
function tab(k){mode=k;for(const id of ['manual','auto'])$(id).classList.toggle('active',k===id)
 $('helm').disabled=$('power').disabled=k==='auto';$('send').textContent=k==='auto'?'执行航线':'下达指令'}
for(const k of ['manual','auto'])$(k).onclick=()=>tab(k)
$('camera').onclick=()=>{wide=!wide;$('viewTitle').textContent=wide?'全景视角':'跟随视角';$('camera').textContent=wide?'切换跟随':'切换全景';frame()}
$('power').oninput=$('helm').oninput=sliders
m.onclick=e=>{if(editor.enabled)return;if(route.length>=32)return;route.push([Math.round((e.offsetX*636/m.clientWidth-300)/1.13),Math.round((298-e.offsetY*504/m.clientHeight)/1.13)]);tab('auto');$('count').textContent=route.length+' 个航点';draw()}
$('clear').onclick=()=>{nav.deselect();route=[];$('count').textContent='点击海图添加航点';draw()}
$('send').onclick=()=>{if(mode==='auto'&&!route.length)return
 if(mode==='auto')$('count').textContent=route.length+' 个航点 · 已提交'
 active={mode,route:route.slice(),power:$('power').value/100,helm:$('helm').value/30};transmit()}
$('stop').onclick=stop
$('vehicle').onchange=()=>{
 const sub=$('vehicle').selectedIndex===1
 if(sub){nav.close();editor.toggle(false);stop()}
 $('nav').hidden=sub
 $('edit').hidden=sub
 $('viewTitle').textContent=sub?'水下视角':wide?'全景视角':'跟随视角'
 for(const id of ['rig','credit','boatStats','asv','camera']){
   const visible=['rig','credit'].includes(id)===sub
   $(id).style.display=visible?(['boatStats','credit'].includes(id)?'flex':'block'):'none'
 }
 frame()
}
if(location.hash==='#nav')$('nav').click()
if(location.hash==='#edit')editor.toggle(true)
if(location.hash==='#uvdms'){$('vehicle').selectedIndex=1;$('vehicle').onchange()}
setInterval(()=>{if($('vehicle').selectedIndex)frame()},50)
window.addEventListener('pagehide',stop)
setInterval(()=>{
 editor.tick()
 const live=client.connected&&Date.now()-last<2500
 if(!live)active=null
 if(Date.now()-scan>2000){pts=[];$('hits').textContent='—';draw()}
 $('online').classList.toggle('live',live)
 $('online').textContent=live?'MQTT 在线　'+state.sim.toFixed(1)+' s':'遥测离线 · 控制暂停'
 $('send').disabled=!live||(mode==='auto'&&!route.length)
 transmit()
},350)
draw()
})()
