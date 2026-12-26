// Fishing, salvage and the turbine arena share one persistent collection.
// Keep DOM, rewards and world navigation in fish-deck.js.
(function (global) {
  'use strict';

  const key = 'marine.harbor.cards.v1';
  const grades = ['普通', '珍稀', '传说'];
  // Name, cost, attack, health, skill, gold length, legendary length (cm).
  const specs = [
    ['黑鲷', 1, 2, 1, '近海先锋 · 低费快攻随从', 35, 43],
    ['黄鳍鲷', 1, 2, 2, '近海游鱼 · 稳健 2/2 随从', 35, 39],
    ['花鲈', 3, 3, 2, '突袭 · 登场回合只能攻击随从', 60, 76],
    ['真鲷', 4, 4, 4, '登场时若有其他友方鱼，获得 +1/+1', 50, 59],
    ['海星', 1, 0, 0, '法术 · 为任意友方目标恢复 3 点生命'],
    ['珍珠贝', 2, 1, 4, '嘲讽 · 对手须优先攻击它'],
    ['海马', 2, 0, 0, '法术 · 抽 2 张牌'],
    ['座头鲸', 6, 6, 7, '登场对敌方全体随从造成 2 点伤害，并使其下回合无法攻击'],
    ['礁甲蟹', 3, 2, 5, '嘲讽 · 岩壳替队友挡下攻击'],
    ['灯笼鱼', 2, 1, 2, '引航 · 登场抽 1 张牌'],
    ['绯潮水母', 2, 0, 0, '法术 · 敌方所有随从各受 1 点伤害'],
    ['月翼鳐', 4, 3, 4, '突袭 · 登场回合只能攻击随从'],
    ['珊瑚冠', 2, 0, 0, '法术 · 场上所有己方随从获得 +1/+1'],
    ['深渊巨章', 5, 4, 6, '潮汲 · 交锋或攻击本体时为己方恢复 2 点生命']
  ];
  // Numeric IDs in v1 saves and the art catalogue are append-only. World
  // interactions use stable names so they don't need to know those IDs.
  const discoveries = [
    ['slipper', '飞掷', 1, ['飞旋拖鞋', 1, 0, 0, '法术 · 对最左侧敌方随从造成 2 点伤害']],
    ['bottle', '潮信', 1, ['漂流瓶', 2, 0, 0, '法术 · 己方本体恢复 2 点生命，抽 1 张牌']],
    ['summit', '守望', 2, ['云端瞭望塔', 4, 2, 6, '嘲讽 · 登场时己方本体恢复 2 点生命']],
    ['spyglass', '锁定', 1, ['追光望远镜', 2, 0, 0, '法术 · 冰封攻击最高的敌方随从一回合，抽 1 张牌']],
    ['dream', '安眠', 1, ['枕浪入梦', 2, 0, 0, '法术 · 己方本体和所有己方随从各恢复 3 点生命']],
    ['skipper', '掌舵', 2, ['逐浪舵手', 3, 3, 3, '突袭 · 登场回合只能攻击随从']],
    ['sandmark', '留痕', 1, ['沙滩留言', 1, 0, 0, '法术 · 最左侧己方随从获得 +2/+1']],
    ['watch', '观潮', 1, ['观测室哨兵', 3, 2, 4, '观潮 · 登场抽 1 张牌']]
  ];
  const firstDiscovery = specs.length;
  const discoveryIds = new Map();
  for (const [name, , , spec] of discoveries) discoveryIds.set(name, specs.push(spec) - 1);
  const validId = (id) => Number.isInteger(id) && id >= 0 && id < specs.length;
  const countOk = (n) => Number.isSafeInteger(n) && n >= 0;
  function card(id, grade = 0, cm = 0, kg = 0) {
    const [name, cost, attack, health, skill, threshold] = specs[id];
    const [discovery, sign, tier] = discoveries[id - firstDiscovery] || [];
    if (discovery) grade = tier;
    const gold = !!threshold && cm >= threshold;
    const trait = gold ? '金框 · 攻击 +1' : '';
    const effect = [skill, trait].filter(Boolean).join(' · ') || '满 ' + threshold + ' cm，金框攻击 +1';
    return {
      id,
      ...(discovery ? { discovery, sign } : {}),
      name,
      grade,
      rarity: grades[grade],
      cm,
      kg,
      cost,
      attack: attack + Number(gold),
      health,
      maxHealth: health,
      effect,
      gold,
      spell: health === 0,
      taunt: id === 5 || id === 8 || discovery === 'summit',
      rush: id === 2 || id === 11 || discovery === 'skipper'
    };
  }

  function collection(storage, random = Math.random) {
    const cards = new Map();
    let wins = 0,
      sparks = 0,
      fished = false;
    try {
      const saved = JSON.parse(storage?.getItem(key) || 'null');
      if (Array.isArray(saved?.cards)) {
        for (const row of saved.cards) {
          if (!Array.isArray(row)) continue;
          const [id, grade, copies, cm, kg] = row;
          if (
            !validId(id) ||
            (id >= 8 && (cm !== 0 || kg !== 0)) ||
            (id >= firstDiscovery && grade !== discoveries[id - firstDiscovery][2]) ||
            !countOk(grade) ||
            grade >= grades.length ||
            !countOk(copies) ||
            !copies ||
            !Number.isFinite(cm) ||
            !Number.isFinite(kg) ||
            cm < 0 ||
            kg < 0
          )
            continue;
          cards.set(id * 3 + grade, { ...card(id, grade, cm, kg), copies });
        }
        if (countOk(saved.wins)) wins = saved.wins;
        // Old v1 saves had no progression fields. Spark rewards were the
        // ordinary/rare treasure cards, never the legendary crane pearl.
        for (const c of cards.values()) {
          if (c.id < 4) fished = true;
          if (c.id >= 4 && c.id <= 6 && c.grade < 2) sparks += c.copies;
        }
        if (countOk(saved.sparks)) sparks = saved.sparks;
        if (saved.fished === true) fished = true;
      }
    } catch {
      /* Storage may be blocked. Keep this session playable. */
    }
    function save() {
      try {
        const rows = Array.from(cards.values(), (c) => [c.id, c.grade, c.copies, c.cm, c.kg]);
        storage.setItem(key, JSON.stringify({ wins, cards: rows, sparks, fished }));
        return true;
      } catch {
        return false;
      }
    }
    function total() {
      let n = 0;
      for (const c of cards.values()) n += c.copies;
      return n;
    }
    function add(c) {
      const k = c.id * 3 + c.grade,
        last = cards.get(k);
      const best = last && (last.cm > c.cm || (last.cm === c.cm && last.kg > c.kg)) ? last : c;
      cards.delete(k);
      cards.set(k, { ...best, copies: (last?.copies || 0) + 1 });
      return { ...c, count: total(), saved: save() };
    }
    function hasDiscovery(name) {
      const id = discoveryIds.get(name);
      return id !== undefined && cards.has(id * 3 + discoveries[id - firstDiscovery][2]);
    }
    return {
      list: () => Array.from(cards.values(), (c) => ({ ...c })).reverse(),
      total,
      get wins() {
        return wins;
      },
      win(reward = false) {
        wins++;
        if (!reward) return save();
        // The watch rotation leaves one different signed card per victory.
        const id = 8 + (wins - 1) % 6;
        return add(card(id, wins % 6 === 0 ? 2 : 1));
      },
      get sparks() {
        return sparks;
      },
      get fished() {
        return fished;
      },
      hasDiscovery,
      discover(name) {
        if (!discoveryIds.has(name) || hasDiscovery(name)) return null;
        return add(card(discoveryIds.get(name)));
      },
      collect(fish) {
        if (fish?.odd === true && (fish.id === 'slipper' || fish.id === 'bottle'))
          return add(card(discoveryIds.get(fish.id)));
        if (
          !fish ||
          !validId(fish.id) ||
          fish.id > 3 ||
          !Number.isFinite(fish.cm) ||
          fish.cm <= 0 ||
          !Number.isFinite(fish.kg) ||
          fish.kg < 0
        )
          return null;
        const { id, cm, kg } = fish;
        const grade = cm >= specs[id][6] ? 2 : cm >= specs[id][5] ? 1 : 0;
        fished = true;
        return add(card(id, grade, cm, kg));
      },
      treasure() {
        const c = card(4 + Math.min(2, Math.floor(random() * 3)), random() < 0.2 ? 1 : 0);
        sparks++;
        return add(c);
      },
      get uncovered() {
        return cards.has(17);
      },
      pearl: () => (cards.has(17) ? null : add(card(5, 2))),
      get found() {
        return cards.has(23);
      },
      relic: () => (cards.has(23) ? null : add(card(7, 2)))
    };
  }

  const heroLife = 20,
    fieldSize = 3,
    handSize = 6;
  function battle(owned = [], random = Math.random) {
    const side = () => ({ hp: heroLife, field: [], hand: [], deck: [], energy: 1, fatigue: 0 });
    const me = side(),
      bot = side();
    const game = {
      me,
      bot,
      turn: 1,
      over: '',
      selected: -1,
      healing: false,
      healIndex: -1,
      note: '选择手牌出场。新随从通常要到下一回合才能攻击。'
    };
    function shuffle(a) {
      for (let i = a.length - 1; i > 0; i--) {
        const j = Math.min(i, Math.floor(random() * (i + 1)));
        [a[i], a[j]] = [a[j], a[i]];
      }
      return a;
    }
    // A fixed-size draw pile prevents a big collection from delaying every
    // useful card. The best catch of each species upgrades its starter slots.
    function deal(who, collection) {
      const best = new Map();
      for (const entry of collection) {
        if (!validId(entry?.id)) continue;
        const prev = best.get(entry.id);
        if (!prev || entry.cm > prev.cm || (entry.cm === prev.cm && entry.grade > prev.grade))
          best.set(entry.id, entry);
      }
      function find(id) {
        const c = best.get(id);
        return c ? card(id, c.grade, c.cm, c.kg) : card(id);
      }
      const lead = best.has(0) && !best.has(1) ? 0 : who === me ? 1 : 0;
      // The three opening cards include the first turn's draw. A recovered
      // whale is guaranteed even if the player never empties their hand.
      who.hand = [find(lead), find(5), find(best.has(7) ? 7 : 2)];
      const pool = [0, 1, 2, 3, 4, 5, 6, 9, 8, 11, 10, 13, 12];
      const extras = [...best.keys()].filter((id) => id >= firstDiscovery);
      const opening = [1 - lead, 2, 3];
      if (extras.length) {
        // The book lists newest first. Guarantee the latest discovery on
        // turn two, then replace duplicates before rotating out loan cards.
        opening.splice(0, 2, extras.shift(), 1 - lead);
        const covered = new Set([...opening, ...who.hand.map((c) => c.id)]);
        const priority = (id) => covered.has(id) ? 0 : id < 4 ? 3 : best.has(id) ? 2 : 1;
        const cuts = shuffle(pool.slice()).sort((a, b) => priority(a) - priority(b));
        for (const id of extras) pool[pool.indexOf(cuts.shift())] = id;
      }
      who.deck = [...opening, ...shuffle(pool)].map(find);
    }
    deal(me, owned);
    deal(bot, []);
    const say = (message, result = false) => {
      game.note = message;
      return result;
    };
    function clear() {
      game.selected = -1;
      game.healing = false;
      game.healIndex = -1;
    }
    function damage(who, amount) {
      who.hp = Math.max(0, who.hp - amount);
      if (!who.hp) {
        game.over = who === bot ? '胜利' : '惜败';
        clear();
      }
    }
    function draw(who) {
      if (!who.deck.length) {
        damage(who, ++who.fatigue);
        return '牌库已空，受到 ' + who.fatigue + ' 点疲劳伤害。';
      }
      const next = who.deck.shift();
      if (who.hand.length >= handSize) return '手牌已满，弃去 ' + next.name + '。';
      who.hand.push({ ...next });
      return '';
    }
    function blocked(who, other, c) {
      if (!c) return '请选择一张手牌。';
      if (c.cost > who.energy) return '本回合潮能不足。';
      if (c.id === 12 && !who.field.length) return '先召唤一名随从，再为它戴上珊瑚冠。';
      if (c.discovery === 'sandmark' && !who.field.length) return '先召唤一名随从，再写下沙滩留言。';
      if ((c.discovery === 'slipper' || c.discovery === 'spyglass') && !other.field.length)
        return '敌方场上没有随从。';
      if (c.discovery === 'dream' && who.hp === heroLife && who.field.every((u) => u.health === u.maxHealth))
        return '己方生命已满，先保留这张牌。';
      if (!c.spell && who.field.length >= fieldSize) return '最多同时出场 3 个随从。';
      return '';
    }
    function restore(who, target, amount) {
      const life = target === who ? 'hp' : 'health';
      const gain = Math.max(0, Math.min(amount, (target === who ? heroLife : target.maxHealth) - target[life]));
      target[life] += gain;
      return gain;
    }
    function play(who, other, i, target = -1) {
      const c = who.hand[i];
      const error = blocked(who, other, c);
      if (error) return say(error);
      const friend = target === -1 ? who : who.field[target];
      if (c.id === 4 && !friend) return say('请选择己方本体或随从。');
      who.energy -= c.cost;
      who.hand.splice(i, 1);
      if (c.id === 4) {
        const gain = restore(who, friend, 3);
        return say((friend.name || '本体') + ' 恢复了 ' + gain + ' 点生命。', true);
      }
      if (c.discovery === 'slipper') {
        const victim = other.field[0];
        victim.health -= 2;
        if (victim.health <= 0) other.field.shift();
        return say('飞旋拖鞋击中' + victim.name + '，造成 2 点伤害。', true);
      }
      if (c.discovery === 'bottle') {
        const gain = restore(who, who, 2);
        return say('漂流瓶让本体恢复 ' + gain + ' 点生命，抽 1 张牌。' + draw(who), true);
      }
      if (c.discovery === 'spyglass') {
        const victim = other.field.reduce((a, b) => a.attack >= b.attack ? a : b);
        victim.stunned = true;
        victim.ready = false;
        return say('望远镜锁定' + victim.name + '，冰封一回合，抽 1 张牌。' + draw(who), true);
      }
      if (c.discovery === 'dream') {
        let gain = restore(who, who, 3);
        for (const u of who.field) gain += restore(who, u, 3);
        return say('枕浪入梦，己方共恢复 ' + gain + ' 点生命。', true);
      }
      if (c.discovery === 'sandmark') {
        const u = who.field[0];
        u.attack += 2;
        u.health++;
        u.maxHealth++;
        return say('沙滩留言让' + u.name + '获得 +2/+1。', true);
      }
      if (c.id === 6) {
        let note = '海马抽取 2 张牌。';
        for (let n = 0; n < 2 && !game.over; n++) note += draw(who);
        return say(note, true);
      }
      if (c.id === 10) {
        for (let j = other.field.length - 1; j >= 0; j--) {
          if (--other.field[j].health <= 0) other.field.splice(j, 1);
        }
        return say('绯潮漫过敌阵，所有敌方随从受到 1 点伤害。', true);
      }
      if (c.id === 12) {
        for (const u of who.field) { u.attack++; u.health++; u.maxHealth++; }
        return say('珊瑚冠为己方全体随从赋予 +1/+1。', true);
      }
      const unit = { ...c, ready: c.rush, rushOnly: c.rush, stunned: false };
      let note = c.name + ' 上场，下回合可以攻击。';
      if (c.rush) note = c.name + '突袭，本回合只能攻击敌方随从。';
      if (c.id === 3 && who.field.some((u) => u.id < 4 || u.id === 9 || u.id === 11)) {
        unit.attack++;
        unit.health++;
        unit.maxHealth++;
        note = '已有友方鱼，真鲷获得 +1/+1。';
      }
      who.field.push(unit);
      if (c.id === 7) {
        for (let j = other.field.length - 1; j >= 0; j--) {
          const u = other.field[j];
          u.health -= 2;
          if (u.health <= 0) other.field.splice(j, 1);
          else {
            u.stunned = true;
            u.ready = false;
          }
        }
        note = '鲸击造成 2 点群体伤害，存活的敌方随从下回合无法攻击。';
      } else if (c.id === 9) note = '灯笼鱼照亮航道，抽 1 张牌。' + draw(who);
      else if (c.discovery === 'watch') note = '哨兵发来海况，抽 1 张牌。' + draw(who);
      else if (c.discovery === 'summit') note = '瞭望塔嘲讽敌方，本体恢复 ' + restore(who, who, 2) + ' 点生命。';
      else if (c.taunt) note = c.name + '嘲讽，对方必须先攻击它。';
      return say(note, true);
    }
    function summon(i) {
      if (game.over) return false;
      if (game.healing && i === game.healIndex) {
        clear();
        return say('已取消治疗。', true);
      }
      const c = me.hand[i],
        error = blocked(me, bot, c);
      if (error) return say(error);
      clear();
      if (c.id === 4) {
        game.healing = true;
        game.healIndex = i;
        return say('选择己方本体或随从恢复 3 点生命。再点海星可取消。', true);
      }
      return play(me, bot, i);
    }
    function choose(i) {
      if (game.over) return false;
      if (game.healing) {
        if (!play(me, bot, game.healIndex, i)) return false;
        clear();
        return true;
      }
      const u = me.field[i];
      if (!u) return say('请选择己方场上的随从。');
      if (u.stunned) return say('这个随从已被冰封，本回合无法攻击。');
      if (!u.ready) return say('这个随从正在休眠或已经行动。');
      game.selected = game.selected === i ? -1 : i;
      if (game.selected < 0) return say('已取消选择。', true);
      if (bot.field.some((v) => v.taunt)) return say('请先攻击嘲讽随从。', true);
      return say(u.rushOnly ? '突袭只能选择敌方随从。' : '请选择敌方随从或守塔员。', true);
    }
    function strike(who, other, i, j) {
      const u = who.field[i],
        v = other.field[j];
      if (!u?.ready || u.stunned) return say('请先选择未行动的己方随从。');
      if (j !== -1 && !v) return say('请选择有效目标。');
      if (!v?.taunt && other.field.some((t) => t.taunt)) return say('请先攻击嘲讽随从。');
      if (j === -1 && u.rushOnly) return say('突袭登场回合不能攻击本体。');
      u.ready = false;
      if (u.id === 13) who.hp = Math.min(heroLife, who.hp + 2);
      if (!v) {
        damage(other, u.attack);
        return say(u.name + ' 对本体造成 ' + u.attack + ' 点伤害。', true);
      }
      // Resolve both amounts before either unit is removed.
      u.health -= v.attack;
      v.health -= u.attack;
      if (v.health <= 0) other.field.splice(j, 1);
      if (u.health <= 0) who.field.splice(i, 1);
      return say(u.name + ' 与 ' + v.name + ' 交锋，双方同时结算伤害。', true);
    }
    function attack(j) {
      if (game.over) return false;
      if (game.healing) return say('请为海星选择己方目标。');
      if (!strike(me, bot, game.selected, j)) return false;
      game.selected = -1;
      return true;
    }
    function begin(who) {
      who.energy = Math.min(8, game.turn);
      for (const u of who.field) {
        u.ready = !u.stunned;
        u.rushOnly = false;
      }
      return who === bot && game.turn === 1 ? '' : draw(who);
    }
    function finish(who) {
      for (const u of who.field) {
        u.stunned = false;
        u.ready = false;
      }
    }
    function healTarget() {
      if (bot.hp <= heroLife - 3) return -1;
      return bot.field.findIndex((u) => u.health < u.maxHealth);
    }
    function defend() {
      // Shared legal actions, with a finite budget even for chains of draw spells.
      let budget = bot.energy;
      while (!game.over && budget > 0) {
        budget--;
        let choice = -1,
          score = 0;
        const target = healTarget();
        for (const [i, c] of bot.hand.entries()) {
          if (blocked(bot, me, c) || (c.id === 10 && !me.field.length)) continue;
          if (['bottle', 'spyglass', 'watch'].includes(c.discovery) && !bot.deck.length &&
              bot.fatigue + 1 >= bot.hp + (c.discovery === 'bottle' ? 2 : 0)) continue;
          const weight =
            c.id === 4
              ? target !== -1 || bot.hp < heroLife
                ? 1
                : 0
              : c.id === 6
                ? bot.deck.length >= 2 && bot.hand.length < handSize
                  ? 1
                  : 0
                : c.cost + 1;
          if (weight > score) {
            choice = i;
            score = weight;
          }
        }
        if (choice < 0 || !play(bot, me, choice, target)) break;
      }
      for (const u of [...bot.field]) {
        if (game.over) break;
        if (!u.ready || u.stunned) continue;
        let j = me.field.findIndex((v) => v.taunt);
        if (j < 0) {
          j = me.field.findIndex((v) => v.health <= u.attack && v.attack < u.health);
          if (j < 0 && u.rushOnly) j = me.field.length ? 0 : -1;
        }
        if (j >= 0 || !u.rushOnly) strike(bot, me, bot.field.indexOf(u), j);
      }
    }
    function end() {
      if (game.over) return false;
      clear();
      finish(me);
      const before = me.hp;
      begin(bot);
      if (!game.over) defend();
      if (game.over) return true;
      finish(bot);
      game.turn++;
      const direct = before - me.hp;
      const notice = begin(me);
      game.note = notice || '守塔员造成 ' + direct + ' 点直接伤害。轮到你了。';
      return true;
    }
    return { game, summon, choose, attack, end };
  }
  global.seaCards = { collection, battle, index: () => specs.map((_, id) => card(id, id === 7 ? 2 : id >= 8 ? 1 : 0)) };
})(window);
