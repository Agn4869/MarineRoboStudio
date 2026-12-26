// All coordinates are metres in the parent vessel's +X forward, +Z up frame.
// The sill, gangway and control positions are shared by the model and the walk controller.
(function(root){
  'use strict';
  const plan={
    launch:{aft:-3.36,stern:-4.58,deck:1.106,floor:1.36,x:1.30,y:-.385,w:1.10,door:.45,head:2.86,scale:1,code:'K 108'},
    ship:{aft:-1.04,stern:-3.18,deck:.307,floor:.421,x:.65,y:-.363,w:.907,door:.416,head:1.983,scale:1,code:'M 09'},
    tender:{aft:-.65,stern:-2.32,deck:.276,floor:.349,x:.23,y:-.229,w:.68,door:.304,head:1.71,scale:.89,code:'T 65'}
  };
  const PI=Math.PI;
  const gray=0xa2b0b5,ice=0xe4eae7,ink=0x102029,graphite=0x25333b,soft=0x43525a,
    steel=0xbbc8c9,black=0x0b1419,sea=0x145f68,honey=0xbc8050,safety=0xed692d,amber=0xffbc58;

  // The old survey OBJ has the hull and a solid miniature bridge in the same
  // material groups. Retain its topsides, bulwarks, working deck and underwater gear.
  function stripCoachroof(hull){
    hull.traverse(o=>{
      if(!o.isMesh)return;
      const g=o.geometry,p=g.attributes.position,ix=g.index?.array,list=[];
      for(let i=0;i<(ix?ix.length:p.count);i+=3){
        const a=ix?ix[i]:i,b=ix?ix[i+1]:i+1,c=ix?ix[i+2]:i+2;
        if(Math.max(p.getZ(a),p.getZ(b),p.getZ(c))*hull.scale.z+hull.position.z<.43)list.push(a,b,c);
      }
      if(list.length)g.setIndex(list);
      else o.visible=false;
    });
  }
  function build(T,model,key){
    const cfg=plan[key], compact=key==='tender', large=key==='launch';
    const {x:X,y:Y,floor:F,w:W,scale:S,aft:A,door:D,head:H}=cfg;
    const bridge=new T.Group();bridge.name='Wheelhouse • '+cfg.code;
    model.add(bridge);
    const fixed=new T.Group(), clear=new T.Group(), wheel=new T.Group();
    const V=(...p)=>new T.Vector3(...p);
    let batch=fixed;
    function put(g,x,y,z,tint){
      const m=new T.Object3D();m.geometry=g;m.position.set(x,y,z);m.tint=tint;
      batch.add(m);return m;
    }
    function block(x,y,z,l,w,h,c,r=0){
      if(!r)return put(new T.BoxGeometry(l,w,h),x,y,z,c);
      r=Math.min(r,l*.45,w*.45);
      const a=l/2,b=w/2,path=new T.Shape();
      path.moveTo(-a+r,-b);path.lineTo(a-r,-b);path.quadraticCurveTo(a,-b,a,-b+r);
      path.lineTo(a,b-r);path.quadraticCurveTo(a,b,a-r,b);
      path.lineTo(-a+r,b);path.quadraticCurveTo(-a,b,-a,b-r);
      path.lineTo(-a,-b+r);path.quadraticCurveTo(-a,-b,-a+r,-b);
      const bevel=Math.min(.007,r*.29,h*.24);
      const g=new T.ExtrudeGeometry(path,{depth:h-2*bevel,bevelThickness:bevel,bevelSize:bevel,
        bevelSegments:2,curveSegments:4}).translate(0,0,-h/2+bevel);
      return put(g,x,y,z,c);
    }
    function pipe(a,b,r,c,t=r,n=10){
      const v=V(...b).sub(V(...a)),m=V(...b).lerp(V(...a),.5);
      const o=put(new T.CylinderGeometry(t,r,v.length(),n),m.x,m.y,m.z,c);
      o.quaternion.setFromUnitVectors(V(0,1,0),v.normalize());
    }
    function bend(p,r,c){
      put(new T.TubeGeometry(new T.CatmullRomCurve3(p.map(a=>V(...a))),18,r,7),0,0,0,c);
    }
    function flat(a,b,c,d,color){
      const g=new T.BufferGeometry();
      g.setAttribute('position',new T.Float32BufferAttribute([...a,...b,...c,...d],3));
      g.setIndex([0,1,2,0,2,3]);g.computeVertexNormals();
      put(g,0,0,0,color);
    }
    const ring=(x,y,z,r,t,c)=>put(new T.TorusGeometry(r,t,9,48).rotateY(PI/2),x,y,z,c);
    if(key==='ship'&&!model.userData?.blenderShip){
      // Faceted, reverse-rake bridge with constant-width gasket reveals.
      for(const s of [-1,1]){
        const outline=(z,b,f)=>[[f,0,z],[f,s*b*.69,z],[f-.278,s*b,z],[.4,s*b,z],[A,s*b,z],[A,s*D,z]];
        const deck=outline(.226,1.017,1.93), sill=outline(1.052,.99,1.784),top=outline(1.995,.928,1.968);
        for(let j=0;j<5;j++){
          flat(deck[j],deck[j+1],sill[j+1],sill[j],j===4?gray:ice);
          const at=(u,v)=>V(...sill[j]).lerp(V(...sill[j+1]),u)
            .lerp(V(...top[j]).lerp(V(...top[j+1]),u),v).toArray();
          const rect=(a,b,c,d,color)=>flat(at(a,c),at(b,c),at(b,d),at(a,d),color);
          const inset=j===1?.086:.037;
          rect(0,1,0,.10,gray);rect(0,1,.9,1,ice);
          rect(0,inset,.10,.9,ice);rect(1-inset,1,.10,.9,ice);
          const points=[at(inset,.10),at(1-inset,.10),at(1-inset,.9),at(inset,.9)];
          batch=clear;flat(...points,0x628b97);batch=fixed;
          for(let i=0;i<4;i++)pipe(points[i],points[(i+1)%4],.022,ink);
          pipe(sill[j],sill[j+1],.029,graphite);
        }
        for(let i=0;i<9;i++)block(-.832+i*.043,1.018*s,.773,.021,.025,.21,soft).rotation.y=-.14;
        bend([[-.9,s,1.053],[-.82,1.066*s,1.142],[-.06,1.066*s,1.142],[.005,s,1.053]],.015,steel);
        pipe([-.63,.53*s,2.131],[-.242,.441*s,2.78],.042,gray);
        pipe([.25,.60*s,2.116],[-.242,.44*s,2.78],.029,gray);
        pipe([-.18,.71*s,2.70],[-.205,.714*s,3.46+(s===1?.19:0)],.01,black,.004);
        block(.69,.918*s,2.14,.225,.127,.092,graphite,.038);
        block(.69,.92*s,2.19,.174,.109,.069,s===1?0xd53624:0x19bd89,.03);
        block(.69,.922*s,2.23,.207,.12,.02,ice,.034);
        for(const x of [-.77,.79]){
          pipe([x,.74*s,2.146],[x,.74*s,2.229],.019,steel);
        }
        pipe([-.81,.74*s,2.223],[.83,.74*s,2.223],.019,steel);
      }
      // Twin weather hatches and tubular handrails follow the raked coaming.
      for(const s of [-1,1]){
        for(const [a,b,z,c] of [[1.892,.476,.09,graphite],[1.91,.438,.061,gray],[1.929,.412,.029,ice]]){
          block(a,.337*s,.655,.434,b,z,c,.046).rotation.y=PI/2-.176;
        }
        for(const u of [-1,1]){
          pipe([1.978,.337*s+.147*u,.533],[1.972,.337*s+.147*u,.597],.017,steel);
          block(1.918,.337*s+.127*u,.858,.044,.083,.026,soft);
        }
        for(const x of [-.13,.924]){
          block(x,s*1.015,.641,.747,.034,.372,graphite,.012);
          block(x,s*1.037,.641,.709,.018,.339,gray);
          block(x,s*1.049,.637,.674,.014,.294,ice);
          for(const d of [-.234,.234]){
            block(x+d,s*1.061,.78,.092,.019,.037,soft);
            block(x+d,s*1.073,.78,.058,.01,.026,steel);
          }
          block(x,s*1.069,.538,.116,.029,.033,ink);
        }
        for(const z of [.318,.379])pipe([-.916,1.02*s,z],[1.616,1.02*s,z],z>.35?.012:.029,z>.35?steel:sea);
        bend([[.439,1.02*s,.988],[.503,1.084*s,1.005],[1.41,1.084*s,1.005],[1.501,1.01*s,.988]],.016,steel);
        block(1.948,.451*s,2.142,.204,.207,.067,graphite,.032);
        pipe([1.888,.451*s,2.197],[2.081,.451*s,2.197],.069,gray,.084,18);
        pipe([2.078,.451*s,2.197],[2.088,.451*s,2.197],.068,ice,.068,18);
        bend([[1.548,.776*s,2.113],[1.637,.748*s,2.161],[1.753,.545*s,2.16],[1.83,.482*s,2.119]],.013,ink);
      }
      // Rounded, chamfered eaves, recessed rub band, rotating radar antenna housing.
      for(const [z,d,c] of [[2.005,.041,graphite],[2.061,.073,ice],[2.107,.026,gray]])
        block(.45,0,z,3.216,2.056,d,c,.279);
      block(-.237,0,2.727,.279,1.594,.072,soft,.053);
      for(const [z,h,r,c] of [[2.788,.049,.158,ink],[2.883,.151,.25,ice],[2.925,.009,.252,gray]])
        pipe([-.236,0,z-h/2],[-.236,0,z+h/2],r,c,r,36);
      put(new T.SphereGeometry(.251,30,12).scale(1,1,.30),-.236,0,2.952,ice);
      block(.78,0,2.145,.74,.844,.034,ink,.066);
      block(.78,0,2.17,.704,.804,.019,0x244456,.056);
      for(let i=-3;i<=3;i++)block(.78+i*.083,0,2.183,.003,.804,.004,gray);
      block(.42,0,.271,2.87,1.89,.076,gray,.12);
    }
    // Centre passage. The aft end is an open companionway with raised coaming,
    // sliding-track header, grab rails and a recessed sill on the cockpit sole.
    const top=large?2.62:H, tread=large?1.16:cfg.deck;
    const inside=A+(large?.26:0);
    const zA=large?.186:0;
    for(const s of [-1,1]){
      pipe([A,D*s,tread],[A+zA,D*s,top],.026,ink);
      pipe([A-.022,(D+.035)*s,tread],[A+zA-.022,(D+.035)*s,top],.016,steel);
      if(!large)bend([[A,(D+.065)*s,tread+.33],[A-.094,(D+.065)*s,tread+.39],
        [A-.094,(D+.065)*s,tread+.799],[A,(D+.065)*s,tread+.84]],.014,steel);
    }
    block(A+zA,0,top-.025,.086,D*2+.09,.054,graphite,.018);
    block(A-.064,0,tread-.012,.199,D*2+.09,.032,steel,.023);
    for(let k=-2;k<=2;k++)block(A-.064+k*.03,0,tread+.006,.014,D*2-.02,.006,ink);
    const length=X+.91*S-inside;
    block(inside+length/2,0,F-.061,length,W*2,.118,graphite,.035);
    for(let j=-5;j<=5;j++)block(inside+length/2,j*W*.173,F,length-.04,W*.166,.012,j%2?0x536269:0x4c5c63);
    if(large){
      block(A+.094,0,1.213,.251,.877,.12,soft,.02);
      block(A+.095,0,1.271,.249,.856,.014,black);
      block(-1.83,0,2.622,2.499,2.169,.034,soft,.04);
      for(const s of [-1,1]){
        for(const x of [-2.41,-1.217]){
          block(x,s*.736,2.596,.907,.158,.018,ink,.039);
          block(x,s*.736,2.583,.873,.094,.015,ice,.026);
        }
        for(let i=0;i<14;i++)block(-2.77+i*.059,.953*s,F+.206,.025,.062,.124,ink);
        bend([[-2.907,.56*s,2.59],[-2.796,.56*s,2.524],[-.96,.56*s,2.524],[-.86,.56*s,2.59]],.016,steel);
      }
    }
    // The entry has a raised sill but a flush centreline. Fixed fixtures
    // stay on either side of the passage, even on the five-metre tender.
    if(!compact){
      for(const s of [-1,1]){
        block(A+.055,s*(D+.092),1.23+(large?.79:0),.061,.123,.216,ink,.023);
        for(const z of [-.048,.013,.074]){
          block(A+.018,s*(D+.092),1.23+(large?.79:0)+z,.033,.063,.029,z>0?ice:safety);
        }
      }
    }
    // Interior headliner. Keep the aft access clear of the observer's bench.
    const b=large?-.6:A+.05,l=X+.75*S-b;
    block(b+l/2,0,H-.031,l,1.94*W,.04,0x78868d,.08);
    // Service panels, recessed lens strips and air return slots.
    const lights=new T.Group();
    for(const s of [-1,1]){
      const y=s*.46*W;
      block(b+l*.54,y,H-.059,l*.77,.11,.026,ink,.018);
      batch=lights;
      block(b+l*.54,y,H-.077,l*.748,.059,.008,0xffedc9,.013);
      batch=fixed;
    }
    bridge.add(lights);
    root.bakeVesselParts(T,lights,new T.MeshBasicMaterial({vertexColors:true}));
    for(const s of [-1,1]){
      block(b+l/2,s*.74*W,H-.065,l*.74,.048,.026,0xf4e8cd,.012);
      block(X+.46*S,s*.918*W,H-.10,.42*S,.134,.148,graphite,.026);
      for(let j=-2;j<=2;j++)block(X+(.46+j*.052)*S,s*.85*W,H-.109,.018,.01,.076,ink);
    }
    const standby=new T.Group();
    standby.name='Standby console';
    if(!compact){
      const u=large?-1.694:-.341,w=large?1.81:.92;
      for(const s of large?[-1,1]:[1]){
        const y=s*(W-.213);
        block(u,y,F+.153,w,.426,.306,0x62747b,.056);
        block(u,y,F+.351,w,.46,.103,ink,.057);
        block(u,y+s*.178,F+.587,w,.096,.427,graphite,.04).rotation.x=-s*.08;
        for(let i=1;i<(large?6:4);i++)block(u-w/2+w*i/(large?6:4),y,F+.401,.009,.408,.006,soft);
        pipe([u-w*.44,y,F+.079],[u+w*.44,y,F+.079],.014,steel);
      }
      // A dedicated port watch chair. The starboard helm remains a standing station.
      batch=standby;
      const sx=X-.142,sy=.515;
      pipe([sx,sy,F],[sx,sy,F+.45],.048,steel);
      pipe([sx,sy,F],[sx,sy,F+.028],.143,soft);
      block(sx,sy,F+.437,.421,.46,.124,ink,.085);
      block(sx-.201,sy,F+.686,.114,.467,.52,graphite,.05).rotation.y=-.164;
      block(sx-.238,sy,F+.694,.098,.38,.413,ink,.041).rotation.y=-.164;
      for(const s of [-1,1])block(sx-.072,sy+s*.217,F+.684,.31,.055,.071,soft,.018);
    }
    // A small procedural backup keeps both MFDs and steering operational
    // offline, before the detailed model loads or if the asset is unavailable.
    batch=standby;
    const desk=X+.742*S, Z=F+.785*S;
    const dashW=compact?.992:W*1.85;
    block(desk+.039,0,F+.346*S,.37*S,dashW-.071,.68*S,soft,.064);
    block(desk,0,Z-.101*S,.463*S,dashW,.167*S,ink,.052);
    block(desk-.203*S,0,Z-.077*S,.044,dashW-.05,.033,honey,.011);
    block(desk+.057*S,0,Z+.092*S,.256*S,dashW,.309*S,graphite,.036).rotation.y=.197;
    block(desk+.049*S,0,Z+.259*S,.323*S,dashW+.038,.041*S,black,.022);
    const bezel=compact?.245:.417, zScreen=Z+.081*S;
    const electronics=root.MarineElectronics?.create(cfg);
    const screens=(electronics?[electronics.left,electronics.right]:[null,null]).map(panel=>{
      const display=panel||document.createElement('canvas');
      if(!electronics){display.width=640;display.height=400;}
      const tex=new T.CanvasTexture(display);
      tex.encoding=T.sRGBEncoding;
      tex.anisotropy=4;
      return new T.MeshBasicMaterial({map:tex,toneMapped:false});
    });
    const backupScreens=[];
    for(let i=0;i<2;i++){
      const y=i?(compact?.078:.038):compact?.399:.532;
      const cx=desk-.101*S;
      for(const [offset,c,w,h] of [[.017,soft,.061,.055],[.003,black,.046,.043]]){
        block(cx+offset,y,zScreen,.031,bezel+w,.189*S+h,c,.014).rotation.y=.196;
      }
      const g=new T.PlaneGeometry(bezel,.186*S);
      const face=new T.Mesh(g,screens[i]);
      backupScreens.push(face);
      face.position.set(cx-.018,y,zScreen);
      face.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(V(0,-1,0),V(.195,0,.9808),V(-.9808,0,.195)));
      bridge.add(face);
      for(let j=-2;j<=2;j++)block(cx-.039,y+j*.046,zScreen-.108*S,.021,.032,.009,j===2?sea:soft);
    }
    // Recess gauges and their brushed bezels into a dedicated wheel boss.
    for(const sgn of [-1,1]){
      const dialY=Y+sgn*.093*S, dialZ=Z+.090*S;
      pipe([desk-.144*S,dialY,dialZ],[desk-.041*S,dialY,dialZ],.055*S,ink,.055*S,28);
      ring(desk-.145*S,dialY,dialZ,.049*S,.005*S,steel);
      for(let j=0;j<=11;j++){
        const a=(j/11-.5)*4.25;
        pipe([desk-.148*S,dialY+.036*S*Math.sin(a),dialZ+.036*S*Math.cos(a)],
          [desk-.148*S,dialY+.044*S*Math.sin(a),dialZ+.044*S*Math.cos(a)],.0019*S,j>=10?safety:ice);
      }
      pipe([desk-.151*S,dialY,dialZ],[desk-.151*S,dialY+.019*S*sgn,dialZ+.029*S],.003*S,safety);
    }
    if(!compact){
      for(let j=0;j<6;j++){
        const y=-.548-.041*j;
        block(desk-.084,y,Z+.094,.084,.031,.094,black,.008).rotation.y=.2;
        block(desk-.129,y,Z+.121,.012,.019,.018,j<2?safety:ice);
      }
      block(desk-.086,-.654,Z+.174,.103,.24,.046,black,.013);
      const coiled=[];
      for(let j=0;j<=88;j++){
        const t=j/88;
        coiled.push([desk-.208-.078*Math.sin(t*PI)+.011*Math.sin(23*PI*t),.68+.149*t,Z-.094-.27*Math.sin(PI*t)+.012*Math.cos(23*PI*t)]);
      }
      put(new T.TubeGeometry(new T.CatmullRomCurve3(coiled.map(p=>V(...p))),110,.005,5),0,0,0,ink);
      block(desk-.224,.776,Z-.054,.107,.092,.192,graphite,.033).rotation.x=-.15;
      for(let j=0;j<5;j++)block(desk-.281,.782,Z-.025+j*.009,.009,.048,.004,black);
    }
    const tx=X+.449*S,ty=Y-.307*S;
    block(tx,ty,F+.746*S,.193,.183,.134,graphite,.032);
    const levers=new T.Group();
    levers.name='Throttle';batch=levers;
    bridge.add(levers);levers.position.set(tx,ty,F+.781*S);levers.scale.setScalar(S);
    for(const y of [ty-.039,ty+.039]){
      pipe([tx,y,F+.793*S],[tx-.026,y,F+.928*S],.013,steel);
      pipe([tx-.026,y-.028,F+.928*S],[tx-.026,y+.028,F+.928*S],.024,ink,.024,18);
      pipe([tx-.026,y-.004,F+.928*S],[tx-.026,y+.004,F+.928*S],.025,safety);
    }
    for(const child of levers.children)child.position.sub(levers.position);
    batch=standby;
    wheel.name='Helm';
    // An anchored helm. Its local frame matches the two hand IK targets on G1.
    // Positive Y pitch sends the top of the rim towards the windscreen.
    // The temporary column and the Blender bearing share the console normal.
    const wx=X+.32*S,wz=F+.941*S,tilt=cfg.helmTilt=.48;
    const axis=V(-Math.cos(tilt),0,Math.sin(tilt));
    const spindle=d=>[wx-d*S*axis.x,Y,wz-d*S*axis.z];
    pipe(spindle(.052),spindle(.423),.026*S,graphite,.044*S,24);
    batch=wheel;
    ring(0,0,0,.14,.014,black);
    ring(-.008,0,0,.139,.004,soft);
    for(let i=0;i<3;i++){
      const a=i*PI*2/3;
      pipe([.035,0,0],[0,.135*Math.sin(a),.135*Math.cos(a)],.018,steel,.009);
    }
    pipe([-.012,0,0],[.069,0,0],.037,steel,.048,24);
    pipe([-.016,0,0],[-.012,0,0],.025,ink,.025,24);
    put(new T.TorusGeometry(.14,.0147,9,5,.106).rotateY(PI/2).rotateX(-.053),0,0,0,honey);
    wheel.position.set(wx,Y,wz);wheel.rotation.order='YXZ';wheel.rotation.y=tilt;wheel.scale.setScalar(S);bridge.add(wheel);
    const finish=new T.MeshPhongMaterial({vertexColors:true,shininess:30,specular:0x242729,side:T.DoubleSide});
    bridge.add(fixed,standby);
    root.bakeVesselParts(T,standby,finish);
    root.bakeVesselParts(T,fixed,finish);root.bakeVesselParts(T,wheel,finish);root.bakeVesselParts(T,levers,finish);
    if(clear.children.length){
      const glass=new T.MeshPhongMaterial({vertexColors:true,transparent:true,opacity:.215,
        depthWrite:false,specular:0x779aaa,shininess:91,side:T.DoubleSide});
      const pane=root.bakeVesselParts(T,clear,glass);pane.renderOrder=14;bridge.add(clear);
    }
    let last=-1;
    const high=new T.Group();
    high.position.set(X,Y,F);
    high.scale.setScalar(S);
    bridge.add(high);
    const pointers=[[],[]];
    root.MarineRefit?.mount(T,high,'helm-refit',asset=>{
      const meshes=[];
      asset.traverse(node=>{if(node.isMesh)meshes.push(node);});
      // Keep the standby set intact if a stale or incomplete model was loaded.
      if(!['GlassPort','GlassStbd','LeatherHelm','TwinMorse'].every(
        key=>meshes.some(m=>m.name.startsWith(key)))){
        asset.visible=false;
        return;
      }
      for(const o of [wheel,levers]){
        for(const child of o.children)child.geometry.dispose();
        o.clear();
      }
      // The 30 detailed draws are only useful at boarding distances. Keep
      // the baked console as a single distant silhouette for idle boats.
      if(T.LOD){
        const lod=new T.LOD(),detail=new T.Group();
        detail.add(high,wheel,levers);
        lod.addLevel(detail,0);
        lod.addLevel(standby,10*S);
        lod.name='Helm detail';
        bridge.add(lod);
      }else bridge.remove(standby);
      for(const face of backupScreens){bridge.remove(face);face.geometry.dispose();}
      // Blender exports glTF UVs from the upper left. The provisional Three
      // planes above have their origin at the opposite corner.
      for(const m of screens){m.map.flipY=false;m.map.needsUpdate=true;}
      const illumination=new T.MeshBasicMaterial({vertexColors:true,toneMapped:false});
      for(const o of meshes){
        const name=o.name;
        if(o.material.name==='Status lights')o.material=illumination;
        o.receiveShadow=true;
        if(name.startsWith('Glass'))o.material=screens[name==='GlassPort'?0:1];
        else if(name.startsWith('LeatherHelm')||name.startsWith('TwinMorse')){
          (name.startsWith('LeatherHelm')?wheel:levers).add(o);
          o.position.set(0,0,0);
        }else if(name.startsWith('Pointer'))pointers[name.startsWith('PointerSpeed')?0:1].push(o);
        else if(name.startsWith('ObserverSeat'))o.visible=!compact;
      }
      last=-1;
    });
    function backupPanel(i,boat,rudder){
      const c=screens[i].map.image.getContext('2d');
      const label=(str,x,y,size,color='#c8f5ee')=>{
        c.fillStyle=color;c.font='600 '+size+'px Consolas, monospace';c.fillText(str,x,y);
      };
      c.fillStyle='#071921';c.fillRect(0,0,640,400);
      c.fillStyle='#113844';c.fillRect(0,0,640,62);
      label(i?'NAV    '+cfg.code:'GNSS     /     ENU',20,43,31);
      if(i){
        label('SOG   KT',32,135,32);label('HDG   DEG',332,135,32);
        label((Math.hypot(boat.u,boat.v)*1.94384).toFixed(1),25,259,100);
        const deg=((boat.heading*180/PI)%360+360)%360;
        label(String(Math.round(deg)%360).padStart(3,'0')+'°',327,259,100);
        c.fillStyle='#215055';c.fillRect(56,329,528,6);
        c.fillStyle='#ffc277';c.fillRect(314+rudder*290,309,13,44);
      }else{
        label('E   '+boat.east.toFixed(1)+' m',32,154,44);
        label('N   '+boat.north.toFixed(1)+' m',32,235,44);
        label('RUD    '+Math.round(rudder*180/PI)+'°',32,330,43,'#edc07b');
      }
    }
    const wipers=root.MarineWipers?.(T,bridge,key);
    function update(t,boat,rudder,near,thrust=0){
      wipers?.(t,near);
      levers.rotation.y=.58*Math.max(-1,Math.min(1,thrust/30));
      wheel.rotation.x=1.96*rudder;
      if(last>=0&&!near)return;
      const speed=Math.min(1,Math.hypot(boat.u,boat.v)*1.94384/16);
      const steering=Math.max(-1,Math.min(1,rudder*180/(40*PI)));
      for(const o of pointers[0])o.quaternion.setFromAxisAngle(axis,2.34-speed*4.68);
      for(const o of pointers[1])o.quaternion.setFromAxisAngle(axis,-steering*2.34);
      if(last>=0&&Math.abs(t-last)<.1)return;
      last=t;
      if(electronics)electronics.update(t,boat,rudder,thrust);
      for(let i=0;i<2;i++){
        if(!electronics)backupPanel(i,boat,rudder);
        screens[i].map.needsUpdate=true;
      }
    }
    update(0,{heading:0,east:0,north:0,u:0,v:0},0,true);
    return {cfg,update,bridge};
  }
  root.MarineBridge={build,plan,stripCoachroof};
})(window);
