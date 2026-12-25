'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
global.window = global;
require('../packaging/web/wave_dynamics.js');
require('../packaging/web/coast/survey-dynamics.js');
const { coriolis, propeller, foil } = SurveyDynamics.physics;
const ambient = new WaveDynamics.WaveField({ hs: 0, tp: 4.5, dirDeg: 65 });
function cruise(b, cmd, seconds, dt = 1 / 30, field = ambient) {
  for (let i = 1; i <= Math.round(seconds / dt); i++) b.step(field, i * dt, dt, cmd);
  return b;
}
function near(x, y, tolerance = 1e-8) {
  assert.ok(Math.abs(x - y) < tolerance, `${x} vs ${y}`);
}
test('added inertia is positive and Coriolis forces do no work', () => {
  const b = new SurveyDynamics();
  assert.ok(b.M.every((m, i) => m > (i < 3 ? b.mass : b.inertia[i - 3])));
  const nu = [1.41, -0.17, 0.25, 0.4, -0.8, 0.26];
  near(
    coriolis(b.M, nu).reduce((a, c, i) => a + c * nu[i], 0),
    0
  );
});
test('advance reduces thrust, reverse reverses shaft torque, lift falls beyond stall', () => {
  assert.ok(propeller(900, 1.1).thrust < propeller(900, 0).thrust);
  const reverse = propeller(-900, 0);
  assert.ok(reverse.torque < 0 && reverse.thrust < 0);
  const stalled = foil(1, 0, 0.5, 0.054);
  assert.ok(stalled.stalled && stalled.drag > 0 && stalled.lift < foil(1, 0, 0.27, 0.054).lift);
  const b = cruise(new SurveyDynamics(), { rpm: 5000, rudder: 1 }, 0.01, 0.01);
  assert.ok(b.rpm <= 13.5 && b.rudder > 0 && b.rudder <= 0.013);
  cruise(b, { rpm: 5000, rudder: 1 }, 2);
  assert.ok(b.rpm <= b.maxRPM && b.rpm > 1190 && b.rudder <= Math.PI / 6);
  near(b.loads.thrust[3], -b.prop.torque);
});
test('unpowered fins do not dive or yaw in still water', () => {
  const b = cruise(new SurveyDynamics(), { targetDepth: 5, rudder: 0.5, rpm: 0 }, 10);
  near(b.z, -2.2);
  near(b.heading, 0);
  near(b.north, 0);
  near(b.east, 0);
  near(b.u, 0);
});
test('a current step preserves momentum, then gradually advects the unpowered body', () => {
  const cmd = { currentN: 0.2 };
  const b = cruise(new SurveyDynamics(), cmd, 0.01, 0.01);
  assert.ok(b.groundN > 0 && b.groundN < 0.002);
  cruise(b, cmd, 45);
  assert.ok(b.north > 5 && b.north < 9);
  near(b.groundN, 0.2, 0.01);
  near(b.z, -2.2);
});
test('heading, surge and depth converge with a normalised attitude at 20 and 60 Hz', () => {
  for (const dt of [0.05, 1 / 60]) {
    const b = cruise(new SurveyDynamics(), { heading: Math.PI / 2, targetSpeed: 1.25, targetDepth: 5 }, 38, dt);
    near(b.z, -5, 0.1);
    near(b.u, 1.25, 0.035);
    near(b.heading, Math.PI / 2, 0.035);
    near(Math.hypot(...b.quat), 1);
  }
});
test('a pipe crossing is detected between path vertices, independently of bed contact', () => {
  const bottom = new SurveyBottom({
    seabedZ: () => -7,
    route: {
      points: [
        { x: -10, y: 0, z: -6.4 },
        { x: 10, y: 0, z: -6.4 }
      ]
    }
  });
  const b = new SurveyDynamics({ depth: 6.3 });
  assert.equal(bottom.at(0, 0).type, '管道');
  assert.ok(bottom.depth(b, 7, null) < 5);
  b.nu[2] = 0.6;
  b.resolveContact(bottom);
  assert.equal(b.contact, '管道');
  near(b.z, -5.82);
  // Check point velocity at the contact patch, including pitch about the CG.
  assert.ok(b.nu[2] + 0.18 * b.length * b.nu[4] <= 1e-8);
  b.north = 4;
  b.z = -7;
  b.resolveContact(bottom);
  assert.equal(b.contact, '海床');
  near(b.z, -6.7);
});
test('changing between calm and rough seas leaves the state finite and responsive', () => {
  const field = new WaveDynamics.WaveField({ hs: 0.55, tp: 4.5, dirDeg: 65 });
  const b = new SurveyDynamics({ depth: 4 });
  for (let i = 0; i < 600; i++) {
    if (!(i % 30)) field.configure(i % 60 ? 0 : 1.4, 4.5, 65);
    b.step(field, i / 30, 1 / 30, { heading: 0, targetSpeed: 1.2, targetDepth: 4 });
    assert.ok([...b.nu, ...b.quat, b.z].every(Number.isFinite));
  }
  assert.ok(b.north > 15);
  near(b.z, -4, 0.45);
});
