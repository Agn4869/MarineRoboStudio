// Offline, Z-up Blender assemblies. One shared radiance map per WebGL context.
(function(root){
  'use strict';
  const assets=new Map();
  let environment, base='coast/', renderer, dim=false;
  const finishes=new Set();
  function init(T,gpu,folder='coast/'){
    renderer=gpu;base=folder;
    // Keep reflected horizon horizontal in the simulator's Z-up coordinate system.
    const W=512,H=256,pixels=new Float32Array(W*H*4);
    for(let y=0;y<H;y++)for(let x=0;x<W;x++){
      const v=(y/H-.5)*Math.PI,u=(x/W-.5)*Math.PI*2;
      const z=Math.sin(u)*Math.cos(v),az=Math.atan2(Math.sin(v),Math.cos(u)*Math.cos(v));
      const s=z>0?1-.57*Math.sqrt(z):.16+.12*Math.exp(8*z);
      const glare=2.8*Math.exp(-((z-.35)**2*95+(az-1.29)**2*3))+
        3.7*Math.exp(-((z-.62)**2*24+(az+1.93)**2*37))+.68*Math.exp(-Math.abs(z-.043)*38);
      pixels.set([s*.77+glare,s*.91+glare,s*1.09+glare*.95,1],4*(x+y*W));
    }
    const sky=new T.DataTexture(pixels,W,H,T.RGBAFormat,T.FloatType);
    sky.mapping=T.EquirectangularReflectionMapping;sky.needsUpdate=true;
    const pm=new T.PMREMGenerator(renderer);
    environment=pm.fromEquirectangular(sky).texture;pm.dispose();sky.dispose();
  }
  function night(state){
    if(dim===state)return;dim=state;
    for(const m of finishes)m.envMapIntensity=m.userData.exposure*(dim?.16:1);
  }
  function load(name){
    if(!assets.has(name)){
      const promise=new root.CoastalGLTFLoader().loadAsync(base+name+'.glb?v='+(['keeper-interior','pier-angler','beach-rescue'].includes(name)?'28r4':'27r8')).then(({scene})=>{
        scene.name=name;
        scene.traverse(o=>{
          if(!o.isMesh)return;
          o.receiveShadow=true;
          for(const m of [].concat(o.material)){
            if(m.isMeshStandardMaterial&&environment&&!finishes.has(m)){
              m.userData.exposure=name==='watch-refit'?.27:m.metalness>.5?.87:.39;
              m.envMap=environment;m.envMapIntensity=m.userData.exposure*(dim?.16:1);
              finishes.add(m);
            }
            if(/^Glass/i.test(m.name)){m.depthWrite=false;o.renderOrder=14;}
          }
        });
        return scene;
      });
      assets.set(name,promise);
    }
    return assets.get(name);
  }
  function mount(T,parent,name,done){
    load(name).then(model=>{
      const copy=model.clone(true);
      parent.add(copy);
      try{done?.(copy);}catch(err){parent.remove(copy);throw err;}
    }).catch(err=>console.warn('Refit fallback',name,err));
  }
  // Snapshot only the assemblies already requested. Do not trigger new downloads.
  function pending(){return Promise.allSettled(assets.values());}
  root.MarineRefit={init,night,mount,load,pending};
})(window);

// Glass frame: independent mirrored linkage mechanisms on both forward panes.
window.MarineWipers=function(T,bridge,key){
  const X=(...v)=>new T.Vector3(...v), port=key==='ship',small=key==='tender';
  const [x0,z0,gradient,w,h,k]=port?[1.784,1.052,.184/.943,.66,.943,1]:
    small?[1.51,.965,-.437,.65,.745,.86]:[2.57,1.97,-.523/.92,.77,.92,1.06];
  const rotors=[];
  const root=new T.Group();bridge.add(root);
  window.MarineRefit.mount(T,root,'wiper-refit',asset=>{
    const link=asset.getObjectByName('Link_Inox'),shoe=asset.getObjectByName('Blade_Inox');
    for(const dir of [-1,1]){
      const unit=new T.Group(),u=X(small?-.087*dir:0,1,0).normalize(),v=X(gradient,0,1).normalize();
      const n=X().crossVectors(u,v).normalize();v.crossVectors(n,u).normalize();
      unit.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(u,v,n));
      const y=.5*w;
      unit.position.set(x0-(small?.087*y:0),dir*y,z0).addScaledVector(n,small?.027:port?.006:.021).addScaledVector(v,.061);
      unit.scale.setScalar(k);
      const stems=[-1,1].map(j=>{const m=link.clone();m.position.x=j*.022;unit.add(m);return m;});
      const blade=shoe.clone();unit.add(blade);
      for(const obj of asset.children)if(obj.name.startsWith('Mount'))unit.add(obj.clone());
      root.add(unit);rotors.push({stems,blade,dir});
    }
    root.remove(asset);
  });
  let stroke=0,prev=0;
  return (time,near)=>{
    root.visible=near;if(!near)return;
    const w=document.getElementById('weather')?.value;
    const rate=w==='rain'?1.15:w==='drizzle'?.53:0;
    const dt=Math.max(0,Math.min(time-prev,.1));prev=time;
    if(rate)stroke=(stroke+dt*rate)%1;
    else if(stroke)stroke=Math.min(1,stroke+dt)%1;
    const a=(port?.548:small?.60:.618)*Math.cos(stroke*2*Math.PI);
    for(const {stems,blade,dir} of rotors){
      for(const m of stems)m.rotation.z=-dir*a;
      blade.position.set(dir*.445*Math.sin(a),.445*Math.cos(a),0);
      blade.rotation.z=dir*.063;
    }
  };
};
