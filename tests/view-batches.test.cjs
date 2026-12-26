// Exercise the actual Three r149 instance buffers without WebGL or a fake renderer.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const base=path.join(__dirname,'../packaging/web');
const T=require(path.join(base,'three.min.js'));
const root={};
for(const file of ['view-batches','wildlife'])
  vm.runInNewContext(fs.readFileSync(path.join(base,'coast',file+'.js'),'utf8'),{window:root});
function view(x){
  const cam=new T.PerspectiveCamera(56,1.5,.1,160);
  cam.position.x=x;cam.updateMatrixWorld();
  return new T.Frustum().setFromProjectionMatrix(new T.Matrix4().multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse));
}
test('static instances stay paired with their colours in the main and reflected views',()=>{
  const mesh=new T.InstancedMesh(new T.SphereGeometry(.45),new T.MeshBasicMaterial(),3);
  const mat=new T.Matrix4();
  for(let i=0;i<3;i++)mesh.setMatrixAt(i,mat.makeTranslation(40*i,0,-6));
  mesh.geometry.computeBoundingSphere();
  const batch=new root.MarineViewBatch(T,mesh,mesh.geometry.boundingSphere);
  batch.select(view(40));
  const short=batch.subset;
  assert.equal(short.count,1);
  assert.equal(short.instanceMatrix.array[12],40);
  mesh.setColorAt(0,new T.Color(1,0,0));
  mesh.setColorAt(1,new T.Color(0,1,0));
  mesh.setColorAt(2,new T.Color(0,0,1));
  batch.select(view(40),view(80));
  assert.equal(short.count,2);
  assert.deepEqual(Array.from(short.instanceColor.array.slice(0,6)),[0,1,0,0,0,1]);
  const ver=short.instanceMatrix.version;
  batch.select(view(40),view(80));
  assert.equal(short.instanceMatrix.version,ver);
  batch.select(view(120));
  assert.equal(short.count,0);
  mesh.setMatrixAt(1,mat.makeTranslation(120,0,-6));mesh.instanceMatrix.needsUpdate=true;
  batch.select(view(120));
  assert.equal(short.count,1);assert.equal(short.instanceMatrix.array[12],120);
  mesh.count=1;batch.select(view(120));assert.equal(short.count,0);
  mesh.count=3;batch.select(view(80));assert.equal(short.count,1);
  assert.equal(short.instanceColor.array[2],1);
  assert.equal(mesh.count,3);
  assert.equal(mesh.instanceMatrix.array[12],0);
});
test('surface camera keeps the whale fix, defers underwater geometry and restores bells after FPV',()=>{
  const env={seabedZ:()=>-8,_clearance:(x,y)=>Math.abs(y),reefs:[],canopyPatches:[],time:{value:0},
    route:new T.LineCurve3(new T.Vector3(-30,0,-8),new T.Vector3(30,0,-8)),submerged:m=>m};
  const scene=new T.Scene(),cam=new T.PerspectiveCamera(75,1.6,.05,400);
  cam.up.set(0,0,1);
  let change;
  const toggle={checked:true,addEventListener:(_,fn)=>{change=fn;}};
  const wildlife=root.MarineWildlife.create(T,env,scene,{vessel:{value:new T.Vector4(0,0,0,0)}},{sample:()=>({z:0})},toggle);
  const item=name=>scene.getObjectByName(name);
  const whale=item('Humpback'),token=new T.Group();
  whale.add(token);
  cam.position.set(80,-65,4);cam.lookAt(90,-66,0);
  wildlife.update(1,0,cam,false);
  assert.equal(item('Moon jellies'),undefined);
  assert.equal(item('Humpback skin'),undefined);
  const x=whale.userData.pos.x;
  wildlife.update(4,.02,cam,false);
  assert.notEqual(whale.userData.pos.x,x);
  cam.position.set(-30,-12,-4);cam.lookAt(-16,1,-4);
  wildlife.update(4,0,cam,false);
  const bells=item('Moon jellies'),count=bells.count;
  assert.ok(count>0&&count<22);
  assert.ok(item('Humpback skin').visible);
  const saved=bells.instanceMatrix.array.slice(0,16*count);
  cam.position.set(30,14,-4);cam.lookAt(14,0,-4);
  wildlife.update(4,0,cam,false);
  cam.position.set(-30,-12,-4);cam.lookAt(-16,1,-4);
  wildlife.update(4,0,cam,false);
  assert.equal(bells.count,count);
  assert.deepEqual(bells.instanceMatrix.array.slice(0,16*count),saved);
  assert.equal(token.parent,whale);
  toggle.checked=false;change();assert.equal(whale.parent.visible,false);
  toggle.checked=true;change();cam.position.z=1;
  wildlife.update(4,0,cam,false);
  assert.equal(bells.visible,false);assert.equal(item('Sunshafts').visible,false);
});