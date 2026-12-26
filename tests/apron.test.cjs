'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
global.window = global;
require('../packaging/web/coast/pier-crane.js');
require('../packaging/web/coast/shore-walk.js');
const cargo=[[28.5,-34.3,1.27],[28.48,-32.86,1.14],[27,-34.41,.88],[27,-32.86,.79]];
const machine=createHoistDrive(cargo);
const shore=createShoreWalk({env:{islands:[],reefs:[],islandSurfaces:[]},site:{crane:machine,cargo,footprints:[]}});
test('captain capsule follows the gantry ladder through a quarter turn',()=>{
  machine.state.yaw=0;
  assert.ok(shore.blocked(24.37-1.11,-31.7-.85));
  machine.state.yaw=Math.PI/2;
  assert.ok(!shore.blocked(24.37-1.11,-31.7-.85));
  assert.ok(shore.blocked(24.37+.85,-31.7-1.11));
  const b=machine.boxes[0];
  assert.ok(shore.blocked(b.x,b.y));
  b.z=4.05;
  assert.ok(!shore.blocked(b.x,b.y));
  assert.ok(shore.cameraBarrier(b.x,b.y,4.33));
});
test('pier stairs and rescue gaps stay clear but the rail posts and lamps have solid clearance',()=>{
  for(const y of [-35.2,-46.14]){
    assert.ok(!shore.blocked(21.4,y));
    assert.ok(shore.blocked(21.4,y+.95));
  }
  for(const s of [-1,1]){
    assert.ok(!shore.blocked(21.845,-38+11.74*s));
    assert.ok(shore.blocked(21.845,-38+10.53*s));
    assert.ok(shore.blocked(29.54,-38+8.65*s));
  }
  for(let x=30;x<43;x+=.1)assert.ok(!shore.blocked(x,-38));
});
