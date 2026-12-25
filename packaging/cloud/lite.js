// Shared local ENU integrator. Yaw is counterclockwise from east, in radians.
function advanceLite(c,id,dt){
  const pi=Math.PI
  const clamp=(x,m)=>Math.max(-m,Math.min(m,x))

  let speed=0,turn=0
  const max={asv:4,sail:3,sub:2,uvdms:1.2,blue:1.5,work:1.3,drone:6}[id]
  if(c.mode==='manual'){speed=max*c.power;turn=-c.helm*Math.min(1,c.speed)}
  if(c.mode==='auto'){
   const p=c.route[c.route_index]
   if(!p){c.mode='stop';c.complete=true}
   else{
    const dx=p[0]-c.east,dy=p[1]-c.north,r=Math.hypot(dx,dy),a=Math.atan2(dy,dx)-c.yaw
    if(r<.6){c.route_index++;if(c.route_index===c.route.length){c.complete=true;c.mode="stop"}}
    else{turn=clamp(2*Math.atan2(Math.sin(a),Math.cos(a)),1);speed=Math.min(r,Math.sqrt(3*Math.max(0,r-.2)),max*.75)*Math.max(0,Math.cos(a))**2}
   }
  }
  c.speed+=clamp(speed-c.speed,dt*(speed>c.speed?1.2:2))
  c.yaw+=turn*dt;c.heading=(450-c.yaw*180/pi%360)%360
  c.east+=Math.cos(c.yaw)*dt*c.speed;c.north+=Math.sin(c.yaw)*dt*c.speed
  const dive=clamp(c.target-c.depth,1)
  c.depth+=dive*dt;c.pose=[c.east,c.north,id==='drone'?c.depth:-c.depth,c.yaw,id==='drone'?c.speed*.025:dive*.12]
 }

function liteStation(cfg){
 const events={},prefix='marine/asv/',key='marine.lite.v1',pi=Math.PI
 const ids={asv:'asv',surfaced_submarine:'sub',sailboat:'sail',uvdms:'uvdms',bluerov2:'blue',workrov:'work',drone:'drone'}
 let starts={asv:cfg.course.start.enu,surfaced_submarine:cfg.geo.submarine,sailboat:cfg.geo.sailboat,uvdms:[-76,-84],bluerov2:[-55,-85],workrov:[-62,-90],drone:[-70,-57]}
 let objects={IslandA:[-162,21],IslandB:[209,-85],IslandC:[-98,172],ShipYacht1:cfg.geo.moored_ship}
 cfg.course.obstacles.forEach(o=>objects[o.name]=o.center_enu)
 cfg.geo.buoys.forEach((p,i)=>objects['Buoy'+(i+1)]=p)
 let saved=false,rev=1,sim=0,last=performance.now()
 try{const data=JSON.parse(localStorage.getItem(key));if(data?.starts?.asv&&data.objects){starts={...(data.blueVersion>=2?{}:{workrov:[-62,-90],drone:[-70,-57]}),...(data.blueVersion?{}:{bluerov2:[-55,-85]}),...data.starts};objects=data.objects;saved=true}}catch{}
 const craft={}
 function reset(n){
  const id=ids[n]
  if(!starts[n]){delete craft[id];return}
  const depth=id==='drone'?8:id==='work'?5:id==='uvdms'?6:id==='blue'?4:id==='sub'?3:0
  craft[id]={grip:.65,east:starts[n][0],north:starts[n][1],yaw:id==='asv'?pi/9:0,speed:0,mode:'stop',depth,target:depth,route_index:0,route:[],complete:false}
 }
 Object.keys(ids).forEach(reset)
 const emit=(name,obj)=>events.message?.(name,JSON.stringify(obj))
 const snapshot=()=>emit('marine/scene/snapshot',{objects,starts,rev,saved})
 function edit(d){
  const n=d.name,group=ids[n]?starts:objects
  if(d.rev!==rev||n==='asv'&&d.op==='delete')return emit('marine/scene/ack',{id:d.id,result:'conflict'})
  if(d.op!=='save'){
   if(d.op==='delete')delete group[n];else group[n]=d.xy
   if(ids[n])reset(n)
   rev++
  }
  try{localStorage.setItem(key,JSON.stringify({objects,starts,blueVersion:2}));saved=true}catch{saved=false}
  snapshot();emit('marine/scene/ack',{id:d.id,result:'ok',saved})
 }
 function scan(c){
  const xy=[]
  for(const [n,[x,y]] of Object.entries(objects)){
   const r=n.startsWith('Reef')?7:n.startsWith('Buoy')?1:n.startsWith('Goal')?3:0
   if(!r)continue
   for(let i=0;i<48;i++){
    const a=i*pi/24,u=Math.cos(a),v=Math.sin(a)
    if((c.east-x)*u+(c.north-y)*v>r&&Math.hypot(c.east-x-r*u,c.north-y-r*v)<100)xy.push([x+r*u,y+r*v])
   }
  }
  emit(prefix+'points',{xy,count:xy.length})
 }
 setInterval(()=>{
  const now=performance.now(),dt=Math.min(.15,(now-last)/1000);last=now;sim+=dt
  for(const [id,c] of Object.entries(craft))advanceLite(c,id,dt)
  const {asv,...fleet}=craft
  emit(prefix+'state',{...asv,sim,fleet})
 },50)
 setInterval(()=>{snapshot();scan(craft.asv)},400)
 async function plan(start,route,signal){
  const response=await fetch('/api/plan',{method:'POST',headers:{'Content-Type':'application/json'},
   body:JSON.stringify({start,route,objects}),signal})
  if(response.status===422)throw Error('航点靠近障碍或无法通行，请调整航线')
  if(!response.ok)throw Error('ROS 2 暂时不可用，请稍后重试')
  const data=await response.json()
  if(!data.path?.length)throw Error('未收到可用航线')
  return data.path
 }
 return {connected:true,plan,on(k,fn){events[k]=fn},subscribe(){},publish(topic,raw){
  const d=JSON.parse(raw)
  if(topic==='marine/scene/pose')return queueMicrotask(()=>edit(d))
  const c=craft[d.vehicle];if(!c)return
  if(d.mode==='grip'){c.grip=d.grip;return}
  const route=d.route||[]
  if(JSON.stringify(c.route)!==JSON.stringify(route)){c.route=route;c.route_index=0;c.complete=false}
  c.mode=c.complete&&d.mode==='auto'?'stop':d.mode
  c.power=d.power||0;c.helm=d.helm||0;c.target=d.depth??c.target
 }}
}
