function createNavigation({$,cfg,submitted,getRoute,boat,cloud,editor,refresh,change,vessels,vehicle}){
 const c=$('navMap'),g=c.getContext('2d')
 const s={centerEastM:0,centerNorthM:40,pixelsPerMeter:1.2,waypoints:[],vessels:[],selectedWaypointIndex:-1}
 const map=operatorMap(c,s),project=p=>map.worldToScreen(...p)
 let down=null
 function fit(){
   s.centerEastM=5;s.centerNorthM=44
   s.pixelsPerMeter=Math.min(c.clientWidth/580,c.clientHeight/530)
   draw()
 }
 function select(i){
   s.selectedWaypointIndex=i
   $('waypoint').hidden=i<0
   if(i<0)return
   $('number').textContent='航点 '+(i+1)
   ;[$('east').value,$('north').value]=getRoute()[i]
 }
 function dot(p,r,color){
   const {x,y}=project(p)
   g.fillStyle=color;g.beginPath();g.arc(x,y,r,0,Math.PI*2);g.fill()
 }
 function draw(){
   const b=boat()
   if(c.hidden)return
   const w=c.clientWidth,h=c.clientHeight,d=Math.min(2,devicePixelRatio)
   if(c.width!==Math.round(w*d)||c.height!==Math.round(h*d)){c.width=Math.round(w*d);c.height=Math.round(h*d)}
   g.setTransform(d,0,0,d,0,0);g.clearRect(0,0,w,h)
   map.drawGrid(w,h)
   for(const shape of [...cfg.geo.islands,cfg.geo.harbor]){
     g.beginPath();for(const p of shape){const {x,y}=project(p);g.lineTo(x,y)}
     g.closePath();g.fillStyle=shape===cfg.geo.harbor?'#64798c':'#335f60';g.fill();g.strokeStyle='#8caead';g.stroke()
   }
   for(const p of cfg.geo.buoys)dot(p,3,'#f3bc48')
   for(const o of cfg.course.obstacles)dot(o.center_enu,Math.max(4,o.radius_m*s.pixelsPerMeter),'#ed795c')
   drawStaticShips(g,cfg.geo,p=>{const {x,y}=project(p);return [x,y]},1)
   for(const p of cloud())dot(p,2,'#36ffdf')
   s.waypoints=getRoute()
   s.vessels=vessels()
   s.focusedVesselId=vehicle()
   let length=0
   if(b&&s.waypoints.length){
     const pts=[[b.east,b.north],...s.waypoints]
     for(let i=1;i<pts.length;i++)length+=Math.hypot(pts[i][0]-pts[i-1][0],pts[i][1]-pts[i-1][1])
     const a=project(pts[0]),z=project(pts[1])
     g.beginPath();g.moveTo(a.x,a.y);g.lineTo(z.x,z.y);g.setLineDash([6,6]);g.strokeStyle='#ffad64';g.lineWidth=2;g.stroke();g.setLineDash([])
   }
   $('length').textContent=s.waypoints.length?map.formatMeters(length)+(submitted()?' · 已提交':' · 草稿'):'点图规划 · 滚轮缩放'
   map.drawTracks();map.drawWaypointPath();map.drawVessels()
   for(const vessel of s.vessels){
     const {x,y}=project([vessel.eastM,vessel.northM])
     const selected=vessel.vessel_id===s.focusedVesselId
     g.font=selected?'bold 13px sans-serif':'12px sans-serif'
     g.textAlign='center';g.textBaseline='bottom'
     g.strokeStyle='#122c42';g.lineWidth=3
     g.strokeText(vessel.label,x,y-24)
     g.fillStyle=selected?'#ffffff':vessel.color
     g.fillText(vessel.label,x,y-24)
   }
   map.drawNorthArrow(w);map.drawScale(w,h-86)
 }
 function close(){
   if(c.hidden)return
   c.hidden=$('navTools').hidden=true;select(-1)
   $('nav').textContent='航海图';$('camera').hidden=false
   $('viewTitle').textContent=$('camera').textContent==='切换全景'?'跟随视角':'全景视角'
   refresh()
 }
 $('nav').onclick=()=>{
   if(!c.hidden)return close()
   if(editor.enabled)editor.toggle(false)
   c.hidden=$('navTools').hidden=false
   $('nav').textContent='三维海域';$('camera').hidden=true;$('viewTitle').textContent='航海图'
   fit()
 }
 $('edit').addEventListener('click',close,true)
 $('locate').onclick=()=>{const b=boat();if(b){s.centerEastM=b.east;s.centerNorthM=b.north;s.pixelsPerMeter=4;draw()}}
 $('fit').onclick=fit
 c.onwheel=e=>{
   e.preventDefault()
   const a=map.screenToWorld(e.offsetX,e.offsetY)
   s.pixelsPerMeter=Math.max(.5,Math.min(16,s.pixelsPerMeter*Math.exp(-e.deltaY*.0015)))
   const q=map.screenToWorld(e.offsetX,e.offsetY)
   s.centerEastM+=a.eastM-q.eastM;s.centerNorthM+=a.northM-q.northM;draw()
 }
 c.onpointerdown=e=>{
   c.setPointerCapture(e.pointerId)
   down={x:e.offsetX,y:e.offsetY,e:s.centerEastM,n:s.centerNorthM,vehicle:vehicle()}
 }
 c.onpointermove=e=>{
   if(!down)return
   const dx=e.offsetX-down.x,dy=e.offsetY-down.y
   if(Math.hypot(dx,dy)>4)down.pan=true
   if(down.pan){s.centerEastM=down.e-dx/s.pixelsPerMeter;s.centerNorthM=down.n+dy/s.pixelsPerMeter;draw()}
 }
 c.onpointercancel=()=>{down=null}
 c.onpointerup=e=>{
   const start=down;down=null;if(!start||start.pan||start.vehicle!==vehicle())return
   const i=map.findWaypointAtScreen(e.offsetX,e.offsetY)
   if(i!==null){select(i);draw();return}
   const p=map.screenToWorld(e.offsetX,e.offsetY),r=getRoute()
   if(!boat()||r.length>=32||Math.max(Math.abs(p.eastM),Math.abs(p.northM))>400)return
   r.push([p.eastM,p.northM].map(n=>Math.round(n*10)/10));select(-1);change()
 }
 $('remove').onclick=()=>{if(s.selectedWaypointIndex<0)return;getRoute().splice(s.selectedWaypointIndex,1);select(-1);change()}
 $('waypoint').onsubmit=e=>{
   e.preventDefault();if(s.selectedWaypointIndex<0)return;getRoute()[s.selectedWaypointIndex]=[+$('east').value,+$('north').value];select(-1);change()
 }
 new ResizeObserver(draw).observe(c)
 return {get on(){return !c.hidden},draw,close,deselect:()=>select(-1)}
}
