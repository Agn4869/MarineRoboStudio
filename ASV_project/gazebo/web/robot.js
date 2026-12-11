// UVDMS, Agn4869, CC BY-NC 4.0. Reduced hull, updated colours.
async function mountRobot(v,panel){
 const T=v.THREE,scene=v.marineScene
 const rig=await (await fetch('/uvdms/rig.json')).json()
 const bytes=await (await fetch('/uvdms/parts.bin')).arrayBuffer()
 const links={},geo={},values={},joints=[]
 function origin(obj,[xyz,rpy]){
   obj.position.fromArray(xyz);obj.rotation.set(...rpy,'ZYX')
 }
 for(const [name,[offset,n,f]] of Object.entries(rig.meshes)){
   const mesh=new T.BufferGeometry()
   mesh.setAttribute('position',new T.BufferAttribute(new v.Float32Array(bytes,offset,3*n),3))
   mesh.setIndex(new T.BufferAttribute(new v.Uint32Array(bytes,offset+12*n,3*f),1))
   mesh.computeVertexNormals();geo[name]=mesh
 }
 for(const [name,a] of Object.entries(rig.links)){
   const obj=links[name]=new T.Group();obj.name=name
   if(!a)continue
   const [file,xyz,rpy]=a
   const color=name==='base_link'?0xd49327:name.includes('jaw')?0x273e4b:name.includes('gripper')?0x708993:0x95a8b4
   const part=new T.Mesh(geo[file],new T.MeshPhongMaterial({color,shininess:32,side:T.DoubleSide}))
   origin(part,[xyz,rpy]);obj.add(part)
 }
 for(const j of rig.joints){
   const pivot=new T.Group();origin(pivot,j.origin)
   links[j.parent].add(pivot);pivot.add(links[j.child])
   if(j.axis)joints.push([j,new T.Vector3(...j.axis).normalize()])
 }
 const robot=links.base_link;robot.name='uvdms'
 robot.position.set(-76,-84,-6);scene.add(robot)
 const lamp=new T.PointLight(0xe9faff,.38,4);lamp.position.set(.9,-.8,1.5);robot.add(lamp)
 function pose(){
   for(const [j,axis] of joints){
     const angle=j.mimic?(values[j.mimic[0]]||0)*j.mimic[1]+j.mimic[2]:values[j.name]||0
     links[j.child].quaternion.setFromAxisAngle(axis,angle)
   }
 }
 let yaw=-.82,pitch=.47,range=2.46
 const controls=document.createElement('div');panel.append(controls)
 for(const arm of ['A','B']){
   const h=document.createElement('b');h.textContent='机械臂 '+arm;controls.append(h)
   for(let i=1;i<=5;i++){
     const key=i===5?arm+'_gripper_right_D':'joint_'+i+arm
     const [lo,hi]=rig.limits[key]
     const row=document.createElement('label')
     row.innerHTML=(i===5?'夹爪':'关节 '+i)+'<input type="range" value="0" min="'+Math.ceil(lo*180/Math.PI)+'" max="'+Math.floor(hi*180/Math.PI)+'"><output>0°</output>'
     const slider=row.querySelector('input')
     slider.oninput=()=>{values[key]=slider.value*Math.PI/180;row.lastChild.value=slider.value+'°';pose()}
     controls.append(row)
   }
 }
 const reset=document.createElement('button');reset.textContent='关节归零'
 reset.onclick=()=>controls.querySelectorAll('input').forEach(e=>{e.value=0;e.oninput()});panel.append(reset)
 const canvas=v.document.querySelector('canvas')
 const enabled=()=>document.getElementById('vehicle').value==='uvdms'&&document.getElementById('navMap').hidden&&
   document.getElementById('freeCamera')?.getAttribute('aria-pressed')!=='true'&&!document.getElementById('edit').classList.contains('active')
 canvas.addEventListener('pointerdown',e=>{if(enabled())canvas.setPointerCapture(e.pointerId)})
 canvas.addEventListener("pointermove",e=>{if(enabled()&&e.buttons){yaw-=e.movementX*.008;pitch=Math.max(-1.4,Math.min(1.4,pitch+e.movementY*.008))}})
 canvas.addEventListener("wheel",e=>{if(enabled())range=Math.max(.45,Math.min(32,range*Math.exp(.001*e.deltaY)))})
 pose()
 return (p=[-76,-84,-6,0,0])=>{
   robot.position.fromArray(p);robot.rotation.set(0,p[4],p[3],'ZYX')
   const [x,y,z]=p,h=Math.cos(pitch)*range
   return {target:[x,y,z+.045],eye:[x+h*Math.cos(yaw),y+h*Math.sin(yaw),Math.min(-.15,z+.045+range*Math.sin(pitch))]}
 }
}

