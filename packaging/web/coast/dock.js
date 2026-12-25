// Dock overlay. Loaded after chart.js and before the page's inline script.
// It does not change scene state: every control proxies a click to the
// existing button, and the mini chart only reads the chart's `current()`.
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const body = document.body;

  // Capture the chart's data accessors and explorer camera without editing wave_demo.html.
  let ctx = null,
    cam = null,
    whaleFollow = false,
    whaleYaw = 2.6,
    whalePitch = -0.18,
    whaleDist = 14.5;
  const original = window.createCoastalChart;
  if (typeof original === 'function')
    window.createCoastalChart = function (options) {
      ctx = options;
      return original.apply(this, arguments);
    };

  const origExplorer = window.createExplorer;
  if (typeof origExplorer === 'function')
    window.createExplorer = function (T, camera, canvas, env, el) {
      cam = camera;
      const exp = origExplorer.apply(this, arguments);
      const origUpdate = exp.update;
      let drag = null;
      canvas.addEventListener('pointerdown', (e) => {
        if (whaleFollow && e.button === 0) drag = { x: e.clientX, y: e.clientY };
      });
      window.addEventListener('pointermove', (e) => {
        if (!whaleFollow || !drag) return;
        whaleYaw -= (e.clientX - drag.x) * 0.006;
        whalePitch = Math.max(-1.15, Math.min(1.05, whalePitch + (e.clientY - drag.y) * 0.005));
        drag = { x: e.clientX, y: e.clientY };
      });
      window.addEventListener('pointerup', () => (drag = null));
      canvas.addEventListener(
        'wheel',
        (e) => {
          if (!whaleFollow) return;
          whaleDist = Math.max(6, Math.min(42, whaleDist * Math.exp(e.deltaY * 0.001)));
        },
        { passive: true }
      );
      exp.update = function () {
        origUpdate.apply(this, arguments);
        if (!whaleFollow || !cam || !ctx?.scene) return;
        const whale = ctx.scene.getObjectByName('Humpback');
        if (!whale) return;
        const wp = whale.position;
        const yaw = (whale.rotation?.z || 0) + whaleYaw;
        const cx = wp.x + whaleDist * Math.cos(whalePitch) * Math.cos(yaw);
        const cy = wp.y + whaleDist * Math.cos(whalePitch) * Math.sin(yaw);
        let cz = wp.z + 0.5 + whaleDist * Math.sin(whalePitch);
        if (cz < 0 && ctx.env?.seabedZ) cz = Math.max(ctx.env.seabedZ(cx, cy) + 0.65, cz);
        cam.position.set(cx, cy, cz);
        cam.lookAt(wp.x, wp.y, wp.z + 0.35);
        const viewName = $('viewName');
        if (viewName && viewName.textContent !== '鲸鱼跟随') viewName.textContent = '鲸鱼跟随';
      };
      return exp;
    };

  function make(tag, props, parent) {
    const node = Object.assign(document.createElement(tag), props);
    parent?.append(node);
    return node;
  }

  // ---------- vessel dock ----------
  const dock = make('div', { id: 'vesselDock', role: 'toolbar', ariaLabel: '切换载具或跟随目标' }, body);
  const TEAM = [
    ['topTeamView', '编队'],
    ['homeView', '母船'],
    ['portView', '175-A', 'a'],
    ['starboardView', '175-B', 'b']
  ];
  let dockKey = '';
  function chips() {
    const team = body.classList.contains('teamMode') && !body.classList.contains('trialMode');
    if (team) {
      return TEAM.map(([id, label, tone]) => {
        const src = $(id);
        return src && { label, tone, active: src.classList.contains('active'), click: () => src.click() };
      }).filter(Boolean);
    }
    return [...document.querySelectorAll('.vessel-tabs button')]
      .filter((b) => !b.hidden)
      .map((b) => ({
        label: b.firstChild.textContent.trim(),
        title: b.textContent.trim(),
        active: b.classList.contains('active'),
        click: () => b.click()
      }));
  }
  function renderDock() {
    const list = chips();
    const key = list.map((c) => c.label + c.active).join('|');
    if (key === dockKey) return;
    dockKey = key;
    dock.replaceChildren();
    dock.hidden = list.length < 2;
    list.forEach((c, i) => {
      if (i === 1 && c.tone === undefined && list[0].label === '编队') make('i', { className: 'sep' }, dock);
      const b = make('button', { textContent: c.label, title: c.title || c.label }, dock);
      b.className = c.active ? 'active' : '';
      if (c.tone) b.dataset.tone = c.tone;
      b.setAttribute('aria-pressed', String(c.active));
      b.onclick = c.click;
    });
  }

  // ---------- formation quick strip ----------
  const mission = make('div', { id: 'dockMission', hidden: true, role: 'group', ariaLabel: '切换编队队形' }, body);
  const MODES = [
    ['wedge', '两翼伴航'],
    ['beam', '并列扫测'],
    ['column', '纵列跟随']
  ];
  const modeButtons = MODES.map(([mode, label]) => {
    const b = make('button', { textContent: label }, mission);
    b.onclick = () => document.querySelector('#formationMode [data-mode="' + mode + '"]')?.click();
    b.dataset.mode = mode;
    return b;
  });
  const phaseEl = make('span', { className: 'dockPhase', textContent: '全艇在位' }, mission);
  function syncMission() {
    const on = body.classList.contains('teamMode') && !body.classList.contains('trialMode');
    mission.hidden = !on;
    if (!on) {
      body.classList.remove('team-adjusting');
      return;
    }
    for (const b of modeButtons) {
      const src = document.querySelector('#formationMode [data-mode="' + b.dataset.mode + '"]');
      b.setAttribute('aria-pressed', src?.getAttribute('aria-pressed') ?? 'false');
    }
  }

  // ---------- whale follow camera ----------
  const viewsEl = $('views');
  const whaleViewBtn = viewsEl
    ? make('button', { id: 'whaleView', textContent: '鲸鱼跟随', title: '锁定并跟随座头鲸' })
    : null;
  if (whaleViewBtn && viewsEl) {
    const expBtn = $('exploreView');
    if (expBtn) expBtn.after(whaleViewBtn);
    else viewsEl.append(whaleViewBtn);
  }
  function setWhaleFollow(on) {
    const sw = $('showWildlife');
    if (on && sw && !sw.checked) {
      sw.checked = true;
      sw.dispatchEvent(new Event('change'));
    }
    whaleFollow = !!on;
    const whale = ctx?.scene?.getObjectByName('Humpback');
    if (whale) whale.userData.follow = whaleFollow;
    if (whaleFollow) {
      for (const b of viewsEl?.querySelectorAll('button.active') || []) b.classList.remove('active');
      whaleViewBtn?.classList.add('active');
      const vn = $('viewName');
      if (vn) vn.textContent = '鲸鱼跟随';
      if (viewsEl) viewsEl.hidden = true;
      $('chooseView')?.setAttribute('aria-expanded', 'false');
    } else {
      whaleViewBtn?.classList.remove('active');
    }
    whaleMapBtn?.classList.toggle('active', whaleFollow);
  }
  if (whaleViewBtn) {
    whaleViewBtn.onclick = (e) => {
      e.stopPropagation();
      setWhaleFollow(true);
    };
  }
  viewsEl?.addEventListener('click', (e) => {
    const btn = e.target.closest('button');
    if (btn && btn !== whaleViewBtn && whaleFollow) setWhaleFollow(false);
  });
  $('leaveExplore')?.addEventListener('click', () => whaleFollow && setWhaleFollow(false));
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && whaleFollow) {
      setWhaleFollow(false);
      $('homeView')?.click();
    }
  });

  // ---------- corner mini chart + Picture-in-Picture pop-out ----------
  const map = make('div', { id: 'dockMap', title: '点击展开航海图', hidden: !original }, body);
  const head = make('header', {}, map);
  function icon(path) {
    return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="' + path + '"/></svg>';
  }
  const mapLabel = make('b', { innerHTML: icon('M3 5l6-2 6 2 6-2v16l-6 2-6-2-6 2z M9 3v16 M15 5v16') + '海图' }, head);
  const info = make('span', {}, head);
  const whaleMapBtn = make('button', {
    innerHTML: icon('M2 15c3-5 8-7 13-5 3 1 5 0 7-2-1 3-3 5-2 8 0 0-3-1-5-1-4 1-9 2-13 0z'),
    title: '跟随鲸鱼视角',
    ariaLabel: '跟随鲸鱼'
  }, head);
  whaleMapBtn.dataset.act = 'whale';
  const pipBtn = make('button', {
    innerHTML: icon('M15 3h6v6 M10 14L21 3 M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6'),
    title: '独立浮窗（可拖到副屏）',
    ariaLabel: '弹出独立海图浮窗'
  }, head);
  pipBtn.dataset.act = 'pip';
  const minBtn = make('button', { innerHTML: icon('M5 12h14'), title: '收起', ariaLabel: '收起小海图' }, head);
  const openBtn = make('button', {}, head);
  minBtn.dataset.act = 'min';
  const cv = make('canvas', { tabIndex: 0, role: 'button', ariaLabel: '展开航海图' }, map);
  const g = cv.getContext('2d');
  let collapsed, pipWin = null, pipCanvas = null, pipCtx = null;
  function setCollapsed(value) {
    collapsed = value;
    map.classList.toggle('min', value);
    minBtn.hidden = value;
    openBtn.innerHTML = icon(value ? 'M5 12h14 M12 5v14' : 'M4 10V4h6 M14 4h6v6 M20 14v6h-6 M10 20H4v-6');
    openBtn.ariaLabel = openBtn.title = value ? '展开小海图' : '展开航海图';
    map.title = value ? '展开小海图' : '点击展开航海图';
  }
  setCollapsed(innerWidth <= 750);
  function closePip() {
    if (pipWin && !pipWin.closed) pipWin.close();
    pipWin = pipCanvas = pipCtx = null;
    cachedView = null;
    map.classList.remove('pip-open');
    mapLabel.lastChild.textContent = '海图';
    pipBtn.title = '独立浮窗（可拖到副屏）';
  }
  async function togglePip() {
    if (pipWin && !pipWin.closed) return closePip();
    try {
      pipWin = 'documentPictureInPicture' in window
        ? await window.documentPictureInPicture.requestWindow({ width: 380, height: 380 })
        : window.open('', 'MarineRoboChartPip', 'popup=yes,width=380,height=380');
      if (!pipWin) return;
      const doc = pipWin.document;
      doc.title = 'MarineRoboStudio · 实时海图';
      doc.body.style.cssText = 'margin:0;background:#092637;overflow:hidden;width:100vw;height:100vh;';
      pipCanvas = doc.createElement('canvas');
      pipCanvas.style.cssText = 'display:block;width:100%;height:100%;';
      doc.body.appendChild(pipCanvas);
      pipCtx = pipCanvas.getContext('2d');
      cachedView = null;
      map.classList.add('pip-open');
      mapLabel.lastChild.textContent = '海图 · 浮窗中';
      pipBtn.title = '收回小海图';
      pipWin.addEventListener('pagehide', closePip, { once: true });
      pipWin.addEventListener('beforeunload', closePip, { once: true });
      draw();
    } catch {
      closePip();
    }
  }
  map.onclick = (event) => {
    if (event.target.closest('[data-act="whale"]')) {
      setWhaleFollow(!whaleFollow);
      if (!whaleFollow) $('homeView')?.click();
    } else if (event.target.closest('[data-act="pip"]')) togglePip();
    else if (event.target.closest('[data-act="min"]')) setCollapsed(true);
    else if (pipWin && !pipWin.closed) closePip();
    else if (collapsed) setCollapsed(false);
    else $('nav')?.click();
  };
  cv.onkeydown = (event) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      event.stopPropagation();
      $('nav')?.click();
    }
  };

  // All projections are north-up. Keep the static layers separate from moving fixes.
  const base = document.createElement('canvas');
  const ink = base.getContext('2d');
  const trail = [];
  const arrow = new Path2D('M0 -1.12L0.72 0.85L0 0.5L-0.72 0.85Z');
  let activeBoat, cachedView, cachedTeam, cachedField;
  const tau = Math.PI * 2;
  const mint = '#61ffe0';
  const mono = 'Consolas, monospace';
  function path(c, p, fill, stroke, width = 1) {
    if (fill) {
      c.fillStyle = fill;
      c.fill(p);
    }
    if (stroke) {
      c.strokeStyle = stroke;
      c.lineWidth = width;
      c.stroke(p);
    }
  }
  function dot(c, x, y, r, fill, stroke, width) {
    const p = new Path2D();
    p.arc(x, y, r, 0, tau);
    path(c, p, fill, stroke, width);
  }
  function line(c, pts, color, width = 1, dash = []) {
    const p = new Path2D();
    for (const [x, y] of pts) p.lineTo(x, y);
    c.setLineDash(dash);
    path(c, p, null, color, width);
    c.setLineDash([]);
  }

  // Downsample and smooth the simulated bottom before tracing contours. This keeps
  // small sand ripples from appearing as dozens of isolated depth bands.
  function bathymetry({ w, h, ce, cn, scale, trial }) {
    ink.fillStyle = '#092637';
    ink.fillRect(0, 0, w, h);
    if (trial || !ctx.env.bedField) return;
    const nx = Math.ceil(w / 2),
      ny = Math.ceil(h / 2),
      stride = nx + 1;
    const z = new Float32Array(stride * (ny + 1));
    const tmp = new Float32Array(z.length);
    for (let j = 0; j <= ny; j++) {
      const n = cn - (j * 2 - h / 2) / scale;
      for (let i = 0; i <= nx; i++) {
        z[j * stride + i] = -ctx.env.seabedZ(ce + (2 * i - w / 2) / scale, n);
      }
    }
    for (let k = 0; k < 2; k++) {
      for (let i = 0; i < z.length; i++) {
        tmp[i] = i % stride === 0 || i % stride === nx ? z[i] : (z[i - 1] + 2 * z[i] + z[i + 1]) * 0.25;
      }
      for (let i = stride; i < z.length - stride; i++) z[i] = (tmp[i - stride] + 2 * tmp[i] + tmp[i + stride]) * 0.25;
    }
    const image = ink.createImageData(nx, ny);
    const colors = [
      [67, 156, 154],
      [41, 127, 137],
      [28, 100, 117],
      [20, 79, 99],
      [14, 60, 82],
      [10, 46, 67],
      [8, 36, 55],
      [7, 30, 47]
    ];
    for (let j = 0; j < ny; j++) {
      for (let i = 0; i < nx; i++) {
        const d = Math.max(0, Math.min(6.999, z[j * stride + i] / 1.6));
        const band = Math.floor(d),
          t = (d - band) * 0.85;
        const offset = 4 * (j * nx + i);
        for (let k = 0; k < 3; k++) image.data[offset + k] = colors[band][k] * (1 - t) + colors[band + 1][k] * t;
        image.data[offset + 3] = 255;
      }
    }
    const wash = document.createElement('canvas');
    wash.width = nx;
    wash.height = ny;
    wash.getContext('2d').putImageData(image, 0, 0);
    ink.drawImage(wash, -1, -1, nx * 2, ny * 2);
    for (const depth of [2, 4, 6, 8, 10]) {
      const p = new Path2D();
      for (let j = 0; j < ny; j++) {
        for (let i = 0; i < nx; i++) {
          const a = j * stride + i;
          const tl = z[a],
            tr = z[a + 1],
            bl = z[a + stride],
            br = z[a + stride + 1];
          if (depth <= Math.min(tl, tr, bl, br) || depth > Math.max(tl, tr, bl, br)) continue;
          let start = true;
          const cut = (x, y) => {
            if (start) p.moveTo(2 * (i + x), 2 * (j + y));
            else p.lineTo(2 * (i + x), 2 * (j + y));
            start = !start;
          };
          if (tl < depth !== tr < depth) cut((depth - tl) / (tr - tl), 0);
          if (tr < depth !== br < depth) cut(1, (depth - tr) / (br - tr));
          if (bl < depth !== br < depth) cut((depth - bl) / (br - bl), 1);
          if (tl < depth !== bl < depth) cut(0, (depth - tl) / (bl - tl));
        }
      }
      path(ink, p, null, depth <= 4 ? '#8bf3e576' : '#7bcbdf38', 0.75);
    }
  }

  function drawLand({ X, Y, scale }) {
    // Match the island mesh's radial harmonics and the orientation of each rock shelf.
    for (const r of [...ctx.env.islands, ...ctx.env.reefs]) {
      const x = X(r.x),
        y = Y(r.y);
      const island = !!r.rx;
      const angle = 0.43 + 0.23 * Math.sin(ctx.env.reefs.indexOf(r) * 4);
      const size = (r.rx || r.r) * scale;
      ink.save();
      ink.translate(x, y);
      if (!island) ink.rotate(-angle);
      function outline(f, fill, border, weight) {
        const p = new Path2D();
        const count = island ? 88 : 16;
        for (let i = 0; i < count; i++) {
          const t = (i * tau) / count;
          const a = island
            ? 0.86 + 0.042 * Math.sin(5 * t) + 0.035 * Math.cos(9 * t) + 0.023 * Math.cos(16 * t)
            : 0.91 + 0.19 * Math.cos(3 * t + r.x) + 0.12 * Math.sin(5 * t + r.y);
          p.lineTo(Math.cos(t) * a * size * f, -Math.sin(t) * a * (r.ry || r.r * 0.68) * scale * f);
        }
        p.closePath();
        path(ink, p, fill, border, weight);
      }
      if (island) {
        outline(1.1, '#92c1aa', '#b4ece0', 1);
        outline(1, '#d1be8d');
        outline(0.88, '#4d816e', '#e5d7a2', 0.8);
        outline(0.66, '#336455', '#7ea77c', 0.7);
        outline(0.42, '#28574e');
        if (r.lighthouse) {
          const glow = ink.createRadialGradient(0, -6, 0, 0, -6, 14);
          glow.addColorStop(0, '#fff095b0');
          glow.addColorStop(1, '#ffe38400');
          ink.fillStyle = glow;
          ink.fillRect(-14, -20, 28, 28);
          path(ink, new Path2D('M-4 5L-2 -4H2L4 5Z M-5 6H5 M-4 -4H4'), '#f7fcf6', '#15363b', 1.5);
          line(
            ink,
            [
              [-2.6, 1],
              [2.6, 1]
            ],
            '#f87951',
            2.4
          );
          dot(ink, 0, -6, 2.4, '#fff3a6', '#fff', 0.9);
          for (const side of [-1, 1])
            line(
              ink,
              [
                [side * 5, -6],
                [side * 9, -7]
              ],
              '#fff5bd',
              1.3
            );
        }
      } else {
        outline(1.12, '#845e3c', '#ffd494', 0.95);
        outline(0.69, '#dbad75');
        dot(ink, -size * 0.86, size * 0.59, 0.95, '#f5d6a0');
      }
      ink.restore();
    }
    for (const b of ctx.env.buoyCoords) {
      const x = X(b.x),
        y = Y(b.y);
      dot(ink, x, y, 3.3, '#0a2737', '#ff9a5b', 1.1);
      dot(ink, x, y, 1.35, '#ffb776');
    }
  }

  function drawStation({ X, Y, scale, berth }) {
    const { views, footprints, berths } = ctx.site;
    const [sx, sy] = views.solar;
    for (const { x, y, w, d } of footprints) {
      const left = X(x - w),
        top = Y(y + d),
        width = w * 2 * scale,
        height = d * 2 * scale;
      if (x === sx && y === sy) {
        ink.fillStyle = '#87b6cc';
        ink.fillRect(left, top, width, height);
        const dx = width / 5,
          dy = height / 4;
        for (let row = 0; row < 4; row++) {
          for (let col = 0; col < 5; col++) {
            ink.fillStyle = row % 2 ? '#2e517a' : '#396995';
            ink.fillRect(left + col * dx + 0.45, top + row * dy + 0.45, dx - 0.9, dy - 0.9);
          }
        }
      } else {
        ink.fillStyle = d < 1 ? '#c4d6d7' : '#7998a5';
        ink.fillRect(left, top, width, height);
        ink.strokeStyle = '#d5e7e7';
        ink.lineWidth = 0.75;
        ink.strokeRect(left, top, width, height);
      }
    }
    for (const slip of berths) {
      const selected = berth && slip === ctx.site.berth;
      const color = slip.code === 'L' ? '#ffcd79' : '#5ce5cf';
      const a = X(slip.tip),
        y = Y(slip.y);
      if (selected) {
        ink.fillStyle = '#64edd43d';
        ink.fillRect(a, y - (slip.beam * scale) / 2, slip.length * scale, slip.beam * scale);
      }
      line(
        ink,
        [
          [a, y - slip.beam * scale * 0.23],
          [a, y + slip.beam * scale * 0.23]
        ],
        color,
        berth ? 2 : 1.5
      );
      if (berth) {
        ink.font = 'bold 11px ' + mono;
        ink.fillStyle = selected ? '#082f39' : '#dcf3f8';
        if (selected) {
          ink.fillStyle = mint;
          ink.fillRect(X(slip.quay) + 2, y - 7, 19, 14);
          ink.fillStyle = '#062e38';
        }
        ink.fillText(slip.id, X(slip.quay) + 11.5, y);
      }
    }
    ink.save();
    ink.translate(X(views.wind[0]), Y(views.wind[1]));
    line(
      ink,
      [
        [-4, 6],
        [4, 6]
      ],
      '#8de2ed',
      1.5
    );
    line(
      ink,
      [
        [0, -3],
        [0, 6]
      ],
      '#deeff2',
      2
    );
    ink.translate(0, -3);
    for (let i = 0; i < 3; i++) {
      path(ink, new Path2D('M0 0L-1.5 -4L0 -11L0.7 -2Z'), '#deeff2');
      ink.rotate(tau / 3);
    }
    dot(ink, 0, 0, 1.8, '#63f4dc', '#173b49');
    ink.restore();
  }

  function drawBase(view) {
    const { w, h, X, Y, ce, cn, scale, trial, berth, curves, sub, ratio } = view;
    base.width = cv.width;
    base.height = cv.height;
    ink.setTransform(ratio, 0, 0, ratio, 0, 0);
    ink.lineJoin = ink.lineCap = 'round';
    ink.textAlign = 'center';
    ink.textBaseline = 'middle';
    bathymetry(view);
    const unit = berth ? 5 : trial ? 10 : 20;
    const grid = new Path2D();
    for (let x = X(0) % (scale * unit); x < w; x += scale * unit) {
      grid.moveTo(x, 0);
      grid.lineTo(x, h);
    }
    for (let y = Y(0) % (scale * unit); y < h; y += scale * unit) {
      grid.moveTo(0, y);
      grid.lineTo(w, y);
    }
    path(ink, grid, null, '#b1e7ef1c', 0.8);
    if (trial) {
      const bounds = new Path2D();
      bounds.rect(X(ce - 50), Y(cn + 50), scale * 100, scale * 100);
      dot(ink, w / 2, h / 2, scale * 45, '#1c546236', '#71d1d447', 1);
      ink.setLineDash([4, 4]);
      path(ink, bounds, null, '#7eb8c88a', 1);
      ink.setLineDash([]);
      line(
        ink,
        [
          [w / 2 - 4, h / 2],
          [w / 2 + 4, h / 2]
        ],
        '#9ddbe5'
      );
      line(
        ink,
        [
          [w / 2, h / 2 - 4],
          [w / 2, h / 2 + 4]
        ],
        '#9ddbe5'
      );
    } else {
      drawLand(view);
      drawStation(view);
      if (sub) {
        const pipe = ctx.env.pipelinePoints.map(([x, y]) => [X(x), Y(y)]);
        line(ink, pipe, '#102b34', 4);
        line(ink, pipe, '#ffd377', 2, [5, 3]);
        for (const [x, y] of [pipe[0], pipe.at(-1)]) dot(ink, x, y, 3, '#ffcd74', '#172931', 1.2);
      }
      if (curves)
        curves.forEach((curve, i) => {
          if (i && cachedTeam.mode === 'column') return;
          line(
            ink,
            curve.map(([x, y]) => [X(x), Y(y)]),
            cachedTeam.members[i].color + '91',
            1.25,
            [4, 4]
          );
        });
    }
    // Scale and north arrow are in screen units, even in the zoomed berth inset.
    const left = 14,
      y = h - 14,
      span = scale * unit;
    ink.font = 'bold 11px ' + mono;
    ink.fillStyle = '#c5dfe8';
    ink.fillText(unit + ' m', left + span / 2, y - 10);
    line(
      ink,
      [
        [left, y - 3],
        [left, y],
        [left + span, y],
        [left + span, y - 3]
      ],
      '#c1deea',
      1.25
    );
    line(
      ink,
      [
        [left + span / 2, y - 2],
        [left + span / 2, y]
      ],
      '#c1deea',
      1
    );
    ink.save();
    ink.translate(w - 21, 30);
    ink.fillText('N', 0, -14);
    path(ink, new Path2D('M0 -7L-5.5 7L0 4Z'), '#edfafa');
    path(ink, new Path2D('M0 -7L5.5 7L0 4Z'), '#80b6c6');
    ink.restore();
  }

  function createView(w, h, ratio, team, sub, berth, ce, cn) {
    const trial = !!team && !team.course;
    let scale = Math.min(w / 184, h / 176);
    let curves;
    if (trial) {
      ce = team.members.reduce((s, m) => s + m.target[0], 0) / team.members.length;
      cn = team.members.reduce((s, m) => s + m.target[1], 0) / team.members.length;
      scale = Math.min(w - 50, h - 32) / 100;
    } else if (team) {
      curves = team.members.map((m) => team.course(m.i));
      const pts = curves.flat();
      const xs = pts.map((p) => p[0]),
        ys = pts.map((p) => p[1]);
      ce = (Math.max(...xs) + Math.min(...xs)) / 2;
      cn = (Math.max(...ys) + Math.min(...ys)) / 2;
      scale = Math.min(
        (w - 48) / (Math.max(...xs) - Math.min(...xs)),
        (h - 54) / (Math.max(...ys) - Math.min(...ys))
      );
    } else if (berth) {
      [ce, cn] = ctx.site.views.berth;
      ce -= 5;
      scale = Math.min(w / 48, h / 40);
    }
    const X = (x) => w / 2 + (x - ce) * scale,
      Y = (y) => h / 2 - (y - cn) * scale;
    return { w, h, ce, cn, ratio, trial, berth, curves, sub, scale, X, Y };
  }

  function drawLabels({ w, h, X, Y, sub, berth, trial }, fixes) {
    if (trial || berth) return;
    const small = w < 260;
    g.font = '500 ' + (small ? 10 : 12) + 'px "Microsoft YaHei UI", sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.lineJoin = 'round';
    g.lineWidth = 3;
    g.strokeStyle = '#092536ea';
    g.fillStyle = '#e1f3f5';
    function label(name, x, y) {
      const r = g.measureText(name).width / 2;
      if (x < r + 4 || x > w - r - 4 || y < 10 || y > h - 9 || (x + r > w - 32 && y < 45)) return;
      if (fixes.some(([a, b]) => Math.abs(x - a) < r + 12 && Math.abs(y - b) < 18)) return;
      g.strokeText(name, x, y);
      g.fillText(name, x, y);
    }
    const tower = ctx.env.islands.find((i) => i.lighthouse);
    if (tower) label('灯塔岛', X(tower.x), Y(tower.y + tower.ry) - 11);
    const { solar, wind, dock } = ctx.site.views;
    label(small ? '光伏' : '光伏阵列', X(solar[0]), Y(solar[1] + 7.3) - 11);
    label(small ? '风机' : '海上风机', X(wind[0]) + (small ? 24 : 40), Y(wind[1]));
    label(small ? '码头' : '试验码头', X(dock[0] + 6), Y(-54) + 11);
    if (sub && !small) label('巡检管道', X(57), Y(10));
  }

  function syncFormationStatus(team) {
    const activeTeam = body.classList.contains('teamMode') && !body.classList.contains('trialMode') && team && typeof team.settled === 'boolean';
    if (!activeTeam) {
      body.classList.remove('team-adjusting');
      for (const id of ['portTag', 'starboardTag']) {
        const tag = $(id);
        if (tag) {
          tag.classList.remove('adjusting');
          tag.querySelector('.tagPhase')?.remove();
        }
      }
      return;
    }
    const adjusting = !team.settled;
    body.classList.toggle('team-adjusting', adjusting);
    if (!adjusting) {
      phaseEl.textContent = '全艇在位';
    } else if (team.mode === 'column') {
      const folding = team.members.some((m) => m.i && typeof team.slot === 'function' && Math.abs(m.lag - team.slot(m.i)[0]) > 0.15);
      phaseEl.textContent = folding ? '1/2 退后让尾' : '2/2 收拢成列';
    } else {
      phaseEl.textContent = '展开机动中';
    }
    const tagIds = [null, 'portTag', 'starboardTag'];
    for (const m of team.members) {
      const tag = tagIds[m.i] && $(tagIds[m.i]);
      if (!tag) continue;
      const boatAdj = m.error >= 0.45;
      tag.classList.toggle('adjusting', boatAdj);
      let badge = tag.querySelector('.tagPhase');
      if (boatAdj) {
        if (!badge) badge = make('span', { className: 'tagPhase' }, tag);
        badge.textContent = 'Δ' + m.error.toFixed(1) + 'm';
      } else if (badge) {
        badge.remove();
      }
    }
  }

  function draw() {
    if (!ctx || document.hidden) return;
    const { boat, spec, team } = ctx.current();
    if (!boat) return;
    syncFormationStatus(team);
    if (boat !== activeBoat) {
      trail.length = 0;
      activeBoat = boat;
    }
    // Recording continues while the settings panel covers the chart.
    if (!team) {
      const prev = trail.at(-1);
      const delta = prev ? Math.hypot(prev[0] - boat.east, prev[1] - boat.north) : Infinity;
      if (delta > 8) trail.length = 0;
      if (delta > 0.45) trail.push([boat.east, boat.north]);
      if (trail.length > 240) trail.shift();
    }
    const pipActive = !!(pipWin && !pipWin.closed && pipCanvas && pipCtx);
    if (!pipActive && (collapsed || !map.getClientRects().length)) return;
    const targetCanvas = pipActive ? pipCanvas : cv;
    const targetCtx = pipActive ? pipCtx : g;
    const w = targetCanvas.clientWidth || (pipActive ? 380 : 0),
      h = targetCanvas.clientHeight || (pipActive ? 380 : 0),
      ratio = 2;
    if (!w || !h) return;
    const sub = spec.mode === 'uuv';
    const berth =
      ctx.env.harborMode &&
      $('berthView').classList.contains('active') &&
      Math.abs(boat.east - 9) < 22 &&
      Math.abs(boat.north + 38) < 18;
    // If manual control takes a boat off the overview, page along in 50 m steps.
    const ce = !team && Math.abs(boat.east) > 83 ? Math.round(boat.east / 50) * 50 : 0;
    const cn = !team && Math.abs(boat.north + 5) > 80 ? Math.round(boat.north / 50) * 50 : -5;
    const stamp = [w, h, ratio, sub, berth, berth && ctx.site.berth.id, team?.mode, team?.spacing, ce, cn].join('/');
    if (cachedView?.stamp !== stamp || cachedTeam !== team || cachedField !== ctx.env.bedField) {
      targetCanvas.width = Math.round(w * ratio);
      targetCanvas.height = Math.round(h * ratio);
      cachedField = ctx.env.bedField;
      cachedTeam = team;
      cachedView = createView(w, h, ratio, team, sub, berth, ce, cn);
      drawBase(cachedView);
      cachedView.stamp = stamp;
    }
    const { X, Y, trial } = cachedView;
    const readout = trial
      ? '会遇区 · 100 m'
      : '水深 ' + Math.max(0, -ctx.env.seabedZ(boat.east, boat.north)).toFixed(1) + ' m';
    if (info.textContent !== readout) info.textContent = readout;
    targetCtx.setTransform(1, 0, 0, 1, 0, 0);
    targetCtx.drawImage(base, 0, 0);
    targetCtx.setTransform(ratio, 0, 0, ratio, 0, 0);
    targetCtx.lineJoin = targetCtx.lineCap = 'round';
    const members = team?.members || [{ boat, color: mint, track: trail }];
    const fixes = members.map((m) => [X(m.boat.east), Y(m.boat.north)]);
    for (const m of members) {
      if (m.track.length < 2) continue;
      const track = m.track.slice(trial ? -55 : -170).map(([x, y]) => [X(x), Y(y)]);
      if (!trial) line(targetCtx, track, '#031f2e80', 3);
      line(targetCtx, track, m.color + (trial ? 'b0' : 'ef'), trial ? 1.25 : 1.7);
    }
    drawLabels(cachedView, fixes);
    members.forEach(({ boat: b, color, arrived, error }, i) => {
      const [x, y] = fixes[i];
      if (team && !trial && !team.settled && error >= 0.45) {
        dot(targetCtx, x, y, 10.5, null, '#ffcb69cc', 1.4);
      }
      targetCtx.save();
      targetCtx.translate(x, y);
      targetCtx.rotate(b.heading);
      if (!team) {
        dot(targetCtx, 0, 0, 13, '#42ffe424', '#7efbe48a', 1);
        line(
          targetCtx,
          [
            [0, -13],
            [0, -32]
          ],
          '#b9fff2',
          1.25,
          [3, 3]
        );
      }
      const r = trial ? 5.4 : team ? (i ? 6.4 : 8) : 9;
      if (arrived) dot(targetCtx, 0, 0, 3, color, '#031d28', 1.5);
      else {
        targetCtx.scale(r, r);
        path(targetCtx, arrow, null, '#001e2d', 3.2 / r);
        path(targetCtx, arrow, color, '#eeffff', 0.7 / r);
      }
      targetCtx.restore();
    });
    const whaleObj = ctx?.scene?.getObjectByName('Humpback');
    const wp = whaleObj?.userData?.pos;
    if (wp && $('showWildlife')?.checked !== false) {
      const wx = X(wp.x),
        wy = Y(wp.y);
      if (wx >= -12 && wx <= w + 12 && wy >= -12 && wy <= h + 12) {
        targetCtx.save();
        targetCtx.translate(wx, wy);
        targetCtx.rotate(Math.PI * 0.5 - wp.yaw);
        if (whaleFollow) dot(targetCtx, 0, 0, 10, '#7ee3ff2a', '#7ee3ff', 1.5);
        targetCtx.beginPath();
        targetCtx.moveTo(0, -6.5);
        targetCtx.quadraticCurveTo(3.2, 0, 1.4, 5.5);
        targetCtx.lineTo(3.8, 7.5);
        targetCtx.lineTo(0, 5.8);
        targetCtx.lineTo(-3.8, 7.5);
        targetCtx.lineTo(-1.4, 5.5);
        targetCtx.quadraticCurveTo(-3.2, 0, 0, -6.5);
        targetCtx.closePath();
        targetCtx.fillStyle = '#7ee3ff';
        targetCtx.strokeStyle = '#041f2e';
        targetCtx.lineWidth = 1.6;
        targetCtx.stroke();
        targetCtx.fill();
        targetCtx.restore();
        targetCtx.font = '500 10.5px "Microsoft YaHei UI", sans-serif';
        targetCtx.textAlign = 'center';
        targetCtx.fillStyle = '#a8ecff';
        targetCtx.fillText('座头鲸', wx, wy + 16);
      }
    }
  }

  // ---------- wiring ----------
  let queued = false;
  const refresh = () => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      renderDock();
      syncMission();
    });
  };
  const watch = (node, filter) =>
    node && new MutationObserver(refresh).observe(node, { subtree: true, attributes: true, attributeFilter: filter });
  watch(document.querySelector('.vessel-tabs'), ['class', 'hidden']);
  watch($('views'), ['class', 'hidden']);
  watch($('formationMode'), ['aria-pressed']);
  new MutationObserver(refresh).observe(body, { attributes: true, attributeFilter: ['class'] });
  document.addEventListener('DOMContentLoaded', refresh);
  refresh();
  setInterval(draw, 120);
})();
