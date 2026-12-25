// Five metre coastal daysailer. ENU body axes, +X bow, Y port, Z up.
// All geometry in metres. Wind & rudder animate the rig only, never the solver.
(function (global) {
  'use strict';
  global.createDaysailer = function (T, env, sky) {
    const group = new T.Group(), boom = new T.Group(), blade = new T.Group(), cover = new T.Group();
    group.name = 'Sirocco 05';
    group.add(boom, blade); boom.add(cover);
    const {sin, cos, PI, abs, pow} = Math;
    const tau = 2*PI, mix = (a,b,u) => a+(b-a)*u;
    const V=(...a)=>new T.Vector3(...a);
    const white=0xf1f2ea, warm=0xdce2df, carbon=0x26333b, rubber=0x111d24, ink=0x0c2e43;
    const teak=0xb57c49, steel=0x9facb4, edge=0xf0bc71, ocean=0x137b87, glass=0x103449;
    const paint=(shininess,specular)=>new T.MeshPhongMaterial({vertexColors:true,side:T.DoubleSide,shininess,specular});
    const gel=paint(53,0x252829), hardware=paint(86,0x92999a), matte=paint(12,0x0b0c0d), panes=paint(90,0x585f63);
    if(env) env.submerged(gel);
    for (const mat of [panes,hardware]) {
      if(!sky) break;
      mat.customProgramCacheKey=()=>mat===panes?'daysailer.glass':'daysailer.alloy';
      mat.onBeforeCompile=sh=>{
        sh.uniforms.horizon={value:sky};
        sh.fragmentShader='uniform sampler2D horizon;\n'+sh.fragmentShader.replace('#include <output_fragment>',`
          vec3 look=normalize(vViewPosition);
          vec3 r=inverseTransformDirection(reflect(-look,normal),viewMatrix);
          vec3 dome=texture2D(horizon,vec2(atan(r.y,r.x)*.159155+.22,.50+asin(abs(r.z))*.31831)).rgb;
          dome=mix(vec3(.021,.10,.137),dome,smoothstep(-.09,.10,r.z));
          float fr=pow(1.-abs(clamp(dot(look,normal),-1.,1.)),3.);
          outgoingLight=outgoingLight*.70+dome*(${mat===panes?'.12':'.25'}+.46*fr);
          #include <output_fragment>`);
      };
    }
    const batches=new Map(), colors=new Map();
    let parent=group;
    function finish(g,c,mat=gel){
      if(!batches.has(parent)) batches.set(parent,new Map());
      const map=batches.get(parent);
      if(!map.has(mat))map.set(mat,{p:[],n:[],c:[],i:[]});
      const b=map.get(mat), start=b.p.length/3;
      if(!g.attributes.normal)g.computeVertexNormals();
      if(!colors.has(c))colors.set(c,new T.Color(c).convertSRGBToLinear());
      const col=colors.get(c);
      const {position:p,normal:n}=g.attributes;
      for(let i=0;i<p.count;i++){
        b.p.push(p.getX(i),p.getY(i),p.getZ(i));b.n.push(n.getX(i),n.getY(i),n.getZ(i));
        b.c.push(col.r,col.g,col.b);
      }
      for(const j of g.index.array)b.i.push(start+j);
    }
    // Indexed strips, including a shared seam on closed curves.
    function patch(m,n,fn,wrap=false) {
      const p=[],idx=[], stride=wrap?m:m+1;
      for(let j=0;j<=n;j++)for(let i=0;i<stride;i++){
        p.push(...fn(i/m,j/n,i,j));
        if(j<n && i<m){
          const a=stride*j+i,b=stride*j+(i+1)%stride;
          idx.push(a,b,a+stride,b,b+stride,a+stride);
        }
      }
      const g=new T.BufferGeometry();
      g.setAttribute('position',new T.Float32BufferAttribute(p,3));g.setIndex(idx);
      return g;
    }
    function skin(m,n,fn,c,mat,wrap){finish(patch(m,n,fn,wrap),c,mat)}
    function line(a,b,r,c=steel,mat=hardware,r2=r,n=10){
      const dir=V(...b).sub(V(...a)),mid=V(...a).lerp(V(...b),.5);
      const g=new T.CylinderGeometry(r2,r,dir.length(),n);
      g.applyQuaternion(new T.Quaternion().setFromUnitVectors(V(0,1,0),dir.normalize()));
      finish(g.translate(...mid.toArray()),c,mat);
    }
    function cord(pts,r,c=steel,mat=hardware,res=18){
      const curve=new T.CatmullRomCurve3(pts.map(p=>V(...p)));
      finish(new T.TubeGeometry(curve,res,r,7,false),c,mat);
    }
    function bead(p,r,c,mat=hardware){
      finish(new T.SphereGeometry(1,16,10).scale(...r).translate(...p),c,mat);
    }
    const soft=(x,k)=>Math.sign(x)*pow(abs(x),k);
    // Moulded panels with a continuous radiused lip.
    function pad(x,y,z,l,w,h,c,mat=gel){
      const rim=[[.97,0],[1,.15],[1,.7],[.98,.92],[.94,1],[.001,1]];
      skin(32,5,(u,v,i,j)=>[x+l*.5*soft(cos(tau*u),.24)*rim[j][0],
        y+w*.5*soft(sin(tau*u),.24)*rim[j][0],z+h*rim[j][1]],c,mat,true);
    }
    // Fair sheer, flared bow, rounded bilges and rocker share the same stations.
    const half=x=>.8*(1-.70*pow((x+.61)/3.11,2)-.29*pow((x+.61)/3.11,4));
    const sheer=x=>.418+.016*pow(x+.45,2);
    function hull(x,a,s,gap=0){
      const f=(x+2.5)/5, keel=-.235+.16*pow(x/2.5,2)+.13*pow(f,12);
      const z=mix(keel,sheer(x),1-cos(a*PI*.5));
      const w=half(x)*sin(a*PI*.5)*(1-.04*(1-a));
      return [x+(.095-.29*pow(f,5))*pow(1-a,1.65),s*(w+gap),z];
    }
    const side=[0,.481,.511,.522,.547,.884,.898,.954,.978,1];
    const col=[0x88392f,ink,edge,white,0x103a50,edge,ink,rubber,white];
    for(const s of [-1,1]){
      for(let i=0;i<side.length-1;i++){
        skin(66,Math.max(1,Math.ceil(22*(side[i+1]-side[i]))),(u,v)=>hull(5*u-2.5,mix(side[i],side[i+1],v),s),col[i]);
      }
      for(const x of [-2.5,2.5]){
        skin(1,36,(u,a)=>{const p=hull(x,a,s);p[1]*=u;return p;},ink);
      }
    }
    // A true cockpit recess, rolled coaming, teak bench tops and companionway.
    const pitX=-1.53, pitL=.79, pitW=.257;
    const deckZ=(x,y)=>sheer(x)+.023*(1-(y/half(x))**2);
    for(const s of [-1,1]){
      for(const [a,b,hole] of [[-2.5,pitX-pitL,0],[pitX-pitL,pitX+pitL,pitW],[pitX+pitL,2.5,0]]){
        skin(32,8,(u,v)=>{const x=mix(a,b,u),y=s*mix(hole,half(x),v);return [x,y,deckZ(x,y)];},white);
      }
      const wall=[[-.019,.176],[-.012,.194],[0,.24],[0,.423],[.009,.443],[.025,.447],[.055,.447]];
      skin(32,wall.length-1,(u,v,i,j)=>{
        const x=pitX+pitL*(2*u-1),[d,h]=wall[j];return [x,s*(pitW+d),h+.022*(x+1.15)**2*v];
      },warm);
      for(const x of [pitX-pitL,pitX+pitL])skin(2,1,(u,v)=>[x,s*pitW*u,mix(.16,deckZ(x,pitW*u),v)],warm);
      // Run the timber along the deck, with caulk, margin plank and satin rub rail.
      const plank=(x,y,z)=>[x,s*y,z];
      for(let k=0;k<5;k++){
        const y=.282+k*.057, x0=-2.29+k*k*.0045;
        skin(36,3,(u,v)=>{
          const x=mix(x0,-.734,u), w=y+.054*v;
          return plank(x,w,deckZ(x,w)+.012);
        },[teak,0xc28e59,0xb77c49,0xc28b56,0xbd8653][k],matte);
      }
      const path=f=>Array.from({length:21},(_,i)=>{const x=mix(-2.31,2.42,i/20);return plank(x,half(x)*f,sheer(x)+.006);});
      cord(path(.984),.0115,teak,matte,52);
      cord(path(.998),.0052,steel,hardware,52);
    }
    pad(pitX,0,.141,1.62,.53,.036,0x586264,matte);
    for(let i=-3;i<=3;i++)pad(pitX,i*.066,.175,1.55,.061,.012,teak,matte);

    // Paired coamings and sheet leads, through-bolted to the seating surfaces.
    for(const s of [-1,1]){
      const at=(x,w,h)=>[x,w*s,deckZ(x,w*s)+h];
      for(const x of [-2.08,-1.22]){
        pad(x,.54*s,deckZ(x,.54*s)+.016,.116,.052,.009,carbon,matte);
        line(at(x-.042,.54,.026),at(x+.042,.54,.026),.007);
        for(const d of [-1,1])bead(at(x+d*.042,.54,.027),[.008,.009,.008],steel,hardware);
      }
      cord([at(-.837,.607,.114),at(-.992,.548,.036),at(-1.225,.539,.038),at(-1.53,.515,.024)],.005,0xe6c79e,matte);
      const rope=[];
      for(let n=0;n<=80;n++){
        const a=n*.302,r=.039+.00067*n;
        rope.push(at(-1.622+r*1.68*cos(a),.439+r*sin(a),.023));
      }
      cord(rope,.0048,0xd1aa72,matte,80);
    }
    // Low integral coachroof. Flush curved portlights follow the mould exactly.
    function cabin(x,t,s,off=0){
      const f=(x+.74)/2.2, w=.496*(1-.38*f*f), h=.336*(1-.48*f-.49*pow(f,4));
      return [x,s*(w*(1.03-.22*t-.81*pow(t,7))+off),sheer(x)+.004+h*(1-(1-t)**2)];
    }
    for(const s of [-1,1]){
      skin(54,24,(u,t)=>cabin(-.74+2.2*u,t,s),white);
      skin(48,2,(u,f)=>{const p=cabin(-.74,u,s);p[1]*=f;return p;},warm);
      for(const [x,l] of [[-.395,.262],[.193,.274],[.757,.226]]){
        for(const [d,r,c,m] of [[.002,1.04,steel,hardware],[.005,1,carbon,matte],[.007,.904,glass,panes]]){
          skin(44,7,(u,v)=>{
            const a=soft(cos(tau*u),.41)*r*v, b=soft(sin(tau*u),.41)*r*v;
            return cabin(x+a*l-.039*b,.306+.145*b,s,d);
          },c,m,true);
        }
      }
      const grab=[-.50,-.452,-.28,.21,.62,.753,.80].map((x,i)=>{
        const p=cabin(x,.879,s);p[2]+=i===0||i===6?.006:.05;return p;
      });
      cord(grab,.013,teak,matte,26);
      for(const i of [1,3,5])line(cabin(grab[i][0],.879,s),grab[i],.012);
    }
    // Sliding companionway, port frames, mast shoe and forehatch.
    pad(-.31,0,.728,.79,.52,.033,carbon);
    pad(-.31,0,.752,.765,.503,.035,warm);
    pad(-.32,0,.779,.704,.447,.022,teak,matte);
    for(let k=-2;k<=2;k++)line([-.647,.077*k,.801],[.0,.077*k,.801],.0019,carbon,matte);
    for(let k=0;k<4;k++)line([-.752,-.207,.28+.113*k],[-.752,.207,.28+.113*k],.055,teak,matte,.055,16);
    for(const s of [-1,1])line([-.783,s*.211,.183],[-.783,s*.211,.743],.019,carbon);
    line([-.806,0,.58],[-.824,0,.58],.03);
    for(const [z,l,c,m] of [[.685,.446,carbon,matte],[.711,.424,steel,hardware],[.718,.383,glass,panes]])
      pad(.816,0,z,l,l*.94,.024,c,m);
    for(const s of [-1,1]){
      for(const x of [-2.16,1.84]){
        const y=half(x)*.8*s, z=deckZ(x,y);
        pad(x,y,z,.14,.046,.014,steel,hardware);
        for(const d of [-1,1])line([x+d*.036,y,z],[x+d*.05,y,z+.038],.011);
        line([x-.095,y,z+.04],[x+.095,y,z+.04],.011);
      }
      const y=s*.62;
      for(const [h,r,r2,c] of [[0,.061,.06,steel],[.016,.055,.039,carbon],[.080,.039,.05,carbon],[.104,.053,.05,steel],[.115,.025,.025,rubber]])
        line([-.846,y,.426+h],[-.846,y,.426+h+(h===.016?.068:.019)],r,c,c===steel?hardware:matte,r2,22);
      const path=[];
      for(let i=0;i<=48;i++)path.push([-.846+.047*cos(i*.406),y+.047*sin(i*.406),.465+i*.00074]);
      cord(path,.005,0xe4d4b6,matte,62);
      // Forward pulpit and aft pushpits, through-bolted sockets.
      const rail=(x,f,h)=>[x,s*f*half(x),sheer(x)+h];
      for(const x of [-2.31,-1.38,-.25,1.22,1.87,2.33]){
        const h=x>1.7?.377:.313;
        line(rail(x,.924,-.005),rail(x,.935,h),.0108);
        line(rail(x,.924,0),rail(x,.924,.024),.027);
      }
      cord([rail(-2.42,.15,.335),rail(-2.39,.77,.33),rail(-2.3,.935,.313),rail(-1.38,.935,.313),rail(-1.24,.919,.013)],.011);
      cord([rail(1.65,.916,.013),rail(1.87,.935,.377),rail(2.33,.935,.377),[2.423,0,.963]],.011);
      cord([-1.38,-.25,1.22,1.87].map(x=>rail(x,.935,x>1.7?.377:.313)),.0037,steel,hardware,30);
      bead(rail(2.265,.97,.361),[.038,.023,.024],s>0?0xc7291f:0x0f9969,gel);
    }

    function foil(x,z,depth,root,tip,rake,c){
      skin(36,9,(u,v)=>{
        const a=cos(tau*u), chord=mix(root,tip,v);
        return [x+.5*chord*a-rake*v, .07*chord*sin(tau*u)*(1+.48*a),z-depth*v];
      },c,gel,true);
    }
    foil(-.035,-.135,.752,.76,.40,.131,0x983828);
    bead([-.169,0,-.883],[.498,.094,.095],0x802e21,gel);
    blade.position.x=-2.3;
    parent=blade;
    foil(-.012,.04,.632,.273,.133,.07,carbon);
    line([0,0,-.06],[0,0,.585],.021);
    line([0,0,.457],[0,0,.5],.055);
    cord([[0,0,.59],[.084,0,.617],[.46,0,.681],[.85,0,.65],[1.106,0,.653]],.021,teak,matte);
    line([.925,0,.65],[1.134,0,.656],.022,carbon,matte);
    // Articulated tiller extension reaches the weather seat.
    bead([1.043,0,.672],[.028,.031,.024],steel,hardware);
    line([1.043,0,.681],[1.033,.346,.966],.011,steel);
    line([1.033,.273,.904],[1.03,.398,1.011],.018,carbon,matte);

    parent=group;
    // Fractional sloop. The jib luff follows the forestay. Sheet leads and
    // shrouds are anchored to deck fittings, independent of boom rotation.
    const mastX=z=>.283-.019*(z-.74), az=1.604, ax=mastX(az);
    const tack=[2.323,0,.694], head=[mastX(5.79),0,5.79];
    pad(.282,0,.69,.189,.173,.069,steel,hardware);
    line([.284,0,.733],[mastX(6.41),0,6.41],.046,carbon,matte,.024,22);
    line([2.323,0,.53],tack,.03,carbon);
    line([2.323,0,.606],[2.323,0,.67],.052,steel);
    line(tack,head,.005,steel);
    for(const z of [.817,1.044,az,3.13,5.79,6.38]){
      const r=.053-.0036*(z-.817);
      line([mastX(z),0,z-.024],[mastX(z),0,z+.024],r,steel,hardware);
    }
    for(const s of [-1,1]){
      const st=[.002,s*.708,.432], spread=[.101,s*.54,3.13], top=[mastX(5.78),s*.02,5.78];
      line([mastX(3.13),0,3.13],spread,.018,steel,hardware,.011);
      line(st,spread,.0047);line(spread,top,.0047);
      line([st[0]+.047,st[1],st[2]],[mastX(3.13),0,3.13],.004);
      pad(st[0],st[1],.406,.146,.056,.04,steel,hardware);
      line(st,[.006,st[1]-.011*s,.61],.011);
      cord([[mastX(5.82),s*.036,5.82],[.251,s*.047,2.53],[.276,s*.064,.787],[-.684,s*.29,.757]],.0047,s>0?0xd8c9a8:0x334c66,matte);
      line([-.707,.299*s,.698],[-.54,.299*s,.75],.019,carbon);
    }
    boom.position.set(ax,0,az);
    parent=boom;
    line([0,0,0],[-2.23,0,.056],.048,carbon,matte,.034,18);
    for(const x of [-.098,-.729,-1.794,-2.199]){
      line([x,0,-x*.025],[x+.05,0,-x*.025],.05+.006*x,steel,hardware);
    }
    line([-.71,0,-.003],[0,0,-.721],.015);
    line([-.709,0,-.022],[0,0,-.744],.006,ink,matte);
    parent=cover;
    skin(22,38,(u,v)=>{
      const r=.119*(1-.53*v)*(.98+.018*sin(v*73));
      return [-.044-2.18*v,r*cos(tau*u),.083+.022*v+r*sin(tau*u)];
    },ink,matte,true);
    bead([-2.224,0,.105],[.054,.056,.056],ink,matte);
    bead([-.044,0,.083],[.064,.117,.117],ink,matte);
    for(const f of [.15,.47,.82])
      line([-.047-2.18*f,0,.083+.022*f],[-.08-2.18*f,0,.083+.022*f],.122*(1-.53*f),warm,matte);
    // Furled headsail on its own stay, not attached to the moving boom.
    const rolled=new T.Group();group.add(rolled);parent=rolled;
    line(tack,head,.038,warm,matte,.016,14);
    for(const u of [.12,.51,.865]){
      const at=v=>tack.map((v0,i)=>mix(v0,head[i],v));
      line(at(u),at(u+.008),.042-.021*u,ink,matte);
    }
    for(const [node,map] of batches)for(const [mat,b] of map){
      const g=new T.BufferGeometry();
      for(const [k,a] of [['position',b.p],['normal',b.n],['color',b.c]])g.setAttribute(k,new T.Float32BufferAttribute(a,3));
      g.setIndex(b.i);node.add(new T.Mesh(g,mat));
    }

    // Woven cloth, stitch rows, batten pockets, corner patches and sail number.
    // Drawing in sail space keeps the graphics attached through camber/twist.
    function cloth(jib){
      const canvas=document.createElement('canvas');canvas.width=768;canvas.height=1536;
      const ctx=canvas.getContext('2d'), W=canvas.width,H=canvas.height;
      const grad=ctx.createLinearGradient(0,0,W,0);
      grad.addColorStop(0,'#b8c6c7');grad.addColorStop(.067,'#f3f1e6');grad.addColorStop(.45,'#faf9ef');grad.addColorStop(1,'#dcded9');
      ctx.fillStyle=grad;ctx.fillRect(0,0,W,H);
      const stripe=(y,h,color)=>{ctx.fillStyle=color;ctx.fillRect(0,y,W,h)};
      for(let y=0;y<H;y+=4)stripe(y,1,'rgba(76,80,66,.04)');
      for(let k=1;k<=12;k++){
        const y=k*H/13;
        ctx.beginPath();ctx.moveTo(0,y);ctx.quadraticCurveTo(340,y+5,W,y-17);
        ctx.strokeStyle='rgba(116,122,115,.20)';ctx.lineWidth=7;ctx.stroke();
        ctx.strokeStyle='rgba(70,74,78,.50)';ctx.lineWidth=1.3;ctx.stroke();
      }
      for(const [x,y] of [[0,H],[W,H],[W/2,0]]){
        for(const r of [135,96,56]){
          ctx.beginPath();ctx.arc(x,y,r,0,tau);ctx.fillStyle='rgba(99,117,125,.105)';ctx.fill();
          ctx.strokeStyle='#909b99';ctx.stroke();
        }
      }
      stripe(1497,59,'#14445a');stripe(1484,8,'#2e9b99');
      ctx.fillStyle='#ecece4';ctx.fillRect(0,0,13,H);ctx.fillRect(W-11,0,11,H);
      if(!jib){
        for(const y of [169,465,782,1081]){
          ctx.fillStyle='#bac4c2';ctx.fillRect(y<500?9:332,y,W,9);
          ctx.fillStyle='#f6f7f0';ctx.fillRect(y<500?9:332,y+2,W,4);
          ctx.fillStyle='#6e8085';ctx.fillRect(W-32,y-3,32,16);
        }
        ctx.textAlign='center';ctx.fillStyle='#21465a';ctx.font='600 100px Arial';
        ctx.save();ctx.translate(390,579);ctx.scale(2.02,1);ctx.fillText('05',0,0);ctx.restore();
        ctx.fillStyle='#12798a';ctx.beginPath();ctx.moveTo(203,410);ctx.lineTo(404,325);ctx.lineTo(356,410);ctx.fill();
        ctx.fillStyle='#cb703c';ctx.beginPath();ctx.moveTo(383,410);ctx.lineTo(450,347);ctx.lineTo(565,410);ctx.fill();
        stripe(0,145,'#10455e');stripe(132,44,'#138a96');stripe(193,9,'#da8c4e');
        for(let i=1;i<=6;i++){
          ctx.fillStyle='#52656a';ctx.beginPath();ctx.arc(i*103,1303,3,0,tau);ctx.fill();
        }
      }else{stripe(0,134,'#147986');stripe(146,20,'#e29b60');}
      const map=new T.CanvasTexture(canvas);map.encoding=T.sRGBEncoding;map.anisotropy=4;
      const mat=new T.MeshPhongMaterial({map,side:T.DoubleSide,shininess:10,specular:0x111417,emissive:0x282828});
      // Satin weave with transmitted light and a soft highlight shoulder.
      // Back-print the number on the reverse patch so it reads from both rails.
      mat.customProgramCacheKey=()=> 'sloop.ripstop';
      mat.onBeforeCompile=sh=>{
        sh.fragmentShader=sh.fragmentShader.replace('#include <map_fragment>', `
          vec2 clothUV=vUv;
          if(!gl_FrontFacing && vUv.y>.609 && vUv.y<.694)clothUV.x=1.-clothUV.x;
          diffuseColor *= texture2D(map,clothUV);
        `).replace('#include <output_fragment>', `
          outgoingLight = outgoingLight*.76 + .07*diffuseColor.rgb;
          outgoingLight = outgoingLight / (1.+.54*max(outgoingLight-.48,vec3(0.)));
          #include <output_fragment>
        `);
      };
      const cols=24, rows=38;
      const g=patch(cols,rows,()=>[0,0,0]),uv=[];
      for(let i=0;i<=rows;i++)for(let j=0;j<=cols;j++)uv.push(j/cols,i/rows);
      g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
      const mesh=new T.Mesh(g,mat);group.add(mesh);
      mesh.name=jib?'Roller jib':'Full batten main';
      g.attributes.position.setUsage(T.DynamicDrawUsage);
      g.boundingSphere=new T.Sphere(V(0,0,3.25),4);
      return {g,mesh,cols,rows,jib};
    }
    const sails=[cloth(false),cloth(true)];
    const movingLines=[];
    function running(color){
      const g=new T.BufferGeometry();
      g.setAttribute('position',new T.BufferAttribute(new Float32Array(6),3).setUsage(T.DynamicDrawUsage));
      const line=new T.Line(g,new T.LineBasicMaterial({color:new T.Color(color).convertSRGBToLinear()}));
      line.frustumCulled=false;group.add(line);movingLines.push(line);
    }
    running(0xc2b493);running(0x243442);running(0x314253);
    const vane=patch(22,1,()=>[0,0,0]);
    const ribbon=new T.Mesh(vane,new T.MeshBasicMaterial({color:0xe65a26,side:T.DoubleSide}));
    ribbon.frustumCulled=false; group.add(ribbon);
    let windSign=1, trim=0, incidence=0, pressure=.5, lastT=-1, lastStow;
    function setRig(time,dt,boat,wind,deg,rudder,stow){
      blade.rotation.z=-rudder;
      if(time===lastT && lastStow===stow)return;
      const rel=deg*PI/180-(PI*.5-boat.heading);
      const fx=wind*cos(rel)-boat.u,fy=wind*sin(rel)-boat.v;
      const speed=Math.hypot(fx,fy),angle=Math.atan2(fy,fx);
      if(abs(fy)>.20)windSign=Math.sign(fy);
      const response=lastT<0||lastStow&&!stow ? 1:1-Math.exp(-dt*3.4);
      incidence+=Math.atan2(sin(angle-incidence),cos(angle-incidence))*response;
      const fill=Math.min(1,speed/7.4);
      // Slight sail breathing as apparent wind changes in the rolling mast frame.
      const billow=fill*(.94+.046*sin(2.6*time+.35*sin(4.3*time))+.024*sin(5.06*time));
      pressure=mix(pressure,windSign*billow,response);
      trim=mix(trim,stow?0:windSign*fill*(.058+.412*(.5+.5*cos(angle))),response);
      boom.rotation.z=-trim;
      const flap=time*(5+speed*.63);
      for(let i=0;i<=22;i++)for(let j=0;j<2;j++){
        const u=i/22,r=.409*u,s=.038*sin(7*u-flap)*u*fill;
        vane.attributes.position.setXYZ(i+j*23,mastX(6.393)+r*cos(incidence)-s*sin(incidence),
          r*sin(incidence)+s*cos(incidence),6.404-.127*u*(1-fill)-.031*u+.028*u*sin(9*u-flap)+(j-.5)*(.083-.058*u));
      }
      vane.attributes.position.needsUpdate=true;
      cover.visible=rolled.visible=stow;
      lastT=time;lastStow=stow;
      const wire=(idx,x,y,z,X,Y,Z)=>{
        const p=movingLines[idx].geometry.attributes.position;
        p.setXYZ(0,x,y,z);p.setXYZ(1,X,Y,Z);p.needsUpdate=true;
      };
      wire(0,ax-1.801*cos(trim),1.801*sin(trim),az+.046,-1.53,0,.237);
      for(const {mesh,g,cols,rows,jib} of sails){
        mesh.visible=!stow;
        if(jib)movingLines[1].visible=movingLines[2].visible=!stow;
        if(stow)continue;
        const p=g.attributes.position;
        for(let i=0;i<=rows;i++){
          const t=i/rows,f=1-t;
          const chord=jib?1.781*f+.008:2.157*f+.248*t+.136*sin(PI*t);
          const z0=jib?mix(tack[2],head[2],t):az+.063+4.658*t;
          const x0=jib?mix(tack[0],head[0],t):mastX(z0)-.047;
          const a=(jib?.71:1)*trim+pressure*t*.102;
          for(let j=0;j<=cols;j++){
            const u=j/cols, span=chord*u, crease=sin(PI*u);
            const flutter=.012*(.46+fill)*u*u*u*sin(11*t-flap+(jib?1:0));
            const camber=(.012+.146*abs(pressure))*(1.19-.43*u)*pressure*crease;
            const draft=chord*(camber+flutter);
            const x=x0-span*cos(a)+draft*sin(a), y=span*sin(a)+draft*cos(a);
            const z=z0+(jib?.437:.055)*f*u-(jib?.061:.021)*f*crease+.0037*sin(u*18+t*31-flap*.29)*crease*f;
            p.setXYZ(i*(cols+1)+j,x,y,z);
            if(jib&&!i&&j===cols)for(const s of [-1,1])wire(s<0?1:2,x,y,z,-.847,.623*s,.538);
          }
        }
        p.needsUpdate=true;g.computeVertexNormals();
      }
    }
    function stow(){
      lastT=-1;
      setRig(0,0,{heading:0,u:0,v:0},0,0,0,true);
      lastT=-1;
    }
    stow();
    return {group,setRig,stow};
  };
})(window);
