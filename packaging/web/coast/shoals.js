// Coastal finfish. The same anatomical sections generate a single high-detail
// catch or a light instanced mesh for each species of free-swimming fish.
// X points through the nose, Z is dorsal. The hook stays at (0,0,0).
(function(root){
  'use strict';
  const PI=Math.PI,TAU=2*PI;
  const sat=x=>Math.min(1,Math.max(0,x));
  const smooth=x=>sat(x)**2*(3-2*sat(x));
  // Body depth and beam relative to total length, caudal span, fork depth,
  // nape, flank, belly, fin membrane, fin rays and iris.
  const stock=[
    ['黑鲷',.336,.154,.289,.089,0x213745,0x9eafb2,0xf3eee3,0x43525a,0x7b8985,0xc29753],
    ['黄鳍鲷',.321,.144,.290,.091,0x45594d,0xc3c6af,0xfff8e5,0xd79a39,0xf7d168,0xe9b153],
    ['花鲈',.226,.128,.226,.049,0x1c3843,0x99b9b6,0xf0f4e8,0x415a5e,0x92aaa3,0xcfbc7b],
    ['真鲷',.353,.171,.314,.094,0x923a31,0xdf8971,0xffebd6,0xb95242,0xf38960,0xeb9953],
    ['沙丁鱼',.174,.110,.207,.104,0x135372,0x95c8d2,0xf3fbf8,0x6f8d8e,0xacc3b2,0xe2ddb9],
    ['鲭鱼',.199,.140,.213,.11,0x064c57,0x82b8c4,0xe9efed,0x425f67,0x8eaea6,0xeacc80],
    ['石斑鱼',.301,.215,.251,.008,0x493930,0x997556,0xe6cba3,0x654433,0xbd8949,0xf7ae48],
    ['金鲳鱼',.433,.115,.395,.142,0x2e5360,0xb0ccce,0xfff6c9,0xef9b1c,0xffda54,0xc7a250],
    ['条石鲷',.412,.181,.261,.057,0x333947,0xe8edef,0xfdfae3,0x222b40,0x556176,0xcda64f],
    ['针鱼',.088,.073,.161,.053,0x0c6457,0x70c6af,0xdaf7ee,0x235b51,0x83ac82,0xd6dc93]
  ];
  // Smoothly joined upper, lower and lateral outlines. Independent curves
  // keep the sloping forehead and ventral line distinct at oblique angles.
  const frames=[
    [0,.018,-.006,.028],[.018,.094,-.076,.121],[.061,.15,-.129,.229],
    [.115,.244,-.217,.31],[.20,.389,-.346,.395],[.30,.527,-.431,.468],
    [.395,.578,-.437,.496],[.51,.545,-.39,.476],[.625,.451,-.322,.409],
    [.76,.305,-.242,.302],[.86,.175,-.169,.17],[.95,.12,-.128,.086],[1,.099,-.118,.040]
  ];
  function section(t,col){
    let j=1;
    while(j<frames.length-1&&frames[j][0]<t)j++;
    const a=frames[Math.max(0,j-2)],b=frames[j-1],c=frames[j],d=frames[Math.min(frames.length-1,j+1)];
    const l=c[0]-b[0],u=sat((t-b[0])/l);
    const m=(c[col]-a[col])*l/(c[0]-a[0]),n=(d[col]-b[col])*l/(d[0]-b[0]);
    return b[col]+u*(m+u*(3*(c[col]-b[col])-2*m-n+u*(m+n+2*(b[col]-c[col]))));
  }
  function form(T,id,fine){
    const [name,h,w,span,fork,...palette]=stock[id];
    const bass=id===2||id===6,pelagic=id===4||id===5||id===9,red=id===3;
    const length=bass?.843:pelagic?.846:.817;
    function color(hex){
      const c=new T.Color(hex);
      if(T.ColorManagement.legacyMode)c.convertSRGBToLinear();
      return c;
    }
    const [top,side,belly,fin,ray,iris]=palette.map(color);
    const temp=new T.Color(),pos=[],rgb=[],tri=[],uv=[];
    const pupil=color(0x050f17),rim=color(0x30231e),glint=color(0xf5fffc);
    const white=color(0xfff8ea),mouth=color(red?0xb05743:0x91685e),slit=color(red?0x61251a:0x263439);
    const p=(x,y,z)=>new T.Vector3(x,y,z);
    function save(a,c,light=1,u=-1,v=0){
      const i=pos.length/3;
      pos.push(a.x+(fine?0:.441),a.y,a.z);
      rgb.push(c.r*light,c.g*light,c.b*light);
      uv.push(u,v);
      return i;
    }
    function grid(rows,cols,vertex,wrap=false,flip=false){
      const offset=pos.length/3;
      for(let j=0;j<=rows;j++){
        for(let i=0;i<cols;i++){
          vertex(j/rows,i/(wrap?cols:cols-1),j,i);
          if(!j||(!i&&!wrap))continue;
          const k=offset+j*cols+i,l=i?k-1:k+cols-1;
          if(flip)tri.push(l-cols,k-cols,l,k-cols,k,l);
          else tri.push(l-cols,l,k-cols,k-cols,l,k);
        }
      }
    }
    function body(t){
      // High-shouldered pompano, a blunt grouper and a long, narrow needlefish jaw.
      const u=id===7?t**.77:id===6?t**.84:id===9?.042*t+.958*sat((t-.185)/.815):t;
      const high=section(u,1)*h,low=section(u,2)*h;
      const correction=(bass?.021:pelagic?.014:0)*Math.sin(PI*t)*Math.cos(PI*t);
      return {x:-length*t,z:(high+low)*.5+correction,b:(high-low)*.5,r:section(u,3)*w};
    }
    function lateral(q,f){
      return q.r*Math.sqrt(Math.max(.0001,1-f*f))*(1+f*.095);
    }
    function surface(t,f,s,lift=0){
      const q=body(t);
      return p(q.x,s*(lateral(q,f)+lift),q.z+q.b*f);
    }
    // Membranes are curved across each ray as well as along it. Varying the
    // ray lengths forms the serrated profile of the forward dorsal spines.
    function fan(count,start,end,c=fin,shine=ray,tooth=0,bow=.004){
      const steps=fine?count*3:Math.ceil(count*.69);
      grid(steps,fine?6:3,(u,v,j)=>{
        const d=start(u),e=end(u);
        const strength=fine?.5+.5*Math.cos(u*TAU*count):j%2;
        const dim=1-.36*Math.pow(v,9);
        d.lerp(e,v*(1-tooth*(1-strength)));
        d.y+=Math.sin(PI*v)*bow*(.72+.28*strength);
        const ink=temp.copy(c).lerp(shine,.16+.61*strength);
        save(d,ink,(.52+.53*Math.sqrt(v))*dim);
      });
    }
    function ellipsoid(x,y,z,a,b,c,ink,n=fine?16:8,m=fine?9:5){
      grid(m,n,(v,u)=>{
        const ang=(v-.5)*PI,t=u*TAU;
        save(p(x+a*Math.cos(ang)*Math.cos(t),y+b*Math.cos(ang)*Math.sin(t),z+c*Math.sin(ang)),ink);
      },true,true);
    }
    function cord(point,r,c,n=16,k=6){
      grid(n,k,(t,u)=>{
        const a=point(t),b=point(Math.min(1,t+.001)).sub(point(Math.max(0,t-.001))).normalize();
        const v=b.clone().cross(Math.abs(b.y)>.88?p(0,0,1):p(0,1,0)).normalize();
        const d=b.clone().cross(v),f=typeof r==='function'?r(t):r;
        a.addScaledVector(v,f*Math.cos(u*TAU)).addScaledVector(d,f*Math.sin(u*TAU));
        save(a,c);
      },true,true);
    }
    const rows=fine?86:22;
    grid(rows,fine?48:14,(t,u)=>{
      const a=u*TAU,q=body(t),f=Math.sin(a);
      const at=p(q.x,q.r*Math.cos(a)*(1+f*.095),q.z+q.b*f);
      const tint=temp.copy(side).lerp(f>0?top:belly,smooth(f>0?f*1.22:-f*1.32));
      const mask=smooth((t-.19)*12)*smooth((1-t)*16);
      const spot=((id===0||id===1)?.44*Math.pow(Math.max(0,Math.cos(43*t+.63*f)),4)*smooth(f+.94):0);
      if(id===1)tint.lerp(iris,.3*smooth(-.13-f));
      if(red)tint.lerp(white,.27*Math.pow(Math.cos(PI*(f-.18)),18));
      if(pelagic)tint.lerp(white,.42*Math.pow(Math.cos(PI*(f-.03)*.7),40));
      const light=1-mask*spot-.17*(1-smooth(t*8))-.08*f*f;
      save(at,tint,light,t,f);
    },true);
    // A forked caudal fin flares directly out of the narrow peduncle.
    const tailFin=u=>{
      const v=u*2-1;
      return p(-1+(id===6?.068*v*v:fork*(1-Math.abs(v)**1.48)),.005*v*v,span*.5*v-.003);
    };
    fan(23,u=>surface(.927+.044*Math.cos(PI*(u-.5)),(u-.5)*1.83,1,-.006),tailFin,fin,ray,.026);
    if(fine)cord(tailFin,t=>.0016+.0015*Math.abs(2*t-1),top,32,5);
    function midFin(t0,t1,sign,count,rise,rake,spine=false){
      function edge(t,z){
        const q=body(t);
        return p(q.x,0,q.z+sign*(q.b+z));
      }
      fan(count,u=>edge(t0+(t1-t0)*u,-.008),u=>{
        const height=Math.pow(Math.max(0,Math.sin(PI*Math.pow(u,.66))),spine?.51:.69);
        const v=edge(t0+(t1-t0)*u,height*rise*(1-.4*u));
        v.x-=rake*(.36+.65*Math.sqrt(u));return v;
      },fin,ray,spine?.18:.064);
    }
    if(id===7){
      for(const side of [-1,1])midFin(.395,.83,side,18,.142,.096);
    }else if(id===9){
      for(const side of [-1,1])midFin(.69,.88,side,10,.041,.044);
    }else if(!pelagic){
      midFin(.263,bass?.532:.524,1,11,bass?.091:.117,.049,true);
      midFin(bass?.57:.5,.846,1,15,bass?.094:.111,.064);
      midFin(.578,.81,-1,12,.097,.066);
    }else{
      midFin(.328,.576,1,10,.065,.048,true);
      midFin(.645,.786,-1,9,.038,.035);
      if(id===5){
        midFin(.608,.724,1,10,.048,.037);
        for(const s of [-1,1])for(let k=0;k<5;k++)midFin(.77+k*.042,.802+k*.042,s,2,.016,.012);
      }
    }
    // Inset gill slit and overlapping tegument, pelvic fins and swept pectorals.
    for(const s of [-1,1]){
      const plate=(u,v)=>{
        const f=.62-1.44*u,a=.18+(.037+.078*Math.sin(PI*u)**.71)*(1-.15*u);
        return surface(a-(1-v)*(.061+.025*Math.sin(PI*u)),f,s,.0004+.004*v*v);
      };
      grid(fine?20:6,fine?8:4,(u,v)=>{
        const q=plate(u,v);
        const c=temp.copy(side).lerp(u>.43?belly:top,Math.abs(.4-u)*1.06);
        if(v>.85)c.lerp(ray,.21);
        save(q,c,.89+.15*Math.sin(PI*v)+.056*Math.cos(21*u));
      },false,s===-1);
      if(fine){
        cord(u=>plate(u,1),u=>.0008+.002*Math.sin(u*PI),slit,26);
        cord(u=>plate(u,.915),u=>.0009+.001*Math.sin(u*PI),belly,26);
        cord(u=>surface(.31+.63*u,.29+.1*Math.sin(PI*u)-.25*u,s,.001),
          u=>.0017-.001*u,ray,38,5);
      }
      fan(14,u=>surface(.28+.045*u,-.06-.38*u,s,.005),u=>{
        const t=u**.75;
        return p(-.257-(pelagic?.119:.166)*(1-t*t),
          s*(w*.5+.021+.016*Math.sin(PI*t)),(-.024-.075*Math.sin(PI*(.17+.79*t)))*(pelagic?.74:1));
      },fin,ray,.02,.013*s);
      fan(8,u=>surface(.345+.083*u,-.77-.16*u,s),u=>{
        return p(-.317-.121*u,s*(w*.5+.02*(1-u)),(-.465-.147*Math.sin(PI*u))*h);
      },fin,ray,.031,.006*s);
      // Recessed pupil, radial iris and two glints on the bulging cornea.
      const eyeT=id===9?.241:bass?.143:.128,eq=body(eyeT);
      const er=id===9?.011:pelagic?.0185:bass?.0195:.0236;
      const x=eq.x,y=s*(lateral(eq,.32)-.002),z=eq.z+eq.b*.32;
      ellipsoid(x,y,z,er*1.13,.008,er*1.12,top);
      ellipsoid(x,y+s*.005,z,er,.009,er,iris);
      ellipsoid(x+.001,y+s*.01,z,er*.735,.009,er*.761,pupil);
      ellipsoid(x+er*.29,y+s*.0175,z+er*.28,er*.155,.002,er*.146,glint,8,4);
      if(fine){
        ellipsoid(x-er*.21,y+s*.018,z+er*.47,er*.073,.0014,er*.056,glint,8,4);
        for(let j=0;j<26;j++){
          const a=j*TAU/26;
          const radius=er*(.776+.052*Math.sin(j*5.89));
          cord(t=>p(x+Math.cos(a)*(radius+t*.003),y+s*.010,z+Math.sin(a)*(radius+t*.003)),
               .00043,top,1,4);
        }
        const nostril=surface(.066,.47,s,.001);
        ellipsoid(nostril.x,nostril.y,nostril.z,.005,.002,.0027,slit,9,5);
        const jaw=(t,shift)=>{
          const q=surface(.005+(bass?.163:.121)*t,-.1-(bass?.28:.36)*Math.sin(PI*t*.72),s,.0017);
          q.z+=shift*(1-t*.63);return q;
        };
        for(const side of [-1,1])cord(u=>jaw(u,side*.0043),u=>.001+.003*(1-u),mouth,22);
        cord(u=>jaw(u,0),u=>.001+.0028*(1-u),rim,22);
      }
    }
    if(fine){
      ellipsoid(-.004,0,.003,.006,.014,.0058,mouth);
      ellipsoid(-.004,0,-.004,.0056,.014,.0037,mouth);
      ellipsoid(-.001,0,-.001,.002,.013,.0015,pupil);
    }
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(pos,3));
    g.setAttribute('color',new T.Float32BufferAttribute(rgb,3));
    g.setAttribute('skinCoord',new T.Float32BufferAttribute(uv,2));
    g.setIndex(tri);g.computeVertexNormals();g.computeBoundingSphere();
    g.name=name;
    return g;
  }

  // Travelling lateral wave, differentiated at the same vertex to keep the
  // wet specular lobe tracking the body and caudal fin through each stroke.
  function skin(T,id,env){
    const fine=!env;
    const mat=new T.MeshPhongMaterial({side:T.DoubleSide,vertexColors:true,
      shininess:fine?64:41,specular:fine?0x1d2529:0x16292f});
    if(env)env.submerged(mat);
    const base=mat.onBeforeCompile;
    const beat={value:0},strength={value:0};
    mat.customProgramCacheKey=()=>fine?'catchSkin':'shoalSkin';
    mat.extensions={derivatives:true};
    mat.onBeforeCompile=shader=>{
      if(env)base(shader);
      shader.uniforms.fishID={value:id};
      shader.uniforms.beat=beat;
      shader.uniforms.stroke=strength;
      const preamble='attribute vec2 skinCoord; varying vec2 fishUV; uniform float beat,stroke,fishID;\n';
      shader.vertexShader=preamble+shader.vertexShader
        .replace('#include <beginnormal_vertex>',`
          #include <beginnormal_vertex>
          fishUV=skinCoord;
          #ifdef USE_INSTANCING
            float fishLen=length(instanceMatrix[0].xyz);
            float tempo=fishID>8.5?1.43:fishID>7.5?.78:fishID>6.5?.91:fishID>5.5?.53:1.;
            float fishPhase=seaTime*(18.-10.*fishLen)*tempo+fishLen*68.;
            float fishAmp=fishID>8.5?.052:fishID>6.5?.081:.111;
            float alongFish=clamp(.441-position.x,0.,1.);
          #else
            float fishPhase=beat;
            float fishAmp=stroke;
            float alongFish=clamp(-position.x,0.,1.);
          #endif
          float caudal=alongFish*alongFish;
          float curl=fishPhase-5.1*alongFish;
          float swayFish=sin(curl);
          float skewFish=fishAmp*(2.*alongFish*swayFish-5.1*caudal*cos(curl));
          objectNormal.x+=objectNormal.y*skewFish;
        `)
        .replace('#include <begin_vertex>',`
          #include <begin_vertex>
          transformed.y+=caudal*fishAmp*swayFish;
          transformed.x+=caudal*alongFish*fishAmp*(.07+.2*swayFish*swayFish);
        `);
      // Staggered arcs fade out below pixel size. Fish carry their own markings
      // rather than a repeated atlas, including the lateral line and gill mask.
      shader.fragmentShader='varying vec2 fishUV; uniform float fishID;\n'+shader.fragmentShader
        .replace('#include <color_fragment>',`
          #include <color_fragment>
          if(fishUV.x>0.){
            float u=fishUV.x, f=fishUV.y;
            float band=smoothstep(.21,.34,u)*(1.-smoothstep(.9,1.,u));
            float yy=f*(.63+.37*sin(3.43*u-.15));
            float spine=.24+.12*sin(3.14*u)-.226*u;
            vec2 point=vec2(u*18.+.21*sin(10.*yy),yy*5.);
            vec2 hash=fract(sin(vec2(dot(floor(point),vec2(131.2,78.13)),dot(floor(point),vec2(93.41,265.7))))*1964.38);
            float fleck=length((fract(point)-(.2+.6*hash))*vec2(1.26,1.));
            float spot=(1.-smoothstep(.11,.18,fleck))*step(.42,hash.x)*smoothstep(-.29,.15,yy);
            if(fishID>1.5&&fishID<2.5)diffuseColor.rgb*=1.-.83*band*spot;
            if(fishID>2.5&&fishID<3.5)diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.08,.56,.68),band*spot*.77);
            if(fishID>3.5&&fishID<4.5){
              float dotRow=length(vec2(fract(u*12.)-.5,4.1*(f-spine-.085)));
              diffuseColor.rgb*=1.-.69*band*(1.-smoothstep(.08,.21,dotRow));
            }
            if(fishID>4.5&&fishID<5.5){
              float vermiculation=cos(u*148.+2.8*sin(10.*f+u*21.)+f*5.);
              diffuseColor.rgb*=1.-.67*band*smoothstep(.11,.39,f)*smoothstep(.03,.65,vermiculation);
            }
            if(fishID>5.5&&fishID<6.5){
              float saddle=cos(34.*u+sin(f*8.)*.5+f);
              diffuseColor.rgb*=1.-band*(.41*smoothstep(-.35,.63,saddle)+.48*spot);
            }
            if(fishID>6.5&&fishID<7.5)
              diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.94,.52,.061),.42*smoothstep(.44,.84,-f));
            if(fishID>7.5&&fishID<8.5)
              diffuseColor.rgb*=1.-.94*smoothstep(.02,.36,cos(43.*u+.48*f));
            if(fishID>8.5)
              diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.22,.91,.79),.59*(1.-smoothstep(.06,.17,abs(f))));
            #ifndef FREE_SWIMMING
              vec2 cell=vec2(47.*u+1.5*yy*yy,14.*yy);
              float detail=(1.-smoothstep(.19,.61,max(fwidth(cell.x),fwidth(cell.y))))*band;
              cell.x+=mod(floor(cell.y),2.)*.5;
              float m=fract(sin(dot(floor(cell),vec2(94.169,32.713)))*12347.31);
              vec2 q=fract(cell)-.5;
              float arcFish=fract(q.x+.87*q.y*q.y+.56);
              float outline=1.-smoothstep(.025,.178,abs(arcFish-.57));
              float lustre=1.-smoothstep(.05,.42,length(vec2(q.x-.09,q.y+.15)));
              diffuseColor.rgb*=1.+detail*(.22*(m-.5)-.28*outline+.18*lustre);
              diffuseColor.rgb+=detail*lustre*m*vec3(.10,.116,.119);
            #endif
            diffuseColor.rgb*=1.-.23*band*(1.-smoothstep(.006,.026,abs(f-spine)));
          }
        `);
      if(env)shader.fragmentShader='#define FREE_SWIMMING\n'+shader.fragmentShader;
    };
    return {mat,beat,strength};
  }
  function caught(T,id){
    const {mat,beat,strength}=skin(T,id,null);
    const mesh=new T.Mesh(form(T,id,true),mat);
    mesh.name=stock[id][0];
    return {root:mesh,animate(t,v){
      beat.value=t*12+.64*Math.sin(5*t);
      strength.value=.245*v*(.65+.35*Math.sin(t*3.77));
    }};
  }
  function school(T,id,env,max){
    const mesh=new T.InstancedMesh(form(T,id,false),skin(T,id,env).mat,max);
    mesh.name='近海鱼群 · '+stock[id][0];
    mesh.frustumCulled=false;
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    mesh.count=0;
    return mesh;
  }
  root.CoastalFish={caught,school};
})(window);
