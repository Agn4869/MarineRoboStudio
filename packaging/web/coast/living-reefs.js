// Small habitats in the *existing* ENU sea. Local +Y runs along the bank,
// +X faces the open channel. Nothing here owns a camera, renderer or clock.
(function(global){
  'use strict';
  const survey=Math.atan2(4,7)-Math.PI/2;
  const banks=[
    {name:'PL-01 · 西北礁',x:8.8,y:7.03,angle:survey,seed:19217,animal:'turtle'},
    {name:'南栈桥 · 浅礁',x:10,y:-55,angle:-Math.PI/2,seed:9147,animal:'ray'}
  ].map(b=>({...b,c:Math.cos(b.angle),s:Math.sin(b.angle)}));
  const {abs,max,min,sin,cos}=Math;
  function growth(x,y){
    for(const b of banks){
      const dx=x-b.x,dy=y-b.y;
      if(abs(dx)>7||abs(dy)>7)continue;
      const edge=max(abs(dx*b.c+dy*b.s)-1.96,abs(dy*b.c-dx*b.s)-5.1);
      if(edge<.65)return .08+.92*max(0,edge/.65);
    }
    return 1;
  }
  const base=global.document?.currentScript?.src;
  const requests=new Map();
  function ready(factory,asset){
    if(global[factory])return true;
    if(!base||requests.has(asset))return false;
    const script=document.createElement('script');
    script.src=new URL('reef-'+asset+'.js?v=32r1',base).href;
    requests.set(asset,new Promise(done=>{
      script.onload=()=>done();
      script.onerror=()=>{
        console.warn('Reef asset unavailable',asset);script.remove();
        setTimeout(()=>requests.delete(asset),30000);
        done();
      };
    }));
    document.head.appendChild(script);
    return false;
  }

  // Preserve each organism's deformation, markings and instance attributes.
  // The second hook applies the very same water, lamp and fog as the vehicle.
  function material(env,m){
    const paint=m.onBeforeCompile,key=m.customProgramCacheKey();
    env.submerged(m);
    const immerse=m.onBeforeCompile,wetKey=m.customProgramCacheKey();
    m.customProgramCacheKey=()=>key+'|coast|'+wetKey;
    m.onBeforeCompile=function(shader,renderer){
      paint.call(m,shader,renderer);
      immerse.call(m,shader,renderer);
    };
    return m;
  }

  // A small, conservative 20 cm canopy. The collider never alters seabedZ
  // (which also drives buoyancy and PL-01), and is queried by divers only.
  function canopy(group){
    const w=30,h=64,z=new Float32Array(w*h).fill(-40);
    group.traverse(node=>{
      const attr=node.geometry?.attributes;
      if(!attr?.reef)return;
      const a=attr.position.array;
      for(let i=0;i<a.length;i+=3){
        const k=Math.round(a[i]*5)+15+w*(Math.round(a[i+1]*5)+32);
        z[k]=max(z[k],a[i+2]+.12);
      }
    });
    // Include a skirt at ledges. The camera and feet cannot fit between
    // individual fingers of staghorn, even though the sand is visible.
    function spread(k,n,step){
      const end=k+step*(n-1);
      for(let j=k+step;j<=end;j+=step)z[j]=max(z[j],z[j-step]-.2);
      for(let j=end-step;j>=k;j-=step)z[j]=max(z[j],z[j+step]-.2);
    }
    for(let i=0;i<h;i++)spread(w*i,w,1);
    for(let i=0;i<w;i++)spread(i,h,w);
    return (x,y)=>{
      const a=x*5+15,b=y*5+32;
      if(a<0||a>=w-1||b<0||b>=h-1)return -Infinity;
      const i=Math.floor(a),j=Math.floor(b),k=i+w*j,u=a-i,v=b-j;
      return (1-v)*((1-u)*z[k]+u*z[k+1])+v*((1-u)*z[k+w]+u*z[k+w+1]);
    };
  }

  function create(T,scene,env,display,toggle){
    const patches=banks.map(b=>({...b})),shared={};
    const root=new T.Group();root.name='Living reefs';root.visible=false;scene.add(root);
    const view=new T.Camera();view.matrixAutoUpdate=false;
    const frustum=new T.Frustum(),vp=new T.Matrix4(),box=new T.Box3(
      new T.Vector3(-3,-6.4,-11),new T.Vector3(4,6.4,-.7));
    const finish=m=>material(env,m);
    // Queue shader source alongside shore assets. Never create a colony,
    // texture, animal or fish buffer just to make the driver link a program.
    function preload(){
      ready('createReefGarden','garden');
      ready('createReefFauna','fauna');
      ready('createReefSchools','schools');
      return Promise.all(requests.values());
    }
    function shaderSamples(){
      const group=new T.Group(),geometry=new T.BufferGeometry();
      const opts={materialOnly:true};
      if(global.createReefGarden)
        group.add(new T.Mesh(geometry,global.createReefGarden(T,null,finish,null,false,opts)));
      if(global.createReefFauna)
        group.add(new T.Mesh(geometry,global.createReefFauna(T,null,finish,'skins')));
      if(global.createReefSchools){
        const skin=global.createReefSchools(T,null,finish,null,[],false,opts);
        group.add(new T.InstancedMesh(geometry,skin,0));
      }
      group.visible=false;
      return group;
    }
    const visitor=new T.Vector3(),avoid=[null,visitor];
    const minimal=()=>display.fast||global.innerWidth<820||global.navigator?.hardwareConcurrency<=4;
    function build(b){
      const parent=b.node=new T.Group();
      parent.name=b.name;parent.position.set(b.x,b.y,0);parent.rotation.z=b.angle;
      root.add(parent);parent.updateMatrix();
      b.inverse=parent.matrix.clone().invert();
      b.floor=(x,y)=>env.seabedZ(b.x+x*b.c-y*b.s,b.y+x*b.s+y*b.c);
      b.low=minimal();
      b.options={coastal:true,seed:b.seed,shared,staged:!!global.requestAnimationFrame};
      b.garden=global.createReefGarden(T,parent,finish,b.floor,b.low,b.options);
    }
    function height(x,y){
      if(toggle&&!toggle.checked)return -Infinity;
      for(const b of patches){
        const dx=x-b.x,dy=y-b.y;
        if(!b.roof||abs(dx)>7||abs(dy)>7)continue;
        return b.roof(dx*b.c+dy*b.s,dy*b.c-dx*b.s);
      }
      return -Infinity;
    }
    function resident(b,time,enabled){
      if(!enabled){
        if(b.actor)b.actor.visible=false;
        avoid[0]=null;
        return;
      }
      if(!b.fauna){
        b.fauna=global.createReefFauna(T,b.node,finish,b.animal);
        b.actor=b.animal==='turtle'?b.fauna.turtle:b.fauna.rays[0];
        b.actor.scale.setScalar(b.animal==='turtle'?.81:.74);
      }
      const ray=b.animal==='ray',phase=time*(ray?.214:.26)+(ray?1.5:.2);
      const a=ray?1.6:1.16,span=ray?4.05:3.45;
      const x=.16+a*cos(phase),y=span*sin(phase),p=b.actor.position;
      // Keep the glide above the highest branches and clear of passing hulls.
      const z=(ray?-3.87:-4.26)+.29*sin(1.7*phase);
      const range=Math.hypot(x-visitor.x,y-visitor.y,z-visitor.z);
      const proximity=Math.min(range,Math.hypot(x-view.position.x,y-view.position.y,z-view.position.z));
      const lift=1-T.MathUtils.smoothstep(proximity,.42,2.54);
      p.set(x,y,z+lift*1.4);
      b.actor.rotation.set(.079*cos(phase*1.7),-.13*Math.cos(phase),Math.atan2(a*sin(phase),span*cos(phase)),'ZXY');
      b.actor.visible=true;b.fauna.update(time);
      avoid[0]=p;
    }
    function update(time,eye,enabled,fish,subject){
      root.visible=false;
      if(!enabled)return;
      const q=eye.position,cheap=minimal();
      for(const b of patches){
        if(b.node)b.node.visible=false;
        const dx=q.x-b.x,dy=q.y-b.y;
        if(dx*dx+dy*dy>(cheap?23*23:28*28))continue;
        const x=dx*b.c+dy*b.s,y=dy*b.c-dx*b.s;
        const distance=Math.hypot(max(0,abs(x)-2.3),max(0,abs(y)-5.6));
        if(distance>(cheap?16:21))continue;
        if(!b.frame)b.frame=new T.Matrix4().makeRotationZ(b.angle).setPosition(b.x,b.y,0);
        eye.updateMatrixWorld();
        vp.multiplyMatrices(eye.projectionMatrix,eye.matrixWorldInverse).multiply(b.frame);
        if(!frustum.setFromProjectionMatrix(vp).intersectsBox(box))continue;
        const gardenReady=ready('createReefGarden','garden');
        const fishReady=fish&&distance<(cheap?14:19)&&ready('createReefSchools','schools');
        const animalReady=distance<(cheap?11:16)&&ready('createReefFauna','fauna');
        if(!gardenReady)continue;
        if(!b.node)build(b);
        if(!b.roof){
          if(b.options.staged&&!b.garden.prepare(2.5))continue;
          b.roof=canopy(b.node);
        }
        root.visible=b.node.visible=true;
        view.matrix.multiplyMatrices(b.inverse,eye.matrixWorld);
        view.position.setFromMatrixPosition(view.matrix);
        view.projectionMatrix.copy(eye.projectionMatrix);
        view.updateMatrixWorld(true);
        b.garden.update(time,view);
        if(subject)visitor.set(subject.x??subject.east,subject.y??subject.north,subject.z).applyMatrix4(b.inverse);
        else visitor.copy(view.position);
        resident(b,time,animalReady);
        if(fishReady&&!b.school){
          b.fish=new T.Group();b.node.add(b.fish);
          b.school=global.createReefSchools(T,b.node,finish,b.floor,b.garden.anchors,b.low,b.options);
          for(const child of [...b.node.children])if(child.isInstancedMesh)b.fish.add(child);
        }
        if(b.fish)b.fish.visible=fishReady;
        if(fishReady)b.school.update(time,view,avoid);
      }
    }
    return {update,height,preload,shaderSamples};
  }
  global.CoastalReefs={create,growth};
})(window);
