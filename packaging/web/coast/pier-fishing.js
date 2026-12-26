// PIER 02 angling. All distances are metres in the harbour's ENU coordinates.
(function (global) {
  'use strict';
  const clamp=(x,lo=0,hi=1)=>Math.min(hi,Math.max(lo,x));
  const smooth=t=>clamp(t)**2*(3-2*clamp(t));
  // North return of the low pier. The green navigation lamp is at (21.48,-23.72).
  const tau=2*Math.PI,base={x:20.37,y:-23.58,z:1.01},kit={x:21.09,y:-24.52};
  const seat={x:base.x,y:base.y-.14,z:base.z};
  // Leave a clear line for a running fish between the two fixed buoys.
  const aimAngle=value=>clamp(value,-.556,.20);
  const baits=['鲜虾','沙蚕','米诺'];
  // Length in centimetres and mass coefficient. The species order matches shoals.js.
  const fish=[
    {name:'黑鲷',size:[24,46],k:.021},
    {name:'黄鳍鲷',size:[21,42],k:.020},
    {name:'花鲈',size:[37,82],k:.012},
    {name:'真鲷',size:[29,64],k:.024}
  ];
  const oddities=[
    {id:'slipper',name:'拖鞋',odd:true,detail:'鱼钩勾住了鞋带。鞋底的浪花还没磨掉。'},
    {id:'bottle',name:'漂流瓶',odd:true,detail:'纸条上写着“愿你回港时，灯塔正亮着。”'}
  ];
  function createGame(random=Math.random,deck=null) {
    const s={phase:'ready',age:0,time:0,aim:.11,bait:0,power:0,down:false,dist:0,
      lateral:0,tension:0,count:0,best:0,card:null,reason:'',wind:0};
    function phase(id){
      s.phase=id;s.age=0;s.down=false;
    }
    function reset(){
      phase('ready');
      Object.assign(s,{dist:0,power:0,lateral:0,tension:0,fish:null,card:null,reason:'',surge:false,stress:0,loose:0});
    }
    function lost(reason){
      s.reason=reason;phase('miss');
    }
    function press(){
      if(s.down)return;
      if(s.phase==='ready'){
        phase('power');s.down=true;
      }else if(s.phase==='wait'){
        lost('提前收竿了，等浮漂下沉再提竿');
      }else if(s.phase==='bite'){
        phase('fight');s.tension=.46;s.stress=s.loose=0;s.surge=false;
        s.next=1.5+random()*1.25;s.down=true;
      }else if(s.phase==='fight')s.down=true;
      else if(s.phase==='caught')phase('release');
      else if(s.phase==='miss'||s.phase==='packed')reset();
    }
    // A catch can become a single card or be released. Only transition after
    // the shared deck accepts it, including its in-memory fallback.
    function collect(destination=deck){
      if(s.phase!=='caught'||!s.fish||typeof destination?.collect!=='function')return false;
      try{
        const receipt=destination.collect(s.fish);
        if(receipt){
          s.card=receipt;
          phase('packed');
          return true;
        }
      }catch(error){
        console.warn('Could not collect the catch',error);
      }
      s.reason='入包失败，渔获仍在，可重试';
      return false;
    }
    function release(){
      if(s.phase==='power'&&s.down){
        s.dist=s.cast=5.2+14.6*s.power;
        s.flight=.61+.032*s.dist;
        phase('cast');
      }
      s.down=false;
    }
    function target(){
      const a=s.aim,dist=s.phase==='ready'||s.phase==='power'?5.2+14.6*s.power:s.dist;
      return {x:base.x+Math.sin(a)*dist+Math.cos(a)*s.lateral,
        y:base.y+Math.cos(a)*dist-Math.sin(a)*s.lateral};
    }
    function encounterFish(far){
      const w=[[4,3,1,2],[3,6,1,1],[1,1,6,1]][s.bait];
      const odds=[w[0],w[1]*(1.4-far),w[2]*(.7+far),w[3]*(.4+1.3*far)];
      let r=random()*odds.reduce((a,b)=>a+b);
      const id=odds.findIndex(weight=>(r-=weight)<=0);
      const type=fish[id],cm=Math.round(type.size[0]+(type.size[1]-type.size[0])*(random()*.79+far*.21));
      const kg=Math.round(cm**3*type.k*(.92+.16*random())/10)/100;
      s.fish={id,name:type.name,cm,kg};
      s.strength=clamp(kg/4.6);
    }
    function encounter(){
      // Preserve the first fish tutorial and the original conditional bait odds.
      const far=clamp((s.cast-7)/12);
      const roll=deck && !deck.firstCatch && typeof deck.collect==='function'?random():1;
      if(roll<.10){
        s.fish={...oddities[roll<.05?0:1]};
        s.strength=.12;
      }else encounterFish(far);
      s.delay=3.4+random()*3.8+far*.45;
      s.window=2.1-.52*s.strength;
      phase('wait');
    }
    // An unattended reel can lose the fish both ways. The clutch slips
    // during a run. Brief excursions past the markings are recoverable.
    function fight(dt){
      const odd=s.fish.odd;
      if(!odd&&s.age>=s.next){
        s.surge=!s.surge;
        s.next=s.age+(s.surge? .76+.53*s.strength:1.9+random()*1.4);
      }
      const run=s.surge?1:0,force=s.strength;
      const pull=s.down? .245+.066*force+.025*Math.sin(4*s.age):-.42;
      s.tension=clamp(s.tension+dt*(pull+run*(s.down? .27:.27+.06*force)));
      s.stress=s.tension>.91?s.stress+dt:Math.max(0,s.stress-2*dt);
      s.loose=s.tension<.11?s.loose+dt:Math.max(0,s.loose-2*dt);
      if(s.stress>.52)return lost('鱼线断了，张力变红时松手');
      if(s.loose>1.24)return lost(odd?'东西滑掉了，松线时及时收线':'鱼脱钩了，松线时及时收线');
      const engaged=s.down && s.tension>.14;
      const pace=engaged?(3.82-force*.8)*(s.tension>.86? .47:1)*(run? .58:1):0;
      s.dist=clamp(s.dist+dt*((s.down?0:.19)+run*.65-pace),1.55,s.cast+1.3);
      s.wind+=pace*dt*4.45;
      const drift=odd? .16*Math.sin(s.age*1.17):.99*Math.sin(s.age*2.26)+.29*Math.sin(s.age*4.5);
      s.lateral=drift*smooth(s.age/.7)*clamp((s.dist-1.55)*.33);
      if(s.dist<=1.55){
        s.record=!odd&&s.fish.kg>s.best;
        if(!odd){
          s.count++;
          s.best=Math.max(s.fish.kg,s.best);
        }
        phase('land');
      }
    }
    function step(dt,aim){
      s.time+=dt;s.age+=dt;
      switch(s.phase){
        case 'ready':case 'power':
          s.aim=aimAngle(s.aim+aim*dt*.58);
          if(s.phase==='power')s.power=clamp(s.age/1.26);
          break;
        case 'cast':if(s.age>=s.flight)encounter();break;
        case 'wait':
          s.lateral=.21*Math.sin(s.age*1.17);
          if(s.age>=s.delay)phase('bite');
          break;
        case 'bite':if(s.age>s.window)lost(s.fish.odd?'东西漂走了，下次早点提竿':'鱼饵被叼走了，下次早点提竿');break;
        case 'fight':fight(dt);break;
        case 'land':if(s.age>=1.03)phase('caught');break;
        case 'release':if(s.age>=1.04)reset();break;
        case 'miss':if(s.age>2.55)reset();break;
      }
    }
    function tick(dt,aim=0){
      // Bound single-frame changes when the renderer is busy loading the coast.
      let rest=clamp(dt,0,.15);
      while(rest>1e-8){
        const h=Math.min(rest,1/90);step(h,aim);rest-=h;
      }
    }
    function cancel(){if(s.phase==='power')reset();s.down=false;}
    reset();
    return {s,press,release,target,tick,cancel,reset,collect};
  }
  global.createPierAngling=createGame;

  // The line catches the strap or the neck cord at the origin. Batch the
  // opaque pieces into one draw. Only the glass needs a transparent pass.
  function oddModel(T,item){
    const root=new T.Group(),xyz=[],normals=[],rgb=[],faces=[];
    root.name=item.name;
    function part(g,hex){
      const c=new T.Color(hex),n=xyz.length/3;
      if(T.ColorManagement.legacyMode)c.convertSRGBToLinear();
      xyz.push(...g.attributes.position.array);
      normals.push(...g.attributes.normal.array);
      for(let i=0;i<g.attributes.position.count;i++){
        rgb.push(c.r,c.g,c.b);
        if(!g.index)faces.push(n+i);
      }
      if(g.index)for(const i of g.index.array)faces.push(n+i);
    }
    const tube=(points,r,color)=>part(new T.TubeGeometry(
      new T.CatmullRomCurve3(points.map(p=>new T.Vector3(...p))),14,r,7),color);
    const ivory=0xfff3cc,navy=0x183e61,red=0xcf3431;
    if(item.id==='slipper'){
      const sole=new T.Shape();
      sole.moveTo(-.19,-.06);
      sole.bezierCurveTo(-.23,.18,.16,.24,.19,.025);
      sole.bezierCurveTo(.22,-.19,.125,-.32,.15,-.58);
      sole.bezierCurveTo(.19,-.93,-.20,-.89,-.16,-.58);
      sole.bezierCurveTo(-.13,-.35,-.17,-.23,-.19,-.06);
      function layer(y,depth,color){
        const g=new T.ExtrudeGeometry(sole,{depth,curveSegments:7,bevelSegments:2,bevelSize:.007,bevelThickness:.005});
        part(g.rotateX(Math.PI/2).translate(0,y,0),color);
      }
      layer(.19,.036,navy);layer(.154,.013,ivory);layer(.141,.03,0xff951a);
      for(const side of [-1,1]){
        tube([[.14*side,.115,-.38],[.147*side,.026,-.29],[.095*side,-.024,-.125],
          [0,0,0],[0,.112,-.012]],.029,ivory);
      }
      for(let i=0;i<3;i++){
        const z=-.53-i*.054;
        tube([[-.11,.105,z],[-.066,.105,z+.019],[0,.105,z-.006],[.066,.105,z+.019],[.11,.105,z]],.009,i===1?navy:ivory);
      }
      part(new T.SphereGeometry(.028,10,6).translate(0,-.024,0),navy);
    }else{
      const lathe=profile=>new T.LatheGeometry(profile.map(p=>new T.Vector2(...p)),24).rotateX(Math.PI/2);
      const glass=lathe([[0,-.85],[.155,-.85],[.18,-.824],[.18,-.324],[.168,-.255],
        [.095,-.19],[.071,-.139],[.071,.035],[.051,.035],[.051,-.08]]);
      const shell=new T.Mesh(glass,new T.MeshPhongMaterial({color:0x3ac9ce,transparent:true,
        opacity:.42,shininess:94,specular:0xb6ffff,depthWrite:false}));
      shell.renderOrder=25;
      root.add(shell);
      const ring=(z,r,d,c)=>part(new T.TorusGeometry(r,d,8,24).translate(0,0,z),c);
      ring(.045,.072,.019,0x207b85);ring(-.825,.16,.019,0x217882);
      ring(0,.074,.013,red);ring(-.027,.074,.013,red);
      tube([[0,-.08,0],[.08,-.09,-.053],[.147,-.113,-.17]],.012,red);
      part(lathe([[0,-.057],[.05,-.057],[.064,.122],[.058,.132],[0,.132]]),0xbe7739);
      // A rolled letter tied with a ribbon, canted against the inside wall.
      const letter=(g,c)=>part(g.rotateX(Math.PI/2).rotateY(-.24).translate(0,0,-.53),c);
      letter(new T.CylinderGeometry(.084,.084,.54,18),ivory);
      letter(new T.CylinderGeometry(.087,.087,.055,18),red);
      for(const z of [.14,.17,.20])letter(new T.BoxGeometry(.08,.009,.012).translate(0,z,.08),0x916039);
      tube([[-.115,-.135,-.35],[-.115,-.135,-.61],[-.111,-.138,-.68]],.008,0xd4ffff);
    }
    const solid=new T.BufferGeometry();
    solid.setAttribute('position',new T.Float32BufferAttribute(xyz,3));
    solid.setAttribute('normal',new T.Float32BufferAttribute(normals,3));
    solid.setAttribute('color',new T.Float32BufferAttribute(rgb,3));
    solid.setIndex(faces);
    root.add(new T.Mesh(solid,new T.MeshPhongMaterial({vertexColors:true,shininess:31})));
    return {root};
  }

  // Scale the canvas weave and edge stitches in millimetres. Fade them below
  // one pixel to keep the cloth steady as the walking camera pulls away.
  function finishCanvas(material){
    material.customProgramCacheKey=()=>'pier-canvas-1';
    material.onBeforeCompile=shader=>{
      shader.vertexShader='varying vec4 vSeat;\n'+shader.vertexShader.replace(
        '#include <begin_vertex>','#include <begin_vertex>\nvSeat=vec4(position*1000.,normal.y);');
      shader.fragmentShader='varying vec4 vSeat;\n'+shader.fragmentShader.replace(
        '#include <color_fragment>',`#include <color_fragment>
        vec2 cloth=vec2(vSeat.x,vSeat.z+vSeat.y);
        float pitch=max(.01,length(fwidth(cloth)));
        float weave=cos(3.14*cloth.x)*cos(3.14*cloth.y);
        float denim=step(diffuseColor.r*2.,diffuseColor.b);
        diffuseColor.rgb*=1.+denim*.24*weave*(1.-smoothstep(.32,1.45,pitch));
        vec2 p=vSeat.xz-vec2(0.,586.);
        vec2 hem=abs(p)-vec2(108.,42.);
        float edge=max(hem.x,hem.y);
        float along=hem.x>hem.y?p.y:p.x;
        float thread=(1.-smoothstep(.35,.95+pitch,abs(edge)))*step(.34,fract(along/6.));
        float pocket=step(vSeat.y,-183.)*step(vSeat.w,-.25)*denim;
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.55,.47,.32),pocket*thread*.68/(1.+pitch));
        // Two arcs and a forked tail, woven into the outside of the pouch.
        vec2 q=p-vec2(12.,0.);
        float arc=abs(abs(q.y)-19.+.009*q.x*q.x);
        float tail=max(abs(q.x+56.)-11.,abs(q.y)-.83*(-q.x-42.));
        float mark=min(max(arc-2.6,abs(q.x)-46.),tail);
        mark=min(mark,length(q-vec2(25.,3.))-3.4);
        mark=min(mark,max(abs(q.x+5.)-9.,abs(q.y-15.+.4*(q.x+5.))-5.));
        float ink=1.-smoothstep(-.8,pitch+.15,mark);
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.84,.61,.27),ink*pocket);
        `);
    };
  }

  function buildGear(ctx){
    const {scene,T}=ctx;
    const V=(x=0,y=0,z=0)=>new T.Vector3(x,y,z);
    const group=(parent,x=0,y=0,z=0)=>{
      const node=new T.Group();parent.add(node);node.position.set(x,y,z);return node;
    };
    // CC0 https://grab3d.com/kits/cozy-camping-outdoor/ — camping-chair,
    // bucket, cooler-box, tackle-box, fishing-rod. Refit in Blender. The blank's
    // four bend targets carry matching guide centres in glTF custom data.
    const gear=group(scene,kit.x,kit.y,seat.z),lod=new T.LOD();
    gear.add(lod);
    const near=new T.Group(),stool=group(near,seat.x-kit.x,seat.y-kit.y);
    lod.addLevel(near,0);lod.addLevel(new T.Group(),56);
    gear.name='Pier 02 • fishing tackle';
    const rig=group(scene);rig.name='Pier angling';rig.visible=false;
    const axis=group(rig),grip=group(axis,.347,-.061,.943),float=group(rig);
    const crank=group(grip,.002,.054,-.108),rotor=group(grip,.002,0,-.108);
    const parked=group(near,.304,.025,.279);
    parked.rotation.set(0,-1.485,0,'ZYX');
    const guideCount=8,guideStride=guideCount*3;
    let blank=null,guideCenters=null;
    global.MarineRefit.mount(T,near,'pier-angler',asset=>{
      const part=name=>asset.getObjectByName(name);
      const chair=part('SurfChair');
      stool.add(chair);
      finishCanvas(chair.material);
      blank=part('RodBlank');
      guideCenters=blank.userData.guideCenters;
      grip.add(blank);
      const spool=part('RodRotor');
      spool.position.sub(rotor.position);
      rotor.add(spool);crank.add(part('RodCrank'));float.add(part('RodFloat'));
      // Share the same meshes and texture atlas between fishing and storage.
      for(const node of grip.children)parked.add(node.clone(true));
    });
    // Soft contact patches on the planking share one draw and no shadow pass.
    const shadeXYZ=[],rgba=[],faces=[];
    function shade(x,y,w,d,alpha){
      const n=shadeXYZ.length/3;
      shadeXYZ.push(x,y,.001);rgba.push(.01,.018,.022,alpha);
      for(let i=0;i<16;i++){
        const a=tau*i/16;
        shadeXYZ.push(x+w*Math.cos(a),y+d*Math.sin(a),.001);
        rgba.push(.01,.018,.022,0);
        faces.push(n,n+1+i,n+1+(i+1)%16);
      }
    }
    shade(0,0,.48,.36,.74);shade(-.479,0,.215,.202,.77);
    shade(stool.position.x,stool.position.y,.408,.348,.31);
    for(const x of [-1,1])for(const y of [-1,1])
      shade(stool.position.x+.253*x,stool.position.y+.054+.145*y,.085,.068,.59);
    const shadeGeo=new T.BufferGeometry();
    shadeGeo.setAttribute('position',new T.Float32BufferAttribute(shadeXYZ,3));
    shadeGeo.setAttribute('color',new T.Float32BufferAttribute(rgba,4));
    shadeGeo.setIndex(faces);
    near.add(new T.Mesh(shadeGeo,new T.MeshBasicMaterial({vertexColors:true,transparent:true,depthWrite:false})));
    const wakes=Array.from({length:3},()=>{
      const mesh=new T.Mesh(new T.RingGeometry(.93,1,48),new T.MeshBasicMaterial({
        transparent:true,color:0xc4ffff,depthWrite:false,side:T.DoubleSide
      }));
      mesh.renderOrder=26;rig.add(mesh);return mesh;
    });
    const points=new T.BufferGeometry();
    points.setAttribute('position',new T.BufferAttribute(new Float32Array((25+guideCount)*3),3).setUsage(T.DynamicDrawUsage));
    const line=new T.Line(points,new T.LineBasicMaterial({color:0xe6ffff,transparent:true,opacity:.87,depthWrite:false}));
    line.frustumCulled=false;line.renderOrder=27;rig.add(line);
    const start=V(),tip=V(),end=V(),aim=V(),pick=V(),view=V(),pivot=V(),last=V();
    const cache=new Map();
    let specimen=null,prev='',zoom=1;
    function display(s,q,camera,robot,pos,rise){
      const p=s.phase,t=s.time,age=s.age;
      const won=p==='caught'||p==='packed',land=p==='land',release=p==='release';
      const fight=p==='fight',cast=p==='cast',bite=p==='bite',wait=p==='wait';
      const fishing=fight||bite||wait,show=land||won||release;
      const yaw=Math.PI/2-s.aim;
      const load=fight?s.tension:0;
      const flip=smooth(age/.27);
      const flick=cast ? Math.sin(Math.PI*smooth(age/.29)):0;
      const pitch=cast ? (.39+s.power*1.11)*(1-flip)+.15*flip+.53*flick :
        p==='power' ? .39+1.11*s.power : fight? .31+.48*load+.41*(1-flip) :
        show? .62+.52*(land?smooth(age/.6):1):fishing? .15+.022*Math.sin(t*1.13):.39;
      const flex=.046+load*.74+flick*.54+(s.surge&&fight? .13:0)+(show? .23:0);
      const yawRod=yaw+(fight? .06*Math.sin(t*4):0);
      Object.assign(pos,seat,{yaw:yawRod});
      const drop=robot.angling(t,pitch,load,s.wind,yawRod-Math.PI/2,rise);
      robot.root.rotation.set(0,0,Math.PI/2);robot.root.visible=true;
      robot.root.position.set(seat.x,seat.y,seat.z+drop);
      robot.root.scale.setScalar(1);
      axis.position.copy(robot.root.position);
      axis.position.y+=robot.body.position.x-.028;
      axis.rotation.z=yawRod;
      grip.rotation.y=-pitch;
      crank.rotation.y=s.wind;
      rotor.rotation.x=-s.wind*4.8;
      // Match the monofilament to the same pair of shape keys as the rod.
      const bend=clamp(flex)*4,lo=Math.min(3,Math.floor(bend)),mix=bend-lo;
      const linePos=points.attributes.position;
      let vertex=0;
      axis.updateMatrixWorld(true);
      if(blank){
        const weights=blank.morphTargetInfluences;
        weights.fill(0);
        if(lo)weights[lo-1]=1-mix;
        weights[lo]=mix;
        pick.set(.094,0,.036).applyMatrix4(rotor.matrixWorld);
        linePos.setXYZ(vertex++,pick.x,pick.y,pick.z);
        for(let i=0;i<guideStride;i+=3){
          const index=lo*guideStride+i;
          tip.fromArray(guideCenters,index).lerp(pick.fromArray(guideCenters,index+guideStride),mix);
          tip.applyMatrix4(grip.matrixWorld);
          linePos.setXYZ(vertex++,tip.x,tip.y,tip.z);
        }
      }else tip.set(2.69,0,0).applyMatrix4(grip.matrixWorld);
      const portrait=camera.aspect<1,scale=zoom*clamp(1.31/camera.aspect,1,1.82);
      // Orbit with the cast so both the near float and the far splash stay in
      // frame on narrow screens. Ease off the right shoulder near the light.
      const wide=portrait? .69:1;
      const a=s.aim*(portrait?1:.82),c=Math.cos(a),sn=Math.sin(a);
      const side=(.86-.16*smooth(-a/.54))*wide;
      const back=2.08*scale;
      const east=c*side-sn*back;
      // Lift the long portrait orbit above the one-metre rail on the east edge.
      const height=Math.max(1.37+.36*(scale-1),.87*east+.12);
      camera.position.set(base.x+east,base.y-sn*side-c*back,base.z+height);
      view.set(base.x+.46*c*wide+2.65*sn,base.y+2.65*c-.46*sn*wide,base.z+(portrait?-.31:.18)+.25*rise);
      camera.lookAt(view);camera.updateMatrixWorld();
      const wave=ctx.waterAt(q.x,q.y),dip=bite? .245+.063*Math.sin(age*13):
        wait && s.delay-age<1.25? .12*Math.abs(Math.sin(age*8)):0;
      aim.set(q.x,q.y,wave.z+.075);
      end.copy(aim);end.z-=dip;
      const travel=cast?clamp((age-.14)/(s.flight-.14)):1;
      if(cast){
        if(prev!==p)start.copy(tip);
        end.lerpVectors(start,aim,travel);
        end.z+=Math.sin(travel*Math.PI)*(1.8+1.26*s.power);
      }else if(!fishing&&!show){
        end.copy(tip);end.z-=.79+.06*Math.sin(t*2.8);
        end.x+=.12*Math.sin(t*2.8);
      }
      if((fight||show)&&s.fish){
        if(!cache.has(s.fish.id)){
          const item=s.fish.odd?oddModel(T,s.fish):global.CoastalFish.caught(T,s.fish.id);
          cache.set(s.fish.id,item);rig.add(item.root);
        }
        specimen=cache.get(s.fish.id);
        const showAt=land?smooth(age/1.03):won?1:release?1-smooth(age/.9):0;
        // Raise the catch clear of the edge and present it on the leader.
        pivot.set(portrait?-.144:-.11,.201,-1.54).applyQuaternion(camera.quaternion).add(camera.position);
        const odd=s.fish.odd,size=odd?(portrait? .4:.5):clamp(s.fish.cm*.01,.36,portrait? .45:.74);
        if(fight){
          end.z+=odd? .074+.023*Math.sin(3*t):.09+.14*Math.sin(7*t)+(s.surge? .33*Math.sin(Math.PI*clamp((s.next-age)/.94)):0);
          last.copy(end);
        }else if(land){
          end.lerpVectors(last,pivot,showAt);
          end.z+=.37*Math.sin(Math.PI*showAt);
        }else if(won){
          end.copy(pivot);
          end.z+=.022*Math.sin(3*t);
          last.copy(end);
        }else if(odd){
          end.copy(last);end.z-=1.3*(1-showAt);
        }else{
          end.lerpVectors(aim,last,showAt);end.z+=Math.sin(showAt*Math.PI)*.22;
        }
        specimen.root.visible=!release||age<.89;
        specimen.root.scale.setScalar(size);
        specimen.root.position.copy(end);
        if(odd){
          specimen.root.rotation.set(-.16+.18*Math.cos(t*2)-1.24*(1-showAt),-.28+.14*Math.sin(t*2),-a+.34*Math.cos(t*1.4),'ZYX');
        }else{
          specimen.root.rotation.set(.05*Math.cos(t*4),-.19-.56*showAt,Math.PI-a*showAt+(1-showAt)*(1.3+.37*Math.sin(t*4))+.12*Math.sin(t*2),'ZYX');
          specimen.animate(t,.38+.41*(1-showAt));
        }
      }else if(specimen)specimen.root.visible=false;
      float.visible=!show&&!fight;
      float.position.copy(end);
      float.rotation.set(.12*Math.sin(t*2.1),.09*Math.sin(t*2.9)+dip,0);
      line.visible=!!blank&&!release;
      const slack=(wait||bite? .24:cast? .12:.039)*Math.min(1,tip.distanceTo(end)/3);
      for(let i=1;i<=24;i++){
        const u=i/24;
        pick.lerpVectors(tip,end,u);pick.z-=4*u*(1-u)*slack;
        linePos.setXYZ(vertex++,pick.x,pick.y,pick.z);
      }
      points.attributes.position.needsUpdate=true;
      const preview=p==='power'||p==='ready';
      for(let i=0;i<wakes.length;i++){
        const ring=wakes[i],f=(t*(fight||bite?1.29:.69)+i/3)%1;
        ring.visible=fishing||preview||(release&&!s.fish.odd);
        ring.position.copy(aim);ring.position.z+=.017;
        ring.scale.setScalar(preview? .27+f*.31:.09+f*(fight||bite?1.05:.64));
        ring.material.opacity=(1-f)*(fight||bite? .98:.61);
        ring.material.color.setHex(preview?0x58ffde:0xe4ffff);
      }
      prev=p;
      return pick.copy(aim).project(camera);
    }
    return {gear,rig,display,parked,zoom(delta){zoom=clamp(zoom*Math.exp(.00072*delta),.78,1.24);}};
  }

  global.createPierFishing=function(ctx){
    const game=createGame(Math.random,ctx.fishDeck),s=game.s;
    const ui=document.createElement('aside');
    ui.id='pierFishing';ui.hidden=true;ui.setAttribute('aria-label','码头海钓');
    ui.innerHTML=`
      <div id="fishBook" class="fishGlass">
        <div><svg viewBox="0 0 32 28" aria-hidden="true"><path d="M9 14C14 6 23 6 29 14C22 23 14 22 9 14L3 19L4.5 14L3 9L9 14ZM14 9L16 5L21 8M20 9Q16 14 21 20M15 19L13 23L19 21"/><circle cx="23.5" cy="13" r=".8"/></svg>
        <strong>码头海钓</strong><small>PIER 02</small></div>
        <p>渔获 <b id="fishCount">0 尾</b><span>最重</span> <b id="fishBest">—</b></p>
      </div>
      <button type="button" id="fishExit" class="fishGlass"><svg viewBox="0 0 24 24"><path d="M10 5 3 12l7 7M3 12h18"/></svg>返回码头<kbd>F</kbd></button>
      <div id="fishMark"><span></span><i></i></div>
      <section id="fishPanel" class="fishGlass">
        <div id="fishTitle"><strong aria-live="polite"></strong><b></b></div>
        <div id="fishReceipt" role="status" hidden>
          <div class="catchSeal"><svg viewBox="0 0 48 48" aria-hidden="true">
            <path d="M17 12Q26 8 36 10L39 16Q42 27 40 38Q31 42 16 40L12 35 10 22Z"/>
            <path d="M13 16 8 17 7 36Q8 39 12 40M18 11 18 7 32 5 33 10M13 18 39 15M15 34 40 31"/>
            <path d="M20 25Q27 15 35 23Q29 33 20 25L16 29 16 23Z"/><circle cx="30" cy="23" r="1"/>
          </svg></div>
          <div class="fishCardData">
            <div><strong id="fishCardName"></strong><span id="fishRarity"></span></div>
            <div id="fishStats">攻击 <b id="fishAttack"></b><i></i>生命 <b id="fishHealth"></b></div>
            <div id="fishEffect" hidden></div>
          </div>
        </div>
        <p id="fishHelp"></p>
        <div id="fishMeter"><i></i></div>
        <div id="fishBaits" role="group" aria-label="选择鱼饵">
          ${baits.map((name,i)=>'<button type="button" aria-pressed="'+(i===0)+'" title="'+['适合黑鲷和真鲷','适合黄鳍鲷','适合花鲈'][i]+'"><kbd>'+(i+1)+'</kbd>'+name+'</button>').join('')}
        </div>
        <div id="fishActions">
          <button type="button" aria-label="向左瞄准" title="向左瞄准" data-aim="-1"><svg viewBox="0 0 24 24"><path d="M14 5 7 12l7 7"/></svg><kbd>A</kbd></button>
          <button type="button" aria-label="向右瞄准" title="向右瞄准" data-aim="1"><kbd>D</kbd><svg viewBox="0 0 24 24"><path d="m10 5 7 7-7 7"/></svg></button>
          <button type="button" id="fishRelease" hidden><span>放生</span><kbd>R</kbd></button>
          <button type="button" id="fishAction"><span></span><kbd>空格</kbd></button>
        </div>
      </section>`;
    document.body.appendChild(ui);
    const get=id=>ui.querySelector('#'+id);
    const action=get('fishAction'),help=get('fishHelp'),title=get('fishTitle'),meter=get('fishMeter');
    const release=get('fishRelease'),receipt=get('fishReceipt');
    const baitList=get('fishBaits'),choices=Array.from(baitList.children),mark=get('fishMark');
    const directions=Array.from(ui.querySelectorAll('[data-aim]'));
    const set=(el,v)=>{if(el.textContent!==v)el.textContent=v;};
    const keys=new Set(),touch=new Map();
    const ray=new ctx.T.Raycaster(),ndc=new ctx.T.Vector2();
    const cooler=new ctx.T.Box3(new ctx.T.Vector3(kit.x-.665,kit.y-.27,base.z),new ctx.T.Vector3(kit.x+.35,kit.y+.265,base.z+.54));
    const stool=new ctx.T.Box3(new ctx.T.Vector3(seat.x-.3,seat.y-.24,seat.z),new ctx.T.Vector3(seat.x+.29,seat.y+.216,seat.z+.77));
    const rod=new ctx.T.Box3(new ctx.T.Vector3(kit.x+.19,kit.y-.09,base.z+.27),new ctx.T.Vector3(kit.x+.58,kit.y+.115,base.z+3.01));
    let gear,exit=null,active=false,pointer=null,prevTime=null,heldKey=false,standing=false,rise=0;
    const paused=()=>ctx.isPaused()||document.hidden||document.body.classList.contains('chart-open');
    const ready=()=>s.phase==='ready';
    const canCollect=()=>s.phase==='caught'&&typeof ctx.fishDeck?.collect==='function';
    function primary(){
      if(!canCollect()){game.press();return;}
      if(!game.collect())return;
      const card=s.card;
      set(get('fishCardName'),card.name);
      set(get('fishRarity'),card.rarity);
      get('fishStats').hidden=!!s.fish.odd;
      get('fishEffect').hidden=!s.fish.odd;
      if(s.fish.odd)set(get('fishEffect'),card.cost+' 费 · '+card.effect);
      else{
        set(get('fishAttack'),String(card.attack));
        set(get('fishHealth'),String(card.health));
      }
      receipt.dataset.rarity=card.rarity;
      receipt.hidden=false;
    }
    function letGo(){
      if(active && s.phase==='caught' && !paused())game.press();
    }
    function enable(on){
      if(!gear && on)gear=buildGear(ctx);
      if(gear)gear.gear.visible=on;
    }
    function choose(i){
      if(!ready()||paused())return;
      s.bait=i;
      choices.forEach((node,j)=>node.setAttribute('aria-pressed',i===j?'true':'false'));
    }
    function stop(){
      keys.clear();touch.clear();pointer=null;heldKey=false;
      game.cancel();
    }
    function stand(){
      if(!active||standing)return;
      if(paused()){exit?.();return;}
      stop();standing=true;
      ui.hidden=true;gear.rig.visible=false;gear.parked.visible=true;
    }
    function down(e){
      if(!active||standing||paused()||pointer||heldKey||e.button!==0)return;
      if(s.phase==='caught'&&e.currentTarget!==action)return;
      e.preventDefault();
      pointer={id:e.pointerId,x:e.clientX,aim:s.aim,track:e.currentTarget!==action};
      e.currentTarget.setPointerCapture?.(e.pointerId);
      primary();
    }
    function move(e){
      if(pointer?.id!==e.pointerId || !pointer.track || s.phase!=='power')return;
      s.aim=aimAngle(pointer.aim+(e.clientX-pointer.x)*1.4/Math.max(300,window.innerWidth));
    }
    function up(e){
      touch.delete(e.pointerId);
      if(pointer?.id!==e.pointerId)return;
      pointer=null;
      if(paused())game.cancel();else game.release();
    }
    function keyDown(e){
      const key=e.code;
      if(!['KeyF','Escape','Space','KeyA','KeyD','KeyR','ArrowLeft','ArrowRight','Digit1','Digit2','Digit3'].includes(key))return;
      e.preventDefault();e.stopImmediatePropagation();
      if(e.repeat||standing)return;
      if(key==='KeyF'||key==='Escape'){stand();return;}
      if(paused())return;
      if(key==='KeyR')letGo();
      else if(key==='Space'){
        if(!pointer && !heldKey){heldKey=true;primary();}
      }else if(key.startsWith('Digit'))choose(Number(key.slice(-1))-1);
      else keys.add(key);
    }
    function keyUp(e){
      keys.delete(e.code);
      if(e.code==='Space'&&heldKey){
        heldKey=false;
        if(paused())game.cancel();else game.release();
      }
    }
    get('fishExit').onclick=stand;
    release.onclick=letGo;
    action.addEventListener('pointerdown',down);
    action.addEventListener('pointercancel',stop);
    // Keyboard and accessibility activation without a pointer event.
    action.addEventListener('click',e=>{
      if(e.detail===0&&!paused()&&!heldKey&&!pointer){primary();game.release();}
    });
    choices.forEach((button,i)=>button.onclick=()=>choose(i));
    for(const button of directions){
      button.onpointerdown=e=>{
        if(e.button!==0||paused())return;
        e.preventDefault();button.setPointerCapture(e.pointerId);
        touch.set(e.pointerId,Number(button.dataset.aim));
      };
      button.onlostpointercapture=e=>touch.delete(e.pointerId);
      button.onclick=e=>{if(e.detail===0 && ready()&&!paused())s.aim=aimAngle(s.aim+.07*Number(button.dataset.aim));};
    }
    const degrees=()=>Math.round(Math.abs(s.aim)*180/Math.PI)+'°';
    function refresh(q,halted,steer){
      const p=s.phase,forecast=5.2+14.6*s.power,odd=s.fish?.odd;
      const preview=ready()||p==='power',fight=p==='fight',catching=p==='land'||p==='caught'||p==='packed';
      const red=s.tension>.86,loose=s.tension<.18;
      let heading,caption,label,data=s.dist.toFixed(1)+' m',level=0;
      switch(p){
        case 'ready':
          heading='选择落点';data=(Math.abs(s.aim)<.009?'正前方':(s.aim<0?'左 ':'右 ')+degrees());
          caption='左右调整方向，按住蓄力，松开抛竿';label='按住抛竿';break;
        case 'power':
          heading='抛竿力度';data=forecast.toFixed(1)+' m';
          caption='松开抛竿，蓄力越久抛得越远';label='松开抛竿';level=s.power;break;
        case 'cast':
          heading='抛竿入海';caption=baits[s.bait]+' · 等待浮漂落水';label='抛竿中';break;
        case 'wait':
          heading='等待咬钩';caption='看浮漂，沉下去再提竿';label='提前收竿';break;
        case 'bite':
          heading=odd?'勾到东西了！':'咬钩了！';caption='按下提竿，保持张力在绿色区间';label='立即提竿';level=1-s.age/s.window;break;
        case 'fight':
          heading=red?'张力过高':loose?'鱼线太松':odd?'有点沉…':s.surge?'鱼在挣扎':'遛鱼中';
          data='剩 '+s.dist.toFixed(1)+' m';
          caption='张力 '+Math.round(100*s.tension)+'%  ·  按住收线，松开卸力';
          label=red?'快松手':s.down?'收线中':'按住收线';level=s.tension;break;
        case 'land':case 'caught':
          if(odd){
            heading=s.fish.name;data='海上奇物';caption=s.reason||s.fish.detail;
            label=p==='land'?'捞起中':canCollect()?'收下奇物卡':'回收再钓';break;
          }
          heading=s.fish.name;data=s.fish.cm+' cm  ·  '+s.fish.kg.toFixed(2)+' kg';
          caption=p==='land'?'成功上钩':s.reason||(s.record?'本场最重！':'本场第 '+s.count+' 尾 · ')+
            (canCollect()?'收为鱼卡，前往风机对战':'放生后继续垂钓');
          label=p==='land'?'起鱼中':canCollect()?'收入背包':'放生再钓';break;
        case 'packed':
          heading=odd?'奇物卡已收入背包':'鱼卡已收入背包';data='共 '+s.card.count+' 张';
          caption=s.card.saved===false?'仅本次会话保存，可用于风机对战':'前往风机，使用背包里的卡牌对战';
          label='继续钓鱼';break;
        case 'release':
          if(odd){heading='已回收';data='';caption='本次未收下奇物卡';label='回收中';break;}
          heading='放归大海';data='';caption=s.fish.name+' 游回了海里';label='放生中';break;
        case 'miss':
          heading=odd?'没能捞起':'鱼儿跑了';data='';caption=s.reason;label='重新准备';break;
      }
      if(ui.dataset.phase!==p)ui.dataset.phase=p;
      ui.classList.toggle('fishDanger',fight&&red);
      ui.classList.toggle('fishHeld',!!s.down);
      set(get('fishCount'),s.count+' 尾');
      set(get('fishBest'),s.best?s.best.toFixed(2)+' kg':'—');
      set(title.firstElementChild,halted?'已暂停':heading);
      set(title.lastElementChild,data);
      set(help,halted?'点击顶栏继续仿真':caption);
      set(action.firstElementChild,label);
      receipt.hidden=p!=='packed';
      release.hidden=!canCollect();
      if(!release.hidden)set(release.firstElementChild,odd?'回收':'放生');
      release.disabled=halted;
      action.disabled=halted||p==='release'||p==='land'||p==='cast';
      baitList.hidden=!preview;
      for(const button of choices)button.disabled=halted||!ready();
      for(const button of directions){
        button.hidden=!preview;
        button.disabled=halted;
        button.classList.toggle('aiming',Number(button.dataset.aim)===steer);
      }
      meter.hidden=p!=='power'&&!fight&&p!=='bite';
      if(!meter.hidden)meter.firstElementChild.style.setProperty('--progress',clamp(level));
      mark.hidden=catching||p==='release'||p==='miss'||p==='cast'||halted||Math.abs(q.x)>.96||Math.abs(q.y)>.96||Math.abs(q.z)>1;
      if(!mark.hidden){
        set(mark.firstElementChild,p==='bite'?'提竿！':fight&&s.surge?'冲刺':preview?forecast.toFixed(1)+' m':s.dist.toFixed(1)+' m');
        mark.style.left=(50+50*q.x)+'%';mark.style.top=(50-50*q.y)+'%';
      }
    }
    function frame(dt,t,camera,robot,pos){
      const halted=paused();
      if(halted)stop();
      const right=keys.has('KeyD')||keys.has('ArrowRight'),left=keys.has('KeyA')||keys.has('ArrowLeft');
      let steer=Number(right)-Number(left);
      for(const axis of touch.values())steer+=axis;
      steer=clamp(steer,-1,1);
      // Human reaction windows run on elapsed play time, independent of ocean time scaling.
      const elapsed=prevTime===null?dt:t-prevTime;prevTime=t;
      if(standing){
        rise=clamp(rise+clamp(elapsed,0,.15)/.42);
        if(rise===1||halted){exit?.();return;}
        gear.display(s,game.target(),camera,robot,pos,smooth(rise));
        return;
      }
      if(!halted)game.tick(elapsed,steer);
      if(!halted&&canCollect()&&ctx.fishDeck.firstCatch)primary();
      const projection=gear.display(s,game.target(),camera,robot,pos,0);
      refresh(projection,halted,steer);
    }
    return {
      get active(){return active;},
      blocks(x,y){
        return (Math.abs(x-seat.x)<.374&&Math.abs(y-seat.y)<.30)||
          (x>kit.x-.76&&x<kit.x+.44&&Math.abs(y-kit.y)<.33);
      },
      near(pos){return !active && pos.z>.78&&pos.z<1.24&&Math.hypot(pos.x-base.x,pos.y-base.y)<2.8;},
      hit(e,camera){
        const rect=e.target.getBoundingClientRect();
        ndc.set(2*(e.clientX-rect.left)/rect.width-1,1-2*(e.clientY-rect.top)/rect.height);
        ray.setFromCamera(ndc,camera);
        return ray.ray.intersectsBox(stool)||ray.ray.intersectsBox(cooler)||ray.ray.intersectsBox(rod);
      },
      enter(onExit){
        enable(true);stop();game.reset();prevTime=null;
        active=true;exit=onExit;standing=false;rise=0;
        gear.rig.visible=true;gear.parked.visible=false;
        ui.hidden=false;document.body.classList.add('angling-mode');
      },
      leave(){
        if(!active)return;
        active=false;stop();exit=null;
        gear.rig.visible=false;gear.parked.visible=true;
        ui.hidden=true;document.body.classList.remove('angling-mode');
      },
      zoom(delta){gear.zoom(delta);},keyDown,keyUp,stop,down,move,up,enable,frame
    };
  };
})(window);
