// +X faces the bow. Dimensions in metres. Rigid parts share one coloured
// geometry per moving joint and finish, including seams and equipment.
(function(root){
  'use strict';
  const modelURL=document.currentScript.src;
  root.createDeckCaptain = function(T){
    function joint(parent,x=0,y=0,z=0){
      const g=new T.Group(); if(parent) parent.add(g);
      g.position.set(x,y,z); return g;
    }
    // Unitree G1 29 DOF, rev 1.0. Z up, neutral soles at z = 0.
    // Locked actuator links share a rigid draw batch. See G1-LICENSE.txt.
    const rig=joint(), chassis=joint(rig), body=joint(chassis);
    const torso=joint(body,0,0,.837),head=joint(torso,0,0,.331);
    const helm=joint(chassis,.32,0,.945),wheel=joint(helm);
    const post=joint(chassis);
    rig.name='Captain';
    chassis.name='Unitree G1';
    chassis.visible=false;
    helm.rotation.y=-.24;
    const finish=[10,34].map((shininess,i)=>new T.MeshPhongMaterial({
      vertexColors:true,shininess,specular:[0x07090a,0x262b30][i],side:T.DoubleSide
    }));
    // One material on the original head batch. Paint the seam in link-local
    // coordinates so it never floats off the rim or adds a solid to the face.
    const graphite=finish[1].clone();
    graphite.shininess=58;
    graphite.specular.setHex(0x4c535e);
    graphite.customProgramCacheKey=()=>'g1-graphite-1';
    graphite.onBeforeCompile=shader=>{
      shader.vertexShader='varying vec3 vShellMm;\n'+shader.vertexShader.replace(
        '#include <begin_vertex>', '#include <begin_vertex>\n vShellMm=position*1000.;');
      shader.fragmentShader='varying vec3 vShellMm;\n'+shader.fragmentShader.replace(
        '#include <emissivemap_fragment>',`#include <emissivemap_fragment>
        vec3 pG1=vShellMm;
        float yy=abs(pG1.y);
        // Half-ellipse at the chin, blending into the rounded upper bezel.
        float lower=(length(vec2(yy/45.,min(0.,pG1.z-80.)/71.))-1.)*45.;
        vec2 top=vec2(yy-29.,pG1.z-94.);
        float upper=length(max(top,vec2(0.)))+min(0.,max(top.x,top.y))-16.;
        float seam=abs(max(lower,upper));
        float aa=clamp(fwidth(seam)*.55,.3,4.);
        float line=(1.-smoothstep(.55,1.9+aa,seam))*smoothstep(34.,42.,pG1.x);
        float sheen=pow(1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.),3.);
        totalEmissiveRadiance+=vec3(.032,.045,.064)*sheen+vec3(.002,.16,.67)*line/(1.+aa*.55);
      `);
    };
    const parts=new Map();
    function add(g,geo,col,f=0){
      const arr=geo.attributes.position, normal=geo.attributes.normal;
      const c=new T.Color(col);
      if(T.ColorManagement.legacyMode)c.convertSRGBToLinear();
      const cc=[];
      for(let i=0;i<arr.count;i++){
        const k=.84+.12*normal.getZ(i)+.04*normal.getX(i);
        cc.push(k*c.r,k*c.g,k*c.b);
      }
      geo.setAttribute('color',new T.Float32BufferAttribute(cc,3));
      if(!parts.has(g))parts.set(g,[[],[]]);parts.get(g)[f].push(geo);
    }
    // z, fore and transverse radii, optional centre, superellipse exponent.
    function loft(g,c,rows,f=0,n=20){
      const v=[],idx=[];
      for(const [z,rx,ry,x=0,y=0,shape=1] of rows){
        const start=v.length/3;
        for(let i=0;i<n;i++){
          const a=i*2*Math.PI/n, u=Math.cos(a),w=Math.sin(a);
          v.push(x+rx*Math.sign(u)*Math.abs(u)**shape,y+ry*Math.sign(w)*Math.abs(w)**shape,z);
          if(start){const j=start+i,k=start+(i+1)%n;idx.push(j-n,k-n,j,k-n,k,j);}
        }
      }
      const t=v.length/3-n;
      for(let i=1;i<n-1;i++)idx.push(0,i+1,i,t,t+i,t+i+1);
      const geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(v,3));
      geo.setIndex(idx);geo.computeVertexNormals();add(g,geo,c,f);
    }
    function oval(g,c,x,y,z,a,b,d,f=0,pitch=0){
      add(g,new T.SphereGeometry(1,16,10).scale(a,b,d).rotateY(pitch).translate(x,y,z),c,f);
    }
    function cord(g,c,r,pts,f=0){
      const path=new T.CatmullRomCurve3(pts.map(p=>new T.Vector3(...p)));
      add(g,new T.TubeGeometry(path,Math.max(4,pts.length*3),r,7),c,f);
    }
    const orange=0xff661c, vermilion=0xdf4110, tape=0xe4fcf9, web=0x1f3144, carbon=0x252932;
    const shell=0xafb5be, silver=0x8d939c, crown=0x272b35;
    // PFD is sewn around the 20 cm torso. Narrow shoulders free both servos.
    function jacket(){
      loft(torso,vermilion,[[.051,.012,.052,-.061],[.062,.024,.074,-.068],
        [.123,.029,.094,-.071],[.225,.034,.097,-.071],[.26,.035,.089,-.064],
        [.289,.031,.066,-.055],[.295,.02,.056,-.051]]);
      loft(torso,orange,[[.087,.023,.071,-.077],[.108,.03,.086,-.077],
        [.223,.032,.092,-.077],[.249,.037,.082,-.07],[.269,.038,.069,-.066]]);
      // Reinforced collar and grab loop on the back.
      cord(torso,orange,.023,[[0,-.084,.289],[-.048,-.067,.293],[-.07,0,.292],
        [-.048,.067,.293],[0,.084,.289]]);
      cord(torso,web,.0045,[[-.094,-.03,.252],[-.11,-.022,.269],[-.11,.022,.269],[-.094,.03,.252]]);
      for(const s of [-1,1]){
        const rows=[[.058,.017,.022,.074,.047],[.068,.03,.038,.077,.052],
          [.109,.036,.043,.082,.056],[.174,.039,.045,.088,.058],
          [.219,.035,.043,.081,.058],[.262,.031,.036,.065,.063],
          [.29,.033,.026,.04,.073],[.309,.04,.022,.008,.075],[.315,.022,.017,0,.074]];
        loft(torso,orange,rows.map(([z,a,b,x,y])=>[z,a,b,x,y*s,.78]));
        // Edge binding, waist side tapes, shoulder reflectors and pull tabs.
        cord(torso,vermilion,.0035,[[.094,s*.023,.064],[.107,s*.016,.12],[.108,s*.019,.208],
          [.081,s*.033,.263],[.043,s*.052,.302],[0,s*.056,.31]]);
        for(const z of [.086,.122]){
          cord(torso,web,.009,[[-.08,.071*s,z],[-.025,.103*s,z],[.023,.104*s,z],[.086,.085*s,z]]);
        }
        loft(torso,tape,[[.19,.038,.046,.086,.058*s,.74],[.218,.037,.044,.081,.058*s,.74]],1);
        loft(torso,tape,[[.226,.035,.043,.08,.059*s,.78],[.235,.034,.042,.076,.06*s,.78]],1);
        loft(torso,tape,[[.169,.011,.015,-.103,.05*s,.45],[.224,.01,.015,-.102,.05*s,.45]],1);
        cord(torso,web,.003,[[-.1,.05*s,.101],[-.105,.056*s,.157],[-.095,.073*s,.234]]);
      }
      for(const z of [.087,.146]){
        loft(torso,web,[[z-.009,.012,.07,.111,0,.32],[z+.009,.012,.07,.111,0,.32]]);
        loft(torso,silver,[[z-.011,.006,.019,.126,0,.31],[z+.011,.006,.019,.126,0,.31]],1);
        loft(torso,carbon,[[z-.007,.005,.012,.129,0,.32],[z+.007,.005,.012,.129,0,.32]]);
      }
      loft(torso,web,[[.071,.012,.069,-.095,0,.54],[.09,.013,.073,-.096,0,.54]]);
      cord(torso,0xffbe29,.004,[[.12,-.068,.139],[.127,-.069,.121],[.126,-.064,.114]]);
    }
    // Keep Unitree's open crown, neck and front rim. No visor insert or rear shell.
    function leg(s){
      const hip=joint(body,0,s*.06445,.6903),knee=joint(hip,0,s*.05415,-.3366);
      const foot=joint(knee,0,0,-.30);
      hip.userData={knee,foot};return hip;
    }
    function arm(s){
      const pivot=joint(torso,0,s*.1406,.245);
      const fore=joint(pivot,.0158,s*.0062,-.1838);
      return {pivot,fore,side:s,axis:fore.position.clone().normalize(),
        hand:new T.Vector3(.295,-.026*s,-.01).normalize()};
    }
    const legL=leg(1),legR=leg(-1),armL=arm(1),armR=arm(-1);
    const rib=carbon,black=web;
    // 20 source links in neutral pose. G1V1 packs vertex/triangle counts,
    // XYZ in 50 micron units, then an indexed triangle list (little endian).
    function install(buffer){
      const words=new Uint16Array(buffer), xyz=new Int16Array(buffer);
      if(words[0]!==0x3147 || words[1]!==0x3156)throw Error('Unknown G1 mesh version');
      let k=2;
      function link(g,c,s=1,grip=false){
        const n=words[k++]*3,m=words[k++]*3,offset=new T.Vector3();
        for(let p=g;p!==body;p=p.parent)offset.add(p.position);
        const v=new Float32Array(n);
        for(let i=0;i<n;i+=3){
          v[i]=xyz[k++]*.00005-offset.x;
          v[i+1]=s*xyz[k++]*.00005-offset.y;
          v[i+2]=xyz[k++]*.00005-offset.z;
          // Give the stock open fingers a relaxed curl around the helm.
          if(grip && v[i]>.295){
            const a=(v[i]-.295)/.028;
            const r=.028+s*v[i+1];
            v[i]=.295+r*Math.sin(a);
            v[i+1]=s*(r*Math.cos(a)-.028);
          }
        }
        const idx=words.slice(k,k+m);k+=m;
        if(s<0)for(let j=0;j<m;j+=3){const a=idx[j];idx[j]=idx[j+1];idx[j+1]=a;}
        const geo=new T.BufferGeometry();
        geo.setAttribute('position',new T.BufferAttribute(v,3));
        geo.setIndex(new T.BufferAttribute(idx,1));geo.computeVertexNormals();
        add(g,geo,c,1);
        // The knee drive is the round end of the thigh link in the G1 export.
        if(g===legL || g===legR){
          const color=geo.attributes.color;
          for(let j=0;j<n;j+=3){
            const lateral=Math.abs(v[j+1]-s*.05415);
            if(lateral>.028 && Math.hypot(v[j],v[j+2]+.3366)<.047){
              color.setXYZ(j/3,.017,.02,.027);
            }
          }
        }
      }
      // Joint translations below the pelvis are constant, even if loading starts mid-stride.
      link(body,carbon);link(body,shell);
      const hips=k;
      for(const [h,s] of [[legL,1],[legR,-1]]){
        k=hips;link(h,carbon,s);link(h,silver,s);link(h,shell,s);
        link(h.userData.knee,shell,s);link(h.userData.foot,silver,s);link(h.userData.foot,carbon,s);
      }
      link(body,carbon);link(body,silver);link(torso,shell);link(head,crown);
      const arms=k;
      for(const {pivot,fore,side:s} of [armL,armR]){
        k=arms;link(pivot,silver,s);link(pivot,shell,s);link(pivot,shell,s);
        link(fore,silver,s);link(fore,shell,s);link(fore,carbon,s);link(fore,silver,s);link(fore,carbon,s,true);
      }
      if(k!==words.length)throw Error('Invalid G1 mesh length');
      jacket();
      add(wheel,new T.TorusGeometry(.14,.011,10,44).rotateY(Math.PI/2),rib,1);
      for(let i=0;i<3;i++){
        const a=i*Math.PI*2/3;cord(wheel,silver,.009,[[0,0,0],[0,.132*Math.sin(a),.132*Math.cos(a)]],1);
      }
      oval(wheel,black,0,0,0,.031,.039,.039,1);
      // The tilted spindle and the deck-mounted steering pedestal are separate.
      cord(helm,black,.022,[[0,0,0],[.106,0,0]],1);
      loft(helm,silver,[[-.055,.042,.044,.094],[-.03,.046,.051,.093],
        [.033,.045,.051,.094],[.055,.037,.041,.088]],1);
      loft(post,web,[[-.007,.087,.08],[.013,.087,.08],[.025,.069,.066],
        [.097,.042,.041],[.78,.033,.035],[.911,.043,.045],[.947,.04,.04]],1);
      loft(post,silver,[[.034,.058,.054],[.078,.047,.046],[.17,.044,.043],
        [.176,.041,.042]],1);
      loft(post,silver,[[.845,.041,.042],[.863,.043,.043]],1);
      for(const [g,bins] of parts)bins.forEach((bin,f)=>{
        if(!bin.length)return;
        const attributes={position:[],normal:[],color:[]},index=[];
        for(const geo of bin){
          const base=attributes.position.length/3;
          for(const key in attributes)attributes[key].push(...geo.attributes[key].array);
          for(const j of geo.index.array)index.push(base+j);
        }
        const geo=new T.BufferGeometry();
        for(const key in attributes)geo.setAttribute(key,new T.Float32BufferAttribute(attributes[key],3));
        geo.setIndex(index);const m=new T.Mesh(geo,g===head ? graphite : finish[f]);m.receiveShadow=true;g.add(m);
      });
      parts.clear();
      chassis.visible=true;
    }
    const ready=fetch(new URL('g1-captain.bin',modelURL)).then(r=>{
      if(!r.ok)throw Error('G1 mesh HTTP '+r.status);
      return r.arrayBuffer();
    }).then(install).catch(error=>console.error('G1 captain',error));
    const wrist=new T.Vector3(),elbow=new T.Vector3(),upper=new T.Vector3();
    const inv=new T.Quaternion(),bend=new T.Vector3();
    const bicep=armL.fore.position.length(), reach=Math.hypot(.295,.026,.01);
    function grasp(a){
      const s=a.side;
      wrist.set(0,.135*s,.038).applyQuaternion(wheel.quaternion).applyQuaternion(helm.quaternion).add(helm.position);
      reachFor(a);
    }
    function reachFor(a){
      const s=a.side;
      wrist.sub(body.position).sub(torso.position)
        .applyQuaternion(inv.copy(torso.quaternion).invert()).sub(a.pivot.position);
      const d=T.MathUtils.clamp(wrist.length(),reach-bicep+.001,reach+bicep-.001);
      const along=(bicep*bicep-reach*reach+d*d)/(2*d);
      upper.copy(wrist).normalize();
      bend.set(-.13,s*.55,-1);bend.addScaledVector(upper,-upper.dot(bend)).normalize();
      elbow.copy(upper).multiplyScalar(along).addScaledVector(bend,Math.sqrt(Math.max(0,bicep*bicep-along*along)));
      a.pivot.quaternion.setFromUnitVectors(a.axis,elbow.normalize());
      wrist.addScaledVector(elbow,-bicep).normalize().applyQuaternion(inv.copy(a.pivot.quaternion).invert());
      a.fore.quaternion.setFromUnitVectors(a.hand,wrist);
    }
    const limbs=[[armL,legL],[armR,legR]];
    const joints=[body,torso,head,armL.pivot,armL.fore,armR.pivot,armR.fore];
    for(const [,leg] of limbs)joints.push(leg,leg.userData.knee,leg.userData.foot);
    const bind=joints.map(j=>j.position.clone());
    const source=joints.map(()=>new T.Quaternion()),origin=new T.Vector3();
    let last='',blend=0,span=0,landing=0,impact=0;
    // A map jump or dismount is discontinuous. Discard the previous IK solution,
    // including all Euler axes introduced by a deep knee bend on the ladder.
    function resetPose(){
      last='';blend=span=landing=impact=0;
      for(let i=0;i<joints.length;i++){
        joints[i].rotation.set(0,0,0);
        joints[i].position.copy(bind[i]);
      }
      helm.visible=post.visible=false;
      rig.scale.setScalar(1);
      wheel.rotation.x=0;
    }
    function transition(next,dt){
      if(dt==null){last='';span=landing=impact=0;return;}
      if(next!==last){
        if(next==='walk'&&last==='jump')landing=.24;
        else landing=0;
        span=!last ? 0 : (next==='swim'||last==='swim') ? .30 : next==='walk' ? .112 : .09;
        if(span){
          for(let i=0;i<joints.length;i++)source[i].copy(joints[i].quaternion);
          // Swimmers are anchored at the collar; everyone else at the soles.
          origin.copy(body.position);
          origin.z+=Number(last==='swim')-Number(next==='swim');
        }
        blend=0;last=next;
      }
      blend+=dt;
    }
    function finishPose(){
      if(blend>=span)return;
      const a=1-T.MathUtils.smoothstep(blend,0,span);
      for(let i=0;i<joints.length;i++)joints[i].quaternion.slerp(source[i],a);
      body.position.lerp(origin,a);
    }
    // The ankle keeps the foot level, and the lower sole determines pelvis height.
    function stride(h,pitch,knee,lift=0){
      h.rotation.set(0,pitch,0);
      h.userData.knee.rotation.set(0,knee,0);
      h.userData.foot.rotation.set(0,-pitch-knee-lift,0);
      return .3366*(Math.cos(pitch)-1)+.30*(Math.cos(pitch+knee)-1);
    }
    const strokeAxis=new T.Vector3();
    function swim(t,phase,speed,immersed=0,diveRate=0,dt,clearance=2){
      transition('swim',dt);
      const u=Math.min(1,speed/1.65),slope=Math.tanh(.8*diveRate);
      const f=Math.cos(phase),sweep=Math.sin(phase);
      const effort=Math.max(u,immersed*(.42+.45*Math.abs(slope)));
      // Stand up progressively over a shoaling bed, before changing to walking.
      const free=Math.max(immersed,T.MathUtils.smoothstep(clearance,1,1.43));
      const tilt=free*(.36+.72*u+.04*f+immersed*(.88-.57*u+.44*slope));
      const centre=1.023-free*(.065+.017*Math.sin(phase*2));
      helm.visible=post.visible=false;
      body.rotation.set(0,tilt,0);
      body.position.set(-centre*Math.sin(tilt),0,-centre*Math.cos(tilt)+.022);
      torso.rotation.set(.044*effort*sweep,.035,.08*effort*sweep);
      head.rotation.set(0,-tilt*.84+.43*immersed*slope,.075*Math.sin(.91*t));
      for(const [a,h] of limbs){
        const s=a.side;
        // Kick from the hip, letting knee and ankle follow a little later.
        const kick=phase*2+(s<0?Math.PI:0), power=.25+.75*effort;
        const knee=.09+free*(.25-.09*effort+.20*power*Math.sin(kick-.7));
        stride(h,-.045+free*(-.125+.28*power*Math.sin(kick)),knee,-free*(.51+.15*Math.sin(kick-1.1)));
        // Scull at rest. Moving forward, reach, pull wide, then recover with bent elbows.
        const pull=.5-.5*f;
        strokeAxis.set(.23+.26*effort*sweep,s*(.81-.38*effort*f+.10*sweep),
          .04+.14*f+effort*(.79*f-.16)).normalize();
        a.pivot.quaternion.setFromUnitVectors(a.axis,strokeAxis);
        strokeAxis.set(.74-.48*effort+.18*pull,s*(.19+.25*sweep-.42*pull),
          .03+.11*f+effort*(.35+.61*Math.cos(phase-.38)))
          .normalize().applyQuaternion(inv.copy(a.pivot.quaternion).invert());
        a.fore.quaternion.setFromUnitVectors(a.hand,strokeAxis);
      }
      finishPose();
    }
    const steps=limbs.map(()=>({x:0,lift:0,toe:0}));
    // Measure the blended sole in chassis space, without traversing the G1 mesh.
    const contact=new T.Vector3();
    function soleZ(h){
      const {knee,foot}=h.userData;
      contact.set(0,0,-.0529).applyQuaternion(foot.quaternion).add(foot.position)
        .applyQuaternion(knee.quaternion).add(knee.position).applyQuaternion(h.quaternion).add(h.position)
        .applyQuaternion(body.quaternion);
      return contact.z+body.position.z;
    }
    function walk(t,phase,speed,turn,dt){
      transition('walk',dt);
      const u=Math.min(1,speed/2.15),run=T.MathUtils.clamp((speed-2.15)/2.25,0,1);
      const step=Math.sin(phase),idle=1-u;
      if(landing)landing=Math.max(0,landing-dt);
      const absorb=landing?impact*Math.sin(Math.PI*landing/.24):0;
      helm.visible=post.visible=false;
      body.rotation.set(0,0,0);
      torso.rotation.set(-.095*turn*u+.023*u*Math.cos(phase),.06*u+.11*run+.10*absorb+.009*Math.sin(1.98*t),-.116*step*u);
      head.rotation.set(.014*Math.sin(t),.02+.018*Math.sin(1.8*t)-.085*run,.19*idle*Math.sin(.65*t)+.066*step*u);
      // In the support phase the foot moves back exactly as far as the root
      // advances. Solve the two links from the sole instead of swinging rods.
      const cycle=2*Math.PI,stance=.50-.17*run;
      const half=.5*stance*cycle*u/(4.6-1.6*run);
      const beat=(phase/cycle+.25)%1;
      const q=beat%.5;
      // Leave reserve travel on BOTH knees, including late swing. Otherwise
      // the forward foot can drive the knee into extension and back in a frame.
      let bend=0;
      const aerial=q>stance ? .046*run*Math.sin(Math.PI*(q-stance)/(.5-stance)):0;
      for(let i=0;i<2;i++){
        const ph=(beat+i*.5)%1;
        const v=Math.max(0,(ph-stance)/(1-stance)),arc=Math.sin(Math.PI*v);
        const x=ph<stance?half*(1-2*ph/stance):half*(2*v*v*(3-2*v)-1);
        const lift=(.108+.122*run)*u*arc*arc*(1+.36*Math.cos(Math.PI*v));
        const foot=steps[i];
        foot.x=x;foot.lift=lift;foot.toe=-(.16+.22*run)*u*arc*arc;
        bend=Math.max(bend,.6366-Math.sqrt(.6366**2-x*x)-lift);
      }
      const drop=.002+.014*u*u+.044*absorb+bend;
      body.position.set(0,.022*u*Math.cos(phase),aerial-drop);
      for(let i=0;i<2;i++){
        const [a,h]=limbs[i],s=a.side,{x,lift,toe}=steps[i];
        const dz=.6366-drop-lift,L=.3366,R=.30;
        const k=Math.acos(T.MathUtils.clamp((x*x+dz*dz-L*L-R*R)/(2*L*R),-1,1));
        const hip=-Math.atan2(x,dz)-Math.atan2(R*Math.sin(k),L+R*Math.cos(k));
        stride(h,hip,k,toe);
        a.pivot.rotation.set(.13*s,.12-(.40+.18*run)*step*s*u,-.03*s);
        a.fore.rotation.set(0,1.23-.28*u-.52*run+.09*s*u*Math.cos(phase),0);
      }
      finishPose();
      if(blend<span)body.position.z-=Math.min(soleZ(legL),soleZ(legR));
    }
    function jump(velocity,dt){
      transition('jump',dt);
      const rise=T.MathUtils.clamp(velocity/4,-1,1),tuck=1-rise*rise;
      impact=Math.max(.4,-rise);
      helm.visible=post.visible=false;
      body.rotation.set(0,0,0);
      body.position.set(0,0,0);
      torso.rotation.set(0,.09+.09*tuck,0);
      head.rotation.set(0,-.08*rise,0);
      for(const [arm,leg] of limbs){
        const s=arm.side,knee=.28+.68*tuck+.18*s*tuck;
        stride(leg,-knee*.58+.16*s*tuck,knee,-.21*Math.max(0,rise));
        arm.pivot.rotation.set(s*(.22+.44*tuck),-.16-.36*rise+.19*s*tuck,0);
        arm.fore.rotation.set(0,.90-.22*rise,0);
      }
      finishPose();
    }
    function steer(t,angle,roll,pitch,standing,atCrane=false,consoleTilt=null){
      body.rotation.y=0;
      const crouch=standing?0:1;
      const knee=.17+1.42*crouch;
      const z=stride(legL,-.5*knee,knee);
      stride(legR,-.5*knee,knee);
      body.position.set(-.021*crouch,0,z);
      torso.rotation.set(-roll*.44,.061+.095*crouch-.27*pitch,.18*angle);
      head.rotation.set(0,-.06-.08*crouch,angle*.54+.052*Math.sin(.91*t));
      // At the pier the hands reach the two levers on the fixed console.
      helm.visible=post.visible=!atCrane;
      // Use the cabin's physical hub for the arms, independent of knee bend.
      helm.rotation.y=consoleTilt ?? -.24;
      if(consoleTilt!==null)helm.position.set(.32,0,.941);
      else helm.position.set(atCrane ? .40 : .32-.017*crouch,0,(atCrane ? .795 : .943)+z);
      post.position.x=helm.position.x+.091;
      post.scale.z=helm.position.z/.943;
      wheel.rotation.x=angle*1.96;
      grasp(armL);grasp(armR);
    }
    // On the open dayboat the starboard hand follows the actual hinged tiller.
    // The two survey vehicles have no helm. Brace both hands on bent knees.
    function ride(t,angle,roll,pitch,key){
      const sail=key==='sailboat',knee=sail?1.92:2.21;
      helm.visible=post.visible=false;
      body.rotation.y=0;
      const z=stride(legL,-.50*knee,knee);
      stride(legR,-.50*knee,knee);
      body.position.set(-.011,0,z);
      torso.rotation.set(-roll*.38,.28-.25*pitch,sail?-.24:.055*angle);
      head.rotation.set(0,-.24,.46*angle+.08*Math.sin(.87*t));
      wrist.set(.235,.15,.511);
      reachFor(armL);
      if(sail){
        const c=Math.cos(angle),s=Math.sin(angle);
        wrist.set(1.03*c+.35*s-.654,.35*c-1.03*s-.362,.524);
      }else wrist.set(.235,-.15,.511);
      reachFor(armR);
    }
    // Solve in the same local space as the rod, including the reel's rotation.
    // A small shift of weight keeps both hands within reach through the cast.
    function angling(t,pitch,load,wind,yaw=0,rise=0){
      helm.visible=post.visible=false;
      body.rotation.y=0;
      // Fold at the hips over the 365 mm sling. As the knees straighten,
      // move the pelvis over the planted ankles, keeping both soles level.
      const lean=Math.sin(Math.PI*rise),hip=-1.382+1.337*rise;
      const shin=.118-.073*rise+.24*lean,knee=shin-hip;
      const drop=stride(legL,hip,knee);
      stride(legR,hip,knee);
      const shift=.3366*(Math.sin(hip)+Math.sin(1.382))+.30*(Math.sin(shin)-Math.sin(.118));
      body.position.set(.028+shift,0,0);
      torso.rotation.set(-.028-.10*yaw,.165-.041*load+.012*Math.sin(t*1.5)+.24*lean-.14*rise,yaw-.065);
      head.rotation.set(.02,.041-.28*pitch-.15*lean,.04+.034*Math.sin(t));
      const c=Math.cos(pitch),s=Math.sin(pitch);
      const u=Math.cos(yaw),v=Math.sin(yaw),right=.347+.054*c;
      wrist.set(shift+right*u+.061*v,right*v-.061*u,.943+.054*s);
      if(rise)wrist.lerp(upper.set(shift+.078,-.205,.627),rise);
      reachFor(armR);
      const x=.002+.058*Math.sin(wind),h=-.108+.058*Math.cos(wind);
      const left=.347+c*x-s*h;
      wrist.set(shift+left*u-.104*v,left*v+.104*u,.943+s*x+c*h);
      if(rise)wrist.lerp(upper.set(shift+.078,.205,.627),rise);
      reachFor(armL);
      // The rod and G1 share this vertical translation in the pier scene.
      return drop;
    }
    return {root:rig,body,legL,legR,torso,armL,armR,head,helm,post,wheel,resetPose,walk,swim,jump,steer,ride,angling,ready};
  };
})(window);
