function createEditor({$,cfg,client,m,stop,refresh,boat,points}){
 const defaults=Object.fromEntries(cfg.course.obstacles.map(o=>[o.name,o.center_enu]))
 cfg.geo.buoys.forEach((p,i)=>defaults['Buoy'+(i+1)]=p)
 let objects={...defaults},selected='Reef',placing='',rev=0,last=0,saved=false
 let drag=null,pending=null,undo=null,ring=null,center=defaults.Reef,zoom=4
 const nodes=new Map(),templates={}
 const dist=(p,q)=>Math.hypot(p[0]-q[0],p[1]-q[1])
 const live=()=>client.connected&&Date.now()-last<2400
 const kind=n=>n.replace(/[0-9]+$/,'')
 const radius=n=>kind(n)==='Reef'?7:kind(n)==='Buoy'?1:3
 const label=n=>({GoalBeaconWest:'西航标',GoalBeaconEast:'东航标'})[n]||
   (kind(n)==='Reef'?'礁石 ':'浮标 ')+(n.match(/\d+/)?.[0]||'1')
 const current=()=>drag?.xy||objects[selected]
 const guide=text=>$('guide').textContent=text
 const hint='拖动物体调整位置，滚轮缩放。添加时在海面或海图点击放置。'
 function focus(){
   const b=boat(),p=current()||defaults.Reef
   center=b?[(p[0]+b.east)/2,(p[1]+b.north)/2]:p
   zoom=b?Math.min(5,360/(dist(p,[b.east,b.north])+32)):4
 }
 function list(){
   const names=Object.keys(objects).sort((a,b)=>a.localeCompare(b,'en',{numeric:true}))
   if(!objects[selected])selected=names[0]||''
   $('object').replaceChildren(...names.map(n=>new Option(label(n),n)))
   $('object').value=selected
   cfg.geo.buoys=names.filter(n=>kind(n)==='Buoy').map(n=>objects[n])
   cfg.course.obstacles=names.filter(n=>kind(n)!=='Buoy').map(name=>({name,center_enu:objects[name],radius_m:radius(name)}))
 }
 function place(k){
   placing=k
   for(const t of ['Buoy','Reef'])$('add'+t).classList.toggle('active',t===k)
   guide(k?'点击海面或海图放置'+(k==='Buoy'?'浮标':'礁石')+'，按 Esc 取消。':hint)
 }
 function submit(op,name,xy=[0,0],base=rev){
   if(!live()||pending||rev!==base){guide('场景已变化或连接中断，请重试。');refresh();return}
   xy=xy.map(n=>Math.round(n*10)/10)
   if(Math.abs(xy[0])>260||xy[1]<-170||xy[1]>250){guide('超出可编辑海域，已复原。');refresh();return}
   const id=crypto.randomUUID()
   pending={id,name,op,from:objects[name],time:Date.now()}
   client.publish('marine/scene/pose',JSON.stringify({op,name,rev,xy,id}))
   guide(op==='save'?'正在保存…':'等待 Gazebo 确认…');refresh()
 }
 function nearest(p){
   return Object.keys(objects).filter(n=>dist(p,objects[n])<=radius(n)+Math.max(2,12/zoom))
     .sort((a,b)=>dist(p,objects[a])-dist(p,objects[b]))[0]
 }
 function connect(canvas,project){
   canvas.style.touchAction='none'
   canvas.addEventListener('wheel',e=>{
     if(!api.enabled)return
     e.preventDefault();zoom=Math.max(.8,Math.min(15,zoom*Math.exp(-e.deltaY*.0015)));refresh()
   },{passive:false})
   canvas.addEventListener('pointerdown',e=>{
     if(!api.enabled||pending||!live()||e.button!==0)return
     const p=project(e)
     if(!p)return
     if(placing){
       let i=placing==='Reef'?2:1
       while(objects[placing+i])i++
       const name=placing+i
       place('');submit('add',name,p);return
     }
     const name=nearest(p)
     if(!name)return
     selected=name;$('object').value=name
     const q=objects[name]
     canvas.setPointerCapture(e.pointerId)
     drag={xy:q,rev,offset:[q[0]-p[0],q[1]-p[1]]}
     canvas.style.cursor='grabbing';refresh()
   })
   canvas.addEventListener('pointermove',e=>{
     if(!api.enabled)return
     const p=project(e)
     if(!p)return
     if(!drag){canvas.style.cursor=placing?'crosshair':nearest(p)?'grab':'default';return}
     drag.xy=p.map((n,i)=>n+drag.offset[i]);refresh()
   })
   canvas.addEventListener('pointerup',()=>{
     if(!drag)return
     const d=drag;drag=null;canvas.style.cursor='grab'
     if(dist(d.xy,objects[selected])>.04)submit('move',selected,d.xy,d.rev)
     else refresh()
   })
   canvas.addEventListener('pointercancel',()=>{drag=null;refresh()})
 }
 connect(m,e=>[center[0]+(e.offsetX*636/m.clientWidth-318)/zoom,center[1]-(e.offsetY*504/m.clientHeight-252)/zoom])
 const api={
   enabled:false,get scale(){return zoom},
   mapXY:(x,y)=>[318+(x-center[0])*zoom,252-(y-center[1])*zoom],
   toggle(on){
     if(on)stop()
     api.enabled=on;drag=null;place('');focus()
     $('zoom').hidden=!on
     $('mapTitle').textContent=on?'场景编辑':'航线与点云'
     $('viewTitle').textContent=on?'俯视编辑':$('camera').textContent==='切换全景'?'跟随视角':'全景视角'
     $('edit').textContent=on?'退出编辑':'场景编辑'
     $('edit').classList.toggle('active',on)
     $('camera').hidden=on;$('drive').hidden=on;$('editPanel').hidden=!on
     refresh()
   },
   receive(topic,d){
     if(topic.endsWith('/ack')){
       if(pending?.id!==d.id)return
       const {op,name,from}=pending
       pending=null
       if(d.result==='ok'){
         if(op!=='save'){
           undo=[op==='delete'?'add':op==='add'?'delete':'move',name,from]
           if(objects[name])selected=name
           list()
         }
         saved=d.saved
         guide(saved?'场景已保存。下次启动将自动恢复。':'已同步，但写入失败，请重新保存。')
       }else guide('未确认或场景已变化，已恢复仿真位置。')
       api.tick();refresh();return
     }
     if(!d.objects)return
     last=Date.now();saved=d.saved
     if(d.rev!==rev){
       const prior=rev
       rev=d.rev;objects=d.objects;list()
       if(!pending){drag=null;undo=null;focus();if(prior)guide('已同步 Gazebo 外部修改。')}
       refresh()
     }
   },
   tick(){
     if(pending&&Date.now()-pending.time>4800){pending=null;guide('请求超时，显示最后已确认位置。');refresh()}
     const busy=!!pending||!live()
     for(const id of ['save','addReef','addBuoy','object'])$(id).disabled=busy
     $('reset').disabled=busy||!defaults[selected]
     $('erase').disabled=busy||!selected
     $('undo').disabled=busy||!undo
     $('sync').textContent=!live()?'等待 Gazebo':pending?'提交中':drag?'预览':saved?'已保存 · '+rev:'未保存'
     const hits=selected?points().filter(p=>dist(p,objects[selected])<=radius(selected)+.15):[]
     $('echo').textContent=hits.length+' 点'
   },
   paint(g){
     if(!api.enabled)return
     const p=current()
     $('coords').textContent=p?p[0].toFixed(1)+' / '+p[1].toFixed(1)+' m':'—'
     if(!p)return
     const [x,y]=api.mapXY(...p)
     g.strokeStyle='#ffbe55';g.lineWidth=3;g.beginPath();g.arc(x,y,Math.max(12,(radius(selected)+2)*zoom),0,7);g.stroke()
   },
   render(v,b){
     const scene=v.marineScene
     if(!scene)return false
     if(!ring||ring.parent!==scene){
       const T=v.THREE,canvas=v.document.querySelector('canvas')
       nodes.clear()
       for(const n of Object.keys(defaults)){
         const obj=scene.getObjectByName(n)
         if(!obj)continue
         nodes.set(n,obj);templates[kind(n)]=obj
       }
       ring=new T.Mesh(new T.RingGeometry(.94,1,80),new T.MeshBasicMaterial({color:0xffb22a,depthTest:false,transparent:true}))
       ring.renderOrder=999;scene.add(ring)
       const ray=new T.Raycaster(),plane=new T.Plane(new T.Vector3(0,0,1),0)
       connect(canvas,e=>{
         ray.setFromCamera({x:e.offsetX/canvas.clientWidth*2-1,y:1-e.offsetY/canvas.clientHeight*2},v.marineCamera)
         const p=ray.ray.intersectPlane(plane,new T.Vector3())
         return p&&[p.x,p.y]
       })
     }
     for(const [n,obj] of nodes)if(!objects[n]){scene.remove(obj);nodes.delete(n)}
     for(const [n,p] of Object.entries(objects)){
       if(!nodes.has(n)){
         const clone=templates[kind(n)]?.clone()
         if(!clone)continue
         clone.name=n;nodes.set(n,clone);scene.add(clone)
       }
       nodes.get(n).position.set(...(n===selected?current():p),0)
     }
     ring.visible=api.enabled&&!!current()
     if(!api.enabled)return false
     if(current()){ring.position.set(...current(),.4);ring.scale.setScalar(Math.max(12/zoom,radius(selected)+2))}
     const [x,y]=center
     v.renderFrame({eye:[x,y-.01,440/zoom],target:[x,y,0],time:b?.sim||0,
       boat:b?[b.east,b.north,0,(90-b.heading)*Math.PI/180,0]:undefined})
     return true
   }
 }
 $('closer').onclick=()=>{zoom=Math.min(15,zoom*1.25);refresh()}
 $('farther').onclick=()=>{zoom=Math.max(.8,zoom/1.25);refresh()}
 $('edit').onclick=()=>api.toggle(!api.enabled)
 $('undo').onclick=()=>{if(undo)submit(...undo)}
 $('reset').onclick=()=>submit('move',selected,defaults[selected])
 $('object').onchange=()=>{selected=$('object').value;place('');focus();refresh()}
 $('erase').onclick=()=>{place('');submit('delete',selected)}
 $('save').onclick=()=>{place('');submit('save','')}
 for(const k of ['Buoy','Reef'])$('add'+k).onclick=()=>place(placing===k?'':k)
 window.addEventListener('keydown',e=>{if(e.key==='Escape')place('')})
 list()
 return api
}
