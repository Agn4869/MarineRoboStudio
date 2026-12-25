// node --test tests/encounter.test.cjs
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const scope = { window: {}, Math };
for (const name of ['wave_dynamics.js', 'coast/encounter.js']) {
  const src = fs.readFileSync(path.join(__dirname, '../packaging/web', name), 'utf8');
  vm.runInNewContext(src, scope, { filename: name });
}
const { OtterEncounter, WaveDynamics: { WaveField, VesselWaveCoupler } } = scope.window;
const spec = { length: 2, beam: 1.08, mass: 62, draft: .23 };

// Measure the full interval between samples, not just the frame endpoints.
// The circumscribed discs cover all headings of the rectangular hull footprints.
function separation(a, b, p, q) {
  const dx = p[0] - q[0], dy = p[1] - q[1];
  const sx = a.east - b.east - dx, sy = a.north - b.north - dy;
  const t = Math.max(0, Math.min(1, -(dx * sx + dy * sy) / (sx * sx + sy * sy || 1)));
  return Math.hypot(dx + t * sx, dy + t * sy);
}

function run(context, hs, steps, disturbance = 0) {
  const boats = Array.from({ length: 20 }, () => new VesselWaveCoupler(spec));
  const water = new WaveField({ hs, tp: 4.5, dirDeg: 65 });
  const team = new OtterEncounter(boats);
  assert.equal(new Set(team.members.map(m => m.id)).size, 20);
  for (const m of team.members) {
    assert.ok(Math.hypot(m.target[0] - m.boat.east, m.target[1] - m.boat.north) > 89);
    m.boat.east += disturbance * Math.sin(m.i * 55.33);
    m.boat.north += disturbance * Math.cos(m.i * 21.7);
  }
  let elapsed = 0, min = Infinity, peak = 0, heave = 0, tick = 0;
  while (team.arrived < 20 && elapsed < 75) {
    const h = steps[tick++ % steps.length];
    const before = boats.map(b => [b.east, b.north]);
    elapsed += h;
    let current = Infinity;
    for (const m of team.members) {
      const b = m.boat;
      const pose = b.step(water, elapsed, h, m.command);
      assert.ok([pose.z, pose.pitch, pose.roll, pose.yaw].every(Number.isFinite));
      heave = Math.max(heave, Math.abs(pose.z));
      assert.ok(Math.abs(b.east + 145) <= 50 && Math.abs(b.north) <= 50);
      const [x, y] = before[m.i];
      assert.ok(Math.hypot(x - b.east, y - b.north) <= 2 * h + 1e-8, 'position jump');
      for (let j = 0; j < m.i; j++) {
        const other = boats[j];
        min = Math.min(min, separation(b, other, before[m.i], before[j]));
        current = Math.min(current, Math.hypot(b.east - other.east, b.north - other.north));
      }
    }
    assert.ok(Math.abs(current - team.minDistance) < 1e-8);
    assert.equal(team.avoiding, team.members.filter(m => m.avoiding).length);
    assert.equal(team.arrived, team.members.filter(m => m.arrived).length);
    peak = Math.max(peak, team.avoiding);
  }
  assert.equal(team.arrived, 20, 'deadlock or timeout');
  assert.ok(peak > 0 && team.avoiding === 0);
  assert.ok(min > Math.hypot(spec.length, spec.beam), 'intersecting safety discs');
  assert.ok(min >= 3.15 - 1e-8, 'near-field guard failed');
  assert.equal(heave > 0, hs > 0);
  for (const m of team.members) {
    assert.ok(Math.hypot(m.target[0] - m.boat.east, m.target[1] - m.boat.north) < .08);
    assert.ok(m.track.length > 100);
    assert.equal(m.boat.u, 0);
  }
  context.diagnostic('All 20 arrived in ' + elapsed.toFixed(2) + ' s; minimum centre distance ' + min.toFixed(3) + ' m');
  return { min, elapsed, tracks: team.members.map(m => m.track) };
}

test('still water and rough seas use the same deterministic planar commands', t => {
  const flat = run(t, 0, [1 / 30]);
  const rough = run(t, 1.4, [1 / 30]);
  assert.deepEqual(flat, rough);
});

test('variable frame intervals and perturbed launch positions', t => {
  run(t, .55, [.035, .02, 1 / 60, .025], 1.5);
});

test('a near head-on pair brakes, passes and returns to its targets', () => {
  const boats = Array.from({ length: 20 }, () => new VesselWaveCoupler(spec));
  const team = new OtterEncounter(boats);
  boats[0].east = -145 + 1.65;
  boats[10].east = -145 - 1.65;
  let slowest = Infinity;
  for (let frame = 0; frame < 2250 && team.arrived < 20; frame++) {
    for (const m of team.members) m.command.planar(m.boat, 1 / 30);
    if (frame < 30) slowest = Math.min(slowest, boats[0].u);
    assert.ok(team.minDistance >= 3.15 - 1e-8);
  }
  assert.ok(slowest < .5, 'guard did not reduce closing speed');
  assert.equal(team.arrived, 20);
});
