// Reef transect. Local +Y runs through the snout, +Z is dorsal.
// A single instanced draw per body plan, including eyes, gills and fins.
(function(global){
  'use strict';
  const {PI,sin,cos,sqrt,min,max,abs}=Math,TAU=PI*2;
  // Depth, width, tail span, back, flank, belly, fin base, rays.
  const species=[
    ['蝴蝶鱼',.49,.138,.235,0xe99a0a,0xffd32a,0xfff2a3,0xe68309,0xffec67],
    ['蓝倒吊',.401,.151,.32,0x10388d,0x1474ff,0x83dafa,0x0b2883,0x268bfc],
    ['海金鱼',.246,.132,.314,0xbd3646,0xff7335,0xffb47e,0xea4128,0xffb549],
    ['小丑鱼',.377,.187,.276,0xc4330a,0xff6b13,0xffbf60,0xb33708,0xffae44],
    ['银鱼群',.185,.108,.216,0x103b60,0x8fbac7,0xf0f9ff,0x487287,0xc0e3df]
  ];
  function geometry(T,type,low,coastal){
    const [,height,width,span,...inks]=species[type];
    const color=hex=>{
      const c=new T.Color(hex);
      return T.ColorManagement.legacyMode?c.convertSRGBToLinear():c;
    };
    const [back,side,belly,fin,ray]=inks.map(color);
    const black=color(0x101824),gold=color(0xffda20);
    const pos=[],rgb=[],map=[],index=[],paint=new T.Color();
    function vertex(x,y,z,c,u=-1){
      pos.push(x,y,z);rgb.push(c.r,c.g,c.b);map.push(u,z);
    }
    function face(a,b,c,d){index.push(a,b,c,b,d,c);}
    // Taper the flanks separately from the caudal peduncle. Keep a narrow
    // mouth on the butterfly fish and a deeper forehead on the anemonefish.
    const slender=type===4,disc=type<2,clown=type===3;
    const cols=coastal?(clown?12:slender?6:8):clown?(low?16:24):low||slender?8:14;
    const rows=coastal?(clown?18:slender?10:12):clown?(low?28:44):low||slender?12:19;
    const axial=u=>.445-.796*u;
    function section(u){
      if(clown){
        const arch=sin(PI*u**.86)**.56*(1.17-.52*u);
        const peduncle=max(0,(u-.76)/.24);
        return {h:height*(.49*arch+.075*peduncle*peduncle),
          r:width*(.507*arch+.103*peduncle),z:.036*sin(4*u)-.028+.044*u};
      }
      const v=u**(disc?1.12:.95);
      const arch=sin(PI*v)**(disc? .72:.61)*(1.26-.62*v);
      const h=height*(.048+.463*arch);
      return {h,r:width*(.05+.47*arch),z:height*(.071*sin(4.3*v)-.021+.031*v)};
    }
    for(let i=0;i<=rows;i++){
      const u=clown? .5-.5*cos(PI*i/rows):i/rows,{h,r,z}=section(u);
      for(let j=0;j<cols;j++){
        const a=TAU*j/cols,f=sin(a),k=i*cols+j,n=i*cols+(j+1)%cols;
        paint.copy(side).lerp(f>0?back:belly,min(1,abs(f)**1.85));
        vertex(r*cos(a)*(1+.085*f),axial(u),z+h*f,paint,u);
        if(i)face(k-cols,n-cols,k,n);
      }
    }
    // Fins are swept sheets. Alternating rays are part of the same vertex
    // buffer; the outer black hem on the clownfish is a separate edge row.
    function fan(count,edge,tail=false,paired=0){
      const n=coastal||(!clown&&low)?max(4,Math.floor(count*.55)):clown&&!low?count*2:count;
      const stops=clown?(coastal?[0,.47,.76,.88,.94,1]:[0,.31,.64,.764,.83,.94,.971,1]):[0,.5,1];
      const steps=stops.length-1;
      for(let i=0;i<=n;i++){
        const [x,y,z,a,b,c]=edge(i/n);
        for(let j=0;j<=steps;j++){
          const v=stops[j],k=pos.length/3;
          if(clown&&v>=.83&&v<=.94)paint.copy(black).multiplyScalar(1+.55*(i%2));
          else if(clown&&v>.94)paint.copy(ray).lerp(belly,.51);
          else if(tail&&type===1)paint.copy(gold).multiplyScalar(.8+.2*(i%2));
          else paint.copy(fin).lerp(ray,.15+.52*(i%2)+.15*v);
          const curve=(paired||1)*sin(PI*v)*(clown? .013:.006);
          vertex(x+(a-x)*v+curve,y+(b-y)*v,z+(c-z)*v,paint,paired?-2-v:-1);
          if(i&&j)face(k-steps-2,k-steps-1,k-1,k);
        }
      }
    }
    fan(slender?8:14,u=>{
      const v=2*u-1;
      if(clown){
        const angle=v*1.17,tip=1-.008*cos(27*angle);
        return [0,-.318,v*.034,.011*v*v,-.367-.196*cos(angle)*tip,.148*sin(angle)*tip];
      }
      const fork=type===0?-.037*v*v:(slender? .13:.087)*(1-abs(v)**1.45);
      return [0,-.313,v*height*.062,.008*v*v,-.548+fork,span*v*.5];
    },true);
    for(const sign of [-1,1]){
      if(clown){
        // A second, softer dorsal lobe follows the line of the spines.
        fan(sign>0?21:13,u=>{
          const t=sign>0? .234+.636*u:.549+.347*u,q=section(t);
          const bow=sin(PI*u)**.65,notch=sign>0? .029*Math.exp(-109*(u-.489)**2):0;
          const rise=bow*((sign>0? .07:.052)+.016*u-.003*cos(98*u)-notch);
          return [0,axial(t),q.z+sign*(q.h-.014),0,axial(t)-.076*bow,q.z+sign*(q.h+rise)];
        });
        // Cup-shaped pectorals beat on their own phase rather than following
        // the tail. The smaller pelvic fins are visible below the white collar.
        fan(15,u=>{
          const a=1.93*(u-.46),q=section(.326),v=sin(PI*u);
          return [sign*(q.r-.009),axial(.326)-u*.019,.023-.072*u,
            sign*(q.r+.057+.048*v),axial(.326)-.143*cos(a),-.045-.082*sin(a)];
        },false,sign);
        fan(8,u=>[sign*.021,axial(.34+.115*u),-.108,
          sign*(.057+.023*sin(PI*u)),axial(.42+.128*u),-.156-.049*sin(PI*u)]);
        // A raised, dark cornea with an amber iris and two tiny catchlights.
        const iris=color(0xe88120),rim=color(0xfbc25a),pupil=color(0x061122),white=color(0xfffbed);
        const rings=[0,.55,.64,.71,.85,.91,.98,1.1],n=coastal?10:low?16:24;
        const eyeY=axial(.142),eyeZ=.046,R=.041;
        const surface=(y,z)=>{
          const q=section((.445-y)/.796),f=(z-q.z)/q.h;
          return q.r*sqrt(max(0,1-f*f))*(1+.085*f);
        };
        for(let j=0;j<rings.length;j++)for(let i=0;i<n;i++){
          const v=rings[j],a=i*TAU/n,r=R*v,y=eyeY+r*cos(a),z=eyeZ+r*sin(a);
          const outer=surface(y,z)+.0195*(1.12-v*v);
          paint.copy(j<3?pupil:j===3?iris:j<6?rim:black);
          if(j>=3&&j<=5)paint.multiplyScalar(.72-.3*sin(a)+.115*sin(a*11));
          const k=pos.length/3,l=i===n-1?k-i:k+1;
          vertex(sign*outer,y,z,paint);
          if(j)face(k-n,l-n,k,l);
        }
        for(const [dy,dz,r] of [[.009,.012,.0073],[-.009,-.011,.0033]]){
          const k=pos.length/3;
          for(let i=-1;i<9;i++){
            const y=eyeY+dy+(i<0?0:r*cos(TAU*i/9)),z=eyeZ+dz+(i<0?0:r*sin(TAU*i/9));
            const h=.0195*(1.12-((eyeY-y)**2+(eyeZ-z)**2)/(R*R));
            vertex(sign*(surface(y,z)+h+.0014),y,z,white);
            if(i>=0)index.push(k,k+1+i,k+1+(i+1)%9);
          }
        }
        continue;
      }
      fan(slender?5:12,u=>{
        const t=(sign>0? .255:.505)+u*(sign>0? .607:.36),q=section(t);
        const flare=max(0,sin(PI*u))**.55;
        const rise=(disc? .12:slender? .04:.067)*flare*(1.2-.48*u);
        const plume=type===0&&sign>0? .135*Math.exp(-124*(u-.35)**2):0;
        return [0,axial(t),q.z+sign*(q.h-.018),0,axial(t)-.073*flare-plume,
          q.z+sign*(q.h+rise+plume)];
      });
      if(!slender)fan(7,u=>{
        const t=.32+.065*u,q=section(t),z=q.z-height*(.04+.18*u);
        return [sign*(q.r+.003),axial(t),z,sign*(q.r+.065*sin(PI*u)+.016),
          axial(t)-.148*(1-u*u),z-.039*sin(PI*u)];
      });
    }
    const g=new T.BufferGeometry();
    for(const [key,data,count] of [['position',pos,3],['color',rgb,3],['reefMap',map,2]])
      g.setAttribute(key,new T.Float32BufferAttribute(data,count));
    g.setIndex(index);g.computeVertexNormals();g.computeBoundingSphere();
    return g;
  }

  function skin(T,type,clock,finish){
    const material=new T.MeshPhongMaterial({vertexColors:true,side:T.DoubleSide,
      shininess:type===4?49:32,specular:type===4?0x91acb4:0x343e3b});
    material.extensions={derivatives:true};
    material.customProgramCacheKey=()=>'reef-swim-v2';
    material.onBeforeCompile=shader=>{
      shader.uniforms.reefClock=clock;
      shader.uniforms.reefKind={value:type};
      shader.uniforms.reefDepth={value:species[type][1]};
      shader.vertexShader='attribute vec2 reefMap; varying vec2 vReef; uniform float reefClock,reefKind;\n'+shader.vertexShader
        .replace('#include <beginnormal_vertex>',`
          #include <beginnormal_vertex>
          vReef=reefMap;
          float rfLength=length(instanceMatrix[0].xyz);
          float rfU=clamp(.445-position.y,0.,1.);
          float rfBeat=reefClock*(15.5-10.*rfLength)+rfLength*113.;
          float rfWave=rfBeat-5.25*rfU;
          float rfAmp=reefKind>2.5&&reefKind<3.5? .092+.032*sin(3.1*reefClock+rfLength*27.):.118;
          float rfBend=rfAmp*sin(rfWave);
          objectNormal.y+=objectNormal.x*rfU*(2.*rfBend-5.25*rfAmp*rfU*cos(rfWave));
        `)
        .replace('#include <begin_vertex>',`
          #include <begin_vertex>
          transformed.x+=rfU*rfU*rfBend;
          transformed.y+=.85*rfU*rfU*rfU*rfBend*rfBend;
          if(reefMap.x<-1.5){
            float fan=(-2.-reefMap.x)*sin(rfBeat*.71+.27*sign(position.x));
            transformed.x+=sign(position.x)*fan*.042;
            transformed.y+=fan*.036;
            transformed.z+=fan*.014;
          }
        `);
      shader.fragmentShader=`
        varying vec2 vReef;
        uniform float reefKind,reefDepth;
        float rfMask(float d,float w,float aa){return 1.-smoothstep(w-aa,w+aa,abs(d));}
        `+shader.fragmentShader.replace('#include <color_fragment>',`
          #include <color_fragment>
          {
          float u=vReef.x,z=vReef.y,h=z/reefDepth;
          float px=max(.001,fwidth(u)+fwidth(z));
          if(u>=0.){
            vec3 c=diffuseColor.rgb;
            vec3 ink=vec3(.004,.011,.022),pearl=vec3(.99,.98,.87);
            float band=u+.11*h+.16*h*h;
            if(reefKind<.5){
              // A dark mask passes through the eye. A false eye guards the tail.
              c=mix(c,pearl,.88*rfMask(band-.448,.087,px));
              c=mix(c,ink,max(rfMask(u-.125-.16*h,.047,px),rfMask(band-.64,.055,px)));
              float spot=length(vec2(.8*(u-.748),z-.067));
              c=mix(c,pearl,rfMask(spot,.057,px));
              c=mix(c,ink,rfMask(spot,.046,px));
            }else if(reefKind<1.5){
              float brush=max(.0,1.-abs(u-.53)*2.3);
              float d=z-.053-.044*sin(4.7*u);
              c=mix(c,ink,rfMask(d,.02+.084*brush,px));
              c=mix(c,vec3(.018,.34,.91),rfMask(length(vec2((u-.54)*.39,z-.081)),.05,px));
              c=mix(c,vec3(.98,.68,.014),smoothstep(.794,.85,u-.71*abs(z)));
            }else if(reefKind<2.5){
              c=mix(c,vec3(1.,.28,.44),.65*rfMask(z+.132*u-.029,.013,px));
              c+=vec3(.18,.06,.008)*rfMask(z-.036,.009,px);
            }else if(reefKind<3.5){
              float gap=u-.294+.063*h-.048*cos(5.*h);
              float saddle=u-.608+.085*exp(-42.*(h-.03)*(h-.03))+.072*h;
              float d=min(abs(gap),abs(saddle)*.80);
              d=min(d,abs(u-.927+.07*h)*1.54);
              d+=.003*sin(76.*u+42.*h)*cos(63.*h);
              c=mix(c,ink,rfMask(d,.073,.45*px));
              c=mix(c,mix(pearl,vec3(.66,.86,.95),.35+.43*h),rfMask(d,.054,.58*px));
              c*=1.-.2*smoothstep(.19,.39,h);
            }else{
              float stripe=z-.017*sin(3.3*u);
              c*=1.-.55*rfMask(stripe-.014,.007,px);
              c+=vec3(.47,.55,.56)*rfMask(stripe,.009,px);
            }
            // Staggered scale edges fade to the flank colour below one pixel.
            float detail=1.-smoothstep(.002,.019,px);
            vec2 p=vec2(39.*u+2.*h*h,58.*z);
            p.x+=.5*mod(floor(p.y),2.);
            vec2 q=fract(p)-.5;
            float cresc=fract(q.x+.93*q.y*q.y);
            float grain=fract(43.7*fract(dot(floor(p),vec2(.1031,.3715))));
            float scaleMask=detail*smoothstep(.24,.34,u);
            c*=1.+scaleMask*(.15*(grain-.5)+.19*rfMask(cresc-.67,.065,.062)-.16*rfMask(cresc-.81,.077,.061));
            c+=scaleMask*vec3(.08,.11,.13)*grain*rfMask(length(q-vec2(.17,-.15)),.15,.11);
            float gill=rfMask(u-.275+.54*h*h,.005,.65*px);
            c*=1.-.38*gill*(1.-smoothstep(.26,.35,abs(h)));
            float lip=z+.021-.048*u-.77*u*u;
            c=mix(c,ink,rfMask(lip,.004,.53*px)*(1.-smoothstep(.048,.109,u)));
            if(reefKind<2.5||reefKind>3.5){
            vec2 eye=vec2(.796*(u-.154),z-.115*reefDepth);
            float r=.013+.044*reefDepth;
            float eyeAA=min(px,.68*r);
            c=mix(c,ink,rfMask(length(eye),r*1.23,eyeAA));
            c=mix(c,vec3(.99,.66,.19),rfMask(length(eye),r,eyeAA));
            c=mix(c,ink,rfMask(length(eye),r*.71,eyeAA));
            c+=pearl*rfMask(length(eye-r*vec2(-.27,.33)),r*.22,eyeAA);
            }
            diffuseColor.rgb=c;
          }
          }
        `).replace('#include <output_fragment>',`
          // Silvery flanks reflect the bright surface as the fish roll. A
          // broad lobe remains legible after the depth attenuation pass.
          if(reefKind>3.5&&vReef.x>=0.){
            vec3 viewFish=normalize(vViewPosition);
            vec3 reflectedFish=reflect(-viewFish,normal);
            float overhead=dot(reflectedFish,mat3(viewMatrix)*vec3(.22,.11,.969));
            float sheen=pow(max(0.,overhead),4.);
            float bandFish=1.-smoothstep(.015,.082,abs(vReef.y-.011));
            outgoingLight*=.73+.57*bandFish;
            outgoingLight+=vec3(.61,.86,.93)*(.11+1.27*sheen)*(.31+.69*bandFish);
          }
          #include <output_fragment>
        `);
    };
    return finish(material);
  }

  // A conservative height field built once from the actual garden. Propagate
  // peaks into nearby cells so swimmers rise before reaching an overhang.
  function canopy(scene,coastal,outer){
    const w=outer?44:coastal?36:128,h=outer?54:coastal?68:352;
    const ox=outer?22:coastal?14:64,oy=outer?27:coastal?34:28;
    const top=new Float32Array(w*h).fill(-40);
    scene.traverse(node=>{
      const attrs=node.geometry?.attributes;
      if(!attrs?.reef)return;
      const pos=attrs.position.array;
      for(let i=0;i<pos.length;i+=3){
        const x=Math.round(pos[i]*5)+ox,y=Math.round(pos[i+1]*5)+oy;
        if(x<0||x>=w||y<0||y>=h)continue;
        const k=y*w+x;
        top[k]=max(top[k],pos[i+2]);
      }
    });
    function spread(start,count,step){
      const end=start+(count-1)*step;
      for(let k=start+step;k<=end;k+=step)top[k]=max(top[k],top[k-step]-.115);
      for(let k=end-step;k>=start;k-=step)top[k]=max(top[k],top[k+step]-.115);
    }
    for(let j=0;j<h;j++)spread(j*w,w,1);
    for(let i=0;i<w;i++)spread(i,h,w);
    return (x,y)=>{
      const a=x*5+ox,b=y*5+oy;
      if(a<0||a>=w-1||b<0||b>=h-1)return -40;
      const i=Math.floor(a),j=Math.floor(b),k=j*w+i,u=a-i,v=b-j;
      return (coastal?.22:.55)+(1-v)*((1-u)*top[k]+u*top[k+1])+v*((1-u)*top[k+w]+u*top[k+w+1]);
    };
  }

  global.createReefSchools=function(T,scene,finish,floor,anchors=[],low=false,options={}){
    const outer=options.outer===true,coastal=outer||options.coastal===true;
    const clock={value:0},groups=species.map(()=>[]);
    if(options.materialOnly)return skin(T,0,clock,finish);
    let seed=coastal&&Number.isInteger(options.seed)?options.seed>>>0:17291;
    const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
    const centre=y=>2.6*sin(.105*y);
    function school(type,count,x,y,z,phase){
      const n=low&&!coastal&&type!==3?Math.ceil(count*.51):count;
      for(let i=0;i<n;i++){
        // Equal-volume discs along the school spine keep the fish separated
        // without a quadratic neighbourhood search on the CPU.
        const s=2*(i+.5)/n-1,a=i*2.399963,r=sqrt(1-s*s)*sqrt(random());
        // Length in metres. Adult anemonefish are much smaller than tangs.
        const size=coastal
          ?type===3?(s<0? .121:.089):[.178,.225,.125,0,.164][type]*(.69+.61*random())
          :type===3?(s<0? .23:.184):[.37,.32,.225,0,.252][type]*(.79+.45*random());
        groups[type].push({x,y,z,phase,s,b:r*cos(a),c:r*sin(a),offset:random()*TAU,
          size:options.canyon&&type!==3?size*1.21:size,at:new T.Vector3(),direction:new T.Vector3(),seen:false});
      }
    }
    if(outer){
      // Mix neighbouring integer seeds before choosing a population. Some
      // outcrops have just an anemone, some a pair and a few a second shoal.
      random();random();
      const occupancy=random(),side=random()<.5?-1:1;
      // A few crossing shoals live on the lit channel side of each wall.
      // Keep their orbits staggered, with the upper water free for the ray.
      if(options.canyon){
        const gap=options.seed%3;
        const type=options.schoolSide>0?(gap?1:2):(gap?0:4);
        const n=type===4?9:type===2?7:4;
        school(type,low?Math.ceil(n*.58):n,4.14,.1,2.23+.66*random(),(options.seed%37)*.34);
      }
      if(occupancy>(options.canyon?.66:.29)){
        const type=Math.floor(3*random());
        const count=1+Math.floor(random()*(type===2?5:3));
        school(type,low?Math.ceil(count*.65):count,
          side*(.62+.72*random()),-1.77+.51*random(),1.18+.94*random(),random()*TAU);
        if(occupancy>.83){
          const other=(type+1+Math.floor(3*random()))%4;
          school(other===3?4:other,low?2:3,-side*1.14,1.72,2.58+.68*random(),random()*TAU);
        }
      }
      for(const p of anchors)school(3,2,p.x,p.y,p.z,random()*TAU);
    }else if(coastal){
      // Small side reef. Each flank has a separate territory. The silvery
      // school ranges farther along the ridge, above the resident fish.
      school(0,low?2:3,.38,-2.76,1.18,random()*TAU);
      school(1,low?2:3,.53,2.77,1.32,random()*TAU);
      school(4,low?6:10,.84,0,2.36,random()*TAU);
      for(const p of anchors)school(3,2,p.x,p.y,p.z,random()*TAU);
    }else{
      // Reefs flank the channel. A few groups cross the sand while others
      // stay near the outcrops and turn back towards their home reef.
      for(let i=0;i<12;i++){
        const y=2.5+3.57*i,sign=i%2?1:-1;
        school(i%3,[5,8,17][i%3],centre(y)+sign*(i%4===1?1:3.5),y,1.7+1.1*random(),i*2.13);
      }
      for(const p of anchors)school(3,2,p.x,p.y,p.z,(p.y-24)*.48);
      school(4,76,-3,50,-6.4,1.2);
      school(4,288,0,61,-7,0);
      school(4,92,2,72,-8.7,3.4);
    }
    if(!groups.some(g=>g.length))return {update(){}};
    const roof=coastal&&options.roof?(x,y)=>options.roof(x,y)+.21:canopy(scene,coastal,outer);
    // All banks can reuse the same immutable body plans. Instance matrices
    // and swim clocks remain local so that either patch may be paused.
    const cache=coastal&&options.shared;
    const shapes=cache?(cache.reefFishShapes??=[]):[];
    const batches=[];
    groups.forEach((fish,type)=>{
      if(!fish.length)return;
      const shape=shapes[type]??=geometry(T,type,low,coastal);
      const mesh=new T.InstancedMesh(shape,skin(T,type,clock,finish),fish.length);
      mesh.name='珊瑚海 · '+species[type][0];
      mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
      mesh.frustumCulled=false;mesh.count=0;mesh.visible=false;
      scene.add(mesh);batches.push({mesh,fish,type});
    });
    const target=new T.Vector3(),ahead=new T.Vector3(),delta=new T.Vector3();
    const matrix=new T.Matrix4(),right=new T.Vector3(),up=new T.Vector3();
    // Orbiting slots move in loose travelling waves. The central shoal is
    // broadside across the whale shark's route near y=64 at 48 seconds.
    function slot(f,type,t,out){
      const {x,y,z,s,b,c,phase,offset}=f;
      if(coastal&&type!==3){
        const silver=type===4;
        // Keep lateral offsets on the rotating ellipse: fixed world-space
        // offsets make neighbours cross paths at the narrow ends of a turn.
        const arc=t*(outer?.27+.12*sin(phase):silver?.29:.35+.026*type)+phase+s*(silver?1.38:1.66)+.024*sin(offset+1.5*t);
        const u=x+((outer?1.54:silver?1.91:1.55)+.29*b)*cos(arc)+.16*sin(t*.65+phase+2*s);
        const v=y+((outer?2.06:silver?4.72:1.94)+.26*b)*sin(arc)+.11*cos(t+phase+2*s);
        const lift=z+.27*cos(2*arc+phase)+.28*c+.12*sin(1.14*t+offset);
        out.set(u,v,max(roof(u,v)+.88*f.size,floor(u,v)+lift));
      }else if(type===4){
        const major=y===61,k=major?1:.65;
        const pulse=4.7*s+phase-.94*(t-48),ribbon=sin(pulse);
        const theta=phase-(t-48)*(major? .315:.41)+s*1.29+.1*b+.058*sin(1.7*t+offset);
        const radius=k*(5.58+1.22*b+.69*ribbon);
        out.set(x+radius*sin(theta),y+radius*.55*cos(theta)+.16*sin(t*.85+offset)+k*.43*cos(pulse),
          z+k*(1.01*sin(2*theta)+1.32*c+.73*cos(pulse))+.12*cos(t*1.6+offset));
      }else if(type===3){
        // Two offset loops, staggered in height, share a sheltered anemone.
        const a=(t-20.61)*1.12+phase+(s>0?PI-.34:0)+.104*sin(2.1*t+offset);
        const across=(s<0? .288:.206)*sin(a),along=-.121*cos(a)-.078+.02*cos(1.2*t+offset);
        out.set(coastal?x-along:x+.532*across+.847*along,coastal?y+across:y-.847*across+.532*along,
          z+(coastal?(s<0?.196:.34):(s<0? .183:.303))+.016*sin(2.33*t+offset)+.013*sin(a));
      }else{
        const theta=phase+t*(.35+type*.076)+.63*s+.21*b+.09*sin(t+offset);
        const u=x+(2.53+.91*b)*sin(theta)+.21*cos(offset+t*.95);
        const v=y+(1.25+.72*b)*cos(theta)+.23*sin(t*.78+offset);
        const floorZ=floor(u,v);
        const reef=min(1,max(0,abs(u-centre(v))-1.7));
        const lift=z+.64*c+.47*sin(1.73*theta)+.18*cos(offset+t*1.3)+.59*reef;
        out.set(u,v,max(roof(u,v),min(-.69,floorZ+lift)));
      }
    }
    const radii=[1.18,2.2,2.2,2.2,2.55];
    function avoid(p,other,r,whale,offset){
      const x=p.x-other.x,y=p.y-other.y,dz=p.z-other.z;
      // The whale crosses the channel diagonally. Its exclusion ellipsoid
      // extends along the body, leaving a corridor to pass behind its tail.
      const dx=whale?(.9*x-.436*y)*.395:x,dy=whale? .436*x+.9*y:y;
      const d2=dx*dx+dy*dy+dz*dz*(coastal&&dz<0?.72:1);
      if(d2>=r*r*3.24)return;
      // Smooth falloff outside the body. Deflect along the flanks so the
      // school splits above and below the animal, then closes behind it.
      const d=sqrt(d2),k=1-d/(1.8*r),push=r*k*k*(2.25-k);
      const bias=.11*(1-k)+.023;
      delta.set(dx*(whale? .3:.75),dy+bias*cos(offset),dz+bias*sin(offset));
      // A keel approaching from above displaces the school to either side
      // before the remaining water column becomes too shallow to pass under.
      if(coastal&&dz<0)delta.z*=.15;
      if(whale)delta.set(.9*delta.x+.436*delta.y,-.436*delta.x+.9*delta.y,delta.z);
      p.addScaledVector(delta.normalize(),push);
    }
    const x0=outer?-3.45:-1.94,x1=options.canyon?6.6:outer?3.45:3.49,yMax=outer?4.59:5.88;
    function aboveReef(p,size){
      p.z=max(floor(p.x,p.y)+.14+.72*size,roof(p.x,p.y)+.88*size,min(-.35,p.z));
    }
    // Check actual interpolated positions. Holding depth below the keel
    // preserves the side of approach and keeps a fish out of the seabed.
    function protect(f,eye,near,animals){
      const p=f.at,pad=.68*f.size+.003;
      aboveReef(p,f.size);
      // The normal path exits after one squared distance per collider.
      // Only a contact can require rechecking the neighbouring obstacles.
      for(let pass=0;pass<8;pass++){
        let moved=false;
        for(let i=0;i<=animals.length;i++){
          const body=i===animals.length?eye:animals[i];
          if(!body)continue;
          const r=(i===animals.length?near:body.radius??1.07)+pad;
          const dx=p.x-body.x,dy=p.y-body.y,dz=p.z-body.z;
          const h2=dx*dx+dy*dy,d2=h2+dz*dz;
          // Extend the underside along the sphere's tangent. A descending
          // keel thus opens a lane gradually even directly under its centre.
          const keel=dz<-.75*r&&r>1,under=keel?max(0,(r+.75*dz)*1.512):0;
          if(keel?h2>=under*under:d2>=r*r)continue;
          const gap=r+.004;
          if(dz>.05&&body.z+gap<-.35){
            const k=gap/sqrt(d2);
            p.set(body.x+dx*k,body.y+dy*k,body.z+dz*k);
          }else{
            const span=keel?under+.004:sqrt(gap*gap-dz*dz),k=span/sqrt(max(h2,1e-10));
            p.x=body.x+(h2>1e-10?dx*k:span*cos(f.offset));
            p.y=body.y+(h2>1e-10?dy*k:span*sin(f.offset));
          }
          // Home ranges are soft. A passing hull can temporarily displace
          // a fish onto the next patch instead of trapping it at a seam.
          aboveReef(p,f.size);
          if(dz<0&&p.distanceToSquared(body)<r*r){
            // The outward path climbs a rock back into the hull. Follow
            // the lower of the two tangents around that rock instead.
            const scale=.065/sqrt(max(.015,h2)),tx=-dy*scale,ty=dx*scale;
            const side=roof(p.x+tx,p.y+ty)<roof(p.x-tx,p.y-ty)?1:-1;
            p.x+=side*tx;p.y+=side*ty;p.z=body.z+dz;
            aboveReef(p,f.size);
          }
          moved=true;
        }
        if(!moved)return p.z<=-.3;
      }
      return false;
    }
    const frustum=new T.Frustum(),clip=new T.Matrix4(),bound=new T.Sphere();
    const extent=coastal?new T.Box3(new T.Vector3(x0-2.6,-yMax-2.6,-13),new T.Vector3(x1+2.6,yMax+2.6,0)):null;
    let previous=null;
    function update(t,camera,animals=[]){
      const elapsed=previous===null?0:t-previous;
      const jump=previous===null||elapsed<0||elapsed>.45;
      const dt=jump?0:elapsed;
      const steer=1-Math.exp(-7*dt),follow=1-Math.exp(-12*dt);
      previous=t;clock.value=t;
      const eye=camera.position,far=outer?(low?11:16):coastal?(low?14:19):low?23:36;
      const near=max(.23,camera.near||0);
      if(camera.isCamera){
        camera.updateMatrixWorld();
        frustum.setFromProjectionMatrix(clip.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
      }
      if(coastal&&(extent.distanceToPoint(eye)>far||(camera.isCamera&&!frustum.intersectsBox(extent)))){
        for(const {mesh} of batches){mesh.visible=false;mesh.count=0;}
        previous=null;
        return;
      }
      for(const {mesh,fish,type} of batches){
        let count=0;
        for(const f of fish){
          if(abs(eye.y-f.y)>far+6){f.seen=false;continue;}
          slot(f,type,t,target);
          const x=target.x,y=target.y,z=target.z;
          const dist=target.distanceToSquared(eye);
          if(dist>far*far){f.seen=false;continue;}
          for(let i=0;i<animals.length;i++){
            const body=animals[i];
            if(body)avoid(target,body,coastal?(body.radius??1.07)+.68*f.size:radii[i]||1.2,!coastal&&i===4,f.offset);
          }
          avoid(target,eye,coastal?near+.8*f.size+.08:type===3? .35:1.01,false,f.offset);
          if(coastal){
            if(type===3||target.x!==x||target.y!==y||target.z!==z){
              target.x=max(x0,min(x1,target.x));target.y=max(-yMax,min(yMax,target.y));
              aboveReef(target,f.size);
            }
          }else{
            target.z=max(floor(target.x,target.y)+.18,min(-.42,target.z));
            if(type!==3)target.z=max(roof(target.x,target.y),target.z);
          }
          if(jump||!f.seen){
            slot(f,type,t+.045,ahead);
            slot(f,type,t,f.at);
            f.direction.subVectors(ahead,f.at).normalize();
            f.at.copy(target);f.seen=true;
          }else if(dt>0){
            delta.subVectors(target,f.at);
            const d2=delta.lengthSq();
            if(d2>1e-8){
              f.direction.lerp(delta.normalize(),min(.48,steer)).normalize();
            }
            f.at.lerp(target,coastal&&d2>.01?min(follow,2.2*dt/sqrt(d2)):follow);
          }
          if(coastal&&!protect(f,eye,near,animals))continue;
          // Retain motion history out of frame but only upload visible fish.
          if(camera.isCamera&&!frustum.intersectsSphere(bound.set(f.at,.72*f.size)))continue;
          // Orthonormal frame in the Z-up world. No per-fish Object3D or
          // temporary allocations, including while rolling through a turn.
          const d=f.direction;
          if(d.x*d.x+d.y*d.y<1e-8)d.set(0,1,0);
          const bank=type===4? .39*sin(4.7*f.s+f.phase-.94*(t-48))+.17*sin(t*2.4+f.offset)
            :.17*sin(f.phase+f.s+t*.95);
          right.set(d.y,-d.x,0).normalize();
          up.crossVectors(right,d);
          right.multiplyScalar(cos(bank)).addScaledVector(up,sin(bank));
          up.crossVectors(right,d);
          matrix.makeBasis(right.multiplyScalar(f.size),delta.copy(d).multiplyScalar(f.size),up.multiplyScalar(f.size));
          mesh.setMatrixAt(count++,matrix.setPosition(f.at));
        }
        mesh.count=count;mesh.visible=count>0;
        if(count){
          mesh.instanceMatrix.updateRange.count=count*16;
          mesh.instanceMatrix.needsUpdate=true;
        }
      }
    }
    return {update};
  };
})(window);
