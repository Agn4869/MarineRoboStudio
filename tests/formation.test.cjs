// Run from the project root with node --test tests/formation.test.cjs
// Exercise the same lead-first planar callbacks used by the three wave couplers.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const scope = { window: {}, Math };
vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../packaging/web/coast/formation.js'), 'utf8'), scope);
const Formation = scope.window.EscortFormation;
const modes = ['wedge', 'beam', 'column'];
const dt = 1 / 30;

function create(mode, spacing, speed) {
  const usv = { length: 1.75, beam: 0.47 };
  return new Formation([{ length: 10.8, beam: 3.24 }, { ...usv }, { ...usv }], mode, spacing, speed);
}

// Separating axes of two oriented bounding boxes. A positive projection is
// a lower bound on clearance, a negative result means the rectangles overlap.
function gap(a, b) {
  const dx = b.east - a.east,
    dy = b.north - a.north;
  const c = Math.abs(Math.cos(a.heading - b.heading));
  const s = Math.abs(Math.sin(a.heading - b.heading));
  function projected(hull, other) {
    const sin = Math.sin(hull.heading),
      cos = Math.cos(hull.heading);
    return Math.max(
      Math.abs(dx * sin + dy * cos) - (hull.length + other.length * c + other.beam * s) / 2,
      Math.abs(dx * cos - dy * sin) - (hull.beam + other.length * s + other.beam * c) / 2
    );
  }
  return Math.max(projected(a, b), projected(b, a));
}

function simulate(team, seconds, scenario) {
  let closest = Infinity,
    peak = 0,
    detail;
  for (let k = 1; k <= Math.ceil(seconds / dt); k++) {
    for (const m of team.members) {
      const b = m.boat,
        x = b.east,
        y = b.north;
      m.command.planar(b, dt);
      const step = Math.hypot(b.east - x, b.north - y);
      assert.ok(step <= 5.2 * dt + 1e-8, scenario + ' invalid motion or position jump');
      peak = Math.max(peak, m.error);
    }
    for (let i = 0; i < 2; i++) {
      for (let j = i + 1; j < 3; j++) {
        const a = team.members[i],
          b = team.members[j];
        const value = gap(a.boat, b.boat);
        if (value < closest) {
          closest = value;
          detail = a.id + '/' + b.id + ' at +' + (k * dt).toFixed(2) + ' s';
        }
      }
    }
  }
  assert.ok(closest > 0, scenario + ' hull overlap ' + detail + ', gap ' + closest.toFixed(3) + ' m');
  return { closest, peak };
}

test('5 m launch and two 1.75 m escorts complete a circuit and change formation', () => {
  const team = create('wedge', 4.8, 2.4);
  Object.assign(team.members[0].boat, { length: 5, beam: 1.5 });
  simulate(team, 80, '5 m wedge');
  assert.equal(team.lap, 1, 'do not increment early at the end of the first straight');
  team.mode = 'column';
  simulate(team, 26, '5 m column');
  assert.equal(team.lap, 2);
  assert.ok(team.settled);
  const [, a, b] = team.members.map((m) => m.boat);
  assert.ok(Math.abs(Math.hypot(a.east - b.east, a.north - b.north) - team.spacing) < 0.1);
  team.mode = 'beam';
  simulate(team, 30, '5 m beam');
  assert.ok(team.settled);
});

for (const mode of modes) {
  test(mode + ' completes the northern circuit and keeps both escorts clear', (t) => {
    for (const [spacing, speed] of [
      [3.8, 1.6],
      [4.8, 2.4],
      [6, 3]
    ]) {
      const team = create(mode, spacing, speed);
      for (const m of team.members) {
        const p = team.course(m.i);
        assert.ok(p.length > 2);
        assert.deepEqual(p[0], p.at(-1));
        assert.ok(p.every(([x, y]) => Math.abs(x) <= 96 && Math.abs(y) <= 96));
      }
      const start = team.members.map((m) => [m.boat.east, m.boat.north]);
      const { closest, peak } = simulate(team, (2 * 68 + 2 * Math.PI * 12.6) / speed, mode);
      assert.equal(team.lap, 2);
      assert.ok(peak < 1, 'steady course error ' + peak);
      for (const m of team.members) {
        const [x, y] = start[m.i];
        assert.ok(Math.hypot(m.boat.east - x, m.boat.north - y) < 0.25, 'missed start after one lap');
      }
      t.diagnostic(
        speed +
          ' m/s, ' +
          spacing +
          ' m: min gap ' +
          closest.toFixed(2) +
          ' m, peak error ' +
          peak.toFixed(2) +
          ' m'
      );
    }
  });
}

