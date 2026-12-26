'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const base = path.join(__dirname, '../packaging/web');
const T = require(path.join(base, 'three.min.js'));
const context = { window: {}, Math };
for (const file of ['wave_dynamics.js', 'coast/jet-wash.js'])
  vm.runInNewContext(fs.readFileSync(path.join(base, file), 'utf8'), context);
const { createJetWash, WaveDynamics: { WaveField } } = context.window;

test('jet wash matches full wave samples through sea changes, reversing and stopping', () => {
  const field = new WaveField(), pivot = new T.Group();
  function build(waves) {
    const scene = new T.Scene();
    const wash = createJetWash(T, scene, waves);
    return { wash, mesh: scene.children[0] };
  }
  const fast = build(field);
  // A custom sampler must keep its own implementation, even with a spectrum.
  let samples = 0;
  const custom = Object.create(field);
  custom.sample = (x, y, t) => { samples++; return field.sample(x, y, t); };
  const full = build(custom);
  for (let frame = 0; frame < 212; frame++) {
    if (frame === 47) field.configure(0, 4, 80);
    if (frame === 81) field.configure(2, 3.8, -60);
    const t = frame / 30, turn = Math.sin(t);
    pivot.position.set(t * 5, turn, .2 * Math.cos(t));
    pivot.rotation.set(.01, .05 * turn, .32 * turn, 'ZYX');
    for (const { wash } of [fast, full])
      wash.update(pivot, 1, .35 * turn, frame < 60 ? 0 : frame < 110 ? .5 : 1,
        frame < 159 ? 1 : 0, t, 1 / 30);
    const a = fast.mesh.geometry, b = full.mesh.geometry;
    assert.equal(a.instanceCount, b.instanceCount);
    assert.equal(fast.mesh.visible, full.mesh.visible);
    for (const name of ['parcel', 'slope', 'plume']) {
      const n = a.instanceCount * a.attributes[name].itemSize;
      assert.deepEqual(a.attributes[name].array.subarray(0, n), b.attributes[name].array.subarray(0, n));
    }
  }
  assert.ok(samples > 0);
  assert.equal(fast.mesh.visible, false);
});
