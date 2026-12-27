'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const web=path.join(__dirname,'../packaging/web');
const T=require(path.join(web,'three.min.js'));
const read=file=>fs.readFileSync(path.join(web,file),'utf8');
const window={innerWidth:1440};
for(const file of ['marine_env','coast/reef-garden','coast/reef-fauna','coast/reef-schools','coast/living-reefs']){
  vm.runInNewContext(read(file+'.js'),{window,Math,performance},{filename:file+'.js'});
}
const html=read('wave_demo.html');
const init=html.match(/let shoals, rays;[\s\S]*?(?=function updateEagleRay)/)[0];
const dispatch=html.match(/function showMarineFish\([\s\S]*?\n        \}/)[0];
const north=[8.8,7.03,Math.atan2(4,7)-Math.PI/2],south=[10,-55,-Math.PI/2];
function eye([x,y,angle],distance=8,z=-4.4,away=false){
  const camera=new T.PerspectiveCamera(60,1.6,.05,100);
  camera.up.set(0,0,1);
  camera.position.set(x+distance*Math.cos(angle),y+distance*Math.sin(angle),z);
  const target=new T.Vector3(x,y,-5.6);
  if(away)target.lerp(camera.position,2);
  camera.lookAt(target);
  return camera;
}
function setup(fast=false){
  const scene=new T.Scene(),env=Object.create(window.MarineEnvironment.prototype);
  env.samples=0;
  env.seabedZ=function(x,y){this.samples++;return this._baseSeabed(x,y);};
  env.time={value:0};
  const fish={checked:true},deepLife={checked:true};
  const document={getElementById:id=>({showFish:fish,showWildlife:deepLife})[id]};
  // Use the live surface, scene and checkbox gates without starting unrelated harbour wildlife.
  const ctx={env,scene,T,window,document,display:{fast},simTime:1,
    teamMode:false,trialMode:false,coastContext:{},updateEagleRay(){}};
  // The app defines its DOM shortcut later in boot. Exercise that ordering, too.
  vm.runInNewContext(init+dispatch+';const el=id=>document.getElementById(id);',ctx);
  const root=scene.children[0];
  const show=camera=>ctx.showMarineFish(camera,null,false,.04);
  const visible=()=>{
    const list=[];
    root.traverseVisible(m=>{if(m.isMesh)list.push(m);});
    return list;
  };
  return {env,root,fish,deepLife,ctx,show,visible};
}
test('surface, distant, rear-facing and disabled views do not construct habitats',()=>{
  const {env,root,ctx,show,deepLife}=setup();
  show(eye(north,8,2));
  show(eye(south,42));
  show(eye(north,8,-4,true));
  ctx.teamMode=true;show(eye(north));ctx.teamMode=false;
  ctx.trialMode=true;show(eye(south));ctx.trialMode=false;
  deepLife.checked=false;show(eye(north));
  assert.equal(root.children.length,0);
  assert.equal(env.samples,0);
  assert.equal(env.livingReefs.height(north[0],north[1]),-Infinity);
});
test('independent cameras and wildlife toggles reuse reefs, resident models and fish buffers',()=>{
  const {env,root,fish,deepLife,show,visible}=setup();
  const main=eye(north),monitor=eye(south);
  fish.checked=false;show(main);
  const garden=visible().find(m=>m.geometry.attributes.reef);
  const turtle=visible().find(m=>m.geometry.attributes.reefPart);
  assert.ok(garden&&turtle);
  assert.equal(turtle.parent.name,'Green turtle');
  assert.equal(visible().length,2);
  assert.equal(root.children.length,1);
  fish.checked=true;show(main);
  const batches=visible().filter(m=>m.isInstancedMesh);
  assert.ok(batches.length>0&&batches.every(m=>m.count>0));
  const buffers=batches.map(m=>m.instanceMatrix.array);
  show(monitor);
  assert.equal(root.children.length,2);
  assert.ok(!visible().includes(garden)&&!visible().includes(turtle));
  const other=visible().find(m=>m.geometry.attributes.reef);
  assert.equal(visible().find(m=>m.geometry.attributes.reefPart).parent.name,'Oceanic manta');
  const relief=m=>{
    const shader={...T.ShaderLib.phong,uniforms:{}};
    m.material.onBeforeCompile(shader);
    assert.equal(shader.uniforms.seaTime,env.time);
    return shader.uniforms.rgRelief.value;
  };
  assert.equal(relief(other),relief(garden));
  for(const batch of batches){
    const second=visible().find(m=>m.isInstancedMesh&&m.name===batch.name);
    assert.equal(second.geometry,batch.geometry);
    assert.notEqual(second.instanceMatrix.array,batch.instanceMatrix.array);
  }
  assert.ok(Number.isFinite(env.livingReefs.height(...north)));
  deepLife.checked=false;show(main);assert.equal(visible().length,0);
  assert.equal(env.livingReefs.height(...north),-Infinity);
  deepLife.checked=true;fish.checked=false;show(main);
  assert.ok(visible().includes(garden)&&visible().includes(turtle));
  assert.ok(!visible().some(m=>m.isInstancedMesh));
  fish.checked=true;show(main);
  batches.forEach((m,i)=>{assert.ok(visible().includes(m));assert.equal(m.instanceMatrix.array,buffers[i]);});
  show(eye(north,8,-4,true));assert.equal(visible().length,0);
  show(eye(south,42));assert.equal(visible().length,0);
  show(eye(south,8,1));assert.equal(visible().length,0);
  assert.equal(root.children.length,2);
});
test('driver warmup has no model data and staged generation can pause off camera',()=>{
  const {env,root,show,visible}=setup();
  const samples=env.livingReefs.shaderSamples();
  assert.equal(samples.visible,false);
  assert.equal(samples.children.length,3);
  assert.equal(env.samples,0);
  assert.equal(root.children.length,0);
  const keys=new Set();
  for(const m of samples.children){
    assert.deepEqual(m.geometry.attributes,{});
    for(const mat of [m.material].flat())keys.add(mat.customProgramCacheKey());
  }
  window.requestAnimationFrame=()=>{};
  try{
    const camera=eye(north);
    show(camera);
    const count=env.samples;
    show(eye(north,8,-4,true));
    assert.equal(env.samples,count);
    for(let i=0;i<90&&!visible().length;i++)show(camera);
    assert.equal(visible().length,6);
    for(const m of visible())assert.ok(keys.has(m.material.customProgramCacheKey()));
  }finally{delete window.requestAnimationFrame;}
});
test('compact banks leave PL-01 and the southern finger pontoon clear in world coordinates',()=>{
  const {env,show,visible}=setup(true);
  env.pipelinePoints=[[0,-6],[14,2],[26,12]];
  for(const site of [north,south]){
    show(eye(site));
    const mesh=visible().find(m=>m.geometry.attributes.reef);
    mesh.updateWorldMatrix(true,false);
    const p=new T.Vector3(),pos=mesh.geometry.attributes.position;
    for(let i=0;i<pos.count;i++){
      p.fromBufferAttribute(pos,i);
      assert.ok(Math.abs(p.x)<=2.3&&Math.abs(p.y)<=5.6);
      p.applyMatrix4(mesh.matrixWorld);
      assert.ok(p.z<0&&p.z<=env.seabedZ(p.x,p.y)+1.81);
      if(site===north)assert.ok(env._clearance(p.x,p.y)>4);
      else assert.ok(p.y< -51.23-.78&&p.x<17.88);
    }
    p.set(1.2,0,0).applyMatrix4(mesh.matrixWorld);
    assert.ok(env.livingReefs.height(p.x,p.y)>env.seabedZ(p.x,p.y)+.5);
    assert.ok(window.CoastalReefs.growth(p.x,p.y)<.2);
    const matrix=new T.Matrix4();
    for(const batch of visible().filter(m=>m.isInstancedMesh)){
      batch.updateWorldMatrix(true,false);
      for(let i=0;i<batch.count;i++){
        batch.getMatrixAt(i,matrix);
        p.setFromMatrixPosition(matrix).applyMatrix4(batch.matrixWorld);
        assert.ok(p.z<0&&p.z>env.seabedZ(p.x,p.y));
        assert.ok(p.z>env.livingReefs.height(p.x,p.y));
      }
    }
    const near=mesh.geometry.index.count;
    show(eye(site,11));
    assert.ok(visible().includes(mesh));
    assert.ok(mesh.geometry.drawRange.count>0&&mesh.geometry.drawRange.count<near);
  }
  assert.equal(env.livingReefs.height(14,2),-Infinity);
  assert.equal(window.CoastalReefs.growth(14,2),1);
});
