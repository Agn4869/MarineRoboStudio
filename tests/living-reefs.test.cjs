'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const web=path.join(__dirname,'../packaging/web');
const T=require(path.join(web,'three.min.js'));
const read=file=>fs.readFileSync(path.join(web,file),'utf8');
const window={innerWidth:1440,CoastalGLTFLoader:class {async loadAsync(){return {};}}};
// Retain the real triangulated bottom, PL-01 spline and survey waypoints.
// Headless tests only need a canvas stand-in for the unused shadow texture.
const document={createElement:()=>({getContext:()=>({
  fillRect(){},setTransform(){},createRadialGradient:()=>({addColorStop(){}})
})})};
// Advance beyond one build budget on every yield, independent of machine speed.
let clock=0;
const frameClock={now:()=>clock+=3};
for(const file of ['marine_env','coast/reef-garden','coast/reef-fauna','coast/reef-schools','coast/living-reefs']){
  vm.runInNewContext(read(file+'.js'),{window,document,Math,performance:frameClock},{filename:file+'.js'});
}
class Terrain extends window.MarineEnvironment {
  _texture(){return null;}
  _shadow(){}
  _buildIslandsAndLighthouse(){}
  _buildReefs(){}
  _buildBuoys(){}
  _buildKelp(){}
}
const terrain=new Terrain(new T.Scene(),T);
const html=read('wave_demo.html');
const init=html.match(/let shoals, rays;[\s\S]*?(?=function updateEagleRay)/)[0];
const dispatch=html.match(/function showMarineFish\([\s\S]*?\n        \}/)[0];
const north=[8.8,7.03,Math.atan2(4,7)-Math.PI/2],south=[10,-55,-Math.PI/2];
function eye([x,y,angle],distance=8,z=-4.4,away=false){
  const camera=new T.PerspectiveCamera(60,1.6,.05,100);
  camera.up.set(0,0,1);
  camera.position.set(x+distance*Math.cos(angle),y+distance*Math.sin(angle),z);
  const target=new T.Vector3(x,y,-5.6);
  if(away)target.lerp(camera.position,2);
  camera.lookAt(target);
  return camera;
}
function channelEye(y,direction=1){
  const camera=new T.PerspectiveCamera(60,1.6,.05,100);
  camera.up.set(0,0,1);
  camera.position.set(-19,y,-5.32);
  camera.lookAt(-19,y+20*direction,-5.6);
  return camera;
}
function bankNames(root){
  return root.children.filter(group=>group.visible).map(group=>group.name).sort();
}
function meshes(group){
  const list=[];
  group.traverseVisible(m=>{if(m.isMesh)list.push(m);});
  return list;
}
function setup(fast=false){
  const scene=new T.Scene(),env=Object.create(terrain);
  env.samples=0;
  env.seabedZ=function(x,y){this.samples++;return terrain.seabedZ(x,y);};
  env.time={value:0};
  const fish={checked:true},deepLife={checked:true};
  const document={getElementById:id=>({showFish:fish,showWildlife:deepLife})[id]};
  // Use the live surface, scene and checkbox gates without starting unrelated harbour wildlife.
  const ctx={env,scene,T,window,document,display:{fast},simTime:1,
    teamMode:false,trialMode:false,coastContext:{},updateEagleRay(){}};
  // The app defines its DOM shortcut later in boot. Exercise that ordering, too.
  vm.runInNewContext(init+dispatch+';const el=id=>document.getElementById(id);',ctx);
  const root=scene.children[0];
  const show=camera=>ctx.showMarineFish(camera,null,false,.04);
  const visible=()=>meshes(root);
  return {env,root,fish,deepLife,ctx,show,visible};
}
test('surface, distant, rear-facing and disabled views do not construct habitats',()=>{
  const {env,root,ctx,show,deepLife}=setup();
  show(eye(north,8,2));
  show(eye(south,42));
  show(eye(south,58));
  show(eye(north,12,-4,true));
  ctx.teamMode=true;show(eye(north));ctx.teamMode=false;
  ctx.trialMode=true;show(eye(south));ctx.trialMode=false;
  deepLife.checked=false;show(eye(north));show(channelEye(-79.2));
  assert.equal(root.children.length,0);
  assert.equal(env.samples,0);
  assert.equal(env.livingReefs.height(north[0],north[1]),-Infinity);
});
test('independent cameras and wildlife toggles reuse reefs, resident models and fish buffers',()=>{
  const {env,root,fish,deepLife,show,visible}=setup();
  const main=eye(north),monitor=eye(south);
  fish.checked=false;show(main);
  assert.deepEqual(bankNames(root),['PL-01 · 西北礁','北侧台地','浮标东坡'].sort());
  const first=root.getObjectByName('PL-01 · 西北礁');
  const garden=meshes(first).find(m=>m.geometry.attributes.reef);
  const turtle=meshes(first).find(m=>m.geometry.attributes.reefPart);
  assert.ok(garden&&turtle);
  assert.equal(turtle.parent.name,'Green turtle');
  assert.equal(meshes(first).length,2);
  assert.equal(visible().length,4);
  assert.equal(root.children.length,3);
  fish.checked=true;show(main);
  const batches=meshes(first).filter(m=>m.isInstancedMesh);
  assert.ok(batches.length>0&&batches.every(m=>m.count>0));
  const buffers=batches.map(m=>m.instanceMatrix.array);
  show(monitor);
  assert.deepEqual(bankNames(root),['南栈桥 · 浅礁','栈桥西坡','东礁 1'].sort());
  assert.equal(root.children.length,6);
  assert.ok(!visible().includes(garden)&&!visible().includes(turtle));
  const southern=meshes(root.getObjectByName('南栈桥 · 浅礁'));
  const other=southern.find(m=>m.geometry.attributes.reef);
  assert.equal(southern.find(m=>m.geometry.attributes.reefPart).parent.name,'Oceanic manta');
  const relief=m=>{
    const shader={...T.ShaderLib.phong,uniforms:{}};
    m.material.onBeforeCompile(shader);
    assert.equal(shader.uniforms.seaTime,env.time);
    return shader.uniforms.rgRelief.value;
  };
  assert.equal(relief(other),relief(garden));
  for(const batch of batches){
    const second=southern.find(m=>m.isInstancedMesh&&m.name===batch.name);
    assert.equal(second.geometry,batch.geometry);
    assert.notEqual(second.instanceMatrix.array,batch.instanceMatrix.array);
  }
  assert.ok(Number.isFinite(env.livingReefs.height(...north)));
  deepLife.checked=false;show(main);assert.equal(visible().length,0);
  assert.equal(env.livingReefs.height(...north),-Infinity);
  deepLife.checked=true;fish.checked=false;show(main);
  assert.ok(visible().includes(garden)&&visible().includes(turtle));
  assert.ok(!visible().some(m=>m.isInstancedMesh));
  fish.checked=true;show(main);
  batches.forEach((m,i)=>{assert.ok(visible().includes(m));assert.equal(m.instanceMatrix.array,buffers[i]);});
  show(eye(north,12,-4,true));assert.equal(visible().length,0);
  // The east wall briefly enters the side of the view on the approach.
  show(eye(south,39));
  assert.deepEqual(bankNames(root),['东礁 4']);
  assert.equal(visible().length,1);
  assert.ok(visible()[0].geometry.attributes.reef);
  show(eye(south,42));assert.equal(visible().length,0);
  show(eye(south,58));assert.equal(visible().length,0);
  show(eye(south,8,1));assert.equal(visible().length,0);
  assert.equal(root.children.length,7);
});
test('driver warmup has no model data and staged generation can pause off camera',()=>{
  const {env,root,show,visible}=setup();
  const samples=env.livingReefs.shaderSamples();
  assert.equal(samples.visible,false);
  assert.equal(samples.children.length,3);
  assert.equal(env.samples,0);
  assert.equal(root.children.length,0);
  const keys=new Set();
  for(const m of samples.children){
    assert.deepEqual(m.geometry.attributes,{});
    for(const mat of [m.material].flat())keys.add(mat.customProgramCacheKey());
  }
  window.requestAnimationFrame=()=>{};
  try{
    const camera=eye(north);
    show(camera);
    const count=env.samples;
    show(eye(north,12,-4,true));
    assert.equal(env.samples,count);
    for(let i=0;i<90&&!visible().length;i++)show(camera);
    assert.equal(visible().length,6);
    for(const m of visible())assert.ok(keys.has(m.material.customProgramCacheKey()));
  }finally{delete window.requestAnimationFrame;}
});
test('compact banks leave PL-01 and the southern finger pontoon clear in world coordinates',()=>{
  const {env,root,show,visible}=setup(true);
  for(const site of [north,south]){
    show(eye(site));
    const bank=root.children.find(g=>g.position.x===site[0]&&g.position.y===site[1]);
    const mesh=meshes(bank).find(m=>m.geometry.attributes.reef);
    mesh.updateWorldMatrix(true,false);
    const p=new T.Vector3(),pos=mesh.geometry.attributes.position;
    for(let i=0;i<pos.count;i++){
      p.fromBufferAttribute(pos,i);
      assert.ok(Math.abs(p.x)<=2.3&&Math.abs(p.y)<=5.6);
      p.applyMatrix4(mesh.matrixWorld);
      assert.ok(p.z<0&&p.z<=env.seabedZ(p.x,p.y)+1.81);
      if(site===north)assert.ok(env._clearance(p.x,p.y)>4);
      else assert.ok(p.y< -51.23-.78&&p.x<17.88);
    }
    p.set(1.2,0,0).applyMatrix4(mesh.matrixWorld);
    assert.ok(env.livingReefs.height(p.x,p.y)>env.seabedZ(p.x,p.y)+.5);
    assert.ok(window.CoastalReefs.growth(p.x,p.y)<.2);
    const matrix=new T.Matrix4();
    for(const batch of visible().filter(m=>m.isInstancedMesh)){
      batch.updateWorldMatrix(true,false);
      for(let i=0;i<batch.count;i++){
        batch.getMatrixAt(i,matrix);
        p.setFromMatrixPosition(matrix).applyMatrix4(batch.matrixWorld);
        assert.ok(p.z<0&&p.z>env.seabedZ(p.x,p.y));
        assert.ok(p.z>env.livingReefs.height(p.x,p.y));
      }
    }
    const near=mesh.geometry.index.count;
    show(eye(site,11));
    assert.ok(visible().includes(mesh));
    assert.ok(mesh.geometry.drawRange.count>0&&mesh.geometry.drawRange.count<near);
  }
  assert.equal(env.livingReefs.height(14,2),-Infinity);
  assert.equal(window.CoastalReefs.growth(14,2),1);
});

