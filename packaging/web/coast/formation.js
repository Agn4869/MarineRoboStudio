// Closed demonstration course in the northern channel, in ENU metres.
// Heading is clockwise from north. Positions are never copied between hulls.
(function (global) {
  'use strict';
  const L = 68,
    R = 12.6,
    west = -22,
    north = 76.2,
    turn = R * Math.PI,
    length = 2 * (L + turn);
  const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  const bound = (x, v) => Math.max(-v, Math.min(v, x));
  function lane(station, port) {
    const d = ((station % length) + length) % length,
      r = R - port;
    if (d < L) return [west + d, north - r, Math.PI / 2];
    if (d < L + turn) {
      const a = (d - L) / R;
      return [west + L + r * Math.sin(a), north - r * Math.cos(a), Math.PI / 2 - a];
    }
    if (d < 2 * L + turn) return [west + 2 * L + turn - d, north + r, -Math.PI / 2];
    const a = (d - 2 * L - turn) / R;
    return [west - r * Math.sin(a), north + r * Math.cos(a), -Math.PI / 2 - a];
  }
  const modes = {
    wedge: {
      title: '两翼伴航',
      slots: [
        [-7, 1],
        [-7, -1]
      ]
    },
    beam: {
      title: '并列扫测',
      slots: [
        [0, 1],
        [0, -1]
      ]
    },
    column: {
      title: '纵列跟随',
      slots: [
        [-9, 0],
        [-13.8, 0]
      ]
    }
  };
  class Formation {
    constructor(boats, mode = 'wedge', spacing = 4.8, speed = 2.4) {
      this.station = 27;
      this.mode = Object.hasOwn(modes, mode) ? mode : 'wedge';
      this.spacing = spacing;
      this.speed = speed;
      this.cruise = speed;
      this.lap = 1;
      this.travelled = 0;
      this.members = boats.map((boat, i) => {
        const [lag, offset] = this.slot(i);
        const [east, north, heading] = lane(this.station + lag, offset);
        Object.assign(boat, { east, north, heading, u: speed, v: 0, r: 0 });
        const member = {
          boat,
          i,
          lag,
          offset,
          alongRate: 0,
          acrossRate: 0,
          error: 0,
          track: [[east, north]],
          target: [east, north],
          id: ['母船', '175-A', '175-B'][i],
          color: ['#77eed4', '#ffcb69', '#71bcff'][i]
        };
        member.command = { planar: (v, dt) => this.advance(member, dt) };
        return member;
      });
    }
    get title() {
      return modes[this.mode].title;
    }
    slot(i) {
      if (!i) return [0, 0];
      const [lag, d] = modes[this.mode].slots[i - 1];
      const step = this.spacing - 4.8;
      return [lag - (this.mode === 'column' ? i * step : 0), d * this.spacing];
    }
    role(i) {
      if (!i) return '领航';
      return (
        this.mode === 'column'
          ? ['一号跟随', '二号跟随']
          : this.mode === 'beam'
            ? ['左侧测线', '右侧测线']
            : ['左翼伴航', '右翼伴航']
      )[i - 1];
    }
    course(i) {
      const [, offset] = this.slot(i);
      return Array.from({ length: 161 }, (_, k) => lane((k * length) / 160, offset));
    }
    // Zoom with actual fore-and-aft separation, not the selected button.
    get framingScale() {
      const a = this.members[0].boat;
      const span = this.members.reduce((max, {boat:b}) => Math.max(max,
        (a.east-b.east)*Math.sin(a.heading)+(a.north-b.north)*Math.cos(a.heading)), 0);
      const t = Math.max(0, Math.min(1, (span - 7.5) / 6.3));
      return 1 + .31 * t * t * (3 - 2 * t);
    }
    advance(m, h) {
      const b = m.boat;
      if (!m.i) {
        // Keep the shared reference within the lead hull's acceleration budget.
        this.cruise += bound(this.speed - this.cruise, 0.46 * h);
        this.station += this.cruise * h;
        this.travelled += this.cruise * h;
        if (this.station >= length) this.station -= length;
        this.lap = 1 + Math.floor((this.travelled + 1e-8) / length);
      }
      // A formation change moves the assigned slots continuously. Limit closing
      // rates so craft keep steerage even when transitioning into single file.
      const [lag, offset] = this.slot(m.i);
      // Clear the stern before folding either wing in. In the reverse
      // direction, clear both sides before overtaking. Evaluate the current
      // slots each step so a second order can safely interrupt the first.
      if (m.i) {
        const folding = this.mode === 'column';
        const clear = this.members.every((wing) => {
          if (!wing.i) return true;
          const [aft, side] = this.slot(wing.i);
          if (folding && Math.abs(wing.lag - aft) > 0.015) return false;
          if (!folding && Math.abs(wing.offset) < Math.min(3.65, Math.abs(side) - .015)) return false;
          return Math.hypot(wing.target[0] - wing.boat.east, wing.target[1] - wing.boat.north) < 0.63;
        });
        // Ramp relative speed in/out of each leg. On a new order, brake
        // before reversing the translation of the moving waypoint.
        const rate = (v, delta, allow, limit, accel) => {
          const goal = allow ? bound(delta * 1.75, Math.min(limit, Math.sqrt(1.65*accel*Math.abs(delta)))) : 0;
          return v + bound(goal - v, h * accel);
        };
        m.alongRate = rate(m.alongRate, lag - m.lag, folding || clear, .96, .66);
        m.acrossRate = rate(m.acrossRate, offset - m.offset, !folding || clear, .76, .52);
        m.lag += m.alongRate * h;
        m.offset += m.acrossRate * h;
      }
      const [x, y, a] = lane(this.station + m.lag, m.offset);
      const vx = (x - m.target[0]) / h,
        vy = (y - m.target[1]) / h;
      const ex = m.target[0] - b.east,
        ey = m.target[1] - b.north;
      m.target = [x, y];
      // Independent feedback with tangential feed-forward. Outside turns are
      // longer, so the outboard boat has to accelerate to hold its station.
      let ux = vx + 1.3 * ex,
        uy = vy + 1.3 * ey;
      // Brake when the moving setpoint slips astern. A heading reversal under
      // the mother ship's quarter would be unsafe during an interrupted change.
      if (m.i) {
        const extra = Math.max(0, 0.32 - ux * Math.sin(a) - uy * Math.cos(a));
        ux += extra * Math.sin(a);
        uy += extra * Math.cos(a);
      }
      const speed = Math.min(5.2, Math.hypot(ux, uy));
      const yaw = wrap(Math.atan2(ux, uy) - b.heading);
      // Bounded yaw acceleration keeps heading and the wake tangent continuous.
      const turnRate = bound(yaw / .19, m.i ? .79 : .36);
      b.r += bound(turnRate - b.r, (m.i ? 1.24 : .78) * h);
      b.heading = wrap(b.heading + b.r * h);
      b.u += bound(speed * Math.max(0.12, Math.cos(yaw)) - b.u, (m.i ? 1.9 : 0.62) * h);
      b.east += Math.sin(b.heading) * b.u * h;
      b.north += Math.cos(b.heading) * b.u * h;
      const dest = lane(this.station + lag, offset);
      m.error = Math.hypot(dest[0] - b.east, dest[1] - b.north);
      const prev = m.track[m.track.length - 1];
      if (Math.hypot(b.east - prev[0], b.north - prev[1]) > 0.22) {
        m.track.push([b.east, b.north]);
        if (m.track.length > 1024) m.track.shift();
      }
    }
    get settled() {
      return this.members.every((m) => m.error < 0.45 && Math.hypot(m.alongRate, m.acrossRate) < .16);
    }
  }
  global.EscortFormation = Formation;

  global.createEscortScene = function ({ T, scene, el, wakes, Boat, spec }) {
    let mission = null,
      rigs = [],
      lastRead = -1;
    const tags = ['leaderTag', 'portTag', 'starboardTag'].map(el);
    const rows = [0, 1, 2].map((i) => el('teamRow' + i));
    const temp = new T.Vector3();
    const modeButtons = [...document.querySelectorAll('#formationMode button')];
    function configure(mode) {
      if (!Object.hasOwn(modes, mode)) return;
      if (mission) mission.mode = mode;
      for (const b of modeButtons) b.setAttribute('aria-pressed', String(b.dataset.mode === mode));
      el('teamMode').textContent = modes[mode].title;
      el('teamSpacingLabel').textContent = mode === 'column' ? '跟艇间距 (m)' : '横向间距 (m)';
    }
    for (const b of modeButtons) b.onclick = () => configure(b.dataset.mode);
    for (const k of ['teamSpacing', 'teamSpeed']) {
      el(k).addEventListener('input', () => {
        const x = Number(el(k).value);
        el(k + 'V').textContent = x.toFixed(1);
        if (mission) mission[k === 'teamSpeed' ? 'speed' : 'spacing'] = x;
      });
    }
    function begin(lead) {
      mission = new Formation(
        [lead, new Boat(spec), new Boat(spec)],
        modeButtons.find((b) => b.getAttribute('aria-pressed') === 'true')?.dataset.mode,
        +el('teamSpacing').value,
        +el('teamSpeed').value
      );
      configure(mission.mode);
      lastRead = -1;
      if (rigs.length) for (const r of rigs) r.visible = true;
      return mission;
    }
    function attach(hull) {
      if (!rigs.length) {
        rigs = [0, 1].map((i) => {
          const pivot = new T.Group();
          const model = hull.clone(true);
          model.traverse((node) => {
            if (node.material?.name !== 'texture6') return;
            const m = node.material,
              paint = m.clone();
            paint.onBeforeCompile = m.onBeforeCompile;
            paint.customProgramCacheKey = m.customProgramCacheKey;
            paint.color.setHex(i ? 0x1e80d0 : 0xfaa91a).convertSRGBToLinear();
            node.material = paint;
          });
          pivot.add(model);
          scene.add(pivot);
          return pivot;
        });
      }
    }
    function stop() {
      mission = null;
      for (const r of rigs) r.visible = false;
      for (const t of tags) t.hidden = true;
      for (const v of wakes) v.set(0, 0, 0, 0);
    }
    function step(field, t, h) {
      for (let i = 1; i < 3; i++) {
        const m = mission.members[i];
        m.boat.step(field, t, h, m.command);
      }
    }
    function sync() {
      for (let i = 0; i < 2; i++) {
        const b = mission.members[i + 1].boat,
          yaw = Math.PI * 0.5 - b.heading;
        if (rigs[i]) {
          rigs[i].position.set(b.east, b.north, b.z);
          rigs[i].rotation.set(b.roll, b.pitch, yaw, 'ZYX');
        }
        wakes[i].set(b.east, b.north, yaw, Math.min(1, b.u / 1.7));
      }
    }
    function overlay(camera, now) {
      const show =
        el('teamLabels').checked &&
        !document.body.classList.contains('chart-open') &&
        !document.body.classList.contains('clean');
      if (show) camera.updateMatrixWorld();
      for (const m of mission.members) {
        const { boat: b, i } = m,
          tag = tags[i];
        // Use the projected silhouette rather than a fixed height threshold:
        // portrait screens have a greater orbit radius, even at the same pitch.
        if (show) {
          const bow = 0.5 * b.length,
            dx = bow * Math.sin(b.heading),
            dy = bow * Math.cos(b.heading);
          const z = b.z + b.length * 0.16;
          const front = temp.set(b.east + dx, b.north + dy, z).project(camera).y;
          const aft = temp.set(b.east - dx, b.north - dy, z).project(camera).y;
          temp.set(b.east, b.north, b.z + (i ? 0.84 : b.length * 0.55)).project(camera);
          temp.y = Math.max(temp.y, front, aft) + 26 / innerHeight;
        }
        tag.hidden =
          !show ||
          temp.z >= 1 ||
          temp.z <= -1 ||
          Math.abs(temp.x) > 0.91 ||
          temp.y > 1 - (2 * (innerWidth < 850 ? 87 : 102)) / innerHeight ||
          temp.y < -0.73;
        if (!tag.hidden)
          tag.style.transform =
            'translate3d(' +
            Math.round((temp.x + 1) * innerWidth * 0.5) +
            'px,' +
            Math.round((1 - temp.y) * innerHeight * 0.5) +
            'px,0) translate(-50%,-100%)';
      }
      if (now - lastRead < 160) return;
      lastRead = now;
      el('teamState').textContent = (mission.settled ? '在位' : '调整中') + ' · 第 ' + mission.lap + ' 圈';
      for (const m of mission.members) {
        const row = rows[m.i];
        row.children[1].textContent = mission.role(m.i);
        row.children[2].textContent = m.boat.u.toFixed(1) + ' m/s';
        row.children[3].textContent = m.error.toFixed(2) + ' m';
      }
    }
    return {
      get active() {
        return mission;
      },
      begin,
      attach,
      stop,
      step,
      sync,
      overlay,
      configure
    };
  };
})(window);
