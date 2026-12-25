// The managed fleet remains in station.html. These commands only move the local
// simulated hull. The planner accepts ENU metres, not pixels or GPS coordinates.
function createCoastalChart(ctx) {
  const { el, env, site, sensors, scene, T, shore, captain, current, takeControl, resume, restoreControl, navigateScene, berthExit } = ctx;
  const treasure = () => ctx.sparks?.points || [];
  const shell = el('chartShell'),
    canvas = el('navMap'),
    g = canvas.getContext('2d');
  const state = {
    centerEastM: 0,
    centerNorthM: 0,
    pixelsPerMeter: 3,
    waypoints: [],
    vessels: [],
    selectedWaypointIndex: -1
  };
  const map = operatorMap(canvas, state),
    route = state.waypoints,
    track = [];
  const xy = (p) => map.worldToScreen(p[0], p[1]);
  const anchor = () => [current().boat.east, current().boat.north];
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const fmt = (x) => x.toFixed(1);
  // The formation owns all three planar controllers while the team is active.
  const supported = () => !current().team && current().spec.mode === 'surface';
  let motion = null,
    request = null,
    prior = null,
    path = [],
    lastDraw = 0,
    folio, target=null, lastSea=-Infinity, printId='';
  const player=()=>captain?.fix;
  const focus=()=>{const p=player();return p?[p.x,p.y]:anchor();};
  shell.insertAdjacentHTML('beforeend',`
    <button type="button" id="stowChart" title="返回三维场景 (Esc)">收起 <span aria-hidden="true">×</span></button>
    <div id="paperGuide">
      <span id="paperHint" role="status"></span>
      <button type="button" id="blinkHere">闪现至此 <kbd>F</kbd></button>
      <button type="button" id="folioDesk" aria-controls="chartDesk" aria-expanded="false">航线控制</button>
    </div>`);
  function desk(show){
    shell.classList.toggle('folio-desk',show);
    printId='';
    el('folioDesk').setAttribute('aria-expanded',String(show));
    el('folioDesk').textContent=current().team?'编队信息':'航线控制';
  }
  el('folioDesk').onclick=()=>desk(!shell.classList.contains('folio-desk'));
  el('stowChart').onclick=close;
  const hint=(text)=>{if(el('paperHint').textContent!==text)el('paperHint').textContent=text;};
  function chooseTarget(x,y,star){
    target=captain.landing(x,y);
    el('blinkHere').disabled=!target;
    if(!target)return hint('附近没有安全落点，请重新点选');
    const name=Math.hypot(target.x+42,target.y-31.72)<1?'灯塔岛南滩':
      Math.hypot(target.x-49.5,target.y+38)<1?'场站岛栈桥':
      (target.wet?'游泳':'步行')+' · E '+fmt(target.x)+'  N '+fmt(target.y);
    if(star && Math.hypot(target.x-star.x,target.y-star.y)<1.4)
      hint('闪现到金星处拾取宝物');
    else hint((treasure().length?'金星标记宝物  ·  ':'点图选落点  ·  ')+name);
  }
  function blink(){
    if(!player()||!target||shell.hidden)return;
    if(captain.blink(target.x,target.y))close();
    else hint('此处暂时无法落脚，请另选位置');
  }
  el('blinkHere').onclick=blink;
  function style(){
    const p=player(), team=current().team;
    shell.classList.add('treasure');
    document.body.classList.add('reading-chart');
    el('returnSea').textContent='收起面板';
    el('locate').textContent=el('locate').title=p?'定位自己':team?'定位艇群':'定位本艇';
    el('blinkHere').hidden=!p;
    el('folioDesk').hidden=!!p;
    desk(false);printId='';
    canvas.setAttribute('aria-label','北向上手绘航海图，拖动平移，滚轮缩放。'+
      (treasure().length?'金色四芒星标记宝物，靠近即可拾取。':'')+
      (p?'点选位置后按 F 闪现。':team?'点选艇位。':'点图添加航点。'));
    folio??=seaFolio(T,canvas,el('chartSea'),env,site);
    if(p){
      const beach=shore.light?.beach;
      const spot=beach&&!shore.light.nearIsland(p.x,p.y)?beach:shore.spawn;
      chooseTarget(spot.x,spot.y);
    }else hint(team?'点选艇位查看编队':supported()?'点图添加航点 · 拖动平移 · 滚轮缩放':'拖动平移 · 滚轮缩放');
  }
  function drawPaper(w,h,team){
    const p=player(),start=focus(),ships=team?team.members.map(m=>m.boat):[current().boat];
    const plan=motion?.mode==='auto'&&path.length?path.slice(motion.route_index):route;
    const member=team?.members[followed];
    const trail=p?(target?[start,[target.x,target.y]]:[]):member?.target?
      [[member.boat.east,member.boat.north],member.target]:[start,...plan];
    const stars=treasure();
    const id=[canvas.width,canvas.height,state.pixelsPerMeter,state.centerEastM,state.centerNorthM,stars.map(s=>s.id),
      trail.flat(),p?.yaw,route.flat(),followed,team?.mode,team?.spacing,...ships.map(b=>[b.east,b.north,b.heading].map(n=>n.toFixed(3)))].join('|');
    const detail= !p && !team && shell.classList.contains('folio-desk');
    if(id===printId && !(detail&&sensors.enabled))return;
    printId=id;
    folio.draw(g,w,h,state,xy,{player:p,ships,stars,trial:encounter(team)?trial:null,trail,team,courses,followed,track,
      detail,sensors,clearances,pipeline:current().spec.mode==='uuv'?env.pipelinePoints:null,waypoints:p?[]:route});
  }
  const nav = document.querySelector('header nav');
  nav.insertAdjacentHTML(
    'beforeend',
    '<button id="nav" aria-expanded="false"><svg viewBox="0 0 24 24"><path d="M3 5l6-2 6 2 6-2v16l-6 2-6-2-6 2zM9 3v16M15 5v16"/></svg>航海图</button>'
  );
  el('actions').insertAdjacentHTML('afterbegin', '<button id="routeStop" hidden>停车</button>');
  el('actions').insertAdjacentHTML(
    'beforeend',
    '<button id="suiteToggle" title="试验场景和管理后台" aria-label="试验场景和管理后台" aria-expanded="false">···</button>'
  );
  function menu(open) {
    el('suiteMenu').hidden = !open;
    el('suiteToggle').setAttribute('aria-expanded', String(open));
  }
  el('suiteToggle').onclick = () => menu(el('suiteMenu').hidden);
  // Keep the active WebGL context and the weather when switching equipment.
  // The actual href remains available for copying and opening in a new tab.
  for (const link of el('suiteMenu').querySelectorAll('a[href^="?"]')) {
    link.addEventListener('click', (e) => {
      if (!navigateScene || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || e.button) return;
      e.preventDefault();
      const params = new URL(link.href).searchParams;
      menu(false);
      navigateScene(params.get('scene'), params.get('vessel'));
    });
  }
  document.addEventListener('pointerdown', (e) => {
    if (!e.target.closest('#suiteMenu,#suiteToggle')) menu(false);
  });
  function note(text, kind = '') {
    el('planNote').textContent = text;
    el('planNote').dataset.kind = kind;
    if(!shell.hidden&&!player()&&kind==='bad')hint(text);
  }
  function guidance() {
    if (current().team) return '';
    if(current().spec.mode==='air')return '四旋翼使用独立飞行控制。切换到机动船型可下达航线。';
    if (!supported())
      return current().spec.mode === 'uuv'
        ? '水下巡检沿管道自主航行。切换到机动船型可下达航线。'
        : '帆船由风向和舵角控制。切换到机动船型可下达航线。';
    if (env.harborMode) return '点选开阔水域的航点。泊内起航会先沿中线驶出，再转向目标。';
    return '点图添加航点，选择编号可修改坐标。规划范围为东西、南北各 ±96 m。';
  }
  // Approximate the new geometry with the existing planner's buffered obstacle
  // classes. Never send the old station's islands or localStorage positions.
  function obstacles() {
    const out = {};
    let i = 0;
    const add = (type, x, y) => (out[type + ++i] = [+x.toFixed(2), +y.toFixed(2)]);
    for (const r of env.reefs) add('Reef', r.x, r.y);
    for (const b of env.buoyCoords) add('Buoy', b.x, b.y);
    for (const island of env.islands) {
      add('Reef', island.x, island.y);
      for (let j = 0; j < 8; j++) {
        const a = (j * Math.PI) / 4;
        add('Reef', island.x + (island.rx - 5) * Math.cos(a), island.y + (island.ry - 5) * Math.sin(a));
      }
    }
    for (const { x, y, w, d } of site.footprints) {
      const nx = Math.ceil(w / 3),
        ny = Math.ceil(d / 3);
      for (let a = 0; a < nx; a++)
        for (let b = 0; b < ny; b++)
          add('ShipYacht', x + w * ((2 * a + 1) / nx - 1), y + d * ((2 * b + 1) / ny - 1));
    }
    add('ShipYacht', 11, -78);
    return out;
  }
  const objects = obstacles();
  // Mirrors the safety margins used by packaging/cloud/planner.py. The ROS
  // response remains authoritative even when this hint is visible.
  const clearances = Object.entries(objects).map(([id, point]) => ({
    point,
    radius: id.startsWith('Reef') ? 10.5 : id.startsWith('Buoy') ? 4.5 : 8.1
  }));
  function inBuffer(p) {
    return clearances.some(({ point, radius }) => dist(point, p) < radius);
  }
  const lineMat = new T.LineDashedMaterial({
    color: 0x72fadd,
    dashSize: 0.63,
    gapSize: 0.36,
    depthTest: false,
    transparent: true,
    opacity: 0.82,
    depthWrite: false
  });
  const line = new T.Line(new T.BufferGeometry(), lineMat);
  line.visible = false;
  line.renderOrder = 13;
  line.frustumCulled = false;
  scene.add(line);
  function setPath(points) {
    path = points;
    line.visible = !!points.length;
    if (!line.visible) return;
    const vertices = [anchor(), ...points].map((p) => new T.Vector3(...p, 0.19));
    line.geometry.dispose();
    line.geometry = new T.BufferGeometry().setFromPoints(vertices);
    line.computeLineDistances();
  }
  function select(i) {
    state.selectedWaypointIndex = i;
    el('waypoint').hidden = i < 0;
    if (i >= 0) {
      desk(true);
      el('east').value = route[i][0];
      el('north').value = route[i][1];
    }
    Array.from(el('chartRows').children).forEach((row, k) => row.classList.toggle('active', k === i));
    if (i >= 0) el('chartRows').children[i]?.scrollIntoView({ block: 'nearest' });
    draw();
  }
  function controls() {
    el('sendRoute').disabled = !supported() || !route.length || !!request || motion?.mode === 'auto';
    el('sendRoute').textContent = request ? '规划中…' : motion?.mode === 'auto' ? '正在执行' : '规划并执行';
    el('chartStop').disabled = !supported();
    el('routeStop').hidden = !request && motion?.mode !== 'auto';
    el('clearRoute').disabled = !route.length;
  }
  function rows() {
    el('routeCount').textContent = '目标航点 · ' + route.length + '/32';
    const box = el('chartRows');
    box.replaceChildren();
    route.forEach(([x, y], i) => {
      const row = document.createElement('button');
      row.innerHTML =
        '<b>' +
        String(i + 1).padStart(2, '0') +
        '</b><span>E ' +
        fmt(x) +
        '</span><span>N ' +
        fmt(y) +
        '</span><small>编辑</small>';
      row.onclick = () => select(i);
      box.append(row);
    });
    select(-1);
    controls();
  }
  function release() {
    request?.abort();
    request = null;
    motion = null;
    prior = null;
    setPath([]);
    controls();
  }
  function reset() {
    const restore = prior;
    release();
    if (restore) restoreControl(restore);
    route.length = 0;
    track.length = 0;
    rows();
    close();
  }
  function hold() {
    if (!supported()) return;
    prior ??= { auto: el('autoPilot').checked, thrust: el('thrust').value, rudder: el('rudder').value };
    takeControl();
    const { boat } = current();
    boat.u = boat.v = boat.r = 0;
    motion = {
      mode: 'stop',
      east: boat.east,
      north: boat.north,
      yaw: Math.PI / 2 - boat.heading,
      speed: 0,
      depth: 0,
      target: 0,
      route_index: 0,
      route: []
    };
  }
  function stop() {
    if (!supported()) return;
    request?.abort();
    request = null;
    hold();
    setPath([]);
    controls();
    note('已停车。调整推力或开启自主导航可重新接管。');
  }
  function edited() {
    if (request || motion?.mode === 'auto') stop();
    setPath([]);
    rows();
    const blocked = route.findIndex(inBuffer);
    if (blocked >= 0) note('航点 ' + (blocked + 1) + ' 位于避让区，请点选编号修改坐标。', 'bad');
    else note(route.length ? '航点已更新，提交后将重新规划航线。' : guidance());
  }
  function valid(p) {
    return Array.isArray(p) && p.length === 2 && p.every((v) => Number.isFinite(v) && Math.abs(v) <= 96);
  }
  async function submit() {
    if (!supported() || !route.length || request || motion?.mode === 'auto') return;
    if (!valid(anchor())) {
      note('本艇在试验区外，请重置位姿。', 'bad');
      return;
    }
    hold();
    const blocked = route.findIndex(inBuffer);
    const exit = berthExit?.();
    const start = exit ? exit.gate : anchor();
    if (blocked >= 0 || inBuffer(start)) {
      controls();
      note(blocked >= 0 ? '航点 ' + (blocked + 1) + ' 位于避让区，请移动该航点。已停车。'
        : '起点没有安全通道，请先对正泊位或驶至开阔水域。已停车。', 'bad');
      return;
    }
    select(-1);
    setPath([]);
    const ticket = new AbortController();
    request = ticket;
    controls();
    note('本艇停稳，正在检查航线…');
    const timeout = setTimeout(() => ticket.abort(), 7000);
    try {
      const result = await fetch('/api/plan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ start, route, objects }),
        signal: ticket.signal
      });
      if (!result.ok)
        throw new Error(
          result.status === 422 ? '起点或航点靠近障碍物，请移至开阔水域。' : '规划服务暂不可用，请稍后重试。'
        );
      const data = await result.json();
      if (request !== ticket) return;
      if (
        !Array.isArray(data.path) ||
        !data.path.length ||
        !data.path.every(valid) ||
        dist(data.path.at(-1), route.at(-1)) > 0.01
      )
        throw new Error('未获得试验区内的有效航线。');
      motion.exit = exit;
      motion.route = exit ? [exit.gate, ...data.path] : data.path;
      motion.source =
        data.engine === 'local planner' ? '本地航线' : /^ROS\s*2\b/i.test(data.engine) ? 'ROS 2 航线' : '规划航线';
      motion.mode = 'auto';
      setPath(motion.route);
      resume();
      note(progress(), 'ok');
    } catch (error) {
      if (request === ticket)
        note((error.name === 'AbortError' ? '规划超时。' : error.message) + '已保持停车。', 'bad');
    } finally {
      clearTimeout(timeout);
      if (request === ticket) {
        request = null;
        controls();
      }
    }
  }
  function progress() {
    if (request && motion?.mode !== 'auto') return '航线规划中 · 已停车';
    if (motion?.complete) return '航线完成 · 已停车';
    if (motion?.mode !== 'auto') return '航线停车 · 手动待命';
    if (motion.exit && motion.route_index === 0) {
      return motion.exit.id + (motion.exit.reverse ? ' · 倒车离泊' : ' · 沿中线离泊');
    }
    return motion.source + ' · ' + (motion.route_index + 1) + ' / ' + motion.route.length;
  }
  function advance(boat, dt) {
    // Drive the gate as a real first leg, never teleport the boat to the
    // planner's start. For stern-first departures steer the course over ground.
    const astern = motion.exit?.reverse && motion.route_index === 0;
    if (astern) motion.yaw += Math.PI;
    advanceLite(motion, 'asv', dt);
    if (astern) {
      motion.yaw -= Math.PI;
      if (motion.route_index > 0) motion.speed = 0;
    }
    boat.east = motion.east;
    boat.north = motion.north;
    boat.heading = Math.PI / 2 - motion.yaw;
    boat.u = astern ? -motion.speed : motion.speed;
    boat.v = boat.r = 0;
    if (motion.complete && line.visible) {
      motion.speed = boat.u = 0;
      line.visible = false;
      note(progress(), 'ok');
      controls();
    }
  }
  el('chartStop').onclick = el('routeStop').onclick = stop;
  el('sendRoute').onclick = submit;
  el('clearRoute').onclick = () => {
    route.length = 0;
    edited();
  };
  el('waypoint').onsubmit = (e) => {
    e.preventDefault();
    const i = state.selectedWaypointIndex;
    const point = [el('east').valueAsNumber, el('north').valueAsNumber];
    if (i < 0 || !valid(point)) return;
    route[i] = point;
    edited();
  };
  el('remove').onclick = () => {
    if (state.selectedWaypointIndex >= 0) {
      route.splice(state.selectedWaypointIndex, 1);
      edited();
    }
  };
  // Cache the same bathymetry the AUV uses. Depth bands and isolines are
  // visual aids only, not a navigational hydrographic survey.
  const fleetModes = [...el('fleetModes').querySelectorAll('[data-shape]')];
  const encounter = (team) => team?.members.length > 3;
  const trial = { east: -145, north: 0, side: 100, radius: 45 };
  let followed = null,
    planKey = '',
    courses = [],
    fleetRows = [];
  for (const button of fleetModes) {
    button.onclick = () => {
      if (!current().team || encounter(current().team)) return;
      document.querySelector('#formationMode [data-mode="' + button.dataset.shape + '"]').click();
      draw();
    };
  }
  function teamDesk(team) {
    followed = null;
    planKey = '';
    const trialMode = encounter(team);
    shell.classList.toggle('chartTeam', !!team);
    shell.classList.toggle('chartTrial', trialMode);
    el('fleetModes').hidden = trialMode;
    el('encounterGap').hidden = !trialMode;
    el('fleetMission').textContent = trialMode ? '会遇试验' : '北侧环线';
    el('fleetMetric').textContent = trialMode ? '剩余 (m)' : '偏差 (m)';
    el('fleetIdentity').textContent = trialMode ? '艇号与状态' : '艇号与任务';
    el('fleetPlan').textContent = trialMode ? '目标方向' : '计划航线';
    el('fleetSymbol').textContent = trialMode ? '正在让行' : '雷达回波';
    el('fleetHelp').textContent = trialMode
      ? '点选艇位或艇号查看目标。拖动海图可取消跟随。'
      : '选择艇号可跟随该艇。拖动海图可取消跟随。';
    el('fitFleet').textContent = trialMode ? '试验区' : '环线';
    el('fitFleet').hidden = el('fleetKey').hidden = el('fleetDesk').hidden = !team;
    el('chartKey').hidden = !!team;
    el('chartHeading').textContent = trialMode ? '多艇会遇' : team ? '编队任务' : '航线控制';
    el('chartDesk').setAttribute('aria-label', el('chartHeading').textContent);
    el('locate').textContent = el('locate').title = trialMode ? '定位艇群' : team ? '定位编队' : '定位本艇';
    el('fleetRows').replaceChildren();
    fleetRows = [];
    if (!team) return;
    for (const m of team.members) {
      const button = document.createElement('button');
      button.innerHTML = '<span><b></b><small></small></span><span></span><span></span>';
      button.querySelector('b').textContent = m.id;
      button.style.setProperty('--boat', m.color);
      button.title = '跟随' + m.id;
      button.onclick = () => {
        if (followed === m.i) return fitFleet();
        focusFleet(m.i);
      };
      el('fleetRows').append(button);
      fleetRows.push(button);
    }
  }
  function focusFleet(index) {
    followed = index;
    if (encounter(current().team)) {
      // Keep the boat and destination in sight together when first selected.
      const group = current().team.members;
      const chosen = group[index];
      const coords = chosen
        ? [[chosen.boat.east, chosen.boat.north], chosen.target]
        : group.map((m) => [m.boat.east, m.boat.north]);
      const xs = coords.map((p) => p[0]),
        ys = coords.map((p) => p[1]);
      state.pixelsPerMeter = Math.max(
        1,
        Math.min(
          20,
          (canvas.clientWidth - 56) / (Math.max(...xs) - Math.min(...xs) + 6),
          (canvas.clientHeight - 115) / (Math.max(...ys) - Math.min(...ys) + 6)
        )
      );
      return draw();
    }
    state.pixelsPerMeter = Math.max(5, Math.min(22, canvas.clientWidth / 35, canvas.clientHeight / 39));
    draw();
  }
  function drawFleet(team) {
    if (encounter(team)) return drawEncounter(team);
    const plan = team.mode + '/' + team.spacing;
    if (plan !== planKey) {
      courses = team.members.map((m) => team.course(m.i));
      planKey = plan;
      for (const button of fleetModes)
        button.setAttribute('aria-pressed', String(button.dataset.shape === team.mode));
    }
    const body = el('fleetState');
    body.textContent = team.settled ? '全艇在位' : '调整中';
    body.classList.toggle('adjusting', !team.settled);
    el('fleetLap').textContent = '第 ' + team.lap + ' 圈';
    for (const m of team.members) {
      const {boat,i}=m;
      const row = fleetRows[i];
      row.setAttribute('aria-pressed', String(followed === i));
      row.querySelector('small').textContent = team.role(i);
      row.children[1].textContent = boat.u.toFixed(2);
      row.children[2].textContent = m.error.toFixed(2);
      row.children[2].classList.toggle('adjusting', m.error >= 0.45);
    }
    const focus = team.members[followed] || team.members[0];
    const { east, north } = focus.boat;
    el('fleetReadout').textContent = focus.id + '  ·  E ' + fmt(east) + ' m  ·  N ' + fmt(north) + ' m';
  }
  function drawEncounter(team) {
    const selected = team.members[followed];
    const count = team.members.length;
    const turn = el('fleetState');
    el('fleetLap').textContent = team.arrived + '/' + count + ' 已到达';
    turn.textContent = team.arrived === count ? '全部到达' : team.avoiding + ' 艘让行';
    turn.classList.toggle('adjusting', team.avoiding > 0);
    el('minSeparation').textContent = Number.isFinite(team.minDistance) ? team.minDistance.toFixed(2) + ' m' : '—';
    for (const m of team.members) {
      const row = fleetRows[m.i];
      row.setAttribute('aria-pressed', String(m === selected));
      const status = row.querySelector('small');
      status.textContent = m.arrived ? '到达' : m.avoiding ? '让行' : '航行';
      status.classList.toggle('adjusting', !!m.avoiding && !m.arrived);
      status.classList.toggle('arrived', !!m.arrived);
      row.children[1].textContent = m.boat.u.toFixed(2);
      row.children[2].textContent = fmt(m.distance);
    }
    if(selected){
      const {boat:b,id}=selected;
      const heading = ((Math.round((b.heading * 180) / Math.PI) % 360) + 360) % 360;
      el('fleetReadout').textContent =
        id + ' · 航向 ' + String(heading).padStart(3, '0') + '° · 剩余 ' + fmt(selected.distance) + ' m';
    } else el('fleetReadout').textContent = '100 × 100 m  ·  点选艇位查看目标';
  }
  function draw() {
    if (shell.hidden) return;
    const w = canvas.clientWidth,
      h = canvas.clientHeight,
      dpr = Math.min(2048/Math.max(1,w,h),Math.max(1.75,devicePixelRatio));
    if (!w || !h) return;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    g.setTransform(canvas.width/w,0,0,canvas.height/h,0,0);
    const { team } = current();
    if (team && followed !== null) {
      const group = followed === 'all' ? team.members : [team.members[followed]];
      state.centerEastM = group.reduce((s, m) => s + m.boat.east, 0) / group.length;
      state.centerNorthM = group.reduce((s, m) => s + m.boat.north, 0) / group.length;
      if (encounter(team) && followed !== 'all') {
        state.centerEastM = (state.centerEastM + group[0].target[0]) / 2;
        state.centerNorthM = (state.centerNorthM + group[0].target[1]) / 2;
      }
    }
    if(team)drawFleet(team);
    drawPaper(w,h,team);
    if(team)return;
    const fix=anchor(),{boat}=current();
    const heading=(((boat.heading*180/Math.PI)%360)+360)%360;
    const remaining =
      motion?.mode === 'auto' ? path.slice(motion.route_index) : motion?.complete && path.length ? [] : route;
    const length = remaining.reduce((sum, p, i) => sum + dist(i ? remaining[i - 1] : fix, p), 0);
    el('routeLength').textContent = route.length ? fmt(length) + ' m' : '';
    el('chartSpeed').textContent = fmt(boat.u) + ' m/s';
    el('chartFix').textContent = 'E ' + fmt(fix[0]) + ' m  ·  N ' + fmt(fix[1]) + ' m  ·  ' + fmt(heading) + '°';
    if (motion?.mode === 'auto') note(progress() + ' · 剩余 ' + fmt(length) + ' m', 'ok');
  }
  function fit() {
    followed = null;
    if (encounter(current().team)) {
      const west = trial.east - trial.side / 2;
      state.centerEastM = (96 + west) / 2;
      state.centerNorthM = 0;
      state.pixelsPerMeter = Math.max(0.7, Math.min(canvas.clientWidth / (112 - west), canvas.clientHeight / 201));
      return draw();
    }
    state.centerEastM = 0;
    const team=current().team;
    state.centerNorthM=team?6:-3;
    const w=canvas.clientWidth,h=canvas.clientHeight;
    state.pixelsPerMeter=Math.min(w/202,h/(team?209:183));
    draw();
  }
  function fitFleet() {
    const team = current().team;
    if (!team) return fit();
    followed = null;
    if (encounter(team)) {
      state.centerEastM = trial.east;
      state.centerNorthM = trial.north;
      state.pixelsPerMeter = Math.max(1, Math.min(canvas.clientWidth - 52, canvas.clientHeight - 118) / trial.side);
      return draw();
    }
    // Derive the viewport from the actual track including both outside bends.
    const all = team.members.flatMap((m) => team.course(m.i));
    const east = all.map((p) => p[0]),
      north = all.map((p) => p[1]);
    state.centerEastM = (Math.min(...east) + Math.max(...east)) / 2;
    state.centerNorthM = (Math.min(...north) + Math.max(...north)) / 2;
    state.pixelsPerMeter = Math.max(
      1,
      Math.min(
        (canvas.clientWidth - 80) / (Math.max(...east) - Math.min(...east) + 10),
        (canvas.clientHeight - 120) / (Math.max(...north) - Math.min(...north) + 12)
      )
    );
    draw();
  }
  el('fitFleet').onclick = fitFleet;
  function zoom(f, x = canvas.clientWidth / 2, y = canvas.clientHeight / 2) {
    const p = map.screenToWorld(x, y);
    state.pixelsPerMeter = Math.max(1, Math.min(36, state.pixelsPerMeter * f));
    const q = map.screenToWorld(x, y);
    state.centerEastM += p.eastM - q.eastM;
    state.centerNorthM += p.northM - q.northM;
    draw();
  }
  el('fit').onclick = fit;
  el('closer').onclick = () => zoom(1.5);
  el('farther').onclick = () => zoom(1 / 1.5);
  el('locate').onclick = () => {
    if (current().team) return focusFleet('all');
    [state.centerEastM, state.centerNorthM] = focus();
    state.pixelsPerMeter = Math.max(7, state.pixelsPerMeter);
    draw();
  };
  canvas.onwheel = (e) => {
    e.preventDefault();
    const q=sheetPixel(e);if(q)zoom(Math.exp(-e.deltaY*.0015),q.x,q.y);
  };
  const sheetPixel=e=>folio.pick(e.offsetX,e.offsetY);
  function starAt(tap,waterOnly){
    let best, radius=16;
    for(const star of treasure()){
      if(waterOnly&&!star.wet)continue;
      const p=xy([star.x,star.y]), d=Math.hypot(p.x-tap.x,p.y-tap.y);
      if(d<radius){best=star;radius=d;}
    }
    return best;
  }
  let down;
  canvas.onpointerdown = (e) => {
    if (!e.isPrimary || e.button !== 0) return;
    const q=sheetPixel(e);if(!q)return;
    canvas.setPointerCapture(e.pointerId);
    down={...q,e:state.centerEastM,n:state.centerNorthM};
  };
  canvas.onpointermove = (e) => {
    if (!down || !e.isPrimary) return;
    const q=sheetPixel(e);if(!q)return;
    const dx=q.x-down.x,dy=q.y-down.y;
    if (Math.hypot(dx, dy) > 4) down.pan = true;
    if (!down.pan) return;
    followed = null;
    state.centerEastM = down.e - dx / state.pixelsPerMeter;
    state.centerNorthM = down.n + dy / state.pixelsPerMeter;
    draw();
  };
  canvas.onpointercancel = () => (down = null);
  canvas.onpointerup = (e) => {
    if (!e.isPrimary) return;
    const start = down;
    down = null;
    if (!start || start.pan) return;
    const tap=sheetPixel(e);if(!tap)return;
    if(player()){
      const q=map.screenToWorld(tap.x,tap.y);
      const star=starAt(tap,false);
      chooseTarget(star?.x??q.eastM,star?.y??q.northM,star);
      draw();return;
    }
    const { team } = current();
    if (team) {
      let hit = null,
        nearest = 18;
      for (const m of team.members) {
        const p = xy([m.boat.east, m.boat.north]);
        const d = Math.hypot(tap.x - p.x, tap.y - p.y);
        if (d < nearest) {
          nearest = d;
          hit = m;
        }
      }
      if (hit) {
        focusFleet(hit.i);
        fleetRows[hit.i].scrollIntoView({ block: 'nearest' });
      } else if (followed !== null) fitFleet();
      return;
    }
    if (!supported()) return;
    const i = map.findWaypointAtScreen(tap.x,tap.y);
    if (i !== null) {
      select(i);
      return;
    }
    if (route.length >= 32) {
      note('单条航线最多 32 个目标点。', 'bad');
      return;
    }
    const p = map.screenToWorld(tap.x,tap.y), star=starAt(tap,true),
      point = [+fmt(star?.x??p.eastM), +fmt(star?.y??p.northM)];
    if (!valid(point)) {
      note('请在东西、南北各 ±96 m 范围内选点。','bad');
      return;
    }
    route.push(point);
    hint('已标记 '+route.length+' 个航点 · 打开航线控制执行');
    edited();
    el('chartRows').scrollTop = el('chartRows').scrollHeight;
  };
  function close() {
    shell.hidden = true;
    folio?.hide();target=null;
    document.body.classList.remove('reading-chart');
    down = null;
    document.body.classList.remove('chart-open');
    el('nav').classList.remove('active');
    el('nav').setAttribute('aria-expanded', 'false');
  }
  function open() {
    teamDesk(current().team);
    shell.hidden = false;
    document.body.classList.add('chart-open');
    style();
    el('nav').classList.add('active');
    el('nav').setAttribute('aria-expanded', 'true');
    if (!current().team)
      el('chartVessel').textContent = document.querySelector('.vessel-tabs .active').firstChild.textContent;
    if (!request && !motion && !route.length) note(guidance());
    rows();
    if(encounter(current().team))fitFleet();else fit();
    folio.rise();
  }
  el('nav').onclick = () => (shell.hidden ? open() : close());
  el('returnSea').onclick=()=>desk(false);
  el('chartExplore').onclick=close;
  window.addEventListener('keydown', (e) => {
    if(!shell.hidden){
      if(e.code==='KeyF' && player() && !e.ctrlKey&&!e.altKey&&!e.metaKey){
        e.preventDefault();if(!e.repeat)blink();return;
      }
      if(e.key==='Escape'&&shell.classList.contains('folio-desk'))return desk(false);
    }
    if (e.key === 'Escape') {
      if (!el('suiteMenu').hidden) menu(false);
      else close();
    }
  });
  new ResizeObserver(() => {
    if (!shell.hidden) { if(encounter(current().team))fitFleet();else fit(); }
  }).observe(canvas);
  function update(now) {
    if (now - lastDraw < 90) return;
    lastDraw = now;
    if (current().team) return draw();
    const fix = anchor();
    if (!track.length || dist(fix, track.at(-1)) > 0.15) track.push(fix);
    if (track.length > 1200) track.shift();
    draw();
  }
  return {
    // Keep the blurred sea moving without a full-rate second view.
    showSea(now){
      if(now-lastSea<80)return false;
      lastSea=now;return true;
    },
    get open() {
      return !shell.hidden;
    },
    get engaged() {
      return !!motion;
    },
    get status() {
      return progress();
    },
    reset,
    release,
    advance,
    update
  };
}