test('six pairs of banks leave a continuous diving lane and clear the full PL-01 route',()=>{
  const {env,root,fish,deepLife,show,visible}=setup(true);
  const {growth,channel}=window.CoastalReefs;
  fish.checked=false;
  show(channelEye(-88));
  show(channelEye(-57));
  assert.equal(root.children.length,12);
  const rows=[-37.8,-47.6,-57.4,-67.2,-77,-86.8];
  for(const [i,y] of rows.entries()){
    const west=root.getObjectByName('西礁 '+i),east=root.getObjectByName('东礁 '+i);
    assert.ok(west&&east);
    assert.ok(Math.abs(west.position.y-y)<.01&&Math.abs(east.position.y-y-2.62)<.01);
    assert.ok(Math.abs(west.position.x+25)<.5&&Math.abs(east.position.x+13)<.5);
    assert.ok(Math.cos(west.rotation.z)>.99&&Math.cos(east.rotation.z)<-.99);
    const gap=east.position.x-west.position.x-2*3.7;
    assert.ok(gap>=4&&gap<=5);
  }
  // Check the exposed geometry as well as the nominal rectangular footprints.
  // The buried perimeter can extend under the navigable sand at a bend.
  const p=new T.Vector3();
  show(eye(north));show(eye(south));
  assert.equal(root.children.length,17);
  for(const [name,x,y] of [['浮标东坡',-2.7,8.6],['北侧台地',7.2,14.5],['栈桥西坡',6.55,-47.4]]){
    assert.ok(root.getObjectByName(name).position.equals(new T.Vector3(x,y,0)));
  }
  for(const bank of root.children){
    const {x,y}=bank.position;
    if((x===north[0]&&y===north[1])||(x===south[0]&&y===south[1]))continue;
    const canyon=x< -9;
    const mesh=bank.getObjectByName('珊瑚礁 · 外海礁丘');
    mesh.updateWorldMatrix(true,false);
    const pos=mesh.geometry.attributes.position;
    let peak=0,minPipe=Infinity,halfWidth=0,halfLength=0;
    for(let i=0;i<pos.count;i++){
      p.fromBufferAttribute(pos,i);
      halfWidth=Math.max(halfWidth,Math.abs(p.x));
      halfLength=Math.max(halfLength,Math.abs(p.y));
      p.applyMatrix4(mesh.matrixWorld);
      const rise=p.z-env.seabedZ(p.x,p.y);
      peak=Math.max(peak,rise);
      minPipe=Math.min(minPipe,env._clearance(p.x,p.y));
      assert.ok(p.z<0&&env.livingReefs.height(p.x,p.y)>=p.z);
      if(canyon&&rise>0)assert.ok(Math.abs(p.x+19)>2);
      if(canyon)assert.ok(p.x> -32.35+3); // East edge of the PV anchor blocks.
      if(bank.name==='栈桥西坡')assert.ok(p.x<12.68&&p.y< -42.23&&p.y> -52.7);
    }
    assert.ok(halfWidth>3.4&&halfWidth<=3.7&&halfLength>4.5&&halfLength<=4.85);
    if(canyon)assert.ok(halfLength>4.8&&peak>3.4&&peak<=3.901,bank.name);
    else assert.ok(peak>2.7&&peak<=3.001,bank.name);
    assert.ok(minPipe>7);
    assert.ok(growth(x,y)<.2&&env.livingReefs.height(x,y)>env.seabedZ(x,y)+1);
  }
  for(let y=-91;y<=-33;y+=.125){
    assert.equal(growth(-19,y),1);
    assert.ok(env.livingReefs.height(-19,y)<env.seabedZ(-19,y));
    if(y>=-90&&y<=-37)assert.equal(channel(-19,y),1);
  }
  for(const {x,y} of env.route.getSpacedPoints(512)){
    assert.equal(env.livingReefs.height(x,y),-Infinity);
    assert.equal(growth(x,y),1);
    assert.equal(channel(x,y),0);
  }
  const camera=channelEye(-79.2);
  const sun=root.parent.getObjectByName('Refracted sun');
  env.bankLight.value=channel(camera.position.x,camera.position.y);
  show(camera);
  assert.ok(sun.visible&&env.bankShade.value.image.data.some(v=>v>0));
  assert.equal(sun.material.uniforms.flux.value,env.bankFlux.value);
  const wall=visible().find(m=>m.geometry.attributes.reef);
  const height=env.livingReefs.height(-24.76,-77);
  assert.ok(wall&&Number.isFinite(height));
  deepLife.checked=false;show(camera);
  assert.equal(visible().length,0);
  assert.equal(sun.visible,false);
  assert.equal(env.livingReefs.height(-24.76,-77),-Infinity);
  deepLife.checked=true;show(camera);
  assert.equal(sun.visible,true);
  assert.ok(visible().includes(wall));
  assert.equal(env.livingReefs.height(-24.76,-77),height);
  assert.equal(root.children.length,17);
});

