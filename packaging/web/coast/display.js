// WebGL display preferences. The render clock remains independent of the physics clock.
(function (root) {
  'use strict';

  const storageKey = 'MarineRoboStudio.display.v1';
  const profiles = {
    fast: { budget: 760000, density: 0.76, monitorMs: 120 },
    balanced: { budget: 1380000, density: 1, monitorMs: 85 },
    fine: { budget: 2950000, density: 1.45, monitorMs: 55 },
    ultra: { budget: 5400000, density: 2, monitorMs: 40 }
  };

  function preferences(saved, query) {
    const link = query.get('quality');
    const preset = link === 'auto' ? 'balanced' : link;
    const quality = Object.hasOwn(profiles, preset)
      ? preset
      : Object.hasOwn(profiles, saved?.quality)
        ? saved.quality
        : 'balanced';
    return {
      quality,
      dynamic: Object.hasOwn(profiles, preset)
        ? link === 'auto'
        : typeof saved?.dynamic === 'boolean'
          ? saved.dynamic
          : true,
      limit: [30, 60, 120].includes(saved?.limit) ? saved.limit : 0
    };
  }

  function adapterName(raw) {
    if (/SwiftShader|llvmpipe|Microsoft Basic Render Driver/i.test(raw)) return '软件渲染';
    if (!raw || /^(WebKit WebGL|WebGL Renderer|ANGLE)$/i.test(raw)) return '浏览器未提供型号';
    if (!raw.startsWith('ANGLE (')) return raw;
    return raw
      .replace(/^ANGLE \([^,]+,\s*/, '')
      .replace(/, (?:OpenGL|Vulkan|D3D|Metal|Unspecified Version).*$/i, '')
      .replace(/(?: \(0x[0-9a-f]+\))? Direct3D.*$/i, '')
      .replace(/^ANGLE Metal Renderer:\s*/, '');
  }

  class FrameBudget {
    constructor(options) {
      this.options = options;
      this.reset();
    }

    reset() {
      this.next = null;
      this.scale = 1;
      this.stable = 0;
      this.slow = 0;
      this.start = null;
      this.frames = 0;
      this.floor = 0.68;
    }

    // Carry the fractional phase across refreshes, e.g. 30 FPS on a 144 Hz display.
    due(now) {
      if (!this.options.limit) return true;
      const step = 1000 / this.options.limit;
      if (this.next !== null && now < this.next - 0.5) return false;
      if (this.next === null || now - this.next >= step) this.next = now;
      this.next += step;
      return true;
    }

    sample(now) {
      if (this.start === null) {
        this.start = now;
        this.frames = 0;
        return null;
      }
      this.frames++;
      const elapsed = now - this.start;
      if (elapsed < 1200) return null;
      const fps = (1000 * this.frames) / elapsed;
      this.start = now;
      this.frames = 0;
      if (this.options.dynamic) {
        // A cap is an upper bound. Avoid cutting quality on 60 Hz hardware
        // when the user permits 120 FPS or leaves rendering uncapped.
        const target = Math.min(this.options.limit || 60, 60);
        this.stable = fps >= target * 0.96 ? this.stable + 1 : 0;
        this.slow = fps < target * 0.8 ? this.slow + 1 : 0;
        if (this.slow >= 2) {
          this.slow = 0;
          // When a supersampled frame misses even half the target, waiting
          // another 7 seconds at the old resolution makes input feel stuck.
          // Bound the first correction and require sustained load to go lower.
          const severe=fps<target*.56;
          const step=severe && this.floor<.68 ? Math.min(.32,Math.max(.12,this.scale*(1-Math.sqrt(fps/target)))) :
            severe ? .14 : .08;
          const min=severe ? this.floor : Math.min(this.scale,.68);
          this.scale=Math.max(min,this.scale-step);
        } else if (this.stable >= 4) {
          this.scale = Math.min(1, this.scale + 0.08);
          this.stable = 0;
        }
      }
      return fps;
    }

    pixelRatio(width, height, dpr, maxEdge) {
      const { density, budget } = profiles[this.options.quality];
      const native = Math.max(1, Math.min(dpr, 1.25));
      const ratio = Math.min(
        density * native,
        2,
        Math.sqrt(budget / (width * height)),
        maxEdge / Math.max(width, height)
      );
      // Additional range for high-resolution profiles only. Never lower
      // the previous floor on a small screen or when the switch is off.
      const high=this.options.quality==='ultra'||this.options.quality==='fine';
      this.floor=high ? Math.min(.68,Math.max(.45,Math.sqrt(1080000/(width*height))/ratio)) : .68;
      this.scale=Math.max(this.scale,this.floor);
      return ratio * this.scale;
    }
  }

  function connect(renderer) {
    const byId = (id) => document.getElementById(id);
    let saved;
    try {
      saved = JSON.parse(localStorage.getItem(storageKey));
    } catch {
      /* Storage may be disabled. */
    }
    const options = preferences(saved, new URLSearchParams(location.search));
    const budget = new FrameBudget(options);
    const gl = renderer.getContext();
    const debug = gl.getExtension('WEBGL_debug_renderer_info');
    const raw = (debug && gl.getParameter(debug.UNMASKED_RENDERER_WEBGL)) || gl.getParameter(gl.RENDERER);
    const api = renderer.capabilities.isWebGL2 ? 'WebGL 2' : 'WebGL';
    const maxEdge = gl.getParameter(gl.MAX_RENDERBUFFER_SIZE);
    const device = byId('gpuModel'),
      fps = byId('fps');
    device.textContent = adapterName(raw);
    device.title = fps.parentElement.title = api + ' · ' + raw;
    const quality = byId('quality'),
      dynamic = byId('dynamicResolution'),
      limit = byId('frameLimit');
    quality.value = options.quality;
    dynamic.checked = options.dynamic;
    limit.value = String(options.limit);

    function resize() {
      const ratio = budget.pixelRatio(innerWidth, innerHeight, devicePixelRatio, maxEdge);
      if (Math.abs(renderer.getPixelRatio() - ratio) > 0.001) renderer.setPixelRatio(ratio);
      const canvas = renderer.domElement;
      byId('renderSize').textContent = api + '  ·  ' + canvas.width + ' × ' + canvas.height;
    }
    function onChange() {
      options.quality = quality.value;
      options.dynamic = dynamic.checked;
      options.limit = Number(limit.value);
      budget.reset();
      fps.textContent = '—';
      resize();
      try {
        localStorage.setItem(storageKey, JSON.stringify(options));
      } catch {
        /* Session-only settings. */
      }
    }
    for (const input of [quality, dynamic, limit]) input.addEventListener('change', onChange);
    document.addEventListener('visibilitychange', () => {
      budget.start = budget.next = null;
      budget.stable = budget.slow = 0;
    });
    resize();
    return {
      get monitorMs() {
        return profiles[options.quality].monitorMs;
      },
      get fast() {
        return options.quality === 'fast';
      },
      due: (now) => budget.due(now),
      resize,
      measure(now, dt) {
        if (!dt) {
          budget.start = null;
          budget.stable = budget.slow = 0;
          if (fps.textContent !== '—') fps.textContent = '—';
          return;
        }
        const previousScale = budget.scale;
        const rate = budget.sample(now);
        if (rate !== null) fps.textContent = Math.round(rate);
        if (budget.scale !== previousScale) resize();
      }
    };
  }

  if (typeof module !== 'undefined' && module.exports) module.exports = { FrameBudget, preferences, adapterName };
  else root.connectMarineDisplay = connect;
})(globalThis);
