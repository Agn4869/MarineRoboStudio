'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path');
const fs=require('node:fs');
const vm=require('node:vm');
const base=path.join(__dirname,'../packaging/web');
const T=require(path.join(base,'three.min.js'));
const readouts=[];
const ink=new Proxy({fillText:s=>readouts.push(s)},{get:(o,k)=>o[k]??(()=>{})});
const context={window:{},document:{createElement:()=>({getContext:()=>ink})}};
for(const module of ['vessel-finish','wheelhouse']){
  vm.runInNewContext(fs.readFileSync(path.join(base,'coast',module+'.js'),'utf8'),context);
}
const {build,stripCoachroof}=context.window.MarineBridge;

for(const key of ['ship','launch','tender']){
  test(key+' bridge keeps the helm, controls and G1 inside its actual hull',()=>{
    const hull=new T.Group(),{cfg,bridge,update}=build(T,hull,key);
    const {x,y,floor,head,w,scale,aft,stern}=cfg;
    assert.ok(x>aft && aft>stern && Math.abs(y)+scale*.19<w);
    assert.ok(floor+1.34*scale<head);
    const wheel=bridge.getObjectByName('Helm'),throttle=bridge.getObjectByName('Throttle');
    assert.ok(wheel.position.distanceTo(new T.Vector3(x+.32*scale,y,floor+.941*scale))<.001);
    readouts.length=0;
    update(2,{east:0,north:11,heading:Math.PI/2,u:2,v:0},.4,true,30);
    assert.ok(readouts.includes('090°')&&readouts.includes('3.9'));
    assert.ok(wheel.rotation.x>.7 && throttle.rotation.y>.5);
    // A second translation of the steering shaft used to float it above the roof.
    const bounds=new T.Box3().setFromObject(throttle);
    assert.ok(bounds.max.z<floor+1.1*scale && bounds.min.z>floor+.6*scale);
    hull.updateMatrixWorld(true);
    const ray=new T.Raycaster(new T.Vector3(aft-.6,0,floor+.7),new T.Vector3(1,0,0),0,.93);
    assert.equal(ray.intersectObject(bridge,true).length,0,'clear centre passage');
    bridge.traverse(node=>{
      if(node.isMesh)assert.ok(node.geometry.attributes.position.array.every(Number.isFinite));
    });
  });
}

test('strip only the old opaque bridge from a mixed OBJ material',()=>{
  const hull=new T.Group(), geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute([0,0,0,1,0,0,0,1,0,0,0,1,1,0,1,0,1,1],3));
  hull.add(new T.Mesh(geometry));
  stripCoachroof(hull);
  assert.deepEqual(Array.from(geometry.index.array),[0,1,2]);
});
