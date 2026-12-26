'use strict';
const {test}=require('node:test');
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const T=require('../packaging/web/three.min.js');
const script=fs.readFileSync(require.resolve('../packaging/web/coast/locations.js'),'utf8');

// Use the shipped scene graph and camera math. Replace just the browser,
// network and GPU, recording what would be submitted on each render pass.
async function viewer(place) {
  const handlers={},queue=new Map(),draws=[];
  let frame=0,ms=0;
  const listen=(k,f)=>handlers[k]=f;
  const node=()=>({children:[],addEventListener:listen,setAttribute(){},appendChild(x){this.children.push(x);}});
  const nodes={};
  const doc={hidden:false,addEventListener:listen,getElementById:id=>nodes[id]??=node(),
    body:{append(){}},head:{appendChild(s){s.onload();}},createElement:node};
  class Renderer {
    constructor(){this.shadowMap={};this.domElement=node();}
    setPixelRatio(){} setSize(){} setRenderTarget(){}
    render(scene,camera){
      if(this.shadowMap.needsUpdate){
        scene.children.find(o=>o.isDirectionalLight).shadow.map={texture:{}};
        this.shadowMap.needsUpdate=false;
        if(trees.parent)assert.ok(trees.visible,'off-camera shadow casters must survive');
      }
      draws.push({scene,mirror:camera.position.z<0});
    }
  }
  const trees=new T.InstancedMesh(new T.SphereGeometry(.15,20,12),new T.MeshLambertMaterial(),12);
  const set=(i,x,y,z)=>trees.setMatrixAt(i,new T.Matrix4().makeTranslation(x-7,y,z));
  const site=(_,scene)=>{
    const group=new T.Group();
    group.position.x=7;group.add(trees);scene.add(group);
    for(let i=0;i<12;i++){
      set(i,140,0,2);trees.setColorAt(i,new T.Color(i/16,.1,.2));
    }
    set(2,0,0,1);set(9,0,15,16); // High tree is visible only in the reflection.
    return {views:[{name:'water',eye:[0,-10,5],look:[0,0,.1]},
      {name:'sky',eye:[0,-10,2],look:[0,0,40]}],patches:[],update(){},setPatchesEnabled(){}};
  };
  const boat=()=>{
    const group=new T.Group();group.name='boat';
    group.add(new T.Mesh(new T.BoxGeometry(),new T.MeshLambertMaterial()));
    return group;
  };
  const root={THREE:{...T,WebGLRenderer:Renderer,DefaultLoadingManager:{},TextureLoader:class{load(){return new T.Texture();}}},
    URLSearchParams,document:doc,location:{search:'?place='+place},addEventListener:listen,
    requestAnimationFrame(f){queue.set(++frame,f);return frame;},cancelAnimationFrame:i=>queue.delete(i),
    innerWidth:1440,innerHeight:770,devicePixelRatio:1.5,performance:{now:()=>ms},
    MarineRefit:{init(){},load:async()=>new T.Group()},createDaysailer:()=>({group:boat()}),
    buildYujiahu:site,buildZuiwan:site,addCampusGardenDetails(){},buildPondBotany:()=>({update(){}}),
    buildHKPier:site,buildHKFerry:boat,buildHKIsland:boat,buildKowloon:boat,buildHKFront:boat,buildHKTerminus(){}};
  root.window=root;
  vm.runInNewContext(fs.readFileSync(require.resolve('../packaging/web/coast/view-batches.js'),'utf8'),root);
  await vm.runInNewContext(script,root);
  function tick(n,dt=1000/60){
    draws.length=0;
    for(let i=0;i<n;i++){
      const callbacks=[...queue.values()];queue.clear();ms+=dt;
      assert.ok(callbacks.length<=1);
      for(const f of callbacks)f(ms);
    }
    return [draws.filter(x=>!x.mirror).length,draws.filter(x=>x.mirror).length];
  }
  return {doc,handlers,trees,set,tick,queue,draws,snap:i=>nodes.views.children[i].onclick()};
}

test('The compact draw list preserves reflection-only instances, colors, source data and lake updates',async()=>{
  const {trees,set,handlers,tick,snap}=await viewer('yujiahu');
  assert.deepEqual(tick(1),[1,1]);
  const subset=trees.parent.children.find(o=>o!==trees);
  assert.equal(subset.count,2);
  assert.equal(subset.matrixWorld.elements[12],7);
  assert.equal(subset.instanceColor.getX(0),2/16);
  assert.equal(subset.instanceColor.getX(1),9/16);
  assert.equal(trees.count,12);
  const version=subset.instanceMatrix.version;
  tick(90);
  assert.equal(subset.instanceMatrix.version,version);
  set(2,150,0,2);set(3,0,0,1);
  trees.instanceMatrix.needsUpdate=true;
  handlers.resize();tick(1);
  assert.equal(subset.instanceColor.getX(0),3/16);
  snap(1);assert.deepEqual(tick(1),[1,0]);
  assert.equal(tick(100)[1],0);
  snap(0);assert.deepEqual(tick(1),[1,1]);
  assert.equal(subset.count,2);
});

for(const place of ['yujiahu','zuiwan','hongkong','rothesay']){
  test(place+' retains idle pacing, active input, hidden pause and context recovery',async()=>{
    const {doc,handlers,tick,queue,draws,snap}=await viewer(place);
    tick(60);
    const [idle,mirror]=tick(120);
    assert.ok(idle>=58&&idle<=61);
    if(place==='yujiahu')assert.equal(mirror,0);
    if(place==='rothesay'){
      snap(2);tick(2);
      const boats=draws[0].scene.children.filter(o=>o.name==='boat');
      assert.ok(boats.some(o=>o.visible)&&boats.some(o=>!o.visible));
    }
    handlers.keydown({code:'KeyW'});
    assert.equal(tick(60)[0],60);
    const slow=tick(60,50);
    assert.ok(slow[0]===60&&slow[1]<45);
    doc.hidden=true;handlers.visibilitychange();
    assert.deepEqual(tick(120),[0,0]);assert.equal(queue.size,0);
    doc.hidden=false;handlers.visibilitychange();
    assert.deepEqual(tick(1),[1,1]);
    handlers.webglcontextrestored();
    assert.deepEqual(tick(1),[1,1]);
  });
}
