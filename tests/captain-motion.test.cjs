// Exercise the controller and the shipped G1 together, without a renderer.
'use strict';
const test=require('node:test'), assert=require('node:assert/strict');
const path=require('node:path'),fs=require('node:fs'),vm=require('node:vm');
const dir=path.join(__dirname,'../packaging/web/coast');
const T=require(path.join(dir,'../three.min.js'));
async function setup(){
  const noop=()=>{},events={};
  function node(){
    const flags=new Set();
    return {children:[],dataset:{},style:{},setAttribute:noop,after:noop,addEventListener:noop,
      classList:{contains:k=>flags.has(k),add:k=>flags.add(k),remove:k=>flags.delete(k),
        toggle:(k,on)=>on?flags.add(k):flags.delete(k)},
      append(...items){for(const item of items){item.parentElement=this;this.children.push(item);}},
      appendChild(b){this.append(b);},replaceChildren(){this.children=[];},
      querySelectorAll:s=>s==='b,span'?[{},{}]:[],querySelector:()=>({lastChild:{}}),
      get lastElementChild(){return this.bar??=node();}};
  }
  const elements={views:node(),viewName:node()};
  const window={addEventListener:(k,cb)=>(events[k]??=[]).push(cb),
    createExplorer:()=>({exit:noop,update:noop}),
    createBridgePilot:()=>({close:noop,keydown:noop,update:noop}),
    createBubbleSub:()=>({group:new T.Group(),update:noop,setHatch:noop,seat:[0,0,0],eye:[0,0,0]})};
  const document={currentScript:{src:'https://local/captain-model.js'},createElement:node,
    getElementById:k=>elements[k],body:node(),addEventListener:noop};
  const bytes=fs.readFileSync(path.join(dir,'g1-captain.bin'));
  const fetch=async()=>({ok:true,arrayBuffer:async()=>Uint8Array.from(bytes).buffer});
  const sandbox={window,document,fetch,console,URL,performance:{now:()=>0}};
  let rig;
  for(const file of ['captain-model.js','expedition.js','captain.js']){
    vm.runInNewContext(fs.readFileSync(path.join(dir,file),'utf8'),sandbox,{filename:file});
    if(file==='captain-model.js'){
      const create=window.createDeckCaptain;
      window.createDeckCaptain=t=>rig=create(t);
    }
  }
  const canvas=node(),cam=new T.PerspectiveCamera();cam.up.set(0,0,1);
  const exp=window.createExplorer(T,cam,canvas);
  const dry=(x,y)=>y>-65&&x>0, surface=(x,y)=>dry(x,y)?1.01:-3;
  const ctx={T,scene:new T.Scene(),env:{harborMode:true,seabedZ:()=>-9,_clearance:()=>8,
    reefs:[],islands:[],buoyCoords:[],lamp:{value:new T.Vector4()},lampDir:{value:new T.Vector3()}},
    shore:{spawn:{x:20,y:-38,yaw:0},surface,ground:surface,deck:(x,y)=>dry(x,y)?1.01:null,
      blocked:()=>false,cameraBarrier:()=>false},
    leaveFreeCamera:()=>exp.exit(),site:{berths:[],footprints:[],piles:[]},
    getDockedVessels:()=>[],waterAt:()=>({z:.1,dzdx:0,dzdy:0}),current:()=>({}),
    simTime:()=>3,el:()=>null,fishDeck:{active:false},isPaused:()=>false};
  ctx.trips=window.createPierTrips(ctx,canvas);
  exp.bindCaptain(ctx);
  let t=0;
  const run=(n=1)=>{while(n--)exp.update(t+=1000/60);rig.root.updateMatrixWorld(true);};
  run();await rig.ready;
  function key(code,up=false){
    let stop=false;
    for(const listener of events[up?'keyup':'keydown']){
      listener({code,target:{},preventDefault:noop,stopImmediatePropagation(){stop=true;}});
      if(stop)break;
    }
  }
  function planted(){
    assert.ok(!ctx.captain.fix.swimming&&rig.root.visible);
    assert.equal(rig.root.position.z,1.01);
    for(const h of [rig.legL,rig.legR]){
      const sole=h.userData.foot.localToWorld(new T.Vector3(0,0,-.0529));
      assert.ok(Math.abs(sole.z-1.01)<.003,'sole z: '+sole.z);
    }
    assert.ok(!ctx.scene.getObjectByName('G1 surface ripples')?.visible);
  }
  return {ctx,exp,rig,run,key,planted};
}
test('WT-01 descent and interrupted ladder both flash back onto two planted soles',async()=>{
  const {ctx,exp,run,key,planted}=await setup();
  exp.startOnIsland('ladder');run(1000);
  assert.ok(ctx.trips.onDeck&&!ctx.captain.fix.swimming);
  key('KeyF');
  for(let i=0;i<1100&&ctx.trips.active;i++)run();
  assert.ok(!ctx.trips.active&&ctx.captain.fix.swimming);
  assert.ok(Math.abs(ctx.captain.fix.z-.1)<1e-9);
  assert.ok(ctx.captain.blink(20,-38));run();planted();
  exp.startOnIsland('ladder');run(240);key('Space');
  assert.ok(ctx.trips.active&&!ctx.captain.fix.swimming);
  assert.ok(ctx.captain.blink(20,-38));run();planted();
  assert.ok(!ctx.trips.active);
  exp.startOnIsland('ladder');run(230);
  assert.ok(ctx.captain.fix.z>.15,'previous ladder pause was cleared');
});
test('airborne and submerged relocation clears jump, held keys, dive and collision state',async()=>{
  const {ctx,exp,rig,run,key,planted}=await setup();
  exp.startOnIsland();run();key('KeyW');run(16);key('Space');run(18);
  assert.ok(ctx.captain.fix.z>1.5);
  assert.ok(ctx.captain.blink(20,-38));run();planted();run(20);
  assert.equal(ctx.captain.fix.x,20);
  assert.ok(ctx.captain.blink(-10,-20));run();key('KeyQ');run(65);
  assert.ok(ctx.captain.fix.z<-1&&rig.body.rotation.y>.5);
  assert.ok(ctx.captain.blink(20,-38));run();planted();
  const safe=ctx.captain.landing(20.1,-55.4);
  assert.ok(safe&&!ctx.trips.blocked(safe.x,safe.y),'do not materialize inside the sub');
  key('Space');run(85);planted();
});
test('ground cadence follows distance and stops at a rail or during a jump',async()=>{
  const {ctx,exp,rig,run,key,planted}=await setup();
  let phase=0;
  const walk=rig.walk;
  rig.walk=(...args)=>{phase=args[1];return walk(...args);};
  exp.startOnIsland();run();key('KeyW');run(65);
  const cadence=()=>{
    const start=phase,x=ctx.captain.fix.x;run(10);
    return (phase-start)/(ctx.captain.fix.x-x);
  };
  assert.ok(Math.abs(cadence()-4.6)<.001);
  key('ShiftLeft');run(65);
  assert.ok(Math.abs(cadence()-3)<.001);
  const before=phase;key('Space');run(37);assert.equal(phase,before);
  run(40);
  const wall=ctx.captain.fix.x+.2;
  ctx.shore.blocked=x=>x>=wall;
  run(45);planted();
  const stopped=phase;run(10);assert.equal(phase,stopped);
});

