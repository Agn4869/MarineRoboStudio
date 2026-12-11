function createEditor({$,cfg,client,m,stop,refresh,boat,points}){
 const reef=cfg.course.obstacles.find(o=>o.name==='Reef'),initial=reef.center_enu.slice()
 let rev=0,last=0,drag=null,pending=null,undo=null,ring=null,center=initial,zoom=4
 const dist=(p,q)=>Math.hypot(p[0]-q[0],p[1]-q[1])
 const live=()=>client.connected&&Date.now()-last<2400
 const current=()=>drag?.xy||pending?.xy||reef.center_enu
 const guide=text=>$('guide').textContent=text
 const hint='在左侧水面或右侧海图拖动橙色圈内的礁石。松手提交，青色点为实时激光回波。'
 function focus(){
   const b=boat(),p=reef.center_enu
   center=b?[(p[0]+b.east)/2,(p[1]+b.north)/2]:p
   zoom=b?Math.min(5,360/(dist(p,[b.east,b.north])+32)):4
 }
 function submit(xy,base=rev){
   if(!live()||pending||rev!==base){guide('位置已变化或连接中断，请重新拖动。');refresh();return}
   xy=xy.map(n=>Math.round(n*10)/10)
   if(Math.abs(xy[0])>260||xy[1]<-170||xy[1]>250){guide('超出可编辑海域，已复原。');refresh();return}
   const id=crypto.randomUUID()
   pending={id,xy,from:reef.center_enu,time:Date.now()}
   client.publish('marine/scene/pose',JSON.stringify({name:'Reef',rev,xy,id}))
   guide('等待 Gazebo 回传实体坐标…');refresh()
 }
 function connect(canvas,project){
   canvas.style.touchAction='none'
   canvas.addEventListener('pointerdown',e=>{
     if(!api.enabled||pending||!live()||e.button!==0)return
     const p=project(e),q=reef.center_enu
     if(!p||dist(p,q)>11)return
     canvas.setPointerCapture(e.pointerId)
     drag={xy:q,rev,offset:[q[0]-p[0],q[1]-p[1]]}
     canvas.style.cursor='grabbing'
   })
   canvas.addEventListener('pointermove',e=>{
     if(!api.enabled)return
     const p=project(e)
     if(!p)return
     if(!drag){canvas.style.cursor=dist(p,reef.center_enu)<11?'grab':'default';return}
     drag.xy=p.map((n,i)=>n+drag.offset[i]);refresh()
   })
   canvas.addEventListener('pointerup',()=>{
     if(!drag)return
     const d=drag;drag=null;canvas.style.cursor='grab';submit(d.xy,d.rev)
   })
   canvas.addEventListener('pointercancel',()=>{drag=null;refresh()})
 }
 connect(m,e=>[center[0]+(e.offsetX*636/m.clientWidth-318)/zoom,center[1]-(e.offsetY*504/m.clientHeight-252)/zoom])
 const api={
   enabled:false,get scale(){return zoom},
   mapXY:(x,y)=>[318+(x-center[0])*zoom,252-(y-center[1])*zoom],
   toggle(on){
     if(on)stop()
     api.enabled=on;drag=null;focus()
     $('zoom').hidden=!on
     $('mapTitle').textContent=on?'场景编辑':'航线与点云'
     $('viewTitle').textContent=on?'俯视编辑':$('camera').textContent==='切换全景'?'跟随视角':'全景视角'
     $('edit').textContent=on?'退出编辑':'场景编辑'
     $('edit').classList.toggle('active',on)
     $('camera').hidden=on;$('drive').hidden=on;$('editPanel').hidden=!on
     if(on)guide(hint)
     refresh()
   },
   receive(topic,d){
     if(topic.endsWith('/ack')){
       if(pending?.id!==d.id)return
       if(d.result==='ok'){undo=pending.from;guide('Gazebo 已确认。可继续拖动，或撤销上次移动。')}
       else guide('未确认或其他窗口已修改，已恢复仿真位置。')
       pending=null;focus();refresh();return
     }
     last=Date.now()
     if(d.rev!==rev){
       const prior=rev
       rev=d.rev;reef.center_enu=d.xy
       if(!pending){drag=null;undo=null;focus();if(prior)guide('已同步 Gazebo 外部移动。')}
       refresh()
     }
   },
   tick(){
     if(pending&&Date.now()-pending.time>3600){pending=null;guide('请求超时，显示最后已确认位置。');refresh()}
     $('reset').disabled=!!pending||!live()
     $('undo').disabled=!undo||$('reset').disabled
     $('sync').textContent=!live()?'等待 Gazebo':pending?'提交中':drag?'预览':'已同步 · '+rev
     const hits=points().filter(p=>dist(p,reef.center_enu)<=reef.radius_m+.1)
     $('echo').textContent=hits.length+' 点'
   },
   paint(g){
     if(!api.enabled)return
     const [x,y]=api.mapXY(...current())
     g.strokeStyle='#ffbe55';g.lineWidth=3;g.beginPath();g.arc(x,y,9*zoom,0,7);g.stroke()
     $('coords').textContent=current()[0].toFixed(1)+' / '+current()[1].toFixed(1)+' m'
   },
   render(v,b){
     const scene=v.marineScene,obj=scene?.getObjectByName('Reef')
     if(!obj)return false
     if(!ring||ring.parent!==scene){
       const T=v.THREE,canvas=v.document.querySelector('canvas')
       ring=new T.Mesh(new T.RingGeometry(8.5,8.95,80),new T.MeshBasicMaterial({color:0xffb22a,depthTest:false,transparent:true}))
       ring.renderOrder=999;scene.add(ring)
       const ray=new T.Raycaster(),plane=new T.Plane(new T.Vector3(0,0,1),0)
       connect(canvas,e=>{
         ray.setFromCamera({x:e.offsetX/canvas.clientWidth*2-1,y:1-e.offsetY/canvas.clientHeight*2},v.marineCamera)
         const p=ray.ray.intersectPlane(plane,new T.Vector3())
         return p&&[p.x,p.y]
       })
     }
     obj.position.set(...current(),0);ring.position.set(...current(),.4);ring.visible=api.enabled
     if(!api.enabled)return false
     const [x,y]=center
     v.renderFrame({eye:[x,y-.01,440/zoom],target:[x,y,0],time:b?.sim||0,
       boat:b?[b.east,b.north,0,(90-b.heading)*Math.PI/180,0]:undefined})
     return true
   }
 }
 $('closer').onclick=()=>{zoom=Math.min(10,zoom*1.25);refresh()}
 $('farther').onclick=()=>{zoom=Math.max(.8,zoom/1.25);refresh()}
 $('edit').onclick=()=>api.toggle(!api.enabled)
 $('undo').onclick=()=>submit(undo)
 $('reset').onclick=()=>submit(initial)
 return api
}
