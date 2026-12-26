// node --test tests/wind-access.test.cjs. Uses the shipped G1, no WebGL.
const test=require('node:test'),assert=require('node:assert/strict');
const path=require('node:path'),fs=require('node:fs'),vm=require('node:vm');
const dir=path.join(__dirname,'../packaging/web/coast');
const T=require(path.join(dir,'../three.min.js'));
const read=f=>fs.readFileSync(path.join(dir,f),'utf8');
async function setup(){
  const listeners={},noop=()=>{};
  const node=()=>({children:[],classList:{contains:()=>false,remove:noop,add:noop},
    dataset:{},append(b){this.children.push(b);},replaceChildren(){this.children=[];},
    querySelectorAll:()=>[{},{}],lastElementChild:{children:[],append:noop,replaceChildren:noop,
      querySelector:()=>({lastChild:{nodeValue:''}})}});
  const window={addEventListener:(type,cb)=>listeners[type]=cb,
    createBubbleSub:()=>({group:new T.Group(),update:noop,setHatch:noop,seat:[0,0,0],eye:[0,0,0]})};
  const document={currentScript:{src:'https://local/captain-model.js'},createElement:node,
    body:{...node(),appendChild:noop}};
  const bytes=fs.readFileSync(path.join(dir,'g1-captain.bin'));
  const fetch=async()=>({ok:true,arrayBuffer:async()=>Uint8Array.from(bytes).buffer});
  for(const file of ['captain-model.js','expedition.js'])
    vm.runInNewContext(read(file),{window,document,URL,fetch,console});
  const rig=window.createDeckCaptain(T);await rig.ready;
  assert.ok(rig.body.parent.visible);
  const cam=new T.PerspectiveCamera();cam.up.set(0,0,1);
  const ctx={T,scene:new T.Scene(),env:{harborMode:true,seabedZ:()=>-9,_clearance:()=>8,
    reefs:[],islands:[],buoyCoords:[],lamp:{value:new T.Vector4()},lampDir:{value:new T.Vector3()}},
    site:{footprints:[],piles:[]},waterAt:()=>({z:.1}),getDockedVessels:()=>[],
    simTime:()=>3,el:()=>null,fishDeck:{active:false},isPaused:()=>false};
  const api=window.createPierTrips(ctx,{addEventListener:noop});
  const p={...api.wind,z:-.9};
  const key=(code,up=false)=>listeners[up?'keyup':'keydown']({code,target:{},preventDefault:noop,stopImmediatePropagation:noop});
  const run=(n=1)=>{while(n--&&api.active){api.frame(1/60,3,cam,rig,p);rig.root.updateMatrixWorld(true);}};
  api.enter('ladder',p,where=>Object.assign(p,where));
  return {ctx,api,rig,run,key,p,cam};
}

test('WT-01: visit the west hatch from the far rail, inspect, walk and return',async()=>{
  const {api,rig,run,p,key,ctx,cam}=await setup();
  run(123);key('KeyC');run();
  assert.ok(!rig.root.visible&&cam.position.z>p.z);
  key('KeyC');run(1100);
  assert.ok(api.onDeck&&rig.root.visible);
  key('KeyD');run(195);key('KeyD',true);
  assert.ok(p.x>12);
  key('KeyE');run(35);
  assert.ok(api.onDeck&&p.x>11,'walk back to hatch, do not teleport through the tower');
  key('KeyE');run(12);const before=p.x;run(20);assert.equal(p.x,before);
  key('KeyE');run(240);
  const room=ctx.scene.getObjectByName('WT-01 / tower base');
  assert.ok(room?.visible&&!rig.root.visible&&!api.onDeck);
  assert.ok(!api.inCabin&&api.depthZ===null,'submarine log stays separate');
  assert.ok(Math.abs(p.z-5.6)<1e-5);
  key('KeyR');run(35);assert.ok(cam.fov<60&&cam.near<.05);
  for(const k of ['KeyW','KeyA','KeyS','KeyD']){
    key(k);run(110);key(k,true);
    assert.ok(Math.hypot(p.x-11,p.y+78)<.683&&cam.fov>65);
  }
  key('KeyE');run(2);
  assert.ok(api.onDeck&&rig.root.visible&&!room.visible);
  assert.ok(Math.abs(p.x-9.605)<.001&&Math.abs(p.z-5.03)<.001);
  key('KeyE');run(3);assert.ok(room.visible);
  api.leave();assert.ok(!room.visible&&!api.active);
});

test('WT-01 real rig: fixed contacts, pause, reversible landing and clear return',async()=>{
  const {api,rig,run,p,key,ctx}=await setup();
  const point=(joint,x=0,y=0,z=0)=>joint.localToWorld(new T.Vector3(x,y,z));
  let samples=0,maxSlip=0,maxPalm=0,prev=null;
  for(let i=0;i<1300&&!api.onDeck;i++){
    run();
    if(prev)assert.ok(prev.distanceTo(rig.root.position)<.08,'position jump '+i+' '+JSON.stringify(p));
    prev=rig.root.position.clone();
    if(p.z<.35||p.z>4.26)continue;
    assert.ok(Math.abs(p.y+78)<1e-6&&p.yaw===0);
    const feet=[rig.legL,rig.legR].map(h=>point(h.userData.foot,0,0,-.0529));
    const hands=[rig.armL,rig.armR].map(a=>point(a.fore,.295,-.026*a.side,-.01));
    for(const h of [rig.legL,rig.legR])assert.ok(point(h.userData.knee).x+.047<8.95-.026);
    const error=feet.map(v=>Math.hypot(v.x-8.827,v.z+.664-.295*Math.round((v.z+.664)/.295)));
    maxSlip=Math.max(maxSlip,Math.min(...error));
    maxPalm=Math.max(maxPalm,Math.min(...hands.map(v=>Math.hypot(v.x-8.95,Math.abs(v.y+78)-.28))));
    if(++samples===100){
      const h=hands[0];key('Space');run(25);
      assert.ok(h.distanceTo(point(rig.armL.fore,.295,-.026,-.01))<1e-6);
      key('Space');const z=p.z;key('KeyF');run(41);assert.ok(p.z<z);prev=rig.root.position.clone();key('KeyF');
    }
  }
  assert.ok(samples>300&&api.onDeck,'must complete ascent');
  assert.ok(maxSlip<.003,'stance foot error '+maxSlip);
  assert.ok(maxPalm<.004,'rail grip error '+maxPalm);
  assert.ok(Math.abs(p.x-9.605)<1e-5&&Math.abs(p.z-5.03)<1e-5);
  run(2);assert.ok(Math.abs(p.yaw)<.01);
  key('KeyD');
  for(let i=0;i<480;i++){
    run();const r=Math.hypot(p.x-11,p.y+78);assert.ok(r>1.38&&r<1.51);
    for(const s of [-1,1])assert.ok(Math.hypot(p.x-9.42,p.y+78+s*.28)>.19);
  }
  key('KeyD',true);key('KeyF');run(1200);
  assert.ok(!api.active&&!api.blocked(p.x,p.y));assert.equal(p.z,-.9);
  api.enter('cockpit',p,()=>{});run();assert.ok(api.inCabin);key('KeyC');run();assert.ok(!api.inCabin);
  api.leave();assert.ok(!api.active);
});