test('the panoramic submarine can leave the canyon under its own autopilot and rejoin the patrol',()=>{
  const {env,show,fish}=setup(true);
  fish.checked=false;
  show(channelEye(-88));show(channelEye(-57));
  // Isolate this open-water leg from the dock and weather. Use the live R
  // action, vehicle footprint and height checks against generated colonies.
  const listeners={},noop=()=>{};
  const node=()=>({dataset:{},classList:{contains:()=>false,remove:noop,add:noop},
    querySelectorAll:()=>[{},{}],lastElementChild:{children:[],append:noop,replaceChildren:noop,
      querySelector:()=>({lastChild:{nodeValue:''}})}});
  const window={addEventListener:(type,cb)=>listeners[type]=cb};
  const document={createElement:node,body:{...node(),appendChild:noop}};
  for(const file of ['bubble-sub','expedition'])
    vm.runInNewContext(read('coast/'+file+'.js'),{window,document,Math});
  let time=0;
  const ctx={T,scene:new T.Scene(),env,site:{footprints:[],piles:[]},
    waterAt:()=>({z:0}),getDockedVessels:()=>[],simTime:()=>time,el:()=>null,
    fishDeck:{active:false},isPaused:()=>false};
  const api=window.createPierTrips(ctx,{addEventListener:noop});
  const camera=channelEye(-79.2),rig={root:new T.Group(),steer:noop},p={};
  api.enter('reefsub',p,noop);
  api.frame(0,0,camera,rig,p);
  assert.ok(api.inCabin&&Math.abs(p.x+19)<.3&&Math.abs(p.y+79.2)<.1&&p.z< -4);
  listeners.keydown({code:'KeyR',target:{},preventDefault:noop,stopImmediatePropagation:noop});
  for(let i=0;i<1500&&p.y< -20;i++){
    const y=p.y;
    time+=1/30;
    api.frame(1/30,time,camera,rig,p);
    assert.ok(p.y>=y&&p.y-y<.1,'no shortcut or reversed patrol');
    if(p.y< -31)assert.ok(Math.abs(p.x+19)<.3);
    assert.ok(p.z<0&&p.z-.91>Math.max(env.livingReefs.height(p.x,p.y),env.seabedZ(p.x,p.y)));
  }
  assert.ok(p.y>=-20&&Math.abs(p.x+6)<1,'rejoin by the original (-6,-21) patrol waypoint');
});

