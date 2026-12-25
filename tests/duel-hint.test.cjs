'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
global.window=global;
require('../packaging/web/coast/card-rules.js');
require('../packaging/web/coast/duel-hint.js');
const unit=(extra={})=>({name:'黑鲷',attack:2,health:1,ready:true,...extra});

test('coach chooses immediate lethal, without changing the game or reading hidden cards',()=>{
  const {game:g}=seaCards.battle();
  g.me.field=[unit()];g.bot.hp=2;
  const before=JSON.stringify(g);
  const hint=adviseSeaDuel(g);
  assert.equal(hint.action,'pick');
  assert.deepEqual(hint.target,['strike',-1]);
  assert.equal(JSON.stringify(g),before);
  g.bot.hand=Object.freeze([]);
  g.me.deck.fill(null);
  assert.deepEqual(adviseSeaDuel(g),hint);
});
test('coach respects taunt, stun and the first-turn rush restriction',()=>{
  const {game:g}=seaCards.battle();
  g.me.hand=[];g.me.field=[unit({stunned:true}),unit({attack:5,health:6,rushOnly:true})];
  g.bot.field=[unit(),unit({name:'珍珠贝',taunt:true,attack:1,health:4})];
  const h=adviseSeaDuel(g);
  assert.equal(h.i,1);assert.deepEqual(h.target,['strike',1]);
  g.bot.field=[];
  assert.equal(adviseSeaDuel(g).action,'end');
});
test('coach can complete a full match using only valid UI steps',()=>{
  for(const n of [.01,.24,.5,.77,.99]){
    const m=seaCards.battle([],()=>n);
    for(let i=0;i<110&&!m.game.over;i++){
      const h=adviseSeaDuel(m.game);
      const fn={play:'summon',strike:'attack',pick:'choose',end:'end'}[h.action];
      assert.ok(m[fn](h.i),h.text);
    }
    assert.ok(m.game.over,'no cycles');
    assert.equal(adviseSeaDuel(m.game),null);
  }
});
