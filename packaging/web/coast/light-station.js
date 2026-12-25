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
        mat3 basis = mat3(instanceMatrix);
        vFace = normalize(basis * (normal / vec3(dot(basis[0],basis[0]),
             dot(basis[1],basis[1]), dot(basis[2],basis[2]))));
      `);
      const bounce=house?`
        // Warm indirect bounce and cool window reveals in local metres.
        vec3 p = vRoom;
        vec3 normalL = normalize(vFace);
        vec2 wall = vec2(1.94,1.65) - abs(p.xy-vec2(.055,0.));
        float ground = 1.-smoothstep(.0,.24,p.z);
        float shade = (.64+.32*smoothstep(.0,.32,min(wall.x,wall.y))) *
                      mix(.63,1.,smoothstep(.0,.16,max(p.z,min(wall.x,wall.y))));
        shade *= 1.-.66*smoothstep(1.28,2.44,p.z);
        float sillGap = min(abs(p.x+1.311),abs(p.x-(p.y>0.?.513:1.254)));
        float rim = 1.-smoothstep(.08,.69,length(vec2(sillGap,wall.y)));
        rim += 1.-smoothstep(.05,.76,length(vec2(p.y,p.x-2.)));
        rim *= 1.-smoothstep(.25,.64,abs(p.z-.774));
        // Broad contact shadows stay attached to the cabinetry when the sun
        // atlas still contains the closed, opaque exterior of the house.
        float bunk = (1.-smoothstep(-1.12,-.81,p.x))*(1.-smoothstep(.9,1.14,abs(p.y+.36)));
        float desk = smoothstep(.69,1.11,p.y)*(1.-smoothstep(1.29,1.54,abs(p.x)));
        shade *= 1.-ground*(.64*max(desk,bunk)+.21*smoothstep(1.15,1.69,p.x));
        shade *= 1.-.22*(1.-smoothstep(.0,.26,abs(p.z-.50)))*bunk;
        shade *= 1.-.36*(1.-smoothstep(.0,.28,abs(p.z-.743)))*smoothstep(1.32,1.6,p.y);
        float stool = length(p.xy - vec2(-.117,1.072));
        shade *= 1. - .61 * ground * (1.-smoothstep(.12,.38,stool));
        vec2 leg = abs(abs(p.xy-vec2(-.117,1.072))-.142);
        vec2 legs = abs(abs(p.xy-vec2(.013,1.211))-vec2(1.328,.249));
        shade *= 1. - .75*ground*(1.-smoothstep(.017,.095,min(length(leg),length(legs)-.046)));
        shade *= 1. - .42 * smoothstep(1.27,1.6,p.y) * (1.-smoothstep(.03,.14, abs(p.z-.644)));
        float top = (1.-smoothstep(.008,.037,abs(p.z-.743)))*max(normalL.z,0.);
        vec2 radio = max(abs(p.xy-vec2(-.83,1.115))-vec2(.084,.045),0.);
        vec2 logbook = abs(mat2(.991,-.134,.134,.991) * (p.xy-vec2(.377,1.179)))-vec2(.111,.141);
        float contact = min(min(length(radio),length(max(logbook,0.))),
                            min(length(p.xy-vec2(-1.118,1.338))-.065,length(p.xy-vec2(.925,1.322))-.103));
        shade *= 1.-top*.73*(1.-smoothstep(.0,.069,contact));
        // Occlusion peaks in the first 2 cm at each bearing, softens
        // out to 12 cm. No per-pixel ray queries or new shadow atlas.
        vec2 pedestal = max(abs(p.xy-vec2(1.004,1.21))-vec2(.30,.31),0.);
        shade *= 1.-.78*ground*(1.-smoothstep(.0,.104,length(pedestal)));
        float drawer = max(abs(p.x-1.)-.31,abs(p.z-.37)-.244);
        shade *= 1.-.45*(1.-smoothstep(.0,.056,abs(drawer)))*smoothstep(.86,1.,p.y);
        float shelf = max(abs(p.y-.824)-.417,abs(p.x-1.758)-.235);
        float shelfZ = min(abs(p.z-.54), min(abs(p.z-.163),abs(p.z-.895)));
        shade *= 1.-.51*(1.-smoothstep(.0,.059,max(shelf,shelfZ)))*(1.-max(normalL.z,0.));
        float dial = length(vec2(abs(p.y+.05)-.107,p.z-1.08));
        float rimShade = 1.-smoothstep(.06,.113,dial);
        shade *= 1.-.55*rimShade*(1.-smoothstep(-1.775,-1.73,p.x));
        float hoop = abs(length(p.yz-vec2(-.87,.997))-.232);
        shade *= 1.-.48*(1.-smoothstep(.028,.116,hoop))*smoothstep(1.92,1.96,p.x);
        float pillow = length(max(abs(p.xy-vec2(-1.393,.29))-vec2(.236,.124),vec2(0.)));
        shade *= 1.-.64*(1.-smoothstep(.0,.067,pillow))*(1.-smoothstep(.433,.472,p.z));
        shade *= 1.-.29*(1.-smoothstep(.0,.06,abs(p.z-.437)))*bunk;
        shade *= .74+.26*smoothstep(.0,.097,abs(p.z-1.424)+min(wall.x,wall.y));
        // Soft projection of the two south-facing six-light sash windows.
        vec2 q=vec2(p.x+.38*(p.y+1.65),p.z+.374*(p.y+1.65));
        vec2 w=vec2(min(abs(q.x+1.311),abs(q.x-1.254)),abs(q.y-.774));
        float edge=.025+.024*(p.y+1.65);
        float pane=(1.-smoothstep(.244-edge,.244+edge,w.x))*
                   (1.-smoothstep(.32-edge,.32+edge,w.y));
        pane *= (.42+.58*smoothstep(.0,edge,w.x))*(.5+.5*smoothstep(.0,edge,abs(w.y-.105)));
        float sunpatch=pane*max(dot(normalL,vec3(.36,-.88,.32)),0.);
        vec2 qEast=vec2(abs(p.y-.38*(2.-p.x)),abs(p.z+.26*(2.-p.x)-.774));
        sunpatch+=1.7*(1.-smoothstep(.21,.32,qEast.x))*(1.-smoothstep(.28,.38,qEast.y)) *
                  (.48+.52*smoothstep(.0,.054,qEast.x))*(.5+.5*smoothstep(.0,.062,abs(qEast.y-.105)))*
                  max(dot(normalL,vec3(.87,-.38,.26)),0.);
        vec3 lamp = vec3(.735,1.236,1.128)-p;
        float glow = max(dot(normalL,normalize(lamp)),0.) *
                     (.1+.9*smoothstep(.01,.30,lamp.z))/(.095+dot(lamp,lamp));
        outgoingLight *= shade*vec3(1.07,1.02,.975)+.86*rim*vec3(.76,.95,1.11)
                         +sunpatch*vec3(2.88,2.31,1.59);
        // Filtered fabric/plaster tooth, mild varnish crazing and
        // irregular end-grain. Avoid glitter on moving thin members.
        vec3 n=abs(normalL);
        vec2 faceUV = n.z>.7 ? p.xy : n.x>.7 ? p.yz : p.xz;
        vec2 px=abs(fwidth(faceUV));
        vec2 cell=floor(faceUV*461.);
        vec3 h=fract(vec3(cell.xyx)*vec3(.1031,.1030,.0973));
        h+=dot(h,h.yzx+33.33);
        float tooth = fract((h.x+h.y)*h.z)-.5;
        float weave = sin(faceUV.x*1512.)*sin(faceUV.y*1311.);
        outgoingLight *= 1.+(.087*tooth+.028*weave)*(1.-smoothstep(.0013,.0038,max(px.x,px.y)));
        outgoingLight += (.33*glow+.043)*diffuseColor.rgb*vec3(1.,.62,.279);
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
    let zOffset=0;
    function add(geo,color){
      temp.position.z+=zOffset;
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
    // Gently rolled edges. A single shared mesh for cushions, leather
    // spines and enamel housings, all lit by the same room shader.
    let rolled;
    function soft(x,y,z,w,d,h,color,az=0,rx=0,ry=0){
      if(!rolled){
        rolled=new T.BoxGeometry(1,1,1,5,5,5);
        const {position,normal}=rolled.attributes;
        const p=new T.Vector3(),q=new T.Vector3();
        for(let i=0;i<position.count;i++){
          p.fromBufferAttribute(position,i);
          q.copy(p).clampScalar(-.245,.245);
          p.sub(q).normalize();
          normal.setXYZ(i,p.x,p.y,p.z);
          q.multiplyScalar(.407/.245).addScaledVector(p,.093);
          position.setXYZ(i,q.x,q.y,q.z);
        }
      }
      temp.position.set(x,y,z);
      temp.scale.set(w,d,h);
      temp.rotation.set(rx,ry,az,'ZYX');
      add(rolled,color);
    }
    function finish(){
      for(const [geo,list] of batch) {
        const m=new T.InstancedMesh(geo,mat,list.length);
        list.forEach(([matrix,c],i)=>{m.setMatrixAt(i,matrix);m.setColorAt(i,c);});
        m.receiveShadow=m.castShadow=true;
        group.add(m);
      }
    }
    return {box,rod,soft,finish,offset:z=>{zOffset=z;}};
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
      g.fillStyle='#8dacad';g.fillRect(21,53,W-42,H-74);
      g.lineWidth=2;g.strokeStyle='#386065';g.strokeRect(18,50,W-36,H-68);
      g.save();g.beginPath();g.rect(21,53,W-42,H-74);g.clip();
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
      g.fillStyle='#476767';g.font='italic 12px Georgia';
      for(let row=-60;row<=60;row+=20)for(let col=-119;col<120;col+=21){
        if(Math.hypot(col-91,row-56)<25||Math.hypot(col+31,row-47)<17||Math.hypot(col-26,row+42)<17)continue;
        const depth= -env.seabedZ(col,row);
        if(depth>2)g.fillText(depth.toFixed(1),x(col),y(row)+5);
      }
      g.strokeStyle='#32596163';g.lineWidth=1;
      for(let i=-100;i<=100;i+=20){
        g.beginPath();g.moveTo(x(i),53);g.lineTo(x(i),H-21);g.stroke();
        if(Math.abs(i)<80){g.beginPath();g.moveTo(21,y(i));g.lineTo(W-21,y(i));g.stroke();}
      }
      g.strokeStyle='#b64f30';g.lineWidth=3;g.setLineDash([11,6]);g.beginPath();
      for(const [e,n] of [[11,-43],[-4,-43],[-10,-21],[-21,4],[-35,15],[-42,30]])g.lineTo(x(e),y(n));
      g.stroke();g.setLineDash([]);g.fillStyle='#102f39';g.font='bold 19px sans-serif';
      g.fillText('灯塔岛',x(-38),y(49));g.fillText('试验码头',x(12),y(-42));
      for(const b of env.buoyCoords){g.beginPath();g.arc(x(b.x),y(b.y),5,0,tau);g.fill();}
      g.restore();
      g.translate(W-91,130);g.strokeStyle='#305057';g.lineWidth=1.6;
      g.beginPath();g.arc(0,0,39,0,tau);g.stroke();
      for(let j=0;j<16;j++){
        g.rotate(pi/8);g.fillStyle=j%4===3?'#ab472f':'#36525c';g.beginPath();g.moveTo(-4,0);
        g.lineTo(0,j%4===3?-43:j%2===0?-17:-29);g.lineTo(4,0);g.fill();
      }
      g.fillStyle='#183941';g.font='bold 17px serif';g.fillText('N',-6,-49);
    });
  }

  // All dimensions in the original GLB's unscaled metres, with Z up.
  // Attach the fittings to the shell so the tower/room cutaway hides
  // them automatically. No change to body_granite or its shore samples.
  function exterior(T,shell){
    const g=new T.Group();
    g.name='Watch house • storm fittings';
    g.rotation.x=-pi/2;
    shell.add(g);
    const {box,rod,finish}=kit(T,g);
    const zinc=0x495154,oak=0x335751,frame=0xe9e6d9;
    // Fascia with metal straps. The original front downpipe ends at the
    // gutter. Add a swan neck, wall clips and the drain at grade.
    for(let i=0;i<10;i++){
      const x=.387+i*.803;
      if(x>2.76&&x<4.65)continue;
      box(x,-2.921,4.14,.036,.241,.039,zinc);
      box(x,-3.017,4.11,.039,.121,.145,zinc);
      box(x,-2.768,4.147,.064,.317,.089,frame);
    }
    for(const z of [1.84,2.886,3.921]){
      rod([7.796,-3.024,z-.035],[7.796,-3.024,z+.035],.074,zinc);
      rod([7.796,-3.024,z],[7.584,-2.585,z],.023,zinc);
      box(7.562,-2.601,z,.094,.078,.147,zinc);
    }
    rod([7.796,-3.024,2.971],[7.797,-3.024,1.641],.05,iron);
    rod([7.797,-3.024,1.641],[7.797,-3.156,1.51],.051,iron);
    box(7.788,-3.157,1.424,.331,.415,.034,iron);
    for(let j=0;j<8;j++)box(7.788,-3.34+j*.051,1.444,.287,.019,.012,zinc);
    // Lead laps at the chimney, slate courses and short ridge caps.
    const pitch=Math.atan2(2.637,3.35);
    for(const s of [-1,1]){
      for(let i=0;i<13;i++){
        const d=(i+.94)*.258;
        box(3.424,.4+s*d,6.986-d*.787,8.991,.038,.018,i%3?0x24292e:0x33383b,0,-s*pitch);
      }
      for(let i=0;i<10;i++)
        box(.435+i*.79,.4+s*.082,7.007,.783,.225,.056,0x33393c,0,-s*.445);
    }
    for(const x of [5.735,6.664])box(x,1.024,6.588,.092,.988,.326,zinc,0,-pitch);
    box(6.2,1.371,6.299,.989,.087,.301,zinc);
    for(const x of [5.978,6.417]){
      rod([x,.991,8.08],[x,.991,8.163],.148,zinc);
      for(const k of [-1,1])rod([x+k*.081,.99,8.214],[x+k*.081,.99,8.469],.013,iron);
      rod([x,.991,8.468],[x,.991,8.497],.156,zinc);
    }
    // Deep sash stops and pale lintel mouldings sit against the stone.
    // One low-resolution, hand-painted sky/sea ramp for the five panes.
    // The room itself remains a cutaway, without another ocean pass.
    const glass=document.createElement('canvas');glass.width=192;glass.height=256;
    const brush=glass.getContext('2d'),sky=brush.createLinearGradient(0,0,0,256);
    for(const [u,col] of [[0,'#273740'],[.27,'#4f686f'],[.64,'#899c9b'],
      [.71,'#647678'],[.73,'#354e52'],[1,'#152c31']])sky.addColorStop(u,col);
    brush.fillStyle=sky;brush.fillRect(0,0,192,256);
    brush.fillStyle='#e1d4b91e';
    for(const x of [24,29,38,47,128,148]){
      brush.beginPath();brush.moveTo(x,0);brush.lineTo(x+9,0);
      brush.lineTo(x+19,256);brush.lineTo(x-2,256);brush.fill();
    }
    brush.fillStyle='#192d2e59';
    for(let i=0;i<160;i++){
      const y=180+Math.sin(i*25)*72;
      brush.fillRect(97+Math.sin(i*7.77)*88,y,8+15*Math.sin(i*5),1);
    }
    const texture=new T.CanvasTexture(glass);
    texture.encoding=T.sRGBEncoding;
    const reflections=new T.InstancedMesh(new T.PlaneGeometry(.968,1.217),
      new T.MeshPhongMaterial({map:texture,specular:0x5e737d,shininess:56}),5);
    g.add(reflections);
    let face=0;
    for(const [x,y,az] of [[1.4,-2.665,pi],[5.9,-2.665,pi],[1.4,3.465,0],[4.6,3.465,0],[7.671,.4,-pi/2]]){
      const c=Math.cos(az),s=Math.sin(az);
      const facing=new T.Matrix4().makeRotationZ(az).multiply(new T.Matrix4().makeRotationX(-pi/2));
      // Three's plane faces +Z. Keep +Z upright and turn the front normal out.
      facing.multiply(new T.Matrix4().makeRotationZ(pi));
      reflections.setMatrixAt(face++,facing.setPosition(x+s*.011,y-c*.011,3.25));
      const part=(u,v,z,b,d,h,color)=>box(x+c*u-s*v,y+s*u+c*v,z,b,d,h,color,az);
      for(const side of [-1,1]){
        part(.507*side,0,3.251,.076,.053,1.246,frame);
        part(.462*side,.025,3.25,.017,.058,1.183,0xbec4bc);
      }
      part(0,0,3.826,1.035,.077,.084,frame);
      part(0,.014,2.676,1.041,.056,.079,frame);
      part(0,.012,3.25,.035,.035,1.154,frame);
      for(const h of [3.042,3.459])part(0,.017,h,.962,.043,.029,frame);
      part(0,.061,2.64,1.216,.134,.021,0x847c6f);
    }
    // Head flashing, iron strap hinges and a framed plank door. Leave
    // the original round knob, letter slot and porcelain porch lamp clear.
    for(const s of [-1,1]){
      box(3.7+s*.538,-2.674,2.945,.106,.127,2.097,frame);
      box(3.7+s*.441,-2.687,2.93,.111,.023,2.033,oak);
      box(3.7+s*.667,-2.63,3.962,.074,.076,.587,oak);
      box(3.7+s*.667,-2.882,4.141,.068,.637,.072,oak);
      box(3.7+s*.667,-2.86,3.985,.068,.535,.055,oak,0,-.634);
    }
    for(const z of [2.024,3.029,3.868]){
      box(3.7,-2.686,z,.798,.026,.128,oak);
      box(3.374,-2.708,z,.343,.027,.055,iron);
      rod([3.208,-2.725,z-.079],[3.208,-2.725,z+.079],.023,zinc);
      for(let j=0;j<3;j++)rod([3.268+j*.107,-2.712,z],[3.268+j*.107,-2.73,z],.013,brass);
    }
    box(3.7,-2.69,4.042,1.23,.165,.09,frame);
    box(3.7,-2.712,1.931,1.069,.107,.044,zinc);
    box(3.02,-2.637,3.118,.204,.072,.329,iron);
    box(3.02,-2.679,3.118,.18,.018,.303,brass);
    for(const z of [3.009,3.228])rod([3.02,-2.685,z],[3.02,-2.696,z],.014,zinc);
    rod([4.519,-2.927,3.39],[4.519,-2.927,3.415],.102,iron);
    for(let i=0;i<6;i++){
      const a=i*pi/3,x=4.519+.095*Math.cos(a),y=-2.927+.095*Math.sin(a);
      rod([x,y,3.411],[x,y,3.568],.006,iron);
    }
    // Keeper's brass house number, fasteners and stamped sill.
    const plaque=panel(T,g,.158,.167,(ctx,w,h)=>{
      ctx.fillStyle='#b79c66';ctx.fillRect(0,0,w,h);
      ctx.strokeStyle='#342b1f';ctx.lineWidth=21;ctx.strokeRect(22,22,w-44,h-44);
      ctx.fillStyle='#342b1f';ctx.textAlign='center';ctx.font='bold 132px serif';ctx.fillText('POST',w*.5,236);
      ctx.font='bold 395px serif';ctx.fillText('01',w*.5,623);
    });
    plaque.position.set(3.02,-2.69,3.118);plaque.rotation.x=pi/2;
    // Angled heel plates beneath the cantilevered sill stones. Do not
    // put decoration through the clear sash opening.
    for(const x of [1.4,5.9])for(const s of [-1,1]){
      box(x+s*.39,-2.635,2.421,.14,.089,.179,0x928779);
      box(x+s*.39,-2.68,2.446,.143,.148,.106,0x786e61,0,-.38);
      box(x+s*.535,-2.703,3.195,.067,.034,.069,zinc);
      rod([x+s*.535,-2.722,3.195],[x+s*.535,-2.738,3.195],.014,brass);
    }
    finish();
  }

  function keeperRoom(T,env){
    const g=new T.Group();
    g.name='Keeper • watch room';
    g.position.set(hx,.228,sill);
    const fixtures=kit(T,g,'house');
    const {box,rod,soft,finish}=fixtures;
    // Match the stone shell's stations in lighthouse.glb. The west void
    // alongside the light tower is a thick end wall, not another room.
    const west=-1.844,east=2.043,span=east-west,cx=(west+east)/2;
    const boards=[0x79513b,0x8c6246,0x916b4d,0x83583d,0x875d42];
    const trim=0x764a2c,rail=0x5d3926,stile=0x38615c;
    const flo=span/25;
    box(cx,0,-.064,span,3.4,.08,rail);
    for(let i=0;i<25;i++){
      const x=west+(i+.5)*flo, split=.536*(i%5-2);
      for(const [a,b] of [[-1.68,split],[split,1.68]]){
        box(x,(a+b)/2,-.024,flo-.0025,b-a-.002,.048,boards[(i*3+(a> -1.68?2:0))%5]);
        for(const k of [-1,1])box(x+k*.048,split+(a===split?.032:-.032),.0004,.006,.006,.001,iron);
      }
    }
    // Recessed six-light sashes, stone reveals, raised stops and brass
    // fasteners. The lower sash runs inboard of the upper sash.
    const glaze=new T.MeshPhongMaterial({transparent:true,opacity:.095,depthWrite:false,
      side:T.DoubleSide,color:0xacc7ce,specular:0xddefff,shininess:57});
    const panes=new T.InstancedMesh(new T.PlaneGeometry(.548,.702),glaze,5);
    let pane=0;
    function sash(x,y,az){
      const c=Math.cos(az),s=Math.sin(az),at=(u,v,z)=>[x+c*u-s*v,y+s*u+c*v,z];
      const frame=(u,v,z,b,d,h,t)=>box(...at(u,v,z),b,d,h,t,az);
      const matrix=new T.Matrix4().makeRotationZ(az).multiply(new T.Matrix4().makeRotationX(pi/2));
      panes.setMatrixAt(pane++,matrix.setPosition(...at(0,.009,.773)));
      for(const k of [-1,1]){
        frame(k*.299,-.008,.773,.059,.158,.798,0xf1e8d4);
        frame(k*.31,-.091,.773,.064,.017,.809,white);
        frame(k*.272,-.05,.773,.016,.032,.712,0xb9b7a6);
        frame(k*.247,-.095,.36,.049,.115,.079,trim);
      }
      frame(0,-.01,1.149,.682,.148,.056,white);
      frame(0,-.086,1.186,.72,.05,.032,white);
      frame(0,-.048,.399,.692,.229,.043,trim);
      frame(0,-.158,.395,.699,.018,.022,0xba8857);
      for(let j=0;j<4;j++){
        const z=.44+j*.221;
        frame(0,j>1?0:-.024,z,.536,.032,j===0?.043:.024,white);
        if(j<3)frame(0,j>0?0:-.024,z+.11,.018,.028,.213,white);
      }
      frame(0,-.048,.668,.062,.026,.031,brass);
      frame(.018,-.063,.68,.066,.014,.009,iron);
    }
    function wall(x0,y0,az,lo,hi,holes){
      const c=Math.cos(az),s=Math.sin(az);
      function plank(u,v,z,w,d,h,t){box(x0+c*u-s*v,y0+s*u+c*v,z,w,d,h,t,az);}
      function bay(a,b,bottom,top){
        const mid=(a+b)*.5;
        plank(mid,0,(bottom+top)*.5,b-a,.135,top-bottom,cream);
        if(bottom>0)return;
        const height=Math.min(.37,top);
        const n=Math.ceil((b-a)/.088);
        for(let i=0;i<n;i++){
          plank(a+(i+.5)*(b-a)/n,-.075,height*.5,(b-a)/n-.003,.02,height,[pine,0x345953,0x345852][i%3]);
        }
        plank(mid,-.093,.052,b-a,.039,.104,0x23443f);
        plank(mid,-.095,.348,b-a,.046,.049,stile);
        plank(mid,-.11,.373,b-a,.067,.017,0x815234);
      }
      let a=lo;
      for(const hole of holes){
        const door=hole==='door',x=door?0:hole;
        bay(a,x-.299,0,1.601);
        bay(x-.299,x+.299,door?1.225:1.127,1.601);
        if(!door){
          bay(x-.299,x+.299,0,.42);
          sash(x0+c*x,y0+s*x,az);
        }
        a=x+.299;
      }
      bay(a,hi,0,1.601);
    }
    wall(0,1.681,0,west,east,[-1.311,.513]);
    wall(0,-1.681,pi,-east,-west,[-1.254,'door',1.311]);
    wall(east,0,-pi/2,-1.68,1.68,[0]);
    wall(west,0,pi/2,-1.68,1.68,[]);
    g.add(panes);
    for(const x of [west,east]){
      // Closed gables. The eastern loft has its own small glazed light.
      const yEnd=x===east?.184:0;
      for(const side of [-1,1])box(x,side*(1.68+yEnd)*.5,2.154,.133,1.68-yEnd,1.107,cream);
      if(!yEnd)continue;
      for(const [z,h] of [[1.735,.27],[2.49,.444]])box(x,0,z,.133,.368,h,cream);
      for(const s of [-1,1]){
        box(x-.044,s*.181,2.063,.152,.038,.425,white);
        box(x-.044,0,2.063+s*.189,.152,.369,.041,white);
      }
      box(x,0,2.063,.054,.018,.372,white);
      box(x,0,2.063,.054,.363,.018,white);
    }
    // Paired rafters seat on a wall plate. Raised ties lap the side
    // faces of the rafters with two iron bolts at each bearing.
    const rake=.628, rafters=[-1.643,-1.064,-.483,.097,.677,1.257,1.838];
    for(const side of [-1,1]){
      for(let i=0;i<16;i++){
        const u=(i+.5)*.128;
        box(cx,side*u*Math.cos(rake),2.742-u*Math.sin(rake),span+.045,.126,.095,
            [0xc6ac87,0xbd9d74,0xb99b74,0xc1a47e][i%4],0,-side*rake);
      }
      box(cx,side*1.54,1.523,span,.161,.117,rail);
      box(cx,side*1.596,1.437,span,.08,.062,trim);
      for(const x of rafters){
        box(x,side*.836,2.009,.077,2.054,.108,trim,0,-side*rake);
        box(x,side*1.552,1.459,.086,.143,.193,rail);
      }
    }
    box(cx,0,2.615,span,.126,.159,rail);
    for(const x of rafters.filter((_,i)=>i%2===1)){
      box(x+.074,0,1.809,.071,2.329,.106,rail);
      for(const s of [-1,1]){
        box(x+.116,s*1.09,1.808,.014,.099,.084,iron);
        for(const dz of [-.027,.027])rod([x-.051,s*1.09,1.808+dz],[x+.135,s*1.09,1.808+dz],.011,0xa39479);
      }
    }
    // Match the narrow plank door and canopy on the exterior.
    box(0,-1.665,.613,.61,.067,1.227,0x142f2e);
    for(let i=0;i<7;i++)box((i-3)*.082,-1.621,.611,.079,.037,1.213,pine);
    for(const s of [-1,1])box(.318*s,-1.596,.62,.065,.128,1.243,trim);
    for(const z of [.184,.944]){
      box(0,-1.583,z,.574,.044,.102,stile);
      box(-.135,-1.554,z,.379,.017,.037,iron);
      for(const x of [-.241,-.03])rod([x,-1.555,z],[x,-1.536,z],.008,brass);
    }
    box(0,-1.551,.565,.074,.046,.812,stile,0,0,-.572);
    box(0,-1.59,1.243,.717,.128,.081,trim);
    box(.205,-1.584,.576,.072,.035,.145,iron);
    rod([.205,-1.568,.576],[.205,-1.496,.576],.025,brass);
    rod([.205,-1.499,.576],[.117,-1.499,.576],.014,brass);
    // Desk dimensions are in metres. Offset hardware, paper, radio and
    // lamp together from the 743 mm writing plane.
    const {offset}=fixtures;
    offset(.037);
    // Chart table. A shallow apron, housed pedestal, rebated front panels
    // and a small round stool stowed inside the footwell.
    const board=chartPrint(T,g,env,.99,.538);
    board.position.set(-.398,1.548,1.066);board.rotation.x=pi/2;
    box(-.398,1.584,1.029,1.074,.069,.613,rail);
    for(const s of [-1,1]){
      box(-.398+s*.511,1.544,1.029,.036,.032,.606,0x8c5b33);
      box(-.398,1.544,1.029+s*.284,.992,.032,.032,0x8c5b33);
      box(-.398+s*.497,1.534,1.029,.005,.021,.547,brass);
      box(-.398,1.534,1.029+s*.269,.993,.021,.005,brass);
    }
    offset(.093);
    for(let j=0;j<4;j++)box(.013, .954+j*.173,.623,2.846,.172,.054,[0x916647,0x976d4e,0x946749,0x996d49][j]);
    box(.013,.864,.623,2.852,.022,.047,trim);
    box(.013,.866,.643,2.853,.033,.009,0xb58560);
    box(.013,.915,.552,2.749,.062,.094,rail);
    box(.013,.902,.578,2.798,.082,.035,0x704831);
    for(const x of [-1.315,1.34])for(const y of [.961,1.46]){
      box(x,y,.252,.085,.087,.688,0x634028);
      box(x,y,-.056,.094,.096,.074,0x433123);
      box(x,y,.494,.101,.103,.041,trim);
    }
    box(.01,1.465,.138,2.654,.056,.077,rail);
    box(1.002,1.217,.272,.553,.573,.52,0x3c271c);
    box(1.002,1.217,-.009,.562,.589,.164,rail);
    box(1.002,1.217,-.064,.608,.616,.057,0x412b22);
    box(1.002,1.217,.053,.586,.603,.036,0x79462e);
    for(const x of [.735,1.267])box(x,.937,.286,.041,.068,.456,trim);
    for(let i=0;i<3;i++){
      const z=.145+i*.146;
      box(1.002,.922,z,.473,.06,.135,0x865337);
      box(1.002,.888,z,.421,.012,.09,0x72462d);
      for(const s of [-1,1])rod([1.002+s*.069,.89,z],[1.002+s*.069,.859,z],.017,brass);
      rod([.933,.858,z],[1.07,.858,z],.012,brass);
    }
    offset(.026);
    rod([-.117,1.072,.368],[-.117,1.072,.401],.196,rail);
    rod([-.117,1.072,.4],[-.117,1.072,.424],.185,0x30524a);
    for(let i=0;i<4;i++){
      const a=(i+.5)*pi/2;
      const leg=(r,z,angle=a)=>[-.117+r*Math.cos(angle),1.072+r*Math.sin(angle),z];
      rod(leg(.201,-.026),leg(.127,.377),.018,trim);
      rod(leg(.201,-.026),leg(.195,.004),.021,brass);
      rod(leg(.179,.121),leg(.179,.121,a+pi/2),.012,trim);
    }
    offset(.093);
    // Chart dividers, straightedge and a bound weather log.
    box(-.271,1.188,.652,.745,.48,.004,0x332b22,-.09);
    const sheet=panel(T,g,.735,.471,(c,w,h)=>{
      c.fillStyle='#ded2a9';c.fillRect(0,0,w,h);
      c.fillStyle='#335557';c.font='bold 20px serif';c.fillText('TIDE TABLE     /     LIGHT STATION',30,42);
      c.font='16px monospace';c.fillText('SECTOR   01',w-157,42);
      c.strokeStyle='#506464';c.lineWidth=1.7;
      for(let i=0;i<=24;i++){
        const x=33+i*29;c.beginPath();c.moveTo(x,84);c.lineTo(x,341);c.stroke();
        if(i%2===0)c.fillText(i,x-5,76);
      }
      for(let i=0;i<=8;i++){c.beginPath();c.moveTo(33,84+i*32);c.lineTo(729,84+i*32);c.stroke();}
      c.strokeStyle='#9b472d';c.lineWidth=4;c.beginPath();
      for(let i=0;i<696;i++)c.lineTo(33+i,214+77*Math.sin((i-32)/57)+21*Math.sin(i/87));
      c.stroke();c.font='italic 21px serif';
      c.fillText('Watch    06 hrs     —      12 hrs                SW      8 kn            1012 hPa',40,393);
      c.fillText('High      11:24          1.37 m                         Low     04:53             0.32 m',40,436);
    });
    sheet.position.set(-.271,1.188,.748);sheet.rotation.z=-.09;
    box(-.303,1.226,.659,.439,.043,.007,0xa4803b,.22);
    for(let j=-10;j<=10;j++)box(-.303+.0195*j,1.235+.00435*j,.663,.0015,j%5?.009:.019,.001,rail,.22);
    for(const s of [-1,1])rod([-.528,1.131,.662],[-.311,1.093+s*.064,.662],.005,brass);
    rod([-.528,1.131,.657],[-.528,1.131,.671],.016,iron);
    soft(.373,1.16,.662,.236,.319,.023,0x1f3e4c,.134);
    for(let j=0;j<4;j++)box(.373,1.16,.677+j*.005,.217,.305,.0049,j%2?0xe4d7b8:0xb7ab92,.134);
    for(let i=0;i<11;i++){
      const y=.111-i*.021;
      box(.373-.134*y,1.16+y,.696,.19,.0015,.001,0x879a9e,.134);
      box(.345-.134*y,1.163+y,.697,.082+.041*Math.sin(i*35),.002,.001,0x576866,.14);
    }
    rod([.306,1.086,.702],[.42,1.202,.702],.004,0xa44125);
    rod([.297,1.077,.702],[.306,1.086,.702],.003,rail);
    rod([.411,1.192,.702],[.42,1.202,.702],.005,brass);
    // Fixed-mount VHF chassis. IC-M330 published envelope, mounting yoke,
    // hand microphone and cable are outside the 156.5 × 66.5 × 88.2 mm case.
    const rx=-.83,ry=1.115;
    soft(rx,ry,.704,.1565,.0882,.0665,0x24323c);
    soft(rx,1.069,.704,.154,.009,.062,0x101c26);
    for(const k of [-1,1]){
      const x=rx+k*.083;
      box(x,ry,.679,.006,.046,.058,iron);
      rod([x,ry,.702],[x+k*.007,ry,.702],.013,ink);
    }
    box(rx,ry,.653,.168,.048,.006,iron);
    box(rx-.019,1.063,.713,.068,.007,.035,0x3d4c4f);
    const display=panel(T,g,.064,.029,(ctx,w,h)=>{
      ctx.fillStyle='#95c0b7';ctx.fillRect(0,0,w,h);
      ctx.fillStyle='#14242c';ctx.font='bold 184px monospace';ctx.fillText('16',40,231);
      ctx.font='bold 52px monospace';ctx.fillText('INT   25 W',310,105);ctx.fillText('156.800',312,185);
      ctx.fillRect(44,266,415,12);
      for(let i=0;i<6;i++)ctx.fillRect(508+i*32,269-16*i,18,16*(1+i));
    });
    display.position.set(rx-.019,1.059,.806);display.rotation.x=pi/2;
    for(let i=0;i<5;i++){
      box(rx-.045+.012*i,1.063,.686,.009,.005,.006,i===4?0xc44128:0x40505a);
      box(rx+.052+.004*i,1.063,.704,.002,.005,.037,0x05090d);
    }
    for(const z of [.693,.72]){
      rod([rx+.032,1.067,z],[rx+.032,1.052,z],.01,iron);
      box(rx+.032,1.051,z+.005,.0015,.003,.007,white);
    }
    soft(-.697,1.112,.705,.055,.043,.106,0x273539,-.12);
    soft(-.697,1.115,.666,.069,.044,.032,ink);
    for(let i=0;i<6;i++)box(-.698,1.09,.721+.004*i,.034,.006,.0018,ink,-.12);
    const lead=t=>[-.701-.051*t-.005*Math.sin(t*61),1.09-.172*Math.sin(pi*t)-.034*t,
                   .678-.018*Math.sin(pi*t)+.006*Math.cos(t*61)];
    for(let i=0;i<84;i++)rod(lead(i/84),lead((i+1)/84),.0034,ink);

    // Watch repeater on a swivelling foot. Its screen is an instrument
    // illustration; depth marks on the wall chart use the actual terrain.
    const mX=-1.118;
    rod([mX,1.34,.65],[mX,1.34,.66],.08,iron);
    rod([mX,1.34,.66],[mX,1.34,.798],.022,ink);
    soft(mX,1.291,.813,.301,.071,.205,0x1d2b33);
    soft(mX,1.259,.813,.298,.024,.201,0x354654);
    soft(mX-.017,1.246,.816,.244,.014,.167,0x0c1b22);
    const scope=panel(T,g,.229,.152,(c,w,h)=>{
      c.fillStyle='#09262c';c.fillRect(0,0,w,h);
      c.translate(w/2,h/2);
      c.strokeStyle='#507b72';c.lineWidth=2;
      for(let j=1;j<=4;j++){c.beginPath();c.arc(0,0,j*54,0,tau);c.stroke();}
      for(let i=0;i<24;i++){
        c.rotate(tau/24);c.beginPath();c.moveTo(0,-216);c.lineTo(0,i%3?-205:-14);c.stroke();
      }
      c.fillStyle='#2a584d';c.beginPath();c.moveTo(142,-256);
      c.lineTo(127,-117);c.lineTo(203,-54);c.lineTo(239,97);c.lineTo(389,117);c.lineTo(389,-256);c.fill();
      c.strokeStyle='#a0e5ab';c.stroke();
      c.fillStyle='#8fedba';c.font='bold 26px monospace';c.fillText('N UP',-359,-201);c.fillText('0.25 NM',-358,226);
      c.fillText('T 024°',206,222);
      c.rotate(.53);c.fillRect(-1,-211,3,224);
      for(const [x,y] of [[-35,-87],[24,-147],[97,75],[-86,-131]])c.fillRect(x,y,17,8);
    });
    scope.position.set(mX-.017,1.237,.909);scope.rotation.x=pi/2;
    for(let i=0;i<7;i++)box(mX+.125,1.244,.746+i*.016,.024,.008,.009,i===0?0xce6340:0x67787c);
    rod([mX+.125,1.249,.873],[mX+.125,1.226,.873],.014,ink);
    for(let i=0;i<2;i++){
      const dx=i*.017;
      rod([mX+dx,1.321,.789],[mX+dx,1.438,.664],.005,ink);
      rod([mX+dx,1.438,.664],[mX+dx,1.529,.656],.005,ink);
    }
    // An enamel reading light. Turned shell, rolled lower rim, captive
    // bulb and articulated yoke, rather than a bulb below a solid cone.
    rod([.925,1.322,.651],[.925,1.322,.667],.122,iron);
    rod([.925,1.322,.667],[.925,1.322,.678],.116,brass);
    rod([.925,1.322,.677],[.925,1.322,.697],.064,rail);
    rod([.925,1.322,.679],[.993,1.348,1.135],.014,brass);
    rod([.993,1.348,1.135],[.735,1.236,1.209],.012,brass);
    for(const [x,y,z] of [[.993,1.348,1.135],[.735,1.236,1.209]]){
      rod([x,y-.018,z],[x,y+.018,z],.027,iron);
      rod([x,y-.024,z],[x,y-.018,z],.016,brass);
    }
    rod([.735,1.236,1.094],[.735,1.236,1.203],.026,brass);
    const profile=[[.03,.131],[.038,.129],[.041,.105],[.068,.098],
      [.084,.083],[.101,.047],[.141,.006],[.148,.004],[.148,0],[.141,-.003],
      [.098,.042],[.081,.079],[.065,.094],[.025,.099]];
    const shade=new T.Mesh(new T.LatheGeometry(profile.map(v=>new T.Vector2(...v)),40),
      new T.MeshPhongMaterial({color:0x105347,specular:0x587474,shininess:42,side:T.DoubleSide}));
    shade.rotation.x=pi/2;shade.position.set(.735,1.236,1.135);g.add(shade);
    const bulb=new T.Mesh(new T.SphereGeometry(.044,20,12),new T.MeshBasicMaterial({color:0xffe6ab}));
    bulb.position.set(.735,1.236,1.159);g.add(bulb);

    offset(0);
    // A brass ship's clock and aneroid barometer on one oak backboard.
    // Faces are printed together, with three-dimensional hands and hubs.
    soft(-1.751,-.05,1.08,.046,.464,.251,rail);
    soft(-1.724,-.05,1.08,.021,.444,.235,trim);
    const dials=panel(T,g,.428,.207,(ctx,w,h)=>{
      ctx.clearRect(0,0,w,h);
      for(let k=0;k<2;k++){
        ctx.save();ctx.translate((2*k+1)*w/4,h/2);
        ctx.beginPath();ctx.arc(0,0,h*.456,0,tau);ctx.fillStyle='#e7dbb7';ctx.fill();
        ctx.strokeStyle='#2c3a39';ctx.lineWidth=3;ctx.stroke();
        ctx.fillStyle='#2c3a39';ctx.font='bold 24px serif';ctx.textAlign='center';
        for(let j=0;j<60;j++){
          const a=j*pi/30;
          ctx.save();ctx.rotate(a);ctx.fillRect(-1.3,-.438*h,2.6,j%5?8:18);ctx.restore();
          if(j%5===0){
            const mark=k?j/5||12:1010+(j>30?j-60:j);
            ctx.fillText(mark,Math.sin(a)*h*.331,-Math.cos(a)*h*.331+9);
          }
        }
        ctx.font='bold 15px serif';ctx.fillText(k?'STATION TIME':'BAROMETER',0,-57);
        ctx.font='13px monospace';ctx.fillText(k?'QUARTZ':'hPa',0,69);
        ctx.restore();
      }
    });
    dials.material.transparent=true;dials.material.depthWrite=false;
    dials.position.set(-1.672,-.05,1.08);dials.rotation.set(pi/2,0,pi/2,'ZYX');
    for(const [y,k] of [[-.157,0],[.057,1]]){
      for(const [r,x,t] of [[.102,-1.705,iron],[.098,-1.691,brass],[.097,-1.681,rail],[.096,-1.674,brass]])
        rod([-1.718,y,1.08],[x,y,1.08],r,t);
      for(const a of k?[.989,-.748]:[.25,1.103]){
        const reach=k&&a>0?.043:.07;
        rod([-1.67,y,1.08],[-1.67,y-reach*Math.sin(a),1.08+reach*Math.cos(a)],.0023,k||a<1?ink:0xbd3a1a);
      }
      rod([-1.672,y,1.08],[-1.665,y,1.08],.006,brass);
    }

    // Printed, framed watch list above the berth and round clock.
    const log=panel(T,g,.347,.437,(c,w,h)=>{
      c.fillStyle='#e0d0ab';c.fillRect(0,0,w,h);
      c.fillStyle='#34454d';c.font='bold 38px serif';c.fillText('LIGHT STATION    /    01',42,71);
      c.font='23px monospace';c.fillText('DUTY ROSTER          COASTAL SERVICE',42,119);
      c.strokeStyle='#776750';c.lineWidth=2;c.strokeRect(18,17,w-36,h-34);
      for(let j=0;j<18;j++)c.fillRect(41,151+j*43,w-82,2);
      for(const x of [42,168,356,551,726])c.fillRect(x,151,2,731);
      for(let j=0;j<17;j++){
        const r=181+j*43;
        c.font='22px monospace';c.fillText(j?'DAY '+j:'DATE',58,r);
        for(let k=0;k<3;k++){
          c.font=j?'italic 27px Georgia':'bold 21px monospace';
          c.fillText(j?['R. Bell','J. Smith','A. Cox'][(k+Math.floor(j/2))%3]:['00 – 08','08 – 16','16 – 24'][k],199+k*188,r);
        }
      }
    });
    box(-1.758,-.627,1.029,.039,.404,.489,trim);
    for(const side of [-1,1]){
      box(-1.733,-.627+side*.186,1.029,.018,.026,.486,rail);
      box(-1.733,-.627,1.029+side*.231,.018,.372,.025,rail);
    }
    log.position.set(-1.736,-.627,1.029);log.rotation.set(pi/2,0,pi/2,'ZYX');

    // Fitted berth with captive under-bed lockers. Linen folds continue
    // over the mattress edge and the upper seam rolls back onto itself.
    box(-1.39,-.33,.052,.66,1.778,.104,rail);
    box(-1.39,-.33,.184,.707,1.85,.223,trim);
    for(const y of [-.93,-.33,.27]){
      box(-1.032,y,.181,.019,.566,.186,rail);
      box(-1.02,y,.181,.011,.553,.173,wood);
      box(-1.009,y,.194,.013,.099,.04,brass);
      box(-.999,y,.194,.01,.066,.023,iron);
    }
    for(const y of [.577,-1.236]){
      box(-1.389,y,.279,.724,.06,.543,rail);
      soft(-1.389,y,.547,.738,.077,.038,wood);
    }
    soft(-1.39,-.333,.363,.719,1.784,.142,0xd8cebc);
    soft(-1.391,-.611,.431,.738,1.215,.053,0x344e5d);
    soft(-1.391,-.074,.466,.728,.159,.043,0xe1d7c0);
    soft(-1.391,-.158,.479,.718,.015,.022,0x8c977c);
    // Linen is pinched at the outer seam and dimples where the filling
    // settles. The lower shell sits on the mattress, not below its base.
    const pillow=new T.SphereGeometry(1,44,24);
    const v=pillow.attributes.position;
    for(let i=0;i<v.count;i++){
      const x=v.getX(i), y=v.getY(i), z=v.getZ(i);
      const pow=a=>Math.sign(a)*Math.pow(Math.abs(a),.57);
      const hem=1.-Math.abs(y);
      const crease=.008*Math.sin(24*x+5*z)*hem+.004*Math.cos(22*z)*hem;
      v.setXYZ(i,(.286+crease)*pow(x),(.16+crease)*pow(z),
        -.076*pow(y)+crease+.009*hem*hem-.019*Math.exp(-6*(x*x+z*z))*Math.max(0,-y));
    }
    pillow.computeVertexNormals();
    const linen=new T.InstancedMesh(pillow,new T.MeshPhongMaterial({color:white,shininess:6}),1);
    if(T.ColorManagement.legacyMode)linen.material.color.convertSRGBToLinear();
    lightInterior(linen.material,'house');
    linen.setMatrixAt(0,new T.Matrix4().makeRotationZ(.06).setPosition(-1.394,.266,.491));g.add(linen);
    soft(-1.389,-.953,.481,.724,.387,.066,0xb0783c);
    for(let i=0;i<3;i++)soft(-1.389,-1.056+i*.043,.515,.686,.014,.004,0xf4ddaa);
    // Retaining strap, rail and drawer pulls to keep stowed gear in place.
    for(const y of [-1.158,-.475]){
      rod([-.999,y,.268],[-.999,y,.53],.009,brass);
      rod([-.999,y,.273],[-1.039,y,.273],.016,brass);
    }
    rod([-.999,-1.158,.53],[-.999,-.475,.53],.012,trim);
    // Wall wash and a hooded berth light above the pillow.
    rod([-1.789,.493,.871],[-1.707,.493,.871],.081,brass);
    rod([-1.706,.493,.87],[-1.6,.421,.816],.015,brass);
    rod([-1.598,.421,.82],[-1.563,.399,.756],.064,iron);
    rod([-1.564,.399,.756],[-1.553,.392,.737],.054,0xf4d895);

    // Knee-braced shelves beside the side window. Books have sewn
    // spines, gilt bands and page blocks recessed from the board edge.
    for(const y of [.408,1.239]){
      box(1.732,y,.515,.474,.044,.985,trim);
      rod([1.501,y,.482],[1.501,y,1.038],.016,brass);
      rod([1.947,y,.829],[1.947,y,1.183],.016,brass);
      rod([1.945,y,1.179],[1.499,y,.855],.015,brass);
    }
    for(const z of [.143,.52,.875])box(1.732,.825,z,.506,.879,.04,wood);
    for(const y of [.58,1.067]){
      soft(1.715,y,.265,.334,.256,.202,0x536863);
      box(1.715,y,.38,.352,.277,.042,pine);
      box(1.54,y,.269,.014,.095,.051,brass);
      box(1.528,y,.27,.014,.079,.029,cream);
    }
    const spines=[pine,0x93513a,ink,0xbba077,0x873b2f];
    for(let i=0;i<11;i++){
      const y=.468+i*.069,h=.225+.041*Math.sin(i*56);
      soft(1.64,y,.542+h/2,.238,.064,h,spines[i%5]);
      box(1.662,y,.54+h,.184,.048,.007,cream);
      for(const z of [.575,.601,.541+h-.033])box(1.519,y,z,.007,.057,.007,brass);
    }
    rod([1.501,.404,.622],[1.501,1.24,.622],.009,brass);
    // Binoculars and a weighted sextant case on the upper shelf.
    for(const y of [.558,.662]){
      rod([1.585,y,.952],[1.801,y,.952],.043,iron);
      rod([1.541,y,.952],[1.63,y,.952],.057,ink);
      rod([1.535,y,.952],[1.542,y,.952],.043,0x3f7780);
      rod([1.776,y,.952],[1.829,y,.952],.031,ink);
    }
    box(1.678,.608,.952,.084,.146,.031,iron);
    soft(1.734,.99,.977,.349,.329,.164,rail);
    box(1.734,.99,1.02,.358,.338,.014,brass);
    box(1.552,.99,.996,.02,.053,.06,brass);
    // Rubber life ring with curved reflective wraps and a sagging grab
    // line held clear of the torus. Wood cleats actually support it.
    const ringGeo=new T.TorusGeometry(.235,.054,14,80);
    const rgb=[],ringPos=ringGeo.attributes.position;
    const orange=new T.Color(0xd54f22),wrap=new T.Color(white);
    if(T.ColorManagement.legacyMode){orange.convertSRGBToLinear();wrap.convertSRGBToLinear();}
    for(let i=0;i<ringPos.count;i++){
      const angle=Math.atan2(ringPos.getY(i),ringPos.getX(i));
      const t=Math.cos(angle*4)>.66?wrap:orange;
      rgb.push(t.r,t.g,t.b);
    }
    ringGeo.setAttribute('color',new T.Float32BufferAttribute(rgb,3));
    const ring=new T.Mesh(ringGeo,new T.MeshPhongMaterial({vertexColors:true,shininess:13}));
    ring.position.set(1.88,-.878,1.025);ring.rotation.y=pi/2;g.add(ring);
    for(const s of [-1,1]){
      box(1.949,-.878+s*.123,.804,.042,.041,.301,rail);
      rod([1.966,-.878+s*.123,.775],[1.819,-.878+s*.123,.775],.017,brass);
    }
    const rope=a=>{
      const r=.285+.046*Math.sin(2*a)**2;
      return [1.874,-.878-r*Math.sin(a),1.025+r*Math.cos(a)];
    };
    for(let i=0;i<64;i++)rod(rope(i*tau/64),rope((i+1)*tau/64),.008,0xdbc9a7);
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
    const fitCottage=()=>{if(env.keeperShell)exterior(T,env.keeperShell);};
    if(env.keeperShell)fitCottage();else env.shoreReady?.then(fitCottage);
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
