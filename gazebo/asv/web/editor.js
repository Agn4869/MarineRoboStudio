function createEditor({$,cfg,client,m,fleet,stop,refresh,boat,points}){
 const defaults=Object.fromEntries(cfg.course.obstacles.map(o=>[o.name,o.center_enu]))
 cfg.geo.buoys.forEach((p,i)=>defaults['Buoy'+(i+1)]=p)
 const islandKeys=['IslandA','IslandB','IslandC'],polygons=cfg.geo.islands
 const pilots={asv:'asv',sailboat:'sail',surfaced_submarine:'sub',uvdms:'uvdms'}
 const sources={ShipYacht:'moored_ship',ShipAsv:'asv',ShipSail:'sailboat',ShipSub:'surfaced_submarine',ShipRobot:'uvdms'}
 const titles={GoalBeaconWest:'西航标',GoalBeaconEast:'东航标',IslandA:'林木岛',IslandB:'东南岛',IslandC:'长岛',ShipYacht:'游艇',ShipAsv:'无人艇',ShipSail:'帆船',ShipSub:'UUV',ShipRobot:'UVDMS',Reef:'礁石',Buoy:'浮标'}
 if(cfg.blueROV){
   pilots.bluerov2='blue';sources.ShipBlue='bluerov2';titles.ShipBlue='BlueROV2'
   defaults.bluerov2=[-55,-85]
   for(const [model,id,key,label,start] of [['workrov','work','ShipWork','机械爪 ROV',[-62,-90]],['drone','drone','ShipDrone','四旋翼 X500',[-70,-57]]]){
     pilots[model]=id;sources[key]=model;titles[key]=label;defaults[model]=start
     $('asset').add(new Option(label,key))
   }
   $('asset').add(new Option('BlueROV2','ShipBlue'))
 }
 const dims={IslandA:[47,31],IslandB:[45,56],IslandC:[76,32]}
 Object.assign(defaults,{IslandA:[-162,21],IslandB:[209,-85],IslandC:[-98,172],ShipYacht1:[-170,-34],
   asv:[-80,-70],sailboat:[118,55],surfaced_submarine:[-47,-92],uvdms:[-76,-84]})
 let objects={...defaults},selected='Reef',placing='',rev=0,last=0,saved=false
 let drag=null,pending=null,undo=null,ring=null,center=defaults.Reef,zoom=4
 const nodes=new Map(),templates={}
 const dist=(p,q)=>Math.hypot(p[0]-q[0],p[1]-q[1])
 const live=()=>client.connected&&Date.now()-last<2400
 const kind=n=>n.replace(/[0-9]+$/,'')
 const radius=n=>({Reef:7,Buoy:1,asv:cfg.course.hull.half_length_m,sailboat:cfg.course.vessel_lengths_m.sailboat/2,surfaced_submarine:cfg.course.vessel_lengths_m.surfaced_submarine/2,uvdms:1,
   ShipYacht:cfg.course.vessel_lengths_m.moored_ship/2,ShipAsv:cfg.course.hull.half_length_m,ShipSail:cfg.course.vessel_lengths_m.sailboat/2,ShipSub:cfg.course.vessel_lengths_m.surfaced_submarine/2,ShipRobot:1,bluerov2:.3,ShipBlue:.3,ShipWork:.4,ShipDrone:.4,IslandA:47,IslandB:56,IslandC:76})[kind(n)]||3
 const label=n=>pilots[n]?fleet.names[pilots[n]]+' · 起点':({GoalBeaconWest:'西航标',GoalBeaconEast:'东航标'})[n]||
   titles[kind(n)]+' '+(n.match(/[0-9]+$/)?.[0]||'1')+(sources[kind(n)]?' · 静态':'')
 const actual=n=>{
   const b=fleet.craft[pilots[n]]?.data
   return b?[b.east,b.north]:objects[n]
 }
 const current=()=>drag?.xy||actual(selected)
 const guide=text=>$('guide').textContent=text
 const hint='拖动物体调整位置，拖空白处平移，滚轮缩放。列表可定位小浮标和船只。'
 function overview(){center=[10,36];zoom=.82;refresh()}
 function focus(){
   center=current()||defaults.Reef
   zoom=Math.min(9,155/(radius(selected)+10))
 }
 function list(){
   const names=Object.keys(objects).sort((a,b)=>a.localeCompare(b,'en',{numeric:true}))
   if(!objects[selected])selected=names[0]||''
   $('object').replaceChildren(...names.map(n=>new Option(label(n),n)))
   $('object').value=selected
   cfg.geo.buoys=names.filter(n=>kind(n)==='Buoy').map(n=>objects[n])
   cfg.geo.islands=names.filter(n=>dims[kind(n)]).map(n=>{
     const base=defaults[kind(n)],at=objects[n]
     return polygons[islandKeys.indexOf(kind(n))].map(([x,y])=>[x-base[0]+at[0],y-base[1]+at[1]])
   })
   cfg.geo.ships=names.filter(n=>sources[kind(n)]).map(n=>({name:label(n),xy:objects[n],kind:kind(n)}))
   cfg.course.obstacles=names.filter(n=>kind(n)==='Reef'||n.startsWith('GoalBeacon')).map(name=>({name,center_enu:objects[name],radius_m:radius(name)}))
 }
 function place(k){
   placing=k
   for(const t of ['Buoy','Reef'])$('add'+t).classList.toggle('active',t===k)
   $('put').classList.toggle('active',!!k&&!['Buoy','Reef'].includes(k))
   if(k.startsWith('GoalBeacon')&&objects[k]){
     selected=k;$('object').value=k;placing='';$('put').classList.remove('active')
     focus();guide('该航标已存在，可直接拖动。');refresh();return
   }
   const restoring=pilots[sources[k]]&&!objects[sources[k]]
   guide(k?'点击海面或海图'+(restoring?'恢复可控':sources[k]?'放置静态':'放置')+titles[k]+'，按 Esc 取消。':hint)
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
   const score=n=>{
     const q=actual(n),dim=dims[kind(n)]
     if(dim)return Math.hypot((p[0]-q[0])/dim[0],(p[1]-q[1])/dim[1])<1.1?100+dist(p,q):Infinity
     const d=dist(p,q)
     return d<=Math.max(radius(n)+1,10/zoom)?d:Infinity
   }
   return Object.keys(objects).filter(n=>isFinite(score(n))).sort((a,b)=>score(a)-score(b))[0]
 }
 function connect(canvas,project){
   let pan=null
   canvas.style.touchAction='none'
   canvas.addEventListener('wheel',e=>{
     if(!api.enabled)return
     e.preventDefault();zoom=Math.max(.48,Math.min(15,zoom*Math.exp(-e.deltaY*.0015)));refresh()
   },{passive:false})
   canvas.addEventListener('pointerdown',e=>{
     if(!api.enabled||pending||!live()||e.button!==0)return
     const p=project(e)
     if(!p)return
     if(placing){
       let i=placing==='Reef'||dims[placing]?2:1
       while(objects[placing+i])i++
       const name=placing.startsWith("GoalBeacon")?placing:pilots[sources[placing]]&&!objects[sources[placing]]?sources[placing]:placing+i
       place('');submit('add',name,p);return
     }
     const name=nearest(p)
     if(!name){pan=p;canvas.setPointerCapture(e.pointerId);return}
     selected=name;$('object').value=name
     const q=actual(name)
     canvas.setPointerCapture(e.pointerId)
     drag={xy:q,origin:q,rev,offset:[q[0]-p[0],q[1]-p[1]]}
     canvas.style.cursor='grabbing';refresh()
   })
   canvas.addEventListener('pointermove',e=>{
     if(!api.enabled)return
     const p=project(e)
     if(!p)return
     if(pan){center=center.map((n,i)=>n+pan[i]-p[i]);refresh();return}
     if(!drag){canvas.style.cursor=placing?'crosshair':nearest(p)?'grab':'default';return}
     drag.xy=p.map((n,i)=>n+drag.offset[i]);refresh()
   })
   canvas.addEventListener('pointerup',()=>{
     pan=null
     if(!drag)return
     const d=drag;drag=null;canvas.style.cursor='grab'
     if(dist(d.xy,d.origin)>.04)submit('move',selected,d.xy,d.rev)
     else {guide(pilots[selected]?'拖动船只可将它移到新起点。主无人艇提供雷达，必须保留。':label(selected)+' · 拖动移动');refresh()}
   })
   canvas.addEventListener('pointercancel',()=>{pan=null;drag=null;refresh()})
 }
 connect(m,e=>[center[0]+(e.offsetX*636/m.clientWidth-318)/zoom,center[1]-(e.offsetY*504/m.clientHeight-252)/zoom])
 const api={
   enabled:false,get scale(){return zoom},
   mapXY:(x,y)=>[318+(x-center[0])*zoom,252-(y-center[1])*zoom],
   toggle(on){
     if(on)stop()
     api.enabled=on;drag=null;place('');center=[10,36];zoom=.82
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
       rev=d.rev;objects={...d.objects,...d.starts};list()
       if(!pending){drag=null;undo=null;if(prior)guide('已同步 Gazebo 外部修改。')}
       refresh()
     }
   },
   tick(){
     if(pending&&Date.now()-pending.time>4800){pending=null;guide('请求超时，显示最后已确认位置。');refresh()}
     const busy=!!pending||!live()
     for(const id of ['save','addReef','addBuoy','object','put'])$(id).disabled=busy
     $('reset').disabled=busy||!defaults[selected]
     $('erase').disabled=busy||!selected||selected==='asv'
     $('undo').disabled=busy||!undo
     $('sync').textContent=!live()?'等待 Gazebo':pending?'提交中':drag?'预览':saved?'已保存 · '+rev:'未保存'
     $('erase').title=selected==='asv'?'主无人艇提供仿真时钟与雷达，保留一艘':'删除当前物体'
     const hits=selected?points().filter(p=>dist(p,current())<=radius(selected)+.15):[]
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
         if(pilots[n])continue
         const obj=scene.getObjectByName(n==='ShipYacht1'?'moored_ship':n)
         if(!obj)continue
         obj.name=n
         nodes.set(n,obj);templates[kind(n)]=obj
       }
       const tags=v.document.createElement('div')
       tags.id='positions'
       tags.style.cssText='position:absolute;inset:0;pointer-events:none;overflow:hidden;z-index:4'
       v.document.body.appendChild(tags)
       ring=new T.Mesh(new T.RingGeometry(.94,1,80),new T.MeshBasicMaterial({color:0xffb22a,depthTest:false,transparent:true}))
       ring.renderOrder=999;scene.add(ring)
       const ray=new T.Raycaster(),plane=new T.Plane(new T.Vector3(0,0,1),0)
       connect(canvas,e=>{
         ray.setFromCamera({x:e.offsetX/canvas.clientWidth*2-1,y:1-e.offsetY/canvas.clientHeight*2},v.marineCamera)
         const p=ray.ray.intersectPlane(plane,new T.Vector3())
         return p&&[p.x,p.y]
       })
     }
     const tags=v.document.getElementById('positions')
     tags.hidden=!api.enabled
     for(const [k,source] of Object.entries(sources)){
       if(!templates[k])templates[k]=scene.getObjectByName(source)
     }
     for(const name in pilots){
       const node=scene.getObjectByName(name)
       if(node)node.visible=!!objects[name]
     }
     for(const [n,obj] of nodes)if(!objects[n]){scene.remove(obj);nodes.delete(n)}
     for(const [n,p] of Object.entries(objects)){
       if(pilots[n])continue
       if(!nodes.has(n)){
         const clone=templates[kind(n)]?.clone()
         if(!clone)continue
         clone.name=n;clone.visible=true;clone.rotation.set(0,0,0)
         nodes.set(n,clone);scene.add(clone)
       }
       const z=kind(n)==='ShipWork'?-5:kind(n)==='ShipDrone'?8:kind(n)==='ShipBlue'?-4:kind(n)==='ShipSub'?(cfg.blueROV?-3:-.55):kind(n)==='ShipRobot'?-6:0
       nodes.get(n).position.set(...(n===selected?current():p),z)
     }
     ring.visible=api.enabled&&!!current()
     if(!api.enabled)return false
     if(current()){ring.position.set(...current(),.4);ring.scale.setScalar(Math.max(12/zoom,radius(selected)+2))}
     const [x,y]=center
     const scale=v.innerHeight*zoom/(880*Math.tan(55*Math.PI/360))
     const names=Object.keys(objects)
     while(tags.children.length>names.length)tags.lastChild.remove()
     for(const [i,n] of names.entries()){
       let tag=tags.children[i]
       if(!tag){
         tag=v.document.createElement('span')
         tag.style.cssText='position:absolute;transform:translate(-50%,-50%);border-radius:50%;border:2px solid white;box-shadow:0 1px 5px #021d3680;width:9px;height:9px'
         const text=v.document.createElement('b')
         text.style.cssText='position:absolute;left:50%;top:-24px;transform:translateX(-50%);font:12px Microsoft YaHei;color:white;background:#092539bf;border-radius:8px;padding:3px 7px;white-space:nowrap'
         tag.appendChild(text);tags.appendChild(tag)
       }
       const p=n===selected?current():actual(n)
       tag.style.left=(v.innerWidth/2+(p[0]-x)*scale)+'px'
       tag.style.top=(v.innerHeight/2-(p[1]-y)*scale)+'px'
       tag.style.background=n===selected?'#ffb22a':pilots[n]?'#007bff':dims[kind(n)]?'#208d61':'#e99139'
       tag.firstChild.hidden=n!==selected&&zoom<3.5&&!dims[kind(n)]&&!pilots[n]
       tag.firstChild.textContent=label(n)
       tag.style.zIndex=n===selected?'2':'1'
     }
     const args={eye:[x,y-.01,440/zoom],target:[x,y,0],time:b?.sim||0}
     if(drag&&pilots[selected]){
       const d=fleet.craft[pilots[selected]].data
       const [east,north]=drag.xy
       if(selected==='uvdms'){
         const node=scene.getObjectByName('uvdms')
         if(node)node.position.set(east,north,d?.pose?.[2]??-6)
       }else if(selected==='asv')args.boat=[east,north,0,Math.PI/9,0]
       else if(d)args[pilots[selected]]=[east,north,...d.pose.slice(2)]
     }
     v.renderFrame(args)
     return true
   }
 }
 $('put').onclick=()=>place(placing===$('asset').value?'':$('asset').value)
 $('all').onclick=overview
 $('closer').onclick=()=>{zoom=Math.min(15,zoom*1.25);refresh()}
 $('farther').onclick=()=>{zoom=Math.max(.48,zoom/1.25);refresh()}
 $('edit').onclick=()=>api.toggle(!api.enabled)
 $('undo').onclick=()=>{if(undo)submit(...undo)}
 $('reset').onclick=()=>submit('move',selected,defaults[selected])
 $('object').onchange=()=>{selected=$('object').value;place('');focus()
   if(pilots[selected])guide('拖动将移动船只并保存新起点。'+(selected==='asv'?'主无人艇提供雷达，必须保留。':'删除后可添加同类船恢复控制。'))
   api.tick();refresh()}
 $('erase').onclick=()=>{place('');submit('delete',selected)}
 $('save').onclick=()=>{place('');submit('save','')}
 for(const k of ['Buoy','Reef'])$('add'+k).onclick=()=>place(placing===k?'':k)
 window.addEventListener('keydown',e=>{if(e.key==='Escape')place('')})
 list()
 return api
}
