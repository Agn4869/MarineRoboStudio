'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path');
const fs=require('node:fs');
const vm=require('node:vm');
const root=path.join(__dirname,'../packaging/web');
const T=require(path.join(root,'three.min.js'));
const context={window:{}};
for(const name of ['shoals','subsea','benthic-life']){
  vm.runInNewContext(fs.readFileSync(path.join(root,'coast',name+'.js'),'utf8'),context);
}
test('each landed species has a single mesh and stable leader attachment',()=>{
  const names=['黑鲷','黄鳍鲷','花鲈','真鲷'];
  for(const [id,name] of names.entries()){
    const item=context.window.CoastalFish.caught(T,id);
    assert.equal(item.root.name,name);
    const g=item.root.geometry,p=g.attributes.position;
    assert.equal(p.count,g.attributes.skinCoord.count);
    for(const attrib of Object.values(g.attributes))assert.ok(attrib.array.every(Number.isFinite));
    assert.ok(g.index.array.every(i=>i<p.count));
    g.computeBoundingBox();
    assert.ok(Math.abs(g.boundingBox.max.x)<.01);
    assert.ok(Math.abs(g.boundingBox.min.x+1)<.01);
    const before=p.array;
    item.animate(2,.75);item.animate(2.1,.35);
    assert.equal(before,item.root.geometry.attributes.position.array);
  }
});
test('underwater shoals reuse instance buffers, avoid the vehicle and cull distant schools',()=>{
  const scene=new T.Group();
  const env={route:new T.LineCurve3(new T.Vector3(-40,0,-6),new T.Vector3(40,0,-6)),
    submerged:m=>m,seabedZ:()=>-6.51};
  const shoals=context.window.createShoals(T,env,scene);
  const pose={east:0,north:0,z:-5.1,yaw:0,pitch:0};
  assert.equal(scene.children.length,0);
  shoals.update(0,1/24,pose,1,2.8);
  const buffers=scene.children.map(m=>m.instanceMatrix.array);
  assert.ok(buffers.length>0 && buffers.length<10);
  for(let j=0;j<3;j++){
    shoals.update(j/24,1/24,pose,1,2.8);
    for(const [k,m] of scene.children.entries()){
      assert.ok(m.isInstancedMesh);
      assert.ok(m.count>0 && m.count<=m.instanceMatrix.count);
      assert.equal(m.instanceMatrix.array,buffers[k]);
      const matrix=new T.Matrix4(),p=new T.Vector3();
      for(let i=0;i<m.count;i++){
        m.getMatrixAt(i,matrix);p.setFromMatrixPosition(matrix);
        assert.ok(matrix.elements.every(Number.isFinite));
        assert.ok(p.z> -5.24 && p.z<-.6);
        assert.ok(Math.hypot(Math.max(0,Math.abs(p.x)-1.4),p.y,p.z-pose.z)>.39);
      }
    }
  }
  shoals.hide();
  assert.ok(scene.children.every(m=>!m.visible));
  shoals.update(2/24,0,pose,1);
  assert.ok(scene.children.every(m=>m.visible));
  pose.east=500;shoals.update(1,1/24,pose,1);
  assert.ok(scene.children.every(m=>!m.count&&!m.visible));
});
function setup(){
  const scene=new T.Group(),camera=new T.PerspectiveCamera(43,1.6,.05,90);
  camera.up.set(0,0,1);
  camera.position.set(0,-12,-3);
  const env={route:new T.LineCurve3(new T.Vector3(-40,0,-6),new T.Vector3(40,0,-6)),
    submerged:m=>m,samples:0,seabedZ(){this.samples++;return -6.51;}};
  const pose={east:0,north:0,z:-5.1,yaw:0,pitch:0};
  return {scene,camera,env,pose};
}
test('surface, offscreen, live monitor, same-frame re-entry and distant camera',()=>{
  const {scene,camera,env,pose}=setup();
  const shoals=context.window.createShoals(T,env,scene);
  const update=eye=>shoals.update(1,.04,pose,1,2.8,eye);
  camera.position.z=2;camera.lookAt(0,0,-5);
  update(camera);
  camera.position.z=-3;camera.lookAt(0,-24,-3);
  update(camera);
  assert.equal(env.samples,0);
  assert.equal(scene.children.length,0);
  const monitor=camera.clone();
  monitor.lookAt(0,0,-4);
  update(monitor);
  const visible=()=>scene.children.filter(m=>m.visible).map(m=>Array.from(m.instanceMatrix.array.slice(0,16*m.count)));
  const matrices=visible(),samples=env.samples;
  assert.ok(matrices.length>0&&samples>0);
  const frustum=new T.Frustum().setFromProjectionMatrix(new T.Matrix4().multiplyMatrices(monitor.projectionMatrix,monitor.matrixWorldInverse));
  for(const row of matrices)for(let i=0;i<row.length;i+=16){
    const p=new T.Vector3().fromArray(row,i+12),scale=new T.Vector3().fromArray(row,i).length();
    assert.ok(frustum.intersectsSphere(new T.Sphere(p,scale*.76+.0001)));
  }
  update(camera);assert.deepEqual(visible(),[]);
  update(monitor);assert.deepEqual(visible(),matrices);
  assert.equal(env.samples,samples);
  shoals.hide();assert.deepEqual(visible(),[]);
  update(monitor);assert.deepEqual(visible(),matrices);
  camera.position.z=1;update(camera);assert.deepEqual(visible(),[]);
  pose.east=500;update(monitor);
  assert.ok(visible().length>0,'camera may follow an animal far from the active vehicle');
});
test('ten fixed species, dispersed harbour patches and no timed accumulation',()=>{
  const {scene,env,pose}=setup();
  env.reefs=[];env.islands=[];
  const shoals=context.window.createShoals(T,env,scene);
  assert.equal(env.samples,0);
  const count=()=>scene.children.reduce((n,m)=>n+(m.visible?m.count:0),0);
  const counts=[];
  pose.east=20;pose.north=-38;
  for(let t=0;t<200;t+=5){
    shoals.update(t,.04,pose,1,1.4);
    counts.push(count());
  }
  assert.ok(counts[0]>0 && counts.every(n=>n===counts[0]));
  pose.north=0;
  for(let x=-40;x<=40;x+=4){
    pose.east=x;shoals.update(200+x,.04,pose,1,2.8);
    for(const mesh of scene.children)assert.ok(mesh.count<=mesh.instanceMatrix.count);
  }
  assert.equal(new Set(scene.children.map(m=>m.name)).size,10);
  for(const m of scene.children){
    const g=m.geometry;
    for(const a of Object.values(g.attributes))assert.ok(a.array.every(Number.isFinite));
    assert.ok(g.index.array.every(i=>i<g.attributes.position.count));
  }
});
test('eagle ray stays lazy until visible, follows a fixed track, reuses survey and mesh',()=>{
  const {env,camera}=setup();
  const rays=context.window.createBenthicLife(T,env);
  camera.position.set(13,-12,1);camera.lookAt(13,0,-5);rays.update(0,0,camera);
  camera.position.z=-5;camera.lookAt(13,-24,-5);rays.update(0,0,camera);
  assert.equal(rays.children.length,0);assert.equal(env.samples,0);
  const target=rays.update(0,0,null,true).clone();
  assert.equal(rays.children.length,0);assert.equal(env.samples,4*13);
  camera.lookAt(target);rays.update(0,0,camera);
  const model=rays.children[0];
  assert.ok(model.visible&&model.position.equals(target));
  camera.lookAt(13,-24,-5);rays.update(0,0,camera);
  assert.equal(model.visible,false);
  assert.equal(env.samples,4*13);
  camera.lookAt(target);rays.update(1,1,camera);
  assert.ok(model.visible&&!model.position.equals(target));
  assert.ok(env.samples>4*13 && env.samples<=8*13);
  const n=env.samples;
  rays.update(0,0,camera);rays.update(1,1,camera);
  assert.equal(env.samples,n);
  assert.equal(rays.children.length,1);
});
test('live view dispatch uses the swimmer or sightseeing sub instead of a parked boat',()=>{
  const html=fs.readFileSync(path.join(root,'wave_demo.html'),'utf8');
  const source=html.match(/function showMarineFish\([\s\S]*?\n        \}/)[0];
  const checkbox={checked:true},visitor={x:15,y:-36,z:-4,yaw:.1,swimming:true};
  const ctx={teamMode:false,trialMode:false,simTime:1,deepLife:{checked:false},
    coastContext:{captain:{fix:visitor},trips:{depthZ:null}},el:()=>checkbox,
    shipVisual:{scale:{x:1.6}},activeSpec:{couplerOpts:{length:2.8}},
    T,env:{},scene:{},window:{createShoals(){return {update(...args){ctx.last=args;},hide(){ctx.last=null;}};}}};
  vm.runInNewContext('let shoals,rays;'+source,ctx);
  const eye=new T.PerspectiveCamera(),boat={east:-8,north:5,z:0,yaw:0,pitch:0};
  eye.position.z=2;ctx.showMarineFish(eye,boat,true,.04);
  assert.equal(ctx.last,undefined);
  eye.position.z=-3;ctx.showMarineFish(eye,boat,false,.04);
  assert.equal(ctx.last[2].east,visitor.x);
  assert.equal(ctx.last[2].z,-4);
  visitor.swimming=false;ctx.showMarineFish(eye,boat,false,.04);assert.equal(ctx.last,null);
  ctx.coastContext.trips.depthZ=-4;ctx.showMarineFish(eye,boat,false,.04);
  assert.equal(ctx.last[2].north,visitor.y);
  assert.ok(ctx.last[3]*ctx.last[4]>3);
  ctx.showMarineFish(eye,boat,true,.04);
  assert.equal(ctx.last[2],boat);assert.equal(ctx.last[5],eye);
  checkbox.checked=false;ctx.showMarineFish(eye,boat,true,.04);assert.equal(ctx.last,null);
});
