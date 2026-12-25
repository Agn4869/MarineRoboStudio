// Walkable light station. ENU in the world, local +Y into the house.
// The imported exterior has solid walls. Use a first-person room cutaway
// only while visiting, leaving the original shoreline mesh and UVs intact.
(function(global){
  'use strict';
  const pi=Math.PI, tau=2*pi, clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
  const heading=.38, C=Math.cos(heading), S=Math.sin(heading);
  const porch=4.93+1.40*.57, sill=4.93+1.90*.57, gallery=4.93+22.92*.57;
  const tx=-3.6*.57, ty=.6*.57, hx=3.7*.57;
  const steps=72, sweep=tau*4;
  const wood=0x846046, pine=0x355751, cream=0xd9cfb5;
  const iron=0x243539, brass=0xb78d47, white=0xe6e2d2, ink=0x172932;

  // Cheap local bounce light. Keep the room lighting off the rest of the
  // coast and avoid a new set of shadow maps when opening the door.
  function lightInterior(mat,room){
    const house=room==='house';
    mat.customProgramCacheKey=()=> 'light-station-'+room;
    mat.onBeforeCompile=shader=>{
      const vary='varying vec3 vRoom;\nvarying vec3 vFace;\n';
      shader.vertexShader=vary+shader.vertexShader.replace('#include <begin_vertex>',`
        #include <begin_vertex>
        vRoom = (instanceMatrix * vec4(position,1.)).xyz;
        vFace = normalize(mat3(instanceMatrix) * normal);
      `);
      const bounce=house?`
        // Window pools, furniture contact shadows and warm desk lamp.
        vec3 p = vRoom;
        float corners = (1.-smoothstep(1.28,1.68,abs(p.x))) *
                        (1.-smoothstep(1.28,1.68,abs(p.y)));
        float ground = 1.-smoothstep(.02,.34,p.z);
        float desk = smoothstep(.72,1.12,p.y);
        float bunk = 1.-smoothstep(-1.14,-.76,p.x);
        float shade = .57 + .45*corners - .27*ground*max(desk,bunk);
        shade *= 1. - .48*smoothstep(1.25,2.25,p.z);
        vec3 lamp = vec3(.735,1.236,1.035)-p;
        float glow = max(dot(vFace,normalize(lamp)),0.) *
                     (.15+.85*smoothstep(.01,.30,lamp.z))/(.12+dot(lamp,lamp));
        float light = length(vec2(abs(p.x)-1.,abs(p.y)-1.59));
        float rim = 1. - smoothstep(.12,.86,light);
        outgoingLight *= (shade+.74*rim)*vec3(1.1,1.02,.94);
        outgoingLight += (.47*glow+.048)*diffuseColor.rgb*vec3(1.,.60,.245);
      `:`
        vec3 p = vRoom;
        float edge = smoothstep(.91,1.22,length(p.xy));
        float opening = abs(p.x+p.y);
        float shaft = 1.-smoothstep(.06,.6,opening);
        float dz = abs(mod(p.z,3.0666)-1.53);
        float light = shaft*(1.-smoothstep(.28,1.02,dz));
        outgoingLight *= vec3(.92,.96,1.) * (.80-.28*edge+light);
        outgoingLight += diffuseColor.rgb*vec3(.18,.114,.056)*(.4+light);
      `;
      shader.fragmentShader=vary+shader.fragmentShader.replace('#include <output_fragment>',
        bounce+`
          // Fine grain on the warm timber, filtered out as the camera recedes.
          if(diffuseColor.r>1.52*diffuseColor.g && diffuseColor.r<.55) {
            float row=p.x+.41*p.y+.013*sin(14.*p.y+7.*p.z)+.007*sin(32.*p.y);
            float grain=sin(row*314.+2.*sin(row*54.))+sin(row*107.+sin(12.*p.y));
            outgoingLight *= 1.+.048*grain*(1.-smoothstep(.002,.015,fwidth(row)));
          }
          #include <output_fragment>
        `);
    };
  }

  // Static parts are grouped by primitive, with colour per instance.
  function kit(T,group,room){
    const batch=new Map(), temp=new T.Object3D(), up=new T.Vector3(0,1,0);
    const mat=new T.MeshPhongMaterial({shininess:14,specular:0x282625,side:T.DoubleSide});
    if(room)lightInterior(mat,room);
    const cube=new T.BoxGeometry(), shaft=new T.CylinderGeometry(1,1,1,14);
    let drum;
    function add(geo,color){
      temp.updateMatrix();
      if(!batch.has(geo))batch.set(geo,[]);
      const tint=new T.Color(color);
      if(T.ColorManagement.legacyMode)tint.convertSRGBToLinear();
      batch.get(geo).push([temp.matrix.clone(),tint]);
    }
    function box(x,y,z,w,d,h,color,az=0,rx=0,ry=0){
      temp.position.set(x,y,z);
      temp.scale.set(w,d,h);
      temp.rotation.set(rx,ry,az,'ZYX');
      add(cube,color);
    }
    function rod(a,b,r,color){
      const v=new T.Vector3().fromArray(b).sub(new T.Vector3().fromArray(a));
      temp.position.fromArray(a).addScaledVector(v,.5);
      temp.scale.set(r,v.length(),r);
      temp.quaternion.setFromUnitVectors(up,v.normalize());
      if(r>.11)drum??=new T.CylinderGeometry(1,1,1,48);
      add(r>.11?drum:shaft,color);
    }
    function finish(){
      for(const [geo,list] of batch) {
        const m=new T.InstancedMesh(geo,mat,list.length);
        list.forEach(([matrix,c],i)=>{m.setMatrixAt(i,matrix);m.setColorAt(i,c);});
        m.receiveShadow=m.castShadow=true;
        group.add(m);
      }
    }
    return {box,rod,finish};
  }

  // Timber access from the south beach. The walking surface and the risers
  // are driven by the same dimensions, independent of the rock LOD.
  const toe=32.38, run=.274, rise=.184, n=26;
  const footZ=.585;
  function approach(T,env){
    const group=new T.Group();
    group.name='South beach • light station steps';
    group.position.set(-42,toe,footZ);
    env.coast.add(group);
    const {box,rod,finish}=kit(T,group);
    for(let i=0;i<n;i++){
      const y=(i+.5)*run,z=(i+1)*rise;
      box(0,y,z-.045,1.58,run-.008,.09,[0x896c51,0x80644e,0x98795c,0x8d6e50][i%4]);
      box(0,y-.105,z-.121,1.48,.038,.085,0x4e3c30);
      for(const x of [-.57,.57])box(x,y-.059,z+.001,.023,.023,.004,iron);
      if(i===0||i===n-1||i%6===0)box(0,y-.108,z+.003,1.32,.029,.006,0xd3ab69);
    }
    const pitch=Math.atan2(rise,run), len=Math.hypot(rise,run)*n;
    for(const side of [-1,1]){
      const x=side*.75;
      box(x*.79,n*run/2,n*rise/2-.10,.13,len,.17,0x514438,0,pitch);
      box(x,n*run/2,n*rise/2+.91,.085,len+.16,.076,0xa48157,0,pitch);
      for(let j=0;j<=n;j+=2){
        const y=run*j,z=rise*j;
        box(x,y,z+.397,.074,.078,1.01,pine);
        box(x,y,z+.11,.085,.086,.18,iron);
        if(j%4===0)box(x*.8,y,z*.5-.49,.134,.153,z+.65,0x4a4038);
      }
      for(const z of [.34,.62])rod([x,0,z],[x,n*run,n*rise+z],.017,0x978261);
    }
    finish();
  }

  function panel(T,parent,w,h,draw){
    const canvas=document.createElement('canvas');
    canvas.width=768;canvas.height=Math.round(768*h/w);
    const g=canvas.getContext('2d');
    draw(g,canvas.width,canvas.height);
    const map=new T.CanvasTexture(canvas);
    map.encoding=T.sRGBEncoding;map.anisotropy=4;
    const m=new T.Mesh(new T.PlaneGeometry(w,h),new T.MeshBasicMaterial({map}));
    parent.add(m);
    return m;
  }
  function chartPrint(T,room,env,w,h){
    return panel(T,room,w,h,(g,W,H)=>{
      g.fillStyle='#e4dac0';g.fillRect(0,0,W,H);
      const unit=(H-55)/175, x=a=>W/2+a*unit, y=a=>H/2+14-a*unit;
      g.fillStyle='#366268';g.font='bold 23px sans-serif';
      g.fillText('LIGHT STATION    /    01',26,36);
      g.font='16px monospace';g.fillText('COASTAL SURVEY    •    20 m',W-260,36);
      g.fillStyle='#84afb1';g.fillRect(21,53,W-42,H-74);
      for(const o of [...env.islands,...env.reefs]){
        for (const [k,tint] of [[13,'#a6c2b6'],[7,'#c0d0bc'],[0,'#e6d29e']]){
          g.beginPath();
          for(let j=0;j<=64;j++){
            const a=tau*j/64,u=1+.078*Math.sin(6*a)+.05*Math.sin(11*a);
            g.lineTo(x(o.x+((o.rx||o.r)+k)*u*Math.cos(a)),y(o.y+((o.ry||o.r)+k)*u*Math.sin(a)));
          }
          g.fillStyle=tint;g.fill();g.strokeStyle='#56827e';g.stroke();
        }
      }
      g.strokeStyle='#32596163';g.lineWidth=1;
      for(let i=-100;i<=100;i+=20){
        g.beginPath();g.moveTo(x(i),53);g.lineTo(x(i),H-21);g.stroke();
        if(Math.abs(i)<80){g.beginPath();g.moveTo(21,y(i));g.lineTo(W-21,y(i));g.stroke();}
      }
      g.strokeStyle='#b64f30';g.lineWidth=3;g.setLineDash([11,6]);g.beginPath();
      for(const [e,n] of [[11,-43],[-4,-43],[-10,-21],[-21,4],[-35,15],[-42,30]])g.lineTo(x(e),y(n));
      g.stroke();g.fillStyle='#102f39';g.font='bold 19px sans-serif';
      g.fillText('灯塔岛',x(-38),y(49));g.fillText('试验码头',x(12),y(-42));
      for(const b of env.buoyCoords){g.beginPath();g.arc(x(b.x),y(b.y),5,0,tau);g.fill();}
    });
  }

  function keeperRoom(T,env){
    const g=new T.Group();
    g.name='Keeper • watch room';
    g.position.set(hx,.228,sill);
    const {box,rod,finish}=kit(T,g,'house');
    const boards=[0x79513b,0x8c6246,0x916b4d,0x83583d];
    // Tongue-and-groove floor, timber wainscot and open roof trusses.
    for(let i=0;i<20;i++)box(-1.615+i*.17,0,-.045,.168,3.48,.09,boards[i%4]);
    for(const s of [-1,1]){
      const y=1.68*s;
      box(0,y,.269,3.48,.105,.54,pine);
      box(0,y,1.445,3.48,.105,.29,cream);
      for(const x of [-1.52,0,1.52])box(x,y,.917,x? .36:1.32,.103,.766,cream);
      for(const x of [-1,1]){
        // A real opening on the seaward wall. The north windows look out
        // towards the tree line and use the same scene camera.
        for(const dx of [-.344,0,.344])box(x+dx,y-s*.06,.911,.036,.12,.825,white);
        for(const z of [.535,.934,1.29])box(x,y-s*.06,z,.728,.12,.036,white);
        box(x,y-s*.105,.511,.802,.197,.04,wood);
      }
      box(s*1.7,0,1.405,.096,3.5,2.81,cream);
      box(s*1.66,0,.274,.074,3.4,.55,pine);
      for(const z of [.065,.54]){
        box(0,s*1.60,z,3.34,.055,.059,wood);
        box(s*1.608,0,z,.055,3.22,.059,wood);
      }
      const slope=-s*.584;
      box(0,s*.842,2.12,3.52,2.07,.13,0xb99a75,0,slope);
      for(const x of [-1.52,-.52,.52,1.52])box(x,s*.84,2.022,.095,2.07,.113,wood,0,slope);
      for(const z of [1.49,1.64])box(0,s*1.51,z,3.45,.105,.078,0x68442e);
    }
    box(0,0,2.546,3.45,.145,.13,0x624330);
    for(const x of [-1.52,-.52,.52,1.52])box(x,0,1.75,.09,2.65,.1,0x654631);

    // Door and recessed panel frames.
    box(0,-1.57,.665,.606,.072,1.33,0x21443c);
    for(let j=0;j<4;j++)box(0,-1.525,.185+j*.301,.48,.027,.233,0x2f584f);
    for(const s of [-1,1])box(.33*s,-1.55,.666,.059,.119,1.35,wood);
    box(0,-1.55,1.348,.725,.119,.06,wood);
    rod([-.22,-1.548,.657],[-.22,-1.447,.657],.033,brass);
    // Nautical chart, writing desk, station log and VHF set.
    const board=chartPrint(T,g,env,1.105,.752);
    board.position.set(0,1.566,.996);board.rotation.x=pi/2;
    box(0,1.595,.996,1.169,.047,.809,0x553928);
    box(.04,1.216,.602,2.63,.709,.081,0x946849);
    for(const x of [-1.186,1.245])for(const y of [.947,1.48])box(x,y,.286,.094,.083,.572,0x533a2b);
    for(let i=0;i<3;i++){
      box(.92,1.246,.128+i*.164,.48,.508,.158,0x5c4030);
      box(.92,.971,.128+i*.164,.455,.048,.14,0x78533b);
      box(.92,.933,.135+i*.164,.127,.029,.024,brass);
    }
    const map=new T.Mesh(new T.PlaneGeometry(.65,.446),board.material);
    map.position.set(-.113,1.193,.651);map.rotation.z=-.161;g.add(map);
    box(.417,1.16,.659,.273,.351,.034,0x223b4b,.19);
    box(.417,1.16,.683,.247,.327,.017,0xe1d4ae,.19);
    for(let i=0;i<10;i++)box(.4+i*.004,1.256-i*.021,.693,.164,.0026,.002,0x6c8587,.19);
    rod([.311,1.015,.699],[.536,1.244,.699],.009,0x9e4431);
    box(-.846,1.296,.767,.484,.245,.25,ink);
    const display=panel(T,g,.186,.054,(ctx,w,h)=>{
      ctx.fillStyle='#87bba8';ctx.fillRect(0,0,w,h);
      ctx.fillStyle='#112824';ctx.font='bold 155px monospace';
      ctx.fillText('CH 16',27,171);ctx.fillRect(w-196,46,137,23);
      for(let i=0;i<4;i++)ctx.fillRect(w-196+i*37,152-17*i,25,20+17*i);
    });
    display.position.set(-.936,1.156,.802);display.rotation.x=pi/2;
    box(-.936,1.166,.802,.199,.016,.063,iron);
    for(let i=0;i<8;i++)box(-.959+i*.018,1.164,.729,.008,.016,.048,0x0c1f29);
    for(const x of [-.757,-.673]){
      rod([x,1.18,.771],[x,1.137,.771],.039,0x526066);
      rod([x,1.14,.771],[x,1.108,.771],.032,0x232e34);
      box(x,1.106,.791,.005,.004,.021,white);
    }
    for(let i=0;i<5;i++)box(-.787+i*.031,1.162,.852,.023,.024,.012,i===4?0xc9562b:0xb8b4a6);
    rod([-1.042,1.32,.87],[-1.09,1.321,1.244],.009,iron);
    // Articulated brass reading lamp with an enamel shade.
    rod([.925,1.322,.644],[.925,1.322,.68],.121,brass);
    rod([.925,1.322,.68],[.965,1.33,1.128],.016,brass);
    rod([.965,1.33,1.128],[.735,1.236,1.178],.015,brass);
    const shade=new T.Mesh(new T.CylinderGeometry(.052,.154,.124,28),new T.MeshPhongMaterial({color:0x1b4b42}));
    shade.rotation.x=pi/2;shade.position.set(.735,1.236,1.103);g.add(shade);
    const bulb=new T.Mesh(new T.SphereGeometry(.044,14,8),new T.MeshBasicMaterial({color:0xffe6ab}));
    bulb.position.set(.735,1.236,1.032);g.add(bulb);

    // A ship's clock and folded blanket over the wall berth.
    for(const [r,d,col] of [[.242,.048,brass],[.219,.071,0xf1ead2]])
      rod([-1.65,.12,1.249],[-1.65+d,.12,1.249],r,col);
    for(let i=0;i<12;i++){
      const a=i*pi/6;
      box(-1.571,.12-.182*Math.sin(a),1.249+.182*Math.cos(a),.01,.013,.04,ink,0,a);
    }
    for(const [y,z] of [[.212,1.294],[-.009,1.344]])rod([-1.56,.12,1.249],[-1.56,y,z],.011,iron);
    box(-1.318,-.36,.179,.604,1.79,.275,0x624434);
    box(-1.318,-.36,.372,.617,1.77,.134,0xe6dfcb);
    box(-1.318,-.623,.451,.618,1.213,.036,0x304e60);
    for(let i=0;i<3;i++)box(-1.318,-.833+i*.053,.473,.626,.021,.012,0xdcb780);
    box(-1.318,.229,.481,.472,.312,.132,0xf0e8d7,.04);
    // Reference books, tide gauges and an orange flotation ring.
    for(const z of [.53,.86,1.19])box(1.502,.247,z,.291,1.064,.042,wood);
    const spines=[pine,0x93513a,ink,0xbba077,0x873b2f];
    for(let i=0;i<11;i++){
      const y=-.198+i*.074, h=.205+.046*Math.sin(i*56);
      box(1.51,y,.554+h/2,.206,.067,h,spines[i%5]);
      box(1.402,y,.601,.014,.061,.015,brass);
    }
    const ring=new T.Mesh(new T.TorusGeometry(.235,.054,12,48),new T.MeshPhongMaterial({color:0xdb5428}));
    ring.position.set(1.553,-.878,1.025);ring.rotation.y=pi/2;g.add(ring);
    for(let i=0;i<4;i++){
      const a=i*pi/2;
      box(1.551,-.878-.235*Math.sin(a),1.025+.235*Math.cos(a),.114,.077,.117,white,0,a);
    }
    finish();
    return g;
  }

  function towerWell(T) {
    const g=new T.Group();
    g.name='Lantern access • spiral stair';
    g.position.set(tx,ty,porch);
    const {box,rod,finish}=kit(T,g,'tower');
    const height=gallery-porch, rise=height/steps, da=sweep/steps;
    function at(a,r,z){return [r*Math.cos(a),r*Math.sin(a),z];}
    rod([0,0,-.05],[0,0,height+1.79],.12,pine);
    rod([0,0,height+1.71],[0,0,height+1.79],1.28,wood);
    for(let j=0;j<18;j++){
      const a=j*tau/18;
      box(...at(a,1.20,height+.85),.116,.445,1.73,cream,a);
      box(...at(a,.644,height+1.66),1.185,.045,.085,pine,a);
    }
    rod([0,0,-.09],[0,0,0],1.31,wood);
    const treads=new T.InstancedMesh(new T.RingGeometry(.096,1.242,8,1,0,da+.004),
      new T.MeshPhongMaterial({side:T.DoubleSide,color:0x825638,shininess:8}),steps);
    if(T.ColorManagement.legacyMode)treads.material.color.convertSRGBToLinear();
    lightInterior(treads.material,'tower');
    for(let i=0;i<steps;i++){
      const a=-pi/2+i*da,z=(i+1)*rise;
      treads.setMatrixAt(i,new T.Matrix4().makeRotationZ(a).setPosition(0,0,z));
      box(...at(a,.67,z-rise*.5),1.16,.036,rise,0x315150,a);
      box(...at(a,.67,z+.001),1.16,.032,.009,brass,a);
      for(const r of [.472,1.062])rod(at(a,r,z+.005),at(a,r,z+.008),.006,iron);
      if(i%2===0){
        rod(at(a,.35,z),at(a,.35,z+.785),.019,pine);
        rod(at(a,.35,z+.04),at(a,.35,z+.088),.028,brass);
        rod(at(a,.35,z+.715),at(a,.35,z+.774),.024,brass);
      }
      rod(at(a,.35,z+.755),at(a,.35,z+.806),.03,wood);
      rod(at(a,.35,z+.78),at(a+da,.35,z+rise+.78),.029,wood);
    }
    g.add(treads);
    // Curved masonry, belt courses and narrow seaward light slits.
    const parts=36, angle=tau/parts;
    for(let j=0;j<parts;j++){
      const a=j*angle-pi/2;
      for(let k=0;k<4;k++){
        const floor=k*height/4;
        const r=1.31-.033*k;
        // A pair of narrow openings per revolution keeps the next flight visible.
        const narrow=j%18===4||j%18===5;
        const stripe=[0xe0d7bf,0xded3ba,0xddd5be][(j+2*k)%3];
        box(...at(a,r,floor+.358),.136,r*angle+.026,.725,pine,a);
        if(!narrow)box(...at(a,r,floor+.71+(height/4-.7)*.5),.136,r*angle+.026,height/4-.68,stripe,a);
        else {
          box(...at(a,r,floor+.895),.136,r*angle+.022,.38,cream,a);
          box(...at(a,r,floor+2.53),.136,r*angle+.022,1.097,cream,a);
          for(const z of [1.09,1.548,1.973])box(...at(a,r-.054,floor+z),.16,r*angle+.035,.04,wood,a);
          for(const side of [-1,1]){
            if(side===-1&&j%18===5)continue;
            const edge=a+side*angle*.5;
            box(...at(edge,r-.03,floor+1.54),.144,.036,.949,wood,edge);
          }
        }
        box(...at(a,r-.072,floor+.721),.068,r*angle+.017,.043,brass,a);
        box(...at(a,r-.065,floor+2.992),.06,r*angle+.014,.08,wood,a);
      }
    }
    for(let j=0;j<4;j++){
      const z=j*height/4+1.53;
      box(-.441,-1.052,z,.279,.062,.238,pine,-.39);
      const plate=panel(T,g,.224,.178,(c,w,h)=>{
        c.fillStyle='#113934';c.fillRect(0,0,w,h);
        c.fillStyle='#f1dcb0';c.textAlign='center';c.font='bold 425px sans-serif';c.fillText('0'+(j+1),w*.5,h*.76);
      });
      plate.position.set(-.421,-1.017,z);plate.rotation.set(pi/2,0,pi-.39,'ZYX');
    }
    finish();
    return g;
  }

  global.createLightStation=function(T,env){
    const island=env.islands?.find(s=>s.lighthouse);
    if(!island || !env.coast) return null;
    approach(T,env);
    const ox=island.x-.55,oy=island.y-.4;
    const rooms=new T.Group();
    rooms.position.set(ox,oy,0);
    rooms.rotation.z=heading;
    env.coast.add(rooms);
    const clampStep=(v)=>clamp(v,0,n);
    function stairHeight(x,y){
      if(Math.abs(x+42)>.795 || y<toe-.09 || y>toe+n*run+.17)return null;
      return footZ+rise*clampStep(Math.floor((y-toe)/run)+1);
    }
    function rail(x,y){
      return y>toe && y<toe+run*n && Math.abs(Math.abs(x+42)-.749)<.105;
    }
    function local(x,y){
      return {u:C*(x-ox)+S*(y-oy),v:-S*(x-ox)+C*(y-oy)};
    }
    function world(u,v,z,yaw){
      return {x:ox+C*u-S*v,y:oy+S*u+C*v,z,yaw:yaw+heading};
    }
    function door(pos){
      if(!env.keeperShell||pos.z<5.04||pos.z>6.12)return null;
      const {u,v}=local(pos.x,pos.y);
      if(v< -3.55||v> -1.55)return null;
      if(Math.abs(u-tx)<1.04)return 'tower';
      if(Math.abs(u-hx)<1.02)return 'house';
      return null;
    }

    let zone='',house,well,place,oldNear,oldZoom,viewCamera;
    let step=0,look=0,pitch=0,footfall=0;
    let onLanding=false;
    function show(next){
      if(next==='house'&&!house){house=keeperRoom(T,env);rooms.add(house);}
      if(next==='tower'&&!well){well=towerWell(T);rooms.add(well);}
      if(house)house.visible=next==='house';
      if(well)well.visible=next==='tower';
      if(env.keeperShell)env.keeperShell.visible=!next||next==='balcony';
      zone=next;
    }
    function enter(kind,camera){
      if((kind!=='house'&&kind!=='tower')||!env.keeperShell||zone)return;
      viewCamera=camera;
      oldNear=camera.near;oldZoom=camera.zoom;
      camera.near=.035;camera.zoom=oldZoom*(kind==='tower' ? .715 : .865);
      camera.updateProjectionMatrix();
      show(kind);
      step=footfall=0;
      look=kind==='house'?pi/2:0;
      pitch=kind==='house'?-.087:-.143;
      place={x:0,y:-1.06};
    }
    function leave(){
      if(!zone)return null;
      const houseExit=zone==='house';
      viewCamera.near=oldNear;viewCamera.zoom=oldZoom;
      viewCamera.updateProjectionMatrix();viewCamera=null;
      show('');
      return world(houseExit?hx:tx,-2.53,porch,-pi/2);
    }
    function climb(){
      if(zone!=='tower')return;
      show('balcony');
      viewCamera.zoom=.92*oldZoom;viewCamera.updateProjectionMatrix();
      // Do not carry the climb input straight to the outer edge of the deck.
      onLanding=true;
      place={angle:-pi/2,radius:1.368};
      look=-pi/2;
      pitch=-.247;
    }
    function drag(dx,dy){
      look-=dx*.005;
      pitch=clamp(pitch-dy*.004,-1.26,1.19);
    }
    function update(dt,t,forward,right,fast,pos){
      let eye=1.107;
      const speed=fast?2.24:1.32;
      let here;
      if(zone==='tower'){
        step=clamp(step+dt*forward*(fast?7.2:3.8),0,steps);
        look-=dt*right*1.59;
        if(step>=steps)climb();
        else{
          const a=-pi/2+sweep*step/steps;
          const z=porch+(gallery-porch)*step/steps;
          here=world(tx+.884*Math.cos(a),ty+.884*Math.sin(a),z,a+pi/2+1.007+look);
          eye+=.013*Math.sin(tau*step);
        }
      }
      if(zone!=='tower'){
        const h=dt*speed/Math.max(1,Math.hypot(forward,right));
        if(zone==='house'){
          const dx=(forward*Math.cos(look)+right*Math.sin(look))*h;
          const dy=(forward*Math.sin(look)-right*Math.cos(look))*h;
          // Slide along the desk, bunk, windows and shelves.
          const open=(x,y)=>x>=-1.416 && x<=1.295 && y>=-1.28 && y<=.685 &&
            !(x<-.86&&y<.64) && !(x>1.158&&y>-.44);
          if(open(place.x+dx,place.y))place.x+=dx;
          if(open(place.x,place.y+dy))place.y+=dy;
          here=world(hx+place.x,.228+place.y,sill,look);
        }else{
          // A / D follow the circular rail. Keep the user's chosen viewing
          // angle relative to the sea, including after a full revolution.
          if(forward<=0)onLanding=false;
          if(onLanding)forward=0;
          const offset=look-place.angle;
          const turn=h*(forward*Math.sin(offset)-right*Math.cos(offset))/place.radius;
          place.radius=clamp(place.radius+h*(forward*Math.cos(offset)+right*Math.sin(offset)),1.337,1.704);
          place.angle+=turn;
          look+=turn;
          eye=1.057;
          here=world(tx+place.radius*Math.cos(place.angle),ty+place.radius*Math.sin(place.angle),gallery,look);
        }
        if(forward||right)footfall+=dt*speed*5.5;
        eye+=.013*Math.sin(footfall);
      }
      Object.assign(pos,here);
      viewCamera.position.set(here.x,here.y,here.z+eye);
      viewCamera.lookAt(here.x+Math.cos(here.yaw),here.y+Math.sin(here.yaw),here.z+eye+Math.tan(pitch));
    }
    function nearIsland(x,y){
      return (x-island.x)**2 + (y-island.y)**2 < 18**2;
    }
    return {stairHeight,rail,door,enter,leave,climb,drag,update,nearIsland,get zone(){return zone;},
      beach:{x:-42,y:31.72,yaw:pi/2}};
  };
})(window);
