// Main sports ground, HUST. Local axes follow the chain-link boundary
// of OSM way 98865266. Grandstand footprint 104366204, © OpenStreetMap
// contributors, ODbL https://www.openstreetmap.org/copyright
// https://sjic.hust.edu.cn/info/1151/13857.htm (basket supports, perimeter)
// https://www.sohu.com/a/512434997_121124317 (central field aerials)
// Dimensions of fittings and the distant track are visual estimates.
window.buildCampusCourts=function(T,scene,courts){
  'use strict';
  const area=new T.Group(),pi=Math.PI,angle=.09745;
  area.name='中心操场';
  area.position.set(64.23,40.33,1.675);
  area.rotation.z=-angle;
  scene.add(area);
  const boxes=[],loops=[],boards=[],nets=[],pitches=[],fence=[],roofs=[];
  const V=(...p)=>new T.Vector3(...p);
  const color=n=>new T.Color(n).convertSRGBToLinear();
  const green=0x428064,white=0xe4e6d9,post=0x275241;
  function batch(name,g,data,options={},cast=false){
    if(!data.length)return;
    const m=new T.InstancedMesh(g,new T.MeshLambertMaterial(options),data.length);
    const ob=new T.Object3D();
    data.forEach(([x,y,z,w,l,h,c,rx=0,rz=0],i)=>{
      ob.position.set(x,-y,z);ob.scale.set(w,l,h);
      if(rx && rx.isQuaternion)ob.quaternion.copy(rx);
      else ob.rotation.set(rx,0,rz,'ZXY');
      ob.updateMatrix();m.setMatrixAt(i,ob.matrix);
      if(c!==null)m.setColorAt(i,color(c));
    });
    m.name=name;m.castShadow=cast;m.receiveShadow=true;
    area.add(m);
  }
  function box(...p){boxes.push(p);}
  function bar(a,b,r,c){
    const d=V(b[0]-a[0],a[1]-b[1],b[2]-a[2]);
    const h=d.length(),q=new T.Quaternion().setFromUnitVectors(V(0,0,1),d.normalize());
    box((a[0]+b[0])/2,(a[1]+b[1])/2,(a[2]+b[2])/2,r,r,h,c,q);
  }
  function texture(w,h,draw){
    const el=document.createElement('canvas');
    el.width=w;el.height=h;draw(el.getContext('2d'));
    const tex=new T.CanvasTexture(el);
    tex.encoding=T.sRGBEncoding;tex.anisotropy=8;
    return tex;
  }
  function arc(c,x,y,r,a=0,b=2*pi){
    c.beginPath();c.arc(x,y,r,a,b);c.stroke();
  }
  const surface=texture(768,1536,c=>{
    c.scale(768/15,1536/28);c.translate(7.5,0);
    c.fillStyle='#387fbb';c.fillRect(-7.5,0,15,28);
    c.lineWidth=.067;c.strokeStyle='#d8e4dd';
    c.strokeRect(-7.46,.04,14.92,27.92);
    c.fillStyle='#d8e4dd';c.fillRect(-7.5,13.97,15,.06);arc(c,0,14,1.8);
    for(let i=0;i<2;i++){
      c.fillStyle='#8399a6';c.fillRect(-2.45,0,4.9,5.8);c.strokeRect(-2.45,.04,4.9,5.76);
      arc(c,0,5.8,1.8,0,pi);c.setLineDash([.27,.2]);arc(c,0,5.8,1.8,pi,pi*2);c.setLineDash([]);
      arc(c,0,1.575,1.25,0,pi);
      c.beginPath();c.moveTo(6.6,0);c.arc(0,1.575,6.75,.2112,pi-.2112);c.lineTo(-6.6,0);c.stroke();
      c.fillStyle='#e1e3d9';
      for(const s of [-1,1])for(const j of [1.75,2.6,3,3.85,4.7])c.fillRect(2.45*s,j,.17*s,.06);
      c.translate(0,28);c.rotate(pi);
    }
    c.fillStyle='#28304626';
    for(let i=0;i<61;i++)c.fillRect(-7.5+i*.25,0,.007,28);
    for(let i=0;i<113;i++)c.fillRect(-7.5,i*.25,15,.007);
  });
  box(37,94.5,-.043,74,189,.076,0x8f9a98);
  // The gate aprons meet Dong'er Road and the perimeter drain.
  for(const gate of [2,23,43])box(-2.27,gate*3.15+1.575,-.043,4.55,3.2,.088,0xbcb9a9);
  box(1.15,94.5,0,.162,188.9,.008,0x626e70);
  for(let i=0;i<126;i++)box(1.15,.75+i*1.5,.008,.168,.032,.01,0xb5b9b2);
  const toLocal=([x,y])=>[(x-64.23)*Math.cos(angle)-(y-40.33)*Math.sin(angle),
                          (64.23-x)*Math.sin(angle)+(40.33-y)*Math.cos(angle)];
  for(const ring of courts){
    const [a,b,c]=ring.map(toLocal),x=(a[0]+c[0])*.5,y=(a[1]+c[1])*.5,l=b[1]-a[1];
    pitches.push([x,y,.009,c[0]-b[0],l,1,null]);
    for(const s of [-1,1]){
      const base=y+s*(l/2+.73),at=d=>base-d*s;
      box(x,base,.061,.53,.55,.122,0x858b81);
      box(x,base,1.91,.195,.19,3.8,green);
      box(x,at(.94),3.045,.142,2.04,.158,green);
      const by=at(1.94);
      for(const u of [-1,1]){
        bar([x,base,3.72],[x+u*.68,by,3.82],.045,green);
        bar([x,at(.75),3.08],[x+u*.53,by,3.61],.046,green);
        box(x+u*.875,by,3.45,.05,.065,1.08,white);
        box(x,by,3.45+u*.509,1.79,.065,.05,white);
        box(x+u*.287,by-.04*s,3.28,.039,.013,.46,white);
        box(x,by-.04*s,3.28+u*.21,.612,.013,.039,white);
      }
      boards.push([x,by,3.45,1.74,.032,1.04,null]);
      box(x,at(2.04),3.019,.14,.226,.07,0xa5432a);
      loops.push([x,at(2.32),3.05,.225,.225,.225,0xbc4829]);
      nets.push([x,at(2.32),2.858,1,1,1,white,pi/2]);
    }
  }
  // Western fence, continuous low seating and three pedestrian openings.
  for(let i=0;i<=60;i++){
    const y=i*3.15;
    box(0,y,2.13,.081,.081,4.26,post);
    if(i===60 || [2,23,43].includes(i))continue;
    box(-.258,y+1.575,.032,.503,3.15,.185,0xb6b3a6);
    for(const z of [.46,4.15])box(0,y+1.575,z,.051,3.15,.055,post);
    for(let k=0;k<2;k++)box(.32+k*.35,y+1.575,.18-k*.081,.66,3.15,.41-k*.16,0xb1b0a6);
    fence.push([0,y+1.575,2.26,3.15,3.77,1,null,pi/2,pi/2]);
    if(i%5===0){
      box(1.36,y,4.51,.123,.123,9.02,0xa3a7a2);
      box(1.65,y,8.9,.7,.119,.115,0x6a6964);
      box(1.95,y,8.84,.127,.668,.36,0xebe9db,0,0);
    }
  }
  const mesh=texture(256,256,c=>{
    c.strokeStyle='#234d41';c.lineWidth=1.8;
    for(let i=-8;i<=16;i++)for(const s of [-1,1]){
      c.beginPath();c.moveTo(i*32,0);c.lineTo(i*32+s*256,256);c.stroke();
    }
  });
  mesh.wrapS=mesh.wrapT=T.RepeatWrapping;mesh.repeat.set(3,4);
  // South end: six short red pitches visible across the width of the enclosure.
  for(let i=0;i<6;i++){
    const x=7+i*12;
    box(x,178,.008,10.96,18,.012,0xbc535f);
    for(const s of [-1,1]){
      box(x+s*4.5,178,.023,.07,17.95,.015,white);
      box(x,178+s*8.93,.023,9,.07,.015,white);
      box(x,178+s*3,.023,9,.07,.015,white);
      box(x+s*5,178,1.24,.082,.082,2.48,green);
    }
    box(x,178,2.38,10,.025,.055,white);
  }
  // White modular roof facing the running track. Keep ground-level aisles open.
  for(let i=0;i<15;i++){
    const y=69.21+7.93*i;
    for(let k=0;k<12;k++){
      const h=.22+k*.305;
      box(84.95-k*.89,y,h*.5,.897,7.91,h,0xb0b0a7);
      box(84.94-k*.89,y,h,.76,7.2,.084,0x809aa9);
    }
    box(74.47,y,5.37,.21,7.93,.82,0xb8b8b3);
    box(74.17,y,3.84,.085,7.91,.155,0x626e6b);
    box(74.17,y,4.65,.078,7.91,.076,0x796f64);
    box(73.38,y,.017,1.08,7.93,.044,0xafafa5);
    for(const x of [73.98,85.26])box(x,y,7.88,.13,7.93,.186,white);
    for(let j=0;j<4;j++)box(74.17,y-2.97+j*1.98,4.21,.047,.047,.9,0x626e6b);
    for(const s of [-1,1]){
      const z=y+s*1.98;
      roofs.push([80.2,z,8.25,13.9,4.04,.152,white,s*.157]);
      bar([74.51,z,7.84],[87,z,8.15],.095,0x777b7c);
    }
    for(const x of [74.51,84.97]){
      box(x,y-3.88,4,.28,.28,8,white);
      bar([x,y-3.88,6.37],[x,y-1.63,8.1],.108,white);
      bar([x,y-3.88,6.37],[x,y-6.13,8.1],.108,white);
    }
  }
  const track=texture(1024,2048,c=>{
    c.translate(512,1024);c.scale(9.48,9.48);
    c.fillStyle='#5b8892';c.fillRect(-54,-108,108,216);
    function oval(r){
      c.beginPath();c.arc(0,-42,r,pi,2*pi);c.arc(0,42,r,0,pi);c.closePath();
    }
    c.fillStyle='#a55549';oval(50);c.fill();
    c.strokeStyle='#e1bfb4';c.lineWidth=.106;
    for(let i=0;i<=8;i++){oval(36.5+i*1.22);c.stroke();}
    for(let i=0;i<14;i++){
      c.fillStyle=i%2?'#66844c':'#759553';c.fillRect(-34,-52.5+i*7.5,68,7.52);
    }
    c.strokeStyle='#e3e6cb';c.lineWidth=.16;
    c.strokeRect(-34,-52.5,68,105);arc(c,0,0,9.15);
    for(const s of [-1,1]){
      c.strokeRect(-20.16,s*52.5,40.32,-s*16.5);
      c.strokeRect(-9.16,s*52.5,18.32,-s*5.5);
    }
    c.fillStyle='#e3e6cb';c.fillRect(-34,-.08,68,.16);
  });
  for(const s of [-1,1]){
    const y=103+s*52.5;
    box(141,y,2.44,7.42,.12,.12,white);
    for(const u of [-1,1])box(141+u*3.66,y,1.22,.12,.12,2.44,white);
  }
  batch('田径场与足球场',new T.PlaneGeometry(),[[141,103,0,108,216,1,null]],{map:track});
  batch('篮球场地',new T.PlaneGeometry(),pitches,{map:surface});
  batch('绿架、底座与看台',new T.BoxGeometry(),boxes,{},true);
  batch('看台顶棚',new T.BoxGeometry(),roofs,{},true);
  batch('链网',new T.PlaneGeometry(),fence,{map:mesh,side:T.DoubleSide,transparent:true,opacity:.58,depthWrite:false});
  batch('篮板',new T.BoxGeometry(),boards,{transparent:true,color:0xb8cfca,opacity:.31,depthWrite:false});
  batch('篮圈',new T.TorusGeometry(1,.051,5,20),loops);
  batch('篮网',new T.CylinderGeometry(.216,.139,.384,12,4,true),nets,{wireframe:true,transparent:true,opacity:.66});
  return area;
};
