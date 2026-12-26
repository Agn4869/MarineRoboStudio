// node --test tests/outboard.test.cjs
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const scope = { window: {}, Math };
for (const file of ['wave_dynamics.js', 'marine_env.js', 'coast/formation.js', 'coast/outboard-drive.js']) {
  const source = fs.readFileSync(path.join(__dirname, '../packaging/web', file), 'utf8');
  vm.runInNewContext(source, scope, { filename: file });
}
const { createOutboardDrive, MarineEnvironment, EscortFormation, WaveDynamics } = scope.window;
const { VesselWaveCoupler: Boat, WaveField } = WaveDynamics;
const hull = { length: 6.5, beam: 2.20, draft: .385, mass: 1650, u: 0, heading: 0 };
const flat = new WaveField({ hs: 0 });
const rough = new WaveField({ hs: 1.4, tp: 4.5, dirDeg: 65 });
const manual = { outboard: true, force: 20, rudder: 0 };

function create(options = {}) {
  const drive = createOutboardDrive();
  return { drive, boat: drive.createBoat(Boat, { ...hull, ...options }) };
}
function run(boat, command, seconds, water = flat) {
  for (let i = 1; i <= Math.round(seconds * 30); i++) boat.step(water, i / 30, 1 / 30, command);
}
function close(x, y, epsilon = 1e-8) {
  assert.ok(Math.abs(x - y) < epsilon, x + ' vs ' + y);
}

test('signed manual throttle drives the propeller and hull, with or without berth mode', () => {
  for (const allowAstern of [true, false]) for (const force of [45, -20]) {
    const { drive, boat } = create({ heading: Math.PI / 2 });
    run(boat, { ...manual, force, allowAstern }, 4);
    const sign = Math.sign(force);
    assert.equal(drive.gear, sign);
    assert.ok(drive.rpm * sign > 0 && drive.propAngle * sign > 0);
    assert.ok(drive.flow > 0 && drive.flow <= 1);
    assert.ok(boat.u * sign > 1 && boat.east * sign > 2);
    close(boat.north, 0);
    assert.equal(drive.shaftThrust.length, 3);
    for (const each of drive.shaftThrust) close(each, force * 1100 / 30.51, .002);
    close(drive.fx, drive.shaftThrust.reduce((a, b) => a + b), .001);
    close(drive.n, 0);
  }
});

test('steering is rate limited, mirrored and reverses its yaw moment in sternway', () => {
  for (const force of [20, -20]) {
    const left = create(), right = create();
    run(left.boat, { ...manual, force, rudder: -.4 }, 4);
    run(right.boat, { ...manual, force, rudder: .4 }, 4);
    assert.ok(right.boat.heading * force > 0);
    close(left.boat.heading, -right.boat.heading);
    close(left.boat.east, -right.boat.east);
    close(right.drive.n, -3.416 * right.drive.fy);
    close(right.drive.fy, -Math.tan(.4) * right.drive.fx);
  }
  const { boat, drive } = create();
  const command = { ...manual, rudder: 1 };
  run(boat, command, .1);
  close(drive.angle, Math.PI / 30);
  run(boat, command, 1);
  close(drive.angle, Math.PI / 6);
});

test('neutral opens the clutch and a forward/reverse shift passes through neutral', () => {
  const { drive, boat } = create();
  run(boat, manual, 2);
  const rpm = drive.rpm;
  const reverse = { ...manual, force: -20 };
  run(boat, reverse, .1);
  assert.equal(drive.gear, 0);
  assert.ok(drive.rpm > 0 && drive.rpm < rpm);
  close(drive.fx, 0);
  run(boat, reverse, 5);
  assert.ok(boat.u < 0 && drive.rpm < 0);
  run(boat, { ...manual, force: 0, rudder: .5 }, 2);
  assert.equal(drive.rpm, 0);
  close(drive.flow, 0);
  close(drive.n, 0);
  close(boat.heading, 0);
  drive.createBoat(Boat, hull);
  close(drive.propAngle, 0);
  close(drive.angle, 0);
});

test('lifting the propeller clear of the water removes thrust but preserves wave dynamics', () => {
  const { drive, boat } = create();
  const reference = new Boat(hull);
  for (let i = 1; i <= 120; i++) {
    const expected = reference.step(rough, i / 30, 1 / 30, { force: 0, rudder: 0, allowAstern: true });
    const pose = boat.step(rough, i / 30, 1 / 30, { ...manual, tilt01: 1, rudder: .5 });
    assert.deepEqual(pose, expected);
  }
  close(drive.flow, 0);
  close(drive.immersion, 0);
  run(boat, { ...manual, tilt01: .4 }, 1);
  assert.ok(drive.immersion > 0 && drive.immersion < 1);
});

test('automatic surface patrol and stern-first berth departure retain the base MMG trajectory', () => {
  for (const harborMode of [false, true]) {
    const env = Object.assign(Object.create(MarineEnvironment.prototype), {
      harborMode, patrolIdx: 0, patrolLoop: [[20, 25], [-5, 22]], reefs: [], islands: [],
      station: { berth: { y: 0, beam: 6, id: 'L1' } }
    });
    const opts = { ...hull, east: 12, heading: harborMode ? Math.PI / 2 : 0 };
    const reference = new Boat(opts);
    const { drive, boat } = create(opts);
    for (let i = 1; i <= 120; i++) {
      const cmd = { ...env.computeAutopilot('auto', boat, false), allowAstern: harborMode };
      const expected = reference.step(rough, i / 30, 1 / 30, cmd);
      assert.deepEqual(boat.step(rough, i / 30, 1 / 30, cmd), expected);
    }
    assert.ok(harborMode ? drive.rpm < 0 : drive.rpm > 0);
    assert.ok(drive.flow > 0);
  }
});

test('chart pose overrides manual thrust and animates steering across the heading wrap', () => {
  const { drive, boat } = create({ heading: Math.PI - .001 });
  let count = 0;
  const planar = (b, h) => {
    b.east += 2 * h;
    b.u = 2;
    b.heading = -Math.PI + (++count) * .005;
  };
  run(boat, { ...manual, force: -20, planar }, 2);
  assert.equal(count, 60);
  close(boat.east, 4);
  close(boat.u, 2);
  assert.ok(drive.propAngle > 0 && drive.angle > 0);
  close(drive.fx, 0);
});

test('the 6.5 m lead and both 175s follow their assigned stations through a turn', () => {
  const { drive, boat } = create();
  const wing = { length: 1.75, beam: .47, draft: .224, mass: 30.51 };
  const formation = new EscortFormation([boat, new Boat(wing), new Boat(wing)]);
  for (let i = 1; i <= 660; i++) {
    for (const m of formation.members) m.boat.step(rough, i / 30, 1 / 30, m.command);
  }
  assert.ok(formation.settled);
  assert.ok(drive.angle < 0 && drive.propAngle > 0);
  close(drive.fx, 0);
});


test('the two wing units see different inflow in a high-speed turn', () => {
  const { drive, boat } = create();
  boat.u = 14;
  boat.r = 0.4;
  drive.gear = 1;
  drive.rpm = 2600;
  drive.forces(boat);
  assert.ok(drive.shaftThrust[0] < drive.shaftThrust[1]);
  assert.ok(drive.shaftThrust[1] < drive.shaftThrust[2]);
  assert.ok(drive.n < 0);
});
