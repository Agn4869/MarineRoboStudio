'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
global.window=global;
require('../packaging/web/coast/pier-fishing.js');
require('../packaging/web/coast/card-rules.js');

function until(game,phase){
  for(let i=0;i<900&&game.s.phase!==phase;i++){
    const s=game.s;
    if(s.phase==='fight'){
      if(s.down&&s.tension>.72)game.release();
      if(!s.down&&s.tension<.35)game.press();
      if(s.fish.odd)assert.equal(s.surge,false);
    }
    game.tick(1/30);
  }
  assert.equal(game.s.phase,phase);
}
function land(game){
  game.press();
  for(let i=0;i<13;i++)game.tick(.1);
  game.release();
  until(game,'bite');
  game.press();
  until(game,'caught');
}

test('首次必钓到鱼，后续拖鞋和漂流瓶各占 5%，不覆盖鱼获纪录',()=>{
  let roll=0;
  const deck={firstCatch:true,collect:()=>({count:1})};
  const game=createPierAngling(()=>roll,deck);
  land(game);
  assert.equal(game.s.fish.name,'黑鲷');
  const best=game.s.best;
  assert.ok(game.collect());
  deck.firstCatch=false;
  for(const [n,id] of [[0,'slipper'],[.0499,'slipper'],[.05,'bottle'],[.0999,'bottle']]){
    roll=n;
    game.press();
    land(game);
    assert.equal(game.s.fish.id,id);
    assert.equal(game.s.count,1);
    assert.equal(game.s.best,best);
    assert.equal(game.s.record,false);
    assert.ok(game.collect());
  }
  roll=.10;
  game.press();
  land(game);
  assert.equal(game.s.count,2);
});

test('奇物可回收或收入卡册，重试不丢失，重复确认不多发，读档保留卡牌',()=>{
  const rows=new Map();
  const db={getItem:k=>rows.get(k),setItem:(k,v)=>rows.set(k,v)};
  const book=seaCards.collection(db);
  book.collect({id:0,cm:24,kg:.3});
  for(const [roll,id] of [[.01,'slipper'],[.07,'bottle']]){
    const game=createPierAngling(()=>roll,{firstCatch:false,collect:book.collect});
    const before=book.total();
    land(game);
    game.press();
    until(game,'ready');
    assert.equal(book.total(),before);
    for(let copy=1;copy<=2;copy++){
      land(game);
      assert.equal(game.collect({collect:()=>null}),false);
      assert.equal(game.s.phase,'caught');
      assert.ok(game.collect());
      assert.equal(game.s.card.discovery,id);
      assert.equal(game.s.card.spell,true);
      assert.equal(game.collect(),false);
      assert.equal(book.total(),before+copy);
      game.press();
    }
    const stored=seaCards.collection(db).list().find(c=>c.discovery===id);
    assert.equal(stored.copies,2);
  }
});
