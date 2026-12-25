// The scene owns physics and camera poses. This module only manages their controls.
window.setupInstruments = function (el) {
  const hud = el('hud'),
    views = el('views'),
    body = document.body;
  const panels = [...hud.querySelectorAll('[data-panel]')];
  const cameras = () => [...views.querySelectorAll('button:not([hidden])')];
  const visible = () =>
    body.classList.contains('instruments') &&
    !body.classList.contains('clean') &&
    !body.classList.contains('chart-open');
  function showPanel(name) {
    for (const button of panels) {
      const on = button.dataset.panel === name;
      button.classList.toggle('active', on);
      button.setAttribute('aria-pressed', String(on));
      el(button.dataset.panel).hidden = !on;
    }
    hud.scrollTop = 0;
  }
  function showViews(on) {
    views.hidden = !on;
    el('chooseView').setAttribute('aria-expanded', String(on));
  }
  function settings(on) {
    hud.hidden = !on;
    el('openPanel').setAttribute('aria-expanded', String(on));
    if (on) showViews(false);
  }
  function monitor(on) {
    body.classList.toggle('instruments', on);
    el('monitorToggle').setAttribute('aria-expanded', String(on));
    if (on) {
      settings(false);
      showViews(false);
    }
  }
  for (const tab of panels) tab.onclick = () => showPanel(tab.dataset.panel);
  showPanel('driveSettings');
  el('fold').onclick = () => settings(false);
  el('openPanel').onclick = () => settings(hud.hidden);
  el('vesselReadout').onclick = () => {
    showPanel('driveSettings');
    settings(true);
  };
  el('monitorToggle').onclick = () => monitor(!visible());
  el('chooseView').onclick = () => showViews(views.hidden);
  function cycle(step) {
    const all = cameras();
    let index = all.findIndex((b) => b.classList.contains('active'));
    if (index < 0) index = 0;
    all[(index + all.length + step) % all.length]?.click();
  }
  el('prevCamera').onclick = () => cycle(-1);
  el('nextCamera').onclick = () => cycle(1);
  function syncView() {
    const key = document.querySelector('.vessel-tabs .active');
    const camera = cameras().find((b) => b.classList.contains('active'));
    el('viewName').textContent = camera?.textContent.trim() || '自由视角';
    if (key)
      el('boatLabel').textContent = body.classList.contains('trialMode') ? 'OT-01 · Otter' : body.classList.contains('teamMode')
        ? '母船 · ' + el('leadLengthV').textContent + ' m'
        : key.firstChild.textContent.trim();
  }
  new MutationObserver(syncView).observe(views, {
    subtree: true,
    attributes: true,
    attributeFilter: ['class', 'hidden']
  });
  views.addEventListener('click', () => {
    showViews(false);
    syncView();
  });
  document.addEventListener('pointerdown', (e) => {
    if (!e.target.closest('#views,#cameraBar')) showViews(false);
    if (!e.target.closest('#hud,#openPanel,#vesselReadout')) settings(false);
  });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (!hud.hidden) {
      settings(false);
      el('openPanel').focus();
    } else if (!views.hidden) showViews(false);
    else if (visible()) monitor(false);
  });
  let next = 0;
  function refresh(now, boat) {
    if (now < next) return;
    next = now + 90;
    const bearing = ((((boat.heading * 180) / Math.PI) % 360) + 360) % 360;
    el('readSpeed').textContent = boat.u.toFixed(1);
    el('readBearing').textContent = (Math.round(bearing) % 360).toString().padStart(3, '0');
    el('needle').setAttribute('transform', 'rotate(' + bearing + ' 22 22)');
  }
  return { syncView, refresh, visible };
};
