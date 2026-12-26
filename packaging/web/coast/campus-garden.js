// Eye Lake, north bank. Illustrative geometry from the public campus landscape
// photograph and the garden album https://www.meipian.cn/5l4fwklw
// Position follows OSM 1194992502. Stone profiles and step dimensions inferred.
window.addCampusGardenDetails=function(T,scene){
  'use strict';
  const garden=new T.Group(),{PI,sin,cos}=Math;
  garden.name='世界文化名人园';
  garden.position.set(-22.12,41.99,1.617);
  scene.add(garden);
  let seed=1998;
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=512;
  const ctx=canvas.getContext('2d'),pixels=ctx.createImageData(512,512);
  for(let i=0;i<512*512;i++){
    const x=i%512,y=i>>9;
    const wave=sin((x+y*.3)*.048+sin(y*.07)*.7+sin(x*.12)*.38);
    const v=227+rand()*23+6*wave-13*Math.pow(Math.abs(wave),24)-18*(rand()>.986);
    pixels.data.set([v,v,v,255],4*i);
  }
  ctx.putImageData(pixels,0,0);
  const marble=new T.CanvasTexture(canvas);
  marble.encoding=T.sRGBEncoding;
  marble.wrapS=marble.wrapT=T.RepeatWrapping;
  const batches=[[],[]],scratch=new T.Object3D();
  const clay=0xd8cabb,ivory=0xeee2cf,base=0xbfb1a1;
  function put(k,x,y,z,a,w,d,h,c){
    scratch.position.set(x,y,z);scratch.rotation.set(0,0,a);
    scratch.scale.set(w,d,h);scratch.updateMatrix();
    batches[k].push([scratch.matrix.clone(),new T.Color(c).convertSRGBToLinear()]);
  }
  const post=(x,y,z,r,h,c)=>put(0,x,y,z,0,r,r,h,c);
  for(let j=0;j<3;j++){
    const r=8.08-.355*j,z=.118*j;
    post(0,0,z+.041,r,.126,base);
    post(0,0,z+.097,r+.015,.048,0xdad5c7);
    post(0,0,z+.068,r+.002,.015,0x807870);
  }
  const R=6.48,span=.603,start=-1.16;
  const polar=(a,r,z)=>[r*cos(a),r*sin(a),z];
  for(let j=0;j<10;j++){
    const a=start+j*span,x=R*cos(a),y=R*sin(a);
    put(1,x,y,.433,a,.687,.687,.158,base);
    for(const [z,r,h,c] of [[.546,.338,.088,clay],[.617,.293,.065,ivory],
        [1.699,.253,2.109,ivory],[2.738,.288,.125,clay],[2.825,.337,.078,base]])
      post(x,y,z,r,h,c);
    put(1,x,y,2.877,a,.747,.786,.111,ivory);
  }
  const pos=[],uv=[],colors=[],indices=[];
  function quad(points,c,w=1,h=1){
    const i=pos.length/3,col=new T.Color(c).convertSRGBToLinear();
    for(const p of points){pos.push(...p);colors.push(col.r,col.g,col.b);}
    uv.push(0,0,w,0,w,h,0,h);
    indices.push(i,i+1,i+2,i,i+2,i+3);
  }
  function band(r0,r1,z0,z1,c,seams){
    const n=9*18,da=9*span/n;
    for(let i=0;i<n;i++){
      const a=start+i*da,b=a+da;
      const p=(u,r,z)=>polar(u,r,z);
      for(const r of [r0,r1])
        quad([p(a,r,z0),p(b,r,z0),p(b,r,z1),p(a,r,z1)],c,.156,(z1-z0)*.51);
      for(const z of [z0,z1])
        quad([p(a,r0,z),p(b,r0,z),p(b,r1,z),p(a,r1,z)],c,.21,.4);
      if(i===0||i===n-1){
        const u=i?b:a;
        quad([p(u,r0,z0),p(u,r1,z0),p(u,r1,z1),p(u,r0,z1)],c);
      }
      if(seams&&i%6===0)put(1,...p(a,R,(z0+z1)/2),a,r1-r0+.012,.012,z1-z0,0xab9e8c);
    }
  }
  band(6.132,6.828,2.91,2.999,0xb4a492);
  band(6.185,6.775,2.999,3.109,ivory);
  band(6.208,6.752,3.109,4.712,0xead6c4,true);
  band(6.17,6.79,4.712,4.792,base);
  band(6.09,6.87,4.792,4.896,ivory);
  const g=new T.BufferGeometry();
  for(const [key,array,size] of [['position',pos,3],['color',colors,3],['uv',uv,2]])
    g.setAttribute(key,new T.Float32BufferAttribute(array,size));
  g.setIndex(indices);g.computeVertexNormals();
  const wall=new T.Mesh(g,new T.MeshStandardMaterial({side:T.DoubleSide,vertexColors:true,map:marble,roughness:.78}));
  wall.name='弧形大理石墙';garden.add(wall);
  // Nine low-relief medallions. At lake-view distance only the bronze
  // silhouettes are distinguishable. No unverified inscriptions are copied.
  const names=['老子','孔子','苏格拉底','屈原','张衡','牛顿','歌德','爱因斯坦','鲁迅'];
  const bronze=new T.MeshStandardMaterial({color:0xa17c44,metalness:.31,roughness:.55});
  const rim=new T.TorusGeometry(.47,.026,7,40);
  const ring=new T.InstancedMesh(rim,bronze,9);
  ring.name='名人浮雕';garden.add(ring);
  function cameo(){
    // Shallow bust outlined against the patinated relief field.
    const profile=new T.Shape();
    profile.moveTo(-.28,-.261);
    profile.quadraticCurveTo(-.264,-.2,-.132,-.141);
    profile.lineTo(-.105,-.058);
    profile.bezierCurveTo(-.324,.387,.139,.417,.15,.162);
    profile.lineTo(.151,.094);profile.lineTo(.205,.013);
    profile.lineTo(.163,.004);profile.lineTo(.141,-.094);
    profile.lineTo(.066,-.106);profile.lineTo(.07,-.154);
    profile.quadraticCurveTo(.274,-.215,.293,-.26);
    profile.quadraticCurveTo(.056,-.409,-.28,-.261);
    return new T.ExtrudeGeometry(profile,{depth:.035,bevelSize:.014,
      bevelThickness:.012,bevelSegments:2,curveSegments:10});
  }
  const relief=new T.InstancedMesh(cameo(),new T.MeshStandardMaterial({
    color:0xe1b569,metalness:.21,roughness:.59}),9);
  relief.name='人物轮廓';relief.userData.names=names;garden.add(relief);
  for(let i=0;i<9;i++){
    const a=start+(i+.5)*span;
    scratch.scale.set(1,1,1);
    scratch.rotation.set(0,0,a+PI/2);
    scratch.rotateX(PI/2);
    scratch.position.set(...polar(a,6.801,3.96));scratch.updateMatrix();
    ring.setMatrixAt(i,scratch.matrix);
    relief.setMatrixAt(i,scratch.matrix);
    put(1,...polar(a,6.768,3.965),a,.065,1.045,1.095,0x86653b);
  }
  const stone=new T.MeshStandardMaterial({map:marble,roughness:.8});
  batches.forEach((batch,k)=>{
    const section=new T.InstancedMesh(k?new T.BoxGeometry():new T.CylinderGeometry(1,1,1,72).rotateX(PI/2),
      stone,batch.length);
    batch.forEach(([mat,col],j)=>{section.setMatrixAt(j,mat);section.setColorAt(j,col);});
    section.name=k?'石板与收边':'石柱与台阶';garden.add(section);
  });
  garden.traverse(o=>{if(o.isMesh)o.castShadow=o.receiveShadow=true;});
  garden.view={name:'名人园',eye:[-20.2,24.6,3.54],look:[-22.12,41.99,4.25]};
  return garden;
};

