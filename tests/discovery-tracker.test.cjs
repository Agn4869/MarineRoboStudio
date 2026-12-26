'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
global.window=global;
require('../packaging/web/coast/card-rules.js');
require('../packaging/web/coast/discoveries.js');

function fixture(rows=new Map()){
  const book=seaCards.collection({getItem:k=>rows.get(k),setItem:(k,v)=>rows.set(k,v)});
  const awards=[],visit={looking:false,rested:false};
  const ctx={
    env:{harborMode:true},trips:{onDeck:false},shore:{light:{zone:'',visit}},
    captain:{driving:false},room:{visible:false,atDesk:false},
    paused:false,isPaused:()=>ctx.paused,
    boat:{east:0,north:0,u:4},current:()=>({boat:ctx.boat})
  };
  const {tick,earn}=seaDiscoveries.tracker(ctx,book,c=>awards.push(c.discovery));
  function frames(n,blocked=false){
    for(let i=0;i<n;i++)tick(.25,blocked);
  }
  function sail(metres){
    for(let i=0;i<metres;i++){ctx.boat.east++;tick(.25);}
  }
  return {book,awards,visit,ctx,frames,sail,tick,earn};
}

test('六项探索各发一张卡，重新进入或重载卡册不再通知',()=>{
  const db=new Map();
  const ids=['summit','spyglass','dream','skipper','sandmark','watch'];
  function explore({ctx,visit,frames,sail,earn}){
    ctx.shore.light.zone='balcony';
    frames(1);
    ctx.shore.light.zone='';
    visit.looking=true;
    frames(6);
    visit.looking=false;
    visit.rested=true;
    frames(1);
    ctx.captain.driving=true;
    frames(1);
    sail(5);
    earn('sandmark');
    ctx.room.visible=ctx.room.atDesk=true;
    frames(20);
  }
  const first=fixture(db);
  explore(first);
  explore(first);
  assert.deepEqual(first.awards,ids);
  const restored=fixture(db);
  explore(restored);
  assert.deepEqual(restored.awards,[]);
  assert.deepEqual(restored.book.list(),first.book.list());
  assert.equal(restored.book.total(),6);
  assert.ok(ids.every(restored.book.hasDiscovery));
  assert.equal(restored.book.fished,false);
  assert.equal(restored.book.sparks,0);
});

test('只有在港区实际登上风机或灯塔外廊才触发同一项登高奖励',()=>{
  const {ctx,frames,awards}=fixture();
  ctx.trips.onDeck=true;
  ctx.env.harborMode=false;
  frames(1);
  ctx.env.harborMode=true;
  ctx.paused=true;
  frames(1);
  ctx.paused=false;
  frames(1,true);
  assert.deepEqual(awards,[]);
  frames(1);
  ctx.trips.onDeck=false;
  ctx.shore.light.zone='balcony';
  frames(2);
  assert.deepEqual(awards,['summit']);
});

test('望远镜需连续观察 1.5 秒，暂停、界面遮挡和卡顿不跳过计时',()=>{
  const {ctx,visit,tick,frames,awards}=fixture();
  visit.looking=true;
  frames(5);
  visit.looking=false;
  frames(1);
  visit.looking=true;
  tick(30);
  frames(4);
  ctx.paused=true;
  frames(20);
  ctx.paused=false;
  frames(20,true);
  assert.deepEqual(awards,[]);
  frames(1);
  assert.deepEqual(awards,['spyglass']);
});

test('观察室需可见且在座，离座后重新计满 5 秒，非港区也可完成',()=>{
  const {ctx,frames,awards}=fixture();
  ctx.env.harborMode=false;
  ctx.room.atDesk=true;
  frames(21);
  ctx.room.visible=true;
  frames(19);
  ctx.room.atDesk=false;
  frames(1);
  ctx.room.atDesk=true;
  frames(19);
  frames(10,true);
  assert.deepEqual(awards,[]);
  frames(1);
  assert.deepEqual(awards,['watch']);
});

test('只累计手动驾驶的 5 米，漂移、闪现、换船和暂停期间的位移均不计入',()=>{
  const {ctx,tick,sail,awards}=fixture();
  sail(8);
  ctx.captain.driving=true;
  ctx.boat.u=.15;
  sail(8);
  ctx.boat.u=4;
  sail(4);
  ctx.boat.north+=90;
  tick(.25);
  sail(4);
  ctx.boat={...ctx.boat};
  tick(.25);
  sail(4);
  ctx.captain.driving=false;
  tick(.25);
  ctx.captain.driving=true;
  tick(.25);
  ctx.paused=true;
  sail(6);
  ctx.paused=false;
  tick(.25);
  sail(4);
  assert.deepEqual(awards,[]);
  ctx.boat.north++;
  tick(.25);
  assert.deepEqual(awards,['skipper']);
});

test('低帧率下以每秒 1 米航行，单帧闪现 5 米不能替代真实航程',()=>{
  const {ctx,tick,awards}=fixture();
  ctx.captain.driving=true;
  ctx.boat.u=1;
  tick(.25);
  ctx.boat.east+=5;
  tick(.25);
  for(let i=0;i<19;i++){ctx.boat.east+=.25;tick(.25);}
  assert.deepEqual(awards,[]);
  ctx.boat.east+=.25;
  tick(.25);
  assert.deepEqual(awards,['skipper']);
});

test('探索事件不能直接领取奇物卡，实际钓获仍可收下',()=>{
  const {book,awards,earn}=fixture();
  for(const id of ['unknown','slipper','bottle'])earn(id);
  assert.equal(book.total(),0);
  assert.deepEqual(awards,[]);
  for(const id of ['slipper','bottle']){
    assert.equal(book.collect({odd:true,id}).discovery,id);
    earn(id);
  }
  assert.equal(book.total(),2);
  assert.deepEqual(awards,[]);
});
