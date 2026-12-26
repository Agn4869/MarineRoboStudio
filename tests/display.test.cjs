const test = require('node:test');
const assert = require('node:assert/strict');
const { FrameBudget, adapterName, preferences } = require('../packaging/web/coast/display.js');

test('frame cap respects monitor refresh and carries fractional intervals without slowing the simulation', () => {
  for (const hz of [60, 75, 90, 120, 144, 165]) {
    for (const limit of [0, 30, 60, 120]) {
      const budget = new FrameBudget({ limit });
      let frames = 0,
        previous = 0,
        elapsed = 0;
      for (let i = 0; i < hz * 10; i++) {
        const now = (i * 1000) / hz;
        if (budget.due(now)) {
          frames++;
          elapsed += now - previous;
          previous = now;
        }
      }
      assert.ok(Math.abs(frames - 10 * Math.min(hz, limit || hz)) <= 1, [hz, limit, frames].join('/'));
      assert.ok(10000 - elapsed < 51);
    }
  }
});

test('resuming after a stall does not send a burst of catch-up frames', () => {
  const b = new FrameBudget({ limit: 30 });
  assert.equal(b.due(0), true);
  assert.equal(b.due(5500), true);
  assert.equal(b.due(5516), false);
  assert.equal(b.due(5533), true);
});

test('dynamic resolution ignores the intentional 30 FPS cap and recovers gradually after overload', () => {
  const b = new FrameBudget({ limit: 30, dynamic: true });
  let time = 0;
  b.sample(0);
  const run = (fps, n) => {
    for (let i = 0; i < n; i++) b.sample((time += 1000 / fps));
  };
  run(30, 180);
  assert.equal(b.scale, 1);
  run(15, 19);
  assert.equal(b.scale, 1);
  run(15, 120);
  assert.equal(b.scale, 0.68);
  run(30, 60);
  assert.equal(b.scale, 0.68);
  run(30, 900);
  assert.equal(b.scale, 1);
  b.options.dynamic = false;
  run(10, 100);
  assert.equal(b.scale, 1);
});

test('four quality settings produce increasing resolutions with finite framebuffer budgets', () => {
  const values = ['fast', 'balanced', 'fine', 'ultra'].map((quality) => {
    const b = new FrameBudget({ quality });
    const ratio = b.pixelRatio(3840, 2160, 2, 4096);
    assert.ok(3840 * ratio <= 4096 && 3840 * 2160 * ratio * ratio <= 5400001);
    return b.pixelRatio(1440, 860, 1, 4096);
  });
  assert.ok(values.every((v, i) => !i || values[i - 1] < v));
});

test('stored preferences are validated and old quality links still override presets', () => {
  const opts = { limit: 30, quality: 'ultra', dynamic: false };
  assert.deepEqual(preferences(opts, new URLSearchParams()), opts);
  assert.deepEqual(preferences(opts, new URLSearchParams('quality=auto')), {
    quality: 'balanced',
    dynamic: true,
    limit: 30
  });
  assert.deepEqual(preferences({ limit: -1, quality: 'invalid' }, new URLSearchParams()), {
    quality: 'balanced',
    dynamic: true,
    limit: 0
  });
  assert.equal(preferences(null, new URLSearchParams('quality=fine')).dynamic, false);
});

test('device readout keeps the model and distinguishes software and unavailable GPU names', () => {
  assert.equal(
    adapterName('ANGLE (NVIDIA, NVIDIA Quadro P620 (0x00001CBD) Direct3D11 vs_5_0 ps_5_0, D3D11)'),
    'NVIDIA Quadro P620'
  );
  assert.equal(adapterName('ANGLE (Apple, ANGLE Metal Renderer: Apple M3, Unspecified Version)'), 'Apple M3');
  assert.equal(adapterName('ANGLE (Google, Vulkan 1.3 SwiftShader)'), '软件渲染');
  assert.equal(adapterName('WebKit WebGL'), '浏览器未提供型号');
});

test('adaptive supersampling on a slow adapter responds only to sustained overload', () => {
  for(const dynamic of [true,false]){
    const b=new FrameBudget({limit:0,dynamic,quality:'ultra'});
    const size=()=>b.pixelRatio(1920,960,1,4096);
    const full=size();
    let now=0;
    b.sample(now);
    const windowAt=fps=>{for(let i=0;i<Math.ceil(fps*1.2)+1;i++)b.sample(now+=1000/fps);};
    windowAt(26);
    assert.equal(size(),full);
    windowAt(26);
    assert.ok(Math.abs(size()/full-(dynamic ? .68:1))<1e-9);
    for(let i=0;i<8;i++)windowAt(18);
    assert.equal(b.scale,dynamic ? .45:1);
    const low=size();
    windowAt(40);windowAt(40);
    assert.equal(size(),low);
    for(let i=0;i<40;i++)windowAt(60);
    assert.equal(size(),full);
    b.reset();
    b.pixelRatio(700,400,1,4096);
    assert.equal(b.floor,.68);
  }
});
