'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
global.window = global;
const T = require('../packaging/web/three.min.js');
require('../packaging/web/coast/light-station.js');

function fixture(){
  const env = {islands:[{x:-44,y:46,lighthouse:true}], coast:new T.Group()};
  const station = createLightStation(T,env);
  return {station,env};
}

test('South beach stairs have a continuous clear centre and two rails',()=>{
  const {station:s} = fixture();
  const {x,y} = s.beach;
  assert.equal(s.nearIsland(x,y),true);
  assert.equal(s.nearIsland(24,-38),false);
  assert.equal(s.stairHeight(x,y),null);
  const heights = new Set();
  for(let j=0;j<=720;j++){
    const n=32.32+j*.01;
    assert.equal(s.rail(x,n),false);
    heights.add(s.stairHeight(x,n));
  }
  assert.equal(heights.size,27); // first landing plus 26 treads
  assert.ok(!heights.has(null));
  const z=[...heights];
  assert.ok(z.every((h,i)=>!i || h>z[i-1] && h-z[i-1]<.19));
  for(const side of [-1,1])assert.ok(s.rail(x+side*.75,36));
  assert.equal(s.stairHeight(x+1,36),null);
});

test('Separate entrances require the exterior to load and the captain to stand on the porch',()=>{
  const {station:s,env}=fixture();
  const cottage={x:-42,y:43.88,z:5.73}, tower={x:-45.51,y:42.47,z:5.68};
  assert.equal(s.door(cottage),null);
  env.keeperShell=new T.Group();
  assert.equal(s.door(cottage),'house');
  assert.equal(s.door(tower),'tower');
  assert.equal(s.door({...tower,z:.62}),null);
  assert.equal(s.door({...cottage,y:47.8}),null);
  assert.equal(s.door({x:-43.6,y:43.3,z:5.72}),null);
});

test('Climb, descend, walk on the gallery and restore the outside camera',t=>{
  // Only the four printed floor numbers need a 2D context inside the tower.
  const canvas={getContext:()=>({fillText(){},fillRect(){}})};
  global.document={createElement:()=>canvas};
  t.after(()=>delete global.document);
  const {station:s,env}=fixture();
  env.keeperShell=new T.Group();
  const camera=new T.PerspectiveCamera(58,1.6,.17,3000);
  camera.zoom=1.06;
  const pos={};
  const walk=(f,r=0)=>s.update(.05,0,f,r,false,pos);
  s.enter('tower',camera);
  assert.equal(env.keeperShell.visible,false);
  walk(0);
  const base=pos.z;
  for(let i=0;i<20;i++)walk(1);
  assert.ok(pos.z>base+.5);
  for(let i=0;i<25;i++)walk(-1);
  assert.equal(pos.z,base);
  for(let i=0;i<400;i++)walk(1);
  assert.equal(s.zone,'balcony');
  assert.equal(env.keeperShell.visible,true);
  assert.ok(pos.z>17.9);
  const x=pos.x;
  for(let i=0;i<20;i++)walk(0,1);
  assert.ok(Math.abs(pos.x-x)>.5);
  assert.equal(s.door(s.leave()),'tower');
  assert.equal(camera.near,.17);
  assert.equal(camera.zoom,1.06);
  assert.equal(s.zone,'');
  assert.equal(s.leave(),null);
});
