// Keep the original ambience, chart and boarding handlers attached to their
// controls. The standalone viewer has no chart, so supply its own disclosure.
window.setupSceneActions = function () {
  const $ = id => document.getElementById(id);
  let toggle = $('suiteToggle'), menu = $('suiteMenu');
  if (!toggle) {
    toggle = Object.assign(document.createElement('button'), {id:'suiteToggle', textContent:'···'});
    menu = Object.assign(document.createElement('div'), {id:'suiteMenu', hidden:true});
    $('actions').append(toggle);
    document.body.append(menu);
    toggle.setAttribute('aria-expanded', 'false');
    toggle.onclick = () => {
      menu.hidden = !menu.hidden;
      toggle.setAttribute('aria-expanded', String(!menu.hidden));
    };
    document.addEventListener('pointerdown', e => {
      if (!menu.hidden && !menu.contains(e.target) && !toggle.contains(e.target)) toggle.click();
    });
  }
  toggle.title = '更多';
  toggle.setAttribute('aria-label', toggle.title);
  toggle.setAttribute('aria-controls', menu.id);
  const ambience = document.createElement('div');
  ambience.id = 'sceneAmbience';
  ambience.setAttribute('role', 'group');
  ambience.setAttribute('aria-label', '环境');
  ambience.append($('ambienceAudio'), $('ambienceNight'));
  menu.prepend(ambience);
  document.addEventListener('keydown', e => {
    if (e.key !== 'Escape' || menu.hidden) return;
    e.stopPropagation();
    toggle.click();
    toggle.focus();
  }, true);
  toggle.addEventListener('click', e => {
    if (!menu.hidden && !e.detail) $('ambienceAudio').focus();
  });

  const tasks = document.createElement('div');
  tasks.id = 'sceneTasks';
  if ($('routeStop')) tasks.append($('routeStop'));
  tasks.append($('captainPrompt'));
  document.body.append(tasks);
};
