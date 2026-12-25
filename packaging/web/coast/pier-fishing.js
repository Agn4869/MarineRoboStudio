// PIER 02 angling. All distances are metres in the harbour's ENU coordinates.
(function (global) {
  'use strict';
  const clamp=(x,lo=0,hi=1)=>Math.min(hi,Math.max(lo,x));
  const smooth=t=>clamp(t)**2*(3-2*clamp(t));
  // North return of the low pier. The green navigation lamp is at (21.48,-23.72).
  const tau=2*Math.PI,base={x:20.37,y:-23.58,z:1.01},kit={x:21.09,y:-24.52};
  // Leave a clear line for a running fish between the two fixed buoys.
  const aimAngle=value=>clamp(value,-.556,.20);
  const baits=['鲜虾','沙蚕','米诺'];
  // length range in centimetres, mass coefficient, body depth / length, dorsal and fin colours
  const fish=[
    {name:'黑鲷',size:[24,46],k:.021,tall:.34,back:0x365265,fin:0x425462},
    {name:'黄鳍鲷',size:[21,42],k:.020,tall:.32,back:0x658177,fin:0xeab947},
    {name:'花鲈',size:[37,82],k:.012,tall:.234,back:0x265064,fin:0x486c80},
    {name:'真鲷',size:[29,64],k:.024,tall:.36,back:0xb9533e,fin:0xd57245}
  ];
  function createGame(random=Math.random) {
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
    function collect(deck){
      if(s.phase!=='caught'||!s.fish||typeof deck?.collect!=='function')return false;
      try{
        const receipt=deck.collect(s.fish);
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
    function encounter(){
      const far=clamp((s.cast-7)/12),w=[[4,3,1,2],[3,6,1,1],[1,1,6,1]][s.bait];
      const odds=[w[0],w[1]*(1.4-far),w[2]*(.7+far),w[3]*(.4+1.3*far)];
      let r=random()*odds.reduce((a,b)=>a+b);
      const id=odds.findIndex(weight=>(r-=weight)<=0);
      const type=fish[id],cm=Math.round(type.size[0]+(type.size[1]-type.size[0])*(random()*.79+far*.21));
      const kg=Math.round(cm**3*type.k*(.92+.16*random())/10)/100;
      s.fish={id,name:type.name,cm,kg};
      s.strength=clamp(kg/4.6);
      s.delay=3.4+random()*3.8+far*.45;
      s.window=2.1-.52*s.strength;
      phase('wait');
    }
    // An unattended reel can lose the fish both ways. The clutch slips
    // during a run. Brief excursions past the markings are recoverable.
    function fight(dt){
      if(s.age>=s.next){
        s.surge=!s.surge;
        s.next=s.age+(s.surge? .76+.53*s.strength:1.9+random()*1.4);
      }
      const run=s.surge?1:0,force=s.strength;
      const pull=s.down? .245+.066*force+.025*Math.sin(4*s.age):-.42;
      s.tension=clamp(s.tension+dt*(pull+run*(s.down? .27:.27+.06*force)));
      s.stress=s.tension>.91?s.stress+dt:Math.max(0,s.stress-2*dt);
      s.loose=s.tension<.11?s.loose+dt:Math.max(0,s.loose-2*dt);
      if(s.stress>.52)return lost('鱼线断了，张力变红时松手');
      if(s.loose>1.24)return lost('鱼脱钩了，松线时及时收线');
      const engaged=s.down && s.tension>.14;
      const pace=engaged?(3.82-force*.8)*(s.tension>.86? .47:1)*(run? .58:1):0;
      s.dist=clamp(s.dist+dt*((s.down?0:.19)+run*.65-pace),1.55,s.cast+1.3);
      s.wind+=pace*dt*4.45;
      s.lateral=(.99*Math.sin(s.age*2.26)+.29*Math.sin(s.age*4.5))*smooth(s.age/.7)*clamp((s.dist-1.55)*.33);
      if(s.dist<=1.55){
        s.count++;s.record=s.fish.kg>s.best;
        s.best=Math.max(s.fish.kg,s.best);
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
        case 'bite':if(s.age>s.window)lost('鱼饵被叼走了，下次早点提竿');break;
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

  // The mouth is the origin. Cross sections narrow to a caudal peduncle,
  // with curved fins, separate gill covers, scales, eye rims and a forked tail.
  function buildFish(T,id){
    const spec=fish[id],root=new T.Group(),body=new T.Group();
    root.add(body);
    const N=24,M=30,pos=[],rgb=[],idx=[],color=new T.Color();
    function colour(hex){
      const c=new T.Color(hex);
      if(T.ColorManagement.legacyMode)c.convertSRGBToLinear();
      return c;
    }
    const light=colour(0xfaf6dd),side=colour(id===3?0xffb699:0xbad5d5),back=colour(spec.back),gold=colour(spec.fin);
    const section=t=>{
      const profile=Math.pow(Math.sin(Math.PI*t),.68)*(1.22-.58*t);
      return {x:-.81*t,w:.013+profile*.088,
        h:.015+profile*spec.tall*.5,z:.026*Math.sin(Math.PI*t)-.022*t};
    };
    for(let i=0;i<=M;i++){
      const t=i/M,q=section(t);
      for(let j=0;j<N;j++){
        const a=j/N*tau,b=Math.sin(a);
        pos.push(q.x,q.w*Math.cos(a),q.z+q.h*b);
        color.copy(side).lerp(b>0?back:light,b>0?smooth(b):smooth(-b));
        const bar=(id===0||id===1)&&i>6? .21*Math.pow(Math.cos(i*.81),6)*smooth(b+.9):0;
        const fleck=id===2&&i>7&&b>.2&&Math.sin(i*4.28+2.1*j)> .85? .49:0;
        color.multiplyScalar(1-bar-fleck+.055*Math.cos((i+j)*Math.PI));
        rgb.push(color.r,color.g,color.b);
        if(i){
          const k=i*N+j,n=i*N+(j+1)%N;
          idx.push(k-N,k,n,n,n-N,k-N);
        }
      }
    }
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setAttribute('color',new T.Float32BufferAttribute(rgb,3));
    g.setIndex(idx);g.computeVertexNormals();
    const skin=new T.MeshPhongMaterial({vertexColors:true,shininess:62,specular:0x657782,side:T.DoubleSide});
    body.add(new T.Mesh(g,skin));
    const finMat=new T.MeshPhongMaterial({vertexColors:true,side:T.DoubleSide,shininess:17});
    function fan(parent,base,edge){
      const v=[],c=[],indices=[];
      for(let i=0;i<edge.length;i++){
        const t=i/(edge.length-1);
        v.push(...base(t),...edge[i]);
        color.copy(gold).multiplyScalar(.6+.34*(i%2));c.push(color.r,color.g,color.b);
        color.copy(gold).lerp(light,i%2? .26:.055);c.push(color.r,color.g,color.b);
        const k=2*i;
        if(i)indices.push(k-2,k,k-1,k-1,k,k+1);
      }
      const geo=new T.BufferGeometry();
      geo.setAttribute('position',new T.Float32BufferAttribute(v,3));geo.setAttribute('color',new T.Float32BufferAttribute(c,3));
      geo.setIndex(indices);geo.computeVertexNormals();parent.add(new T.Mesh(geo,finMat));
    }
    const tail=new T.Group();tail.position.set(-.76,0,-.018);body.add(tail);
    fan(tail,t=>[-.005,0,.084*(t-.5)],Array.from({length:17},(_,j)=>{
      const h=j/8-1;return [-.153-.087*h*h,0,.136*h];
    }));
    const rim=(t,s=1)=>{const q=section(t);return [q.x,0,q.z+(q.h-.008)*s];};
    for(const sign of [1,-1]){
      const start=sign>0? .25:.57;
      const u=t=>start+t*(.89-start);
      fan(body,t=>rim(u(t),sign),Array.from({length:24},(_,i)=>{
        const t=i/23,p=rim(u(t),sign);
        p[0]-=.047;p[2]+=sign*Math.sin(Math.PI*t)**.57*(.077+.021*(i%2)+.019*Math.sin(t*8.7));
        return p;
      }));
      fan(body,t=>[-.193-.054*t,sign*.083,.01-.061*t],
        [[-.38,sign*.114,-.074],[-.40,sign*.115,-.086],[-.346,sign*.12,-.114],[-.299,sign*.114,-.119]]);
    }
    function oval(x,y,z,l,w,h,col){
      const item=new T.Mesh(new T.SphereGeometry(1,14,10),new T.MeshPhongMaterial({color:col,shininess:70}));
      item.position.set(x,y,z);item.scale.set(l,w,h);body.add(item);return item;
    }
    oval(-.025,0,-.002,.034,.031,.016,0x96766b);
    oval(-.027,0,.005,.033,.033,.007,0x302320);
    for(const k of [-1,1]){
      oval(-.188,k*.077,.009,.063,.016,spec.tall*.32,id===3?0xd68461:0x7a9c9c).rotation.y=-.23;
      const h=spec.tall*.18;
      oval(-.112,.059*k,h,.033,.017,.034,0xe6b75a);
      oval(-.113,.069*k,h,.025,.014,.026,0x071725);
      oval(-.105,.082*k,h+.01,.007,.004,.007,0xffffff);
    }
    return {root,animate(t,v){tail.rotation.z=Math.sin(t*12)*v;body.rotation.y=.062*Math.sin(t*9)*v;}};
  }

  function buildGear(ctx){
    const {scene,T}=ctx;
    const V=(x=0,y=0,z=0)=>new T.Vector3(x,y,z);
    const group=(parent,x=0,y=0,z=0)=>{
      const node=new T.Group();parent.add(node);node.position.set(x,y,z);return node;
    };
    const mats=new Map();
    const black=0x182733,orange=0xff6725,red=0xee4120,silver=0xc2ced3,ivory=0xf7f1d9,brass=0xe8ab50,teal=0x096477;
    function form(p,g,c,x,y,z){
      if(!mats.has(c))mats.set(c,new T.MeshPhongMaterial({color:c,shininess:c===silver?76:27,specular:c===silver?0x657078:0x151718}));
      const mesh=new T.Mesh(g,mats.get(c));mesh.position.set(x,y,z);p.add(mesh);
      return mesh;
    }
    const box=(p,x,y,z,w,d,h,c)=>form(p,new T.BoxGeometry(w,d,h),c,x,y,z);
    function cyl(p,x,y,z,r,h,c,axis='z',end=r){
      const mesh=form(p,new T.CylinderGeometry(end,r,h,16),c,x,y,z);
      if(axis==='x')mesh.rotation.z=-Math.PI/2;
      if(axis==='z')mesh.rotation.x=Math.PI/2;
      return mesh;
    }
    const ring=(p,x,y,z,r,h,c)=>form(p,new T.TorusGeometry(r,h,6,28),c,x,y,z);
    const gear=group(scene,kit.x,kit.y,base.z);
    gear.name='Pier 02 • fishing tackle';
    for(const k of [-1,1]){
      box(gear,k*.211,0,.027,.083,.334,.052,black);
      box(gear,k*.20,-.201,.317,.055,.024,.093,black);
      box(gear,k*.20,-.218,.33,.033,.016,.044,brass);
    }
    box(gear,0,0,.181,.568,.388,.285,teal);
    box(gear,0,0,.316,.582,.395,.02,black);
    box(gear,0,0,.36,.601,.418,.071,ivory);
    box(gear,0,0,.402,.545,.361,.018,0xbfcabd);
    box(gear,0,-.196,.182,.238,.012,.079,ivory);
    for(let i=0;i<3;i++)box(gear,(i-1)*.042,-.204,.182,.019,.007,.058,teal).rotation.y=.41;
    cyl(gear,-.479,0,.127,.117,.246,0x24586a,'z',.145);
    cyl(gear,-.479,0,.252,.135,.011,0x0c2532);
    for(const z of [.071,.236,.256])ring(gear,-.479,0,z,z===.071? .122:.146,.009,silver);
    for(const side of [-1,1])cyl(gear,.236,side*.133,.48,.022,.153,black);
    const parked=group(gear,.236,.129,.52);
    parked.rotation.x=-.188;parked.rotation.y=.147;
    cyl(parked,0,0,.83,.017,1.96,black,'z',.007);
    cyl(parked,0,0,.071,.024,.26,0xbb8742);
    cyl(parked,0,-.07,.168,.069,.063,silver,'x');
    for(const z of [.23,.68,1.06,1.41,1.79]){
      cyl(parked,0,0,z,.015,.049,orange);
      ring(parked,0,-.026,z,.019,.004,silver);
    }
    // Batch rigid fittings by their common parent. When not fishing the
    // entire tackle box, bait pail and spare rod cost only two draws.
    const tackleMat=new T.MeshPhongMaterial({vertexColors:true,shininess:38,specular:0x30383e});
    function batch(parent){
      const xyz=[],normal=[],rgb=[],idx=[];
      for(const mesh of [...parent.children]){
        if(!mesh.isMesh)continue;
        mesh.updateMatrix();
        const geo=mesh.geometry.applyMatrix4(mesh.matrix);
        const {position:p,normal:n}=geo.attributes,c=mesh.material.color;
        const offset=xyz.length/3;
        for(let i=0;i<p.count;i++){
          xyz.push(p.getX(i),p.getY(i),p.getZ(i));
          normal.push(n.getX(i),n.getY(i),n.getZ(i));
          rgb.push(c.r,c.g,c.b);
        }
        for(let i=0;i<geo.index.count;i++)idx.push(offset+geo.index.getX(i));
        parent.remove(mesh);
      }
      const geo=new T.BufferGeometry();
      for(const [name,data] of [['position',xyz],['normal',normal],['color',rgb]])
        geo.setAttribute(name,new T.Float32BufferAttribute(data,3));
      geo.setIndex(idx);
      parent.add(new T.Mesh(geo,tackleMat));
    }
    // Build the jointed rig on the first harbour visit and reuse it.
    const rig=group(scene);rig.name='Pier angling';rig.visible=false;
    const axis=group(rig,base.x,base.y,base.z),grip=group(axis,.347,-.061,.943);
    cyl(grip,-.108,0,0,.024,.49,black,'x');
    for(const x of [-.273,.102])cyl(grip,x,0,0,.029,.144,0xc48e52,'x');
    for(const x of [-.353,-.202,-.08,.055,.177])cyl(grip,x,0,0,.03,.014,brass,'x');
    cyl(grip,-.011,0,-.071,.014,.123,silver);
    cyl(grip,.005,0,-.105,.051,.102,black,'y');
    cyl(grip,.062,0,-.096,.054,.093,brass,'x');
    for(const x of [.019,.093])cyl(grip,x,0,-.096,.061,.01,silver,'x');
    const crank=group(grip,.002,.054,-.108);
    cyl(crank,0,.039,0,.011,.112,brass,'y');
    box(crank,0,.082,.026,.018,.014,.07,silver);
    cyl(crank,0,.111,.058,.015,.078,black,'y');
    const count=16,step=2.57/count;
    const sections=Array.from({length:count},(_,i)=>{
      const piece=group(grip);
      const r=.0165-i*.00069;
      cyl(piece,.5*step,0,0,r,step+.006,i>13?orange:0x182934,'x',r-.00069);
      if(i%3===0 || i===13){
        cyl(piece,.026,0,0,r+.0018,.03,brass,'x');
        ring(piece,.026,0,-1.9*r,r*.98,.0033,silver).rotation.y=Math.PI/2;
      }
      return piece;
    });
    const float=group(rig);
    cyl(float,0,0,.014,.031,.409,ivory);
    cyl(float,0,0,.206,.027,.149,red);
    cyl(float,0,0,.047,.033,.048,black);
    cyl(float,0,0,.149,.029,.022,0xfbe452);
    form(float,new T.SphereGeometry(.082,16,12).scale(1,1,1.26),orange,0,0,-.006);
    ring(float,0,0,.004,.08,.01,ivory);
    for(const parent of [gear,parked,grip,crank,float,...sections])batch(parent);
    const wakes=Array.from({length:3},()=>{
      const mesh=new T.Mesh(new T.RingGeometry(.93,1,48),new T.MeshBasicMaterial({
        transparent:true,color:0xc4ffff,depthWrite:false,side:T.DoubleSide
      }));
      mesh.renderOrder=26;rig.add(mesh);return mesh;
    });
    const points=new T.BufferGeometry();
    points.setAttribute('position',new T.BufferAttribute(new Float32Array(25*3),3).setUsage(T.DynamicDrawUsage));
    const line=new T.Line(points,new T.LineBasicMaterial({color:0xe6ffff,transparent:true,opacity:.87,depthWrite:false}));
    line.frustumCulled=false;line.renderOrder=27;rig.add(line);
    const start=V(),tip=V(),end=V(),aim=V(),pick=V(),view=V(),pivot=V(),last=V();
    const cache=new Map();
    let specimen=null,prev='',zoom=1;
    function display(s,q,camera,robot,pos){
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
      Object.assign(pos,base,{yaw:yawRod});
      axis.rotation.z=yawRod;
      robot.root.rotation.set(0,0,yawRod);robot.root.visible=true;
      robot.root.position.copy(axis.position);robot.root.scale.setScalar(1);
      grip.rotation.y=-pitch;
      crank.rotation.y=s.wind;
      robot.angling(t,pitch,load,s.wind);
      let x=.157,z=0;
      for(let i=0;i<count;i++){
        const bend=flex*((i+.5)/count)**1.55,part=sections[i];
        part.position.set(x,0,z);part.rotation.y=bend;
        x+=step*Math.cos(bend);z-=step*Math.sin(bend);
      }
      grip.localToWorld(tip.set(x,0,z-.012));
      const portrait=camera.aspect<1,scale=zoom*clamp(1.31/camera.aspect,1,1.82);
      // Orbit with the cast so both the near float and the far splash stay in
      // frame on narrow screens. Ease off the right shoulder near the light.
      const wide=portrait? .45:1;
      const a=s.aim*(portrait?1:.82),c=Math.cos(a),sn=Math.sin(a);
      const side=(.64-.18*smooth(-a/.64))*wide*Math.min(scale,1.78);
      const back=2.52*scale;
      camera.position.set(base.x+c*side-sn*back,base.y-sn*side-c*back,base.z+1.97+.35*(scale-1));
      view.set(base.x+.29*c*wide+4.2*sn,base.y+4.2*c-.29*sn*wide,base.z+(portrait? .39:.18));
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
          const item=buildFish(T,s.fish.id);cache.set(s.fish.id,item);rig.add(item.root);
        }
        specimen=cache.get(s.fish.id);
        const showAt=land?smooth(age/1.03):won?1:release?1-smooth(age/.9):0;
        // Raise the catch clear of the edge and present it on the leader.
        pivot.set(portrait?-.144:-.11,.201,-1.54).applyQuaternion(camera.quaternion).add(camera.position);
        const size=clamp(s.fish.cm*.01,.36,portrait? .45:.74);
        if(fight){
          end.z+=.09+.14*Math.sin(7*t)+(s.surge? .33*Math.sin(Math.PI*clamp((s.next-age)/.94)):0);
          last.copy(end);
        }else if(land){
          end.lerpVectors(last,pivot,showAt);
          end.z+=.37*Math.sin(Math.PI*showAt);
        }else if(won){
          end.copy(pivot);
          end.z+=.022*Math.sin(3*t);
          last.copy(end);
        }else{
          end.lerpVectors(aim,last,showAt);end.z+=Math.sin(showAt*Math.PI)*.22;
        }
        specimen.root.visible=!release||age<.89;
        specimen.root.scale.setScalar(size);
        specimen.root.position.copy(end);
        specimen.root.rotation.set(.05*Math.cos(t*4),-.19-.56*showAt,Math.PI-a*showAt+(1-showAt)*(1.3+.37*Math.sin(t*4))+.12*Math.sin(t*2),'ZYX');
        specimen.animate(t,.38+.41*(1-showAt));
      }else if(specimen)specimen.root.visible=false;
      float.visible=!show&&!fight;
      float.position.copy(end);
      float.rotation.set(.12*Math.sin(t*2.1),.09*Math.sin(t*2.9)+dip,0);
      line.visible=!release;
      const slack=(wait||bite? .24:cast? .12:.039)*Math.min(1,tip.distanceTo(end)/3);
      for(let i=0;i<=24;i++){
        const u=i/24;
        pick.lerpVectors(tip,end,u);pick.z-=4*u*(1-u)*slack;
        points.attributes.position.setXYZ(i,pick.x,pick.y,pick.z);
      }
      points.attributes.position.needsUpdate=true;
      const preview=p==='power'||p==='ready';
      for(let i=0;i<wakes.length;i++){
        const ring=wakes[i],f=(t*(fight||bite?1.29:.69)+i/3)%1;
        ring.visible=fishing||preview||release;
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
    const game=createGame(),s=game.s;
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
            <div>攻击 <b id="fishAttack"></b><i></i>生命 <b id="fishHealth"></b></div>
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
          <button type="button" id="fishRelease" hidden>放生<kbd>R</kbd></button>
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
    const rod=new ctx.T.Box3(new ctx.T.Vector3(kit.x+.14,kit.y+.038,base.z+.38),new ctx.T.Vector3(kit.x+.64,kit.y+.56,base.z+2.37));
    let gear,exit=null,active=false,pointer=null,prevTime=null,heldKey=false;
    const paused=()=>ctx.isPaused()||document.hidden||document.body.classList.contains('chart-open');
    const ready=()=>s.phase==='ready';
    const canCollect=()=>s.phase==='caught'&&typeof ctx.fishDeck?.collect==='function';
    function primary(){
      if(!canCollect()){game.press();return;}
      if(!game.collect(ctx.fishDeck))return;
      const card=s.card;
      set(get('fishCardName'),card.name);
      set(get('fishRarity'),card.rarity);
      set(get('fishAttack'),String(card.attack));
      set(get('fishHealth'),String(card.health));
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
    function down(e){
      if(!active||paused()||pointer||heldKey||e.button!==0)return;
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
      if(e.repeat)return;
      if(key==='KeyF'||key==='Escape'){exit?.();return;}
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
    get('fishExit').onclick=()=>exit?.();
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
      const p=s.phase,forecast=5.2+14.6*s.power;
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
          heading='咬钩了！';caption='按下提竿，保持张力在绿色区间';label='立即提竿';level=1-s.age/s.window;break;
        case 'fight':
          heading=red?'张力过高':loose?'鱼线太松':s.surge?'鱼在挣扎':'遛鱼中';
          data='剩 '+s.dist.toFixed(1)+' m';
          caption='张力 '+Math.round(100*s.tension)+'%  ·  按住收线，松开卸力';
          label=red?'快松手':s.down?'收线中':'按住收线';level=s.tension;break;
        case 'land':case 'caught':
          heading=s.fish.name;data=s.fish.cm+' cm  ·  '+s.fish.kg.toFixed(2)+' kg';
          caption=p==='land'?'成功上钩':s.reason||(s.record?'本场最重！':'本场第 '+s.count+' 尾 · ')+
            (canCollect()?'收为鱼卡，前往风机对战':'放生后继续垂钓');
          label=p==='land'?'起鱼中':canCollect()?'收入背包':'放生再钓';break;
        case 'packed':
          heading='鱼卡已收入背包';data='共 '+s.card.count+' 张';
          caption=s.card.saved===false?'仅本次会话保存，可用于风机对战':'前往风机，使用背包里的鱼卡对战';
          label='继续钓鱼';break;
        case 'release':
          heading='放归大海';data='';caption=s.fish.name+' 游回了海里';label='放生中';break;
        case 'miss':
          heading='鱼儿跑了';data='';caption=s.reason;label='重新准备';break;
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
      if(!halted)game.tick(elapsed,steer);
      if(!halted&&canCollect()&&ctx.fishDeck.firstCatch)primary();
      const projection=gear.display(s,game.target(),camera,robot,pos);
      refresh(projection,halted,steer);
    }
    return {
      get active(){return active;},
      near(pos){return !active && pos.z>.78&&pos.z<1.24&&Math.hypot(pos.x-base.x,pos.y-base.y)<2.8;},
      hit(e,camera){
        const rect=e.target.getBoundingClientRect();
        ndc.set(2*(e.clientX-rect.left)/rect.width-1,1-2*(e.clientY-rect.top)/rect.height);
        ray.setFromCamera(ndc,camera);
        return ray.ray.intersectsBox(cooler)||ray.ray.intersectsBox(rod);
      },
      enter(onExit){
        enable(true);stop();game.reset();prevTime=null;
        active=true;exit=onExit;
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
