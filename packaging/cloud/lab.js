function managedStation(cfg,bridge){
 const handlers={},prefix='marine/asv/',ids={asv:'asv',sub:'surfaced_submarine',sail:'sailboat',uvdms:'uvdms',blue:'bluerov2',work:'workrov',drone:'drone'}
 const objects={IslandA:[-162,21],IslandB:[209,-85],IslandC:[-98,172],ShipYacht1:cfg.geo.moored_ship}
 cfg.course.obstacles.forEach(o=>objects[o.name]=o.center_enu)
 cfg.geo.buoys.forEach((p,i)=>objects['Buoy'+(i+1)]=p)
 const emit=(k,data)=>handlers.message?.(k,JSON.stringify(data))
 let scan,stamp,previous=true
 setInterval(()=>{
  if(!bridge.fresh()){if(previous)handlers.offline?.();previous=false;return}
  previous=true
  const {asv,...fleet}=bridge.states
  if(!asv||stamp===asv.sim)return
  stamp=asv.sim
  if(fleet.drone)fleet.drone={...fleet.drone,depth:fleet.drone.altitude}
  emit(prefix+'state',{...asv,fleet})
  if(scan!==bridge.scan&&asv.enabled){scan=bridge.scan;if(scan)emit(prefix+'points',scan)}
 },70)
 return {managed:true,get connected(){return bridge.fresh()},on(k,fn){handlers[k]=fn},
  async plan(start,route,signal){
   const r=await fetch('/api/plan',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({start,route,objects}),signal})
   if(!r.ok)throw Error('规划失败，请检查航点或重试')
   return (await r.json()).path
  },
  publish(topic,raw){
   if(topic!==prefix+'cmd')return
   const d=JSON.parse(raw),s=bridge.states[d.vehicle]
   if(!s?.enabled||s.source==='external'||d.epoch!==s.epoch)return
   if(d.mode==='stop'&&s.mode==='stop'&&s.speed===0&&Math.abs((s.altitude??s.depth)-s.target)<.001)return
   const vertical=d.vehicle==='drone'?'altitude':'depth'
   bridge.send(d.vehicle,'web',{op:d.mode==='depth'?vertical:d.mode,grip:d.grip,throttle:d.power,rudder:d.helm,route:d.route,[vertical]:d.depth})
  },
  visibility(v){
   for(const [id,n] of Object.entries(ids)){
    const node=v.marineScene?.getObjectByName(n)
    if(node)node.visible=!!bridge.states[id]?.enabled
   }
  }
 }
}
