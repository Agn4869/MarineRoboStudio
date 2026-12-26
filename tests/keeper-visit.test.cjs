'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const T=require('../packaging/web/three.min.js');
const script=fs.readFileSync(path.join(__dirname,'../packaging/web/coast/keeper-visit.js'),'utf8');

function setup() {
  let now=10,changes=0;
  const classes=new Set();
  const classList={add:(...names)=>names.forEach(s=>classes.add(s)),
    remove:(...names)=>names.forEach(s=>classes.delete(s)),
    contains:s=>classes.has(s),toggle:(s,yes)=>yes?classes.add(s):classes.delete(s)};
  const sleep={},caption={},use={querySelector:()=>caption},veil={style:{}};
  const hud={classList,querySelectorAll:()=>[use,sleep],querySelector:()=>veil,remove(){this.removed=true;}};
  const night={click(){changes++;classList.toggle('night-nav',!classList.contains('night-nav'));}};
  const document={createElement:()=>hud,body:{appendChild(){},classList},
    getElementById:id=>id==='ambienceNight'?night:null};
  const window={};
  vm.runInNewContext(script,{window,document,performance:{now:()=>now}});
  const room=new T.Group(),cam=new T.PerspectiveCamera(58,1.7,.035,1000);
  room.position.set(-43,46,6);room.rotation.z=.38;
  const eye=new T.Vector3(0,-1.06,1.107);
  cam.position.copy(room.localToWorld(eye));cam.up.set(0,0,1);
  cam.zoom=.865;cam.updateProjectionMatrix();
  const lights={day:{value:1},lamp:{value:1},desk:{value:1}};
  const view=window.createKeeperVisit(T,room,cam,lights);
  function click(x,y,z){
    cam.lookAt(room.localToWorld(new T.Vector3(x,y,z)));
    return view.interact({target:{getBoundingClientRect:()=>({left:23,top:12,width:480,height:320})},
      clientX:263,clientY:172});
  }
  function advance(count){
    let pose;
    for(let i=0;i<count;i++){
      now+=100;
      pose=view.update(.016,{x:0,y:-1.06},2.31,-.24);
    }
    return pose;
  }
  return {view,cam,lights,click,advance,sleep,hud,changes:()=>changes};
}

test('Keeper cabin picks local props under world rotation without double actions',()=>{
  const f=setup();
  f.click(-1.503,.337,.802);
  assert.equal(f.lights.lamp.value,0);
  assert.equal(f.lights.desk.value,1);
  assert.equal(f.view.active,false);
  f.click(.38,1.162,.79);
  assert.equal(f.view.mode,'log');
  assert.ok(f.advance(9).pitch<-.8);
  assert.equal(f.view.back(),true);
  f.advance(10);
  assert.equal(f.view.active,false);
  assert.equal(f.click(0,-1.621,.611),'exit');
});
test('Keeper rest changes day/night exactly once, returns in real time and is cancellable',()=>{
  const f=setup();
  f.click(-1.39,-.34,.46);
  assert.equal(f.view.mode,'bed');
  assert.ok(f.advance(11).z<.72);
  f.sleep.onclick();f.sleep.onclick();f.advance(33);
  assert.equal(f.changes(),1);
  assert.equal(f.lights.day.value,0);
  assert.equal(f.view.active,false);
  f.click(-1.39,-.34,.46);f.sleep.onclick();f.advance(4);
  f.view.back();f.advance(39);
  assert.equal(f.changes(),1);
  assert.equal(f.view.active,false);
  f.click(-1.39,-.34,.46);f.sleep.onclick();f.advance(49);
  assert.equal(f.changes(),2);
  assert.equal(f.lights.day.value,1);
});
test('Scope returns normal projection including forced scene exit',()=>{
  const f=setup();
  f.click(1.664,.604,.962);
  f.advance(11);
  assert.equal(f.view.mode,'scope');
  assert.ok(f.cam.zoom>2);
  f.view.close();
  assert.equal(f.cam.zoom,.865);
  assert.ok(f.hud.removed);
});
