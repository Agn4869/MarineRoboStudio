// Land-side streetscape at Kowloon Point. Interpretive period vehicles.
// Red and cream double-deck cars, destination blind and fleet photographs:
// https://www1.hkexnews.hk/listedco/listconews/sehk/2013/0423/ltn20130423553.pdf#page=7
// Urban taxis serve Kowloon; New Territories green cabs are outside their
// regular area here. https://www.td.gov.hk/en/transport_in_hong_kong/public_transport/taxi/
window.buildHKTerminus=function(T,scene){
  'use strict';
  const root=new T.Group();
  root.name='尖沙咀碼頭 · 巴士總站';scene.add(root);
  root.position.z=3.23;
  const V=(...xyz)=>new T.Vector3(...xyz),{PI,cos,sin}=Math;
  const ink=0x202522,seal=0x192226,cream=0xf3dfb3,metal=0x98a2a1,red=0xc53524,green=0x255b4a;
  const yellow=0xf0bd43,white=0xebeadd,light=0xd6d7cf,rubber=0x171c1d,black=0x0e1418;
  const sets=Array.from({length:4},()=>({p:[],i:[],c:[],uv:[]}));
  const temp=new T.Object3D(),group=new T.Matrix4(),pt=V(),paint=new T.Color();
  const cube=new T.BoxGeometry(),barrel=new T.CylinderGeometry(1,1,1,18).rotateX(PI/2),ball=new T.SphereGeometry(1,9,6);
  const place=(x=0,y=0,z=0,a=0)=>group.makeRotationZ(a).setPosition(x,y,z);
  function geom(g,c,k=0){
    const b=sets[k],n=b.p.length/3;
    temp.updateMatrix();temp.matrix.premultiply(group);
    paint.setHex(c);
    if(!T.ColorManagement||T.ColorManagement.legacyMode)paint.convertSRGBToLinear();
    const p=g.attributes.position;
    for(let j=0;j<p.count;j++){
      pt.fromBufferAttribute(p,j).applyMatrix4(temp.matrix);
      const tint=k===1?(p.getZ(j)>0?1.38:.58):1;
      b.p.push(pt.x,pt.y,pt.z);b.c.push(paint.r*tint,paint.g*tint,paint.b*tint);
    }
    if(g.index)for(const j of g.index.array)b.i.push(n+j);
    else for(let j=0;j<p.count;j++)b.i.push(n+j);
  }
  function box(x,y,z,l,d,h,c,a=0,k=0,tilt=0){
    temp.position.set(x,y,z);temp.rotation.set(0,tilt,a,'ZYX');temp.scale.set(l,d,h);geom(cube,c,k);
  }
  function line(a,b,r,c,square=false){
    const v=V(...b).sub(V(...a));
    temp.position.set(...a).addScaledVector(v,.5);temp.scale.set(r,r,v.length());
    temp.quaternion.setFromUnitVectors(V(0,0,1),v.normalize());geom(square?cube:barrel,c);
  }
  const pole=(x,y,z,h,r,c)=>line([x,y,z],[x,y,z+h],r,c);
  function oval(x,y,z,l,d,h,c){
    temp.position.set(x,y,z);temp.scale.set(l,d,h);temp.rotation.set(0,0,0);geom(ball,c);
  }
  // Rolled corner body panels, with independent radii at belt and roof.
  function panel(x,z,l,d,h,r,c){
    const a=l/2,b=d/2;
    const sh=new T.Shape();
    sh.moveTo(-a+r,-b);sh.lineTo(a-r,-b);sh.quadraticCurveTo(a,-b,a,-b+r);
    sh.lineTo(a,b-r);sh.quadraticCurveTo(a,b,a-r,b);
    sh.lineTo(-a+r,b);sh.quadraticCurveTo(-a,b,-a,b-r);
    sh.lineTo(-a,-b+r);sh.quadraticCurveTo(-a,-b,-a+r,-b);
    const f=Math.min(.048,.22*h,r*.46);
    const g=new T.ExtrudeGeometry(sh,{depth:h-2*f,bevelSize:f,bevelThickness:f,bevelSegments:2,curveSegments:4});
    temp.position.set(x,0,z+f);temp.rotation.set(0,0,0);temp.scale.setScalar(1);geom(g,c);g.dispose();
  }
  const atlas=document.createElement('canvas');atlas.width=1024;atlas.height=1024;
  const ctx=atlas.getContext('2d');
  ctx.textAlign='center';ctx.textBaseline='middle';
  const labels=[
    ['1A   尖沙咀碼頭  STAR FERRY','#191f1f','#fff4d5'],
    ['  1    竹 園 邨   CHUK YUEN EST.','#191f1f','#fff4d5'],
    ['九 龍 巴 士     K O W L O O N   M O T O R   B U S','#ba3927','#fae7b8'],
    ['的  士     T A X I','#be3028','#fff9ea'],
    ['T A X I','#ffedb4','#a93627'],
    ['尖沙咀碼頭      STAR FERRY','#205444','#eeeada'],
    ['1A   尖沙咀碼頭','#eee9d8','#882620'],
    ['1     竹 園 邨','#eee9d8','#882620']
  ];
  labels.forEach(([title,bg,fg],j)=>{
    ctx.fillStyle=bg;ctx.fillRect(0,j*128,1024,128);
    ctx.fillStyle=fg;ctx.font='bold '+(j===2?44:82)+'px "Microsoft JhengHei",Arial,sans-serif';
    ctx.fillText(title,512,j*128+63,970);
  });
  function sheet(k,x,y,z,w,h,angle,id){
    const b=sets[k],n=b.p.length/3;
    for(const [u,v] of [[0,0],[1,0],[1,1],[0,1]]){
      pt.set(x+(u-.5)*w*cos(angle),y+(u-.5)*w*sin(angle),z);
      if(k===2)pt.z+=(v-.5)*h;else pt.y+=(v-.5)*h;
      pt.applyMatrix4(group);b.p.push(pt.x,pt.y,pt.z);
      b.uv.push(u,k===2?1-(id+1-v*.98-.01)/8:v);
    }
    b.i.push(n,n+1,n+2,n,n+2,n+3);
  }
  function wheel(x,s,y,r){
    const z=r;
    sheet(3,x,s*(y-.105),.018,1.87*r,1.42*r,0);
    for(const [d,size,c] of [[-.004,1,rubber],[.008,.719,black],[.027,.592,metal],[.04,.45,ink],[.054,.29,0xadb0a6]]){
      line([x,s*(y-.235),z],[x,s*(y+d),z],r*size,c);
    }
    for(let j=0;j<6;j++)oval(x+.356*r*cos(j*PI/3),s*(y+.047),z+.356*r*sin(j*PI/3),.018,.013,.018,metal);
  }
  function bus(x,y,route){
    place(x,y,0,PI);
    sheet(3,0,0,.012,12.8,3.48,0);
    const scarlet=route?0xab3024:0xc13a27;
    // Short two-axle body, red lower apron, cream upper saloon, curved cap.
    panel(0,.373,9.89,2.241,.818,.194,scarlet);
    panel(0,1.181,9.89,2.241,2.961,.194,cream);
    panel(0,4.103,9.8,2.189,.176,.241,cream);
    panel(0,4.246,9.59,2.085,.076,.31,0xe7d5af);
    panel(0,2.347,9.981,2.345,.056,.197,0x974235);
    panel(0,1.082,9.964,2.324,.052,.169,metal);
    for(const s of [-1,1]){
      const side=(x,z,w,h,c,d=1.179,k=0)=>box(x,s*d,z,w,.033,h,c,0,k);
      for(const z of [1.743,3.433]){
        for(let i=0;i<8;i++){
          const u=-4.092+i*1.168;
          side(u,z,1.104,1.008,ink);
          side(u,z,1.028,.928,i%4===1?0x425561:0x354b57,1.198,1);
          side(u,z+.228,1.071,.036,metal,1.213);
          side(u+.12,z+.359,.029,.214,metal,1.217);
        }
      }
      side(0,4.08,9.573,.05,metal);
      side(-.235,2.609,5.38,.391,scarlet);
      sheet(2,-.235,s*1.204,2.609,5.284,.35,s>0?PI:0,2);
      for(const u of [-3.154,2.69]){
        line([u,s*1.155,.504],[u,s*1.185,.504],.558,0x202221);
        wheel(u,s,1.25,.503);
        for(let j=0;j<9;j++){
          const a=(.5+j)*PI/9;
          box(u+.578*cos(a),s*1.193,.492+.578*sin(a),.213,.058,.046,metal,0,0,PI/2-a);
        }
      }
      for(const z of [.411,.447])box(4.955*s,0,z,.128,2.374,.097,metal);
      for(const z of [1.745,3.429])for(const t of [-1,1]){
        box(s*5.013,.534*t,z,.046,1.025,.993,ink);
        box(s*5.043,.534*t,z,.028,.941,.918,0x334650,0,1);
        if(z<2)line([s*5.073,.283*t,1.27],[s*5.073,.918*t,1.678],.016,ink);
      }
      box(5.008,0,2.596,.053,2.064,.441,ink);
      line([5.051,s*.864,.773],[5.132,s*.864,.773],.134,metal);
      line([5.127,s*.864,.773],[5.145,s*.864,.773],.097,0xf2e8c9);
      box(-5.021,.965*s,.823,.048,.117,.262,red);
      line([4.73,s*1.144,2.146],[4.823,s*1.423,2.238],.023,ink);
      box(4.822,s*1.418,2.111,.088,.156,.308,seal);
      for(let j=0;j<5;j++)side(-4.34,.557+.092*j,.693,.043,ink);
    }
    for(const u of [-.59,4.093]){
      box(u,1.21,1.271,1.117,.062,1.931,ink);
      for(const t of [-1,1]){
        box(u+.253*t,1.251,1.436,.421,.033,1.401,0x263a45,0,1);
        box(u+.25*t,1.267,.576,.417,.031,.237,scarlet);
      }
    }
    for(let j=0;j<9;j++)box(5.034,0,.583+j*.052,.078,1.144,.029,j%2?metal:ink);
    box(5.076,0,.513,.046,.513,.116,0xe1d8c4);
    sheet(2,5.053,0,2.596,2.025,.407,PI/2,route);
  }
  function taxi(x,y,a=PI){
    place(x,y,0,a);sheet(3,0,0,.013,6.03,2.515,0);
    panel(0,.229,4.561,1.626,.525,.131,0xc33429);
    panel(-.098,.738,2.68,1.518,.136,.045,0xb82925);
    // Sloping windscreens, bright rain gutters, red doors and silver roof.
    panel(-.196,1.337,1.952,1.376,.089,.179,0xc7ced0);
    box(-.191,0,1.095,1.993,1.446,.524,0x273c48,0,1);
    for(const s of [-1,1]){
      for(const t of [-1,1]){
        const u=1.473*t;
        wheel(u,s,.899,.315);
        for(let j=0;j<10;j++){
          const q=PI*(j+.5)/10;
          box(u+.349*cos(q),s*.857,.312+.349*sin(q),.112,.034,.031,0x792823,0,0,PI/2-q);
        }
        box(t*2.322,.574*s,.599,.047,.414,.158,t>0?0xeee6c8:0xac211a);
        box(t*2.337,.795*s,.599,.031,.076,.153,0xe5a338);
        box(.936*t,.856*s,.716,.177,.045,.032,metal);
      }
      box(-.003,.858*s,.419,2.188,.054,.059,ink);
      box(-.105,.858*s,.602,.019,.023,.444,0x752625);
      box(-.147,.745*s,1.094,.071,.072,.543,ink);
      windowReturn(.79,.735*s,.812,1.33,1.367,0x344952);
      windowReturn(-1.149,.735*s,.812,-1.618,1.367,0x344952);
      box(-.201,.746*s,1.33,2.043,.065,.042,metal);
      box(.886,s*.918,1.004,.168,.176,.096,ink);
      box(.458,s*.859,.602,.787,.028,.201,0xc33429);
      sheet(2,.458,.887*s,.602,.781,.187,s>0?PI:0,3);
      const p=s>0?1.345:-1.62,q=s>0?.805:-1.162;
      box((p+q)/2,0,1.088,.047,1.456,Math.hypot(p-q,.553),0x354750,0,1,Math.atan2(q-p,.553));
      for(const u of [-1,1])line([p,.739*u,.812],[q,.704*u,1.364],.041,metal);
      box(2.304*s,0,.328,.134,1.674,.121,seal);
      box(2.346*s,0,.387,.065,1.693,.046,metal);
      box(2.371*s,0,.432,.017,.44,.12,s<0?yellow:white);
    }
    for(let i=0;i<6;i++)box(2.338,0,.52+.032*i,.044,.659,.023,i%2?metal:ink);
    panel(-.12,1.457,.258,.537,.135,.041,0xffe5a5);
    for(const t of [-1,1])sheet(2,-.12+.16*t,0,1.519,.488,.122,t*PI/2,4);
  }
  function windowReturn(x,y,z,l,r,c){
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute([x,y,z,l,y,z,x,y,r],3));
    temp.position.set(0,0,0);temp.rotation.set(0,0,0);temp.scale.setScalar(1);
    geom(g,c,1);
  }
  function person(x,y,a,top,pants,id){
    place(x,y,.126,a);sheet(3,0,0,.017,.811,.639,0);
    const skin=id%2?0xd7a57d:0xc1906d;
    for(const s of [-1,1]){
      const k=.078*s;
      line([0,k,.84],[k,k,.421],.081,pants);
      line([k,k,.45],[k*.7,k,.086],.057,pants);
      oval(k*.7+.049,k,.052,.124,.065,.055,black);
      line([0,.166*s,1.354],[.034,.218*s,1.121],.057,top);
      line([.033,.217*s,1.124],[-k,.22*s,.91],.043,skin);
      oval(-k,.221*s,.9,.049,.051,.066,skin);
    }
    oval(0,0,1.14,.149,.214,.362,top);
    pole(0,0,1.32,.187,.073,skin);
    oval(0,0,1.562,.12,.109,.153,skin);
    oval(-.032,0,1.638,.121,.114,.097,0x292627);
    if(id%2)oval(-.16,0,1.131,.087,.167,.199,0x41372a);
  }
  function shelter(x,y,j){
    place(x,y);
    for(const z of [2.72,2.794])box(0,0,z,8.891,1.694,.077,z<2.78?green:metal);
    for(let i=-2;i<=2;i++){
      const u=2.09*i;
      pole(u,-.419,.119,2.62,.061,green);
      for(const s of [-1,1])line([u,-.409,2.19],[u,s*.687,2.713],.037,green);
      pole(u,-.419,.119,.223,.093,metal);
      if(i<2)box(u+1.047,-.439,1.271,1.977,.04,.295,green);
    }
    for(let i=-1;i<=1;i++){
      box(i*2.086,0,.563,1.766,.497,.104,0x876249);
      for(const t of [-1,1])box(i*2.086+t*.536,0,.35,.094,.319,.458,metal);
    }
    box(-2.37,.817,2.417,3.78,.125,.491,green);
    sheet(2,-2.37,.891,2.417,3.771,.478,PI,5);
    pole(4.817,.152,.12,2.74,.039,red);
    line([4.817,.089,2.704],[4.817,.206,2.704],.323,red);
    line([4.817,.206,2.704],[4.817,.213,2.704],.246,cream);
    box(4.817,.173,2.201,1.121,.078,.346,red);
    sheet(2,4.817,.225,2.203,1.091,.302,PI,6+j);
    pole(-4.855,0,.122,.795,.205,0xe38030);
    pole(-4.855,0,.919,.099,.216,ink);
    pole(-4.855,0,1.014,.041,.209,0xe38030);
  }
  // Lay-bys flank the unobstructed route from the crossing to the pier.
  place();
  const x0=-25.55;
  for(const [a,b] of [[-54,x0-2.04],[x0+2.04,54]]){
    box((a+b)/2,19.127,.049,b-a,2.21,.148,0xadafa9);
    for(let x=a+.1;x<b;x+=1.2)box(x,19.123,.126,.018,2.181,.009,0x898981);
    for(let i=0;i<2;i++)box((a+b)/2,20.38+i*.194,.008,b-a,.087,.013,yellow);
  }
  for(let k=0;k<20;k++){
    box(x0-2.12,20.697+.835*k,.022,.117,.498,.017,yellow);
    box(x0+2.12,20.697+.835*k,.022,.117,.498,.017,yellow);
  }
  for(const x of [-51.7,-28.769,-22.17,10.116,43.127]){
    pole(x,19.791,.128,.293,.13,ink);
    pole(x,19.791,.366,.512,.087,green);
    pole(x,19.791,.874,.086,.089,white);
  }
  for(const x of [-52.7,7.75,51.24]){
    pole(x,18.979,.128,5.966,.068,0x52615e);
    pole(x,18.979,.128,1.115,.147,green);
    line([x,18.98,6.036],[x,20.675,6.579],.053,metal);
    box(x,20.94,6.589,.416,1.164,.159,metal);
    box(x,20.94,6.498,.351,.979,.046,0xeae7d3);
  }
  for(const x of [-39.585,15.47,45.189]){
    for(let i=-2;i<=2;i++)pole(x+1.345*i,20.118,.127,.925,.038,green);
    for(const h of [.55,1.037])line([x-2.69,20.118,h],[x+2.69,20.118,h],.033,green);
  }
  bus(-12.493,22.326,0);bus(30.82,22.326,1);
  taxi(-34.381,22.023);taxi(-45.771,22.023);taxi(9.136,29.762,0);
  shelter(-13.82,19.043,0);shelter(29.569,19.043,1);
  const coats=[0xab6449,0x4d767b,0x596d85,0xddd8c8,0xcb9e58,0x5f6753];
  [[-32.33,18.768],[-31.314,18.942],[-48.147,19.096],[-21.695,18.55],[-19.736,19.411],
    [-9.712,19.712],[-10.846,19.598],[11.698,18.951],[25.491,19.638],[28.64,19.646],
    [30.513,19.619],[32.54,19.677],[36.157,18.766],[46.974,18.93]].forEach(([x,y],i)=>
    person(x,y,.713+i*2.427,coats[i%6],i%4?0x303c48:0x624940,i));
  const shadow=document.createElement('canvas');shadow.width=shadow.height=96;
  const sh=shadow.getContext('2d'),gradient=sh.createRadialGradient(48,48,0,48,48,48);
  gradient.addColorStop(0,'#0d1017c9');gradient.addColorStop(.68,'#0d10177d');gradient.addColorStop(1,'#0d101700');
  sh.fillStyle=gradient;sh.fillRect(0,0,96,96);
  const letters=new T.CanvasTexture(atlas);letters.encoding=T.sRGBEncoding;letters.anisotropy=8;
  const materials=[new T.MeshPhongMaterial({vertexColors:true,specular:0x1e2223,shininess:27}),
    new T.MeshPhongMaterial({vertexColors:true,shininess:44,specular:0x6f8d9c,side:T.DoubleSide}),
    new T.MeshBasicMaterial({map:letters}),new T.MeshBasicMaterial({map:new T.CanvasTexture(shadow),transparent:true,depthWrite:false})];
  for(let k=0;k<sets.length;k++){
    const b=sets[k],g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(b.p,3));
    if(k<2)g.setAttribute('color',new T.Float32BufferAttribute(b.c,3));
    else g.setAttribute('uv',new T.Float32BufferAttribute(b.uv,2));
    g.setIndex(b.i);g.computeVertexNormals();
    const m=new T.Mesh(g,materials[k]);
    m.name=['Vehicles and shelters','Windows','Destination blinds','Contact shadows'][k];
    m.castShadow=k<2;m.receiveShadow=k<2;root.add(m);
  }
  return root;
};
