// Run with node --test tests/waterjet.test.cjs
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const scope = { window: {}, Math };
for (const file of ['wave_dynamics.js', 'coast/launch.js', 'coast/waterjet.js']) {
  const source = fs.readFileSync(path.join(__dirname, '../packaging/web', file), 'utf8');
  vm.runInNewContext(source, scope, { filename: file });
}
const { WaveDynamics: { VesselWaveCoupler, WaveField }, LaunchDrive, createWaterjetControl } = scope.window;
const hull = { length: 10.8, beam: 3.24, mass: 6500, draft: .96, u: 0, heading: 0 };
const flat = new WaveField({ hs: 0 });
const rough = new WaveField({ hs: 1.4, tp: 4.5, dirDeg: 65 });

function create(Base = VesselWaveCoupler, options = {}) {
  const jet = createWaterjetControl();
  const boat = jet.createBoat(Base, { ...hull, ...options });
  return { jet, boat };
}

function run(boat, command, seconds, field = flat, dt = 1 / 60) {
  const count = Math.round(seconds / dt);
  for (let i = 1; i <= count; i++) boat.step(field, i * dt, dt, command);
}

const manual = { waterjet: true, force: 20, rudder: 0, bucket: 0, allowAstern: true };
const close = (a, b, tol = 1e-8) => assert.ok(Math.abs(a - b) < tol, a + ' vs ' + b);

test('actuators travel at bounded rates and reset cleanly between berths', () => {
  const jet = createWaterjetControl();
  const c = { ...manual, rudder: Math.PI, bucket: 2 };
  jet.update(.1, c);
  close(jet.angle, Math.PI / 30);
  close(jet.bucket, .125);
  jet.update(1, c);
  close(jet.angle, Math.PI / 6);
  close(jet.bucket, 1);
  assert.ok(jet.flow > 0 && jet.flow <= 1);
  jet.update(0, manual);
  close(jet.bucket, 1);
  jet.reset();
  for (const key of ['angle', 'bucket', 'flow', 'fx', 'fy', 'n']) assert.equal(jet[key], 0);
});

test('neutral bucket balances longitudinal thrust while a live jet turns the stationary hull', () => {
  for (const Base of [VesselWaveCoupler, LaunchDrive]) {
    const { boat, jet } = create(Base);
    run(boat, { ...manual, bucket: .5 }, 2);
    close(boat.u, 0);
    close(boat.north, 0);
    assert.ok(jet.flow > .5);
    run(boat, { ...manual, bucket: .5, rudder: Math.PI / 6 }, 2);
    close(jet.fx, 0);
    assert.ok(jet.fy < 0 && jet.n > 0 && boat.heading > .04 && boat.v < 0);
    close(jet.n, -jet.fy * hull.length / 2);
  }
});

test('port and starboard are mirror images even in reverse; no residual rudder at zero flow', () => {
  for (const bucket of [0, .5, 1]) {
    const left = create().boat, right = create().boat;
    run(left, { ...manual, bucket, rudder: -.35 }, 4);
    run(right, { ...manual, bucket, rudder: .35 }, 4);
    assert.ok(right.heading > 0);
    close(left.heading, -right.heading);
    close(left.east, -right.east);
    close(left.north, right.north);
  }
  const { boat } = create(LaunchDrive, { u: 6 });
  run(boat, { ...manual, force: 0, rudder: .5 }, 4);
  close(boat.heading, 0);
  close(boat.v, 0);
});

test('full reverse from rest gives no forward kick and old signed throttle keeps its meaning', () => {
  for (const controls of [{ force: 20, bucket: 1 }, { force: -20, bucket: 0 }]) {
    const { boat, jet } = create(VesselWaveCoupler, { heading: Math.PI / 2 });
    for (let i = 1; i <= 150; i++) {
      boat.step(flat, i / 30, 1 / 30, { ...manual, ...controls });
      assert.ok(boat.east <= 0);
    }
    assert.ok(boat.u < -1 && boat.east < -2);
    close(jet.bucket, 1);
    if (controls.force < 0) close(jet.fx, -20 * hull.mass / 30.51, 1e-5);
  }
  const { boat } = create(LaunchDrive, { u: 2 });
  run(boat, { ...manual, allowAstern: false, force: -20 }, 8);
  assert.ok(boat.u >= 0 && boat.u < .001);
  run(boat, { ...manual, allowAstern: false, bucket: 1 }, 4);
  assert.ok(boat.u < -1);
});

test('wave loads remain identical to the original unpowered hull when pump is off', () => {
  const { boat } = create();
  const reference = new VesselWaveCoupler(hull);
  for (let i = 1; i <= 180; i++) {
    const t = i / 30;
    const expected = reference.step(rough, t, 1 / 30, { force: 0, rudder: 0, allowAstern: true });
    const actual = boat.step(rough, t, 1 / 30, { ...manual, force: 0, rudder: .4 });
    assert.deepEqual(actual, expected);
  }
  assert.ok(boat.lastProbes.length === 5 && Math.abs(boat.z) > .001);
});

test('automatic patrol retains the stock LaunchDrive trajectory and animates the nozzle', () => {
  const { boat, jet } = create(LaunchDrive, { u: 6 });
  const reference = new LaunchDrive({ ...hull, u: 6 });
  for (let i = 1; i <= 120; i++) {
    const t = i / 30;
    const { force, rudder } = scope.window.patrolLaunch(reference);
    const command = { force: 3.5 * force, rudder };
    assert.deepEqual(boat.step(rough, t, 1 / 30, command), reference.step(rough, t, 1 / 30, command));
  }
  assert.ok(jet.flow > 0 && Math.abs(jet.angle) > .001);
  close(jet.n, 0);
});

test('chart and escort planar callbacks take priority, update visuals, and apply no second impulse', () => {
  const { boat, jet } = create(LaunchDrive);
  let calls = 0;
  const planar = (b, h) => {
    calls++;
    b.heading += .1 * h;
    b.u = 2.4;
    b.r = b.v = 0;
    b.east += .2 * h;
  };
  run(boat, { ...manual, force: 0, bucket: 1, planar }, 3);
  assert.equal(calls, 180);
  close(boat.east, .6);
  close(boat.heading, .3);
  close(boat.u, 2.4);
  close(jet.bucket, 0);
  assert.ok(jet.flow > .1 && jet.angle > .1);
  close(jet.fx, 0);
});
