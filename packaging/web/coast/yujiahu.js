// Local, metre-scale east/north/up reconstruction of Yujiahu. Ground datum
// = lake surface. The viewer supplies sun, sky, camera and water reflections.
// See export_yujiahu.py for provenance and the compact binary layout.
(function(root) {
  'use strict';
  root.buildYujiahu = async function(T,scene) {
    let seed=472871;
    const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
    const pi=Math.PI, tau=2*pi, V=(...p)=>new T.Vector3(...p);
    const C=x=>T.ColorManagement.legacyMode ? new T.Color(x).convertSRGBToLinear() : new T.Color(x);
    const url=file=>new URL('coast/'+file,document.baseURI).href;
    const loader=new T.TextureLoader();
    const tex=(name,encoded=true)=>{
      const t=loader.load(url(name));
      if(encoded)t.encoding=T.sRGBEncoding;
      t.anisotropy=4;
      return t;
    };
    async function binary(file) {
      const r=await fetch(url(file));
      if(!r.ok) throw new Error(file+' '+r.status);
      return r.arrayBuffer();
    }
    // Local Poly Haven scans, sharing the same Z-up convention as marine_env.
    async function scan(name) {
      const a=await binary(name+'.mesh'), n=new DataView(a).getUint32(0,true);
      const buf=new T.InterleavedBuffer(new Float32Array(a,4,n*8),8), g=new T.BufferGeometry();
      g.setAttribute('position',new T.InterleavedBufferAttribute(buf,3,0));
      g.setAttribute('normal',new T.InterleavedBufferAttribute(buf,3,3));
      g.setAttribute('uv',new T.InterleavedBufferAttribute(buf,2,6));
      g.setIndex(new T.BufferAttribute(new Uint16Array(a,4+n*32),1));
      return g;
    }
    const [buf,barkGeo,leafGeo,grassGeo,twigGeo,stoneGeo]=await Promise.all([
      binary('yujiahu.bin?v=27r1'),scan('trunk1'),scan('leaf1'),scan('grass2'),scan('twig1'),scan('namaqualand_boulder_03.lod')]);
    const forestTex=tex('yujiahu-trees.png?v=27r1');
    const bytes=new DataView(buf).getUint32(0,true);
    const data=JSON.parse(new TextDecoder().decode(new Uint8Array(buf,4,bytes)));
    const {vertices:n,faces,trees:count,roads,blocks,edge}=data;
    let offset=4+bytes;
    const terrain=new Int16Array(buf,offset,5*n);
    offset+=10*n;
    const Index=n>65535?Uint32Array:Uint16Array;
    const indices=new Index(buf,offset,faces*3);
    offset+=3*faces*Index.BYTES_PER_ELEMENT;
    const treeData=new Int16Array(buf,offset,4*count);
    const group=new T.Group();
    group.name='喻家湖 · 114.42755° E  30.52628° N';
    scene.add(group);
    const add=(g,m,name)=>{
      const mesh=new T.Mesh(g,m);
      mesh.name=name;
      group.add(mesh);
      return mesh;
    };
    function buildGeometry(p,c,i,uv) {
      const g=new T.BufferGeometry();
      g.setAttribute('position',new T.Float32BufferAttribute(p,3));
      g.setAttribute('color',new T.Float32BufferAttribute(c,3));
      if(uv)g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
      g.setIndex(Array.isArray(i)?i:new T.BufferAttribute(i,1));
      g.computeVertexNormals();
      return g;
    }
    // Blend two scans at independent scales. Continuous height controls
    // exposed wet silt and clumps of moss below the drier wooded slopes.
    function ground() {
      const p=[], c=[], uv=[];
      const tones=[0x756650,0xc0a564,0xd4c686,0xcae6b8,0x94b692,0x7c9079].map(C);
      for(let k=0;k<terrain.length;k+=5) {
        const x=terrain[k]/10,y=terrain[k+1]/10,z=terrain[k+2]/100;
        const d=terrain[k+3]/3, lum=terrain[k+4]/255;
        p.push(x,y,z);
        uv.push(x*.087,y*.087);
        const choice=z<.28?0:d<1.4?1:d<5?2:d<20?3:d<70?4:5;
        const col=tones[choice].clone().lerp(tones[Math.min(choice+1,5)],rand()*.73);
        c.push(...col.multiplyScalar(lum*(1.25+.21*Math.sin(x*.39+y*.17))).toArray());
      }
      const t=tex('rocky_terrain_02_diff_1k.jpg'), litter=tex('forrest_ground_01_diff_1k.jpg');
      t.wrapS=t.wrapT=litter.wrapS=litter.wrapT=T.RepeatWrapping;
      const mat=new T.MeshLambertMaterial({vertexColors:true,map:t});
      mat.onBeforeCompile=shader=>{
        shader.uniforms.litter={value:litter};
        shader.fragmentShader='uniform sampler2D litter;\n'+shader.fragmentShader.replace('#include <map_fragment>',
          `vec2 scatter=vUv+texture2D(map,vUv*.285).rg*.18;
           vec3 grass=texture2D(map,scatter).rgb*vec3(1.6,1.71,4.44);
           vec3 earth=texture2D(litter,mat2(.927,.374,-.374,.927)*vUv*3.27).rgb;
           float q=clamp(texture2D(map,vUv*.73).r*4.1+.055,.13,.72);
           vec3 base=mix(grass,earth*vec3(1.29,1.32,1.2),q);
           diffuseColor.rgb*=base*(.55+texture2D(litter,vUv*7.21).g*2.1);`);
      };
      add(buildGeometry(p,c,indices,uv),mat,'湖岸、河口与山体');
    }
    ground();
    // A sparse XY index allows path and shoreline plants to sit exactly on
    // the triangulated bank rather than on the road or water surface.
    const cells=new Map(), key=(i,j)=>i*8192+j;
    const X=i=>terrain[i*5]*.1,Y=i=>terrain[i*5+1]*.1,Z=i=>terrain[i*5+2]*.01;
    for(let i=0;i<indices.length;i+=3){
      const a=indices[i],b=indices[i+1],c=indices[i+2];
      if(terrain[5*a+3]>94 && terrain[5*b+3]>94 && terrain[5*c+3]>94)continue;
      const x=Math.floor(Math.min(X(a),X(b),X(c))/6),y=Math.floor(Math.min(Y(a),Y(b),Y(c))/6);
      const u=Math.floor(Math.max(X(a),X(b),X(c))/6),v=Math.floor(Math.max(Y(a),Y(b),Y(c))/6);
      for(let j=x;j<=u;j++)for(let k=y;k<=v;k++){
        const K=key(j,k);
        if(!cells.has(K))cells.set(K,[]);
        cells.get(K).push(i);
      }
    }
    function groundZ(x,y,z){
      const tris=cells.get(key(Math.floor(x/6),Math.floor(y/6)));
      if(!tris)return z;
      for(const i of tris){
        const a=indices[i],b=indices[i+1],c=indices[i+2];
        const dx=x-X(a),dy=y-Y(a),u=X(b)-X(a),v=Y(b)-Y(a),r=X(c)-X(a),t=Y(c)-Y(a);
        const det=u*t-r*v;
        if(Math.abs(det)<1e-7)continue;
        const f=(dx*t-dy*r)/det,g=(dy*u-dx*v)/det;
        if(f>=0&&g>=0&&f+g<=1)return Z(a)*(1-f-g)+f*Z(b)+g*Z(c);
      }
      return z;
    }


    // Batch the surveyed road strips, kerbs, buildings and close-up details
    // into diffuse and glazed meshes. Local frames keep all eaves parallel.
    const wood={p:[],c:[],i:[],uv:[]},floor={p:[],c:[],i:[],uv:[]},solid={p:[],c:[],i:[]}, glass={p:[],c:[],i:[]}, road={p:[],c:[],i:[],uv:[]};
    const tones=new Map();
    function quad(a,b,c,d,color,dest=solid) {
      if(!tones.has(color))tones.set(color,C(color).toArray());
      const rgb=tones.get(color),i=dest.p.length/3;
      dest.p.push(...a,...b,...c,...d);
      dest.c.push(...rgb,...rgb,...rgb,...rgb);
      dest.i.push(i,i+1,i+2,i,i+2,i+3);
      if(dest.uv)for(const p of [a,b,c,d]){
        if(dest===wood)dest.uv.push(p[0]*.41+p[1]*.39,p[2]*.22+p[1]*.03);
        else dest.uv.push(p[0]*.243+p[2]*.19,p[1]*.243+p[2]*.23);
      }
    }
    const up=(p,z)=>[p[0],p[1],p[2]+z];
    function extrusion(ring,h,c,dest=solid) {
      const t=ring.map(p=>up(p,h));
      for(let i=0;i<4;i++) {
        const j=(i+1)%4;
        quad(ring[i],ring[j],t[j],t[i],c,dest);
      }
      quad(...t,c,dest);
      quad(...ring.slice().reverse(),c,dest);
    }
    function frame(x,y,a=0,z=0) {
      const cs=Math.cos(a),sn=Math.sin(a);
      const p=(u,v,h)=>[x+cs*u-sn*v,y+sn*u+cs*v,h+z];
      const box=(u,v,h,l,w,d,c,batch=solid)=>{
        const lo=h-d*.5;
        extrusion([p(u-l/2,v-w/2,lo),p(u+l/2,v-w/2,lo),p(u+l/2,v+w/2,lo),p(u-l/2,v+w/2,lo)],d,c,batch);
      };
      return {p,box};
    }
    function tube(a,b,r,c,top=r,n=8) {
      const A=V(...a),B=V(...b),axis=B.clone().sub(A).normalize();
      const f=V().crossVectors(axis,Math.abs(axis.z)>.92?V(0,1,0):V(0,0,1)).normalize();
      const g=V().crossVectors(axis,f),rad=j=>f.clone().multiplyScalar(Math.cos(tau*j/n)).addScaledVector(g,Math.sin(tau*j/n));
      for(let j=0;j<n;j++) {
        const u=rad(j),v=rad(j+1);
        quad(A.clone().addScaledVector(u,r).toArray(),A.clone().addScaledVector(v,r).toArray(),
          B.clone().addScaledVector(v,top).toArray(),B.clone().addScaledVector(u,top).toArray(),c);
      }
    }
    function sign(text,w,h,pos,angle,bg='#633b28',fg='#f1dfb9') {
      const cv=document.createElement('canvas');
      cv.width=1024;cv.height=Math.round(1024*h/w);
      const ctx=cv.getContext('2d');
      ctx.fillStyle=bg;ctx.fillRect(0,0,cv.width,cv.height);
      ctx.fillStyle=fg;
      ctx.textBaseline='middle';ctx.textAlign='center';
      ctx.font='600 '+Math.min(cv.height*.81,985/text.length)+'px KaiTi,STKaiti,serif';
      ctx.fillText(text,512,cv.height*.538,960);
      const t=new T.CanvasTexture(cv);
      t.encoding=T.sRGBEncoding;t.anisotropy=8;
      const geo=new T.PlaneGeometry(w,h).rotateX(pi*.5).rotateZ(angle);
      const m=add(geo,new T.MeshLambertMaterial({map:t}),text);
      m.position.set(...pos);
    }
    const charcoal=0x30414a, steel=0x47565b, curb=0xb6b29f, plaster=0xe9e5d5;
    const slate=0x374856, cedar=0x835233, bronze=0x58372b, windowTint=0x446772;
    function lamp(p,a) {
      const local=frame(p[0],p[1],a,p[2]), at=local.p;
      tube(at(0,0,0),at(0,0,4.1),.083,0x313a39,.048);
      tube(at(0,0,-.36),at(0,0,.43),.136,steel,.111);
      tube(at(0,0,4),at(.72,0,4.17),.05,steel);
      local.box(.784,0,4.16,.67,.285,.096,charcoal);
      local.box(.79,0,4.102,.49,.206,.029,0xe7e1c7);
    }
    function bench(p,a) {
      const {box,p:at}=frame(p[0],p[1],a,p[2]);
      const iron=0x353941;
      for(const side of [-.681,.681]){
        box(side,.012,.377,.061,.518,.074,iron);
        for(const s of [-1,1]){
          const u=s*.196;
          box(side,u,.151,.056,.053,.457,iron);
          box(side,u,-.031,.121,.115,.053,iron);
        }
        tube(at(side,.175,.311),at(side,.314,.939),.028,iron,.03);
        for(let j=0;j<4;j++)tube(at(side,.21+j*.022,.571+j*.103),at(side,.268+j*.022,.571+j*.103),.014,0x80837b);
      }
      for(let j=0;j<5;j++)box(0,-.213+j*.103,.437,1.969,.086,.046,j%2?0x8e4f27:0x915027,wood);
      for(let j=0;j<4;j++)box(0,.177+j*.022,.571+j*.103,1.969,.047,.081,j%2?0x935127:0xa15c2b,wood);
      for(const s of [-1,1]){
        tube(at(s*.727,-.139,.448),at(s*.727,-.139,.638),.018,iron);
        box(s*.727,.049,.652,.065,.454,.035,iron);
        box(s*.727,.049,.679,.082,.44,.029,0x915027,wood);
      }
    }

    const planted=[],pathGrass=[],garden=[],willows=[];
        // The low, slatted lakeside seats sit under the shade of the grove,
    // looking northwest over the cove towards the west ridge.
    bench([410.1,-553.2,1.89],pi-.023);
    bench([404.7,-553.26,1.89],pi+.044);
    planted.push([413.49,-552.31,1.51,10.7],[403.37,-554.04,1.59,9.52]);
    willows.push([416.28,-545.16,.46,2.27,1.03],[396,-545.73,.52,.45,.88],[429.61,-504.31,.45,2.91,1.061],
      [-26.68,-663.49,.12,1.22,1.01],[-.26,-659.63,.13,1.78,1.19]);
    for(const [kind,width,path] of roads) {
      const bridge=kind==='bridge'||kind==='viaduct',walk=kind==='cycle'||kind==='green',half=width*.5;
      const point=(i,d=0,z=0)=>{
        const [x,y,h]=path[i],a=path[Math.max(0,i-1)],b=path[Math.min(i+1,path.length-1)];
        const axis=Math.atan2(b[1]-a[1],b[0]-a[0]);
        return [x-d*Math.sin(axis),y+d*Math.cos(axis),h+(walk?.129:.105)+z];
      };
      let length=0,light=14,seat=28,tree=8;
      for(let i=1;i<path.length;i++){
        const [x,y,z]=point(i),q=point(i-1);
        length+=Math.hypot(x-q[0],y-q[1]);
        const a=Math.atan2(y-q[1],x-q[0]);
        const strip=(lo,hi,h,c,dest=solid)=>{
          quad(point(i-1,lo,h),point(i,lo,h),point(i,hi,h),point(i-1,hi,h),c,dest);
        };
        const deep=bridge?-.49:-1.17;
        strip(-half,half,0,walk?0x575553:0x505252,road);
        if(bridge)strip(-half,half,deep,0x847e70);
        if(width>6.5 && !walk && i%2)strip(-.064,.064,.023,0xe1c382);
        for(const d of [-1,1]) {
          const v=d*half;
          strip(v-.067,v+.067,.032,0x8f8b79);
          quad(point(i-1,v,deep),point(i,v,deep),point(i,v,.032),point(i-1,v,.032),bridge?0x998f7f:0x706955);
          if(bridge) {
            for(const h of [.37,.64,.937])tube(point(i-1,v,h),point(i,v,h),.036,steel);
            for(let j=0;j<3;j++){
              const f=j/3, p=V(...point(i-1,v,0)).lerp(V(...point(i,v,0)),f).toArray();
              tube(p,up(p,1.02),.053,steel);
            }
            if(i%4===2 && (kind==='viaduct'||Math.abs(x)>22)) {
              const pier=frame(x,y,a,z);
              pier.box(0,d*half*.67,-z*.5-.38,.91,.89,z+.75,0xa39e88);
              pier.box(0,d*half*.67,-.65,1.32,1.26,.41,0x80776b);
            }
          }
        }
        if(bridge){
          const pier=frame(x,y,a,z);
          pier.box(0,0,-.405,5,half*2+.38,.36,0xa19789,floor);
          for(const side of [-1,1]){
            const d=side*(half+.13);
            pier.box(0,d,-.143,5,.234,.28,0xc4b8a3,floor);
            pier.box(0,d,-.537,5,.14,.12,0x817869);
            if(i===path.length-1||i===1) {
              pier.box(i===1?-4.04:0,d,-1.62,2.66,.7,3.4,0x847c72,floor);
            }
          }
        }
        if(kind==='green'||kind==='cycle'){
          if(kind==='green' && !(x>429 && y>-546 && y<-515))for(const d of [-1,1]){
            const base=point(i,d*(half+1.23),d>0?-.16:-.33);
            pathGrass.push(base);
          }
          if(length>light){
            if(!(x>429 && y>-546 && y<-515))lamp(point(i,half+.67,-.24),a-pi*.5);
            light+=31;
          }
          if(length>seat){if(!(x>418&&y<-510&&y>-550))bench(point(i,-half-.82,-.12),a);seat+=57;}
          if(length>tree){
            for(const d of [-1,1]) {
              const xyz=point(i,d*(half+1.58),-.579);
              if(xyz[0]>397 && xyz[0]<420 && xyz[1]<-545 && xyz[1]>-559)continue;
              if(xyz[0]>423 && xyz[0]<468 && xyz[1]<-512 && xyz[1]>-553)continue;
              if(Math.abs(x)<46 && y<-655 && y>-704)continue;
              planted.push([...xyz,7.12+rand()*2.35]);
            }
            tree+=8.3+2.3*rand();
          }
        }
      }
    }
    // Campus dormitory blocks use their individual OSM footprints.
    for(const [x,y,l,w,a,floors] of blocks) {
      const {box}=frame(x,y,a,2.05),h=floors*3.21;
      box(0,0,h*.5-1,l,w,h+2,0xc9c5b1);
      box(0,0,h+.28,l+.75,w+.75,.61,floors>3?0xa27658:slate);
      for(const d of [-1,1]){
        for(let j=0;j<floors;j++){
          box(0,d*(w*.5+.04),j*3.21+1.74,l-.8,.055,1.69,windowTint,glass);
          box(0,d*(w*.5+.16),j*3.21+.662,l,.427,.227,plaster);
        }
        for(let u=-l/2+.46;u<l/2;u+=3.25)
          box(u,d*(w*.5+.144),h/2,.825,.318,h,0xd7caba);
      }
    }

    // Shijianlu: three wings around an open stone court. The pitched
    // roofs, roof lantern, glazed colonnades and seven risers follow the
    // architects' and HUST walking club photographs, not a measured survey.
    const west=-.232;
    const book=frame(453.47,-531.4,west,2.1), bookP=book.p;
    const deck=book.box;
    const paving=[0xd1c9b8,0xc6c1af,0xcecab8,0xccc2ad,0xc3baa3];
    const tiles=[0x45535e,0x40525f,0x455761,0x485965,0x34454d];
    const pick=colors=>colors[Math.floor(rand()*colors.length)];
    deck(19,0,.26,39.4,50.41,1.58,0x867c68,floor);
    deck(19,0,1.10,39.65,50.6,.16,0x837964,floor);
    for(let i=0;i<26;i++)for(let j=0;j<20;j++){
      const x=-.143+i*1.364,y=-11.4+j*1.2;
      deck(x,y,1.197,1.349,1.186,.032,pick(paving),floor);
    }
    for(let i=0;i<7;i++){
      const x=-4.49+i*.56;
      const h=.403+.133*i;
      deck(x,0,h-.136,.597,21.61,.218,0xa49681,floor);
      for(let j=-8;j<8;j++)deck(x,.675+1.35*j,h,.582,1.339,.078,pick(paving),floor);
      deck(x-.296,0,h-.054,.008,21.58,.026,0x867f6b);
    }
    deck(-8.045,0,-.234,6.888,21.59,.991,0x9e917c,floor);
    for(let i=0;i<10;i++)for(let j=-8;j<8;j++)
      deck(-4.94-i*.69,.675+1.35*j,.29,.675,1.333,.053,pick(paving),floor);
    // Secondary walls stand back from the outer glazing for genuine
    // parallax. The books have a different height, spine and paper trim.
    const shelves={p:[],c:[],uv:[],i:[]};
    function books({p,box},u,v,h,w,d){
      box(u,v,h*.5+.29,w,.39,h,0x71462d,wood);
      const y=v+d*.206, k=shelves.p.length/3;
      shelves.p.push(...p(u-w*.5,y,.27),...p(u+w*.5,y,.27),...p(u+w*.5,y,h+.27),...p(u-w*.5,y,h+.27));
      shelves.c.push(...Array(12).fill(1));shelves.i.push(k,k+1,k+2,k,k+2,k+3);
      const a=rand(),b=a+w*.305;
      shelves.uv.push(a,0,b,0,b,1,a,1);
      for(let t=-1;t<=1;t++)box(u+t*w*.5,y,h*.5+.29,.059,.09,h+.16,0x835837,wood);
      box(u,y,h+.287,w+.12,.126,.093,0xa87949,wood);
    }
    function libraryMap(){
      const cv=document.createElement('canvas');cv.width=1024;cv.height=512;
      const c=cv.getContext('2d');
      const colors=['#9e4c31','#d49b62','#dac5a3','#bd997a','#c9a155','#bba78b','#395252','#e4c188','#764e42','#b05437','#4c3c36','#6f784f'];
      c.fillStyle='#37251b';c.fillRect(0,0,1024,512);
      for(let i=1;i<=8;i++){
        const h=i*64;
        for(let x=0;x<1024;){
          const width=5+Math.floor(rand()*13),y=h-38-Math.floor(rand()*21);
          c.fillStyle=pick(colors);c.fillRect(x,y,width,h-y-5);
          c.fillStyle='#41251448';c.fillRect(x+.3,y,width*.26,h-y);
          c.fillStyle='#fff0bb8c';c.fillRect(x+1,y+5,width-2,2);
          c.fillRect(x+1,h-11,width-2,1);
          x+=width+1+(rand()<.07?22:0);
        }
        c.fillStyle='#875a38';c.fillRect(0,h-6,1024,6);
        c.fillStyle='#c99963';c.fillRect(0,h-6,1024,1.6);
        const g=c.createLinearGradient(0,h-64,0,h);
        g.addColorStop(0,'#160b05c9');g.addColorStop(.5,'#4a260600');g.addColorStop(1,'#170c0638');
        c.fillStyle=g;c.fillRect(0,h-64,1024,64);
      }
      const t=new T.CanvasTexture(cv);t.encoding=T.sRGBEncoding;t.wrapS=T.RepeatWrapping;t.anisotropy=4;
      return t;
    }
    function lodge(x,y,angle,l,w,z,h,rise,upper=false) {
      const local=frame(x,y,angle,z),{box,p}=local;
      const half=w*.5,n=2*Math.ceil(l/4.61);
      const beam=(u,v,k,a,b,d,col=bronze)=>box(u,v,k,a,b,d,col,wood);
      box(0,0,.057,l+.8,w+.8,.128,0xc5bca9,floor);
      box(0,0,h-.121,l+.53,w+.53,.187,0x593c2c,wood);
      box(0,0,h*.5,l-4.19,w-5.56,h-.12,0x32261e,wood);
      for(const d of [-1,1]) {
        const v=d*(half+.067);
        const panel=(u,z)=>p(u,d*half,z);
        for(let j=0;j<n;j++){
          const u=-l*.5+j*l/n,step=l/n;
          quad(panel(u,.18),panel(u+step,.18),panel(u+step,h),panel(u,h),0x334546,glass);
          if(j%2===0) {
            if((!upper||Math.abs(u+step)>3.2)&&j%8!==2){
              const span=j%6===0?1.71:j%6===2?1.41:1.15;
              const height=Math.min(j%6===0?2.86:j%6===2?2.32:1.53,h-.54);
              books(local,u+step,d*(half-2.03),height,step*span,d);
            }else{
              beam(u+step,v-d*1.73,1.44,.1,.13,2.69);
              for(let r=0;r<3;r++)beam(u+step,v-d*1.73,1.81+.29*r,2.42,.08,.092);
            }
            beam(u+step,v-d*.91,.61,1.82,.45,.099,0x956542);
            for(const m of [-1,1])beam(u+step+m*.77,v-d*.91,.351,.081,.32,.541);
            // Hanging amber reading lights.
            const k=h*.64;
            tube(p(u+step,v-1.09*d,h),p(u+step,v-1.09*d,k),.012,0x261d17,.012,5);
            tube(p(u+step,v-1.09*d,k-.17),p(u+step,v-1.09*d,k+.085),.216,0x9e6836,.077,9);
            box(u+step,v-1.09*d,k-.195,.314,.314,.053,0xffdda1);
          }
          beam(u,v,h*.5,.127,.162,h,0x5e3826);
          beam(u+step*.5,v,h*.5,.047,.116,h,0x32241f);
          if(!(j%2)){
            beam(u,v+.89*d,h*.5,.283,.283,h,0x8e5535);
            beam(u,v+.89*d,h-.38,.454,.372,.237,0x65402d);
            beam(u,v+.89*d,h-.226,.753,.395,.097,0xb37b46);
            box(u,v+.89*d,.19,.377,.366,.379,0x665746,floor);
          }
        }
        for(const k of [.345,h*.724,h-.104])beam(0,v,k,l,.206,.118);
        beam(0,v+.89*d,h-.093,l+2.54,.361,.271,0x845134);
        beam(0,v+.89*d,h+.064,l+2.86,.422,.072,0xb98961);
        const side=d*l/2;
        quad(p(side,-half,.05),p(side,half,.05),p(side,half,h),p(side,-half,h),0x395051,glass);
        for(let j=0;j<=Math.ceil(w/1.27);j++)
          beam(side,-half+j*w/Math.ceil(w/1.27),h*.5,j%2?.079:.196,.111,h,0x643e29);
        for(const k of [.361,h*.716,h-.091])beam(side,0,k,.214,w,.128,0x593625);
        const lip=half+1.71, edge=l/2+1.35;
        const gutter=h-.193;
        const ramp=(u,k,H=0)=>p(u,k*d*lip,h+rise-k*(h+rise-gutter)+H);
        extrusion([ramp(-edge,0),ramp(-edge,1),ramp(edge,1),ramp(edge,0)],.153,slate);
        const ribs=Math.ceil(2*edge/.251);
        for(let j=0;j<ribs;j++){
          const u=-edge+j*2*edge/ribs,b=u+2*edge/ribs;
          const a=ramp(u,0,.156),t=ramp(u,1,.156);
          quad(a,t,ramp(b,1,.155),ramp(b,0,.155),pick(tiles));
          quad(a,t,ramp(u+.036,1,.196),ramp(u+.036,0,.196),0x687478);
          quad(ramp(u+.036,0,.196),ramp(u+.036,1,.196),ramp(u+.066,1,.155),ramp(u+.066,0,.155),0x253342);
          if(!(j%2)){
            const head=ramp(u,1,-.083),tail=ramp(u,.75,-.083);
            tube(head,tail,.085,0x704128,.085,4);
            beam(u,lip*d,h-.288,.109,.145,.107,0xba8357);
          }
        }
        for(let j=1;j<Math.ceil(lip/.381);j++){
          const k=j/Math.ceil(lip/.381);
          quad(ramp(-edge,k,.16),ramp(edge,k,.16),ramp(edge,k+.003,.16),ramp(-edge,k+.003,.16),0x35424c);
        }
        for(const k of [0,.995])tube(ramp(-edge,k,.115),ramp(edge,k,.115),k?.096:.184,k?charcoal:slate);
        beam(0,d*lip,h-.177,l+2.94,.108,.133,0x714531);
        beam(0,d*lip,h-.098,l+2.94,.155,.039,0xc69672);
        quad(p(side,-half,h-.06),p(side,half,h-.06),p(side,0,h+rise),p(side,0,h+rise),0x623c29,wood);
        for(let u=-half;u<half;u+=.354){
          const H=rise*(1-Math.abs(u)/half);
          if(H>.05)beam(side+.034*d,u,h+H*.5,.077,.047,H,0x7c5034);
        }
        for(const k of [-1,1])tube(p(side,0,h+rise),p(side,k*lip,h-.16),.135,bronze);
      }
      if(upper)lodge(x,y,angle,l*.415,w*.513,z+h+rise*.658,2.62,.92);
    }
    const [bx,by]=bookP(42.6,0,0);
    lodge(bx,by,west+pi/2,43,16,3.155,5.14,3.83,true);
    for(const s of [-1,1]){
      const [x,y]=bookP(14.2,s*18.81,0);
      lodge(x,y,west,26.4,13.5,3.186,4.48,2.7);
      for(let j=0;j<6;j++) {
        const u=3.53+j*5.12, v=s*9.08;
        deck(u,v,1.46,2.11,1.687,.511,0x766956,floor);
        deck(u,v,1.732,2.21,1.789,.105,0xa69478,floor);
        deck(u,v,1.794,1.99,1.61,.031,0x423428,floor);
        for(let k=0;k<7;k++)deck(u-1+k*.332,v-s*.855,1.443,.021,.072,.489,0x52473a,wood);
        for(let k=0;k<12;k++)garden.push([...bookP(u+rand()*1.77-.886,v+rand()*1.35-.668,1.77),.33+rand()*.51,rand()*tau]);
        if(j===1||j===4)planted.push([...bookP(u,v,1.71),3.14+rand()]);
        if(j>0)bench(bookP(u-2.573,v,1.19),west+(s>0?0:pi));
      }
      for(let j=0;j<16;j++)for(let k=0;k<3;k++)
        deck(-.82,s*(11.38+j*.907+k%2*.21),.356+k*.283,.276,.89,.265,pick([0x938974,0x797265,0x998b74]),floor);
      for(let j=0;j<61;j++){
        const x=-4.71+rand()*3.88,v=s*(11.27+rand()*12.21);
        const h=.62+rand()*.91;
        garden.push([...bookP(x,v,.12),h,tau*rand()]);
      }
      tube(bookP(-4.81,s*10.41,1.38),bookP(-.611,s*10.41,2.214),.042,0x838780);
      for(let j=0;j<=4;j++){
        tube(bookP(-4.81+j*1.049,s*10.41,.317+j*.196),bookP(-4.81+j*1.049,s*10.41,1.38+j*.208),.037,steel);
        tube(bookP(-4.81+j*1.049,s*10.41,.314+j*.196),bookP(-4.81+j*1.049,s*10.41,.447+j*.196),.084,0x555654);
      }
      deck(34.32,s*1.069,3.049,.13,2.119,3.48,0x38504f,glass);
      for(const j of [0,1])deck(34.169,s*(.08+j*2.041),3.049,.19,.166,3.57,0x43312b,wood);
      deck(34.145,s*1.071,4.741,.196,2.197,.122,0x43312b,wood);
      deck(33.988,s*.288,3.071,.074,.074,1.356,0xc19e6a);
      for(const v of [4.18,6.07]){
        deck(31.95,s*v,1.546,1.11,1.114,.781,0x75614b,wood);
        deck(31.95,s*v,1.92,1.19,1.18,.095,0xa38365,wood);
        garden.push([...bookP(31.95,s*v,1.881),1.33,rand()*tau]);
      }
    }
    const shelvesMat=new T.MeshBasicMaterial({map:libraryMap(),side:T.DoubleSide,color:C(0xcba97d)});
    add(buildGeometry(shelves.p,shelves.c,shelves.i,shelves.uv),shelvesMat,'时见鹿 • 木格书架');
    deck(32.971,0,5.388,.149,7.24,1.217,0x78563b,wood);
    sign('时 见 鹿 书 店',6.982,1.014,bookP(32.861,0,5.393),west-pi*.5,'#553527','#ffdf9a');


    // River-mouth campus frontage and waterside promenade.
    const arch=frame(14.62,-692.82,.166,2.11);
    // The bank falls away to the west of the gate. Embed the foundation
    // into the slope so the sill stays grounded across the full span.
    arch.box(0,0,-1.07,19.52,6.22,2.214,0x847c6c,floor);
    arch.box(0,0,.102,19.6,6.3,.127,0xbdb39c,floor);
    for(const d of [-1,1]){
      arch.box(0,d*3.39,-.474,10.91,.5,1.153,0xafaa99,floor);
      arch.box(0,d*3.86,-.493,11.03,.49,1.068,0xbab5a2,floor);
    }
    for(const side of [-1,1]) {
      arch.box(6.6*side,0,1.88,1.28,2.56,3.56,plaster);
      arch.box(6.6*side,0,1.637,.71,2.763,3.142,0x88786a);
      for(let j=0;j<6;j++)arch.box(side*(6.8+j*.48),0,1.133,.073,.134,2.168,steel);
    }
    arch.box(0,0,3.749,18.76,3,.42,0x775845);
    arch.box(0,0,4.101,19.5,3.63,.317,slate);
    arch.box(0,0,3.94,19.26,3.55,.086,0x35281e,wood);
    for(const d of [-1,1]){
      arch.box(6.6*d,0,.313,1.51,2.88,.32,0x726b60,floor);
      arch.box(6.6*d,0,3.449,1.56,2.88,.174,0x775740,wood);
      for(let j=0;j<8;j++)arch.box(d*(4.54+j*.617),0,3.801,.083,3.4,.219,0x50382a,wood);
    }
    sign('华 中 科 技 大 学',8.8,.951,arch.p(0,1.54,3.57),pi+.166,'#665040');
    for(const x of [-2.28,.014,2.304])arch.box(x,0,.675,.467,1.299,1.166,0x75817e);
    const walk=frame(-14,-723,.867,2.08);
    for(let i=0;i<29;i++) {
      const v=i*.184-2.56;
      walk.box(0,v,.16,21.9,.18,.19,i%2?0xa27143:0x946138);
    }
    for(const d of [-1,1]){
      walk.box(0,d*2.622,1.364,22,.132,.131,cedar,wood);
      walk.box(0,d*2.622,.106,22,.18,.86,bronze);
      for(let i=-15;i<=15;i++)walk.box(i*.724,d*2.622,.78,.055,.067,1.16,steel);
    }

    // Model the transition from muddy shallows to the sedge belt, gravel,
    // woody shrubs, dry grass and finally the treeline as separate layers.
    const grassSites=[],shrubs=[],rocks=[],beds=[];
    for(const path of edge)for(let i=1;i<path.length;i++) {
      const a=path[i-1],b=path[i],x=b[0],y=b[1];
      const dx=b[0]-a[0],dy=b[1]-a[1],len=Math.hypot(dx,dy);
      if(len<.2)continue;
      const nx=-dy/len,ny=dx/len;
      const thick=Math.sin(x*.278)+Math.cos(y*.169)+rand()*.26;
      const loc=(t,r)=>[x-t*dx+nx*r,y-t*dy+ny*r];
      const river=Math.abs(x)<46 && y<-650;
      for(let k=0;k<len*(river ? 3:1.36);k++){
        const d=rand()*1.84-.83, [u,v]=loc(rand(),d);
        const s=(.048+.331*rand()**2)*(river?1.57:1.2);
        rocks.push([u,v,Math.max(-.15,d*.31)-s*.37,s,rand()*tau]);
      }
      if(thick>-.93 || river)for(let k=0;k<len*2.17;k++){
        const off=rand()*2.67-.86, h=.47+rand()*.75+thick*.29;
        beds.push([...loc(rand(),off),Math.max(-.35,off*.3)-.18,h,rand()*tau]);
      }
      for(let j=0;j<4;j++){
        const off=.42+rand()*3.23;
        grassSites.push([...loc(rand(),off),off*.286-.05]);
      }
      if((thick>.026 || river)&&len>.85) {
        const d=2.02+rand()*1.36;
        const [x,y]=loc(rand(),d);
        for(let k=0;k<3;k++){
          const a=k*2.39, r=.88*rand();
          const h=.31+rand()**2*1.14;
          garden.push([x+Math.sin(a)*r,y+Math.cos(a)*r,d*.265-.21,h,rand()*tau]);
        }
        if(rand()>.71)shrubs.push([x,y,d*.268-.14,1.52+2.26*rand()]);
      }
    }

    for(const parts of [solid,road,glass,wood,floor]){
      if(!parts.p.length)continue;
      const g=buildGeometry(parts.p,parts.c,parts.i,parts.uv);
      let mat;
      if(parts===road || parts===wood || parts===floor){
        const t=tex(parts===wood?'weathered_planks_diff_1k.jpg':'concrete_Diffuse.jpg',false);
        t.wrapS=t.wrapT=T.RepeatWrapping;
        mat=new T.MeshLambertMaterial({vertexColors:true,map:t,side:T.DoubleSide});
        if(parts!==road){
          const op=parts===wood?'.21+texture2D(map,vUv).g*1.81':
            `.035+texture2D(map,vUv).g*.934+texture2D(map,vUv*3.24).g*.393;
            vec2 local=mat2(.9732,.22993,-.22993,.9732)*(bank.xy-vec2(453.47,-531.4));
            float side=abs(local.y);
            float courtyard=smoothstep(-.93,.8,local.x)*(1.-smoothstep(33.,36.,local.x))*(1.-smoothstep(12.,13.,side));
            float planter=length(vec2(mod(local.x-3.53+2.56,5.12)-2.56,side-9.08));
            float darken=(1.-.41*smoothstep(7.3,12.,side))*(1.-.35*smoothstep(28.7,34.1,local.x));
            darken*=.6+.4*smoothstep(.87,1.57,planter);
            float wear=texture2D(map,vUv*.423).g;
            darken*=.8+.27*wear;
            diffuseColor.rgb*=mix(1.,darken,courtyard)`;
          mat.onBeforeCompile=s=>{
            s.vertexShader='varying vec3 bank;\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nbank=position;');
            s.fragmentShader='varying vec3 bank;\n'+s.fragmentShader.replace('#include <map_fragment>','diffuseColor.rgb*='+op+';');
          };
          mat.customProgramCacheKey=()=>op;
        }
      } else if(parts===glass){
        mat=new T.MeshPhongMaterial({vertexColors:true,specular:0x7a9ea0,shininess:47,
          side:T.DoubleSide,transparent:true,opacity:.43,depthWrite:false});
        mat.onBeforeCompile=s=>{
          s.uniforms.forest={value:forestTex};
          s.vertexShader='varying vec3 here;\n'+s.vertexShader.replace('#include <begin_vertex>',
            '#include <begin_vertex>\nhere=position;');
          s.fragmentShader='uniform sampler2D forest;varying vec3 here;\n'+s.fragmentShader.replace('#include <output_fragment>',
            `vec3 r=inverseTransformDirection(reflect(-normalize(vViewPosition),normal),viewMatrix);
             float horiz=atan(r.y,r.x)+sin((here.x+.75*here.y)*4.8)*.003;
             float aim=clamp(r.z+.007*sin(4.1*here.z),-1.,1.);
             vec2 local=vec2(fract(horiz*1.6+(here.x*.019-here.y*.027))*.5,clamp((aim+.18)*.81,.009,.49));
             vec4 tree=texture2D(forest,local);
             vec4 branch=texture2D(forest,vec2(.51+fract(horiz*2.87+here.x*.031+here.y*.019)*.48,clamp((aim+.14)*.84,.009,.49)));
             vec3 reflected=mix(vec3(.116,.087,.066),vec3(.339,.458,.521),smoothstep(-.07,.02,aim));
             reflected=mix(reflected,tree.rgb*.47+.013,tree.a);
             reflected=mix(reflected,branch.rgb*.56+.017,branch.a);
             float fresnel=pow(1.-abs(dot(normalize(vViewPosition),normal)),2.);
             outgoingLight=outgoingLight*.15+reflected*(.45+.49*fresnel);
             diffuseColor.a=.49+.35*fresnel;
             #include <output_fragment>`);
        };
      } else mat=new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide});
      add(g,mat,parts===solid?'时见鹿书店、校园与岸边设施':parts===road?'绿道与桥面':parts===wood?'木梁与栏杆':parts===floor?'石阶与地面':'玻璃幕墙');
    }


    // Far crowns are original Cycles renders of the same CC0 tree used in
    // the foreground. The camera-facing plane pivots at the trunk, including
    // in the water reflection. An overhead tilt keeps crowns in aerial views.
    const plantedCount=planted.length;
    const trees=planted;
    for(let k=0;k<treeData.length;k+=4)
      trees.push([treeData[k]/10,treeData[k+1]/10,treeData[k+2]*.01,treeData[k+3]*.01]);
    trees.push(...shrubs);
    const canopy=[],uv=[],tint=[],facesTree=[],centers=[],palette=[0xbfffd6,0xd1fcca,0xe5f8a1,0x94dad6,0xa9e4be,0xe4dfa8];
    const species=[];
    for(const [i,[x,y,z,h]] of trees.entries()){
      const k=Math.floor(rand()*4),w=h*((i<plantedCount ? .76 : 1.09)+rand()*.39),u=(k%2)*.5,v=k>=2?.5:0;
      const color=C(palette[Math.floor(rand()*palette.length)]).multiplyScalar((.65+rand()*.47)*(1.07+.22*Math.sin(.06*x+.021*y)));
      const lit=1+.14*Math.sin(x*.134+y*.179);
      const a=i*4;
      const def=[[-.56,-.059],[.56,-.059],[.56,1.079],[-.56,1.079]];
      for(const [dx,dz] of def){
        canopy.push(dx*w,0,dz*h);
        centers.push(x,y,z);
        tint.push(...color.clone().multiplyScalar(dz>0?lit*1.44:.19).toArray());
      }
      species.push([k,rand()*tau,w/h,color]);
      uv.push(u+.002,v+.002,u+.498,v+.002,u+.498,v+.498,u+.002,v+.498);
      facesTree.push(a,a+1,a+2,a,a+2,a+3);
    }
    const far=new T.BufferGeometry();
    far.setIndex(facesTree);
    far.setAttribute('position',new T.Float32BufferAttribute(canopy,3));
    far.setAttribute('center',new T.Float32BufferAttribute(centers,3));
    far.setAttribute('color',new T.Float32BufferAttribute(tint,3));
    far.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
    const farMat=new T.MeshBasicMaterial({map:forestTex,alphaTest:.21,vertexColors:true,side:T.DoubleSide});
    const viewpoint={value:V()};
    farMat.onBeforeCompile=s=>{
      s.uniforms.viewpoint=viewpoint;
      s.vertexShader='attribute vec3 center;uniform vec3 viewpoint;\n'+s.vertexShader.replace('#include <begin_vertex>',
        'vec3 delta=viewpoint-center;vec3 axis=normalize(vec3(-delta.y,delta.x,.0001));'+
        'vec3 top=normalize(mix(vec3(0,0,1.),normalize(cross(normalize(delta),axis)),smoothstep(.35,.99,normalize(delta).z)));'+
        'vec3 transformed=center+axis*position.x+top*position.z;');
    };
    const farTrees=add(far,farMat,'湖岸与林冠');
    farTrees.frustumCulled=false;
    // Rebuild the close foreground from the scanned trunk and branch
    // skeleton. Each cluster consists of multiple leaves on small shoots.
    // This keeps the high canopy open to light at real walking scale.
    function sprigMap(willow=false) {
      const cv=document.createElement('canvas');
      cv.height=cv.width=512;
      const c=cv.getContext('2d');
      const line=(x,y,X,Y,w,col)=>{
        c.beginPath();c.moveTo(x,y);c.lineTo(X,Y);c.lineWidth=w;c.strokeStyle=col;c.stroke();
      };
      function leaf(x,y,a,len) {
        const s=(willow?.116:.228)*len;
        c.save();c.translate(x,y);c.rotate(a);
        const hue=(willow?68:71)+rand()*29, bright=24+21*rand(),sat=21+16*rand();
        const g=c.createLinearGradient(-s,0,s,-len*.86);
        g.addColorStop(0,'hsl('+hue+','+sat+'%,'+(bright-14)+'%)');
        g.addColorStop(.63,'hsl('+hue+','+sat+'%,'+bright+'%)');
        g.addColorStop(1,'hsl('+hue+','+sat+'%,'+(bright+17)+'%)');
        c.fillStyle=g;c.beginPath();c.moveTo(0,0);
        c.bezierCurveTo(-s*1.29,-len*.27,-.89*s,-len*.71,.2*s,-len);
        c.bezierCurveTo(.92*s,-len*.55,1.24*s,-len*.21,0,0);
        c.fill();
        line(0,0,.067*s,-len*.8,1.58,'rgba(240,237,145,.33)');
        c.restore();
      }
      function sprig(x,y,a,len,width) {
        const dx=Math.sin(a)*len,dy=-Math.cos(a)*len;
        line(x,y,x+dx,y+dy,width,'#654f32');
        for(let j=1;j<11;j++){
          const f=.078*j+.081;
          leaf(x+dx*f,y+dy*f,a+(j%2?1:-1)*(.58+.63*rand()),31+33*rand());
        }
        leaf(x+dx,y+dy,a,57);
      }
      if(!willow){
        line(256,512,249,82,5,'#61472a');
        for(let j=0;j<13;j++){
          const side=j%2?1:-1, y=462-j*22;
          sprig(256-j*.44,y,side*(.69+rand()*.71),193-j*4,3);
        }
        sprig(249,214,.17,136,3.5);
      }else for(let k=0;k<5;k++){
        let x=53+95*k;
        for(let j=0;j<36;j++){
          const y=9+12*j,n=x+(rand()-.5)*12;
          line(x,y,n,y+14,2.3,'#768035');
          leaf(n,y+12,pi+(j%2?1:-1)*(.25+.58*rand()),26+39*rand());x=n;
        }
      }
      const t=new T.CanvasTexture(cv);t.encoding=T.sRGBEncoding;
      return t;
    }
    const leafAtlas=sprigMap(),willowAtlas=sprigMap(true);
    function foliageMaterial(map) {
      const mat=new T.MeshLambertMaterial({map,alphaTest:.333,side:T.DoubleSide,vertexColors:true});
      mat.onBeforeCompile=s=>{
        s.fragmentShader=s.fragmentShader.replace('#include <output_fragment>',
          'outgoingLight=outgoingLight*1.07+diffuseColor.rgb*.33;\n#include <output_fragment>');
      };
      return mat;
    }
    const leaves=foliageMaterial(leafAtlas);
    function leafGeometry(stride){
      const src=leafGeo.attributes.position,p=[],c=[],uv=[],idx=[];
      for(let j=0;j<src.count-3;j+=4*stride){
        const m=V().fromBufferAttribute(src,j).lerp(V().fromBufferAttribute(src,j+2),.5);
        const gain=(.28+m.z*.286)*(.81+.35*rand());
        const scale=Math.sqrt(stride)*.91;
        const t=V(),base=p.length/3;
        for(let i=0;i<4;i++) {
          t.fromBufferAttribute(src,j+i).sub(m).multiplyScalar(scale).add(m);
          p.push(...t.toArray());c.push(gain*.96,gain,gain*.98);
        }
        uv.push(0,0,1,0,1,1,0,1);idx.push(base,base+1,base+2,base,base+2,base+3);
      }
      return buildGeometry(p,c,idx,uv);
    }
    function smallPlant(mode) {
      const p=[],c=[],uv=[],idx=[];
      const n=mode==='reed'?26:mode==='willow'?145:58;
      for(let j=0;j<n;j++){
        const a=j*2.399963,dx=Math.cos(a),dy=Math.sin(a),r=Math.sqrt(rand());
        const L=(.77+.31*rand())*(1-r*.24);
        const gray=.66+rand()*.61;
        const base=p.length/3;
        if(mode==='reed'){
          const x=dx*r*.57,y=dy*r*.57;
          const k=.014+rand()*.022;
          for(let i=0;i<=3;i++){
            const t=i/3,bend=(.28*r+.035)*t*t,w=k*(1-t*t*.97),z=L*(t-.23*t*t*r);
            for(const s of [-1,1]){
              const q=t*gray+.17;
              p.push(x+dx*bend+s*w*dy+.28*t*t,y+dy*bend-s*w*dx,z);
              c.push(.239*q,.281*q,.052*q);
            }
            const b=base+i*2;
            if(i)idx.push(b-2,b-1,b,b-1,b+1,b);
          }
        }else if(mode==='willow'){
          const x=dx*r*2.91,y=dy*r*2.49,h=1.46+3.44*rand();
          const top=4.17+.889*rand()+.696*(1-r);
          for(let i=0;i<=4;i++){
            const t=i/4;
            for(const s of [-1,1]){
              const q=(1-.39*t)*gray;
              const bend=.153*Math.sin(a*3+t*5.77)+.129*Math.sin(t*6.71);
              p.push(x+dx*bend+dy*s*.4+.27*t*t,y+dy*bend-dx*s*.4+.31*t*t,top-t*h);
              c.push(q,q,q);uv.push((s+1)/2,1-t);
            }
            const b=base+i*2;
            if(i)idx.push(b-2,b-1,b,b-1,b+1,b);
          }
        }else{
          for(const [s,t] of [[-1,0],[1,0],[1,1],[-1,1]]){
            const w=.23*s,spread=.43*r*(1+.94*t);
            p.push(dx*spread+w*dy,dy*spread-w*dx,(t*.81+.152)*L*(1-.38*r*r));
            const q=(.223+.87*t)*gray;
            c.push(q,q,q);uv.push((1+s)/2,t);
          }
          idx.push(base,base+1,base+2,base,base+2,base+3);
        }
      }
      return buildGeometry(p,c,idx,uv.length?uv:null);
    }
    const bark=new T.MeshLambertMaterial({map:tex('island_tree_01_diff_1k.jpg')});
    const turf=new T.MeshLambertMaterial({map:tex('grass_medium_01_diff_1k.jpg'),
      alphaMap:tex('grass_medium_01_alpha_1k.jpg',false),alphaTest:.25,side:T.DoubleSide});
    turf.onBeforeCompile=s=>{
      s.fragmentShader=s.fragmentShader.replace('#include <output_fragment>',
        'outgoingLight=outgoingLight*1.18+diffuseColor.rgb*.61;\n#include <output_fragment>');
    };
    const twig=new T.MeshLambertMaterial({color:C(0x67543c),side:T.DoubleSide});
    const plant=smallPlant('bush');
    const stone=new T.MeshLambertMaterial({map:tex('namaqualand_boulder_03_diff_1k.jpg')});
    const seedling=new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide});
    const obj=new T.Object3D();
    function instances(name,g,mat,count) {
      const m=new T.InstancedMesh(g,mat,count);
      m.frustumCulled=false;m.name=name;
      group.add(m);
      return m;
    }
    function set(m,i,x,y,z,a,w,d,h,color) {
      obj.position.set(x,y,z);
      obj.rotation.z=a;
      obj.scale.set(w,d,h);
      obj.updateMatrix();m.setMatrixAt(i,obj.matrix);
      if(color)m.setColorAt(i,color);
    }
    function finish(m,count) {
      m.count=count;
      m.instanceMatrix.needsUpdate=true;
      if(m.instanceColor)m.instanceColor.needsUpdate=true;
    }
    const bush=instances('林缘灌丛',plant,leaves,850);
    const stones=instances('水边碎石',stoneGeo,stone,620);
    const sedge=instances('菖蒲与灯心草',smallPlant('reed'),seedling,710);
    const grass=instances('草坡',grassGeo,turf,8900);
    const closeLeaves=leafGeometry(9),middleLeaves=leafGeometry(38);
    const remoteStem=new T.CylinderGeometry(.073,.144,3.19,7).rotateX(pi*.5).translate(0,0,1.49);
    const elmMat=new T.MeshLambertMaterial({color:C(0x584c3b)});
    const forest=[
      [instances('近岸树皮',barkGeo,bark,37),instances('近岸树叶',closeLeaves,leaves,37),instances('近岸树枝',twigGeo,twig,37)],
      [instances('乔木树干',remoteStem,elmMat,118),instances('林冠',middleLeaves,leaves,118)]
    ];
    const strands=instances('垂柳',smallPlant('willow'),foliageMaterial(willowAtlas),willows.length);
    const domes=instances('柳冠',plant,leaves,willows.length*21);
    const trunk=instances('柳干',barkGeo,bark,willows.length);
    willows.forEach(([x,y,z,a,s],i)=>{
      const X=x+1.72*Math.cos(a)*s, Y=y+1.72*Math.sin(a)*s;
      set(trunk,i,x,y,z,a,1.06*s,1.22*s,1.47*s,C(0xcfc8b9));
      set(strands,i,X,Y,z,a,s,s,s,C(0xe7edba));
      for(let j=0;j<21;j++){
        const an=j*2.39996,r=Math.sqrt((j+.19)/21);
        set(domes,21*i+j,X+Math.cos(an)*r*2.49*s,Y+Math.sin(an)*r*2.29*s,
          z+(3.31-r*r*.6+rand()*1.05)*s,an,(1.33+rand())*s,(1.46+rand())*s,(1.83-r*.556+rand()*1.59)*s,C(0xedffbd));
      }
    });
    const colors=[0xc8eaba,0xb4dfbe,0xd0dfc5,0xefdcba,0xf4fcd0,0xfee7c8].map(C);
    const reedColors=[0x939877,0xc8ce90,0xc9ebbe,0xb7db91].map(C);
    const rockColors=[0xa9a494,0x909385,0xc2b798,0x988a77].map(C);
    let previous=[],last=V(Infinity,0,0);
    function update(camera) {
      const p=camera.position;
      viewpoint.value.copy(p);
      if(scene.fog){
        scene.fog.near=58+p.z*.868;
        scene.fog.far=1520+p.z*2.33;
      }
      if(last.distanceToSquared(p)<3.24) return;
      last.copy(p);
      farTrees.castShadow=grass.castShadow=sedge.castShadow=stones.castShadow=false;
      const next=[],range=(x,y,z)=>(x-p.x)**2+(y-p.y)**2+(z-p.z)**2;
      for(let i=0;i<trees.length;i++) {
        const [x,y,z]=trees[i],d=range(x,y,z);
        if(d<105**2)next.push([d,i]);
      }
      next.sort((a,b)=>a[0]-b[0]);
      if(next.length>155)next.length=155;
      for(const i of previous)for(let j=0;j<6;j++)far.index.array[i*6+j]=facesTree[i*6+j];
      previous=[];
      next.forEach(([,i],index)=>{
        const [x,y,z,h]=trees[i], [,angle,s]=species[i];
        previous.push(i);
        far.index.array.fill(i*4,i*6,i*6+6);
        const k=index<37?0:1;
        for(const [j,m] of forest[k].entries()) {
          if(j===2 && index>=12)continue;
          const col=j===1?colors[i%colors.length]:null;
          set(m,index-(k?37:0),x,y,i<plantedCount&&z<3?groundZ(x,y,z)-.19:z,angle,s*h*.146,s*h*.149,h*.214,col);
        }
      });
      far.index.needsUpdate=true;
      for(const [i,m] of forest[0].entries())finish(m,Math.min(i===2?12:37,next.length));
      for(const m of forest[1])finish(m,Math.max(0,next.length-37));
      let N=0;
      for(const [x,y,z,h,a] of garden){
        if(range(x,y,z)>94**2||N>=850)continue;
        set(bush,N++,x,y,z>2?z:groundZ(x,y,z)-.055,a,h*1.16,h,h*1.13,colors[Math.floor(a*17)%6]);
      }
      finish(bush,N);
      N=0;
      for(const [x,y,z,h,a] of rocks){
        if(range(x,y,z)>42**2||N>=367)continue;
        set(stones,N++,x,y,Math.max(-h*.68,groundZ(x,y,z)-h*.46),a,h,h*.89,h*.94,rockColors[Math.floor(a*17)%4]);
      }
      finish(stones,N);
      N=0;
      for(const [x,y,z,h,a] of beds){
        if(range(x,y,z)>115**2||N>=710)continue;
        set(sedge,N++,x,y,groundZ(x,y,z)-.041,a,h,h,h,reedColors[Math.floor(a*17)%4]);
      }
      finish(sedge,N);
      N=0;
      for(const [x,y,z] of pathGrass){
        if(range(x,y,z)>44**2)continue;
        for(let j=0;j<22 && N<8900;j++){
          const a=j*2.39996+x,d=1.12*Math.sqrt(j/22);
          const height=.64+.55*(1+Math.sin(x+y+j));
          const U=x+d*Math.cos(a),W=y+d*Math.sin(a);
          set(grass,N++,U,W,groundZ(U,W,z)-.027,a,.81,.83,height*.71,colors[j%6]);
        }
      }
      for(const [x,y,z] of grassSites) {
        if(range(x,y,z)>56**2)continue;
        for(let j=0;j<24 && N<8900;j++){
          const a=j*2.39996+x,d=.96*Math.sqrt(j/24);
          const U=x+d*Math.cos(a),W=y+d*Math.sin(a);
          set(grass,N++,U,W,groundZ(U,W,z)-.066,a,3,3,4+Math.sin(j+x),colors[j%6]);
        }
      }
      finish(grass,N);
    }


    return {update,views:[
      {name:'喻家湖',eye:[395.16,-517.81,6.14],look:[451.8,-530.98,5.33]},
      {name:'湖畔长椅',eye:[407.34,-556.72,3.93],look:[398,-535,1.24]},
      {name:'湖溪河口',eye:[-24,-644,5.88],look:[-10,-670,3.14]},
      {name:'森林绿道',eye:[444.56,-516.52,3.96],look:[431.9,-486,3.86]},
      {name:'时见鹿',eye:[439.12,-528.29,4.69],look:[486.6,-539.2,6.3]},
      {name:'岸线俯瞰',eye:[-236,-693,1123],look:[-47,-75,0]},
      {name:'马鞍山麓',eye:[276,-479,246],look:[-73,-167,0]},
      {name:'书店庭院',eye:[454.14,-525.8,4.95],look:[477.62,-537.1,6.41]}
    ]};
  };
})(window);
