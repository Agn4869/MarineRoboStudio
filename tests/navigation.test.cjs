'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
global.window = global;
const T = require('../packaging/web/three.min.js');
require('../packaging/web/wave_dynamics.js');
require('../packaging/web/sensor_suite.js');
require('../packaging/web/coast/survey-dynamics.js');
require('../packaging/web/coast/navigation-guard.js');
require('../packaging/web/coast/equipment.js');
test('a tangent return outside the patrol circle does not disrupt the planned turn', () => {
  const { env, guard, sensor, b } = setup();
  // Northbound on the east edge of a counterclockwise circular patrol.
  b.east = 18;
  b.u = 6;
  b.length = 10.8;
  b.beam = 3.24;
  const orbit = { east: 0, north: 0, radius: 18 };
  env.reefs.push({ x: 18, y: 23, r: 2, topZ: 1 });
  guard.scan(b, false, 0, 0, 0, orbit);
  assert.equal(sensor.ranges[0], 21);
  assert.equal(guard.alert, null);
  env.reefs.push({ x: 0, y: 18, r: 2, topZ: 1 });
  guard.scan(b, false, 0.1, 0, 0, orbit);
  assert.ok(guard.alert && guard.alert.gap > 0);
});

test('Newton has opposed jaws and X500 uses two pairs of counter-rotating propellers', async () => {
  const load = createEquipment(T, async (name) => {
    const part = new T.Group();
    part.name = name;
    return part;
  });
  const rov = await load('newton');
  const jaws = rov.group.children.filter((part) => part.name === 'jaw');
  assert.equal(jaws.length, 2);
  rov.adjust(0);
  const closed = jaws[0].rotation.z;
  rov.adjust(1);
  assert.notEqual(jaws[0].rotation.z, closed);
  assert.equal(jaws[0].rotation.z, -jaws[1].rotation.z);
  const drone = await load('x500');
  drone.update(0.1);
  const blades = drone.group.children.filter((part) => part.name.startsWith('prop'));
  assert.equal(blades.length, 4);
  assert.equal(blades.filter((part) => part.rotation.z > 0).length, 2);
  assert.equal(blades.filter((part) => part.rotation.z < 0).length, 2);
});

function setup() {
  const env = { reefs: [], buoys: [], islands: [], seabedZ: () => -8, station: { piles: [], footprints: [] } };
  const sensor = new SensorSuite(new T.Scene(), T, env);
  const guard = new NavigationGuard(env, sensor);
  const b = { east: 0, north: 0, heading: 0, u: 2, v: 0, r: 0, z: 0, length: 2, beam: 0.6 };
  return { env, sensor, guard, b };
}
test('radar works with overlay off, turns clear of reef and leaves manual steering alone', () => {
  const { env, sensor, guard, b } = setup();
  env.reefs.push({ x: 0, y: 7, r: 1, topZ: 0.72 });
  sensor.enabled = false;
  guard.scan(b, false, 0);
  assert.equal(sensor.ranges[0], 6);
  assert.equal(guard.alert.gap, 5);
  const cmd = { force: 24, rudder: 0 };
  guard.advise(b, cmd, false, 0);
  assert.deepEqual(cmd, { force: 24, rudder: 0 });
  guard.advise(b, cmd, true, 0);
  assert.ok(cmd.force < 24 && Math.abs(cmd.rudder) > 0.2);
  env.reefs = [];
  guard.scan(b, false, 2);
  assert.equal(guard.alert, null);
});
test('radar and sonar respect dock overhangs, underwater supports and stern clearance', () => {
  const { env, sensor, guard, b } = setup();
  env.station.footprints.push({ x: 0, y: -4, w: 3, d: 0.5 });
  env.station.piles.push({ x: 0, y: -5, r: 0.25 });
  b.u = -1;
  guard.scan(b, false, 0, 0.5);
  assert.ok(Math.abs(guard.alert.gap - 2) < 1e-5);
  assert.ok(guard.alert.reverse);
  b.z = -2;
  guard.scan(b, true, 1);
  assert.equal(sensor.ranges[90], 4.75);
  b.z = 0;
  b.north = -1.9;
  const prev = { ...b };
  b.north = -2.03;
  assert.ok(guard.constrain(b, {}, prev, false, 0.5, 2));
  assert.equal(b.north, prev.north);
  assert.equal(b.u, 0);
  b.north = -1.8;
  assert.equal(guard.constrain(b, {}, prev, false, 0.5, 2.1), false);
});
for (const range of [7, 16])
  test(`MMG approach at ${range} m brakes or turns before hull protection`, () => {
    const { env, guard } = setup();
    env.reefs.push({ x: 0, y: range, r: 1, topZ: 0.75 });
    const b = new WaveDynamics.VesselWaveCoupler({ mass: 30.51, length: 1.75, beam: 0.47, draft: 0.224 });
    Object.assign(b, { u: 2, east: 0, north: 0, heading: 0 });
    const waves = new WaveDynamics.WaveField({ hs: 0 });
    for (let i = 0; i < 360; i++) {
      const t = i / 30,
        cmd = { force: 16, rudder: 0 };
      guard.scan(b, false, t);
      guard.advise(b, cmd, true, t);
      const old = { ...b };
      const p = b.step(waves, t, 1 / 30, cmd);
      assert.ok(!guard.constrain(b, p, old, false, 0, t));
    }
    if (range === 16) assert.ok(b.north > 16);
    else {
      assert.ok(b.north < 5);
      assert.ok(Math.abs(b.u) < 0.05);
    }
  });
test('X500 orbits the lighthouse and responds to manual altitude and speed commands', () => {
  const air = new X500Flight();
  for (let i = 0; i < 3000; i++) {
    air.step(null, i / 30, 1 / 30, { autoFlight: true, altitude: 14 });
    assert.ok(Math.abs(Math.hypot(air.east + 44, air.north - 46) - 28) < 3.5);
  }
  assert.ok(Math.abs(air.z - 14) < 0.02);
  for (let i = 0; i < 180; i++)
    air.step(null, i / 30, 1 / 30, { autoFlight: false, altitude: 7, force: 0, rudder: 0 });
  assert.ok(air.u < 0.01 && Math.abs(air.z - 7) < 0.02);
});
