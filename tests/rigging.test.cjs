// Headless checks for moving models. Use the same Three revision
// as the local player; the canvas stub skips only the decorative sail print.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const vm = require('node:vm');
const web = path.resolve(__dirname, '../packaging/web');
const T = require(path.join(web, 'three.min.js'));
const draw = new Proxy({createLinearGradient:()=>({addColorStop(){}})}, {
  get(obj, key){return obj[key] ?? (()=>{});}
});
const context = {window:{},document:{createElement:()=>({getContext:()=>draw})}};
for(const file of ['formation','daysailer']){
  vm.runInNewContext(fs.readFileSync(path.join(web,'coast',file+'.js'),'utf8'), context);
}
test('the camera and the escort cannot snap on a single-file order', () => {
  const team = new context.window.EscortFormation([{},{},{}]);
  for (const mode of ['column','beam','column','wedge']) {
    const last=team.framingScale;
    team.mode=mode;
    assert.equal(team.framingScale,last);
    for(let k=0;k<960;k++){
      const prev=team.framingScale;
      for(const {boat,command} of team.members){
        const r=boat.r;
        command.planar(boat,1/30);
        assert.ok(Math.abs(boat.r-r)<=1.24/30+1e-7);
      }
      assert.ok(Math.abs(team.framingScale-prev)<.012);
    }
    assert.ok(team.settled);
  }
});
test('wind shifts move the cloth and boom; re-berthing stows both sails', () => {
  const {group,setRig,stow}=context.window.createDaysailer(T);
  const main=group.getObjectByName('Full batten main');
  const jib=group.getObjectByName('Roller jib');
  const boat=Object.freeze({heading:Math.PI/2,u:2,v:0});
  assert.ok(!main.visible && !jib.visible);
  const side=()=>main.geometry.attributes.position.getY(12);
  setRig(1,1/30,boat,8,70,0,false);
  assert.ok(main.visible && jib.visible && side()>.1);
  const version=main.geometry.attributes.position.version;
  setRig(1,0,boat,8,70,0,false);
  assert.equal(main.geometry.attributes.position.version,version);
  for(let i=1;i<=90;i++)setRig(1+i/30,1/30,boat,8,-70,.2,false);
  assert.ok(side()<-.1);
  group.traverse(n=>{
    if(!n.isMesh)return;
    assert.ok(n.geometry.attributes.position.array.every(Number.isFinite));
    if (!n.material.isMeshBasicMaterial) assert.ok(n.geometry.attributes.normal.array.every(Number.isFinite));
  });
  stow();
  assert.ok(!main.visible && !jib.visible);
});

test('G1 keeps only the original open head link, without front or rear infill', async () => {
  const source=path.join(web,'coast','captain-model.js');
  const ctx={window:{},URL,document:{currentScript:{src:require('node:url').pathToFileURL(source).href}},
    fetch:async url=>({ok:true,arrayBuffer:()=>Uint8Array.from(fs.readFileSync(url)).buffer})};
  vm.runInNewContext(fs.readFileSync(source,'utf8'),ctx);
  const g1=ctx.window.createDeckCaptain(T);
  await g1.ready;
  assert.equal(g1.head.children.length,1);
  const head=g1.head.children[0];
  assert.ok(head.isMesh);
  const words=new Uint16Array(Uint8Array.from(fs.readFileSync(path.join(web,'coast','g1-captain.bin'))).buffer);
  let link=2;
  // Two pelvis parts, six mirrored leg links, two waist parts and a torso precede the head.
  for(let i=0;i<11;i++)link+=2+3*(words[link]+words[link+1]);
  assert.equal(head.geometry.attributes.position.count,words[link]);
  assert.equal(head.geometry.index.count,3*words[link+1]);
  head.geometry.computeBoundingBox();
  const {max,min}=head.geometry.boundingBox;
  assert.ok(max.x<=.074 && min.x>=-.067 && max.z<=.156);
  const c=head.geometry.attributes.color;
  assert.ok(c.array.every(value=>value>=0 && value<.09));
  g1.walk(1,.8,0,0,0);
  g1.root.updateMatrixWorld(true);
  assert.ok(head.matrixWorld.elements.every(Number.isFinite));
});
