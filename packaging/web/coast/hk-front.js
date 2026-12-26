// Salisbury Road waterfront, east/north metres from 22.29350 N, 114.16845 E.
// Building plans and quays © OpenStreetMap contributors. Heights, masonry and
// street furniture reconstructed from reference photographs, not a survey.
window.buildHKFront=function(T,scene){
  const root=new T.Group(),pi=Math.PI,tau=2*pi,V=(x,y,z)=>new T.Vector3(x,y,z);
  root.name='Kowloon Point • Clock Tower and Cultural Centre';
  scene.add(root);
  let seed=789,rand=()=>((seed=(seed*1664525+1013904223)>>>0)/4294967296);
  const cream=0xe4dcca,stone=0xb2a996,ink=0x24333b,brick=0x9d4730,iron=0x344446;
  // Two hand-drawn materials, tiled at architectural scale.
  function map(side,draw,wrap=true){
    const c=document.createElement('canvas');c.width=c.height=side;draw(c.getContext('2d'),side);
    const m=new T.CanvasTexture(c);m.encoding=T.sRGBEncoding;m.anisotropy=4;
    if(wrap)m.wrapS=m.wrapT=T.RepeatWrapping;
    return m;
  }
  const tiles=map(256,(c,n)=>{
    c.fillStyle='#a69c8a';c.fillRect(0,0,n,n);
    for(let j=0;j<16;j++)for(let i=0;i<16;i++){
      c.fillStyle='hsl(33,35%,'+(83+8*rand())+'%)';c.fillRect(16*i,16*j,15,15);
    }
    for(let i=0;i<2700;i++){c.fillStyle=rand()>.5?'#46190312':'#fff2';c.fillRect(rand()*n,rand()*n,1,3);}
  });
  const dial=map(384,(c,n)=>{
    c.translate(n/2,n/2);c.fillStyle='#f5eccb';c.fillRect(-192,-192,n,n);
    c.fillStyle=c.strokeStyle='#172e32';c.lineWidth=4;
    for(const r of [183,159,104]){c.beginPath();c.arc(0,0,r,0,tau);c.stroke();}
    c.textAlign='center';c.textBaseline='middle';c.font='bold 38px Georgia, serif';
    for(const d of ['XII','I','II','III','IV','V','VI','VII','VIII','IX','X','XI']){
      c.fillText(d,0,-131);for(let i=0;i<5;i++){c.fillRect(-2,-181,i?3:6,i?12:20);c.rotate(pi/30);}
    }
    for(const [a,r] of [[-1.03,101],[1.05,154]]){
      c.save();c.rotate(a);c.beginPath();c.moveTo(0,-r);c.lineTo(9,-r*.57);c.lineTo(4,24);c.lineTo(-4,24);c.lineTo(-9,-r*.57);c.closePath();c.fill();c.restore();
    }
    c.beginPath();c.arc(0,0,11,0,tau);c.fill();
  },false);
  const sets=[null,tiles,dial].map(map=>({map,p:[],u:[],c:[],i:[]}));
  const o=new T.Object3D(),v=V(0,0,0),mc=new T.Color(),via=new T.Matrix4();
  function xf(x=0,y=0,z=0,a=0){via.makeRotationZ(a);via.setPosition(x,y,z);}
  function push(k,g,x,y,z,c,ax=0,ay=0,az=0){
    const s=sets[k],lo=s.p.length/3;mc.setHex(c);if(T.ColorManagement.legacyMode)mc.convertSRGBToLinear();
    o.position.set(x,y,z);o.rotation.set(ax,ay,az,'ZYX');o.updateMatrix();o.matrix.premultiply(via);
    const {position,uv}=g.attributes;
    for(let i=0;i<position.count;i++){
      v.fromBufferAttribute(position,i).applyMatrix4(o.matrix);
      s.p.push(v.x,v.y,v.z);s.c.push(mc.r,mc.g,mc.b);
      if(k)s.u.push(uv.getX(i),uv.getY(i));
    }
    if(g.index){for(const j of g.index.array)s.i.push(lo+j);}
    else for(let i=0;i<position.count;i++)s.i.push(lo+i);
  }
  const box=(x,y,z,w,d,h,c,a=0)=>push(0,new T.BoxGeometry(w,d,h),x,y,z,c,0,0,a);
  const post=(x,y,z,b,t,h,c,n=12)=>push(0,new T.CylinderGeometry(t,b,h,n),x,y,z,c,pi/2);
  const quay=[[-9,90],[-22,81],[-21,69],[26,32],[74,-5],[76,4],[94,-5],[108,-56],[114,-63],[121,-64],[244,-54],[244,89]];
  function polygon(poly,z,h,c){
    let shape=new T.Shape(poly.map(p=>new T.Vector2(...p)));
    push(0,new T.ExtrudeGeometry(shape,{depth:h,bevelEnabled:false}),0,0,z,c);
  }
  polygon(quay,-5.1,7.49,0x485454);
  polygon(quay,2.39,.81,0xb6b2a9);
  // Retaining wall with intertidal staining, stone coping and three rail runs.
  for(let j=6;j<11;j++){
    const [x,y]=quay[j],[a,b]=quay[j+1],L=Math.hypot(a-x,b-y),ang=Math.atan2(b-y,a-x);
    xf(x,y,0,ang);
    for(const [z,h,w,c] of [[.16,1.2,.18,0x343f3c],[2.93,.56,.67,0xa09c8c],[3.29,.16,.41,0x716c63],[3.66,.05,.05,iron],[3.91,.05,.05,iron],[4.26,.106,.106,0x7c6346]])
      box(L/2,0,z,L,w,h,c);
    const n=Math.ceil(L/1.95);for(let i=0;i<n;i++)box(L*i/n,0,3.77,.07,.09,1.03,iron);
    for(let i=2;i<L;i+=3)box(i,-.07,1.45,.45,.23,3.77,0x585453);
  }
  xf(26,32,0,-.663);
  box(0,23,1.29,121,46,3.812,0x878882);
  box(0,28.5,3.21,117,19,.034,0x4c565c);
  for(let i=-50;i<55;i+=6)box(i,28,3.238,3,.19,.014,cream);
  for(let i=-4;i<=4;i++){
    // Directional bay markings and flush tactile strips along the kerb.
    box(12.2*i,20.2,3.242,11.3,.12,.026,0xe4d9ab);
    box(12.2*i,37.2,3.242,11.3,.12,.026,0xe4d9ab);
    box(12.2*i,17.85,3.235,11.9,.44,.032,0xbda177);
  }
  // Edwardian red brick and granite clock tower. Independent dial faces.
  const tower=(a=0)=>xf(111.56,9.91,3.2,-.739+a);
  tower();box(0,0,14.97,6.41,6.41,29.94,brick);
  for(const [z,w,h,c] of [[.47,7.6,.94,stone],[1.14,7.25,.39,cream],[2.08,6.99,1.63,stone],
      [3.05,7.13,.43,cream],[19.94,6.65,.24,cream],[20.43,6.7,.33,cream],[21,6.98,.33,stone],
      [21.38,7.11,.36,cream],[28.24,6.9,.26,cream],[28.63,7.12,.23,stone],[28.95,7.43,.36,cream],
      [29.6,7.15,.93,stone],[30.12,7.35,.22,cream]])box(0,0,z,w,w,h,c);
  for(let j=0;j<4;j++){
    tower(j*pi/2);
    for(let s of [-1,1]){
      box(s*2.87,-3.194,15.28,.69,.23,25.3,cream);
      box(s*1.24,-3.27,11.91,.38,.23,16.47,cream);
      box(s*1.01,-3.276,11.91,.1,.09,16.47,stone);
    }
    for(let k=0;k<13;k++)box(0,-3.22,3.93+k*1.26,2.49,.065,.083,stone);
    for(let h of [7.18,14.82]){
      const top=h+2.23;
      box(0,-3.271,h,1.28,.19,4.57,ink);
      push(0,new T.CircleGeometry(.64,24),0,-3.37,top,ink,pi/2);
      for(let i=-2;i<=2;i++)box(.26*i,-3.38,h,.042,.08,4.62,0x9c9e8e);
      for(let i=-3;i<=3;i++)box(0,-3.408,h+.59*i,1.28,.08,.058,stone);
      box(0,-3.4,h-2.33,1.79,.57,.21,cream);
      for(let i=0;i<=10;i++){
        const a=pi*i/10;
        push(0,new T.BoxGeometry(.26,.26,.21),.76*Math.cos(a),-3.36,top+.76*Math.sin(a),cream,0,-a,0);
      }
    }
    for(const [r,c] of [[2.22,cream],[2.04,0x584c3d],[1.93,ink]])
      push(0,new T.CircleGeometry(r,48),0,-3.36-(2.22-r)*.36,24.84,c,pi/2);
    push(2,new T.CircleGeometry(1.8,64),0,-3.502,24.84,0xffffff,pi/2);
    for(let j=-5;j<=5;j++)box(j*.59,-3.58,29.61,.29,.15,.5,0x6e6456);
    for(let s of [-1,1])post(s*3.05,-3.05,30.49,.285,.115,1.2,cream);
  }
  tower();
  for(const [z,r,h] of [[30.5,3.15,.72],[36.77,3.08,.49],[37.27,3.37,.47],[37.65,3.16,.31],[38.18,2.86,.96],[38.75,3.04,.26]])post(0,0,z,r,r,h,cream,8);
  for(let j=0;j<8;j++){
    tower(j*pi/4);box(0,-2.6,33.73,1.05,.72,6.1,brick);
    for(let s of [-1,1])box(.53*s,-2.95,33.73,.128,.14,5.77,cream);
    for(let z of [31.03,36.31])box(0,-2.6,z,1.43,1.12,.42,cream);
  }
  tower();
  push(0,new T.SphereGeometry(2.87,32,12,0,tau,0,pi/2).scale(1,1,1.14),0,0,38.83,0xc9d1c6,pi/2);
  post(0,0,42.24,.48,.31,1.3,ink);post(0,0,46.72,.12,.044,8.57,iron);
  // The two rising wings follow the concave glazed entrance. Sample the
  // measured plan by arc length, then loft roof panels over the curved front.
  xf();
  const edge=[[115,74],[117,42],[149,34],[159,31],[167,27],[174,22],[179,17],[183,12],[186,7],[206,-33],[248,-29]];
  const back=[[115,74],[223,83],[241,60],[248,-29]];
  function arc(path){
    const d=[0];for(let i=1;i<path.length;i++)d.push(d[i-1]+Math.hypot(path[i][0]-path[i-1][0],path[i][1]-path[i-1][1]));
    return f=>{const L=f*d.at(-1),i=Math.max(1,d.findIndex(q=>q>=L-1e-5)),t=(L-d[i-1])/(d[i]-d[i-1]);return path[i].map((x,k)=>t*x+(1-t)*path[i-1][k]);};
  }
  function quad(a,b,c,d,col,u=0,w=1,h=1){
    const s=sets[1],k=s.p.length/3;mc.setHex(col);if(T.ColorManagement.legacyMode)mc.convertSRGBToLinear();
    s.p.push(...a,...b,...c,...d);s.u.push(u,0,u+w,0,u+w,h,u,h);
    for(let j=0;j<4;j++)s.c.push(mc.r,mc.g,mc.b);
    s.i.push(k,k+1,k+2,k,k+2,k+3);
  }
  const A=arc(edge),B=arc(back),roof=t=>26.7+22.1*Math.pow(2*t-1,2);
  let h0=roof(0),fa=A(0),ba=B(0),along=0;
  for(let i=1;i<=96;i++){
    const f=i/96,a=A(f),b=B(f),z=roof(f),dx=a[0]-fa[0],dy=a[1]-fa[1],L=Math.hypot(dx,dy),w=L/6.4;
    const mx=(a[0]+fa[0])*.5,my=(a[1]+fa[1])*.5,alpha=Math.atan2(dy,dx);
    const h=f<.15||f>.825?4.7:9.45;
    quad([...fa,h],[...a,h],[...a,z],[...fa,h0],i%6===0?0xe1cdb9:0xe7d5c6,along,w,(z-h)/6.4);
    quad([...fa,h0],[...a,z],[...b,z],[...ba,h0],0x8f847b,along,w,8);
    quad([...ba,3],[...b,3],[...b,z],[...ba,h0],0xe0cbba,along,w,(z-3)/6.4);
    box(mx-dy*.43,my+dx*.43,(h+3)*.5,L+.2,.55,h-3,0x334b53,alpha);
    box(mx,my,h-.19,L+.15,.84,.4,0x8e7464,alpha);
    box(mx,my,(h0+z)/2,L+.07,.51,.56,0xd0b79f,alpha);
    if(i%2===0)post(a[0],a[1],(h+3)/2,.34,.34,h-3,0xba9680);
    along+=w;h0=z;fa=a;ba=b;
  }
  // Granite apron, reflecting pool along the old station axis and palms.
  tower();box(0,0,.046,12.9,12.9,.09,0xb6a585);
  box(-27,0,.12,40,10,.205,cream);box(-27,0,.235,39,9.1,.034,0x597a72);
  for(let j=0;j<13;j++)box(-7-j*3.25,0,.018,.16,30,.032,0x716762);
  xf();
  const fronds=sets[0];
  function palm(x,y){
    const height=5.6+rand()*2.8;
    post(x,y,3.55,1.12,1.05,.66,0x8e8474);post(x,y,3.92,.89,.86,.12,0x41442d);
    post(x,y,3.89+height*.5,.23,.126,height,0x70563b);
    for(let i=0;i<8;i++)post(x,y,3.9+height*(i+.5)/8,.218-.009*i,.172-.008*i,.11,0x4e4736);
    for(let i=0;i<22;i++){
      const a=i*2.39996,dx=Math.cos(a),dy=Math.sin(a),lift=.86+1.15*rand(),len=1.77+1.57*rand(),b=fronds.p.length/3;
      mc.setHex([0x52703d,0x425635,0x667542,0x375435,0x718444][i%5]);if(T.ColorManagement.legacyMode)mc.convertSRGBToLinear();
      for(let k=0;k<=10;k++){
        const f=k/10,w=.18*Math.sin(f*pi)*(k%2?.79:1.18),z=3.9+height+f*(4.25*lift-(lift*3.45+1.84)*f);
        for(const s of [-1,0,1]){
          fronds.p.push(x+len*f*dx+w*s*dy,y+len*f*dy-w*s*dx,z-Math.abs(s)*w);
          const v=.55+.44*f;
          fronds.c.push(mc.r*v,mc.g*v,mc.b*v);
        }
        if(k)for(let n=0;n<2;n++){
          const u=b+k*3+n;fronds.i.push(u-3,u,u+1,u-3,u+1,u-2);
        }
      }
    }
  }
  for(let j=0;j<6;j++)for(const side of [-1,1])
    palm(111.56-6.9*(j+1)+side*6.63,9.91+6.27*(j+1)+side*7.23);
  for(let j=0;j<6;j++)palm(127+j*10,-45+j*.7);
  for(let j=0;j<9;j++){
    const x=122+j*14,y=-57+j*1.05;
    post(x,y,6.2,.091,.052,6,iron);post(x,y,9.24,.45,.16,.16,iron);
    post(x,y,9.1,.27,.36,.17,cream);
    for(let i=0;i<4;i++)box(x+4,y,3.54+i*.102,2.5,.56-i*.104,.081,0x85684b,.08);
  }
  for(const s of sets){
    const geo=new T.BufferGeometry();
    geo.setAttribute('position',new T.Float32BufferAttribute(s.p,3));
    geo.setAttribute('color',new T.Float32BufferAttribute(s.c,3));
    if(s.u.length)geo.setAttribute('uv',new T.Float32BufferAttribute(s.u,2));
    geo.setIndex(s.i);geo.computeVertexNormals();
    const m=new T.Mesh(geo,new T.MeshPhongMaterial({map:s.map,side:T.DoubleSide,vertexColors:true,shininess:7,specular:0x090909}));
    root.add(m);
  }
  return root;
};
