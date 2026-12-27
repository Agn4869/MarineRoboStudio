// Reef habitats in the *existing* ENU sea. Local +Y runs along the bank,
// +X faces the open channel. Nothing here owns a camera, renderer or clock.
(function(global){
  'use strict';
  const {abs,max,min,sin,cos}=Math;
  const survey=Math.atan2(4,7)-Math.PI/2;
  const banks=[
    {name:'PL-01 · 西北礁',x:8.8,y:7.03,angle:survey,seed:19217,animal:'turtle'},
    {name:'南栈桥 · 浅礁',x:10,y:-55,angle:-Math.PI/2,seed:9147,animal:'ray'}
  ];
  function outer(name,x,y,angle,seed,animal){
    banks.push({name,x,y,angle,seed,animal,outer:true});
  }
  // ENU metres. Face the scarp into the channel, stagger the shoulders.
  // The north entrance stays south of the survey return turn. The west
  // wall is clear of the PV anchors. The east wall leaves the dock run open.
  const bends=[.16,.39,-.24,-.41,.21,.04];
  for(let row=0;row<6;row++){
    const y=-37.8-9.8*row,dx=bends[row];
    outer('西礁 '+row,-24.97+dx,y,.047*sin(2*row),7341+471*row,row===4?'turtle':null);
    outer('东礁 '+row,-13.03+dx,y+2.62,Math.PI+.041*cos(row*1.57),2371+919*row,row===2?'ray':null);
  }
  outer('浮标东坡',-2.7,8.6,-Math.PI/2,1386);
  outer('北侧台地',7.2,14.5,.65-Math.PI/2,53125);
  outer('栈桥西坡',6.55,-47.4,-Math.PI/2,92714);
  for(const b of banks){
    b.c=cos(b.angle);b.s=sin(b.angle);
    b.rx=b.outer?3.7:2.3;b.ry=b.outer?4.85:5.6;
  }
  function growth(x,y){
    let g=1;
    for(const b of banks){
      const dx=x-b.x,dy=y-b.y;
      if(abs(dx)>8||abs(dy)>8)continue;
      const edge=max(abs(dx*b.c+dy*b.s)-b.rx,abs(dy*b.c-dx*b.s)-b.ry);
      g=min(g,.05+.95*max(0,edge/1.15));
    }
    return g;
  }
  // A smooth transition on the approach to the clear-water channel, not a
  // water-colour change at a tile edge. The inspection corridor is unaffected.
  function channel(x,y){
    const t=max(0,min(1,min((19-abs(x+19))/10,(-25-y)/12,(y+100)/10)));
    return t*t*(3-2*t);
  }
  // Periodic refraction atlas. Project wave slopes onto sand once, then
  // advect two differently oriented samples using the sea's simulation time.
  function sunMap(T){
    const n=256,data=new Uint8Array(n*n*4),flux=new Float32Array(n*n);
    const waves=[[4,1,1],[2,4,.71],[-3,6,.49],[7,3,.37],[5,-8,.29],[13,6,.14],[7,14,.13],[15,-17,.075],[33,12,.048]];
    const at=(x,y)=>(x&255)+n*(y&255);
    for(const w of waves){
      const [u,v,a]=w;
      w[2]=Float32Array.from({length:n},(_,k)=>.18*a*cos(k*Math.PI/128+u)*(u*u+v*v)**(-.32));
    }
    for(let y=0;y<n;y++)for(let x=0;x<n;x++){
      let a=0,b=0;
      for(let i=0;i<waves.length;i++){
        const w=waves[i],f=w[2][(x*w[0]+y*w[1])&255];
        a+=f*w[0];b+=f*w[1];
      }
      const i=at(x,y)*4;
      data[i]=128+max(-126,min(126,a*152));data[i+1]=128+max(-126,min(126,b*152));
      const px=x+a*18.5,py=y+b*18.5,k=Math.floor(px),l=Math.floor(py),s=px-k,t=py-l;
      flux[at(k,l)]+=(1-s)*(1-t);flux[at(k+1,l)]+=s*(1-t);
      flux[at(k,l+1)]+=(1-s)*t;flux[at(k+1,l+1)]+=s*t;
    }
    for(let y=0;y<n;y++)for(let x=0;x<n;x++){
      let a=0;
      for(let j=-1;j<=1;j++)for(let i=-1;i<=1;i++)a+=flux[at(x+i,y+j)]*(2-abs(i))*(2-abs(j));
      data[4*at(x,y)+2]=255*min(1,a/48);
    }
    const map=new T.DataTexture(data,n,n);
    map.wrapS=map.wrapT=T.RepeatWrapping;
    map.magFilter=T.LinearFilter;map.minFilter=T.LinearMipmapLinearFilter;
    map.generateMipmaps=true;map.needsUpdate=true;
    return map;
  }
  // Terrain, polyps and swimmers share world-space refraction. No extra pass.
  function illuminate(shader,env,sand=false){
    if(!env.bankShade)return;
    shader.uniforms.bankShade=env.bankShade;
    shader.uniforms.bankFlux=env.bankFlux;
    shader.uniforms.bankLight=env.bankLight;
    shader.fragmentShader='uniform sampler2D bankShade,bankFlux;uniform float bankLight;\n'+shader.fragmentShader.replace(
      '#include <output_fragment>',`
      if(bankLight>.001 && waterPos.z<-.2){
        vec2 sunFoot=waterPos.xy-waterPos.z*vec2(.28,.17);
        vec2 st=seaTime*vec2(.007,.012);
        vec2 current=texture2D(bankFlux,sunFoot*.069+st).rg-.5;
        vec2 uvBank=sunFoot*.1+.075*current;
        float lightA=texture2D(bankFlux,uvBank+st).b;
        float lightB=texture2D(bankFlux,uvBank.yx*.79-st.yx).b;
        vec2 uvShade=(sunFoot+vec2(34.,96.))/vec2(32.,64.);
        float cover=texture2D(bankShade,uvShade).r;
        float shadeBank=smoothstep(.16,.6,(cover-1.)*12.14-waterPos.z);
        float rangeBank=length(waterPos-cameraPosition);
        float wavering=(lightA+lightB-.61)*(1.-smoothstep(10.,24.,rangeBank));
        vec3 clearLight=outgoingLight*vec3(2.0,1.19,1.16);
        ${sand?`
        float crossShore=abs(waterPos.x+19.-.45*sin(.137*waterPos.y));
        float fringe=smoothstep(1.26,4.95,crossShore+current.y*.72);
        float ripple=waterPos.y*19.+3.4*sin(waterPos.x*1.84+waterPos.y*.78)+current.x*3.5;
        float grains=texture2D(bankFlux,waterPos.xy*.72).g;
        vec3 sandHue=mix(vec3(.46,.5,.43),vec3(.105,.145,.145),fringe);
        sandHue*=1.+.065*cos(ripple)-.042*sin(2.*ripple)+.32*(grains-.5);
        clearLight=mix(sandHue,clearLight,.24+.48*fringe);
        `:`
        clearLight+=vec3(.007,.017,.021)*max(0.,normal.y);
        `}
        clearLight*=max(.37,1.+.82*wavering)*(1.-.65*shadeBank);
        vec3 through=exp(-vec3(.083,.043,.027)*rangeBank);
        clearLight=mix(vec3(.002,.086,.212),clearLight,through);
        outgoingLight=mix(outgoingLight,clearLight,bankLight);
      }
      #include <output_fragment>`);
  }

  const base=global.document?.currentScript?.src;
  const requests=new Map();
  function ready(factory,asset){
    if(global[factory])return true;
    if(!base||requests.has(asset))return false;
    const script=document.createElement('script');
    script.src=new URL('reef-'+asset+'.js?v=33r1',base).href;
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
      illuminate(shader,env);
    };
    return m;
  }

  // 12.5 cm cells hold the highest colony in the sun's projection. This is
  // updated only when a new spur finishes growing, never read back from WebGL.
  function cast(shade,b,a){
    const data=shade.image.data;
    for(let i=0;i<a.length;i+=3){
      const z=a[i+2],x=b.x+b.c*a[i]-b.s*a[i+1]-.28*z;
      const y=b.y+b.s*a[i]+b.c*a[i+1]-.17*z;
      const u=Math.floor((x+34)*8),v=Math.floor((y+96)*8);
      if(u<1||v<1||u>253||v>509)continue;
      const k=(v*256+u)*4,l=min(255,max(0,Math.round(255+z*21)));
      if(l<=data[k])continue;
      data[k]=l;
      data[k-4]=max(data[k-4],l-3);data[k+4]=max(data[k+4],l-3);
      data[k-1024]=max(data[k-1024],l-3);data[k+1024]=max(data[k+1024],l-3);
    }
    shade.needsUpdate=true;
  }

  // Conservative 20 cm height envelope. Keep a skirt beyond every ledge
  // instead of truncating the collision surface at the visual tile seam.
  function canopy(b,shade){
    const w=60,h=72,z=new Float32Array(w*h).fill(-40);
    b.node.traverse(node=>{
      const attr=node.geometry?.attributes;
      if(!attr?.reef)return;
      const a=attr.position.array;
      if(shade&&b.outer&&b.y< -30)cast(shade,b,a);
      for(let i=0;i<a.length;i+=3){
        const k=Math.round(a[i]*5)+30+w*(Math.round(a[i+1]*5)+36);
        z[k]=max(z[k],a[i+2]+.21);
      }
    });
    function spread(k,n,step){
      const end=k+step*(n-1);
      for(let j=k+step;j<=end;j+=step)z[j]=max(z[j],z[j-step]-.206);
      for(let j=end-step;j>=k;j-=step)z[j]=max(z[j],z[j+step]-.206);
    }
    for(let i=0;i<h;i++)spread(w*i,w,1);
    for(let i=0;i<w;i++)spread(i,h,w);
    return (x,y)=>{
      const a=x*5+30,b=y*5+36;
      if(a<0||a>=w-1||b<0||b>=h-1)return -Infinity;
      const i=Math.floor(a),j=Math.floor(b),k=i+w*j,u=a-i,v=b-j;
      return (1-v)*((1-u)*z[k]+u*z[k+1])+v*((1-u)*z[k+w]+u*z[k+w+1]);
    };
  }

  // The sun travels through the same animated slope field used on the
  // sand. Each strip follows a different bundle in world space. Depth
  // testing lets the shoulders of the reef eclipse the light.
  function sunCurtains(T,env){
    const geo=new T.BufferGeometry(),pos=[],ray=[],indices=[];
    for(let i=0;i<38;i++){
      const x=-18.1+6.2*sin(i*13.62),y=-90+1.59*i;
      const k=pos.length/3;
      for(const z of [-8.7,-.05])for(const side of [-1,1]){
        pos.push(x+.28*z,y+.17*z,z);
        ray.push(side,1.3+.71*cos(i*17.87),i*3.82);
      }
      indices.push(k,k+1,k+2,k+2,k+1,k+3);
    }
    geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));
    geo.setAttribute('bundle',new T.Float32BufferAttribute(ray,3));geo.setIndex(indices);
    const mat=new T.ShaderMaterial({
      transparent:true,depthWrite:false,blending:T.AdditiveBlending,side:T.DoubleSide,
      uniforms:{flux:env.bankFlux,seconds:env.time,strength:env.bankLight},
      vertexShader:`
        attribute vec3 bundle;
        varying vec3 fan;
        varying vec3 point;
        void main(){
          vec2 delta=position.xy-cameraPosition.xy;
          vec2 across=vec2(-delta.y,delta.x)/max(.01,length(delta));
          point=position;
          point.xy+=across*bundle.x*bundle.y*(1.-.08*position.z);
          fan=vec3(bundle.x,bundle.z,length(delta));
          gl_Position=projectionMatrix*viewMatrix*vec4(point,1.);
        }`,
      fragmentShader:`
        varying vec3 fan;
        varying vec3 point;
        uniform float seconds,strength;
        uniform sampler2D flux;
        void main(){
          vec2 p=point.xy-point.z*vec2(.28,.17);
          float s=seconds*.009;
          float beam=texture2D(flux,.045*p+vec2(s,-1.34*s)).b;
          float falloff=smoothstep(1.9,5.,fan.z)*(1.-smoothstep(12.,23.,fan.z));
          falloff*=smoothstep(-8.6,-1.8,point.z)*(1.-smoothstep(-.5,0.,point.z));
          float shape=1.-smoothstep(.06,.98,abs(fan.x));
          float gate=.62+.28*sin(.43*seconds+fan.y);
          gl_FragColor=vec4(.42,.8,1.,strength*shape*gate*falloff*(.024+.13*beam*beam));
        }`
    });
    mat.forceSinglePass=true;
    const mesh=new T.Mesh(geo,mat);mesh.renderOrder=11;mesh.name='Refracted sun';
    mesh.visible=false;return mesh;
  }

  function create(T,scene,env,display,toggle){
    env.bankLight={value:0};
    env.bankFlux={value:null};
    const heights=new T.DataTexture(new Uint8Array(256*512*4),256,512);
    heights.magFilter=heights.minFilter=T.LinearFilter;
    heights.needsUpdate=true;
    env.bankShade={value:heights};
    const patches=banks.map(b=>({...b})),shared={};
    const root=new T.Group();root.name='Living reefs';root.visible=false;scene.add(root);
    const sun=sunCurtains(T,env);scene.add(sun);
    const view=new T.Camera();view.matrixAutoUpdate=false;
    const frustum=new T.Frustum(),vp=new T.Matrix4();
    const finish=m=>material(env,m);
    // Queue shader source alongside shore assets. Never create a colony,
    // texture, animal or fish buffer just to make the driver link a program.
    function preload(){
      env.bankFlux.value??=sunMap(T);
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
      b.options={coastal:true,outer:!!b.outer,canyon:b.outer&&b.y< -30&&b.x< -8,seed:b.seed,shared,staged:!!global.requestAnimationFrame};
      b.options.schoolSide=b.c>0?1:-1;
      b.options.roof=(x,y)=>height(b.x+x*b.c-y*b.s,b.y+x*b.s+y*b.c);
      b.garden=global.createReefGarden(T,parent,finish,b.floor,b.low,b.options);
    }
    // The same world point can lie in two adjacent footprints. Query both,
    // including the higher down-current lip, irrespective of draw order.
    function height(x,y){
      if(toggle&&!toggle.checked)return -Infinity;
      let z=-Infinity;
      for(const b of patches){
        const dx=x-b.x,dy=y-b.y;
        if(!b.roof||abs(dx)>10||abs(dy)>10)continue;
        z=max(z,b.roof(dx*b.c+dy*b.s,dy*b.c-dx*b.s));
      }
      return z;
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
        b.actor.scale.setScalar(b.animal==='turtle'?(b.outer?1.08:.81):.74);
      }
      const ray=b.animal==='ray',phase=time*(ray?.214:.26)+(ray?1.5:.2);
      const a=ray?1.6:1.16,span=ray?4.05:3.45;
      const x=(b.outer?4.67:.16)+a*cos(phase),y=span*sin(phase),p=b.actor.position;
      const z=(b.outer?(ray?-3.48:-4.36):(ray?-3.87:-4.26))+.29*sin(1.7*phase);
      const range=Math.hypot(x-visitor.x,y-visitor.y,z-visitor.z);
      const sight=Math.hypot(x-view.position.x,y-view.position.y,z-view.position.z);
      const close=min(range-.8*visitor.radius,sight-.3);
      const lift=1-T.MathUtils.smoothstep(close,.3,1.82);
      const floor=max(b.roof(x,y),b.roof(x+.78,y),b.roof(x-.78,y));
      p.set(x,y,min(-.85,max(floor+.64,z+lift*(visitor.radius>.9?2.45:1.6))));
      p.radius=ray?1.37:.84;
      b.actor.rotation.set(.079*cos(phase*1.7),-.13*cos(phase),Math.atan2(a*sin(phase),span*cos(phase)),'ZXY');
      b.actor.visible=true;b.fauna.update(time);
      avoid[0]=p;
    }

    const candidates=[];
    const nearFirst=(a,b)=>a.distance-b.distance;
    function update(time,eye,enabled,fish,subject,radius=.56){
      sun.visible=!!enabled&&env.bankLight.value>.02;
      root.visible=false;
      if(!enabled)return;
      const q=eye.position,cheap=minimal();
      candidates.length=0;
      eye.updateMatrixWorld();
      vp.multiplyMatrices(eye.projectionMatrix,eye.matrixWorldInverse);
      frustum.setFromProjectionMatrix(vp);
      for(const b of patches){
        if(b.node)b.node.visible=false;
        const dx=q.x-b.x,dy=q.y-b.y;
        if(dx*dx+dy*dy>(cheap?28*28:34*34))continue;
        const x=dx*b.c+dy*b.s,y=dy*b.c-dx*b.s;
        b.distance=Math.hypot(max(0,abs(x)-b.rx),max(0,abs(y)-b.ry));
        if(b.distance>(b.outer?(cheap?20:26):(cheap?16:21)))continue;
        if(!b.box){
          const w=abs(b.rx*b.c)+abs(b.ry*b.s)+.6,h=abs(b.rx*b.s)+abs(b.ry*b.c)+.6;
          b.box=new T.Box3(new T.Vector3(b.x-w,b.y-h,-12),new T.Vector3(b.x+w,b.y+h,-.65));
        }
        if(!frustum.intersectsBox(b.box))continue;
        candidates.push(b);
      }
      if(!candidates.length||!ready('createReefGarden','garden'))return;
      env.bankFlux.value??=sunMap(T);
      candidates.sort(nearFirst);
      // One progressive build budget across the entire visible archipelago.
      // Turning towards several reefs must not spend a full budget on each.
      let work=true,schools=cheap?2:4;
      visitor.radius=radius;
      for(const b of candidates){
        if(!b.roof){
          if(!work)continue;
          if(!b.node)build(b);
          if(b.options.staged){
            work=false;
            if(!b.garden.prepare(cheap?1.65:2.35))continue;
          }
          b.roof=canopy(b,env.bankShade?.value);
        }
        root.visible=b.node.visible=true;
        view.matrix.multiplyMatrices(b.inverse,eye.matrixWorld);
        view.position.setFromMatrixPosition(view.matrix);
        view.projectionMatrix.copy(eye.projectionMatrix);
        view.updateMatrixWorld(true);
        b.garden.update(time,view);
        if(subject)visitor.set(subject.x??subject.east,subject.y??subject.north,subject.z).applyMatrix4(b.inverse);
        else visitor.copy(view.position);
        resident(b,time,b.animal&&b.distance<(cheap?11:16)&&ready('createReefFauna','fauna'));
        const fishReady=fish&&schools>0&&b.distance<(cheap?12:16)&&ready('createReefSchools','schools');
        if(fishReady&&!b.school){
          b.fish=new T.Group();b.node.add(b.fish);
          b.school=global.createReefSchools(T,b.node,finish,b.floor,b.garden.anchors,b.low,b.options);
          for(const child of [...b.node.children])if(child.isInstancedMesh)b.fish.add(child);
        }
        if(b.fish)b.fish.visible=fishReady;
        if(fishReady){schools--;b.school.update(time,view,avoid);}
      }
    }
    return {update,height,preload,shaderSamples};
  }
  global.CoastalReefs={create,growth,channel,illuminate};
})(window);
