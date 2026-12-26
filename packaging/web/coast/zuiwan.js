// Zuiwan Pavilion and its immediate garden, a local visual study.
// The building and causeway are native Z-up glTF, water level is zero.
// Existing CC0 Poly Haven scans supply the campus canopy and understory.
window.buildZuiwan=async function(T,scene){
  'use strict';
  const V=(...p)=>new T.Vector3(...p);
  const PI=Math.PI,tau=PI*2,{sin,cos}=Math;
  const model=window.MarineRefit.load('zuiwan');
  const loader=new T.TextureLoader(),clock={value:0},maps=[];
  let seed=1919;
  const random=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
  const C=n=>new T.Color(n).convertSRGBToLinear();
  const tex=(url,color=true)=>{
    let ready;
    maps.push(new Promise(done=>{ready=done;}));
    const value=loader.load('coast/'+url,ready,undefined,ready);
    if(color)value.encoding=T.sRGBEncoding;
    value.wrapS=value.wrapT=T.RepeatWrapping;
    value.anisotropy=2;
    return value;
  };
  const stone=tex('concrete_Diffuse.jpg'),rough=tex('rock_Diffuse.jpg');
  const bark=tex('island_tree_01_diff_1k.jpg');
  // A sprig carries many smaller leaves. This keeps a full-size tree in scale
  // while limiting overdraw and preserving silhouettes against the sky.
  function twigs(){
    const canvas=document.createElement('canvas');
    canvas.width=canvas.height=384;
    const c=canvas.getContext('2d');
    let seed=285;
    const rnd=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
    function sprig(x,y,a,len,n,broad){
      const dx=sin(a)*len,dy=-cos(a)*len;
      c.strokeStyle='#534933';c.lineWidth=broad;
      c.beginPath();c.moveTo(x,y);c.lineTo(x+dx,y+dy);c.stroke();
      for(let i=0;i<n;i++){
        const t=(i+.5)/n,turn=a+(i%2?1:-1)*(.46+.88*rnd());
        const u=x+t*dx,v=y+t*dy;
        c.save();c.translate(u,v);c.rotate(turn);
        const size=22+38*rnd(),width=size*(.30+.18*rnd());
        const hue=69+24*rnd(),lightness=26+18*rnd();
        const fill=c.createLinearGradient(-width*.6,0,width*.7,-size);
        fill.addColorStop(0,'hsl('+hue+',37%,'+(lightness-8)+'%)');
        fill.addColorStop(.53,'hsl('+hue+',43%,'+lightness+'%)');
        fill.addColorStop(1,'hsl('+hue+',52%,'+(lightness+12)+'%)');
        c.fillStyle=fill;c.beginPath();c.moveTo(0,0);
        c.quadraticCurveTo(-width,-size*.37,-size*.06,-size);
        c.quadraticCurveTo(width,-size*.67,0,0);c.fill();
        c.strokeStyle='rgba(255,243,153,.24)';c.lineWidth=1.5;
        c.beginPath();c.moveTo(0,0);c.lineTo(.02*size,-size*.86);c.stroke();c.restore();
      }
    }
    c.strokeStyle='#61452d';c.lineWidth=3;c.beginPath();c.moveTo(191,382);c.lineTo(191,35);c.stroke();
    for(let i=0;i<15;i++){
      const t=i/15;
      sprig(191,349-249*t,(i%2?-1:1)*(.71+.59*rnd()),151-72*t,15-Math.round(t*4),2);
    }
    sprig(191,121,0,85,9,3);
    const tree=new T.CanvasTexture(canvas);
    tree.encoding=T.sRGBEncoding;
    return tree;
  }
  const leaves=twigs();
  const grass=tex('grass_medium_01_diff_1k.jpg'),cut=tex('grass_medium_01_alpha_1k.jpg',false);
  function geometry(pos,index,rgb,uv){
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(pos,3));
    if(rgb)g.setAttribute('color',new T.Float32BufferAttribute(rgb,3));
    if(uv)g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
    g.setIndex(index);g.computeVertexNormals();
    return g;
  }
  async function scan(name,thin=1){
    const response=await fetch('coast/'+name+'.mesh');
    if(!response.ok)throw new Error(name+' '+response.status);
    const data=await response.arrayBuffer(),n=new DataView(data).getUint32(0,true);
    const vertices=new Float32Array(data,4,n*8);
    const index=new Uint16Array(data,4+n*32);
    if(name.startsWith('leaf')){
      // Decimate entire crossed leaf cards, never random triangles. Preserve
      // individual sprig centres while merging scanned leaves into branches.
      const points=[],uv=[],idx=[],rgb=[];
      let high=0;
      for(let i=2;i<vertices.length;i+=8)high=Math.max(high,vertices[i]);
      for(let j=0;j<n;j+=4*thin){
        const k=points.length/3,d=Math.sqrt(thin)*1.06;
        for(let i=0;i<4;i++){
          for(let axis=0;axis<3;axis++){
            const mid=(vertices[j*8+axis]+vertices[j*8+16+axis])*.5;
            points.push(mid+(vertices[(j+i)*8+axis]-mid)*d);
          }
          const light=.51+vertices[(j+i)*8+2]/high*.91;
          rgb.push(light,light,light*.87);
          uv.push(i>1?1:0,i===1||i===2?1:0);
        }
        idx.push(k,k+1,k+2,k,k+2,k+3);
      }
      return geometry(points,idx,rgb,uv);
    }
    const g=new T.BufferGeometry(),b=new T.InterleavedBuffer(vertices,8);
    for(const [k,size,i] of [['position',3,0],['normal',3,3],['uv',2,6]]){
      g.setAttribute(k,new T.InterleavedBufferAttribute(b,size,i));
    }
    g.setIndex(new T.BufferAttribute(index,1));
    return g;
  }
  const pending=Promise.all([scan('leaf1',7),scan('leaf3',5),scan('trunk1'),scan('trunk3'),scan('grass1'),scan('grass2')]);
  const group=new T.Group();group.name='镜湖 · 亭畔';scene.add(group);
  const item=new T.Object3D();
  function instances(name,g,m,items){
    if(!items.length)return;
    const mesh=new T.InstancedMesh(g,m,items.length);
    mesh.name=name;
    items.forEach(([x,y,z,a,w,d,h,color,rx=0,ry=0],i)=>{
      item.position.set(x,y,z);
      item.rotation.set(rx,ry,a,'ZYX');
      item.scale.set(w,d,h);item.updateMatrix();
      mesh.setMatrixAt(i,item.matrix);
      if(color)mesh.setColorAt(i,color);
    });
    group.add(mesh);
    return mesh;
  }
  const flat=new T.MeshLambertMaterial({side:T.DoubleSide,vertexColors:true});
  const dark=C(0x495325),light=C(0x87923b),stoneHue=C(0xadb0a2);
  const rocks=[],sites=[[],[]],low=[],bunch=[[],[]];
  // Shoreline vertices and road centreline, projected to the east pavilion.
  // © OpenStreetMap contributors, ODbL. https://www.openstreetmap.org/copyright
  // Ways 103495730, 103495757, 97079457. X east, Y north, metres.
  const east=[[-34.48,36.74],[-40.15,30.97],[-41.06,19.57],[-41.32,-6.3],[4.7,-49.16],[25.24,-52.03],[35.53,-46.4],[37.97,-34.29],[39.2,-19.95],[24.88,6.12],[5.28,23.92],[-8.74,26.62],[-26.25,31.09],[-29.72,34.81]];
  // Ease back the near edge by 1.1 m for the view over the lotus stones.
  const west=[[-59.79,49.13],[-149.57,60.52],[-159.47,60.56],[-166.43,58.89],[-169.39,55.95],[-172.48,50.18],[-171.18,46.09],[-161.28,36.23],[-127.17,13.56],[-103.74,4.08],[-90.09,-2.33],[-66.19,-4.9]];
  const road=[[-38.8,174.71],[-41.42,149.75],[-50.36,64.13],[-51.67,51.7],[-52.55,43.21],[-58.41,-12.88],[-64.07,-66.98],[-69,-119],[-71.13,-143.4]];
  // Allow the narrow indentation at the actual bridge landing, omitted in
  // the generalized water polygon, by retaining the measured bends.
  east.splice(9,0,[33.17,-2.1],[31.06,4.4],[27.85,5.13]);
  // Register the west photograph and camera together to way 838111741.
  // The stone path approaches the west pavilion from its northwest shore.
  const phi=96.4*PI/180,ratio=.925;
  const wx=(x,y,z=0)=>[-141.39+ratio*(cos(phi)*(x+140.3)-sin(phi)*(y-47)),
                        41.74+ratio*(sin(phi)*(x+140.3)+cos(phi)*(y-47)),ratio*z];
  const masonry=[],courses=[];
  const land=new T.Shape([[-380,-240],[-380,300],[280,300],[280,-240]].map(([x,y])=>new T.Vector2(x,y)));
  const profile=[[.04,-.58],[.055,.15],[.066,.82],[.29,1.08],[1.1,1.36],[3.6,1.62],[4.4,1.62]];
  const throat=(x,y)=>Math.abs(x+57.08-.1045*y)<5.82;
  const landing=(x,y)=>x>25&&x<33&&y>2&&y<13;
  const bank=(x,y)=>x> -155&&x< -145&&y>57&&y<64;
  function shore(line){
    // Use a miter at each map vertex, then interpolate between neighbouring
    // miters. Parallel courses meet exactly even along oblique shoreline.
    const n=line.length,points=[],miters=[];
    const edge=i=>{
      const a=line[(i+n)%n],b=line[(i+n+1)%n];
      return V(b[1]-a[1],a[0]-b[0],0).normalize();
    };
    for(let j=0;j<n;j++){
      const l=edge(j-1),r=edge(j),outer=l.clone().add(r).multiplyScalar(1/Math.max(.61,1+l.dot(r)));
      const a=V(...line[j],0),b=V(...line[(j+1)%n],0);
      miters.push(outer);
      const count=Math.max(1,Math.round(a.distanceTo(b)/1.27));
      const next=edge(j+1).add(r).multiplyScalar(1/Math.max(.61,1+edge(j+1).dot(r)));
      for(let k=0;k<count;k++)points.push([a.clone().lerp(b,k/count),outer.clone().lerp(next,k/count)]);
    }
    land.holes.push(new T.Path(line.map(([x,y],j)=>new T.Vector2(x+4.37*miters[j].x,y+4.37*miters[j].y))));
    const N=points.length;
    function at(k,d,h){
      const [p,l]=points[k%N],q=p.clone().addScaledVector(l,d);
      q.z=h;return q;
    }
    for(const [i0,i1,map] of [[0,3,stone],[3,4,rough],[4,5,stone],[5,6,rough]]){
      const pos=[],rgb=[],uv=[],idx=[];
      for(let j=i0;j<=i1;j++)for(let k=0;k<=N;k++){
        const p=at(k,...profile[j]);
        const tint=map===rough?dark.clone().lerp(light,.4+.4*sin(k*.25+j*2)):stoneHue.clone();
        tint.multiplyScalar((map===rough?1.43:1.06)*(.86+random()*.28)*(j<2?.51:.95));
        pos.push(p.x,p.y,p.z);rgb.push(tint.r,tint.g,tint.b);
        uv.push(p.x/4,p.y/4+p.z*.24);
        const l=pos.length/3-1;
        if(j>i0&&k>0)idx.push(l-N-2,l-1,l,l-N-2,l,l-N-1);
      }
      const m=new T.MeshLambertMaterial({map,vertexColors:true,side:T.DoubleSide});
      group.add(new T.Mesh(geometry(pos,idx,rgb,uv),m));
    }
    for(let k=0;k<N;k++){
      const p=at(k,0,1),q=at(k+1,0,1),m=p.clone().lerp(q,.5);
      const angle=Math.atan2(q.y-p.y,q.x-p.x),w=p.distanceTo(q);
      const nx=-sin(angle),ny=cos(angle);
      for(let j=0;j<4;j++){
        const h=.225,split=j%2?1:2;
        for(let l=0;l<split;l++){
          const shift=(l+.5-split*.5)*w/split;
          const tone=.83+.32*Math.abs(sin(k*5.21+j*.57+l*.26));
          masonry.push([m.x+nx*.072+ny*shift,m.y+ny*.072-nx*shift,.104+h*j,angle,w/split-.014,.192+.034*tone,h-.008,C(0x93989c).multiplyScalar(tone*(j===0?.67:1))]);
        }
      }
      courses.push([m.x,m.y,.935,angle,w-.009,.367,.118,C(0xabb2ab)]);
      if(k%2===0&&!bank(m.x,m.y)){
        for(let i=0;i<3;i++){
          const v=at(k,.24+random()*.63,.968);
          const s=3.12+random()*3.25;
          bunch[i%2].push([v.x+sin(i*3)*.35,v.y+cos(i*3)*.35,v.z,random()*tau,s,s,s,C(0xc5d088)]);
        }
      }
      if(landing(m.x,m.y)||bank(m.x,m.y))continue;
      if(k%2===0){
        const v=at(k,.59+random()*.48,1.26);
        low.push([v.x,v.y,v.z,random()*tau,.45,.47,.26+random()*.35,C(random()>.5?0x99c890:0xc7bb88)]);
      }
      if(sin(k*.24)<-.31&&line===east)for(let i=0;i<3;i++){
        const b=at(k,-random()*.54,.11);
        rocks.push([b.x,b.y,b.z,random()*tau,.2+random()*.51,.18+random()*.38,.15+random()*.38,C(0x888479),random()*.32]);
      }
      for(let j=0;j<4;j++){
        const b=at(k,.37+random()*.79,1.36),size=3.6+random()*4.5;
        bunch[k%2].push([b.x+random()*.35,b.y,b.z,random()*tau,size,size,size,C(0xc5d16a)]);
      }
    }
    for(const [step,r] of [[8,4.98],[12,16.2],[16,27.3]]){
      for(let k=0;k<N;k+=step){
        const p=at(k,r+random()*3.7,1.53),{x,y}=p;
        if((line===east&&k%4===0&&random()<.28)||landing(x,y)||throat(x,y)||(line===west&&x> -54)||(line===east&&x< -54))continue;
        const id=random()<.31?1:0;
        const size=(id?3.28:1.85)*(.81+random()*.69)*(r>10?1.26:1.09);
        const color=C([0xededc4,0xcde7c1,0xafddca,0xe7d5ab,0xafc289][Math.floor(random()*5)]);
        const far=x< -90&&y<24;
        if(far){
          color.multiplyScalar(.86);
          sites[id].push([x,y,p.z,random()*tau,size*.68,size*.64,size*(.43+.152*random()),color]);
        }else sites[id].push([x,y,p.z,random()*tau,size*.937,size*.91,size*(.946+.28*random()),color]);
        if(r<6)for(let j=0;j<2;j++){
          const b=at(k+j,4.8+random()*6,1.52);
          if(throat(b.x,b.y))continue;
          const sz=.59+random()*.82;
          low.push([b.x,b.y,b.z,random()*tau,sz*1.27,sz,sz*.98,C(random()<.77?0x94be9b:0xb5c087)]);
        }
      }
    }
  }
  shore(east);shore(west);
  const terrain=new T.ShapeGeometry(land),uv=terrain.getAttribute('uv');
  for(let i=0;i<uv.count;i++)uv.setXY(i,uv.getX(i)*.097,uv.getY(i)*.097);
  const base=new T.Mesh(terrain,new T.MeshLambertMaterial({map:tex('forrest_ground_01_diff_1k.jpg'),side:T.DoubleSide}));
  base.material.color.setRGB(.73,1.11,.68);
  base.position.z=1.617;group.add(base);
  // Campus lay-out. Coordinates from the same OSM extract as the two ponds.
  // Heights and window details are visual estimates based on the school
  // buildings and refurbishment documents, not surveyed facade dimensions.
  const buildings=[
    [[[-18.74,85.05],[-17.37,84.89],[-17.71,81.86],[-7.94,80.76],[-7.1,88.21],[16.54,85.54],[16.16,82.1],[14.3,65.69],[-33.51,71.08],[-31.79,86.28],[-25.21,85.54],[-23.76,98.34],[-28.02,98.82],[-26.45,112.68],[-4.74,110.23],[-6.27,96.69],[-17.29,97.93],[-18.74,85.05]],5,'school'], // 103495756 东六楼
    [[[61.44,60.38],[14.3,65.69],[16.16,82.1],[63.28,76.79],[61.44,60.38]],5,'school'], // 103791873 教育科学研究院
    [[[116.54,87.49],[112.83,54.59],[61.44,60.38],[63.54,79.03],[100.34,74.87],[101.95,89.06],[99.18,89.37],[100.97,105.14],[122.17,102.74],[120.4,87.06],[116.54,87.49]],5,'school'], // 103791871 东七楼
    [[[-113.2,155.9],[-118.95,99.92],[-69.06,94.86],[-67.56,109.51],[-107.88,113.6],[-104.76,144.04],[-70.11,140.52],[-69.25,148.96],[-59.97,148.02],[-58.73,160.12],[-73.59,161.63],[-74.59,151.98],[-113.2,155.9]],4,'old'], // 103495732 东三楼
    [[[5.46,123.9],[4.23,111.98],[14.46,110.91],[13.99,106.45],[80.1,99.61],[80.49,103.42],[89.49,102.49],[90.78,115.05],[61.75,118.05],[61.13,112.12],[34.63,114.86],[35.25,120.82],[5.46,123.9]],4,'old'], // 103793033 东四楼
    [[[-5.39,198.73],[-7.33,181.09],[22.45,177.85],[21.14,165.88],[84.63,158.96],[86,171.39],[116.95,168.01],[118.9,185.72],[82.91,189.65],[81.99,181.32],[28.58,187.14],[29.43,194.95],[-5.39,198.73]],4,'old'], // 103793034 东五楼
    [[[-254.22,171.16],[-255.65,157.11],[-221.05,153.59],[-224.44,120.34],[-262.59,124.23],[-259.64,153.16],[-270.03,154.23],[-273.15,123.66],[-258.43,122.17],[-259.62,110.49],[-226.09,107.08],[-226.73,100.76],[-215.68,99.64],[-207.2,182.98],[-218.24,184.11],[-219.91,167.66],[-254.22,171.16]],4,'old'], // 103803531 东二楼
    [[[-200.21,-15.83],[-201.39,-28.08],[-174.24,-30.68],[-175.05,-39.15],[-100.92,-46.24],[-101.5,-52.14],[-72.01,-54.95],[-70.81,-42.55],[-92.18,-40.51],[-91.92,-37.77],[-80.24,-38.89],[-79.35,-29.65],[-96.06,-28.05],[-96.51,-32.68],[-167.82,-25.85],[-167.16,-18.99],[-200.21,-15.83]],5,'dorm'], // 103804904 南一舍
    [[[-208.1,-76.62],[-209.48,-90.61],[-178.73,-93.62],[-177.59,-82.09],[-106.18,-89.09],[-107.41,-101.51],[-76.73,-104.51],[-75.46,-91.78],[-97.41,-89.63],[-96.14,-76.78],[-185.49,-68.01],[-186.55,-78.73],[-208.1,-76.62]],5,'dorm'], // 103804909 南二舍
    [[[23.99,-114.73],[23.29,-121.49],[-7.61,-118.3],[-6.91,-111.54],[-59.15,-106.14],[-57.84,-93.48],[-5.58,-98.87],[-6.19,-104.71],[-2.46,-105.09],[-1.15,-92.59],[21.56,-94.93],[20.25,-107.44],[24.71,-107.89],[23.99,-114.73]],5,'dorm'], // 1023153585 
  ];
  const routes=[
    [road,7.1],
    [[[311.88,24.34],[265.37,27.8],[209.25,33.84],[196.37,35.23],[130.77,42.28],[58.87,50.83],[30.63,54.19],[-50.36,64.13],[-136.81,73.07],[-147.88,74.21],[-164.59,75.94],[-200.4,79.63]],8.45], // 97057000 紫荆路
    [[[-124.57,183.57],[-128.56,148.44],[-132.74,110.58],[-135.88,81.64],[-136.81,73.07]],5.5], // 97057937 
    [[[139.66,129.08],[50.1,138.82],[-41.42,149.75]],5.7], // 97057972 
    [[[-200.4,79.63],[-206.83,21.76],[-211.64,-21.58],[-215.13,-51.35],[-218.28,-78.45],[-220.61,-103.68],[-223.73,-136.06],[-227.58,-179.41]],6.8], // 97056532 
    [[[-200.4,79.63],[-199.6,87.66],[-195.02,133.5],[-189.83,185.29],[-189.33,190.26]],6.8], // 103803529 
    [[[-64.07,-66.98],[-215.13,-51.35]],4.25], // 102160876 
    [[[-68.68,-119.39],[-132.32,-112.8],[-220.61,-103.68]],5.2], // 103804152 
    [[[39.76,-156.03],[48.92,-58.41],[54.16,-3.03],[57.38,34.07]],3.55], // 98865277 东二路
    [[[57.38,34.07],[36.01,37.89],[30.3,41.81],[29.48,47.25],[30.63,54.19]],2.4], // 98865282 
    [[[48.92,-58.41],[40.94,-63.05],[27.04,-69.7],[9.27,-73.3],[-5.92,-73.29],[-64.07,-66.98]],2.48], // 1012125584 
    [[[-65.26,53.12],[-51.67,51.7]],2.6], // 1013775328 
    [[[-58.41,-12.88],[-72.91,-11.52]],2.6], // 1013775329 
    [[[-41.91,42.38],[-52.55,43.21]],2.6], // 1012078977 
    [[[-149.35,62.17],[-147.88,74.21]],2.5], // 1013775330 
    [[[57.38,34.07],[58.87,50.83]],2.8], // 1012078971 
  ];
  const courts=[
    [[66.36,28.9],[63.58,0.84],[78.19,-0.59],[80.97,27.46]], // 988817172
    [[107.35,-101.59],[104.57,-129.65],[119.16,-131.08],[121.95,-103.03]], // 1013775304
    [[89.07,-99.8],[86.29,-127.86],[100.9,-129.29],[103.68,-101.24]], // 1013775305
    [[71.23,-98.05],[68.45,-126.1],[82.93,-127.52],[85.71,-99.48]], // 1013775306
    [[53.93,-96.35],[51.15,-124.4],[65.76,-125.84],[68.54,-97.79]], // 1013775307
    [[92.15,-68.79],[89.34,-97.05],[103.95,-98.48],[106.75,-70.22]], // 1013775308
    [[74.31,-67.04],[71.51,-95.3],[85.98,-96.72],[88.79,-68.46]], // 1013775309
    [[57.02,-65.33],[54.21,-93.6],[68.81,-95.03],[71.62,-66.77]], // 1013775310
    [[113.5,-39.52],[110.72,-67.57],[125.33,-69.01],[128.11,-40.95]], // 1013775311
    [[95.24,-37.73],[92.45,-65.77],[107.06,-67.22],[109.84,-39.16]], // 1013775312
    [[77.39,-35.98],[74.61,-64.02],[89.08,-65.44],[91.87,-37.39]], // 1013775313
    [[60.1,-34.28],[57.31,-62.33],[71.92,-63.76],[74.71,-35.71]], // 1013775314
    [[116.61,-8.25],[113.83,-36.31],[128.44,-37.74],[131.22,-9.69]], // 1013775315
    [[98.34,-6.45],[95.55,-34.51],[110.16,-35.94],[112.94,-7.89]], // 1013775316
    [[80.5,-4.7],[77.71,-32.76],[92.19,-34.18],[94.98,-6.12]], // 1013775317
    [[63.2,-3.01],[60.41,-31.05],[75.02,-32.49],[77.81,-4.44]], // 1013775318
    [[119.78,23.64],[117,-4.4],[131.59,-5.84],[134.38,22.21]], // 1013775319
    [[101.5,25.44],[98.72,-2.61],[113.33,-4.05],[116.11,24.01]], // 1013775320
    [[83.66,27.19],[80.88,-0.86],[95.36,-2.27],[98.14,25.77]], // 1013775321
  ];
  const facings=[],paving=[],lampPosts=[];
  const sideWall=(x,y,z,a,width,depth,height,c)=>facings.push([x,y,z,a,width,depth,height,C(c)]);
  const edge=(a,b)=>[Math.atan2(b[1]-a[1],b[0]-a[0]),Math.hypot(b[0]-a[0],b[1]-a[1])];
  function polyline(line,width,colour,h){
    for(let i=1;i<line.length;i++){
      const [x,y]=line[i-1],[u,v]=line[i],[a,d]=edge(line[i-1],line[i]);
      paving.push([(x+u)*.5,(y+v)*.5,h,a,d+.037,width,.055,C(colour)]);
    }
  }
  for(const [i,[line,width]] of routes.entries()){
    const dark=width>4;
    polyline(line,width+.48,dark?0xb7b3a6:0x978f76,1.624+i*.0009);
    polyline(line,width,dark?0x716e65:0xb4ab99,1.652+i*.001);
    if(width<6)continue;
    for(let j=1;j<line.length;j++){
      const a=line[j-1],b=line[j],[th,d]=edge(a,b);
      for(let k=9;k<d-4;k+=24){
        const x=a[0]+cos(th)*k-sin(th)*(width*.5+.61),y=a[1]+sin(th)*k+cos(th)*(width*.5+.61);
        lampPosts.push([x,y,4.81,0,.086,.086,6.4,C(0x71756f)]);
        sideWall(x+.48*sin(th),y-.48*cos(th),7.89,th,.107,1.15,.074,0x858c83);
        sideWall(x+sin(th),y-cos(th),7.85,th,.31,.62,.13,0xd6d3bc);
      }
    }
  }
  function facade(style){
    const cv=document.createElement('canvas');cv.width=1024;cv.height=256;
    const ctx=cv.getContext('2d'),dorm=style==='dorm',ochre=style==='old';
    const area=(x,y,w,h,c)=>{ctx.fillStyle=c;ctx.fillRect(x,y,w,h);};
    area(0,0,1024,256,dorm?'#b9bdbd':ochre?'#b7a38b':'#cfbea7');
    for(let i=0;i<256;i+=dorm?16:7){
      area(0,i,1024,1,'#54453026');
      for(let j=i%2*8;j<1024;j+=dorm?54:18){
        area(j,i,1,7,'#5845341c');
        area(j+1,i+1,17,6,random()<.41?'#72604809':'#fffbd708');
      }
    }
    for(let i=0;i<4;i++){
      const x=i*256,w=dorm?142:171,ox=x+(256-w)*.5,oy=41;
      const glass=ctx.createLinearGradient(0,oy,0,oy+147);
      glass.addColorStop(0,'#222e2e');glass.addColorStop(.28,['#586364','#516463','#485455','#2d4245'][i]);
      glass.addColorStop(1,['#203031','#233834','#344543','#21302b'][i]);
      area(ox-6,oy-5,w+12,161,'#8a867c');
      area(ox-4,oy-4,w+9,154,'#e1e1d4');
      area(ox,oy,w,146,glass);
      for(let j=1;j<4;j++)area(ox+w*j/4,oy,2.75,151,'#a1a59f');
      area(ox,oy+46,w,3,'#bdbeb8');
      area(ox,oy+51,w,2,'#141c1e99');
      area(ox-9,oy+150,w+18,6,'#c8c8bb');
      area(ox-4,oy+156,w+8,5,'#756d60');
      if(i===1||i===3){
        area(ox+4,oy+53,w*.172,92,'#b2b29b75');
        area(ox+w*.79,oy+53,w*.18,92,'#918d7c67');
      }
      if(dorm){
        area(x+211,oy+67,39,72,'#62686a');
        for(let j=0;j<11;j++)area(x+211,oy+69+j*6,39,3,'#a6a9a8');
      }
    }
    const shade=ctx.createLinearGradient(0,0,0,256);
    shade.addColorStop(0,'#2a2c2a61');shade.addColorStop(.19,'#19221d0c');shade.addColorStop(1,'#28272300');
    area(0,0,1024,256,shade);
    const map=new T.CanvasTexture(cv);
    map.encoding=T.sRGBEncoding;map.wrapS=map.wrapT=T.RepeatWrapping;
    map.anisotropy=4;
    return new T.MeshLambertMaterial({map,side:T.DoubleSide,vertexColors:true});
  }
  for(const style of ['school','old','dorm']){
    const pos=[],idx=[],rgb=[],uv=[];
    for(const [ring,n,kind] of buildings){
      if(kind!==style)continue;
      const height=kind==='dorm'?3.27:3.71,top=1.7+n*height;
      const colour=kind==='dorm'?0x90999c:0xb9ad96;
      const outline=ring.slice(0,-1).map(([x,y])=>new T.Vector2(x,y));
      const cap=new T.ShapeGeometry(new T.Shape(outline));
      const roof=new T.Mesh(cap,new T.MeshLambertMaterial({map:stone,color:0x999999,side:T.DoubleSide}));
      roof.position.z=top;roof.name='校舍屋面';group.add(roof);
      const clockwise=T.ShapeUtils.isClockWise(outline);
      for(let i=1;i<ring.length;i++){
        const [x,y]=ring[i-1],[u,v]=ring[i],[a,d]=edge(ring[i-1],ring[i]);
        const dx=(clockwise?-1:1)*sin(a),dy=(clockwise?1:-1)*cos(a);
        const b=pos.length/3,cols=Math.max(1,Math.round(d/(style==='dorm'?3.35:3.98)));
        const start=random()>.5?.25:0;
        const facing=.84+.08*dx+.068*dy;
        for(const [X,Y,t] of [[x,y,0],[u,v,1]])for(const k of [0,1]){
          pos.push(X,Y,1.56+k*(top-1.56));
          const tone=(k?1.12:.67)*facing;
          rgb.push(tone,tone,tone);uv.push(start+t*cols/4,k*n);
        }
        if(clockwise)idx.push(b,b+1,b+3,b,b+3,b+2);
        else idx.push(b,b+2,b+3,b,b+3,b+1);
        function section(f,z,len,depth,h,color,off=0){
          sideWall(x+(u-x)*f+off*dx,y+(v-y)*f+off*dy,z,a,len,depth,h,color);
        }
        section(.5,1.95,d+.03,.41,.76,0x615e52);
        section(.5,top+.26,d+.21,.35,.53,colour);
        section(.5,top+.545,d+.31,.51,.097,0xc5c6bc);
        section(.5,top-.063,d+.43,.69,.13,0xe0ddd0);
        if(d<3)continue;
        for(let j=1;j<n;j++)section(.5,1.56+j*height,d+.02,.183,.108,colour);
        if(style==='school'&&d>25){
          for(let j=0;j<=cols;j+=2)section(j/cols,top*.5+.9,.243,.37,top-1.78,0xbbae95);
        }
        // Rainwater pipes and projecting window sills. The residence blocks
        // also have louvres over the wall-mounted air conditioners.
        for(let f=.94;f<d;f+=14.3){
          const p=f/d;
          lampPosts.push([x+(u-x)*p+dx*.19,y+(v-y)*p+dy*.19,(top+1.65)*.5,0,.056,.056,top-1.65,C(0x8c8e83)]);
          for(let j=0;j<n;j++)section(p,2.07+j*height,.17,.21,.063,0x726d60,.159);
        }
        if(d>12){
          const bay=d/cols;
          for(let j=0;j<n;j++){
            const s=1.59+j*height;
            for(let k=0;k<cols;k++){
              const f=(k+.5)/cols;
              section(f,s+height*.238,bay*(style==='dorm'?.62:.723),.267,.091,0xc3bfb4,.093);
              if(style==='dorm'&&j>0){
                const t=f+.393/cols;
                section(t,s+height*.442,.501,.283,.891,0x878c86,.117);
                for(let b=0;b<4;b++)section(t,s+height*.345+b*.219,.537,.333,.045,0xd6d7cd,.15);
              }
            }
          }
        }
        if(d>28&&((style==='dorm'&&dy>.47)||(style!=='dorm'&&dy<-.47))){
          const w=Math.min(8,d*.196),f=.5;
          section(f,3.51,w*.75,.23,3.78,0x344142,.14);
          section(f,4.45,w*.75,.06,.091,0x8b948e,.304);
          for(let j=-2;j<=2;j++)section(f+j*w*.134/d,3.48,.057,.087,3.77,0xbbc4bd,.309);
          section(f,5.58,w+.86,3.81,.32,0xbebbad,1.67);
          for(const j of [-1,1])section(f+j*w*.371/d,3.55,.41,.41,3.75,0xb3ad9c,2.95);
          for(let j=0;j<3;j++)section(f,1.72+j*.092,w+.64-j*.21,4.69-.49*j,.116,0xbdbbac,1.94);
        }
      }
    }
    const walls=new T.Mesh(geometry(pos,idx,rgb,uv),facade(style));
    walls.name='校舍立面 · '+style;group.add(walls);
  }
  // Roof ridges follow the elongated wings visible in the campus aerial.
  // Inset hip ends and a small projected edge keep the courtyard corners
  // legible. Roof heights and tile spacing are approximate.
  const tileCanvas=document.createElement('canvas');
  tileCanvas.width=tileCanvas.height=256;
  const rc=tileCanvas.getContext('2d');
  rc.fillStyle='#767c7b';rc.fillRect(0,0,256,256);
  for(let j=0;j<256;j+=16)for(let i=0;i<256;i+=8){
    rc.fillStyle='rgba(27,28,27,'+(.08+random()*.14)+')';rc.fillRect(i,j,8,16);
    rc.fillStyle='#343c3b77';rc.fillRect(i,j,1,16);rc.fillRect(i,j,8,1);
    rc.fillStyle='#c4c8bd63';rc.fillRect(i+1,j,1,15);
  }
  const tileMap=new T.CanvasTexture(tileCanvas);
  tileMap.wrapS=tileMap.wrapT=T.RepeatWrapping;tileMap.encoding=T.sRGBEncoding;
  const roofPos=[],roofTex=[],roofIdx=[],roofRGB=[];
  function hip(start,end,width,z,rise,tint){
    const [a,len]=edge(start,end),u=cos(a),v=sin(a);
    const at=(p,w,h)=>[start[0]+u*p-v*w,start[1]+v*p+u*w,z+h];
    const t=Math.min(len*.38,width*.46);
    const l=at(-.24,-width*.5,0),r=at(len+.24,-width*.5,0),b=at(-.24,width*.5,0),c=at(len+.24,width*.5,0);
    const A=at(t,0,rise),B=at(len-t,0,rise);
    function roofFace(ring){
      const s=roofPos.length/3;
      for(const [x,y,h] of ring){
        roofPos.push(x,y,h);
        roofTex.push((x*u+y*v)/5.2,(-x*v+y*u)/5.2);
        const m=h>z+.16?1.09:.82;roofRGB.push(tint*m,tint*m,tint*m);
      }
      roofIdx.push(s,s+1,s+2);
      if(ring.length===4)roofIdx.push(s,s+2,s+3);
    }
    roofFace([l,r,B,A]);roofFace([c,b,A,B]);roofFace([b,l,A]);roofFace([r,c,B]);
    const [x,y,h]=at(len*.5,0,rise+.054);
    sideWall(x,y,h,a,len-2*t+.21,.28,.165,0x606461);
  }
  for(const [p,q,width,z,lift] of [
    [[-32.77,78.69],[15.18,73.31],15.8,20.86,2.02],
    [[15.23,73.93],[62.32,68.73],16.88,20.94,2.24],
    [[62.53,69.64],[113.89,63.74],19.07,20.94,2.36],
    [[-27.24,105.68],[-5.51,103.21],14.35,20.95,1.76],
    [[99.99,97.15],[121.4,94.81],16.26,20.96,1.73],
    [[-117.93,106.81],[-68.31,102.06],15.28,17.14,2.03],
    [[-110.2,150.16],[-70.1,146.32],11.5,17.18,1.53],
    [[-113.52,112.45],[-110.17,144.66],10.12,17.16,1.42],
    [[-200.93,-22.11],[-168.03,-25.27],12.79,18.69,1.63],
    [[-174.37,-32.38],[-93.14,-40.21],13.78,18.68,1.82],
    [[-101.37,-46.02],[-71.25,-48.94],12.89,18.72,1.55],
    [[-208.79,-83.66],[-178.12,-86.68],14.45,18.71,1.71],
    [[-186.14,-74.14],[-96.78,-83.26],12.44,18.68,1.75],
    [[-107.04,-95.42],[-76.09,-98.03],13.54,18.69,1.67]
  ])hip(p,q,width,z,lift,lift>2?.9:.79);
  const tileRoof=new T.Mesh(geometry(roofPos,roofIdx,roofRGB,roofTex),
    new T.MeshLambertMaterial({map:tileMap,side:T.DoubleSide,vertexColors:true}));
  tileRoof.name='院楼坡屋面';group.add(tileRoof);
  // Courts are authored separately. The source polygons remain here so all
  // campus features use the same local projection and map registration.
  await window.buildCampusCourts?.(T,group,courts);
  const round=new T.CylinderGeometry(1,1,1,18).rotateX(PI/2);
  instances('路灯与圆柱',round,new T.MeshLambertMaterial(),lampPosts);
  const facadeMat=new T.MeshLambertMaterial({map:stone});
  facadeMat.color.setRGB(4.52,4.87,5.71);
  instances('檐口、柱与门廊',new T.BoxGeometry(),facadeMat,facings);
  const asphalt=stone.clone();
  asphalt.repeat.set(5,1);
  const roadMat=new T.MeshLambertMaterial({map:asphalt});roadMat.color.setRGB(3.45,3.79,4.59);
  instances('紫荆路与醉晚路',new T.BoxGeometry(),roadMat,paving);
  // Separate the tall campus tree lines from the open shoreline glades.
  function inside(x,y,ring){
    let hit=false;
    for(let i=1;i<ring.length;i++){
      const [a,b]=ring[i-1],[u,v]=ring[i];
      if((b>y)!==(v>y)&&x<(u-a)*(y-b)/(v-b)+a)hit=!hit;
    }
    return hit;
  }
  function clashes(x,y){
    if(x>57+y*.099&&y<42)return true;
    if(Math.hypot(x+22.12,y-41.99)<8.33)return true;
    if(buildings.some(([line])=>inside(x,y,line)))return true;
    for(const [line,width] of routes){
      for(let j=1;j<line.length;j++){
        const [a,b]=line[j-1],[u,v]=line[j],dx=u-a,dy=v-b;
        const t=Math.max(0,Math.min(1,((x-a)*dx+(y-b)*dy)/(dx*dx+dy*dy)));
        if(Math.hypot(x-a-t*dx,y-b-t*dy)<width*.5+.73)return true;
      }
    }
    return false;
  }
  for(const [line,width] of routes.slice(0,4)){
    for(let j=1;j<line.length;j++){
      const [a,b]=line[j-1],[u,v]=line[j],[th,d]=edge(line[j-1],line[j]);
      for(let k=4;k<d;k+=8.4){
        for(const side of [-1,1]){
          const x=a+k*cos(th)-side*(width*.5+2.41)*sin(th),y=b+k*sin(th)+side*(width*.5+2.41)*cos(th);
          if(x< -230||x>156||y>173||y< -120||clashes(x,y))continue;
          const s=1.82+random()*.88;
          sites[0].push([x,y,1.55,random()*tau,s*.88,s*.91,s*1.25,C(0xb8c694)]);
        }
      }
    }
  }
  for(const plants of [low,...sites]){
    for(let i=plants.length-1;i>=0;i--){
      const [x,y]=plants[i];if(clashes(x,y))plants.splice(i,1);
    }
  }
  for(const [x,y,w,h] of [[-156.2,64.9,2.89,3.1],[-165.8,64.1,2.9,3.6],[-164,33.2,2.44,2.62],[-137,16.6,2.27,2.37]]){
    sites[0].push([x,y,1.53,-1.2,w,w,h,C(0xbcd4bd)]);
  }
  for(const [x,y,w,h] of [[116,-87,2.97,3.03],[119,-79,3.21,3.18],[116,-94,3.08,3.2],
    [-137.1,9.1,2.92,3.43],[-124.54,-2,2.61,3.25],[-106.8,-4,2.78,3.04],[-149,19,2.93,3.29],
    [40.1,6.2,2.5,2.94],[43.33,-12.72,2.47,2.72],[-15.13,-39.7,2.61,2.69]]){
    sites[0].push([x,y,1.53,random()*tau,w,w*1.12,h,C(0xa9c79b)]);
  }
  for(let y=-138;y<=30;y+=16.6){
    const x=56.92+.095*y,s=1.76+.72*random();
    sites[0].push([x,y,1.53,random()*tau,s,s,1.13*s,C(0xacd08d)]);
  }
  const masonryMat=new T.MeshLambertMaterial({map:rough});
  masonryMat.color.setRGB(4.4,5.17,6.21);
  instances('护岸石砌面',new T.BoxGeometry(),masonryMat,masonry);
  instances('石墙压顶',new T.BoxGeometry(),masonryMat,courses);

  instances('临水青石',new T.DodecahedronGeometry(1,0),new T.MeshLambertMaterial({map:rough}),rocks);
  // Lotus pads are folded around a raised radial vein. Openings and individual
  // petal contours remain readable when the camera descends to water level.
  const pads=[],flowers=[],stalks=[];
  const spare={pads:[],flowers:[],stalks:[],grass:[[],[]],batches:[]};
  const patches=[];

  const blend=(a,b,t)=>a.clone().lerp(b,t);
  function botany(fn){
    const p=[],c=[],idx=[];
    const section=(n,m,point)=>{
      const base=p.length/3;
      for(let j=0;j<=n;j++)for(let i=0;i<=m;i++){
        const [v,col]=point(i/m,j/n,i,j);p.push(v.x,v.y,v.z);c.push(col.r,col.g,col.b);
        if(i&&j){const a=base+j*(m+1)+i;idx.push(a-m-2,a-m-1,a,a-m-2,a,a-1);}
      }
    };
    fn(section);
    return geometry(p,idx,c);
  }
  const pad=botany(section=>{
    const yellow=C(0x92a84f),edge=C(0x38703c);
    section(5,48,(s,t,i)=>{
      const a=s*6.18+.047,r=t*(.97+.042*sin(4*a)+.022*cos(13*a));
      const h=.117*t**3+.052*sin(a*3)*t*t+.015*sin(16*a)*t;
      const ink=blend(yellow,edge,.32+.55*t);
      if(i%3===0)ink.multiplyScalar(1.24);
      return [V(r*cos(a),.93*r*sin(a),h),ink];
    });
  });
  const flower=botany(section=>{
    const white=C(0xfff5da),pink=C(0xef6082),rose=C(0xc62864),heart=C(0xe2a221);
    for(let j=0;j<3;j++)for(let k=0;k<10-j;k++){
      const a=k*tau/(10-j)+j*.327;
      section(5,4,(s,t)=>{
        const w=(s-.5)*Math.pow(Math.max(.0001,sin(PI*t)),.52)*.55;
        const r=.064+t*(.92-.238*j)-.08*sin(PI*t);
        const z=.05+.21*t+.38*t*t+j*.179*t+w*w*1.99;
        const tint=blend(white,j<2?pink:rose,.057+Math.pow(t,3)*.91);
        return [V(r*cos(a)-w*sin(a),r*sin(a)+w*cos(a),z),tint];
      });
    }
    section(4,15,(s,t)=>[V(.184*cos(tau*s)*sin(t*PI),.184*sin(s*tau)*sin(t*PI),.38*t),heart]);
    for(let i=0;i<19;i++){
      const a=tau*i/19;
      section(2,3,(s,t)=>{
        const r=.018+.031*t,arm=.102+t*.129;
        return [V(arm*cos(a)+r*cos(s*tau),arm*sin(a)+r*sin(s*tau),.074+.296*t+.064*sin(a*5)),heart];
      });
    }
  });
  for(const [xx,yy,rx,ry,n] of [
    [-147.8,51.5,3.21,1.42,82],[-140.1,37.85,2.34,1.26,57],[-149.7,31.8,2.43,1.21,43],
    [-128.2,54.98,1.71,.59,17],[-110,49,6,4,93],[-86,47,8,6,84],[-76,39,4,6,67],
    [12.88,-19.47,3.11,3.13,97],[25.6,-6.3,3.22,4.61,116],[-28.47,21,6.36,3.72,89],
    [-8,-14,3.63,2.74,82],[9.6,11.1,3,2.11,66],[16.2,-36,4.9,2.5,57]]){
    const replaceable=xx< -136;
    const [x,y]=replaceable||xx===-128.2?wx(xx,yy):[xx,yy];
    const layer=replaceable?spare:{pads,flowers,stalks};
    if(replaceable)patches.push({kind:'lotus',x,y,r:rx,ry});
    for(let j=0;j<n;j++){
      const a=random()*tau,r=Math.sqrt(random());
      const px=x+rx*cos(a)*r,py=y+ry*sin(a)*r,size=.14+.221*random();
      const height=random()<.74?.019+.041*random():.15+.34*random();
      const lift=height>.084;
      if(lift)layer.stalks.push([px,py,height*.5,0,.007,.007,height+.05,C(0x779048)]);
      layer.pads.push([px,py,height,random()*tau,size,size,size,C(random()<.35?0x99ba91:0xe4ecbc),lift?.46*random():.069*random(),lift?-.31*random():0]);
      if(random()<(x< -60?.009:.061)){
        const h=.33+.52*random(),w=.106+random()*.052;
        layer.flowers.push([px,py,h,random()*tau,w,w,w,C(0xffeced),random()*.22,random()*.14]);
        layer.stalks.push([px,py,h*.5,0,.007,.007,h+.039,C(0x6d902b)]);
      }
    }
  }
  for(const [xx,yy,r] of [[-132.667,46.454,.62],[-123.54,51.99,.48]]){
    const [x,y]=wx(xx,yy);
    patches.push({kind:'sedge',x,y,r});
    for(let i=0;i<325;i++){
      const a=random()*tau,d=r*Math.sqrt(random()),s=9+random()*5;
      spare.grass[i%2].push([x+cos(a)*d,y+sin(a)*d,-.049,random()*tau,s*.5,s*.58,s*(.81-.37*d/r),C(0xe8f0ad)]);
    }
  }
  const stems=new T.CylinderGeometry(1,1,1,6).rotateX(PI/2);
  instances('荷梗',stems,new T.MeshLambertMaterial(),stalks);
  instances('荷叶',pad,flat,pads);
  instances('粉荷',flower,flat,flowers);
  // A weeping willow frames the west bank. Drooping shoots are attached to
  // the underside of the limb, with only the terminal twigs moving in wind.
  const shoots=botany(section=>{
    function bough(curve,width,c,resolution){
      const path=new T.CatmullRomCurve3(curve);
      const axes=path.computeFrenetFrames(resolution,false);
      section(resolution,7,(s,t,i,j)=>{
        const p=path.getPointAt(t),r=width*(1-.92*t);
        const v=p.addScaledVector(axes.normals[j],r*sin(s*tau)).addScaledVector(axes.binormals[j],r*cos(s*tau));
        return [v,c.clone().multiplyScalar(.81+.22*sin(s*4*PI))];
      });
      return path;
    }
    for(const [x,y,z,dx,dy] of [[-26,-21.3,1.34,7.62,5.72],[8.57,21.77,1.39,-3.66,-5],[-164.39,36.74,1.44,4.26,3.27]]){
      const base=V(x,y,z);
      const path=bough([base,base.clone().add(V(dx*.09,dy*.08,3.14)),base.clone().add(V(dx*.34,dy*.38,5)),
        base.clone().add(V(dx*.64,dy*.69,5.13)),base.clone().add(V(dx,dy,4.12))],.264,C(0x685344),18);
      for(let i=0;i<10;i++){
        const root=path.getPointAt(.33+i*.062),side=i%2?1:-1,span=1.49+(1-i*.08)*random();
        const mid=root.clone().add(V(-side*.69,side*.94,.72)),tip=root.clone().add(V(-side*span+.29,side*span-.084,-.38+random()));
        const limb=bough([root,mid,tip],.058,C(0x544533),8);
        for(let j=0;j<6;j++){
          const start=limb.getPointAt(.19+j*.156);
          const phase=random()*tau,len=.9+random()*2.5;
          if(y<0&&start.x>-4.69)continue;
          const stalk=t=>start.clone().add(V(.133*sin(t*4+phase)+.147*t-.133*sin(phase),.173*t*sin(phase),-len*t));
          const shade=C(random()<.5?0x809139:0x657c32);
          bough([start,stalk(.25),stalk(.65),stalk(1)],.0075,shade,9);
          for(let k=1;k<35;k++){
            const u=k/35,p=stalk(u),a=k*2.37+phase;
            const size=.118+random()*.103,light=.59+.69*random();
            section(3,2,(s,t)=>{
              const r=size*(t*.47+.19*sin(PI*t)),w=(s-.5)*.035*sin(t*PI);
              const v=p.clone().add(V(cos(a)*r-sin(a)*w,sin(a)*r+cos(a)*w,-size*t*t*.86));
              return [v,shade.clone().multiplyScalar(light*(.64+.47*t+.23*sin(s*PI)))];
            });
          }
        }
      }
    }
  });
  const willowMat=flat.clone();
  willowMat.customProgramCacheKey=()=>'pendulousWillow';
  willowMat.onBeforeCompile=shader=>{
    shader.uniforms.breeze=clock;
    shader.vertexShader='uniform float breeze;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      transformed.x+=.055*(1.-smoothstep(2.5,6.,position.z))*sin(.93*breeze+position.x*.9+position.y*.38);
    `);
  };
  const willow=new T.Mesh(shoots,willowMat);willow.name='垂柳';group.add(willow);

  // Branches of a north bank tree extend over the water.
  const twigsNear=[];
  const branch=botany(section=>{
    function interpolate(pts,t){
      const n=pts.length-1,i=Math.min(n-1,Math.floor(t*n));
      return pts[i].clone().lerp(pts[i+1],n*t-i);
    }
    const make=(pts,r)=>section(pts.length-1,8,(s,t)=>{
      const p=interpolate(pts,t),width=r*(1-.8*t);
      return [p.add(V(width*cos(s*tau),0,width*sin(s*tau))),C(0x514535)];
    });
    const arms=[
      [V(-113.63,60.12,6.2),V(-119.5,56,6.59),V(-120,54.04,6.15),V(-122.63,51.54,5.29),V(-121.52,50.31,4.57),V(-120.81,50.11,3.95)],
      [V(-113.63,60.12,6.2),V(-117.23,58.13,6.811),V(-121.33,57.5,6.28),V(-124.24,57.63,5.67),V(-125.12,56.87,5.362),V(-125.7,55.86,4.73)],
      [V(-121.33,57.5,6.28),V(-123.74,57.42,5.43),V(-126.16,56.91,4.57),V(-126.32,55.34,4.85),V(-126.84,54.72,5.31)]
    ];
    for(const pts of arms){
    make(pts,pts===arms[2]?.078:.182);
    for(let i=0;i<18;i++){
      const t=.51+i*.028,p=interpolate(pts,t);
      const v=p.clone().add(V(.43*sin(i*3),-.24-.6*random(),.43*random()-.31));
      make([p,v],.027);
      for(let j=0;j<9;j++){
        const f=p.clone().lerp(v,j/8);
        const a=random()*tau,w=.38+random()*.31;
        twigsNear.push([f.x,f.y,f.z,a,w,w,w,C(0xa2c49e),random()*1.4,random()*1.4]);
      }
    }
    }
  });
  function register(o){
    o.position.set(...wx(0,0));o.rotation.z=phi;o.scale.setScalar(ratio);return o;
  }
  group.add(register(new T.Mesh(branch,flat)));
  const [L1,L3,A1,A3,G1,G2]=await pending;
  function wind(plants,field){
    const m=new T.MeshLambertMaterial({map:plants?leaves:grass,alphaMap:plants?null:cut,
      alphaTest:plants?.34:.39,vertexColors:plants,side:T.DoubleSide});
    m.customProgramCacheKey=()=>field?'pondGrass':'pondCanopy';
    m.onBeforeCompile=shader=>{
      shader.uniforms.gardenTime=clock;
      shader.vertexShader='uniform float gardenTime;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
        #include <begin_vertex>
        vec4 p=instanceMatrix*vec4(position,1.);
        float bend=sin(gardenTime*1.51+p.x*.94+p.y*.3)+.32*sin(gardenTime*2.55-p.y*.52);
        transformed.x+=position.z*${field?'.102':'.008'}*bend;`);
      shader.fragmentShader=shader.fragmentShader.replace('#include <output_fragment>',`
        outgoingLight+=diffuseColor.rgb*.19;
        #include <output_fragment>`);
    };
    return m;
  }
  const leafMat=wind(true,false),grassMat=wind(false,true);
  register(instances('近岸悬枝',new T.PlaneGeometry(.98,.83),new T.MeshLambertMaterial({map:leaves,side:T.DoubleSide,alphaTest:.4}),twigsNear));
  instances('乔木 · 叶冠',L1,leafMat,sites[0]);
  instances('乔木 · 林缘',L3,leafMat,sites[1]);
  instances('灌木',L3,leafMat,low);
  const wood=new T.MeshLambertMaterial({map:bark,color:0x9a8a74});
  for(let i=0;i<2;i++){
    const trunks=sites[i].map(([x,y,z,a,w,d,h])=>[x,y,z,a,w,d,h]);
    instances('乔木 · 枝干',i?A3:A1,wood,trunks);
    instances('岸草',i?G2:G1,grassMat,bunch[i]);
  }
  spare.batches.push(instances('西塘荷叶',pad,flat,spare.pads),instances('西塘荷梗',stems,new T.MeshLambertMaterial(),spare.stalks),
    instances('西塘荷花',flower,flat,spare.flowers),instances('西塘石径水草',G1,grassMat,spare.grass[0]),
    instances('西塘岸草',G2,grassMat,spare.grass[1]));
  // The same four Cycles trees used around Yujiahu form the distant grove.
  const forestMap=tex('yujiahu-trees.png'),positions=[],colors=[],indices=[],texcoords=[];
  function crown(x,y,h,ang){
    const k=Math.floor(random()*4),u=.5*(k%2),v=k<2?0:.5,r=h*(.54+.15*random());
    const c=C([0x74a579,0x90a973,0x7caa90,0xb6b96e][k]),i=positions.length/3;
    for(const [a,t] of [[-1,0],[1,0],[1,1],[-1,1]]){
      positions.push(x+a*cos(ang)*r,y+a*sin(ang)*r,.76+t*h);
      colors.push(...c.clone().multiplyScalar(t?1.21:.27).toArray());
      texcoords.push(u+.25+.247*a,v+.003+.494*t);
    }
    indices.push(i,i+1,i+2,i,i+2,i+3);
  }
  for(let i=0;i<510;i++){
    const a=i*2.4;
    const x=-53+(222+random()*32)*cos(a),y=(178+random()*36)*sin(a);
    if(x>94&&y<47&&y> -214)continue;
    crown(x,y,10+random()*15,a+1.57);
  }
  for(let j=0;j<2;j++){
    for(let y=-204;y<40;y+=4.45)crown(264+7*j+random()*3,y,12+random()*11,1.45+random()*.24);
    for(let x=55;x<266;x+=4.48)crown(x,-212-6*j+random()*3,12+random()*12,random()*.23);
  }
  const outer=new T.Mesh(geometry(positions,indices,colors,texcoords),new T.MeshBasicMaterial({map:forestMap,alphaTest:.24,vertexColors:true,side:T.DoubleSide}));
  outer.name='林冠远景';group.add(outer);
  const detail=(await model).clone(true);
  detail.traverse(o=>{
    if(!o.isMesh)return;
    if(o.name.startsWith('West'))register(o);
    const m=o.material=o.material.clone();
    if(m.name.includes('granite')&&!o.name.includes('cranes')){
      const disc=o.name.includes('lotus');
      m.map=disc?rough:stone;
      m.color.setRGB(...(disc?[3.51,4.82,6.47]:[5.72,5.99,7.29]));
    }
    if(m.name.includes('ceramic'))m.color.setRGB(1.62,1.72,1.86);
    if(m.name.includes('cedar')&&o.name.startsWith('West'))m.color.setRGB(.28,.45,.56);
  });
  scene.add(detail);
  await Promise.all(maps);
  return {patches,setPatchesEnabled(enabled){for(const b of spare.batches)if(b)b.visible=enabled;},views:[
    {name:'西塘石荷叶',eye:[-150.783,60.416,2.516],look:[-138.982,43.161,1.726]},
    {name:'醉晚亭',eye:[-12.64,14.73,3.49],look:[-.16,.33,3.06]},
    {name:'白栏曲桥',eye:[2.47,-10.76,3.28],look:[-4.1,-1.17,3.46]},
    {name:'双鹤',eye:[-126.701,41.396,1.582],look:[-124.695,37.46,1.452]},
    {name:'琉璃飞檐',eye:[10.44,-6.91,7.58],look:[1.21,-.43,4.93]},
    {name:'亭中看湖',eye:[.47,.21,2.98],look:[4.27,-5.42,2.59]},
    {name:'东塘俯瞰',eye:[31,-67.6,61.8],look:[-1,6.54,1.56]},
    {name:'醉晚路',eye:[-55.1,12,4.23],look:[-50.5,62.64,5.58]},
    {name:'北岸校舍',eye:[-23.78,10.84,5.14],look:[-17.27,61.24,8.12]},
    {name:'中心操场',eye:[55.12,33.4,19.2],look:[94,-18,2.1]},
    {name:'隔水望亭',eye:[31,-12.8,3.51],look:[4.9,5.1,3.31]},
    {name:'西塘俯瞰',eye:[-122.261,53.436,30.895],look:[-141.651,45.062,1.462]}
  ],update(camera,t){clock.value=t;}};
};
