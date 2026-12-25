// Independent free camera. No writes to vessel coordinates or simulation time.
(function (global) {
  'use strict';
  global.createExplorer = function (T, camera, canvas, env, el) {
    const point = new T.Vector3(),
      aim = new T.Vector3(),
      velocity = new T.Vector3();
    const keys = new Set();
    const button = el('exploreView'),
      hint = el('exploreHint');
    const bindings = [
      'KeyW',
      'KeyS',
      'KeyA',
      'KeyD',
      'ArrowUp',
      'ArrowDown',
      'KeyQ',
      'KeyE',
      'ShiftLeft',
      'ShiftRight'
    ];
    let active = false,
      yaw = 0,
      pitch = 0,
      last = 0,
      readAt = 0,
      drag = null;
    function reset() {
      keys.clear();
      velocity.set(0, 0, 0);
      drag = null;
    }
    function exit() {
      if (!active) return;
      active = false;
      reset();
      button.classList.remove('active');
      hint.hidden = true;
      document.body.classList.remove('exploring');
    }
    function enter() {
      if (active) return;
      point.copy(camera.position);
      camera.getWorldDirection(aim);
      pitch = Math.asin(Math.max(-1, Math.min(1, aim.z)));
      yaw = Math.atan2(aim.y, aim.x);
      el('homeView').click();
      el('followCam').checked = false;
      el('homeView').classList.remove('active');
      active = true;
      last = performance.now();
      button.classList.add('active');
      hint.hidden = false;
      document.body.classList.add('exploring');
    }
    button.onclick = enter;
    el('leaveExplore').onclick = () => el('homeView').click();
    el('views').addEventListener(
      'click',
      (e) => {
        if (e.target.closest('button') !== button) exit();
      },
      true
    );
    el('followCam').addEventListener('change', () => {
      if (active) el('homeView').click();
    });
    window.addEventListener('keydown', (event) => {
      if (event.altKey || event.metaKey || event.ctrlKey || document.body.classList.contains('chart-open')) return;
      if (event.code === 'Escape' && active) {
        el('homeView').click();
        return;
      }
      if (event.target.matches('input,select,textarea,[contenteditable=true]')) return;
      if (event.code === (env.harborMode ? 'KeyV' : 'KeyF') && !event.repeat) {
        event.preventDefault();
        if (active) el('homeView').click();
        else button.click();
      }
      if (active && bindings.includes(event.code)) {
        event.preventDefault();
        keys.add(event.code);
      }
    });
    window.addEventListener('keyup', (e) => keys.delete(e.code));
    window.addEventListener('blur', reset);
    document.addEventListener('visibilitychange', reset);
    canvas.addEventListener('pointerdown', (e) => {
      if (!active) return;
      drag = { x: e.clientX, y: e.clientY };
      canvas.setPointerCapture(e.pointerId);
    });
    canvas.addEventListener('pointermove', (e) => {
      if (!drag || !active) return;
      yaw -= (e.clientX - drag.x) * 0.004;
      pitch = Math.max(-1.54, Math.min(1.54, pitch - (e.clientY - drag.y) * 0.004));
      drag.x = e.clientX;
      drag.y = e.clientY;
    });
    canvas.addEventListener('lostpointercapture', () => (drag = null));
    function update(now) {
      if (!active) return;
      const h = Math.max(0, Math.min(0.08, (now - last) * 0.001));
      last = now;
      if (document.body.classList.contains('chart-open')) reset();
      const held = (key) => Number(keys.has(key));
      const ahead = held('KeyW') - held('KeyS'),
        right = held('KeyD') - held('KeyA');
      const vertical = (held('ArrowUp') || held('KeyE')) - (held('ArrowDown') || held('KeyQ'));
      const fast = held('ShiftLeft') || held('ShiftRight');
      const speed = (point.z < 0 ? 2.2 : 4.5) * (fast ? 3.5 : 1);
      const c = Math.cos(yaw),
        s = Math.sin(yaw);
      aim
        .set(c * ahead + s * right, s * ahead - c * right, vertical)
        .normalize()
        .multiplyScalar(speed);
      velocity.lerp(aim, 1 - Math.exp(-h * 9));
      point.addScaledVector(velocity, h);
      const ground = env.seabedZ(point.x, point.y) + 0.48;
      if (point.z < ground) {
        point.z = ground;
        velocity.z = Math.max(0, velocity.z);
      }
      // Keep the camera above the actual island surface when crossing land.
      for (const island of env.islands) {
        const x = (point.x - island.x) / island.rx,
          y = (point.y - island.y) / island.ry;
        const r = Math.hypot(x, y),
          a = Math.atan2(y, x);
        if (r > 1.15) continue;
        const radius = 1 + 0.042 * Math.sin(5 * a) + 0.035 * Math.cos(9 * a) + 0.023 * Math.cos(16 * a);
        const f = Math.min(1, r / radius);
        const z =
          island.h * (0.96 - 0.32 * f - 0.54 * f ** 4) +
          f * (0.76 * Math.sin(3 * a + f) + 0.43 * Math.cos(7 * a - f) + 0.19 * Math.cos(17 * a + f * 4));
        point.z = Math.max(point.z, (island.lighthouse && f < 0.62 ? 5.4 : z) + 1.5 - 38 * Math.max(0, r - 0.9));
      }
      if (point.z > 0)
        for (const o of env.station.footprints) {
          if (Math.abs(point.x - o.x) < o.w && Math.abs(point.y - o.y) < o.d) point.z = Math.max(point.z, 2.55);
        }
      camera.position.copy(point);
      aim.set(c * Math.cos(pitch), s * Math.cos(pitch), Math.sin(pitch)).add(point);
      camera.lookAt(aim);
      if (now >= readAt) {
        el('exploreZ').textContent = (point.z < 0 ? '水下 ' : '高度 ') + Math.abs(point.z).toFixed(1) + ' m';
        readAt = now + 110;
      }
    }
    return {
      exit,
      update,
      enter,
      get active() {
        return active;
      }
    };
  };
})(window);
