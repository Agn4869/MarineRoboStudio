'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
global.window=global;
require('../packaging/web/coast/pier-fishing.js');

function advance(g,seconds,aim=0,step=1/60){
  for(let t=0;t<seconds-1e-8;t+=step)g.tick(Math.min(seconds-t,step),aim);
}
function cast(g,power=.63){
  g.press();
  advance(g,1.26*power);
  g.release();
  assert.equal(g.s.phase,'cast');
  const flight=g.s.flight;
  advance(g,flight+.02);
  assert.equal(g.s.phase,'wait');
}
function hook(g,power){
  cast(g,power);
  advance(g,g.s.delay);
  assert.equal(g.s.phase,'bite');
  g.press();
  assert.equal(g.s.phase,'fight');
}
function land(g,h){
  const s=g.s;
  for(let i=0;i<32/h && s.phase==='fight';i++){
    if(s.down&&s.tension>.72)g.release();
    if(!s.down&&s.tension<.35)g.press();
    g.tick(h);
    assert.ok(s.tension>=0&&s.tension<=1);
    const p=g.target();
    assert.ok(Number.isFinite(p.x+p.y));
  }
  assert.equal(s.phase,'land');
  advance(g,1.12);
  assert.equal(s.phase,'caught');
  assert.ok(s.fish.kg>0 && s.fish.cm>=21);
}
test('岸边抛竿方向有限，蓄力饱和，失焦不抛竿',()=>{
  const g=createPierAngling(()=>.3);
  advance(g,4,-1);
  assert.ok(g.s.aim<-.5);
  for(let d=1;d<22;d+=.2){
    assert.ok(Math.hypot(20.37+d*Math.sin(g.s.aim)-8,-23.58+d*Math.cos(g.s.aim)+10)>3);
  }
  advance(g,4,1); assert.equal(g.s.aim,.20);
  g.press();advance(g,3);
  assert.equal(g.s.power,1);
  const t=g.target();
  assert.ok(Math.abs(Math.hypot(t.x-20.37,t.y+23.58)-19.8)<1e-6);
  g.cancel();g.release();
  assert.equal(g.s.phase,'ready');
  assert.equal(g.s.power,0);
  g.tick(10);
  assert.ok(g.s.age<.151);
});
test('早提竿和错过咬钩都会失败，重新抛竿不计渔获',()=>{
  const g=createPierAngling(()=>.4);
  cast(g,0);assert.equal(g.s.cast,5.2);
  g.press();assert.equal(g.s.phase,'miss');assert.match(g.s.reason,/提前/);
  g.press();assert.equal(g.s.phase,'ready');
  cast(g);advance(g,g.s.delay+g.s.window+.1);
  assert.equal(g.s.phase,'miss');assert.match(g.s.reason,/早点/);
  advance(g,3);assert.equal(g.s.phase,'ready');assert.equal(g.s.count,0);
});
test('持续紧线会断线，持续松线会脱钩',()=>{
  for(const loose of [false,true]){
    const g=createPierAngling(()=>.71);
    hook(g,1);
    if(loose)g.release();
    for(let i=0;i<600&&g.s.phase==='fight';i++)g.tick(1/60);
    assert.equal(g.s.phase,'miss');
    assert.match(g.s.reason,loose?/脱钩/:/断/);
    assert.equal(g.s.count,0);
  }
});
test('四种鱼可通过控制张力钓起，放生后保留重量纪录',()=>{
  for(const step of [1/12,1/60,1/120]){
    for(const [roll,name] of [[0,'黑鲷'],[.47,'黄鳍鲷'],[.6,'花鲈'],[.999,'真鲷']]){
      const g=createPierAngling(()=>roll);
      hook(g,1);land(g,step);
      assert.equal(g.s.fish.name,name);
      const first=g.s.fish.kg;
      assert.equal(g.s.best,first);
      assert.equal(g.s.count,1);
      g.press();assert.equal(g.s.phase,'release');
      advance(g,1.2);assert.equal(g.s.phase,'ready');assert.equal(g.s.fish,null);
      hook(g,.19);land(g,step);
      assert.equal(g.s.count,2);assert.equal(g.s.best,Math.max(first,g.s.fish.kg));
    }
  }
});
test('相同水域切换鱼饵影响鱼种分布',()=>{
  const result=[0,1,2].map(i=>{
    const g=createPierAngling(()=>.4);
    g.s.bait=i;
    cast(g,.34);
    return g.s.fish.name;
  });
  assert.deepEqual(result,['黑鲷','黄鳍鲷','花鲈']);
});
test('G1 双手在抛竿和收线时贴合握把和轮柄',async()=>{
  const T=require('../packaging/web/three.min.js');
  const fs=require('node:fs');
  const {runInNewContext}=require('node:vm');
  const {pathToFileURL}=require('node:url');
  const source=require.resolve('../packaging/web/coast/captain-model.js');
  const root={};
  runInNewContext(fs.readFileSync(source,'utf8'),{
    window:root,URL,document:{currentScript:{src:pathToFileURL(source).href}},
    fetch:async url=>({ok:true,arrayBuffer:()=>Uint8Array.from(fs.readFileSync(url)).buffer})
  });
  const model=root.createDeckCaptain(T);
  await model.ready;
  const p=new T.Vector3();
  for(const pitch of [.15,.39,.76,1.14,1.5]){
    const c=Math.cos(pitch),s=Math.sin(pitch);
    for(let i=0;i<16;i++){
      const wind=i*Math.PI/8;
      model.angling(.12,pitch,.65,wind);model.root.updateMatrixWorld(true);
      const x=.002+.058*Math.sin(wind),h=-.108+.058*Math.cos(wind);
      const left=new T.Vector3(.347+c*x-s*h,.104,.943+s*x+c*h);
      const right=new T.Vector3(.347+.054*c,-.061,.943+.054*s);
      for(const a of [model.armL,model.armR]){
        p.set(.295,-.026*a.side,-.01).applyMatrix4(a.fore.matrixWorld);
        assert.ok(p.distanceTo(a===model.armL?left:right)<.001);
      }
    }
  }
});
