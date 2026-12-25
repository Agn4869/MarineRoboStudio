'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
global.window = global;
require('../packaging/web/coast/pier-crane.js');

function setup() {
  const cargo = [[28.5,-34.3,1.27],[28.48,-32.86,1.14],[27,-34.41,.88],[27,-32.86,.79]];
  return { ...createHoistDrive(cargo), cargo };
}

function check(m) {
  const d = m.state;
  assert.ok(m.legal(d), 'hook within the apron');
  for (const box of m.boxes) {
    assert.deepEqual(m.cargo[box.i], [box.x, box.y, box.h], 'captain collision follows the pallet');
    assert.ok(box.z >= 1.82);
    if (d.load && d.load !== box && Math.abs(d.x-box.x)<1.27 && Math.abs(d.y-box.y)<1.22) {
      assert.ok(d.load.z > box.z+box.h+.28, 'clear top lifting eyes');
    }
  }
}

function move(m, index, dt=1/60) {
  assert.ok(m.aim(index));
  for (let i=0; m.state.job && i<10/dt; i++) {
    m.tick(dt);
    check(m);
  }
  assert.equal(m.state.job, null, 'assisted move completes');
}

test('four pier crates can be relocated across the stack at different frame rates', () => {
  for (const fps of [24,60,120]) {
    const m = setup();
    for (const [box, bay] of [[0,4],[1,5],[2,0],[3,1],[0,3]]) {
      move(m, box, 1/fps);
      assert.equal(m.state.load, m.boxes[box]);
      move(m, bay, 1/fps);
      assert.equal(m.state.load, null);
      const p = m.slots[bay], b = m.boxes[box];
      assert.ok(Math.hypot(b.x-p.x,b.y-p.y)<1e-6);
      assert.ok(Math.abs(b.z-1.82)<1e-6);
    }
    assert.equal(m.state.placed, 5);
  }
});

test('brake holds a suspended crate, refuses an occupied bay and ignores returns in tally', () => {
  const m = setup();
  move(m, 0);
  assert.equal(m.aim(1), false);
  assert.equal(m.aim(4), true);
  for(let i=0; i<35; i++)m.tick(1/60);
  m.action();
  assert.equal(m.state.job, null);
  const held = {...m.boxes[0]};
  for(let i=0; i<60; i++)m.tick(1/60);
  assert.deepEqual(m.boxes[0], held);
  move(m, 0);
  assert.equal(m.state.load, null);
  assert.equal(m.state.placed, 0);
});

test('manual slew, extension and lowering respect the apron and occupied pallet', () => {
  const m = setup();
  move(m, 0);
  for(let i=0; i<40; i++)m.tick(1/60,1,-.9);
  assert.ok(Math.hypot(m.state.x-m.boxes[1].x,m.state.y-m.boxes[1].y)<.55);
  for(let i=0; i<200; i++){ m.tick(1/60,0,0,-1); check(m); }
  assert.equal(m.action(),false);
  for (const dir of [1,-1]) {
    for(let i=0; i<380; i++){ m.tick(1/60,dir,dir); check(m); }
  }
  move(m,5);
  assert.equal(m.state.placed,1);
});
