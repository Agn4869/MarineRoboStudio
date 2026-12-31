// Bake a set of procedural fittings in their parent frame. Avoid one draw per
// fastener, keep the parent transform free for animation and fleet cloning.
window.bakeVesselParts = function(T,group,material){
  const xyz=[], normals=[], colors=[], index=[];
  for(const obj of group.children){
    obj.updateMatrix();
    const g=obj.geometry.applyMatrix4(obj.matrix);
    const c=new T.Color(obj.tint).convertSRGBToLinear();
    const base=xyz.length/3;
    const {position:p,normal:n}=g.attributes;
    for(let i=0;i<p.count;i++){
      xyz.push(p.getX(i),p.getY(i),p.getZ(i));
      normals.push(n.getX(i),n.getY(i),n.getZ(i));
      colors.push(c.r,c.g,c.b);
    }
    if(g.index)for(const i of g.index.array)index.push(base+i);
    else for(let i=0;i<p.count;i++)index.push(base+i);
    g.dispose();
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(xyz,3));
  g.setAttribute('normal',new T.Float32BufferAttribute(normals,3));
  g.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  g.setIndex(index);
  group.clear();
  const mesh=new T.Mesh(g,material);
  mesh.receiveShadow=true;
  group.add(mesh);
  return mesh;
};

