'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
global.window = global;
require('../packaging/web/coast/card-rules.js');
require('../packaging/web/coast/duel-hint.js');
const { collection, battle, index } = global.seaCards;
const names = ['slipper', 'bottle', 'summit', 'spyglass', 'dream', 'skipper', 'sandmark', 'watch'];
const specimen = (name) => index().find((c) => c.discovery === name);
const unit = (id) => ({ ...index()[id], ready: true, stunned: false, rushOnly: false });
const all = (who) => [...who.hand, ...who.deck];
function match(...hand) {
  const m = battle([], () => 0.5);
  const { me, bot } = m.game;
  me.hand = hand.map(specimen);
  me.energy = 8;
  bot.hand = [];
  return { ...m, me, bot };
}

test('discovery IDs append to v1 and only odd catches stack', () => {
  const db = new Map([['marine.harbor.cards.v1', JSON.stringify({ wins: 3, cards: [[5, 2, 1, 0, 0]] })]]);
  const storage = { getItem: (key) => db.get(key), setItem: (key, value) => db.set(key, value) };
  const b = collection(storage);
  assert.deepEqual(index().slice(14).map((c) => c.discovery), names);
  assert.equal(b.discover('unknown'), null);
  assert.equal(b.collect({ id: 'watch', odd: true }), null);
  assert.equal(b.collect({ id: 'slipper' }), null);
  for (const name of names) {
    const c = b.discover(name);
    assert.equal(c.id, 14 + names.indexOf(name));
    assert.equal(c.saved, true);
    assert.equal(b.discover(name), null);
    assert.equal(c.sign.length, 2);
  }
  for (const name of names.slice(0, 2)) {
    const c = b.collect({ id: name, odd: true });
    assert.equal(c.discovery, name);
    assert.equal(c.count, b.total());
  }
  const restored = collection(storage);
  assert.deepEqual(restored.list(), b.list());
  assert.equal(restored.total(), 11);
  assert.equal(restored.sparks, 0);
  assert.equal(restored.fished, false);
  assert.equal(restored.uncovered, true);
  assert.equal(restored.wins, 3);
  assert.ok(names.every(restored.hasDiscovery));
  assert.equal(restored.discover('dream'), null);
  const temporary = collection(null);
  assert.equal(temporary.discover('summit').saved, false);
  assert.equal(temporary.discover('summit'), null);
});

test('discoveries only enter the owner’s deck once with the newest drawn on turn two', () => {
  const b = collection(null);
  b.relic();
  assert.equal(all(battle().game.me).some((c) => c.discovery), false);
  for (const name of names) {
    b.discover(name);
    const m = battle(b.list(), () => 0.5);
    const { me, bot } = m.game;
    assert.equal(all(me).length, 19);
    assert.ok(me.hand.some((c) => c.id === 7));
    assert.equal(all(bot).some((c) => c.discovery), false);
    assert.deepEqual(all(me).filter((c) => c.discovery).map((c) => c.discovery).sort(),
      names.filter(b.hasDiscovery).sort());
    m.end();
    assert.equal(me.hand.at(-1).discovery, name);
  }
  b.collect({ id: 'bottle', odd: true });
  for (let i = 0; i < 6; i++) b.win(true);
  for (let id = 0; id < 4; id++) b.collect({ id, cm: 85, kg: 2 });
  const { me } = battle(b.list(), () => 0.99).game;
  assert.equal(me.deck[0].discovery, 'bottle');
  assert.equal(all(me).filter((c) => c.discovery === 'bottle').length, 1);
  assert.deepEqual(all(me).filter((c) => c.gold).map((c) => c.id).sort(), [0, 1, 2, 3]);
});

test('invalid casts keep the hand and energy intact, slipper and sandmark use the leftmost unit', () => {
  const m = match('slipper', 'sandmark', 'spyglass', 'dream');
  for (const i of m.me.hand.keys()) assert.equal(m.summon(i), false);
  assert.equal(m.me.energy, 8);
  assert.equal(m.me.hand.length, 4);
  m.bot.field = [unit(1), unit(5)];
  m.me.field = [unit(0), unit(1), unit(5)];
  assert.ok(m.summon(0) && m.summon(0));
  assert.deepEqual(m.bot.field.map((u) => u.id), [5]);
  assert.deepEqual(m.me.field.map((u) => [u.attack, u.health, u.maxHealth]), [[4, 2, 2], [2, 2, 2], [1, 4, 4]]);
  assert.equal(m.me.energy, 6);
});

test('spyglass freezes the first strongest unit for exactly one opposing turn and draws a card', () => {
  const m = match('spyglass');
  m.bot.field = [unit(0), unit(3), unit(3)];
  assert.ok(m.summon(0));
  assert.deepEqual(m.bot.field.map((u) => u.stunned), [false, true, false]);
  assert.equal(m.me.hand.length, 1);
  m.end();
  assert.equal(m.me.hp, 14);
  assert.equal(m.bot.field[1].stunned, false);
  m.end();
  assert.equal(m.me.hp, 4);
});

test('all heals respect caps and summit provides taunt, bottle and watch draw through normal rules', () => {
  const m = match('dream', 'bottle', 'summit', 'watch');
  m.me.hp = 14;
  m.me.field = [unit(5), unit(7)];
  for (const u of m.me.field) u.health = 2;
  assert.ok(m.summon(0));
  assert.equal(m.me.hp, 17);
  assert.deepEqual(m.me.field.map((u) => u.health), [4, 5]);
  assert.ok(m.summon(0));
  assert.equal(m.me.hp, 19);
  assert.equal(m.me.hand.length, 3);
  assert.ok(m.summon(0));
  assert.equal(m.me.hp, 20);
  assert.equal(m.me.field.at(-1).taunt, true);
  m.me.energy = 3;
  assert.equal(m.summon(0), false);
  m.me.field.shift();
  m.me.deck = [];
  assert.ok(m.summon(0));
  assert.equal(m.me.field.at(-1).discovery, 'watch');
  assert.equal(m.me.hp, 19);
  assert.equal(m.me.fatigue, 1);
});

test('skipper uses normal rush rules and the defender can use the same discovery spells', () => {
  const m = match('skipper');
  m.bot.field = [unit(1), unit(5)];
  assert.ok(m.summon(0) && m.choose(0));
  assert.equal(m.attack(-1), false);
  assert.equal(m.attack(0), false);
  assert.ok(m.attack(1));
  m.bot.hand = [specimen('slipper')];
  m.end();
  assert.equal(m.me.field.length, 0);
  assert.equal(m.bot.hand.length, 0);
});

test('coach can play discoveries through to a verdict and explain a winning sandmark', () => {
  const { game } = match('sandmark');
  game.me.field = [unit(1)];
  game.bot.hp = 4;
  const before = JSON.stringify(game);
  const hint = adviseSeaDuel(game);
  assert.equal(hint.action, 'play');
  assert.match(hint.text, /沙滩留言.*\+2\/\+1/);
  assert.equal(JSON.stringify(game), before);
  for (const name of names) {
    const b = collection(null);
    for (const other of names) if (other !== name) b.discover(other);
    b.discover(name);
    const m = battle(b.list(), () => 0.37);
    for (let i = 0; i < 140 && !m.game.over; i++) {
      const h = adviseSeaDuel(m.game);
      const action = { play: 'summon', strike: 'attack', pick: 'choose', end: 'end' }[h.action];
      assert.ok(m[action](h.i), h.text);
    }
    assert.ok(m.game.over, name);
  }
});
