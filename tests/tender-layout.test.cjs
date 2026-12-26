'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path');
const fs=require('node:fs');
const vm=require('node:vm');
const web=path.resolve(__dirname,'../packaging/web');
const T=require(path.join(web,'three.min.js'));
const scope={window:{}};
for(const file of ['tender','outboard','harbor-fleet']) {
  vm.runInNewContext(fs.readFileSync(path.join(web,'coast',file+'.js'),'utf8'),scope);
}
const app=scope.window;

test('refit releases the legacy shell while retaining all three articulated outboards',()=>{
  let mount;
  app.MarineRefit={mount(lib,parent,id,done){
    assert.equal(lib,T);
    assert.equal(id,'tender-refit');
    mount=()=>{const asset=new T.Group();parent.add(asset);done(asset);};
  }};
  const tender=app.createTender(T);
  const members=['Starboard 40','Centre 40','Port 40'];
  assert.ok(tender.group.getObjectByName('Tender fallback'));
  mount();
  assert.equal(tender.group.getObjectByName('Tender fallback'),undefined);
  tender.setPose(.29,.6,.2);
  members.forEach((name,i)=>{
    const motor=tender.group.getObjectByName(name);
    assert.deepEqual(motor.position.toArray(),[-3.25,(i-1)*.655,0]);
    assert.equal(motor.getObjectByName('Steering spindle').rotation.z,.29);
    assert.ok(Math.abs(motor.getObjectByName('Trim hinge').rotation.y-.232)<1e-7);
    assert.ok(motor.getObjectByName('Three blade propeller'));
  });
  const lod=app.createTender(T,{isTexture:true});
  mount();
  assert.equal(lod.group.getObjectByName('Tender fallback'),undefined);
  lod.setPose(-.29,.6,.2);
  assert.equal(lod.group.children[0].levels.length,2);
});

test('the exported Z-up tender shell has a real open companionway',()=>{
  const f=fs.readFileSync(path.join(web,'coast/tender-refit.glb'));
  const jsonEnd=20+f.readUInt32LE(12);
  const schema=JSON.parse(f.toString('utf8',20,jsonEnd));
  const scene=new T.Group();
  function read(id){
    const accessor=schema.accessors[id],view=schema.bufferViews[accessor.bufferView];
    const array={5126:Float32Array,5123:Uint16Array,5125:Uint32Array}[accessor.componentType];
    const size=accessor.type==='VEC3'?3:1;
    return new T.BufferAttribute(new array(f.buffer,f.byteOffset+jsonEnd+8+(view.byteOffset||0)+
      (accessor.byteOffset||0),accessor.count*size),size);
  }
  for(const mesh of schema.meshes) for(const part of mesh.primitives) {
    const geom=new T.BufferGeometry();
    geom.setAttribute('position',read(part.attributes.POSITION));
    geom.setIndex(read(part.indices));
    scene.add(new T.Mesh(geom,new T.MeshBasicMaterial({side:T.DoubleSide})));
  }
  const bb=new T.Box3().setFromObject(scene);
  assert.ok(bb.min.x< -3.25 && bb.max.x>=3.25 && bb.max.y<1.12 && bb.max.y>1.06);
  assert.ok(Math.abs(bb.min.z+.385)<.003 && bb.max.z>2.7);
  scene.updateMatrixWorld();
  for(const y of [-.25,0,.25]) for(const z of [.41,.98,1.51]) {
    const ray=new T.Raycaster(new T.Vector3(-1.38,y,z),new T.Vector3(1,0,0),0,1.11);
    assert.equal(ray.intersectObject(scene,true).length,0);
  }
});

test('slip changes are atomic, respect the propulsion overhang and survive a scene switch',()=>{
  const specs={};
  for(const [key,length,beam] of [
    ['launch',10.8,3.24],['ship',9,2.6],['tender',6.5,2.2],
    ['sailboat',5,1.6],['usv175',1.75,.47],['catamaran',2,1.08]
  ]) specs[key]={couplerOpts:{length,beam}};
  const home=['L1','L2','L3','S1','S2','S3'];
  const site={berths:home.map((id,i)=>({id,length:i<3?12.4:5.2,beam:i<3?4:1.7,quay:17.88,y:i*6}))};
  const fleet=app.createHarborFleet(T,new T.Scene(),site,specs,new Map(),{});
  const swaps=['L3','L2','L1','S3','S1','S2'];
  assert.equal(fleet.arrange(swaps),true);
  assert.equal(fleet.arrange(['L1','L1','L1','S1','S2','S3']),false);
  assert.equal(fleet.arrange(['S1','L2','L3','L1','S2','S3']),false);
  site.berths[0].length=11.5;
  assert.equal(fleet.arrange(home),false);
  site.berths[0].length=12.4;
  for(let i=0;i<2;i++){
    fleet.enter(true);
    const boat={};
    fleet.select('tender',boat);
    assert.equal(site.berth.id,'L1');
    assert.ok(Math.abs(boat.east-(17.88-(12.4+.72)*.5))<.001);
    fleet.enter(false);
  }
  assert.deepEqual(Array.from(fleet.plan(),x=>x.berth),swaps);
  assert.deepEqual(Array.from(fleet.plan(true),x=>x.berth),home);
});
