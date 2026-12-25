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
    // Material names come from 175USV_Body.mtl. Replace the grey CAD defaults.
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
    // Use a metre parent to leave the original centimetre OBJ transforms untouched.
    const root=new T.Group();
    root.add(model);
    model=root;
  }
  if(kind==='ship'){
    // Glazing matches the sloped aft bulkhead of the bridge. The frames sit
    // outside the opaque original shell, with separate seals and drip rails.
    for(const s of [-1,1]){
      const y=s*.396;
      for(let i=0;i<3;i++){
        const x=-.544+i*.258;
        box(x,y,1.019,.253,.031,.278,steel);
        box(x,y+s*.018,1.021,.23,.013,.243,black);
        box(x,y+s*.026,1.021,.203,.008,.218,glass);
        box(x,y+s*.031,1.106,.2,.004,.009,0x32525c);
      }
      box(-.287,y+s*.034,1.166,.841,.065,.019,ivory);
      for(const [xa,xb] of [[-.76,-.71],[-.68,-.62]])
        line([xa,s*.404,.884],[xb,s*.404,.974],.012,metal);
      const back=box(-.798,s*.18,1.018,.027,.324,.292,rubber);
      back.rotation.y=Math.PI/6;
      box(-.815,s*.18,1.026,.01,.292,.251,glass).rotation.y=back.rotation.y;
      const bar=s*.835;
      line([-.315,s*.129,1.33],[-.315,bar,1.64],.021,steel);
      lamp(-.311,bar,1.712,.062,s);
      post(-.313,s*.586,1.747,.042,.087,seal);
      line([-.313,s*.586,1.763],[-.37,s*.586,2.29+(s>0?.26:0)],.01,steel,.48);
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
    post(-.316,0,1.774,.123,.044,seal);
    post(-.316,0,1.801,.101,.038,ivory);
    box(-.25,0,2.197,.429,.844,.017,seal);
    // Mast cabling, twin horn and equipment box.
    curve([[-.428,.045,1.24],[-.445,.083,1.43],[-.421,.084,1.571],
      [-.391,.089,1.636]],.011,rubber);
    for(const s of [-1,1]){
      box(.415,s*.296,1.164,.129,.063,.082,steel);
      line([.342,s*.296,1.211],[.63,s*.296,1.211],.018,metal,2.53);
      line([.628,s*.296,1.211],[.636,s*.296,1.211],.038,black);
    }
    // Raised recovery hatch on the foredeck.
    box(.784,0,1.14,.296,.387,.024,rubber);
    box(.784,0,1.165,.279,.372,.031,metal);
    for(const side of [-1,1])box(.703,side*.112,1.19,.042,.069,.025,seal);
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
