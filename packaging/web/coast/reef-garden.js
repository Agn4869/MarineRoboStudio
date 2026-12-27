// Reef patches in metres, Z up. Polyp-scale detail stays fixed to the skeleton
// while the flexible tips bend with the current. No external textures.
window.createReefGarden=function(T,scene,finish,floor,low,options){
  'use strict';
  const {sin,cos,PI,sqrt,abs,max,min,pow,hypot}=Math,tau=2*PI;
  const outer=options?.outer===true,coastal=outer||!!options?.coastal;
  const canyon=outer&&options.canyon===true;
  let seed=177041;
  function rand(){seed=(Math.imul(1664525,seed)+1013904223)>>>0;return seed/4294967296;}
  const range=(a,b)=>a+(b-a)*rand(),angle=()=>tau*rand(),pick=a=>a[Math.floor(rand()*a.length)];
  const rgb=h=>new T.Color(h).convertSRGBToLinear();
  const palette=a=>a.map(rgb);
  const limestone=palette([0x79685d,0x84785b,0x665354,0x625c4e,0x8c775e,0x53614b,0x896758]);
  const algal=palette([0xab7179,0xa4975c,0x897352,0x867749,0x875361,0x74634d,0x868653,0xd1b48b]);
  const plates=palette([0xcbab74,0xbfa574,0xd8b875,0xa39e65,0x95915d,0xba8157,0xb79086,0xcdb990]);
  const fingers=palette([0xe9bc82,0xc8aa79,0xbc8ea3,0xb393bc,0xa797bc,0xd5b083,0xd2d19c,0xe3caa9,0xbb805f,0x949c62]);
  const domes=palette([0xa9ab63,0x9c955e,0xc49e52,0x81a37a,0xa29b6d,0xb48764,0x9da660]);
  const fans=palette([0xc7583d,0xdb8561,0xb24e50,0xcf9147,0xb26b80,0xcdae79]);
  const tubes=palette([0xcc7734,0xe2aa37,0x97618e,0xb66b67,0xce6335,0xa9748c]);
  const soft=palette([0xb78aaa,0xce877b,0x9eb792,0xcf836f,0xba93b0,0xd3be8b,0xa292a5]);
  const pale=rgb(0xffefd1),shade=rgb(0x28181e),lime=rgb(0xc9eea7);
  const clock={value:0},anchors=[],patches=[];
  const root=new T.Group();root.name='珊瑚礁 · Reef gardens';

  // Periodic, mipmapped texture. Channels carry crusts, corallite cups and
  // a meandering ridge field, sampled in metres across the whole outcrop.
  function* relief(){
    const size=low?128:256,bytes=new Uint8Array(size*size*4),grid=new Float32Array(128*128);
    for(let i=0;i<grid.length;i++)grid[i]=rand();
    const smooth=x=>x*x*(3-2*x);
    function noise(u,v,n){
      const x=u*n,y=v*n,i=Math.floor(x),j=Math.floor(y),m=n-1;
      const a=smooth(x-i),b=smooth(y-j),I=i&m,J=j&m,K=(i+1)&m,L=(j+1)&m;
      return (1-b)*((1-a)*grid[I+128*J]+a*grid[K+128*J])+b*((1-a)*grid[I+128*L]+a*grid[K+128*L]);
    }
    for(let j=0;j<size;j++)for(let i=0;i<size;i++){
      if(i===0&&j%8===0)yield;
      const u=i/size,v=j/size,k=(i+j*size)*4;
      const a=noise(u,v,4),b=noise(u,v,8),c=noise(u,v,32),g=rand();
      const x=u*16+.24*sin(tau*v*3),y=v*16+.18*sin(tau*u*4);
      const dx=x+.5*(Math.floor(y)%2),r=hypot(dx%1-.5,y%1-.5);
      const veins=noise(u+.07*a,v+.08*b,8)+.075*sin(tau*(u*9+v*3));
      bytes[k]=255*(.28*a+.22*b+.18*c+.17*noise(u,v,128)+.15*g);
      bytes[k+1]=255*min(1,.2+.45*r+.32*Math.exp(-170*(r-.31)**2)+g*.23);
      bytes[k+2]=255*pow(abs(sin(veins*10)),.68);
      bytes[k+3]=255*(.55*c+.45*g);
    }
    const tex=new T.DataTexture(bytes,size,size);
    tex.wrapS=tex.wrapT=T.RepeatWrapping;tex.generateMipmaps=true;
    tex.magFilter=T.LinearFilter;tex.minFilter=T.LinearMipmapLinearFilter;tex.needsUpdate=true;
    return tex;
  }
  // The coastal patches use the same stone surface but independent layouts.
  // Starting the layout seed here also keeps placement independent of cache hits.
  const cache=coastal&&options.shared,textureKey=low?'reefRelief128':'reefRelief256';
  let texture=null;
  const coral=new T.MeshPhongMaterial({vertexColors:true,side:T.DoubleSide,shininess:5,specular:0x080705});
  coral.customProgramCacheKey=()=>'reef-garden-2';
  coral.onBeforeCompile=shader=>{
    shader.uniforms.rgClock=clock;shader.uniforms.rgRelief={value:texture};
    const varying='varying vec4 rgPos; varying vec3 rgWeight;\n';
    shader.vertexShader=varying+'attribute vec2 reef;uniform float rgClock;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      rgPos=vec4(position,reef.x);
      vec3 w=normal*normal;w*=w;
      rgWeight=w/max(.001,dot(w,vec3(1.)));
      if(reef.y>0.){
        float phase=rgClock*1.13+position.y*1.53-position.x*.77;
        float surge=.7*sin(phase)+.28*cos(phase*1.76+position.z*7.);
        float driftRG=reef.y/1024.;
        if(reef.x>3.5){
          float curlRG=phase*1.61+reef.x*.066-reef.y*.021;
          surge+=.27*sin(curlRG);
          transformed.y+=driftRG*.34*cos(curlRG*.74);
        }
        transformed.xy+=driftRG*vec2(surge,.58*sin(phase+.89));
        transformed.z-=driftRG*.12*surge*surge;
      }
    `);
    shader.fragmentShader=varying+'uniform sampler2D rgRelief;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      vec3 pRG=rgPos.xyz;
      float kindRG=rgPos.w;
      vec4 patRG=texture2D(rgRelief,pRG.yz)*rgWeight.x+texture2D(rgRelief,pRG.zx)*rgWeight.y+texture2D(rgRelief,pRG.xy)*rgWeight.z;
      vec2 fineRG=vec2(pRG.x+.59*pRG.z,pRG.y+.72*pRG.z);
      vec4 dotRG=texture2D(rgRelief,fineRG*3.56);
      float grainRG=patRG.a+dotRG.a-1.;
      float reliefRG=.4*grainRG;
      if(kindRG<.5){
        reliefRG+=patRG.r*2.+dotRG.r-1.5;
        float hollowsRG=smoothstep(.22,.5,patRG.r+grainRG*.32);
        diffuseColor.rgb*=mix(vec3(1.13,.7,.84),vec3(.78,1.12,.71),smoothstep(.32,.71,patRG.r));
        diffuseColor.rgb*=clamp(.63+reliefRG*1.92+hollowsRG*.33,.16,1.91);
      }else if(kindRG<1.5){
        reliefRG+=dotRG.g-.56;
        diffuseColor.rgb*=.87+.49*grainRG+1.02*reliefRG;
      }else if(kindRG<2.5){
        reliefRG+=patRG.b-.66;
        diffuseColor.rgb*=.53+patRG.b*.72+grainRG*.27;
      }else if(kindRG<3.5){
        reliefRG*=.36;
        diffuseColor.rgb*=.98+.28*grainRG;
      }else{
        reliefRG*=.08;
        diffuseColor.rgb*=.96+.18*grainRG+.16*dotRG.g;
      }
    `).replace('#include <normal_fragment_maps>',`
      #include <normal_fragment_maps>
      #if __VERSION__ >= 300 || defined(GL_OES_standard_derivatives)
        vec2 slopeRG=vec2(dFdx(reliefRG),dFdy(reliefRG));
        float closeRG=1.-smoothstep(2.,12.,length(vViewPosition));
        normal=normalize(normal-vec3(slopeRG,0.)*closeRG*1.12);
      #endif
    `).replace('#include <lights_phong_fragment>',`
      #include <lights_phong_fragment>
      if(kindRG>3.5){
        material.specularColor=vec3(.057,.089,.079);
        material.specularShininess=26.;
        float rimRG=1.-abs(dot(normal,normalize(vViewPosition)));
        material.diffuseColor*=1.+.26*rimRG*rimRG;
      }
    `);
  };
  const material=finish(coral);
  if(options?.materialOnly)return material;
  scene.add(root);
  let pos,tint,kind,idx,detail;
  function vertex(x,y,z,c,light,type=0,flex=0){
    // Soften the ends of projecting shelves at the navigable boundary.
    if(coastal){
      // The survey strip may cross a sloping shelf. Keep the lowest ring
      // embedded and round off the occasional high tip on its downhill side.
      const limit=floor(x,y)+(canyon?3.72:outer?2.82:1.62);
      if(z>limit)z=limit+.18*(1-Math.exp((limit-z)/.18));
    }else{
      const mid=channel(y),d=abs(x-mid);
      if(d<2.04)x=mid+Math.sign(x-mid)*(1.69+.35*Math.exp((d-2.04)/.35));
      flex=min(flex,max(0,abs(x-mid)-1.65)*.8);
    }
    if(z>-.55)z=-.16-.39*Math.exp((-z-.55)/.39);
    pos.push(x,y,z);
    // Warm corallite tips are still filtered by the shared water shader.
    const warm=coastal&&type>0;
    tint.push(min(255,(warm?379:255)*c.r*light),min(255,(warm?290:255)*c.g*light),min(255,(warm?271:255)*c.b*light));
    kind.push(type,min(255,Math.round(flex*1024)));
  }
  function join(n){
    const start=pos.length/3-n;
    for(let i=0;i<n;i++){
      const a=start+i,b=start+(i+1)%n;
      idx.push(a-n,b-n,b,a-n,b,a);
    }
  }
  // Swept, tapering sections; each cross-section is normal to its axis.
  function stalk(x,y,z,dx,dy,dz,w,c,tip,flex=0,bend=0,light=1){
    const m=hypot(dx,dy),L=hypot(dx,dy,dz)||1;
    const ux=m?dx/m:1,uy=m?dy/m:0,uz=dz/L,q=m/L;
    const fine=detail&&abs(x-channel(y))<4.28;
    const n=fine?5:4,steps=fine?4:3;
    for(let j=0;j<=steps;j++){
      if(j===steps){
        cap(n,x+dx,y+dy,z+dz,tip,light*1.09,flex?3:1,flex);
        break;
      }
      const t=j===steps-1?max(.79,1-.48*w/L):j/(steps-1);
      const r=w*(j===steps-1?.45:1-.41*t),b=bend*t*(1-t)*4;
      const color=j>=steps-1?tip:c;
      for(let i=0;i<n;i++){
        const a=tau*i/n,U=r*cos(a),V=r*sin(a);
        vertex(x+dx*t-uy*U-uz*ux*V,y+dy*t+ux*U-uz*uy*V,z+dz*t+q*V+b,
          color,light*(.52+.57*t),flex?3:1,flex*t*t);
      }
      if(j)join(n);
    }
  }
  function boulder(x,y,z,rx,ry,h,c,type=0,foot=null){
    const n=detail?15:10,layers=detail?7:5,phi=angle(),spin=angle(),pitch=range(-.18,.18);
    for(let j=0;j<=layers;j++){
      const t=j/layers,a=t*2.5-.93,r=cos(a),height=sin(a);
      for(let i=0;i<n;i++){
        const u=i*tau/n;
        const erosion=type===0?.092*cos(6*u+phi+4*a)+.064*sin(11*a+spin):0;
        const out=(foot===true&&j===0?.9:r)*(1+.12*sin(3*u+phi)+.08*sin(5*u+spin)+range(-.085,.085)+erosion);
        const v=height+r*(pitch*cos(u)+.09*sin(4*u+spin)+range(-.098,.098)-.55*erosion);
        const light=(.12+.84*max(.01,(v+.67)/1.67))*range(.72,1.22)*(1+2.8*erosion);
        let X=x+rx*(out*cos(u)+.08*v),Y=y+ry*out*sin(u),Z=z+h*v;
        // On steep channel banks the downhill lip may be a metre above
        // the sand. Embed the lowest ring all the way around the contour.
        if(foot&&j===0){
          if(foot===true)Z=min(Z,floor(X,Y)-.26);
          else{
            // Key the lower ring of overhangs into the parent outcrop.
            X+=.31*(foot.x-x);Y+=.31*(foot.y-y);
            Z=min(Z,z+.58*(foot.z-z));
          }
        }
        vertex(X,Y,Z,c,light,type);
      }
      if(j)join(n);
    }
  }
  function table(x,y,z,s,c){
    const n=detail?31:15,lean=angle(),phi=angle(),f=range(.68,1),rise=range(.18,.42);
    const rim=c.clone().lerp(pale,.42);
    // Stalk, tapered underside, pale growing lip, then shallow upper bowl.
    const profile=[[.12,-.38,.26],[.16,rise*.62,.49],[.76,rise-.022,.51],[.995,rise+.034,.78],
      [1,rise+.07,1],[.937,rise+.068,1.04],[.54,rise+.023,.95],[.004,rise+.013,.85]];
    for(let j=0;j<profile.length;j++){
      const [R,H,k]=profile[j];
      for(let i=0;i<n;i++){
        const a=i*tau/n,u=R*(1+.072*sin(3*a+phi)+.047*cos(6*a+lean)+.036*sin(10*a+phi));
        const h=H+R*(.154*cos(a-lean)+.047*sin(4*a+phi)+.023*sin(9*a+lean));
        vertex(x+s*u*cos(a),y+s*f*u*sin(a),z+s*h,j===4?rim:c,k*range(.85,1.11),1);
      }
      if(j)join(n);
    }
  }
  // A pale lateral bud with a flared base. Two rings suffice on the tiny
  // secondary branches, which are only a few millimetres across.
  function sprig(x,y,z,a,h,r,c,tip){
    const dx=cos(a)*h*.61,dy=sin(a)*h*.61;
    for(let j=0;j<2;j++){
      const w=r*(j?.53:1.08);
      for(let i=0;i<4;i++){
        const b=a+i*PI*.5;
        vertex(x+dx*j*.84+w*cos(b),y+dy*j*.84+w*sin(b),
          z+h*j*.82-.41*w*cos(b-a),j?tip:c,j?1.06:.63,1);
      }
    }
    join(4);
    cap(4,x+dx,y+dy,z+h,tip,1.13,1);
  }
  function thicket(x,y,z,s,c,fleshy){
    const n=detail?Math.round(range(8,14)):6,phi=angle(),curl=range(-.15,.18);
    const tip=c.clone().lerp(pale,fleshy?.16:.42);
    for(let i=0;i<n;i++){
      const a=phi+i*2.4+range(-.23,.23),r=s*sqrt((i+.3)/n)*range(.52,.96);
      const X=r*cos(a),Y=r*sin(a),H=s*(range(.63,1.08)-.27*r/s);
      const w=s*range(.049,.089)*(fleshy?1.49:1);
      const X0=x+X*.36,Y0=y+Y*.36;
      stalk(X0,Y0,z-s*.18,X*.64+curl*s,Y*.64,H+s*.18,w,c,tip,fleshy?.09*s:0,.07*s);
      if(fleshy)continue;
      const forks=detail?2+Number(rand()>.4):1;
      for(let j=0;j<forks;j++){
        const t=(j+.37)/forks,b=a+j*2.25+range(-.7,.7);
        const arm=range(.16,.35)*s;
        const ax=X0+(.64*X+curl*s)*t,ay=Y0+.64*Y*t,az=z-s*.18+(H+s*.18)*t+.28*s*t*(1-t);
        const u=arm*cos(b),v=arm*sin(b),h=range(.25,.48)*s;
        stalk(ax,ay,az,u,v,h,w*.66,c,tip);
        if(detail||abs(x-channel(y))<4.3){
          const k=.44+.16*sin(b*6);
          sprig(ax+k*u,ay+k*v,az+k*h,b+1.71,s*.23,w*.38,c,tip);
          if(j===0)sprig(ax+.74*u,ay+.74*v,az+.74*h,b-1.29,s*.17,w*.29,c,tip);
        }
      }
    }
  }
  function sponge(x,y,z,s,c){
    const n=detail?10:7,count=detail?7:4,offset=angle();
    const rim=c.clone().lerp(pale,.23);
    for(let j=0;j<count;j++){
      const a=j*2.4+offset,d=s*.45*sqrt(j/count),r=s*range(.104,.19);
      const dx=d*cos(a),dy=d*sin(a),h=s*range(.51,1.25);
      const rows=[[-.2,.9,c,.27],[.48,1,c,.81],[.94,1.08,c,.93],[1,1.06,rim,1.15],[1,.72,rim,.93],[.84,.68,c,.28],[.43,.01,shade,.38]];
      for(let k=0;k<rows.length;k++){
        const [t,R,col,v]=rows[k];
        for(let i=0;i<n;i++){
          const u=tau*i/n,w=r*R*(1+.09*sin(3*u+a));
          vertex(x+dx*(1+t*.46)+w*cos(u),y+dy*(1+t*.46)+w*sin(u),z+t*h+.15*w*cos(u+a),col,v,1);
        }
        if(k)join(n);
      }
    }
  }
  function seaFan(x,y,z,s,facing){
    // Curved veins branch outwards in a bowed plane; sparse cross-links
    // form the meshes of a gorgonian rather than a solid sheet.
    const c=pick(fans),a=facing??range(-1.2,1.2),A=cos(a),B=sin(a),phase=angle(),width=range(.7,1.1);
    const n=detail?17:10,h=detail?8:6;
    function line(p,q,w){
      const [u,v,m]=p,[U,V,M]=q;
      const dx=U-u,dy=V-v,l=hypot(dx,dy)||1;
      for(let j=0;j<2;j++){
        const X=j?U:u,Z=j?V:v,Y=j?M:m;
        const k=w*s*(1.19-Z*.72);
        for(let i=0;i<3;i++){
          const b=tau*i/3,du=-k*cos(b)*dy/l,dz=k*cos(b)*dx/l,dv=k*sin(b);
          vertex(x+(X*s+du)*A-(Y*s+dv)*B,y+(X*s+du)*B+(Y*s+dv)*A,z+s*Z+dz,c,.6+.52*Z,3,s*.085*Z*Z);
        }
        if(j)join(3);
      }
    }
    let previous;
    for(let i=0;i<n;i++){
      const theta=((i+.35)/n-.5)*2.71;
      const points=[[0,-.21,0]],len=range(.79,1.13);
      for(let j=1;j<=h;j++){
        const t=j/h,u=t*width*sin(theta)*(.72+.18*t)+range(-.03,.03)*t;
        const v=t*(.4+.74*cos(theta))*len;
        const p=[u,v,.18*sin(3*u+phase)*v+.12*u*u];
        const last=points[j-1];
        line(last,p,j===1?.037:range(.012,.019));
        if(i&&j>1&&rand()<.62)line(last,previous[j],.009);
        if(detail&&j>3&&rand()<.82)line(p,[u+range(-.084,.084),v+range(.04,.12),p[2]+.015],.009);
        points.push(p);
      }
      previous=points;
    }
  }
  function cap(n,x,y,z,c,light,type,flex=0){
    const end=pos.length/3;
    vertex(x,y,z,c,light,type,flex);
    for(let k=0;k<n;k++)idx.push(end-n+k,end-n+(k+1)%n,end);
  }
  // Sweep a round cross-section perpendicular to the curved centreline.
  // A hemispherical cap follows the last tangent, including drooping tips.
  function tentacle(x,y,z,s,a,f,body,end,focus){
    const A=cos(a),B=sin(a),root=.04+.46*f;
    const reach=(.12+.56*f)*range(.78,1.13),rise=.57-.47*f+range(-.112,.071);
    const bow=.41+.59*f+range(-.19,.18),lean=range(-.14,.14),phase=angle();
    const w=s*range(.023,.038),flex=s*range(.099,.189);
    const n=coastal?(low?4:6):focus?8:low?5:6,steps=coastal?(low?4:6):focus?11:low?6:8;
    const code=4+Math.floor(phase*38),pigment=range(.71,1.04);
    const tip=w*range(.61,.94);
    for(let j=0;j<=steps+2;j++){
      const t=min(1,j/steps),p=phase+5.9*t;
      const along=root+reach*t*t*(2-t),across=lean*t+.04*t*sin(p);
      const lift=.186-.104*f*f+rise*t+bow*t*(1-t);
      const da=reach*t*(4-3*t),db=lean+.04*sin(p)+.236*t*cos(p),dz=rise+bow*(1-2*t);
      const m=hypot(da,dz),length=hypot(m,db);
      const X=x+s*(A*along-B*across),Y=y+s*(B*along+A*across),Z=z+s*lift;
      const k=max(0,j-steps),offset=tip*sin(k*PI/4)/length;
      const swell=max(0,(t-.76)/.24);
      const r=(w*(1-.55*t)*(1-swell)+tip*swell)*cos(k*PI/4);
      const pigmentAt=body.clone().lerp(end,swell*.72+k*.13);
      const light=pigment*(.32+.83*sqrt(t));
      const flow=flex*t*t*(2-t);
      if(k===2){
        cap(n,X+(da*A-db*B)*offset,Y+(da*B+db*A)*offset,Z+dz*offset,end,light,code,flow);
        break;
      }
      for(let i=0;i<n;i++){
        const b=tau*i/n,u=r*cos(b),v=r*sin(b);
        const radial=da*offset+dz*u/m-da*db*v/(length*m);
        const lateral=db*offset+m*v/length;
        const vertical=dz*offset-da*u/m-dz*db*v/(length*m);
        vertex(X+A*radial-B*lateral,Y+B*radial+A*lateral,Z+vertical,pigmentAt,light,code,flow);
      }
      if(j)join(n);
    }
  }
  function anemone(x,y,z,s,index,extra){
    const base=rgb(0x476146),body=rgb([0x89b273,0xc08a95,0xdb9551,0x82b984,0xb1b369][index]);
    const end=body.clone().lerp(index===0?lime:pale,.76);
    boulder(x,y,z,.64*s,.54*s,.31*s,base,3);
    const focus=!coastal&&index===3,n=coastal?(low?33:65):focus?(low?124:178):low?76:125;
    const main=idx;
    for(let i=0;i<n;i++){
      const a=i*2.4+range(-.13,.13),r=sqrt((i+.4)/n);
      // Keep a spiral of full-length tentacles in the distant silhouette.
      if(extra)idx=i%(canyon?5:3)?extra:main;
      tentacle(x,y,z,s,a,r,body,end,focus);
    }
    idx=main;
    anchors.push({x,y,z:z+.73*s});
    if(coastal)return;
    // A fringe of juvenile colonies around the host, with open water above
    // the tentacles. Keep this finer distribution separate from the ridge.
    const saved=seed;
    for(let j=0;j<(low?6:13);j++){
      const a=tau*j/(low?6:13)+range(-.17,.17),u=cos(a),v=sin(a);
      const X=x+.63*u,Y=y+.61*v,Z=z-range(.24,.43);
      const w=range(.13,.24);
      boulder(X,Y,Z,w,w*1.3,w,pick(algal),0,{x,y,z:z-.53});
      if(j%3===0)table(X,Y,Z+w*.56,w*1.35,pick(plates));
      else thicket(X,Y,Z+w*.76,w,pick(soft),true);
    }
    seed=saved;
  }
  const channel=y=>2.6*sin(y*.105);
  // Permanently rooted anemones are also the home coordinates used by the
  // clownfish. Their placement is independent of density and random seeds.
  const homes=coastal?[]:[.5,7,14,24,35].map((y,i)=>{
    const side=i%2?1:-1,x=channel(y)+side*2.48;
    return {x,y,z:floor(x,y),side,i};
  });
  function colony(which,x,y,z,s){
    switch(which){
      case 0:table(x,y,z,s*1.3,pick(plates));break;
      case 1:thicket(x,y,z,s,pick(fingers),false);break;
      case 2:boulder(x,y,z,s,s*.88,s*range(.51,.87),pick(domes),2);break;
      case 3:seaFan(x,y,z,s*1.56);break;
      case 4:sponge(x,y,z,s,pick(tubes));break;
      case 5:thicket(x,y,z,s,pick(soft),true);break;
      case 6:{
        const c=pick(plates),a=angle();
        for(let j=0;j<3;j++)
          table(x+s*.28*j*cos(a),y+s*.28*j*sin(a),z+s*.16*j,s*(1.21-.12*j),c);
        break;
      }
    }
  }
  function head(x,y,r,near,extra){
    const rx=r*range(.8,1.1),ry=r*range(.83,1.34);
    const ground=floor(x,y);
    if(ground>-.96)return;
    const z=ground-.055,h=min(-ground*.57,r*range(.58,1.22));
    const hue=pick(limestone),skin=pick(algal),parent={x,y,z};
    boulder(x,y,z,rx,ry,h,hue,0,true);
    // A common substrate and a dominant species give each colony its own
    // patch of colour, with secondary growth occupying the exposed sides.
    const major=pick([0,0,1,1,2,2,5,6]),phase=angle();
    const count=near?(low?5:8):(low?4:6);
    for(let j=0;j<count;j++){
      const a=j*2.4+phase,d=sqrt((j+.28)/count)*.94;
      const X=x+rx*d*cos(a),Y=y+ry*d*sin(a);
      if(abs(X-channel(Y))<1.99)continue;
      const Z=z+h*sqrt(1-d*d)-.08*r;
      const s=min(-Z*.46,range(.26,.51)*r,near?.69:.91);
      if(s<.12||homes.some(p=>abs(X-p.x)<.79&&abs(Y-p.y)<.83))continue;
      const shape=j===0||rand()<.33?major:pick([0,0,1,1,2,2,3,4,5,6]);
      if(d>.53)boulder(X,Y,Z-s*.22,s*.63,s*.59,s*.55,hue,0,parent);
      if(j>count*.5){
        const before=idx;idx=extra;
        colony(shape,X,Y,Z,s);
        idx=before;
      }else colony(shape,X,Y,Z,s);
    }
    const stones=near?(low?6:11):5;
    for(let i=0;i<stones;i++){
      const a=angle(),d=range(.6,1.16),X=x+rx*d*cos(a),Y=y+ry*d*sin(a);
      if(abs(X-channel(Y))<1.76)continue;
      const s=range(.16,.43)*r;
      const top=d<.92?z+h*sqrt(1-d*d)-.14*r:floor(X,Y);
      boulder(X,Y,top,s,s*range(.66,1.4),s*range(.51,1.03),rand()<.62?skin:hue,0,d>=.92?true:parent);
    }
    if(!near||abs(x-channel(y))>4.6)return;
    // Lateral scrolls and dense cauliflower-like knobs encrust the shaded
    // channel wall below the large, sun-facing colonies.
    const side=Math.sign(channel(y)-x);
    const before=idx;idx=extra;
    for(let i=0;i<(low?5:10);i++){
      const a=range(-1.16,1.16),t=range(.12,.78),d=sqrt(1-t*t)*.92;
      const X=x+side*rx*cos(a)*d,Y=y+ry*sin(a)*d,Z=z+h*t;
      const width=abs(X-channel(Y))-1.49;
      if(width<.15||homes.some(p=>hypot(X-p.x,Y-p.y)<.68))continue;
      const s=min(width,r*range(.16,.37));
      if(rand()<.34){
        const c=pick(plates);
        for(let k=0;k<3;k++)table(X+side*k*.08*s,Y+k*.19*s,Z+k*.23*s,s*(1-.14*k),c);
      }else{
        const c=pick(fingers),tip=c.clone().lerp(pale,.4);
        boulder(X,Y,Z,s*.99,s*.86,s*.54,pick(algal),0,parent);
        for(let k=0;k<(low?7:17);k++){
          const dir=k*2.4,rad=s*range(.16,.87),u=cos(dir)*rad,v=sin(dir)*rad;
          stalk(X+.65*u,Y+.65*v,Z,.42*u+side*.21*s,.42*v,
            s*range(.71,1.12)-.25*rad,s*range(.09,.21),c,tip,0,.09*s);
        }
      }
    }
    idx=before;
  }
  // Chipped limestone and low branching clumps collect in pockets of sand.
  // Their small footprints follow the local slope independently of the bank.
  function fragment(x,y,w,c){
    const z=floor(x,y),a=angle(),v=range(.57,.92)*w,h=w*range(.27,.77);
    const n=6;
    for(let j=0;j<2;j++){
      for(let i=0;i<n;i++){
        const b=tau*i/n,U=cos(b)*w*range(.68,1.12),V=sin(b)*v*range(.65,1.08);
        const X=x+U*cos(a)-V*sin(a),Y=y+U*sin(a)+V*cos(a);
        vertex(X,Y,j?z+h*range(.34,.88):min(z-w*.54,floor(X,Y)-.08),c,j?range(.56,.96):.25,0);
      }
    }
    join(n);
    cap(n,x+.22*w*cos(a),y+.22*w*sin(a),z+h,c,1.04,0);
    return z+h;
  }
  function rubble(side,start,end){
    const n=low?10:17;
    for(let i=0;i<n;i++){
      const y=start+(i+rand())*(end-start)/n;
      if(y>45&&rand()<(y-45)*.047)continue;
      const x=channel(y)+side*range(1.77,2.75),s=range(.056,.27);
      const hue=pick(algal),height=fragment(x,y,s,hue);
      const pieces=low?4:8;
      for(let j=0;j<pieces;j++){
        const a=angle(),r=s*range(.67,2.38);
        const X=x+r*cos(a),Y=y+r*sin(a);
        if(abs(X-channel(Y))<1.7)continue;
        fragment(X,Y,s*range(.15,.63),j%3?hue:pick(plates));
      }
      if(s>.148&&rand()<.72){
        const c=pick(fingers),tip=c.clone().lerp(pale,.53),count=low?8:14;
        for(let j=0;j<count;j++){
          const a=angle(),u=cos(a),v=sin(a),d=range(.16,.83)*s;
          const X=x+d*u*.61,Y=y+d*v*.61,Z=height-.38*s;
          const h=s*range(.78,1.87)-.34*d,w=s*range(.052,.105);
          stalk(X,Y,Z,u*d,v*d,h,w,c,tip,0,.07*s);
          for(let k=0;k<3;k++){
            const t=.3+k*.24;
            sprig(X+u*d*t,Y+v*d*t,Z+t*h+.28*s*t*(1-t),a+2.36*k,s*range(.25,.54),w*.62,c,tip);
          }
        }
      }
    }
  }
  // Low branching coral on the edge of the sand. Branches fan upward from
  // the same central mound before splitting into smaller terminal forks.
  function antlers(x,y,s,extra,base=floor(x,y)){
    const h=s*.46,c=pick(fingers),ivory=c.clone().lerp(pale,.61);
    const n=coastal?(low?6:11):low?12:17,phase=angle();
    const main=idx;
    boulder(x,y,base,s*.8,s*.74,h,pick(limestone),0,true);
    for(let i=0;i<n;i++){
      const a=i*2.4+phase,u=cos(a),v=sin(a),d=s*sqrt((i+.42)/n),w=s*range(.031,.062);
      const X=x+.39*d*u,Y=y+.39*d*v,Z=base+.24*s;
      const length=s*range(.68,1.15)-d*.32;
      const dx=u*d*.57,dy=v*d*.57;
      stalk(X,Y,Z,dx,dy,length,w,c,ivory);
      for(let j=0;j<3;j++){
        if(extra)idx=canyon&&j===1?main:extra;
        const t=.33+j*.24,b=a+2.38*j+range(-.28,.28);
        const U=X+t*dx,V=Y+t*dy,W=Z+t*length;
        const r=s*range(.16,.38),p=r*cos(b),q=r*sin(b),l=s*range(.24,.45);
        stalk(U,V,W,p,q,l,w*.64,c,ivory);
        sprig(U+p*.54,V+q*.54,W+l*.54,b+2.4,s*.21,w*.39,c,ivory);
        if(!low)sprig(U+p*.77,V+q*.77,W+l*.77,b-1.32,s*.16,w*.36,c,ivory);
      }
      idx=main;
    }
  }
  function fringe(side,start,end){
    const saved=seed;
    seed=(start*120+side*863+12289)>>>0;
    rubble(side,start,end);
    for(const p of homes){
      if(p.side!==side||p.y<start||p.y>=end)continue;
      // Leave the host disc and the two clownfish orbits unobstructed.
      for(const [dx,dy,size] of [[.97,1.04,.56],[1.48,.28,.47],[.11,1.27,.34],[1,-.93,.42]]){
        antlers(p.x+dx*side,p.y+dy,size);
      }
      const X=p.x+side*1.66,Y=p.y+1.71;
      seaFan(X,Y,floor(X,Y)+.02,.95);
    }
    for(let k=0;k<4;k++){
      const y=start+(end-start)*(k+rand())*.25;
      if(y>45||homes.some(p=>p.side===side&&abs(p.y-y)<1.4))continue;
      const x=channel(y)+side*range(1.98,2.41);
      antlers(x,y,range(.18,.42));
    }
    // Broken coral banks follow the irregular boundary of the white sand.
    // Leave gaps along the edge and keep all loose chips below ankle height.
    const drifts=low?5:8;
    for(let j=0;j<drifts;j++){
      const y=start+(j+rand())*(end-start)/drifts;
      if(y>46||rand()<.24)continue;
      const d=range(1.75,2.04);
      for(let i=0;i<(low?7:13);i++){
        const Y=y+range(-.47,.47),X=channel(Y)+side*(d+range(-.11,.37));
        fragment(X,Y,range(.035,.16),rand()<.4?pick(plates):pick(algal));
      }
    }
    seed=saved;
  }
  // A continuous windward ridge and a lower, sheltered shoulder. Mirror
  // the high end and vary the two summits independently from bank to bank.
  function* outerPatch(){
    pos=[];tint=[];kind=[];idx=[];
    // The two banks use arithmetic seed sequences. Break up their otherwise
    // correlated first samples before choosing a summit or gully position.
    if(canyon){
      seed=Math.imul(seed^(seed>>>13),0x45d9f3b)>>>0;
      seed^=seed>>>16;
    }
    const main=idx,extra=[],phase=angle(),sign=rand()<.5?-1:1;
    const ax=canyon?range(-1.75,-.87):range(-.89,-.39);
    const ay=sign*(canyon?range(.19,2.28):range(.59,1.13));
    const bx=canyon?range(-.79,.89):range(.17,.79);
    const by=-sign*(canyon?range(1.14,2.64):range(1.51,2.05));
    const rock=pick(limestone),crust=pick(algal),shelf=pick(plates);
    const half=canyon?4.84:4.58;
    const nx=low?14:20,ny=low?18:26,dx=6.88/nx,dy=2*half/ny;
    // On the canyon walls -X is the seaward back of the reef. A winding
    // scarp and a diagonal gully divide each high wall into unequal spurs.
    const cut=canyon?range(-3.78,3.78):0,depth=canyon?range(.26,.62):0;
    const lean=canyon?range(-.67,.67):0,tilt=canyon?angle():0,level=canyon?range(.76,1.01):1;
    const smooth=T.MathUtils.smoothstep;
    function escarpment(x,y,crest,flank,wear){
      const across=x+.48*sin(.87*y+tilt)+.29*cos(1.74*y-phase);
      const wall=1-smooth(across,-1.46,2.15),apron=1-smooth(across,1.45,3.25);
      const cleft=Math.exp(-1.24*(y-lean*x-cut)**2);
      const lip=3.7+.55*cos(x*1.9+tilt)+.26*sin(3.6*x-phase);
      const ends=1-(.31+.62*smooth(x,-.9,2.04))*smooth(abs(y),lip-.36,4.78);
      const ledge=.33*sin(1.28*y+tilt)+.16*cos(3.35*y+phase+1.8*x);
      const relief=1.78*wall+1.23*apron+.44*crest+.53*flank+ledge+wear;
      return level*smooth(x,-3.44,-2.73)*ends*(1-depth*cleft)*max(0,relief);
    }
    // The entire outer ring is below the sand. No vertical walls or open
    // bottom edges appear when neighbouring banks sit on different slopes.
    for(let j=0;j<=ny;j++){
      if(j%7===0)yield;
      for(let i=0;i<=nx;i++){
        const x=i*dx-3.44,y=j*dy-half,k=j*(nx+1)+i;
        const u=(x+.25*sin(1.6*y+phase))/3.14,v=(y+.25*cos(1.3*x-phase))/4.37;
        const rim=pow(max(0,1-u*u-v*v),.68);
        const crest=Math.exp(-.59*(x-ax)**2-.30*(y-ay)**2);
        const flank=Math.exp(-.47*(x-bx)**2-.43*(y-by)**2);
        const shelfWear=.13*sin(4.2*x+1.3*y+phase)*cos(2.6*y)+range(-.088,.088);
        const rise=canyon?escarpment(x,y,crest,flank,shelfWear):rim*(.81+1.26*crest+1.02*flank+shelfWear);
        const z=floor(x,y)+(i&&i<nx&&j&&j<ny?rise:0)-.24;
        const pigment=rock.clone().lerp(crust,.5+.38*sin(3*u+4*v+phase));
        vertex(x,y,z,pigment,.36+.28*rise+.52*shelfWear);
        if(i&&j)idx.push(k-nx-2,k-nx-1,k-1,k-1,k-nx-1,k);
      }
    }
    // Use the actual triangles, including their erosion, to seat every
    // colony. The lower ring of each supporting rock reaches the local bed.
    function bed(x,y){
      const u=(x+3.44)/dx,v=(y+half)/dy,i=Math.floor(u),j=Math.floor(v);
      const a=u-i,b=v-j,k=3*(i+j*(nx+1))+2,row=3*(nx+1);
      return max(floor(x,y),a+b<=1
        ?pos[k]*(1-a-b)+pos[k+3]*a+pos[k+row]*b
        :pos[k+3+row]*(a+b-1)+pos[k+3]*(1-b)+pos[k+row]*(1-a));
    }
    function seat(x,y,r,h){
      const z=bed(x,y);
      boulder(x,y,z,r,r*range(.84,1.17),h,pick([rock,crust]),0,true);
      return z+.83*h;
    }
    // Pale elkhorn on the exposed summit. The fan below faces the channel,
    // leaving a clear band of water over the anemone on the near terrace.
    detail=!low;
    const base=max(floor(ax,ay)+(canyon?1.96:1.59),bed(ax,ay)-.25);
    boulder(ax,ay,base-.69,1.19,1.09,.91,rock,0,true);
    antlers(ax,ay,range(.93,1.01),extra,base);
    yield;
    const fanZ=seat(bx,by,.92,.53);
    seaFan(bx,by,fanZ,canyon?range(.76,1.05):1.09,PI*.5+range(-.49,.49));
    yield;
    const hx=range(1.53,1.69),hy=range(-.16,.16);
    const host=seat(hx,hy,.86,.63);
    anemone(hx,hy,host,.65,Math.floor(rand()*5),extra);
    yield;
    // Moving a summit along the canyon can bring it under a shelf. Reserve
    // the mature crowns before placing the smaller secondary colonies.
    const crowns=[[ax,ay,.68],[bx,by,.52],[hx,hy,.54]];
    function crowded(x,y,r){
      return canyon&&crowns.some(([u,v,w])=>hypot(x-u,y-v)<r+w);
    }
    // Overlapping shelves face out from the rock, retreating up the slope
    // so each upper plate exposes a strip of pale growing edge beneath it.
    detail=false;
    if(canyon)for(const side of [-1,1]){
      const x=range(-2.05,-.78),y=side*range(3.74,3.99);
      crowns.push([x,y,.41]);
      const h=range(.46,.97),z=bed(x,y);
      boulder(x,y,z,1.03,.55,h,rock,0,true);
      const top=z+h*.77;
      if(side===sign)thicket(x,y,top,.57,pick(fingers),false);
      else sponge(x,y,top,.53,pick(tubes));
      yield;
    }
    for(const [x,y,r] of [[-1.79,sign*.19,.81],[1.07,sign*1.96,.88],
        [-.97,-sign*2.34,.83],[-.48,sign*2.86,.69]]){
      const X=x+range(-.16,.16),Y=y+range(-.19,.19);
      if(crowded(X,Y,.48))continue;
      if(canyon)crowns.push([X,Y,.51]);
      const z=seat(X,Y,r,.79*r),a=Math.atan2(Y,X)+range(-.26,.26);
      if(canyon&&rand()<.31){
        boulder(X,Y,z,.91*r,.79*r,.51*r,pick(domes),2,{x:X,y:Y,z:z-.62*r});
        yield;
        continue;
      }
      const color=rand()<.64?shelf:pick(plates);
      for(let j=0;j<3;j++){
        const d=(.55-.19*j)*r;
        if(j===1)idx=extra;
        table(X+d*cos(a),Y+d*sin(a),z+r*(.21*j-.39),r*(1.11-.14*j),color);
        idx=main;
      }
      yield;
    }
    // Colonies change with exposure. Branching corals grow in groups along
    // the bright lip, with sponges and softer fingers in the lower pockets.
    const n=low?12:16;
    for(let i=0;i<n;i++){
      if(i%3===0)yield;
      const a=phase+tau*(i+range(-.18,.18))/n;
      const x=range(2.12,2.38)*cos(a),y=range(3.07,3.49)*sin(a);
      if(hypot(x-hx,y-hy)<1.18||crowded(x,y,.26))continue;
      const s=range(.36,.59),z=seat(x,y,1.06*s,.74*s);
      idx=canyon&&i%8===1?main:extra;
      const exposed=sign*y>0;
      if(i%4===0)antlers(x,y,s,null,z-.34*s);
      else if(i%4===1)sponge(x,y,z,s,pick(tubes));
      else if(i%4===2)thicket(x,y,z,s,pick(exposed?fingers:soft),!exposed);
      else boulder(x,y,z,s,s*.89,.71*s,pick(domes),2,{x,y,z:z-.78*s});
      idx=main;
    }
    // Dense patches in the two saddles, tied into the same limestone.
    for(const [x,y] of [[-.97,-sign*.95],[.69,sign*.92],[-1.68,sign*1.58]]){
      yield;
      if(crowded(x,y,.31))continue;
      const z=seat(x,y,.71,.43);
      detail=!low;idx=extra;
      thicket(x,y,z,.65,pick(fingers),false);
      detail=false;idx=main;
    }
    yield;
    idx=extra;
    // Low, spreading growth catches the light on the downslope lips. Keep
    // the same pigment within each clutch rather than alternating species.
    const buds=pick(soft),cups=pick(tubes),brain=pick(domes);
    for(const side of [-1,1]){
      for(let j=0;j<3;j++){
        const x=hx+.64-.28*j,y=hy+side*(.47+.22*j),r=.37-.045*j;
        const z=seat(x,y,.96*r,.61*r);
        if(!j)table(x,y,z,1.21*r,shelf);
        else thicket(x,y,z,r,buds,true);
      }
      const x=bx+.68,y=by+side*.48;
      const z=seat(x,y,.41,.34);
      if(side===sign)sponge(x,y,z,.45,cups);
      else thicket(x,y,z,.41,buds,true);
      const toe=range(2.53,2.76),offset=side*range(.39,1.17);
      for(let j=0;j<3;j++){
        const a=phase+side*j*2.4,u=toe+.19*j*cos(a),v=offset+.24*j*sin(a);
        const r=range(.33,.46)*(1-.22*j);
        boulder(u,v,bed(u,v)-.06,r,r*1.19,r*.78,brain,2,true);
      }
      yield;
    }
    for(let i=0;i<(low?10:17);i++){
      const a=phase+i*2.4,x=3.08*cos(a),y=4.19*sin(a);
      const w=range(.17,.32);
      boulder(x,y,floor(x,y),w,w,w*.83,crust,0,true);
      for(let j=0;j<(low?3:6);j++){
        const u=angle(),r=range(.16,.39);
        fragment(x+r*cos(u),y+r*sin(u),range(.04,.14),j%3?rock:crust);
      }
    }
    idx=main;
    yield;
    bake(1,0,false,extra);
  }
  // One local outcrop per station, viewed from +X. The host sits on a
  // separate spur so both clownfish have clear water around their orbits.
  function* coastalPatch(){
    if(outer)return yield* outerPatch();
    pos=[];tint=[];kind=[];idx=[];
    const extra=[],phase=angle(),first=Math.floor(rand()*7);
    const host=floor(1.2,0);
    detail=!low;
    boulder(1.2,0,host,.63,.69,.57,pick(algal),0,true);
    anemone(1.2,0,host+.49,.53,Math.floor(rand()*5),extra);
    for(let i=0;i<7;i++){
      yield;
      const edge=i===0||i===6;
      const x=-.46+.27*sin(phase+i*1.57)+range(-.09,.09);
      const y=(i-3)*1.37+range(-.10,.10),z=floor(x,y)-.04;
      const rx=range(.67,.90),ry=edge?.68:range(.78,.99),h=range(.57,.96);
      const parent={x,y,z};
      detail=!low;
      boulder(x,y,z,rx,ry,h,pick(limestone),0,true);
      for(let j=0;j<(low?3:4);j++){
        const a=phase+i*1.3+j*2.4,d=j?range(.58,.81):.08;
        const X=x+rx*d*cos(a),Y=y+ry*d*sin(a);
        if(hypot(X-1.2,Y)<1.08)continue;
        const Z=z+h*sqrt(1-d*d)-.045,s=j?range(.21,.34):range(.39,.51);
        const shape=j?pick([0,1,2,4,5,6]):(first+i*3)%7;
        detail=!low&&!j;
        const main=idx;
        if(j){
          idx=extra;
          boulder(X,Y,Z-.16*s,s*.74,s*.69,s*.55,pick(algal),0,parent);
        }
        colony(shape,X,Y,Z,s);
        idx=main;
      }
    }
    detail=false;
    for(const sign of [-1,1]){
      antlers(range(.91,1.29),sign*range(1.39,1.84),range(.39,.53),extra);
      const x=range(.75,1.16),y=sign*range(2.94,3.77);
      seaFan(x,y,floor(x,y)+.035,range(.57,.79));
    }
    const main=idx;idx=extra;
    for(let i=0;i<(low?8:16);i++){
      const x=(i%2?1:-1)*range(1.32,1.63),y=range(-4.87,4.87);
      if(hypot(x-1.2,y)<.85)continue;
      fragment(x,y,range(.13,.25),pick(algal));
      for(let j=0;j<(low?4:7);j++){
        const a=angle(),r=range(.14,.37);
        fragment(x+r*cos(a),y+r*sin(a),range(.034,.12),pick(limestone));
      }
    }
    idx=main;
    // Tiered plate corals grow up the back of the bank. Keep the silhouettes
    // in the core range, with the fine branching tips reserved for close views.
    for(let i=0;i<5;i++){
      yield;
      const x=range(-1.30,-.99),y=(i-2)*1.81+range(-.24,.24);
      const base=floor(x,y)-.09,h=range(.87,1.22);
      boulder(x,y,base,.62,.94,h,pick(limestone),0,true);
      const color=pick(plates);
      for(let j=0;j<(low?2:3);j++){
        const u=x+.43-.135*j,v=y+sin(phase+i+j*2.2)*.17;
        table(u,v,base+h*(.60+j*.18),.57-j*.057,color);
      }
      if(i%2===0)thicket(x,y,base+.91*h,.52,pick(fingers),false);
      else sponge(x,y,base+h*.91,.53,pick(tubes));
      if(low)continue;
      idx=extra;
      thicket(x+.17,y-.46,base+.63*h,.42,pick(soft),true);
      idx=main;
    }
    yield;
    bake(1,0,true,extra);
  }
  // Indexed meshes by strip, with secondary colonies in a contiguous
  // tail so distant patches can drop fine branches without a second draw.
  function tile(side,row,near){
    const start=-7+row*7.7,end=min(62,start+7.7);
    pos=[];tint=[];kind=[];idx=[];let extra=[];
    detail=near&&!low;
    if(near)for(const p of homes){
      if(p.side!==side||p.y<start||p.y>=end)continue;
      boulder(p.x,p.y,p.z,.72,.74,.59,pick(algal),0,true);
      anemone(p.x,p.y,p.z+.53,.54,p.i);
    }
    const cols=near?[3.02,5.28]:[8.32,12.54];
    for(const [lane,distance] of cols.entries()){
      const n=near?(low?3:4):2;
      for(let j=0;j<n;j++){
        const y=start+(j+range(.09,.91))*(end-start)/n;
        if(rand()<.055+(near?0:.08)+max(0,y-45)*.041)continue;
        const d=distance+range(-.41,.58);
        const x=channel(y)+side*d;
        if(near&&homes.some(p=>hypot(p.x-x,p.y-y)<1.35))continue;
        const r=near?(lane?range(1.18,1.85):range(.88,1.36)):range(1.78,2.85);
        head(x,y,r,near,extra);
      }
      if(near&&lane===0){
        const main=idx;idx=extra;
        fringe(side,start,end);
        idx=main;
        // Keep close-up patches within the 16-bit index range, and let
        // outer slopes fall out of the frustum independently of the bank.
        if(pos.length>3*28500){
          bake(side,row,near,extra);
          pos=[];tint=[];kind=[];idx=[];extra=[];
        }
      }
    }
    bake(side,row,near,extra);
  }
  function bake(side,row,near,extra){
    if(!pos.length)return;
    const core=idx.length;
    const geo=new T.BufferGeometry();
    geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));
    geo.setAttribute('color',new T.Uint8BufferAttribute(tint,3,true));
    geo.setAttribute('reef',new T.Uint8BufferAttribute(kind,2));
    geo.setIndex(idx.concat(extra));geo.computeVertexNormals();
    // Normalized signed bytes suffice for these diffuse, rough surfaces.
    const normals=geo.attributes.normal.array;
    const packed=new Int8Array(normals.length);
    for(let i=0;i<normals.length;i++)packed[i]=Math.round(normals[i]*127);
    geo.setAttribute('normal',new T.Int8BufferAttribute(packed,3,true));
    geo.computeBoundingBox();
    geo.boundingBox.expandByScalar(.22);
    geo.computeBoundingSphere();
    geo.boundingSphere.radius+=.22;
    const mesh=new T.Mesh(geo,material);
    mesh.name=outer?'珊瑚礁 · 外海礁丘':coastal?'珊瑚礁 · 浅礁带':'礁坡 '+(side<0?'W':'E')+(row+1)+(near?' · 浅缘':' · 外缘');
    patches.push({mesh,core,bounds:geo.boundingBox});
    root.add(mesh);
  }
  // Generate only a few rows / colonies per visible frame in the live sea.
  // The standalone tour builds synchronously with its original random sequence.
  function* generate(){
    texture=cache?.[textureKey];
    if(!texture){
      texture=yield* relief();
      if(cache)cache[textureKey]=texture;
    }
    if(coastal){
      seed=(options.seed??177041)>>>0;
      yield* coastalPatch();
    }else for(let row=0;row<9;row++)for(const side of [-1,1]){
      tile(side,row,true);tile(side,row,false);
    }
    pos=tint=kind=idx=null;
  }
  const steps=generate();
  function prepare(ms){
    const end=ms?performance.now()+ms:Infinity;
    do{if(steps.next().done)return true;}while(!ms||performance.now()<end);
    return false;
  }
  if(!options?.staged)prepare();
  const frustum=new T.Frustum(),vp=new T.Matrix4();
  function update(t,camera){
    clock.value=t;
    if(camera.isCamera)frustum.setFromProjectionMatrix(vp.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
    for(const {mesh,core,bounds} of patches){
      const distance=bounds.distanceToPoint(camera.position);
      mesh.visible=distance<(outer?(low?20:26):coastal?(low?15:20):low?23:34)&&(!camera.isCamera||frustum.intersectsBox(bounds));
      mesh.geometry.setDrawRange(0,distance<(coastal?(low?5:7):low?7:11)?Infinity:core);
    }
  }
  return {anchors,update,prepare};
};
