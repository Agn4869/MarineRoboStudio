// Celestial Star / 天星號, interpreted as she appeared before retirement.
// Envelope and starboard elevation: Harbourfront Commission, May 2015, p.9
// https://www.hfc.org.hk/filemanager/files/TFHK_20150505_ppt_item6.pdf#page=9
// https://www.starferry.com.hk/tc/theCompany — two ends and four funnel stars.
// https://www.hkbrandmuseum.com/en/explore/starferry — deck and bench details.
// Dimensions except length and beam are estimates. No remote assets at runtime.
// Metres, XY waterplane, +X ahead. Embarkation is amidships on either side.
window.buildHKFerry=async function(T){
  'use strict';
  const group=new T.Group();
  group.name='天星號 · Celestial Star';
  const V=(...v)=>new T.Vector3(...v),{sin,cos,PI,abs,sqrt}=Math;
  const signs=[-1,1],tau=2*PI;
  const forest=0x175744,jade=0x257052,shade=0x123c32,dark=0x142329;
  const cream=0xf3efe3,ivory=0xfffcf4,silver=0xbfc6c4,black=0x182021;
  const iron=0x454944,teak=0x91603e,wood=0x674127,amber=0xc6974c;
  const rope=0xb5a888,red=0xb33e2e,white=0xfffcf7;
  const store=()=>({pos:[],idx:[],col:[]});
  const shell=store(),glass=store(),detail=store();
  let layer=shell;
  const colors=new Map();
  function tint(c,s=1){
    if(typeof c!=='number')return c;
    if(!colors.has(c))colors.set(c,new T.Color(c).convertSRGBToLinear());
    const a=colors.get(c);
    return [a.r*s,a.g*s,a.b*s];
  }
  function vertex(p,c){
    layer.pos.push(p.x,p.y,p.z);
    layer.col.push(...tint(c));
  }
  // Profile rows share their vertices for continuous normals along the hull.
  function loft(rows,c,closed=false,cap=false){
    const n=rows[0].length,b=layer.pos.length/3;
    for(let i=0;i<rows.length;i++){
      for(let j=0;j<n;j++){
        const p=rows[i][j];
        vertex(p,typeof c==='function'?c(i,j,p):c);
        if(!i||(!closed&&j===n-1))continue;
        const a=b+(i-1)*n+j,d=b+(i-1)*n+(j+1)%n;
        layer.idx.push(a,d,d+n,d+n,a+n,a);
      }
    }
    if(cap)for(const [r,v] of [[0,-1],[rows.length-1,1]]){
      const k=layer.pos.length/3;
      rows[r].forEach((p,j)=>vertex(p,typeof c==='function'?c(r,j,p):c));
      for(let j=1;j<n-1;j++)layer.idx.push(k,k+j+(v<0?1:0),k+j+(v<0?0:1));
    }
  }
  const strip=(a,b,c,d,col)=>loft([[a,b],[d,c]],col);
  function box(x,y,z,l,w,h,c,a=0,slope=0){
    const u=V(cos(a)*cos(slope),sin(a)*cos(slope),sin(slope)).multiplyScalar(l/2);
    const v=V(-sin(a),cos(a),0).multiplyScalar(w/2);
    const t=V(-cos(a)*sin(slope),-sin(a)*sin(slope),cos(slope)).multiplyScalar(h/2);
    const pt=(i,j,k)=>V(x,y,z).addScaledVector(u,i).addScaledVector(v,j).addScaledVector(t,k);
    const a0=pt(-1,-1,-1),b0=pt(1,-1,-1),c0=pt(1,1,-1),d0=pt(-1,1,-1);
    const a1=pt(-1,-1,1),b1=pt(1,-1,1),c1=pt(1,1,1),d1=pt(-1,1,1);
    strip(a0,a1,d1,d0,c);strip(b0,c0,c1,b1,c);
    strip(a0,b0,b1,a1,c);strip(c0,d0,d1,c1,c);
    strip(a0,d0,c0,b0,tint(c,.52));strip(a1,b1,c1,d1,c);
  }
  function rod(a,b,r,c,n=8,to=r){
    const axis=b.clone().sub(a).normalize();
    const u=abs(axis.z)>.95?V(0,1,0):V(0,0,1);
    u.cross(axis).normalize();
    const v=axis.clone().cross(u);
    loft([a,b].map((p,i)=>Array.from({length:n},(_,j)=>{
      const rad=i?to:r,t=j*tau/n;
      return p.clone().addScaledVector(u,cos(t)*rad).addScaledVector(v,sin(t)*rad);
    })),c,true,true);
  }
  const post=(x,y,z,h,r,c,n=10,to=r)=>rod(V(x,y,z),V(x,y,z+h),r,c,n,to);
  function torus(p,r,d,a,c,n=20,bands=false){
    const u=V(cos(a),sin(a),0),v=V(-sin(a),cos(a),0);
    const rows=Array.from({length:n+1},(_,i)=>Array.from({length:7},(_,j)=>{
      const t=tau*i/n,k=tau*j/7,rad=r+d*cos(k);
      return p.clone().addScaledVector(u,cos(t)*rad).addScaledVector(v,d*sin(k)).add(V(0,0,sin(t)*rad));
    }));
    loft(rows,(i,j)=>tint(bands&&i%(n/4)===0?rope:c,.8+.18*cos(j*tau/7)),true);
  }
  function star(p,a,r,c){
    const point=i=>{
      const t=i*PI/5,d=i%2?.408*r:r;
      return V(p.x+sin(t)*d*cos(a),p.y+sin(t)*d*sin(a),p.z+cos(t)*d);
    };
    for(let i=0;i<10;i+=2)strip(p,point(i-1),point(i),point(i+1),c);
  }
  function mesh(name,b,settings){
    const g=new T.BufferGeometry();
    // Bake the dark eaves and a gently weathered waterline into the
    // vertex tints so moving boats don't rely on real-time shadows.
    for(let i=0;i<b.pos.length;i+=3){
      const x=abs(b.pos[i]),y=abs(b.pos[i+1]),z=b.pos[i+2]-sheer(x);
      const wall=Math.min(1,Math.max(0,(4.1-y)/1.15));
      const under=(z>1.42&&z<3.91)||(z>4.02&&z<6.56);
      const dim=under?1-wall*.43:z<.77?.82+.056*cos(x*.89):1;
      for(let j=i;j<i+3;j++)b.col[j]*=dim;
    }
    g.setAttribute('position',new T.Float32BufferAttribute(b.pos,3));
    g.setAttribute('color',new T.Float32BufferAttribute(b.col,3));
    g.setIndex(b.idx);g.computeVertexNormals();g.computeBoundingSphere();
    const m=new T.Mesh(g,new T.MeshPhongMaterial({vertexColors:true,side:T.DoubleSide,
      specular:0x161c1b,shininess:28,...settings}));
    m.name=name;m.castShadow=m.receiveShadow=!m.material.transparent;
    return m;
  }
  // A full midship section flows into each rounded end. The waterline
  // contracts sooner than the upper deck; both ends use exactly the same loft.
  const flare=(x,at,end)=>sqrt(Math.max(0,1-(Math.max(0,abs(x)-at)/(end-at))**2));
  const sheer=x=>.39*(x/17.8)**2;
  const lower=x=>1.55+sheer(x),upper=x=>4.03+sheer(x),roof=x=>6.62+sheer(x);
  const gun=x=>4.055*flare(x,9.47,17.82),top=x=>4.04*flare(x,8.78,17.52);
  const axis=(l,n)=>Array.from({length:n+1},(_,i)=>l*sin((i/n-.5)*PI));
  const beam=(x,y,z,f,s,d=0)=>V(x,(f(x)+y)*s,z(x)+d);
  function edge(f,x,s,z,d=0){
    const a=Math.atan2(s*(f(x+.002)-f(x-.002)),.004);
    return {p:V(x-s*d*sin(a),(f(x)+d*cos(a))*s,z),a};
  }
  function ribbon(f,s,z,from,to,c,out=0,start=-17.52,end=17.52,n=80){
    const xs=axis(1,n).map(t=>start+(end-start)*(.5+.5*t));
    loft(xs.map(x=>[edge(f,x,s,z(x)+from,out).p,edge(f,x,s,z(x)+to,out).p]),
      (i,j)=>tint(c,j?.98:.79));
  }
  const path=axis(1,92);
  for(const s of signs){
    function ring(t){
      const x=t*17.82,k=t*17.1;
      return [V(14.62*t,0,-1.84),V(15.23*t,2.37*flare(15.23*t,3.1,15.23)*s,-1.6),
        V(16.63*t,3.51*flare(16.63*t,5.21,16.63)*s,-.74),
        V(k,3.77*flare(k,6.4,17.1)*s,-.025),V(t*17.63,3.988*flare(t*17.63,8.13,17.63)*s,.69+sheer(x)),
        V(x,gun(x)*s,lower(x)-.32),V(x,gun(x)*s,lower(x)+.637)];
    }
    const tones=[0x191d1d,0x272625,0x363932,0x0c362e,0x114231,0x275d43,0x22654a];
    loft(path.map(ring),(i,j)=>tint(tones[j],.93+.053*sin(i*.92)));
    for(const [z,d,c] of [[-.628,.079,shade],[-.539,.04,0x483c2d],[-.437,.055,black],[-.298,.025,shade],[.622,.043,jade]]){
      loft(path.map(t=>{
        const x=t*17.82,a=lower(x)+z;
        return [[-.031,-d],[.104,-d],[.119,0],[.104,d],[-.031,d]].map(([w,h])=>edge(gun,x,s,a+h,w).p);
      }),c);
    }
    // Flat boarding decks and dark soffits, with a cambered top.
    for(const [f,l,z,d,c] of [[gun,17.82,lower,0,0x78543a],[top,17.52,upper,0,0x634931],
      [top,17.52,upper,-.296,0x997f65],[top,17.52,roof,-.066,0x9d906f]]){
      loft(axis(l,72).map(x=>[V(x,0,z(x)+d),beam(x,0,z,f,s,d)]),c);
    }
    loft(axis(17.52,82).map(x=>Array.from({length:8},(_,j)=>{
      const v=j/7;return V(x,top(x)*s*v,roof(x)+.133*(1-v*v));
    })),(i,j)=>tint(0xcfcfc7,.87+.11*cos(j*.33)));
    ribbon(top,s,upper,-.303,.104,forest,.032);
    ribbon(top,s,upper,.072,.136,shade,.047);
    ribbon(top,s,upper,.122,.584,cream);
    ribbon(top,s,roof,-.382,.02,ivory);
    ribbon(top,s,roof,-.068,.026,0xc8c8bb,.052);
    ribbon(top,s,roof,-.004,.05,white,.064);
  }
  // Two recessed boarding gates, suspended tyres and fairleads. The
  // vertical muntins stay aligned from one gate to the deck directly above.
  for(const s of signs){
    for(const [z,h,c] of [[1.536,2.14,jade],[4.04,2.23,cream]]){
      box(0,4.117*s,z+h/2,2.25,.083,h,dark);
      for(let i=-1;i<=1;i++){
        const x=i*.721;
        box(x,4.165*s,z+h/2,.681,.045,h-.138,c);
        box(x+.31,4.181*s,z+h/2,.042,.066,h-.12,0x534c40);
      }
      for(const j of signs){
        box(j*1.17,s*4.14,z+h/2,.09,.09,h,iron);
        for(const t of [.37,1.04,1.81])box(1.18*j,4.19*s,z+t,.122,.075,.078,silver);
      }
      box(0,4.133*s,z,2.46,.186,.084,iron);
    }
    for(const e of signs){
      for(const u of [2.13,3.65]){
        const x=e*u;
        torus(V(x,4.162*s,1.657),.412,.113,0,0x202426,22);
        torus(V(x,4.245*s,1.657),.352,.024,0,0x3b3b34,18);
        for(const j of signs)rod(V(x+j*.145,4.17*s,2.044),V(x+j*.213,4.039*s,2.262),.022,rope,6);
      }
      for(const x0 of [1.385,3.42,5.49,7.36,9.81,12.57,14.86,16.6]){
        const x=x0*e,y=s*(gun(x)-.22),z=lower(x);
        post(x,y,z,2.29,.054,forest);
        post(x,y,z+1.99,.21,.057,cream,8,.112);
        if(s>0)box(x,0,upper(x)-.35,.125,abs(y)*2,.116,0x958973);
      }
      ribbon(gun,s,lower,.51,1.19,forest,-.016,e*7.41,e*12.54,18);
      for(const d of [.7,1.09])for(const [u,v] of [[1.21,7.43],[12.58,17.56]]){
        const points=Array.from({length:8},(_,i)=>e*(u+(v-u)*i/7));
        for(let i=1;i<points.length;i++){
          const point=x=>beam(x,-.121,lower,gun,s,d);
          rod(point(points[i-1]),point(points[i]),.024,d<1?iron:wood,6);
        }
      }
      // The rounded corners of the long central opening are cut into the
      // steel side panel. Both ends lead into enclosed wooden saloons.
      for(const [h,w,c] of [[.731,.035,silver],[1.087,.062,wood],[1.962,.045,cream]]){
        box(e*4.58,s*4.031,4.106+h,6.667,.072,w,c,0,e*.012);
      }
      for(const x of [1.3,2.87,4.52,6.19,7.82]){
        box(e*x,s*4.018,upper(x)+1.366,.073,.081,1.928,cream);
      }
      const corner=[];
      for(let j=0;j<=20;j++){
        const t=(j/20-.5)*PI,z=5.36+sin(t)*.979;
        const run=j<10?7.03+1.153*cos(t):7.696+.487*cos(t);
        corner.push([V(e*run,4.044*s,z),V(e*8.782,4.044*s,z)]);
      }
      loft(corner,cream);
      // Hard returns on the forward cabin glazing and dark bronze rebates.
      ribbon(top,s,upper,.43,1.113,cream,0,8.73*e,17.52*e,36);
      const strakes=[8.717,9.668,10.799,11.939,12.458,13.536,14.563,15.527,16.365,17.042,17.393,17.52];
      for(let i=0;i<strakes.length-1;i++){
        const x=e*strakes[i],n=e*strakes[i+1];
        const p=beam(x,0,upper,top,s),q=beam(n,0,upper,top,s);
        const a=Math.atan2(q.y-p.y,q.x-p.x),l=Math.hypot(q.x-p.x,q.y-p.y);
        const z=(p.z+q.z)/2,base=p.clone().lerp(q,.5);
        box(p.x,p.y,p.z+1.672,.128,.128,1.26,ivory,a);
        if(i===3){
          box(base.x,base.y,z+1.64,l,.098,1.21,ivory,a);continue;
        }
        const frame=(d,h,b,c)=>box(base.x,base.y,z+h,l-.092,d,b,c,a);
        frame(.094,1.123,.056,0x888576);frame(.074,2.198,.055,wood);
        layer=glass;frame(.022,1.654,1.051,0x1f3e43);layer=shell;
        if(i>=8)frame(.067,1.68,.047,0x584b40);
      }
      // Slim guard beneath the row of white lifebuoys.
      for(const x0 of [1.906,2.868,3.83,4.792,5.754,6.716,8.948,9.988,11.028,12.052,13.061,14.039,14.961,15.816,16.562]){
        const x=e*x0,{p,a}=edge(top,x,s,upper(x)+.649,.089);
        torus(p,.363,.079,a,0xe4dfd0,16,true);
        const u=V(cos(a),sin(a),0),v=V(-sin(a),cos(a),0);
        for(const j of signs)rod(p.clone().addScaledVector(u,j*.227).add(V(0,0,.254)),
          p.clone().addScaledVector(u,j*.324).addScaledVector(v,-.115*s).add(V(0,0,.448)),.013,rope,5);
      }
    }
  }
  // Covered saloon, reversible slatted teak benches and the lower wheelhouse.
  for(const e of signs){
    const x=e*10.81;
    box(x,0,5.592,.13,6.96,2.36,0x4d3927);
    for(const y of [-2.576,-1.286,0,1.286,2.576]){
      box(x-e*.077,y,5.852,.06,1.192,1.115,0x243030);
      box(x-e*.114,y,5.221,.087,1.184,.155,0x9c6936);
    }
    box(e*11.15,0,2.713,7.237,3.411,2.32,0xaca281);
    for(const s of signs){
      for(let i=0;i<5;i++)box(e*(8.377+1.36*i),s*1.719,3.066,1.132,.07,.925,0x242e2c);
      box(e*11.271,s*1.765,2.555,6.948,.091,.101,teak);
      for(const x0 of [15.523,16.338]){
        post(e*x0,s*1.332,lower(x0),.495,.132,black);
        post(e*x0,s*1.332,lower(x0)+.45,.081,.174,iron);
      }
      if(s>0)for(const y of [0,.87,-.87])box(e*14.798,y,3.179,.059,.769,.803,0x172a2b);
      rod(V(e*16.25,s*1.32,lower(16.25)+.086),V(e*17.38,s*.69,upper(17.38)-.214),.044,forest);
      // Under-deck lights and narrow mahogany handrails above the seats.
      for(const y of [1.31,2.26]){
        box(e*5.412,s*y,6.456,8.625,.044,.064,0x845034);
        box(e*5.412,s*y,3.558,8.625,.044,.064,0x705542);
      }
    }
    post(e*17.642,0,lower(17.642),2.15,.081,forest);
    rod(V(16.416*e,0,3.781),V(17.574*e,0,2.241),.065,shade);
  }
  layer=detail;
  for(const e of signs)for(const s of signs)for(const level of [0,1]){
    for(let j=0;j<(level?14:6);j++){
      const x=e*(1.997+j*.906),z=level?upper(x):lower(x);
      const y=s*(level?1.93:1.855),l=level?2.915:2.67;
      const tone=j%3?0x935e39:0x865337;
      for(let k=0;k<3;k++)box(x+e*(k-1)*.139,y,z+.423,.132,l,.062,tone);
      box(x-e*.176,y,z+.71,.067,l,.341,level?0x874f26:wood);
      box(x-e*.181,y,z+.893,.083,l+.014,.042,teak);
      for(const t of signs){
        box(x,y+t*l*.412,z+.206,.311,.065,.413,iron);
        if(level)star(V(x-e*.215,y+t*l*.413,z+.71),PI/2,.136,white);
      }
    }
  }
  for(let i=-16;i<=16;i++){
    const l=8.78+8.5*sqrt(1-(i*.216/3.92)**2);
    for(const z of [lower,upper]){
      loft(axis(l,12).map(x=>[V(x,i*.216,z(x)+.007),V(x,i*.216+.009,z(x)+.007)]),0x3b2314);
    }
  }
  for(const e of signs)for(const x0 of [8.3,4.5,1.49]){
    for(const y of signs){
      post(e*x0,y*.718,upper(x0),2.51,.046,0xacc0b6);
      post(e*x0,y*.718,lower(x0),2.217,.046,0x928a6b);
    }
  }
  layer=shell;
  // Funnel: thin flanges, open soot-darkened crown and four black stars.
  for(const [z,h,w,c] of [[6.656,.15,1.436,iron],[6.792,.694,1.216,cream],
    [7.471,.161,1.232,black],[7.599,.973,1.216,ivory],[8.569,.534,1.217,black],
    [9.076,.104,1.259,0x272728],[9.17,.046,1.094,0x0a0d0f]]){
    post(0,0,z,h,w,c,42);
  }
  for(let i=0;i<4;i++){
    const a=i*PI/2;
    star(V(-sin(a)*1.224,cos(a)*1.224,8.085),a,.351,black);
  }
  // Racked rescue floats, paired vent grilles, navigation lamps.
  for(const e of signs){
    for(const s of signs){
      for(const x0 of [2.68,5.738,8.47]){
        const x=x0*e,y=s*2.388,z=roof(x)+.156;
        for(const j of signs){
          box(x+j*.988,y,z+.004,.139,2.08,.186,iron);
          box(x+j*.988,y,z+.216,2.041,.147,.165,silver,PI/2,s*.157);
          box(x+j*.988,y+.813*s,z+.144,.144,.179,.299,iron);
        }
        for(let j=0;j<4;j++){
          const yy=y+(j-1.5)*.435,h=z+.504+.069*s*(j-1.5);
          rod(V(x-1.162,yy,h),V(x+1.162,yy,h),.231,0xe0ddd1,10);
          for(const t of signs)rod(V(x+t*.89,yy,h),V(x+t*.98,yy,h),.239,j%2?red:rope,9);
        }
        for(const t of signs){
          const u=x+t*1.177;
          rod(V(u,y-.827*s,z+.371),V(u,y+.825*s,z+.634),.038,iron,6);
        }
      }
      box(e*11.385,s*3.251,roof(11.385)+.263,1.325,.482,.592,dark);
      for(let j=0;j<4;j++)box(e*11.385,s*3.509,roof(11.385)+.064+j*.119,1.199,.053,.038,iron);
      post(e*11.513,s*3.251,roof(11.385)+.547,.187,.115,e*s>0?red:jade);
    }
    const x=e*12.38,z=roof(x);
    post(x,0,z,.643,.389,cream,18,.161);
    post(x,0,z+.562,12.43-z-.562,.114,ivory,12,.042);
    for(const h of [10.04,10.71,11.55]){
      rod(V(x,-.479,h),V(x,.479,h),.027,iron);
      post(x+e*.081,0,h,.242,.114,iron);
      post(x+e*.081,0,h+.049,.147,.123,0xffe3af);
    }
    post(x,0,12.422,.103,.093,black);
    rod(V(x,0,11.394),V(17.277*e,0,roof(17.277)),.021,silver,5);
    for(const s of signs)rod(V(x,0,10.909),V(x+1.027*e,s*2.119,roof(x)+.109),.015,silver,5);
  }
  const stay=x=>V(x,0,9.388+1.967*(x/12.38)**2);
  for(let i=0;i<46;i++){
    const x=(i/23-1)*12.38,p=stay(x);
    rod(p,stay(x+12.38/23),.018,black,5);
    post(x,0,p.z-.092,.092,.031,iron,6);
    post(x,0,p.z-.145,.071,.042,0xeee2c9,6,.03);
  }
  group.add(mesh('Celestial Star | riveted hull and house',shell));
  group.add(mesh('Celestial Star | glazing',glass,{transparent:true,opacity:.63,depthWrite:false,
    shininess:56,specular:0x758d97}));
  const lod=new T.LOD();
  lod.addLevel(mesh('Celestial Star | teak benches',detail),0);
  lod.addLevel(new T.Group(),174);group.add(lod);
  // Hand-spaced painted names sit on the curved plating rather than a
  // rectangular placard. The canvas contains only the vessel name.
  const canvas=document.createElement('canvas');
  canvas.width=1024;canvas.height=96;
  const ctx=canvas.getContext('2d');
  ctx.fillStyle='#f3d188';ctx.font='bold 64px Georgia, serif';ctx.textBaseline='middle';
  ctx.textAlign='center';
  Array.from('CELESTIAL STAR').forEach((ch,i)=>ctx.fillText(ch,37+i*55,50));
  ctx.font='bold 71px "Microsoft JhengHei", sans-serif';ctx.fillText('天  星',911,49);
  const tex=new T.CanvasTexture(canvas);tex.encoding=T.sRGBEncoding;tex.anisotropy=4;
  const pts=[],uv=[],index=[];
  for(const e of signs)for(const s of signs){
    for(let j=0;j<=24;j++){
      const x=e*14.244-s*(j/24-.5)*4.437;
      const b=pts.length/3;
      for(const k of [0,1]){
        const p=edge(gun,x,s,lower(x)+.104+.428*k,.029).p;
        pts.push(p.x,p.y,p.z);uv.push(j/24,k);
      }
      if(j)index.push(b-2,b,b+1,b-2,b+1,b-1);
    }
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(pts,3));
  g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.setIndex(index);
  const words=new T.Mesh(g,new T.MeshBasicMaterial({map:tex,side:T.DoubleSide,alphaTest:.26}));
  words.name='Painted names';group.add(words);
  return group;
};