// Hull-local dimensions in metres. Both the docked and underway boats use
// the same model. Keep the 175's texture6 separate for the two escort colours.
window.finishMarineVessel = function(T,model,kind){
  const parts=new T.Group();
  parts.name=kind+' • marine fittings';
  const V=(...a)=>new T.Vector3(...a);
  const metal=0xa5b7bd, steel=0x687d87, ivory=0xdbe4e3, rubber=0x17252b,
    black=0x091319, glass=0x133342, seal=0x31424b;
  function add(geo,color,x=0,y=0,z=0){
    const obj=new T.Object3D();
    obj.position.set(x,y,z);
    obj.geometry=geo;
    obj.tint=color;
    parts.add(obj);
    return obj;
  }
  function box(x,y,z,w,d,h,c){return add(new T.BoxGeometry(w,d,h),c,x,y,z);}
  function post(x,y,z,r,h,c,n=16){
    return add(new T.CylinderGeometry(r,r,h,n).rotateX(Math.PI/2),c,x,y,z);
  }
  function line(a,b,r,c,taper=1){
    const dir=V(...b).sub(V(...a)), mid=V(...a).lerp(V(...b),.5);
    const obj=add(new T.CylinderGeometry(r*taper,r,dir.length(),8),c,mid.x,mid.y,mid.z);
    obj.quaternion.setFromUnitVectors(V(0,1,0),dir.normalize());
  }
  function curve(points,r,c,n=18){
    const track=new T.CatmullRomCurve3(points.map(p=>V(...p)));
    add(new T.TubeGeometry(track,n,r,6),c);
  }
  function ring(x,y,z,r,t,c,n=32){
    return add(new T.TorusGeometry(r,t,6,n),c,x,y,z);
  }
  function lamp(x,y,z,r,s){
    post(x,y,z+r*.2,r*1.15,r*.4,rubber);
    post(x,y,z+r*.83,r,r*.94,s>0?0xd82a20:0x12a96f);
    post(x,y,z+r*1.5,r*1.1,r*.42,ivory);
  }
  if(kind==='usv175'){
    // Material names come from asv_175_hull.mtl. Replace the grey CAD defaults.
    const palette={texture6:0xf4b927,texture7:steel,texture8:ivory,
      texture13:seal,texture14:seal,texture15:seal,texture1b:rubber,
      Mtl:0xd9ddcf,Mtl1a:0xc1cbd0,Mtl3:rubber,Mtl5:rubber,Mtl9:glass,
      Mtla:0x849ba6,Mtl16:0x234553,Mtl17:rubber,Mtl18:ivory,Mtl21:steel};
    model.traverse(m=>{
      const mat=m.material;
      if(!mat || !(mat.name in palette))return;
      mat.color.setHex(palette[mat.name]).convertSRGBToLinear();
      mat.shininess=mat.name==='texture6'?34:23;
      mat.specular.setHex(0x20282c);
    });
    // Extruded D-section rub strip tracks the original waterline seam.
    const edge=[[-.784,.231],[-.685,.233],[-.51,.233],[-.31,.232],[-.13,.23],[.04,.228],
      [.175,.225],[.245,.22],[.325,.212],[.412,.198],[.505,.179],[.575,.165],
      [.65,.144],[.726,.115],[.79,.086],[.844,.046],[.865,.021],[.872,0]];
    const port=edge.map(([x,y])=>[x,y,.053]);
    curve([...port,...port.slice(0,-1).reverse().map(([x,y,z])=>[x,-y,z])],.0075,rubber,72);
    for(const [x,z] of [[-.536,.0805],[-.064,.1893]]){
      // Two ribbed hatch inserts with captive flush latches and hinge pins.
      box(x,0,z+.0008,.28,.189,.002,0x40525c);
      for(let i=-6;i<=6;i++)box(x+i*.018,0,z+.002,.005,.163,.0018,0x50616a);
      for(const side of [-1,1]){
        const y=side*.088;
        box(x+.141,y,z+.002,.034,.04,.006,black);
        box(x+.14,y,z+.006,.023,.006,.004,metal);
        box(x-.143,y,z+.001,.033,.032,.005,steel);
        line([x-.149,y-.017,z+.005],[x-.149,y+.017,z+.005],.0045,metal);
        for(const dx of [-.12,0,.12])post(x+dx,side*.11,z+.001,.0035,.0025,metal,6);
      }
    }
    ring(.418,0,.1705,.083,.0037,black);
    ring(.418,0,.171,.068,.002,steel);
    box(.418,0,.172,.083,.029,.004,black);
    box(.418,0,.175,.062,.009,.006,metal);
    for(let i=0;i<8;i++)post(.418+.075*Math.cos(i*Math.PI/4),.075*Math.sin(i*Math.PI/4),.172,.003,.003,metal,6);
    // Instrument mast, GNSS seam, paired sidelights and a strain-relieved lead.
    ring(-.39,0,.469,.047,.0026,seal);
    post(-.39,0,.441,.048,.006,steel);
    ring(.18,0,.222,.047,.0025,rubber);
    post(.18,0,.199,.0588,.008,seal);
    for(const s of [-1,1]){
      lamp(-.388,.078*s,.438,.014,s);
      post(-.688,.197*s,.383,.009,.015,seal);
      line([-.688,.197*s,.39],[-.699,.197*s,.481],.0026,rubber,.54);
      line([-.404,.095*s,.424],[-.234,.155*s,.088],.0038,steel);
      for(const x of [-.312,-.184])post(x,.194*s,.082,.005,.005,steel,6);
    }
    curve([[-.372,-.044,.436],[-.377,-.097,.405],[-.297,-.134,.264],
      [-.217,-.153,.107],[-.189,-.165,.092],[-.15,-.187,.116],[-.119,-.175,.077]],.0039,rubber);
    // Protective gunwale tape, two cable glands, and a pair of flush
    // access pulls. Follow the measured hull sections right to the bow.
    for(const s of [-1,1]){
      curve(edge.map(([x,y])=>[x,s*y,.043]),.0039,0xd99026,38);
      for(const x of [-.726,-.355]){
        const y=.152*s;
        post(x,y,.082,.015,.007,seal);
        post(x,y,.087,.009,.007,metal,8);
      }
      curve([[-.147,s*.146,.186],[-.125,s*.146,.209],
        [-.015,s*.146,.209],[.008,s*.146,.186]],.006,black,12);
      line([-.124,s*.146,.209],[-.076,s*.146,.209],.0066,steel);
    }
    // Use a metre parent to leave the original centimetre OBJ transforms untouched.
    const root=new T.Group();
    root.add(model);
    model=root;
  }
  if(kind==='catamaran'){
    // Otter is loaded in Y-up glTF coordinates. Keep trim in metre space
    // outside that rotation so port and starboard match the physical hulls.
    const body=model;model=new T.Group();model.add(body);
    for(const s of [-1,1]){
      const chine=[[-.69,.492],[-.54,.504],[-.341,.515],[-.16,.522],
        [.05,.518],[.245,.508],[.432,.493],[.61,.478],[.762,.464],[.857,.447]];
      curve(chine.map(([x,y])=>[x,y*s,.139]),.008,black,44);
      curve(chine.map(([x,y])=>[x,y*s,.128]),.0031,0xd97725,44);
      for(const x of [-.295,.145]){
        box(x,.172*s,.368,.074,.029,.01,rubber);
        line([x-.029,.172*s,.376],[x+.029,.172*s,.376],.0058,steel);
        for(const d of [-1,1])post(x+d*.031,.172*s,.376,.004,.009,metal,6);
      }
      // Fastened centre hatch with sealed quarter-turn locks.
      for(const x of [-.224,-.03,.164])post(x,.126*s,.374,.005,.004,black,8);
      line([-.26,s*.138,.374],[.213,s*.138,.374],.0027,seal);
      for(const x of [-.258,.212])line([x,0,.374],[x,s*.138,.374],.0027,seal);
      box(-.034,s*.128,.376,.041,.011,.006,steel);
    }
  }
  if(kind==='ship'){
    // Continuous rubbing strake on the sheer, mirrored around the stem.
    const rail=[[-4.48,1.281],[-4.38,1.296],[-3.47,1.299],[.03,1.299],[2.67,1.299],
      [2.94,1.263],[3.163,1.159],[3.412,1.012],[3.655,.788],[3.88,.49],[4.031,.166],[4.066,0]];
    for(const s of [-1,1]){
      curve(rail.map(([x,y])=>[x,y*s,.208]),.026,rubber,66);
      curve(rail.map(([x,y])=>[x,y*s,.234]),.011,steel,66);
      curve(rail.slice(0,6).map(([x,y])=>[x,y*s,.142]),.012,0x997347,34);
    }
    for(const s of [-1,1]){
      // Rail shoes, retaining collars and a pair of moored fender lines.
      for(const x of [-4.27,-3.57,-2.86,-2,-1.34,-.72]){
        post(x,s*1.184,.311,.035,.034,steel);
        ring(x,s*1.184,.868,.025,.006,metal,12);
      }
      for(const x of [-3.56,-1.35]){
        curve([[x,s*1.258,.585],[x+.03,s*1.261,.684],[x+.055,s*1.209,.847],
          [x+.044,s*1.18,.919],[x,s*1.163,.893]],.008,0xac8751,12);
      }
      // Reinforced corners and front latches on the aft lockers.
      for(const dx of [-.295,.295]){
        box(-1.456+dx,.954*s,.557,.066,.023,.132,seal);
        box(-1.456+dx,.967*s,.568,.048,.017,.082,metal);
      }
      // Fairlead at the end of each anchor warp.
      box(4.04,.148*s,.259,.221,.124,.055,seal);
      for(const dy of [-.039,.039])post(4.04,s*.148+dy,.357,.025,.169,metal);
      line([4.04,s*.148-.057,.448],[4.04,s*.148+.057,.448],.019,steel);
    }
  }
  if(kind==='uvdms'){
    // Mirror the end-cap seals and retaining bands on the white buoyancy tubes.
    for(const s of [-1,1]){
      const y=s*.25;
      for(const x of [-.508,-.22,.025,.25]){
        ring(x,y,.5,.071,.0039,steel).rotation.y=Math.PI/2;
        ring(x+.008,y,.5,.070,.0023,seal).rotation.y=Math.PI/2;
      }
      curve([[-.49,s*.211,.465],[-.475,s*.127,.419],
        [-.39,s*.075,.255],[-.285,s*.052,.089]],.0045,seal);
      // Lift eyes welded to each pressure tube.
      for(const x of [-.345,.1]){
        box(x,y,.568,.08,.031,.012,metal);
        curve([[x-.032,y,.57],[x-.024,y,.592],[x+.024,y,.592],[x+.032,y,.57]],.006,ivory,12);
      }
    }
  }
  const material=new T.MeshPhongMaterial({vertexColors:true,shininess:39,specular:0x20282c});
  window.bakeVesselParts(T,parts,material);
  model.add(parts);
  return model;
};
