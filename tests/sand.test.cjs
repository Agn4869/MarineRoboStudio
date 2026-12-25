'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
const {SandField} = require('../packaging/web/coast/sand-field.js');
const height = (x,y) => Math.min(.56, (y-29.3)*.15);

test('a closed cove keeps water nonnegative and conserves volume through a cut',()=>{
  const f=new SandField(height);
  const total=()=>f.water.reduce((a,b)=>a+b,0);
  const initial=total();
  for(let y=28.3;y<31.6;y+=.072)f.brush(-42,y,.34,'dig',.1);
  assert.equal(f.sample(-42,30.22,f.water),0);
  for(let i=0;i<205;i++)f.step(i/60,null);
  assert.ok(f.water.every(h=>h>=0&&Number.isFinite(h)));
  assert.ok(Math.abs(initial-total())<initial*1e-5);
  assert.ok(f.sample(-42,30.22,f.water)>.08);
});

test('a sand barrier blocks incoming tide until it is breached',()=>{
  const f=new SandField((x,y)=>y<28.8?-.2:y<29.5?.26:-.23);
  // Keep the seaward side at rest. Only the lagoon starts empty.
  const {Y,DX,W}=SandField;
  for(let k=0;k<f.water.length;k++)if(Y+Math.floor(k/W)*DX>29.5)f.water[k]=0;
  for(let i=0;i<95;i++)f.step(i/60,0);
  assert.equal(f.sample(-42,29.9,f.water),0);
  for(let y=28.45;y<29.8;y+=.058)f.brush(-42,y,.42,'dig',.117);
  for(let i=0;i<120;i++)f.step(i/60,0);
  assert.ok(f.sample(-42,29.9,f.water)>.001);
});

test('sculpting keeps the staircase intact and restoring the beach is reversible',()=>{
  const f=new SandField(height);
  f.remember();
  f.brush(-42,32.55,.64,'dig',.6);
  assert.equal(f.sample(-42,32.55),f.sample(-42,32.55,f.base));
  f.brush(-42,31,.51,'build',.27);
  assert.ok(f.sample(-42,31)>height(0,31));
  f.brush(-42,30,.22,'stone',.2);
  assert.equal(f.rocks.length,1);
  f.remember(); f.reset();
  assert.equal(f.rocks.length,0);
  f.undo();assert.equal(f.rocks.length,1);
  f.undo();assert.deepEqual(f.bed,f.base);
  assert.equal(f.rocks.length,0);
  assert.ok(!f.undo());
});

test('south beach grades extend below the waterline before dropping to deep water',()=>{
  const window={};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../packaging/web/marine_env.js'),'utf8'),{window});
  const env=Object.assign(Object.create(window.MarineEnvironment.prototype),{
    T:require('../packaging/web/three.min.js'),islands:[{x:-44,y:46}],reefs:[]
  });
  const z=(x,y)=>env._relief(x,y,env._baseSeabed(x,y),99).relief;
  for(let x=-49;x<=-35;x++){
    assert.ok(z(x,28.65)>0);
    assert.ok(z(x,23.5)>-.75 && z(x,23.5)<-.2);
    for(let y=23;y<31.5;y+=.4){
      assert.ok(Math.abs(z(x,y+.4)-z(x,y))<.18);
    }
  }
});


test('smoothing a stone removes the underlying obstruction, undo re-seats it',()=>{
  const f=new SandField(height);
  const x=-42,y=30.8;
  f.brush(x,y,.9,'build',.48);
  f.brush(x,y,.34,'stone',1);
  const top=f.sample(x,y);
  assert.ok(top>.5 && f.sample(x,y,f.rim)>.2);
  f.remember();
  assert.ok(f.brush(x,y,.14,'smooth',.12));
  assert.equal(f.rocks.length,0);
  assert.ok(f.rim.every(h=>h===0));
  assert.ok(Math.abs(f.sample(x,y)-f.sample(x,y,f.base))<1e-5);
  for(let s=0;s<10;++s)f.step(s/60,1);
  assert.equal(f.sample(x,y,f.water),0);
  assert.ok(f.undo());
  assert.equal(f.rocks.length,1);
  assert.equal(f.rocks[0].z,top);
  f.brush(x,y,.6,'dig',.18);
  assert.ok(f.rocks[0].z<top);
  assert.equal(f.rocks[0].z,f.sample(x,y));
});

test('the full usable beach extends past both sides of the stairs and into the shallows',()=>{
  const f=new SandField(height);
  for(const x of [-51,-42,-33]){
    for(const y of [25,27,29.8]){
      assert.ok(f.sample(x,y,f.editable)>.95);
      assert.ok(f.brush(x,y,.17,'dig',.1));
      assert.ok(f.sample(x,y)<f.sample(x,y,f.base));
    }
  }
});