test('a canyon camera shares one progressive build budget across both walls',()=>{
  window.requestAnimationFrame=()=>{};
  try{
    const {env,root,fish,show,visible}=setup(true);
    fish.checked=false;
    const camera=channelEye(-79.2);
    const gardens=()=>visible().filter(m=>m.geometry.attributes.reef);
    show(camera);
    assert.equal(root.children.length,1);
    assert.equal(visible().length,0);
    const first=root.children[0],{x,y}=first.position;
    assert.equal(env.livingReefs.height(x,y),-Infinity);
    const samples=env.samples;
    show(eye(south,58));
    assert.equal(env.samples,samples);
    assert.equal(visible().length,0);
    let previous=[];
    for(let frame=0;frame<300&&previous.length<6;frame++){
      show(camera);
      const now=gardens();
      assert.ok(now.length<=previous.length+1&&root.children.length<=now.length+1);
      assert.ok(previous.every(m=>now.includes(m)));
      previous=now;
    }
    assert.equal(previous.length,6);
    assert.deepEqual(bankNames(root),['东礁 2','东礁 3','东礁 4','西礁 2','西礁 3','西礁 4']);
    assert.ok(Number.isFinite(env.livingReefs.height(x,y)));
    assert.ok(visible().some(m=>m.geometry.attributes.reefPart&&m.parent.name==='Green turtle'));
    assert.ok(!visible().some(m=>m.isInstancedMesh));
    show(channelEye(-57));
    assert.ok(visible().some(m=>m.geometry.attributes.reefPart&&m.parent.name==='Oceanic manta'));
    assert.ok(!visible().some(m=>m.geometry.attributes.reefPart&&m.parent.name==='Green turtle'));
    show(camera);
    assert.deepEqual(gardens(),previous);
  }finally{delete window.requestAnimationFrame;}
});
