// Pond margins in metres, Z up. The root and the outline of each colony
// are seeded from its centre so rearranging the patch list preserves it.
window.buildPondBotany = function (T, scene, patches) {
  const {sin,cos,PI,sqrt,min,max} = Math, tau=2*PI;
  let seed=412;
  function random(){
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    return seed/4294967296;
  }
  const between=(a,b)=>a+(b-a)*random(), angle=()=>tau*random();
  const color=hex=>new T.Color(hex).convertSRGBToLinear();
  const shade=(a,b)=>color(a).lerp(color(b),random());
  const grass=batch(), lotus=batch(), breeze={value:0};
  function batch(){return {pos:[],tint:[],uv:[],idx:[]};}
  function vertex(b,x,y,z,c,k,u=.5,v=.5){
    b.pos.push(x,y,z);
    b.tint.push(c.r*k,c.g*k,c.b*k);
    if(b===lotus)b.uv.push(u,v);
    return b.pos.length/3-1;
  }
  function quad(b,a,d,e,f){b.idx.push(a,d,e,a,e,f);}
  // A triangular taper, dark at the waterline. The middle section gives
  // each culm a slight bow without moving its attachment to the crown.
  function stem(b,x,y,z,X,Y,Z,w,c,bend){
    const a=angle();
    for(let j=0;j<=2;j++){
      const t=j*.5, r=w*(1-.37*t);
      const s=b.pos.length/3;
      for(let i=0;i<3;i++){
        const p=a+tau*i/3;
        vertex(b,x+(X-x)*t+r*cos(p)+(j===1?bend:0),
          y+(Y-y)*t+r*sin(p),z+(Z-z)*t,c,.19+.81*t);
      }
      if(j)for(let i=0;i<3;i++){
        const q=s+(i+1)%3;
        quad(b,s+i-3,q-3,q,s+i);
      }
    }
  }

  // Follow an arch at non-uniform angles. The last part of an umbrella
  // bract hangs almost vertically while the base grows out horizontally.
  function blade(x,y,z,a,len,w,lift,turn,c,steps){
    const dx=cos(a),dy=sin(a), twist=between(-1.2,1.2), curve=between(-.15,.15)*len;
    const dry=random()<.13;
    let last;
    for(let i=0;i<=steps;i++){
      const t=i/steps, p=lift-turn*t;
      const d=len*(sin(lift)-sin(p))/turn, h=len*(cos(p)-cos(lift))/turn;
      const X=x+dx*d-dy*curve*t*t,Y=y+dy*d+dx*curve*t*t;
      const width=w*(.68+.45*sin(PI*t)-.46*t);
      const k=(.48+.68*Math.sqrt(t))*(z===0?.52+.48*t:1);
      if(i===steps){
        const end=vertex(grass,X,Y,z+h,dry?color(0xb79a57):c,k);
        grass.idx.push(last,last+1,end);
      }else{
        const u=width*cos(twist*t),v=width*sin(twist*t);
        const s=vertex(grass,X+dy*u,Y-dx*u,z+h-v,c,k*.81);
        vertex(grass,X-dy*u,Y+dx*u,z+h+v,c,k*1.13);
        if(i)quad(grass,last,last+1,s+1,s);
        last=s;
      }
    }
  }

  function sedges(x,y,r){
    const scale=min(1.32,r/.5), offset=angle();
    const heads=32;
    for(let i=0;i<heads;i++){
      const a=angle(), d=sqrt(random()), u=d*r*(.615+.11*cos(3*a+offset));
      const X=x+cos(a)*u, Y=y+sin(a)*u;
      const H=between(.41,.675)*scale*(1-.19*d*d);
      const rootX=x+(X-x)*.47+between(-.04,.04)*scale;
      const rootY=y+(Y-y)*.47+between(-.04,.04)*scale;
      const c=shade(0x245b36,0x899744);
      stem(grass,rootX,rootY,-.035,X,Y,H,.0064*scale,c,between(-.033,.033)*scale);
      const n=10+Math.floor(random()*6), phase=angle(), span=between(.205,.34)*scale;
      const tip=between(.08,.61), droop=between(1.44,2.23);
      for(let j=0;j<n;j++){
        const p=phase+tau*(j+between(-.32,.32))/n;
        const leaf=c.clone().lerp(shade(0x235338,0x99a852),between(.1,.57));
        blade(X,Y,H,p,min((r-u)*.97,span*between(.61,1.18)),between(.003,.0066)*scale,
          tip+between(-.21,.26),droop+between(-.35,.31),leaf,5);
      }
      // Loose russet spikelets just above some whorls.
      if(random()<.54)for(let j=0;j<6;j++){
        const p=angle(), l=between(.02,.069)*scale;
        const endX=X+cos(p)*l,endY=Y+sin(p)*l,endZ=H+between(.018,.075)*scale;
        const ochre=shade(0x986029,0xd0bb6d);
        const s=vertex(grass,X,Y,H,c,1);
        vertex(grass,endX-.002,endY,endZ,c,.9);
        vertex(grass,endX+.002,endY,endZ,ochre,.77);
        grass.idx.push(s,s+1,s+2);
        for(let k=0;k<3;k++){
          const b=angle(), f=vertex(grass,endX,endY,endZ-.005,ochre,.68);
          vertex(grass,endX+.006*cos(b+1),endY+.006*sin(b+1),endZ+.006,ochre,1.06);
          vertex(grass,endX+.015*cos(b),endY+.015*sin(b),endZ+.014,ochre,1.32);
          grass.idx.push(f,f+1,f+2);
        }
      }
    }
    // Basal tussocks include old straw lodged amongst fresh blades.
    for(let i=0;i<184;i++){
      const a=angle(),d=r*sqrt(random())*(.28+.07*cos(3*a+offset));
      const dry=random()<.23, outer=d/r;
      const len=(dry?between(.083,.38):between(.18,.41))*scale;
      blade(x+d*cos(a),y+d*sin(a),0,a+between(-1.32,1.32),min(len,r-d),
        between(.003,.009)*scale,between(1.12,1.84),
        (dry?between(.5,2.7):between(.16,1.67))+outer,
        dry?shade(0x754c26,0xc4a966):shade(0x264a28,0x788d37),5);
    }
  }

  // One shared, procedurally drawn lamina. Vary the rotation, the folds,
  // the colours and the rim of each leaf independently in geometry.
  function veins(){
    const cv=document.createElement('canvas');
    cv.width=cv.height=512;
    const ctx=cv.getContext('2d');
    ctx.translate(256,256);
    const base=ctx.createRadialGradient(0,0,0,0,0,252);
    base.addColorStop(0,'#fffad0');
    base.addColorStop(.13,'#f3f5ca');
    base.addColorStop(.54,'#e3eddf');
    base.addColorStop(.94,'#dceade');
    base.addColorStop(1,'#f4efbc');
    ctx.fillStyle=base;ctx.fillRect(-256,-256,512,512);
    for(let i=0;i<2400;i++){
      ctx.fillStyle=random()<.5?'rgba(36,73,43,.038)':'rgba(255,255,211,.12)';
      ctx.beginPath();ctx.arc(between(-256,256),between(-256,256),between(.7,6),0,tau);ctx.fill();
    }
    function line(x,y,X,Y,w,alpha){
      ctx.strokeStyle='rgba(255,255,185,'+alpha+')';ctx.lineWidth=w;
      ctx.beginPath();ctx.moveTo(x,y);ctx.quadraticCurveTo((x+X)*.5+4,y*.73+Y*.27,X,Y);ctx.stroke();
    }
    for(let i=0;i<22;i++){
      ctx.save();ctx.rotate(i*tau/22+between(-.067,.067));
      const drift=between(-13,13);
      for(let j=0;j<29;j++){
        const t=between(.12,.89), side=j%2?1:-1;
        line(244*t,drift*t*t,244*t+between(18,46),drift*t*t+side*between(12,34)*t,1.06,.54);
      }
      line(0,0,245,drift,5,.37);
      line(0,0,245,drift,2.2,.98);
      ctx.restore();
    }
    ctx.fillStyle='#fff9ac';ctx.beginPath();ctx.arc(0,0,9,0,tau);ctx.fill();
    const tex=new T.CanvasTexture(cv);
    tex.encoding=T.sRGBEncoding;tex.anisotropy=4;
    return tex;
  }

  function pad(x,y,z,r,floating,count){
    const a=angle(), p=angle(), q=angle(), tilt=floating?.022:between(.07,.45);
    const curl=floating?.053:between(.12,.36), aspect=between(.82,1);
    const c=shade(0x216556,0x549463);
    if(random()<.10)c.lerp(color(0x9aa24c),.56);
    if(!floating)stem(lotus,x+r*between(-.54,.54),y+r*between(-.54,.54),-.02,
      x,y,z,.0073,shade(0x4f7840,0x8a9c48),.019);
    const center=vertex(lotus,x,y,z+.009,c,1.77);
    for(let j=1;j<=3;j++){
      const t=[0,.24,.73,1][j];
      const s=lotus.pos.length/3;
      for(let k=0;k<count;k++){
        const b=tau*k/count, d=b+a;
        const scallop=cos(b*4+p)+.42*sin(b*7+q);
        const radius=r*t*(.96+.027*scallop+.043*cos(3*b+q)+(j===3?between(-.03,.023):0));
        const u=radius*cos(b),v=radius*sin(b)*aspect;
        const rise=curl*t*(.65+.35*t)+t*t*(floating?.017:.063)*scallop;
        const fold=t*t*sin(b*2+p)*(floating?.018:.14);
        const Z=max(.008,z+u*tilt+r*(rise+fold));
        const kLight=(j===1?1.06:j===2?.91:1.05)+.054*scallop;
        const h=vertex(lotus,x+u*cos(a)-v*sin(a),y+u*sin(a)+v*cos(a),Z,c,kLight,
          .5+.492*t*cos(d),.5+.492*t*sin(d));
        const next=s+(k+1)%count;
        if(j===1)lotus.idx.push(center,h,next);
        else quad(lotus,h-count,h,next,next-count);
      }
    }
  }

  function colony(x,y,r){
    const a=angle(), n=min(52,max(6,Math.round(18*r*r)));
    const count=min(40,Math.floor((6240/n-12)/5));
    const leaves=[];
    for(let i=0;i<n;i++){
      // Best of several candidates fills gaps without imposing a grid.
      let best=-Infinity, X,Y,h,floating;
      const size=min(.395,r*1.01/sqrt(n))*between(.67,1.19);
      for(let j=0;j<24;j++){
        const p=angle(),d=sqrt(random()),s=d*(r-size)*(.89+.11*cos(p*3+a));
        const u=x+s*cos(p)*cos(a)-s*.78*sin(p)*sin(a);
        const v=y+s*cos(p)*sin(a)+s*.78*sin(p)*cos(a);
        const low=random()<.22+.46*d*d;
        const height=low?between(.013,.029):between(.145,.555)*(1-.39*d*d);
        let score=Infinity;
        for(const l of leaves){
          const planar=((u-l.x)**2+(v-l.y)**2)/(size+l.r)**2;
          const vertical=((height-l.h)/(size+l.r))**2;
          score=min(score,planar+min(.5,vertical*3.2));
        }
        if(score>best){X=u;Y=v;h=height;floating=low;best=score;}
      }
      leaves.push({x:X,y:Y,r:size,h});
      pad(X,Y,h,size,floating,count);
    }
  }

  for(const {x,y,r,kind} of patches){
    if(!(r>0))continue;
    seed=(Math.imul(Math.round(x*1000),1597334677)^Math.imul(Math.round(y*1000),3812015801)^125337)>>>0;
    if(kind==='sedge')sedges(x,y,r);
    if(kind==='lotus')colony(x,y,r);
  }
  function finish(b,name){
    if(!b.idx.length)return;
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(b.pos,3));
    g.setAttribute('color',new T.Float32BufferAttribute(b.tint,3));
    g.setIndex(b.idx);g.computeVertexNormals();
    const m=new T.MeshPhongMaterial({vertexColors:true,side:T.DoubleSide,
      specular:b===lotus?0x111612:0x080904,shininess:13});
    if(b===lotus){
      g.setAttribute('uv',new T.Float32BufferAttribute(b.uv,2));
      seed=442; m.map=veins();
    }
    m.onBeforeCompile=shader=>{
      shader.uniforms.pondTime=breeze;
      shader.vertexShader='uniform float pondTime;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
        #include <begin_vertex>
        float phase=position.x*2.6+position.y*1.4;
        float sway=sin(pondTime*1.52+phase)+.36*sin(pondTime*2.85-phase*1.74);
        transformed.xy+=vec2(.019,.007)*sway*pow(max(position.z,0.),2.);
      `);
    };
    const mesh=new T.Mesh(g,m);
    mesh.name=name;mesh.castShadow=mesh.receiveShadow=true;scene.add(mesh);
  }
  finish(grass,'西塘 · 轮伞莎草与野草');
  finish(lotus,'西塘 · 浮叶与立荷');
  return {update(camera,time,dt){breeze.value=time;}};
};