// Two layers of ink and fibre on a deformable sheet. Map coordinates always
// belong to the flat sheet. Ray/triangle UVs invert every perspective crease.
function seaFolio(T, canvas, host, env, site) {
  const tau=2*Math.PI, clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
  function dice(seed){
    return ()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296);
  }
  function sheet(w,h){
    const surface=document.createElement('canvas');
    surface.width=w;surface.height=h;
    return surface;
  }
  function vellum(w,h){
    const rand=dice(6891), page=sheet(w,h), c=page.getContext('2d');
    // Vary the length scale of the fibres independently of the fold spacing.
    c.fillStyle='#e3c18a';c.fillRect(0,0,w,h);
    for(const [size,weight] of [[7,.22],[21,.15],[57,.12],[160,.105],[480,.10],[w,.21]]){
      const noise=sheet(size,Math.ceil(size*h/w)),n=noise.getContext('2d');
      const a=n.createImageData(noise.width,noise.height);
      for(let i=0;i<a.data.length;i+=4){
        const v=rand(),v2=v*2-1;
        a.data[i]=138+114*v2;a.data[i+1]=126+118*v2;a.data[i+2]=118+124*v2;a.data[i+3]=255;
      }
      n.putImageData(a,0,0);c.globalCompositeOperation='overlay';c.globalAlpha=weight;
      c.drawImage(noise,0,0,w,h);
    }
    c.globalCompositeOperation='source-over';c.globalAlpha=1;
    function stain(x,y,r,depth){
      const gr=c.createRadialGradient(x,y,0,x,y,r);
      gr.addColorStop(0,'rgba(75,34,4,'+depth+')');
      gr.addColorStop(.64,'rgba(111,48,3,'+depth*.48+')');
      gr.addColorStop(1,'rgba(124,60,3,0)');
      c.fillStyle=gr;c.fillRect(x-r,y-r,r*2,r*2);
    }
    for(let i=0;i<240;i++){
      const x=rand(),y=rand(),edge=Math.min(x,1-x,y,1-y);
      stain(w*x,h*y,(.008+.094*rand())*h,edge<.08?.19:.056);
    }
    for(let i=0;i<3800;i++){
      const x=rand()*w,y=rand()*h;
      c.fillStyle=rand()<.75?'rgba(62,24,3,.18)':'rgba(255,244,203,.43)';
      c.fillRect(x,y,rand()*rand()*3.5+.45,rand()*1.6+.3);
    }
    // Fibrous deckle edge with missing corners, deeper nicks, and a toasted rim.
    const tear=new Path2D();
    for(let edge=0;edge<4;edge++){
      const L=edge%2?h:w,N=Math.floor(L/1.75),r=Math.min(w,h);
      let fray=0;
      const cuts=Array.from({length:23},()=>[rand(),.001+rand()**3*.017,.003+rand()**3*.031]);
      for(let j=0;j<=N;j++){
        const t=j/N;
        fray=fray*.82+(rand()-.5)*3.6;
        let d=r*(.013+.003*Math.sin(t*37+edge)+.002*Math.sin(t*88)+.043*Math.exp(-Math.min(t,1-t)*L/(.023*r)))+fray;
        for(const [a,b,k] of cuts)d+=r*k*Math.max(0,1-Math.abs(t-a)/b);
        const q=t*(L-r*.092)+r*.046;
        if(edge===0)tear.lineTo(q,d);
        if(edge===1)tear.lineTo(w-d,q);
        if(edge===2)tear.lineTo(w-q,h-d);
        if(edge===3)tear.lineTo(d,h-q);
      }
    }
    tear.closePath();
    c.lineJoin='round';
    for(let i=1;i<=38;i++){
      const size=.196*(i/38)**2.38,a=.022+.111*(1-i/38)**4;
      c.lineWidth=Math.min(w,h)*size;
      c.strokeStyle='rgba(90,40,8,'+a+')';c.stroke(tear);
    }
    c.globalCompositeOperation='destination-in';
    c.fillStyle='black';c.fill(tear);
    return page;
  }

  // Every pass has the same seed. Grain, hatching and pencil pressure stay
  // attached to the drawing when the ship moves or the map is dragged.
  function pencil(g,seed=1219){
    const rand=dice(seed),ink='#31251a',red='#a02012';
    g.lineJoin='round';g.lineCap='round';
    function path(pts,width=1,alpha=.82,color=ink){
      const stroke=(n,pressure,opacity)=>{
        g.beginPath();
        let x=pts[0][0],y=pts[0][1];
        g.moveTo(x,y);
        for(let i=1;i<pts.length;i++){
          const [u,v]=pts[i],count=Math.ceil(Math.hypot(u-x,v-y)/4);
          for(let j=1;j<=count;j++)g.lineTo(x+(u-x)*j/count+(rand()-.5)*n,y+(v-y)*j/count+(rand()-.5)*n);
          x=u;y=v;
        }
        g.lineWidth=pressure;g.strokeStyle=color;g.globalAlpha=opacity;g.stroke();
      };
      stroke(.48+width*.25,width*(.8+.34*rand()),alpha);
      if(width>=.95)stroke(width*1.17+.84,width*.49,alpha*.5);
      g.globalAlpha=1;
    }
    const seg=(x,y,X,Y,...s)=>path([[x,y],[X,Y]],...s);
    function oval(x,y,w,h,width=.8,a=.72,start=0,end=tau){
      const pts=[],steps=Math.max(12,Math.ceil(Math.max(w,h)*(end-start)/3));
      for(let i=0;i<=steps;i++){
        const t=start+(end-start)*i/steps;
        pts.push([x+w*Math.cos(t),y+h*Math.sin(t)]);
      }
      path(pts,width,a);
    }
    function words(text,x,y,size,angle=0,latin=false){
      g.save();g.translate(x,y);g.rotate(angle);
      g.font=latin?'italic 600 '+size+'px Garamond,Georgia,serif':size+'px STXingkai,KaiTi,STKaiti,serif';
      g.textAlign='center';g.textBaseline='middle';g.fillStyle=ink;
      if(latin)g.fillText(text,0,0);
      else [...text].forEach((ch,i)=>{
        g.save();g.translate((i-(text.length-1)/2)*size*1.06,rand()*1.3-.7);g.rotate((rand()-.5)*.093);
        g.fillText(ch,0,0);g.globalAlpha=.4;g.fillText(ch,.44,-.38);g.restore();
      });
      g.restore();
    }
    function wave(x,y,r=14,opacity=.56){
      for(let j=0;j<3;j++){
        const pts=[];
        for(let i=0;i<=12;i++)pts.push([x+r*(i/6-1)*(1-.16*j)+j*1.3,y+j*3+1.28*Math.sin(i*1.04+.43*j)]);
        path(pts,.74,opacity-j*.113);
      }
    }
    function pine(x,y,h){
      const lean=(rand()-.5)*h*.16;
      seg(x,y,x+lean,y-h,1.12);
      for(let j=0;j<12;j++){
        const k=j/15,d=(.044+.26*k)*h,L=x+lean*(1-k),M=y-h+k*h;
        for(const sign of [-1,1]){
          const end=L+sign*d*(rand()*.32+.68);
          path([[L,M],[end,M+d*.6],[L+(end-L)*.51,M+d*.39],[L,M+1.7]],.78,.88);
        }
      }
    }
    function rocks(x,y,r){
      g.save();g.translate(x,y);
      for(let j=0;j<3;j++){
        const l=(j-1)*r*.59,w=r*(.33+.27*rand()),h=r*(j===1?1.12:.45+rand()*.36);
        const b=.18*r*(j%2);
        path([[l-w,b],[l-w*.61,b-h*.74],[l+w*.13,b-h],[l+w*.42,b-h*.75],[l+w,b],[l,b+.06*r],[l-w,b]],1.13);
        for(let k=0;k<7;k++)seg(l+w*.13+k*w*.1,b-h*(.93-k*.108),l-w*.33+k*w*.19,b,.65,.69);
      }
      for(let j=0;j<4;j++)seg(-r*(.6+rand()*.72),r*.43+j*2,r*(.55+rand()*.58),r*.42+j*2,.58,.63-j*.095);
      g.restore();
    }
    return {rand,ink,red,path,seg,oval,words,wave,pine,rocks};
  }
  function engraving(g,w,h,scale,xy,trial){
    const {rand,seg,path,oval,words,wave,pine,rocks}=pencil(g);
    const unit=Math.min(w/950,h/615), mobile=w/h<1.14;
    const art=(x,y,s,fn)=>{g.save();g.translate(x,y);g.scale(s,s);fn();g.restore();};
    function rose(){
      const pt=(a,r)=>[r*Math.cos(a),r*Math.sin(a)];
      for(let i=0;i<16;i++){
        const t=i*tau/16;
        seg(...pt(t,51),...pt(t,i%2?142:187),.48,.21);
      }
      for(const r of [36,38,44,49,50])oval(0,0,r,r,r===49?1.15:.57);
      for(let i=0;i<72;i++)seg(...pt(i*tau/72,i%3?41:38),...pt(i*tau/72,44),.72);
      for(let i=0;i<16;i++){
        const t=i*tau/16, r=i%2?29:i%4?44:63;
        const base=pt(t-.24,15),tip=pt(t,r);
        path([base,tip,pt(t+.24,15)],1.07);
        seg(...pt(t,9),...tip,.71);
        for(let j=1;j<=5;j++)seg(...pt(t-.04*j,14),...tip,.7,.78);
      }
      oval(0,0,9,9,1.42);oval(0,0,6,6,.8);oval(0,0,1.8,1.8,1.5);
      ['E','S','W','N'].forEach((ch,i)=>words(ch,...pt(i*Math.PI/2,76),18,0,true));
    }
    function tower(){
      // Masonry courses, a railed lantern, pennant, cottage and stone stair.
      path([[-9,0],[-5,-46],[5,-46],[9,0],[-9,0]],1.47);
      for(let j=0;j<14;j++){
        const r=8.2-j*.22,y=-3.1*j-2;
        seg(-r,y,-r+rand()*r,y-.7,.63,.54);
        for(let l=0;l<3;l++)seg(r*.1,y-l,r,y-l-1.9,.7,.78);
      }
      for(const y of [-14,-28,-39])seg(-2.2,y,-2.2,y+3,1.64);
      path([[-2,-.5],[-2,-6],[0,-7],[2,-6],[2,0]],1.13);
      path([[-6,-46],[-11,-50],[-11,-56],[11,-56],[11,-50],[5,-46]],1.29);
      for(let j=-10;j<=10;j+=2)seg(j,-55,j,-50,.9);
      seg(-11,-50,11,-50,1.9);
      path([[-6,-51],[-6,-62],[6,-62],[6,-51]],1.12);
      for(const j of [-3,0,3])seg(j,-62,j,-52,.84);
      path([[-9,-62],[0,-68],[9,-62],[-9,-62]],1.43);
      for(let i=-6;i<=6;i+=1.8)seg(i,-62,0,-67,.81);
      seg(0,-68,0,-76,1.2);path([[0,-75],[12,-73],[0,-71]]);
      for(const s of [-1,1])for(const d of [-1,1])seg(8*s,-59,51*s,-59+d*6,.61,.52);
      path([[10,-2],[10,-14],[19,-22],[29,-13],[29,-2],[10,-2],[45,-2],[45,-13],[29,-13],[19,-22],[36,-22],[45,-13]],1.13);
      for(let i=0;i<9;i++)seg(21+i*1.8,-21,30+i*1.8,-14,.91);
      for(const x of [16,24,33,39])seg(x,-10,x,-5,2);
      for(let i=0;i<8;i++)seg(-3-i*1.15,2+i*1.53,3-i*.52,2+i*1.53,.93);
      seg(-13,0,-46,1,.88);seg(17,-25,17,-18,2);
    }
    function cliff(r,base){
      // Trace the actual footprint. Ridge contours and opposing hachures
      // imply slope; the paper itself is the only ground colour.
      const a=r.rx*scale,b=r.ry*scale;
      const pt=(t,f)=>{
        const l=f*(1+.072*Math.sin(t*5+r.x)+.049*Math.sin(t*8+r.y)+.038*Math.cos(13*t));
        return [a*l*Math.cos(t),b*l*Math.sin(t)];
      };
      for(const f of [1.27,1.16,1.07,1,.89,.79,.68]){
        const pts=[];
        for(let i=0;i<=105;i++)pts.push(pt(i*tau/105,f));
        if(f===1||f>1)path(pts,f===1?1.56:.75,f===1?.92:f>1.2?.32:.6);
        else path(pts.slice(1,56),.84,.73);
      }
      for(let i=0;i<123;i++){
        const t=i*tau/123;
        if(Math.sin(t)<-.35||Math.abs(t-1.55)<.16)continue;
        seg(...pt(t,.99),...pt(t+.058,.67+.30*rand()),.54+rand()*.49,.74);
      }
      const hill=[[-.95,.15],[-.75,-.19],[-.59,-.24],[-.4,-.49],[-.26,-.25],[-.18,-.34],[.12,-.02],[.44,-.3],[.76,-.12],[.94,.09]];
      path(hill.map(([x,y])=>[x*a,y*b]),1.24);
      for(let i=0;i<49;i++){
        const x=(rand()-.5)*a*1.69;
        seg(x,b*(.53+rand()*.13)-.2*Math.abs(x),x+.17*a,b*(.10+rand()*.29)-.2*Math.abs(x),.67,.65);
      }
      const k=clamp(a/47,.66,2.3);
      for(let i=0;i<11;i++){
        const x=(rand()-.5)*1.7;
        if(r.lighthouse && x>-.24 && x<.64)continue;
        pine(x*a,(-.04+rand()*.29)*b,(16+rand()*19)*k);
      }
      if(r.lighthouse)art(-a*.17,-.19*b,k,tower);
      else for(let i=0;i<6;i++)pine((rand()-.5)*a*1.29,-b*(rand()*.5+.01),(16+rand()*17)*k);
      words(base,r.lighthouse?-a*.82:0,b*1.39+17,clamp(scale*4.65,14,23),-.048);
    }
    function pier(){
      for(const f of site.footprints){
        if(f.x<0)continue;
        const p=xy([f.x-f.w,f.y+f.d]),x=p.x,y=p.y,a=f.w*2*scale,b=f.d*2*scale;
        const long=a>b, skew=Math.min(.12*Math.min(a,b),2.8);
        path([[x,y],[x+a,y],[x+a-skew,y+b],[x-skew,y+b],[x,y]],1.03);
        path([[x-skew,y+b],[x-skew+1,y+b+2],[x+a,y+b+2],[x+a,y]],.78,.77);
        const n=Math.min(65,Math.round(Math.max(a,b)/3.2));
        for(let i=1;i<n;i++){
          const f=i/n;
          if(long)seg(x+a*f,y,x+a*f-skew,y+b,.61,.77);
          else seg(x-f*skew,y+b*f,x+a-skew*f,y+b*f,.61,.71);
        }
        if(long)for(const v of [0,.5,.97]){
          seg(x+v*a,y-1,x+v*a,y+b+4,1.15);
          oval(x+v*a,y-1,1.26,.69,.96);
        }
      }
      const lip=xy([21.2,-35.2]);
      art(lip.x,lip.y,clamp(scale/5,.68,1.82),()=>{
        for(let j=0;j<7;j++)seg(-9+1.6*j,3-j,-7+1.6*j,9-j,.82);
        path([[-9,4],[-9,-4],[2,-11],[2,-3]],1.2);
        path([[-7,10],[-7,2],[4,-5],[4,3]],1.15);
      });
      const p=xy([21,-18]);words('试验码头',p.x,p.y-6,clamp(scale*4.5,14,23),-.049);
    }
    function cutter(){
      // An engraved two-masted cutter in the margin.
      path([[-57,0],[-35,5],[5,5],[51,-1],[39,12],[21,18],[-36,16],[-52,10],[-57,0]],1.8);
      for(let j=0;j<6;j++)seg(-51+j*2,4+j*2,46-j*2,3+j*2,1.2,.86);
      for(let j=-42;j<39;j+=5)seg(j,6,j+2,12,1.18);
      seg(23,5,73,-14,1.38);seg(-50,1,-52,-13,1.45);
      for(const [x,top,width] of [[-23,-61,17],[12,-88,22]]){
        seg(x,5,x,top,1.83);path([[x,top],[x-9,top-1],[x-19,top+3],[x,top+5]],1.12);
        for(let j=0;j<3;j++){
          const y=top+12+j*(-top-14)/3,l=width*(.55+.19*j),h=(-top-20)/3;
          seg(x-l-3,y,x+l+3,y-2,1.42);
          path([[x-l,y],[x-l-4,y+h*.48],[x-l-1,y+h],[x-.6*l,y+h-3],[x+l+1,y+h-4],[x+l+4,y+h*.47],[x+l,y-2]]);
          for(let k=0;k<6;k++)seg(x-l+k*1.54,y+h-3,x-l-1+k*1.38,y+h*.46,.76,.71);
        }
        seg(x,top+8,-51,1,.94);seg(x,top+7,48,1,.74);
      }
      path([[20,-73],[60,-13],[35,-9],[37,-32],[20,-73]],1.16);
      for(let j=0;j<6;j++)seg(36,-11-j*1.8,57-j*1.18,-14-1.8*j,.84);
      for(let i=0;i<16;i++)wave((rand()-.5)*133,17+rand()*14,9+rand()*11,.73);
    }
    function windmill(){
      seg(-2,0,-1,-16,1.36);seg(2,0,1,-16,1.36);
      for(let i=0;i<3;i++){
        const a=.45+i*tau/3,dx=Math.cos(a),dy=Math.sin(a);
        path([[0,-17],[dx*6-dy*2,-17+dy*6+dx*2],[dx*17,-17+dy*17],[0,-17]],.98);
      }
      wave(0,1,12);
    }
    const grid=mobile?40:51;
    for(let i=0;i<Math.ceil(w*h/(grid*grid)*.48);i++){
      const x=rand()*w,y=rand()*h;
      wave(x,y,rand()*10+4,.17+rand()*.23);
    }
    for(const [x,y] of [[.09,.41],[.51,.125],[.71,.48],[.896,.562]]){
      for(let i=0;i<3;i++){
        const X=w*x+i*10,Y=h*y+rand()*9;
        path([[X-4,Y-2],[X,Y+1],[X+4,Y-3]],.96,.73);
      }
    }
    if(!mobile){
      art(w*.866,h*.223,unit*1.07,rose);
      art(w*.131,h*.81,unit*1.02,cutter);
      art(w*.132,h*.178,unit,()=>{
        words('灯塔群岛',0,0,31,-.067);
        words('The Lantern Isles',0,27,16,-.07,true);
        path([[-76,17],[-15,12],[73,7],[51,10]],.96);
        seg(-38,45,36,40,.66);oval(0,43,2,2,.69);
      });
    } else {
      art(w*.826,h*.136,unit*1.35,rose);
      words('灯塔群岛',w*.302,h*.113,clamp(w*.059,14,26),-.054);
      art(w*.188,h*.882,unit*1.2,cutter);
    }
    if(trial){
      const q=xy([trial.east,trial.north]);
      words('会遇试验海域',q.x,q.y-trial.side*scale*.56,16);
    }
    for(const f of env.reefs){
      const p=xy([f.x,f.y]);rocks(p.x,p.y,Math.max(5.5,f.r*scale));
    }
    for(const island of env.islands){
      const p=xy([island.x,island.y]);
      art(p.x,p.y,1,()=>cliff(island,island.lighthouse?'灯塔岛':'场站岛'));
    }
    pier();
    for(const b of env.buoyCoords){
      const p=xy([b.x,b.y]);
      oval(p.x,p.y,3.2,1.52,.92);
      path([[p.x-2,p.y],[p.x,p.y-8],[p.x+2,p.y]],1.04);
      seg(p.x-5,p.y+3,p.x+6,p.y+3,.56);
    }
    const p=xy([11,-78]),q=xy([-44,-56]);
    art(p.x,p.y,clamp(scale/4,.55,2),windmill);
    words('海上风机',p.x+45,p.y-4,13,-.048);
    art(q.x,q.y,clamp(scale/3.5,.53,2.2),()=>{
      for(let i=-3;i<=3;i++)seg(i*9+3,-18,i*9-4,16,1.02);
      for(let j=-3;j<=3;j++)seg(-28-j,5.5*j,26-j,5.5*j,.85);
    });
    words('光伏阵列',q.x,q.y+clamp(scale*7.2,17,66)+13,14,-.061);
  }
  const view=new T.Scene(), eye=new T.PerspectiveCamera(34,1,.1,5);
  eye.position.z=1.66;
  const renderer=new T.WebGLRenderer({alpha:true,antialias:true,powerPreference:'low-power'});
  const stage=renderer.domElement;
  stage.id='paperRelief';
  stage.setAttribute('aria-hidden','true');
  host.insertBefore(stage,canvas);
  const paint=new T.CanvasTexture(canvas);
  paint.generateMipmaps=false;paint.minFilter=T.LinearFilter;
  const base=new T.CanvasTexture();
  const material=new T.ShaderMaterial({
    transparent:true,depthWrite:false,
    uniforms:{base:{value:base},paint:{value:paint}},
    vertexShader:`
      varying vec2 q;
      varying vec3 N;
      void main(){
        q=uv;N=normalMatrix*normal;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      uniform sampler2D base,paint;
      varying vec2 q;
      varying vec3 N;
      // A fine abraded edge, a cast shadow and the broad slope on either side.
      float crease(float d){
        return 1.-.24*exp(-abs(d)*93.)-.24*exp(-abs(d)*646.)
          +.34*exp(-abs(d-.003)*438.)+.11*exp(-abs(d-.009)*133.);
      }
      void main(){
        vec4 paper=texture2D(base,q);
        if(paper.a<.02)discard;
        vec4 line=texture2D(paint,q);
        vec2 p=q+.0014*sin(q.yx*41.)+.00063*sin(q.yx*118.)+.0003*sin(q.yx*473.);
        float f=crease(p.x-.25)*crease(.50-p.x)*crease(p.x-.75)*crease((p.y-.50)*.79);
        float light=.51+.64*max(0.,dot(normalize(N),normalize(vec3(-.52,.47,1.))));
        float corner=dot(q-.5,q-.5);
        vec3 patina=paper.rgb*(1.052-.43*corner)*light*f;
        vec3 charcoal=mix(patina,line.rgb*(.7+.28*light)*(.85+.15*f),line.a);
        gl_FragColor=vec4(charcoal,paper.a);
      }`
  });
  const geometry=new T.PlaneGeometry(1,1,120,84),mesh=new T.Mesh(geometry,material);
  const caster=new T.Raycaster(),coord=new T.Vector2();
  view.add(mesh);
  let cache,key,shape,frame=0;
  function resize(w,h){
    const size=w+'/'+h+'/'+canvas.width;
    if(shape===size)return;
    shape=size;
    // WebGL2 immutable storage must be allocated again on viewport changes.
    base.dispose();paint.dispose();
    const ratio=w/h;
    eye.aspect=ratio;eye.updateProjectionMatrix();
    renderer.setSize(canvas.width,canvas.height,false);
    const v=geometry.attributes.position,uv=geometry.attributes.uv;
    for(let i=0;i<v.count;i++){
      const u=uv.getX(i),t=uv.getY(i),x=u-.5,y=t-.5;
      const fold=.023*(Math.abs(4*u-2)-2*Math.abs(4*u-1)+2*Math.abs(4*u-2)-2*Math.abs(4*u-3)+2);
      const edge=Math.pow(Math.abs(x)*2,6)+Math.pow(Math.abs(y)*2,6);
      const z=fold+.047*Math.abs(y)+.009*Math.sin(17*u+4*t)+.017*edge*Math.sin(16*u-8*t);
      v.setXYZ(i,.92*ratio*x,.923*y+.009*Math.cos(4*Math.PI*u)+.003*Math.sin(19*t),z);
    }
    v.needsUpdate=true;geometry.computeVertexNormals();geometry.computeBoundingSphere();
    base.image=vellum(canvas.width,canvas.height);base.needsUpdate=true;
    cache=sheet(canvas.width,canvas.height);key=null;
  }
  const pose=(t=1)=>{
    mesh.rotation.set(-.104-.54*(1-t),-.065+.22*(1-t),.021-.10*(1-t));
    mesh.position.y=-.315*(1-t);
    renderer.render(view,eye);
  };
  function rise(){
    if(matchMedia('(prefers-reduced-motion: reduce)').matches)return;
    const begin=performance.now();
    cancelAnimationFrame(frame);
    function step(now){
      const t=clamp((now-begin)/410,0,1);
      pose(1-(1-t)**3);
      frame=t===1?0:requestAnimationFrame(step);
    }
    frame=requestAnimationFrame(step);
  }
  function pick(x,y){
    coord.set(2*x/canvas.clientWidth-1,1-2*y/canvas.clientHeight);
    caster.setFromCamera(coord,eye);
    const hit=caster.intersectObject(mesh,false)[0];
    if(!hit)return null;
    const {x:u,y:v}=hit.uv;
    if(Math.min(u,1-u,v,1-v)<.024)return null;
    return {x:u*canvas.clientWidth,y:(1-v)*canvas.clientHeight};
  }
  function routeInk(g,pts,walking,scale){
    if(pts.length<2)return;
    const {rand,path,seg,red}=pencil(g,451);
    const p=pts[0],end=pts[pts.length-1],samples=[p];
    // Bend the free exploration trail. Planner legs keep their real geometry.
    if(walking && pts.length===2){
      const dx=end.x-p.x,dy=end.y-p.y,d=Math.hypot(dx,dy);
      for(let i=1;i<=72;i++){
        const t=i/72,f=Math.sin(t*Math.PI*2)*.078*Math.min(1,475/(d+1));
        samples.push({x:p.x+t*dx-dy*f,y:p.y+t*dy+dx*f});
      }
    }else samples.push(...pts.slice(1));
    let offset=0,run=[];
    g.save();
    for(let j=1;j<samples.length;j++){
      const a=samples[j-1],b=samples[j],len=Math.hypot(b.x-a.x,b.y-a.y);
      const n=Math.ceil(len/2);
      for(let k=0;k<n;k++){
        const u=k/n,d=offset+len*u;
        if(d>12 && d%(14*scale)<8.6*scale)run.push([a.x+(b.x-a.x)*u+rand()-.5,a.y+(b.y-a.y)*u+rand()-.5]);
        else if(run.length){if(run.length>1)path(run,3*scale,.96,red);run=[];}
      }
      offset+=len;
    }
    const r=scale*11;
    for(let j=0;j<3;j++){
      const d=(j-1)*1.4;
      path([[end.x-r+d,end.y-r*.82],[end.x+d,end.y],[end.x+r*.83+d,end.y+r*1.18]],(j===1?3.66:1.5)*scale,.96,red);
      path([[end.x-r*1.12,end.y+r+d],[end.x,end.y+d],[end.x+r*1.1,end.y-r*1.17+d]],(j===1?3.75:1.33)*scale,.96,red);
    }
    for(let i=0;i<12;i++)seg(end.x-r+rand()*r*.64,end.y-r*1.39+rand()*.7*r,end.x-r*.63,end.y-r*.46,.62,.57,red);
    g.restore();
  }
  function draw(g,w,h,state,xy,data){
    resize(w,h);
    const {player,ships,trail,trial,pipeline,waypoints,team,courses,followed,track}=data;
    const id=[state.pixelsPerMeter,state.centerEastM,state.centerNorthM,!!trial].join('/');
    if(key!==id){
      const pen=cache.getContext('2d');
      pen.setTransform(cache.width/w,0,0,cache.height/h,0,0);pen.clearRect(0,0,w,h);
      engraving(pen,w,h,state.pixelsPerMeter,xy,trial);
      key=id;
    }
    g.save();g.clearRect(0,0,w,h);g.drawImage(cache,0,0,w,h);
    const {path,seg,oval,words}=pencil(g,58);
    if(data.detail){
      // Trace just the exposed boundary of the union of the planner buffers.
      for(const c of data.clearances){
        const p=xy(c.point),r=c.radius*state.pixelsPerMeter;
        if(p.x+r<0||p.y+r<0||p.x-r>w||p.y-r>h)continue;
        for(let i=0;i<42;i++){
          const t=tau*i/42,x=c.point[0]+Math.cos(t)*c.radius,y=c.point[1]-Math.sin(t)*c.radius;
          if(data.clearances.some(b=>b!==c && (x-b.point[0])**2+(y-b.point[1])**2<b.radius**2))continue;
          seg(p.x+r*Math.cos(t),p.y+r*Math.sin(t),p.x+r*Math.cos(t+.066),p.y+r*Math.sin(t+.066),.82,.45);
        }
      }
      const s=data.sensors;
      if(s.enabled)for(let i=0;i<Math.min(s.ptGeo.drawRange.count,s.numRays);i++){
        const p=xy([s.ptPos[3*i],s.ptPos[3*i+1]]);
        seg(p.x-1,p.y+1,p.x+1,p.y-1,1.33,.66);
      }
    }
    if(pipeline){
      g.setLineDash([3,4]);path(pipeline.map(v=>{const p=xy(v);return [p.x,p.y];}),1.6);g.setLineDash([]);
    }
    function graphite(track,opacity){
      const pts=track.slice(-360).map(v=>{const p=xy(v);return [p.x,p.y];});
      if(pts.length>1)path(pts,.89,opacity);
    }
    if(team){
      for(const m of team.members){
        if(!trial && (!m.i||team.mode!=='column')){
          g.setLineDash([4,5]);graphite(courses[m.i],.54);g.setLineDash([]);
        }
        graphite(m.track,m.i===followed ? .92 : .36);
      }
    }else if(!player)graphite(track,.51);
    const k=clamp(w/850,.8,1.27);
    // Lift the underlying pencil marks locally, keeping the fibres visible.
    function erase(x,y,r){
      g.save();g.globalCompositeOperation='destination-out';
      const gr=g.createRadialGradient(x,y,.55*r,x,y,r);
      gr.addColorStop(0,'#000');gr.addColorStop(1,'transparent');
      g.fillStyle=gr;g.fillRect(x-r,y-r,2*r,2*r);g.restore();
    }
    if(trail.length>1){
      const end=xy(trail.at(-1));
      erase(end.x,end.y,k*17);
    }
    routeInk(g,trail.map(xy),!!player,k);
    for(let i=0;i<waypoints.length;i++){
      const point=xy(waypoints[i]);
      if(i<waypoints.length-1)oval(point.x,point.y,6,6,1.42);
      words(String(i+1),point.x+13,point.y-12,14,0,true);
    }
    const fixes=ships.map(b=>xy([b.east,b.north])),labels=[];
    for(let i=0;i<ships.length;i++){
      const boat=ships[i],p=fixes[i];
      const small=ships.length>6, chosen=i===followed;
      const size=small ? .56 : team?clamp(state.pixelsPerMeter/6,.43,.92):1;
      erase(p.x,p.y,18*size);
      g.save();g.translate(p.x,p.y);g.rotate(boat.heading);g.scale(size,size);
      if(chosen||team?.members[i].avoiding)oval(0,0,18,18,1.42);
      path([[0,-14],[-5,-5],[-5,10],[5,10],[5,-5],[0,-14]],2.1,.97);
      seg(-4,5,4,5,1.5);seg(0,-13,0,5,1.7);seg(-7,14,-8,20,1.04);seg(7,14,8,20,1.04);
      g.restore();
      if(!small||chosen){
        const tag=team?team.members[i].id:player?'本艇':'我';
        const options=player?[[-43,-12],[-35,18],[34,14]]:team?
          [[38,0],[-38,0],[12,-28],[-15,28],[49,21],[-49,-21]]:[[24,-18],[-21,-17]];
        for(const [dx,dy] of options){
          const x=p.x+dx,y=p.y+dy;
          if(x<30||x>w-30||y<28||y>h-28)continue;
          if(fixes.some((p,j)=>j!==i&&Math.abs(p.x-x)<31&&Math.abs(p.y-y)<16))continue;
          if(labels.some(p=>Math.abs(x-p.x)<48&&Math.abs(y-p.y)<15))continue;
          erase(x,y,team?23:19);
          words(tag,x,y,team?14:player?15:19,-.06,!!team && /[A-Z0-9]/.test(tag));
          labels.push({x,y});break;
        }
      }
    }
    if(player){
      const p=xy([player.x,player.y]);
      erase(p.x,p.y,29);
      g.save();g.translate(p.x,p.y);
      oval(0,0,12,12,2.13,.99);oval(0,0,14.8,14.8,.84,.95);
      g.save();g.fillStyle='#221508';g.font='bold 16px KaiTi,STKaiti,serif';
      g.textAlign='center';g.textBaseline='middle';g.fillText('我',0,.5);g.restore();
      g.rotate(Math.PI/2-player.yaw);
      path([[-5.5,-15.5],[0,-24],[5.5,-15.5],[0,-17.5],[-5.5,-15.5]],1.94,.98);
      seg(0,-21,0,-16,2.66,1);
      g.restore();
    }
    // Draw in sheet coordinates, so the fold, pan and picking share the same fix.
    for(const star of data.stars){
      const {x,y}=xy([star.x,star.y]);
      if(x<0||x>w||y<0||y>h)continue;
      g.save();g.translate(x,y);g.scale(k,k);
      const halo=g.createRadialGradient(0,0,2,0,0,19);
      halo.addColorStop(0,'#fff5be');halo.addColorStop(1,'rgba(255,226,116,0)');
      g.fillStyle=halo;g.fillRect(-19,-19,38,38);
      g.rotate(-.085);
      const mark=new Path2D('M0 -13 Q1.8 -1.9 11 0 Q1.7 1.6 0 13 Q-1.8 1.9 -11 0 Q-1.9 -1.8 0 -13 Z');
      g.lineJoin='round';
      g.strokeStyle='#ffefb5';g.lineWidth=3.4;g.stroke(mark);
      g.fillStyle='#ffb91d';g.fill(mark);g.strokeStyle='#6c3908';g.lineWidth=1.42;g.stroke(mark);
      g.scale(.49,.49);g.fillStyle='#fff8d4';g.fill(mark);
      g.restore();
    }
    g.restore();
    paint.needsUpdate=true;
    if(!frame)pose();
  }
  function hide(){cancelAnimationFrame(frame);frame=0;key=null;}
  return {draw,rise,pick,hide};
}
