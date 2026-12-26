'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
global.window=global;
const T=require('../packaging/web/three.min.js');
require('../packaging/web/coast/light-station.js');

test('Beach walkway contacts match the actual timber boards on both landings and all 26 steps',()=>{
  const env={coast:new T.Group(),islands:[{x:-44,y:46,lighthouse:true}]};
  const s=createLightStation(T,env);
  env.coast.updateMatrixWorld(true);
  const steps=env.coast.getObjectByName('South beach • light station steps');
  const ray=new T.Raycaster(new T.Vector3(),new T.Vector3(0,0,-1));
  const samples=[32.17,32.31,39.58,40.10];
  for(let i=0;i<26;i++)for(const f of [.25,.75])samples.push(32.38+(i+f)*.274);
  for(const y of samples){
    ray.ray.origin.set(-42,y,8);
    const contact=ray.intersectObject(steps,true)[0];
    assert.ok(contact&&Math.abs(contact.point.z-s.stairHeight(-42,y))<1e-5,'board at '+y);
    assert.equal(s.rail(-42,y),false);
  }
});

function tower(t){
  global.document={createElement:()=>({getContext:()=>({fillRect(){},fillText(){}})})};
  t.after(()=>delete global.document);
  const env={coast:new T.Group(),islands:[{x:-44,y:46,lighthouse:true}]};
  const s=createLightStation(T,env);
  env.keeperShell=new T.Group();
  const camera=new T.PerspectiveCamera(58,1.6,.18,3000);
  camera.up.set(0,0,1);
  s.enter('tower',camera);
  const pos={};
  const walk=(dt=1/30,forward=1)=>s.update(dt,0,forward,0,false,pos);
  walk(0,0);
  return {s,walk,pos,camera,env};
}

test('Looking up the flight stays ahead of the walker, clear of the centre post',t=>{
  const {s,walk,camera,pos,env}=tower(t);
  const centre=env.coast.getObjectByName('Lantern access • spiral stair').getWorldPosition(new T.Vector3());
  for(let i=0;i<550;i++){
    const dir=camera.getWorldDirection(new T.Vector3()); dir.z=0;dir.normalize();
    const tangent=new T.Vector3(centre.y-pos.y,pos.x-centre.x,0).normalize();
    assert.ok(dir.dot(tangent)>.82);
    const z=pos.z;
    walk();
    assert.ok(pos.z>z&&pos.z-z<.03);
  }
  assert.equal(s.zone,'tower');
});

test('The turn out onto the gallery has a continuous floor, heading and eye height',t=>{
  const {s,walk,camera,pos}=tower(t);
  for(let i=0;i<355;i++)walk(.05);
  assert.equal(s.zone,'tower');
  for(let i=0;i<60;i++){
    const last=camera.position.clone(),dir=camera.getWorldDirection(new T.Vector3());
    const z=pos.z;
    walk(.05);
    assert.ok(pos.z>=z);
    assert.ok(last.distanceTo(camera.position)<.09);
    assert.ok(dir.angleTo(camera.getWorldDirection(new T.Vector3()))<.155);
  }
  assert.equal(s.zone,'balcony');
  const landing=camera.position.clone();
  walk(.05);
  assert.ok(landing.distanceTo(camera.position)<1e-6,'holding W must stop at the threshold');
});

test('Stepping back down retraces the flight, including at variable frame times',t=>{
  const {s,walk,pos,camera}=tower(t);
  const base={...pos};
  const delta=[.017,.044,.031,.05,.024];
  for(let i=0;i<300;i++)walk(delta[i%5]);
  for(let i=299;i>=0;i--)walk(delta[i%5],-1);
  assert.ok(Math.hypot(pos.x-base.x,pos.y-base.y,pos.z-base.z)<1e-6);
  s.climb();
  walk(0,0);
  assert.equal(s.zone,'balcony');
  assert.equal(s.door(s.leave()),'tower');
  assert.equal(camera.near,.18);
});
