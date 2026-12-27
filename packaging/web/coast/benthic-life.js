// A spotted eagle ray in the deep inspection corridor. Local +X is forward.
// The disc is a closed series of hydrofoil sections with a separate whip tail.
(function(global){
function makeRay(T,env,phase){
  'use strict';
  const {sin,cos,PI,abs,max,min,exp}=Math, tau=PI*2;
  const pos=[],tint=[],idx=[],pattern=[];
  const ink=new T.Color(0x172335).convertSRGBToLinear();
  const slate=new T.Color(0x405268).convertSRGBToLinear();
  const pearl=new T.Color(0xd6e3df).convertSRGBToLinear();
  function vertex(x,y,z,c,k=1,mark=0){
    pos.push(x,y,z);tint.push(c.r*k,c.g*k,c.b*k);pattern.push(mark);
    return pattern.length-1;
  }
  function rings(rows,cols,point){
    for(let j=0;j<=rows;j++){
      const start=pattern.length;
      for(let i=0;i<cols;i++)point(j/rows,tau*i/cols);
      if(j)for(let i=0;i<cols;i++){
        const a=start+i,b=start+(i+1)%cols;
        idx.push(a-cols,b-cols,b,a-cols,b,a);
      }
    }
  }
  // Span, leading edge, trailing edge, maximum half-thickness.
  const stations=[[0,.595,-.514,.122],[.06,.578,-.49,.118],[.1,.524,-.46,.108],
    [.132,.406,-.404,.091],[.17,.326,-.364,.069],[.25,.278,-.32,.049],
    [.44,.191,-.271,.034],[.65,.044,-.245,.024],[.83,-.132,-.275,.014],
    [.935,-.267,-.315,.006],[.95,-.317,-.324,.001]];
  rings(76,36,(u,a)=>{
    const y=(u-.5)*1.9,d=abs(y);
    let i=1;
    while(stations[i][0]<d)i++;
    const A=stations[i-1],B=stations[i],v=(d-A[0])/(B[0]-A[0]);
    const mix=k=>A[k]+v*(B[k]-A[k]);
    const t=(1+cos(a))*.5,x=mix(3-1)*(1-t)+mix(1)*t;
    const z=-sin(a)*mix(3)*(.51+.92*t)+.014*sin(PI*t)-.087*max(0,(x-.39)/.21)**1.5;
    const top=sin(a)<0;
    vertex(x,y,z,top?slate:pearl,top?.68+.44*sin(PI*t):.84+.12*t,top&&x<.4?1:0);
  });
  rings(52,9,(t,a)=>{
    const r=.039*exp(-9*t)+.009*(1-t)+.001;
    vertex(-.398-t*1.68,r*cos(a),r*sin(a)+.03-.107*t,ink,1.2);
  });
  function ellipsoid(x,y,z,w,h,d,c){
    rings(7,12,(t,a)=>{
      const p=(t-.5)*PI;
      vertex(x+w*cos(a)*cos(p),y+h*sin(a)*cos(p),z+d*sin(p),c);
    });
  }
  for(const s of [-1,1]){
    ellipsoid(.354,s*.114,.064,.063,.037,.035,slate);
    ellipsoid(.368,s*.138,.076,.024,.016,.018,new T.Color(.32,.245,.113));
    ellipsoid(.371,s*.15,.078,.017,.007,.012,new T.Color(.002,.006,.008));
    ellipsoid(.38,s*.155,.084,.004,.004,.004,pearl);
    ellipsoid(.28,s*.119,.072,.041,.019,.009,ink);
    ellipsoid(-.39,s*.089,.002,.148,.064,.017,ink);
    for(let j=0;j<5;j++)ellipsoid(.22-.039*j,s*.113,-.073+.003*j,.006,.039,.005,ink);
  }
  ellipsoid(.474,0,-.111,.013,.061,.007,ink);
  // Small swept dorsal fin at the base of the tail.
  rings(10,10,(t,a)=>{
    vertex(-.428-.114*t+.092*(1-t)*cos(a),.021*(1-t)*sin(a),.038+.126*t,slate,1-.55*t);
  });
  const geo=new T.BufferGeometry();
  geo.setIndex(idx);
  for(const [key,arr,size] of [['position',pos,3],['color',tint,3],['dorsalMask',pattern,1]])
    geo.setAttribute(key,new T.Float32BufferAttribute(arr,size));
  geo.computeVertexNormals();
  const ray=new T.Mesh(geo,raySkin(T,env,phase));
  ray.name='PL-01 · 斑点鹰鳐';
  return ray;
}
function raySkin(T,env,phase={value:0}){
  const mat=env.submerged(new T.MeshPhongMaterial({vertexColors:true,side:T.DoubleSide,
    shininess:27,specular:0x161d21}));
  const wet=mat.onBeforeCompile;
  mat.customProgramCacheKey=()=>'pl01EagleRay1';
  mat.onBeforeCompile=shader=>{
    wet.call(mat,shader);
    shader.uniforms.rayPhase=phase;
    shader.vertexShader=`
      varying vec3 raySkin; attribute float dorsalMask;
      uniform float rayPhase;
      vec3 rayBend(vec3 p){
        float u=max(0.,abs(p.y)-.145)*1.24;
        float a=rayPhase-1.52*u+2.44*p.x;
        float amp=.37+.085*sin(.31*rayPhase);
        float stroke=amp*sin(a)+.034*sin(2.*a+.4);
        float tail=max(0.,-p.x-.51);
        p.z+=u*u*stroke+.036*tail*sin(.67*rayPhase-3.5*tail);
        p.y-=sign(p.y)*.78*u*u*u*stroke*stroke;
        p.y+=.075*tail*tail*sin(.43*rayPhase-2.5*tail);
        return p;
      }
    `+shader.vertexShader.replace('#include <beginnormal_vertex>',`
      #include <beginnormal_vertex>
      raySkin=vec3(position.xy,dorsalMask);
      vec3 pRay=rayBend(position);
      vec3 dxRay=(rayBend(position+vec3(.001,0.,0.))-pRay)*1000.;
      vec3 dyRay=(rayBend(position+vec3(0.,.001,0.))-pRay)*1000.;
      objectNormal=normalize(objectNormal.x*cross(dyRay,vec3(0.,0.,1.))
         +objectNormal.y*cross(vec3(0.,0.,1.),dxRay)+objectNormal.z*cross(dxRay,dyRay));
    `).replace('#include <begin_vertex>','vec3 transformed=pRay;');
    shader.fragmentShader='varying vec3 raySkin;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      if(raySkin.z>.45){
        vec2 q=raySkin.xy*vec2(15.,16.);
        q.x+=.49*mod(floor(q.y),2.);
        vec2 id=floor(q);
        vec2 jitter=fract(sin(vec2(dot(id,vec2(32.7,15.7)),dot(id,vec2(1.9,27.2))))*2219.7);
        float d=length(fract(q)-.25-.5*jitter);
        float spot=(1.-smoothstep(.125,.218,d+.06*jitter.y))*step(.13,jitter.x);
        if(jitter.y<.26)spot*=smoothstep(.054,.103,d);
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.69,.77,.76),spot*raySkin.z);
      }
    `);
  };
  return mat;
}
global.createBenthicLife=function(T,env){
  'use strict';
  const {sin,cos,max}=Math,tau=2*Math.PI;
  const phase={value:0},frustum=new T.Frustum(),vp=new T.Matrix4();
  const corridor=new T.Box3(),body=new T.Sphere(new T.Vector3(),2.25);
  let ray=null,lastTime=NaN;
  const root=new T.Group();
  root.name='PL-01 · 海底生物';
  // A closed arc-length path runs along the southeast side of the pipeline.
  // Cache only the four relief samples needed by the current interpolation.
  const points=[[13.4,-.91],[16.85,.24],[21.3,3.83],[25.4,6.14],
    [28.3,5.87],[28.88,3.53],[26.58,1.48],[22.2,-.54],[17.7,-3.35],[14.1,-3.95],[12.38,-2.69]];
  const path=new T.CatmullRomCurve3(points.map(([x,y])=>new T.Vector3(x,y,0)),true);
  const samples=96,p=new T.Vector3(),dir=new T.Vector3(),next=new T.Vector3();
  const levels=new Array(samples);
  function height(index){
    const i=(index+samples)%samples;
    if(levels[i]!==undefined)return levels[i];
    path.getPointAt(i/samples,next);
    let high=env.seabedZ(next.x,next.y);
    for(let j=0;j<12;j++){
      const a=tau*j/12,x=next.x+1.23*cos(a),y=next.y+1.23*sin(a);
      high=max(high,env.seabedZ(x,y));
    }
    levels[i]=high+1.64;
    return levels[i];
  }
  const cruise=1/path.getLength();
  root.update=function(t,dt,camera,focusOnly=false){
    if(!root.visible)return;
    if(ray)ray.visible=false;
    if(camera&&camera.position.z>=0)return;
    const f=((.86*t+.29*sin(.63*t))*cruise%1+1)%1;
    path.getPointAt(f,p);
    if(camera){
      if(camera.position.distanceToSquared(p)>42*42)return;
      camera.updateMatrixWorld();
      frustum.setFromProjectionMatrix(vp.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
      corridor.min.set(p.x-2.25,p.y-2.25,-18);
      corridor.max.set(p.x+2.25,p.y+2.25,2.25);
      if(!frustum.intersectsBox(corridor))return;
    }
    const k=f*samples,j=Math.floor(k),v=k-j;
    const a=height(j-1),b=height(j),c=height(j+1),d=height(j+2);
    const z0=(a+2*b+c)*.25,z1=(b+2*c+d)*.25;
    phase.value=t*3.82+.38*sin(.92*t);
    p.z=z0+(z1-z0)*v+.10*sin(t*.83)+.031*cos(phase.value);
    if(focusOnly)return p;
    body.center.copy(p);
    if(camera&&!frustum.intersectsSphere(body))return;
    if(!ray){ray=makeRay(T,env,phase);root.add(ray);}
    ray.visible=true;
    if(t===lastTime)return;
    lastTime=t;
    path.getTangentAt(f,dir);path.getTangentAt((f+.023)%1,next);
    const turn=dir.x*next.y-dir.y*next.x;
    ray.position.copy(p);
    ray.rotation.set(-.34*turn+.025*sin(t*.74),-.06*cos(.83*t)-.027*sin(phase.value),
      Math.atan2(dir.y,dir.x),'ZYX');
  };
  return root;
};
global.createBenthicLife.prepareSkin=raySkin;
})(window);
