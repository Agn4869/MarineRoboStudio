'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path');
const fs=require('node:fs');
const vm=require('node:vm');
const T=require('../packaging/web/three.min.js');
const dir=path.join(__dirname,'../packaging/web/coast');

function setup(miss=false){
  const inputs=Array.from({length:10},()=>({nextElementSibling:{}})), ui=new Map();
  const get=k=>{if(!ui.has(k))ui.set(k,{});return ui.get(k);};
  const panel={setAttribute(){},classList:{toggle(){}},querySelector:get};
  const ctx={window:{},document:{
    createElement:name=>name==='canvas'?{getContext:()=>({
      createRadialGradient:()=>({addColorStop(){}}),fillRect(){}
    })}:panel
  }};
  for(const name of ['vessel-finish','spool-transfer'])
    vm.runInNewContext(fs.readFileSync(path.join(dir,name+'.js'),'utf8'),ctx);
  const group=new T.Group(), scene=new T.Scene(),boat={};
  group.scale.setScalar(1.18);
  for(const s of [-1,1]){
    const end=new T.Group();
    end.name=(s>0?'A':'B')+'_gripper_tcp';
    end.position.set(.5,s*(miss ? .039 : .1256),-.6);
    group.add(end);
  }
  const manipulator={querySelectorAll:()=>inputs,querySelector:get};
  const api=ctx.window.createSpoolTransfer(T,{
    scene,env:{submerged:m=>m,seabedZ:x=>-5+.12*x,
      serviceBay:{origin:{x:0,y:0},angle:.36,offset:-1.75}},
    kit:{group,setArmPose(){}},paint(){},aim(){},drive(){},
    el:id=>id==='manipulator'?manipulator:{prepend(){}}
  });
  api.select(boat,true);
  const root=scene.children[0],load=root.children[0];
  return {api,boat,root,load,inputs,press:name=>get('[data-'+name+']').onclick(),
    run:n=>{for(let i=0;i<n;i++)api.step(.05);},status:()=>get('output').textContent};
}

test('both tool centres must be aligned before lifting the service spool',()=>{
  const q=setup(true),p=q.load.position.clone();
  q.press('auto');q.run(420);
  assert.match(q.status(),/未对准/);
  assert.ok(q.load.position.equals(p));
});

test('transfer is reversible across uneven saddles, pauses in place and restores joint controls',()=>{
  const q=setup(),p=q.load.position.clone();
  assert.ok(q.inputs.every(x=>x.disabled));
  q.press('auto');q.run(122);
  const hold=q.load.position.clone();
  assert.ok(hold.x>p.x&&hold.x<2.45&&hold.z>p.z+.45);
  q.press('auto');q.run(33);
  assert.ok(q.load.position.equals(hold));
  q.press('auto');q.run(300);
  assert.match(q.status(),/A → B.*已完成/);
  assert.ok(Math.abs(q.load.position.x-2.45)<1e-6);
  assert.ok(q.load.position.z>p.z);
  q.press('auto');q.run(350);
  assert.match(q.status(),/B → A.*已完成/);
  assert.ok(q.load.position.distanceTo(p)<1e-6);
  q.api.leave();
  assert.ok(!q.root.visible && !q.api.active);
  assert.ok(q.inputs.every(x=>!x.disabled));
});

test('Blender releases have all expected named meshes and smaller distant ledges',()=>{
  for(const file of ['station-trim','shore-ledges']){
    const b=fs.readFileSync(path.join(dir,file+'.glb'));
    assert.equal(b.toString('ascii',0,4),'glTF');
    assert.equal(b.readUInt32LE(8),b.length);
    const doc=JSON.parse(b.toString('utf8',20,20+b.readUInt32LE(12)));
    const count=name=>doc.accessors[doc.meshes[doc.nodes.find(n=>n.name===name).mesh].primitives[0].indices].count;
    if(file==='station-trim'){
      for(const name of ['PierCladding','PierJoinery','PierGlass','PierHardware','KeeperTimber'])
        assert.ok(count(name)>0);
    }else for(let i=0;i<3;i++){
      const name='Headland'+i+'Near';
      assert.ok(count(name+'Far')<count(name)/2);
    }
  }
});

test('near and far rock faces use the scanned UV atlas without wrapping',()=>{
  const data=fs.readFileSync(path.join(dir,'shore-ledges.glb'));
  const end=20+data.readUInt32LE(12);
  const doc=JSON.parse(data.toString('utf8',20,end));
  for(const {primitives} of doc.meshes){
    const attrs=primitives[0].attributes;
    const uv=doc.accessors[attrs.TEXCOORD_0];
    assert.equal(uv.type,'VEC2');
    assert.equal(uv.componentType,5126);
    assert.equal(uv.count,doc.accessors[attrs.POSITION].count);
    const view=doc.bufferViews[uv.bufferView];
    const start=end+8+(view.byteOffset||0)+(uv.byteOffset||0);
    for(let i=0;i<uv.count;i++){
      const offset=start+i*(view.byteStride||8);
      const u=data.readFloatLE(offset),v=data.readFloatLE(offset+4);
      assert.ok(u>=0 && u<=1 && v>=0 && v<=1);
    }
  }
  for(const scan of ['namaqualand_cliff_02','namaqualand_boulder_02']){
    for(const layer of ['diff','nor_gl']){
      const tex=fs.readFileSync(path.join(dir,scan+'_'+layer+'.webp'));
      assert.equal(tex.toString('ascii',8,12),'WEBP');
    }
  }
});

test('south beach switches shingle detail with the active camera and hides it in inset views',()=>{
  const window={};
  vm.runInNewContext(fs.readFileSync(path.join(dir,'../marine_env.js'),'utf8'),{window});
  const env=Object.assign(Object.create(window.MarineEnvironment.prototype),{
    islandFrustum:new T.Frustum(),islandVP:new T.Matrix4(),groves:[],
    shingle:{},footingFull:{},footingLow:{},towerTarget:new T.Vector3(-44,46,6),
    shoreScans:new T.Group()
  });
  const camera=new T.PerspectiveCamera();
  camera.position.set(-42,32,1.6);
  env.selectShoreLOD(camera);
  assert.equal(env.shingle.visible,true);
  assert.equal(env.shingle.geometry,env.footingFull);
  camera.position.set(-42,11,6);
  env.selectShoreLOD(camera);
  assert.equal(env.shingle.geometry,env.footingLow);
  env.selectShoreLOD(camera,true);
  assert.equal(env.shingle.visible,false);
});
