'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const path=require('node:path');

function setup(){
  const pending=[],retry=[],warnings=[];
  const scope={window:{},setTimeout:fn=>retry.push(fn),console:{warn:(_,file)=>warnings.push(file)}};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../packaging/web/marine_env.js'),'utf8'),scope);
  const env=Object.create(scope.window.MarineEnvironment.prototype);
  env.textures=new Map();
  env.T={
    Texture:class { repeat={set:(x,y)=>this.tile=[x,y]}; },
    ImageLoader:class { load(url,loaded,progress,failed){pending.push({url,loaded,failed});} }
  };
  return {env,pending,retry,warnings};
}

test('a broken texture request recovers in place for all material instances',()=>{
  const {env,pending,retry,warnings}=setup();
  const tex=env._texture('coast/concrete_Diffuse.jpg',8);
  pending.shift().failed();
  assert.equal(env._texture('coast/concrete_Diffuse.jpg',8),tex);
  assert.equal(pending.length,0);
  retry.shift()();
  const second=pending.shift();
  assert.match(second.url,/retry=1$/);
  const image={width:1024};
  second.loaded(image);
  assert.equal(tex.image,image);
  assert.equal(tex.needsUpdate,true);
  assert.deepEqual(tex.tile,[8,8]);
  assert.equal(retry.length+warnings.length,0);
});
test('permanent failures stop after two retries',()=>{
  const {env,pending,retry,warnings}=setup();
  env._texture('grass.jpg');
  for(let n=0;n<3;n++){
    pending.shift().failed();
    if(n<2)retry.shift()();
  }
  assert.equal(pending.length+retry.length,0);
  assert.deepEqual(warnings,['grass.jpg']);
});
