(function (global) {
  'use strict';
  global.createSurveyPanel = function (el) {
    const auto = el('autoPilot');
    const mode = el('surveyMode');
    let active = false,
      readAt = 0;
    const fmt = {
      surveySpeed: (v) => v.toFixed(1),
      surveyHeading: (v) => v + '°',
      shaftRPM: (v) => v,
      currentSpeed: (v) => v.toFixed(2),
      currentBearing: (v) => v + '°'
    };
    for (const [id, format] of Object.entries(fmt)) {
      const input = el(id);
      input.oninput = () => (el(id + 'V').textContent = format(+input.value));
      input.oninput();
    }
    function sync() {
      const pilot = auto.checked;
      el('surveyPanel').hidden = el('currentPanel').hidden = !active;
      el('thrust').parentElement.hidden = active;
      el('rudder').parentElement.hidden = active && pilot;
      mode.parentElement.hidden = !pilot;
      el('surveySpeed').parentElement.hidden = !pilot;
      el('surveyHeading').parentElement.hidden = !pilot || mode.value === 'route';
      el('shaftRPM').parentElement.hidden = pilot;
    }
    mode.onchange = sync;
    auto.addEventListener('change', sync);
    function command(b, cmd, env, bottom) {
      const angle = (Number(el('currentBearing').value) * Math.PI) / 180;
      cmd.currentN = Number(el('currentSpeed').value) * Math.cos(angle);
      cmd.currentE = Number(el('currentSpeed').value) * Math.sin(angle);
      cmd.bottom = bottom;
      cmd.targetDepth = bottom.depth(
        b,
        Number(el('depth').value),
        el('terrainFollow').checked ? Number(el('clearance').value) : null
      );
      if (!auto.checked) {
        cmd.rpm = Number(el('shaftRPM').value);
        return;
      }
      cmd.targetSpeed = Number(el('surveySpeed').value);
      if (mode.value === 'heading') {
        cmd.heading = (Number(el('surveyHeading').value) * Math.PI) / 180;
      } else {
        const [e, n] = env.pipelinePoints[env.pipeIdx];
        const track = Math.atan2(e - b.east, n - b.north);
        const cross = cmd.currentE * Math.cos(track) - cmd.currentN * Math.sin(track);
        cmd.heading = track - Math.asin(Math.max(-0.8, Math.min(0.8, cross / Math.max(0.4, cmd.targetSpeed))));
      }
    }
    function show(b, now) {
      if (now < readAt) return;
      readAt = now + 105;
      const degrees = (x) => ((x * 180) / Math.PI).toFixed(1) + '°';
      const alt = b.z - terrain.seabedZ(b.east, b.north);
      el('altitude').textContent = alt.toFixed(2);
      el('altText').classList.toggle('low', alt < 1.35);
      el('shaftReadout').textContent =
        Math.round(b.rpm) +
        ' rpm  ·  ' +
        b.prop.thrust.toFixed(1) +
        ' N  ·  反扭矩 ' +
        (-b.prop.torque).toFixed(2) +
        ' N·m';
      el('finReadout').textContent = '方向舵 ' + degrees(b.rudder) + '  ·  升降舵 ' + degrees(b.elevator);
      el('speedReadout').textContent =
        '对水 ' + b.u.toFixed(2) + ' m/s  ·  对地 ' + Math.hypot(b.groundE || 0, b.groundN || 0).toFixed(2) + ' m/s';
      const status = el('surveyState');
      status.textContent = b.contact
        ? b.contact + '接触'
        : b.limiting
          ? b.limiting + '净空限制'
          : b.stall
            ? '尾舵失速'
            : Math.abs(b.u) < 0.26
              ? '低速 · 舵效不足'
              : '深度 ' + (-b.z).toFixed(2) + ' m  ·  离底 ' + alt.toFixed(2) + ' m';
      status.toggleAttribute('data-warn', !!(b.contact || b.limiting || b.stall));
    }
    let terrain;
    return {
      command,
      show,
      get hold() {
        return active && mode.value === 'heading';
      },
      select(enabled, env) {
        active = enabled;
        terrain = env;
        readAt = 0;
        sync();
      }
    };
  };
})(window);
