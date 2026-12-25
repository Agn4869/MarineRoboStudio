'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
global.window = global;
require('../packaging/web/coast/card-rules.js');
const { collection, battle } = global.seaCards;
const key = 'marine.harbor.cards.v1';

function memory(data) {
  const rows = new Map([[key, JSON.stringify(data)]]);
  return { getItem: (k) => rows.get(k), setItem: (k, v) => rows.set(k, v) };
}
function fixture() {
  const m = battle([], () => 0.4);
  const { me, bot } = m.game;
  const templates = new Map([...me.hand, ...me.deck].map((c) => [c.id, c]));
  templates.set(7, collection(null).relic());
  const card = (id) => ({ ...templates.get(id) });
  const unit = (id) => ({ ...card(id), ready: true, stunned: false, rushOnly: false });
  return { ...m, me, bot, card, unit };
}
test('migrate v1 cards, wins and discoveries without counting either hidden reward as a spark', () => {
  const db = memory({
    wins: 3,
    cards: [
      [3, 2, 2, 62, 2.7],
      [5, 2, 1, 0, 0],
      [7, 2, 1, 0, 0],
      [4, 0, 2, 0, 0],
      [5, 1, 1, 0, 0],
      [6, 1, 3, 0, 0]
    ]
  });
  const book = collection(db, () => 0.1);
  assert.equal(book.total(), 10);
  assert.equal(book.sparks, 6);
  assert.equal(book.fished, true);
  assert.equal(book.uncovered, true);
  assert.equal(book.found, true);
  assert.equal(book.relic(), null);
  assert.equal(book.pearl(), null);
  assert.equal(book.treasure().id, 4);
  book.collect({ id: 3, cm: 64, kg: 3.7 });
  book.collect({ id: 3, cm: 61, kg: 2.2 });
  book.win();
  const saved = collection(db);
  assert.equal(saved.sparks, 7);
  assert.equal(saved.total(), 13);
  assert.equal(saved.wins, 4);
  assert.equal(saved.list()[0].copies, 4);
  assert.equal(saved.list()[0].cm, 64);
  assert.equal(saved.list()[0].kg, 3.7);
  assert.equal(saved.list()[0].rarity, '传说');
});
test('memory fallback, malformed rows and non-fishing discoveries', () => {
  const b = collection(null);
  assert.equal(b.pearl().saved, false);
  b.relic();
  assert.equal(b.sparks, 0);
  assert.equal(b.fished, false);
  b.treasure();
  assert.equal(b.sparks, 1);
  for (const id of [-1, 4, 7, 1.5, undefined]) assert.equal(b.collect({ id, cm: 38, kg: 0.8 }), null);
  assert.equal(b.fished, false);
  assert.equal(b.collect({ id: 1, cm: 38, kg: 1.1 }).saved, false);
  assert.equal(b.fished, true);
  const old = collection(memory({ wins: -1, cards: [null, {}, [9, 0, 1, 30, 1], [1, 0, 3, 23, 0.4]] }));
  assert.equal(old.total(), 3);
  assert.equal(old.wins, 0);
});
test('gold lengths award exactly one attack, including fully grown legendary fish', () => {
  const b = collection(null);
  for (const [id, cm, max, a, h] of [
    [0, 35, 46, 2, 1],
    [1, 35, 42, 2, 2],
    [2, 60, 82, 3, 2],
    [3, 50, 64, 4, 4]
  ]) {
    const caught = (n) => b.collect({ id, cm: n, kg: 1 });
    assert.equal(caught(cm - 1).attack, a);
    assert.equal(caught(cm - 1).gold, false);
    assert.equal(caught(cm).gold, true);
    assert.equal(caught(cm).attack, a + 1);
    assert.equal(caught(max).attack, a + 1);
    assert.equal(caught(max).health, h);
  }
  assert.equal(b.pearl().health, 4);
  assert.equal(b.relic().attack, 6);
});
test('a recovered whale is in hand and a collected fish upgrades the deck without mutating the book', () => {
  const b = collection(null);
  b.collect({ id: 1, cm: 40, kg: 1.4 });
  b.relic();
  const list = b.list(),
    original = JSON.stringify(list);
  const m = battle(list, () => 0.9);
  const { me, bot } = m.game;
  assert.deepEqual([me.hp, bot.hp, me.energy, bot.energy, me.hand.length, bot.hand.length], [20, 20, 1, 1, 3, 3]);
  assert.ok(me.hand.some((c) => c.id === 7));
  assert.equal(m.summon(me.hand.findIndex((c) => c.id === 7)), false);
  assert.equal(m.summon(me.hand.findIndex((c) => c.id === 1)), true);
  assert.equal(me.field[0].attack, 3);
  me.field[0].health = 0;
  assert.equal(JSON.stringify(list), original);
  assert.equal(JSON.stringify(b.list()), original);
});
test('one draw per turn and one extra energy up to eight, without first-turn attacks', () => {
  const m = fixture(),
    { me, bot, card } = m;
  const meSize = me.hand.length;
  assert.ok(m.summon(0));
  assert.ok(!m.choose(0));
  assert.ok(!m.attack(-1));
  assert.equal(bot.hp, 20);
  m.end();
  assert.equal(me.energy, 2);
  assert.equal(me.hand.length, meSize);
  assert.equal(me.hp, 20);
  assert.ok(m.choose(0));
  assert.ok(m.attack(-1));
  assert.equal(bot.hp, 18);
  assert.equal(m.choose(0), false);
  assert.equal(m.attack(-1), false);
  while (m.game.turn <= 9) {
    me.hand.length = 0;
    bot.field.length = 0;
    bot.hand = [card(4)];
    const n = me.deck.length;
    assert.ok(m.end());
    assert.equal(me.energy, Math.min(8, m.game.turn));
    assert.equal(me.deck.length, n - 1);
    assert.equal(me.hand.length, 1);
  }
});
test('a full board blocks a fourth unit but permits both spells and allows cancelling a targeted heal', () => {
  const m = fixture(),
    { me, unit, card, game } = m;
  me.energy = 8;
  me.field = [unit(1), unit(3), unit(5)];
  me.hand = [card(2), card(4), card(4), card(6)];
  me.hp = 16;
  me.field[1].health = 2;
  assert.equal(m.summon(0), false);
  assert.ok(m.summon(1));
  assert.equal(game.healing, true);
  assert.equal(game.healIndex, 1);
  assert.ok(!m.attack(-1));
  assert.ok(!m.choose(5));
  assert.equal(me.energy, 8);
  assert.ok(m.summon(1));
  assert.equal(game.healing, false);
  assert.ok(m.summon(1) && m.choose(-1));
  assert.equal(me.hp, 19);
  assert.ok(m.summon(1) && m.choose(1));
  assert.equal(me.field[1].health, 4);
  const n = me.deck.length;
  assert.ok(m.summon(1));
  assert.equal(me.deck.length, n - 2);
  assert.equal(me.hand.length, 3);
  assert.equal(me.energy, 4);
  assert.equal(me.field.length, 3);
});
test('rush can only hit units on arrival, respects taunt, and simultaneous damage permits double knockouts', () => {
  const m = fixture(),
    { me, bot, card, unit } = m;
  me.energy = 3;
  me.hand = [card(2)];
  bot.field = [unit(0), unit(5)];
  assert.ok(m.summon(0) && m.choose(0));
  assert.ok(me.field[0].rushOnly);
  assert.ok(!m.attack(-1));
  assert.ok(!m.attack(0));
  assert.equal(me.field[0].ready, true);
  assert.ok(m.attack(1));
  assert.equal(bot.field[1].health, 1);
  assert.equal(me.field[0].health, 1);
  me.field = [unit(0)];
  bot.field = [unit(0)];
  assert.ok(m.choose(0) && m.attack(0));
  assert.equal(me.field.length + bot.field.length, 0);
  bot.hand = [];
  me.energy = 3;
  me.hand = [card(2)];
  assert.ok(m.summon(0) && m.choose(0));
  assert.ok(!m.attack(-1));
  m.end();
  assert.equal(me.field[0].rushOnly, false);
  assert.ok(m.choose(0) && m.attack(-1));
});
test('red sea bream buff checks for an existing fish, not a shell', () => {
  for (const [id, buff] of [
    [5, 0],
    [0, 1],
    [2, 1],
    [3, 1]
  ]) {
    const m = fixture(),
      { me, unit, card } = m;
    me.energy = 4;
    me.field = [unit(id)];
    me.hand = [card(3)];
    assert.ok(m.summon(0));
    const u = me.field[1];
    assert.deepEqual([u.attack, u.health, u.maxHealth, u.ready], [4 + buff, 4 + buff, 4 + buff, false]);
  }
});
test('whale hits all enemy units and denies only their next attack, never damages the hero', () => {
  const m = fixture(),
    { me, bot, unit, card } = m;
  me.energy = 6;
  me.hand = [card(7)];
  bot.hand = [];
  bot.field = [unit(0), unit(3), unit(5)];
  assert.ok(m.summon(0));
  assert.deepEqual(
    bot.field.map((u) => [u.health, u.stunned]),
    [
      [2, true],
      [2, true]
    ]
  );
  assert.equal(bot.hp, 20);
  assert.equal(me.energy, 0);
  assert.equal(me.field[0].ready, false);
  m.end();
  assert.equal(me.hp, 20);
  bot.hand = [];
  bot.deck = [card(4)];
  m.end();
  assert.equal(me.hp, 15);
});
test('the defender observes the same restrictions on taunt, rush, sleep and stun', () => {
  const m = fixture(),
    { me, bot, unit, card } = m;
  me.field = [unit(5)];
  bot.field = [unit(0)];
  bot.hand = [];
  m.end();
  assert.equal(me.hp, 20);
  assert.equal(me.field[0].health, 2);
  me.field = [];
  bot.field = [];
  bot.hand = [card(2)];
  bot.deck = [card(4)];
  m.game.turn = 3;
  m.end();
  assert.equal(me.hp, 20);
  me.field = [unit(3)];
  bot.field = [];
  bot.hand = [card(7)];
  bot.deck = [card(4)];
  m.game.turn = 6;
  m.end();
  assert.equal(me.field[0].health, 2);
  assert.equal(me.field[0].stunned, true);
  assert.equal(m.choose(0), false);
  bot.field = [];
  bot.hand = [];
  bot.deck = [card(4)];
  m.end();
  assert.ok(m.choose(0));
  assert.equal(me.field[0].stunned, false);
});
test('an empty collection can win a complete encounter and terminal state is immutable', () => {
  const m = battle([], () => 0.4),
    { me, bot } = m.game;
  for (let t = 0; t < 30 && !m.game.over; t++) {
    for (let i = 0; i < me.hand.length && me.energy > 0; ) {
      if ((me.hand[i].id === 4 && me.hp === 20) || !m.summon(i)) i++;
      else if (m.game.healing) m.choose(-1);
    }
    for (const u of [...me.field]) {
      if (!m.choose(me.field.indexOf(u))) continue;
      if (!m.attack(bot.field.findIndex((v) => v.taunt)) && bot.field.length) m.attack(0);
    }
    m.end();
    assert.ok(me.field.length <= 3 && bot.field.length <= 3);
  }
  assert.equal(m.game.over, '胜利');
  const final = JSON.stringify(m.game);
  m.end();
  m.summon(0);
  m.choose(0);
  m.attack(0);
  assert.equal(JSON.stringify(m.game), final);
});
test('fatigue ends a stalemate and drawing spells cannot cause an infinite turn', () => {
  const m = fixture(),
    { me, bot, card } = m;
  for (const who of [me, bot]) {
    who.field = [];
    who.hand = [card(6)];
    who.deck = Array.from({ length: 14 }, () => card(6));
  }
  for (let i = 0; i < 32 && !m.game.over; i++) m.end();
  assert.ok(m.game.over);
  assert.ok(me.hp === 0 || bot.hp === 0);
});