test('a pier fall hands off to the collar without a second drop or a false shallow bottom',async()=>{
  const {ctx,rig,key,run,exp}=await setup();
  ctx.shore.surface=ctx.shore.ground=x=>x<20.5?1.01:-3;
  ctx.shore.deck=x=>x<20.5?1.01:null;
  ctx.waterAt=()=>({z:0,dzdx:0,dzdy:0});
  let clearance;
  const swim=rig.swim;
  rig.swim=(...args)=>{clearance=args[6];return swim(...args);};
  exp.startOnIsland();run();key('KeyW');
  const head=()=>rig.head.getWorldPosition(new T.Vector3()).z;
  let prev=head();
  for(let i=0;i<100&&!ctx.captain.fix.swimming;i++){
    run();
    const next=head();
    assert.ok(Math.abs(next-prev)<.11,'head discontinuity: '+(next-prev));
    if(ctx.captain.fix.swimming)assert.ok(Math.abs(next-prev)<.035,'collar hand-off');
    prev=next;
  }
  assert.ok(ctx.captain.fix.swimming);
  assert.equal(clearance,9);
  run(45); // clear the 84 cm shoulder and trailing-foot probes at the quay
  key('KeyW',true);key('KeyQ');run(160);
  assert.ok(ctx.captain.fix.z< -3&&clearance>4,'use the real bed below the shore sentinel');
});

test('a 1:10 beach admits one water entry and one exit without sinking through the sand',async()=>{
  const {ctx,rig,key,run,exp}=await setup();
  const floor=x=>-.88-(x-20)*.1;
  ctx.shore.surface=ctx.shore.ground=floor;
  ctx.shore.deck=()=>null;
  ctx.waterAt=()=>({z:0,dzdx:0,dzdy:0});
  exp.startOnIsland();run();key('KeyW');
  let wet=false,changes=0,prev=rig.head.getWorldPosition(new T.Vector3()).z;
  for(let i=1;i<=278;i++){
    if(i===121){key('KeyW',true);key('KeyS');}
    run();
    const {x,swimming}=ctx.captain.fix;
    const head=rig.head.getWorldPosition(new T.Vector3()).z;
    const bed=floor(x);
    assert.ok(rig.root.position.z-Number(swimming)>=bed-.001);
    const soles=[rig.legL,rig.legR].map(leg=>
      leg.userData.foot.localToWorld(new T.Vector3(0,0,-.0529)).z-bed);
    assert.ok(Math.min(...soles)>-.005,'foot penetrated the sand: '+soles);
    if(!swimming&&i>121)assert.ok(Math.min(...soles)<.01,'both feet hovering: '+soles);
    if(wet!==swimming){
      assert.ok(Math.abs(head-prev)<.025,'shoreline head discontinuity: '+(head-prev));
      assert.ok(Math.abs(-bed-(swimming?1.04:.97))<.01);
      ++changes;
    }
    wet=swimming;prev=head;
  }
  assert.equal(changes,2);assert.ok(!wet);
});

test('long swells at a fixed shoreline do not toggle swimming and walking',async()=>{
  const {ctx,exp,run}=await setup();
  let depth=1.004,t=0;
  ctx.shore.surface=ctx.shore.ground=()=>-depth;
  ctx.shore.deck=()=>null;
  ctx.waterAt=()=>({z:.24*Math.sin(2*Math.PI*t/4.8),dzdx:0,dzdy:0});
  exp.startOnIsland();
  for(const swimming of [false,true]){
    if(swimming){depth=1.05;run(3);depth=1.004;}
    for(let i=0;i<625;i++){
      t+=1/60;run();
      assert.equal(ctx.captain.fix.swimming,swimming);
    }
  }
});