for (const from of modes)
  for (const to of modes) {
    if (from === to) continue;
    test(from + ' -> ' + to + ' on a straight and entering a bend', () => {
      for (const [spacing, speed] of [
        [3.8, 1.6],
        [3.8, 3],
        [4.8, 2.4],
        [6, 1.6],
        [6, 3]
      ]) {
        for (const before of [0, 38 / speed]) {
          const team = create(from, spacing, speed);
          const label =
            from + ' -> ' + to + ', ' + spacing + ' m, ' + speed + ' m/s, start +' + before.toFixed(2) + ' s';
          simulate(team, before, label);
          team.mode = to;
          simulate(team, 32, label);
          assert.ok(team.settled, label + ' failed to settle');
        }
      }
    });
  }

test('change speed and spacing in both directions while in formation', () => {
  for (const mode of modes) {
    const team = create(mode, 3.8, 1.6);
    simulate(team, 23, mode);
    for (const [spacing, speed] of [
      [6, 3],
      [3.8, 1.6]
    ]) {
      team.spacing = spacing;
      team.speed = speed;
      simulate(team, 26, mode + ' spacing=' + spacing + ', speed=' + speed);
      assert.ok(team.settled, mode + ' did not recover after a speed change');
    }
  }
});

test('interrupted changes in a turn do not make an escort turn across the lead', () => {
  const team = create('beam', 3.8, 1.6);
  for (const [mode, duration] of [
    ['beam', 27],
    ['column', 2],
    ['beam', 2],
    ['column', 32]
  ]) {
    team.mode = mode;
    simulate(team, duration, 'interrupted ' + mode);
  }
  assert.ok(team.settled);
});

test('slow the lead while requesting single file in a bend', () => {
  const team = create('beam', 3.8, 3);
  simulate(team, 520 * dt, 'beam');
  team.mode = 'column';
  team.speed = 1.6;
  simulate(team, 32, 'slow and fold');
  assert.ok(team.settled);
});

test('custom slots preserve separation in a turn, including interrupted lane changes', () => {
  const f=create('wedge',4.8,2.4);
  assert.equal(f.setMode('custom',[[0,0],[0,0]]),false);
  assert.equal(f.mode,'wedge');
  assert.equal(f.setMode('custom',[[-10,0],[-11,0]]),false);
  assert.equal(f.setMode('custom',[[Infinity,6],[3,-4]]),false);
  for (const [slots,time] of [
    [[[8,3.8],[-15,-6]],20],
    [[[-14.5,0],[-10,0]],49],
    [[[-11,0],[-15,0]],24],
    [[[-3,5],[4,-4.2]],5],
    [[[-15,0],[-10,0]],45]
  ]){
    const before=f.members.map(m=>[m.boat.east,m.boat.north]);
    assert.ok(f.setMode('custom',slots));
    assert.deepEqual(f.members.map(m=>[m.boat.east,m.boat.north]),before);
    simulate(f,time,'custom');
    if (time>5) assert.ok(f.settled,'did not reach '+JSON.stringify(slots));
  }
  f.setMode('beam');
  simulate(f,40,'return to preset');
  assert.ok(f.settled);
});

// PowerShell: $env:FORMATION_STRESS='1'; node --test tests/formation.test.cjs
if (process.env.FORMATION_STRESS === '1') {
  for (const vary of [false, true]) {
    test('interrupt 20 consecutive orders ' + (vary ? 'with' : 'without') + ' speed and spacing changes', (t) => {
      const rounds = vary ? 65 : 96;
      let minGap = Infinity;
      for (let i = 0; i < rounds; i++) {
        let state = i + 374;
        const pick = (list) => {
          state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
          return list[Math.floor((state * list.length) / 4294967296)];
        };
        const spacing = [3.8, 4.8, 6],
          speeds = [1.6, 2.4, 3];
        const team = create(pick(modes), pick(spacing), pick(speeds));
        const label = 'seed ' + (i + 374);
        for (let k = 0; k <= 20; k++) {
          const duration = k === 20 ? 36 : pick([0.15, 0.55, 1, 1.65, 2.25, 3.25, 5, 6, 9]);
          const run = simulate(team, duration, label + ', order ' + k);
          minGap = Math.min(minGap, run.closest);
          if (k === 20) break;
          team.mode = pick(modes.filter((m) => m !== team.mode));
          if (vary) {
            team.spacing = pick(spacing);
            team.speed = pick(speeds);
          }
        }
        // A settled formation can briefly exceed the display threshold in a turn.
        for (let j = 0; j < 10 && !team.settled; j++) simulate(team, 0.1, label);
        assert.ok(team.settled, label + ' failed to recover');
      }
      t.diagnostic(rounds + ' runs, min gap ' + minGap.toFixed(3) + ' m');
    });
  }
}
