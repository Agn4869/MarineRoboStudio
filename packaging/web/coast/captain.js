// G1 controller. Share the scene context between the standalone demo and
// cloud viewer. The ship's physics and the free camera stay independent.
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);

  let ctx = null,
    T = null,
    cam = null;

  let shore, ripples, footprint, swimming=false, nextLanding=0, exitChoice=null;
  let submersion=0, diveRate=0, bottomGap=0, swimBar, gauge;
  // Standing and swimming use sole and collar origins one metre apart.
  // Leave a band around this height so a passing ripple cannot change gait.
  const swimIn=1.04, swimOut=.97;
  const verticalKeys=new Set();
  function clearDive(){
    submersion=diveRate=bottomGap=0;
    verticalKeys.clear();
    if(swimBar&&!swimBar.hidden)swimBar.hidden=true;
  }
  let walking = false,
    camYaw = Math.PI,
    camPitch = 0.34,
    camDist = 3.25,
    walkSpeed = 0,
    walkPhase = 0,
    swimPhase = 0;

  const pos = { x:0, y:0, z:0, yaw:Math.PI };
  const keys = new Set();
  const helmKeys = new Set();
  const axes = k => [Number(k.has('KeyW'))-Number(k.has('KeyS')), Number(k.has('KeyD'))-Number(k.has('KeyA'))];
  let flight = null, riding = null, drag = null, grounded = true;
  let crane, embarked=null;
  let fishing;
  // At the planted feet, facing along the quay with a clear path past the stool.
  const angler={x:20.37,y:-23.397,yaw:Math.PI+.63};
  function atFishing(){
    return walking && !flight && !swimming && !riding && grounded && fishing?.near(pos);
  }
  function operateRod(){
    resetMotion();
    fishing.enter(()=>{if(fishing.active)startOnIsland('angler');});
    $('viewName').textContent='码头海钓';
  }
  const apron={x:24.71,y:-33.54,yaw:1.11};
  function operateHoist(){
    resetMotion();
    crane.enter(()=>{if(crane.active)startOnIsland('apron');});
    $('viewName').textContent='操作吊机';
  }
  function stationDoor(){
    return walking && !crane?.active && !flight && !swimming && !riding && grounded
      ? ctx.room?.door(pos) : null;
  }
  function atHoist(){
    return walking && !flight && !swimming && !riding && grounded && crane?.near(pos);
  }
  function releaseKeys(){
    drag=null;
    keys.clear();
    verticalKeys.clear();
    crane?.stop();
    fishing?.stop();
    ctx?.trips?.stop();
    if(helmKeys.size){
      helmKeys.clear();
      ctx?.helmInput(0,0);
    }
  }

  // Boat helm local offsets (+X forward, +Z up)
  const HELM = {
    launch: [-3.96, .38, .91, true],
    ship: [-3.2, 0, .286, true],
    tender: [-1.88, .18, .286, true],
    sailboat: [-1.646, .362, .456, false],
    usv175: [-.674, 0, .084, false],
    catamaran: [-.242, 0, .381, false]
  };

  const buildCaptain = window.createDeckCaptain;
  let turn = 0, boarding = false;
  let capModel = null,
    euler = null,
    qBoat = null;

  // A relocation or a hand-off to another controller is discontinuous.
  // Normal stride, jump and swim transitions stay under the pose interpolator.
  function resetMotion(wet=false){
    releaseKeys();
    flight=riding=exitChoice=null;
    grounded=!wet;
    swimming=wet;
    turn=walkSpeed=walkPhase=swimPhase=0;
    clearDive();
    capModel?.resetPose?.();
    footprint?.hide();
    ripples?.hide();
    prompt.hidden=true;
  }

  const pierHeight=(x,y)=>shore.deck(x,y);

  // Use the same live proximity check for F, mouse and touch.
  const prompt = document.createElement('button');
  prompt.id = 'captainPrompt';
  prompt.hidden = true;
  prompt.type = 'button';
  prompt.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="14" cy="4" r="2"/>' +
    '<path d="m7 13 1-4 5-1 3 5 4 1m-7-6-2 7 4 3 1 4m-6-7-2 4-4 2"/></svg><span></span><kbd>F</kbd>';
  const message = prompt.querySelector('span');
  function showPrompt(text, actionable, pierAction=false) {
    prompt.classList.toggle('at-pier',pierAction);
    if (message.textContent !== text) {
      message.textContent = text;
      prompt.title = actionable ? '空格跳跃，F 登船驾驶，WASD 操船' : '';
    }
    if (prompt.disabled !== !actionable) prompt.disabled = !actionable;
    if (prompt.hidden) prompt.hidden = false;
  }
  prompt.onclick = () => transfer();
  document.body.appendChild(prompt);

  const viewsEl = $('views');
  const walkBtn = viewsEl
    ? Object.assign(document.createElement('button'), {
        id: 'walkPierView',
        textContent: '海岛漫步',
        title: '回到场站岛，步行、游泳或按 F 登船'
      })
    : null;
  const lightBtn = viewsEl && Object.assign(document.createElement('button'), {
    id: 'walkLightView', hidden: true, textContent: '灯塔岛漫步',
    title: '从南滩木阶出发，走到灯塔或守塔人小屋门前按 F 进入'
  });
  const craneBtn=viewsEl && Object.assign(document.createElement('button'),{
    id:'walkCraneView',hidden:true,textContent:'操作吊机',title:'前往码头操作吊机，搬运木箱'
  });
  const fishingBtn=viewsEl && Object.assign(document.createElement('button'),{
    id:'walkFishView',hidden:true,textContent:'码头海钓',title:'到码头北侧选饵、抛竿和钓鱼'
  });
  const tripButtons=['wind','dive','reef','reefsub'].map((id,i)=>{
    const btn=document.createElement('button');
    btn.hidden=true;btn.id=['walkWindView','walkDiveView','walkReefView','walkReefSubView'][i];
    btn.textContent=['风机爬梯','观光潜艇','珊瑚礁潜游','潜艇观礁'][i];
    btn.onclick=()=>startOnIsland(id);
    return btn;
  });
  if (walkBtn && viewsEl) {
    const anchor = $('whaleView') || $('exploreView');
    if (anchor) anchor.after(walkBtn);
    else viewsEl.append(walkBtn);
    walkBtn.after(lightBtn,craneBtn);
    craneBtn.after(fishingBtn,...tripButtons);
  }

  // One small, wave-aligned patch. Its broken rings are local to the swimmer
  // and never enter the vessel wake or the navigation obstacle list.
  function createRipples(){
    const mesh=new T.Mesh(new T.PlaneGeometry(2.2,2.2),new T.ShaderMaterial({
      transparent:true,depthWrite:false,side:T.DoubleSide,
      uniforms:{clock:{value:0},power:{value:0}},
      vertexShader:`varying vec2 local;
        void main(){local=position.xy; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader:`varying vec2 local; uniform float clock,power;
        void main(){
          float angle=atan(local.y,local.x);
          float r=length(local)+.028*sin(7.*angle+clock*2.)+.016*sin(17.*angle-clock);
          float pulse=fract(r*3.25-clock*.94);
          float crest=1.-smoothstep(.0,.20,abs(pulse-.48));
          float coverage=.64+.23*sin(10.*angle+r*5.)+.13*cos(clock*3.+angle*29.);
          float alpha=smoothstep(.17,.32,r)*(1.-smoothstep(.38,1.,r))*
            (.08+crest)*coverage*(.30+.52*power);
          gl_FragColor=vec4(.80,.97,1.,alpha);
        }`
    }));
    mesh.name='G1 surface ripples';
    mesh.material.forceSinglePass=true;
    // Composite above the transparent ocean (order 10) and depth-test against hulls.
    mesh.renderOrder=11;
    mesh.visible=false;
    ctx.scene.add(mesh);
    const up=new T.Vector3(0,0,1),normal=up.clone();
    return {
      hide(){mesh.visible=false;},
      update(t,w){
        mesh.visible=true;
        mesh.position.set(pos.x,pos.y,w.z+.014);
        mesh.quaternion.setFromUnitVectors(up,normal.set(-w.dzdx,-w.dzdy,1).normalize());
        mesh.material.uniforms.clock.value=t;
        mesh.material.uniforms.power.value=Math.min(1,walkSpeed/2);
      }
    };
  }

  // A chart fix is a copy. The chart cannot steer or teleport a hull.
  const captain = {
    get driving(){
      return !walking && (helmKeys.has('KeyW')||helmKeys.has('KeyS')) &&
        !$('autoPilot')?.checked && !ctx.freeView?.();
    },
    get fix(){
      if(!walking||!ctx.env.harborMode)return null;
      // Swimming stores a foot datum one metre below the collar. Trips
      // supply their own world origin, including after a swim to the ladder.
      const trip=ctx.trips?.active;
      const z=swimming&&!trip?pos.z+1:pos.z;
      return {x:pos.x,y:pos.y,z,yaw:pos.yaw,swimming:trip?!!ctx.trips.swimming:swimming};
    },
    landing(x,y){
      if(!this.fix || boarding || !Number.isFinite(x+y) || Math.max(Math.abs(x),Math.abs(y))>96)return null;
      const vessels=ctx.getDockedVessels();
      const beach=shore.light?.beach;
      const obstructed=(x,y)=>shore.blocked(x,y)||ctx.trips?.blocked(x,y)||fishing?.blocks(x,y);
      function safe(e,n){
        if(Math.max(Math.abs(e),Math.abs(n))>96 || obstructed(e,n))return null;
        if(Math.hypot(e-11,n+78)<2.6 || (Math.abs(e+44)<11.4 && Math.abs(n+56)<9.5))return null;
        if(ctx.env.buoyCoords.some(b=>Math.hypot(e-b.x,n-b.y)<1.35))return null;
        for(const v of vessels){
          const dx=e-v.east,dy=n-v.north,s=Math.sin(v.heading),c=Math.cos(v.heading);
          if(Math.abs(dx*c-dy*s)<v.beam*.5+.52 &&
            Math.abs(dx*s+dy*c)<v.length*.5+(v.leg||0)+.5)return null;
        }
        const z=shore.surface(e,n);
        if(!Number.isFinite(z))return null;
        const wet=z< -swimIn;
        for(const [u,v] of [[.225,0],[-.225,0],[0,.225],[0,-.225]]){
          if(obstructed(e+u,n+v))return null;
          const dz=shore.surface(e+u,n+v)-z;
          if(wet ? z+dz>-.52 : Math.abs(dz)>.38)return null;
        }
        const yaw=beach && Math.hypot(e-beach.x,n-beach.y)<4 ? beach.yaw :
          shore.light?.nearIsland(e,n) ? Math.atan2(45.5-n,-44.55-e) : Math.atan2(-38-n,21-e);
        return {x:e,y:n,z,yaw,wet};
      }
      // Snap an obstructed click to the nearest clear patch on the same surface.
      const direct=safe(x,y);
      if(direct)return direct;
      const sea=shore.surface(x,y)< -swimIn;
      for(let r=.4;r<4.5;r+=.4)for(let j=0;j<16;j++){
        const q=safe(x+r*Math.cos(j*Math.PI/8),y+r*Math.sin(j*Math.PI/8));
        if(q && q.wet===sea)return q;
      }
      return null;
    },
    blink(x,y){
      const q=this.landing(x,y);
      if(!q)return false;
      Object.assign(pos,{x:q.x,y:q.y,yaw:q.yaw,z:q.wet?ctx.waterAt(q.x,q.y).z-1:q.z});
      camDist=3.7;camPitch=.235;
      setWalking(true,true,q.wet);
      return true;
    }
  };

  function nearTrip(){
    return walking&&!flight&&!riding&&submersion<.12&&ctx.trips?.near(pos);
  }
  function enterTrip(name){
    resetMotion();
    ctx.trips.enter(name,pos,(where,wet)=>{
      Object.assign(pos,where);camPitch=wet ? .26 : .52;camDist=3.86;
      setWalking(true,true,wet);
    });
  }
  function startOnIsland(atLight=false){
    if(!ctx?.env.harborMode)return;
    // Include both small contact shaders in the existing harbour warmup.
    // Avoid linking at the first ladder dismount or teleport.
    footprint??=makeFootprint();
    ripples??=createRipples();
    // The first animation frame used to create the pier after shader warmup.
    // Screen-space culling would then defer linking until returning to port.
    fishing?.enable(true);
    ctx.trips?.passive?.(true);
    ctx.leaveFreeCamera();
    const pier=atLight==='crane'||atLight==='apron';
    const door=atLight==='door';
    Object.assign(pos,door?ctx.room.outside:pier?apron:atLight===true && shore.light ? shore.light.beach : shore.spawn);
    const byRod=atLight==='angler'||atLight==='fish';
    if(byRod)Object.assign(pos,angler);
    // Share the actual berth centres even after a custom fleet layout.
    const byFleet=atLight==='fleet', bySteps=atLight==='steps';
    if(byFleet)Object.assign(pos,{x:19.05,y:ctx.site.berths[1].y,yaw:Math.PI});
    if(bySteps)Object.assign(pos,{x:19.34,y:-35.2,yaw:0});
    const atWind=atLight==='wind'||atLight==='ladder';
    if(atWind)Object.assign(pos,ctx.trips.wind);
    if(atLight==='subdock')Object.assign(pos,ctx.trips.gate);
    pos.z=shore.surface(pos.x,pos.y);
    camPitch=byRod ? .21 : door ? .21 : pier ? .24 : atLight ? .115 : .295;
    camDist=door ? 4.9 : pier ? 4.1 : atLight ? 4.5 : 3.65;
    if(byRod)camDist=2.85;
    if(byFleet){camDist=5.15;camPitch=.545;}
    if(bySteps){camDist=2.72;camPitch=.29;}
    if(atLight==='subdock'){camDist=4.3;camPitch=.52;}
    if(atWind){
      pos.z=ctx.waterAt(pos.x,pos.y).z-1;
      camPitch=.24;
    }
    const reef=atLight==='reef';
    if(reef){
      // A shoulder-width swim lane between PL-01 and the seaward edge of the bank.
      Object.assign(pos,{x:9.68,y:3.63,yaw:2.25,z:-6.26});
      camPitch=.235;camDist=2.49;
    }
    setWalking(true,true,atWind||reef);
    if(reef)submersion=5.26;
    if(atLight==='subdock')camYaw+=.34;
    if(['ladder','dive','cockpit','reefsub'].includes(atLight))enterTrip(atLight);
    if(atLight==='fish' && fishing)operateRod();
    if(atLight==='crane' && crane)operateHoist();
  }

  function setWalking(on,reset=false,wet=false) {
    if(on){ctx?.pilot?.close();embarked=null;}
    if(on===walking && !reset)return;
    shore?.light?.leave();
    crane?.leave();
    fishing?.leave();
    ctx?.trips?.leave();
    resetMotion(wet);
    walking=on;
    if(pin)pin.style.display='none';
    lastPin=0;
    pitchFloor=camPitch;
    clearance=camDist;
    const atLight=on && shore.light?.nearIsland(pos.x,pos.y);
    walkBtn?.classList.toggle('active',on && !atLight);
    lightBtn?.classList.toggle('active',!!atLight);
    nextLanding=0;
    if(!on){prompt.hidden=true;return;}
    camYaw=pos.yaw;
    for(const b of viewsEl?.querySelectorAll('button.active')||[]){
      if(b!==walkBtn && b!==lightBtn)b.classList.remove('active');
    }
    if(viewsEl)viewsEl.hidden=true;
    $('chooseView')?.setAttribute('aria-expanded','false');
    $('viewName').textContent=(atLight?lightBtn:walkBtn).textContent;
  }

  if(walkBtn)walkBtn.onclick=()=>startOnIsland();
  if(lightBtn)lightBtn.onclick=()=>startOnIsland(true);
  if(craneBtn)craneBtn.onclick=()=>startOnIsland('crane');
  if(fishingBtn)fishingBtn.onclick=()=>startOnIsland('fish');
  viewsEl?.addEventListener('click', (e) => {
    const btn = e.target.closest('button');
    if(btn===fishingBtn||btn?.id==='walkSandView'||tripButtons.includes(btn))return;
    if (btn && btn !== walkBtn && btn !== lightBtn && btn !== craneBtn && walking) setWalking(false);
  });

  // Contact coordinates follow the hull's local X (bow) and Y (port).
  // Deck heights use the same waterline datum as the six helm poses.
  function deckHit(v, x, y) {
    const s=Math.sin(v.heading),c=Math.cos(v.heading);
    const dx=x-v.east,dy=y-v.north;
    const fore=s*dx+c*dy, port=-c*dx+s*dy;
    if (v.key==='tender') {
      // Keep the splashwell, pilothouse and anchor gear clear. The two
      // cockpit steps lead up to a sloping side deck at the sheer line.
      const a=Math.abs(port), bow=fore>1.52, side=fore>-.78 && !bow;
      const width=bow ? .84-.29*(fore-1.52)-.16*(fore-1.52)**2 : .937;
      if(fore<-2.51 || fore>2.88 || a>width || (side && a<.792)) return null;
      const deck=bow ? .82+(fore-1.52)*.107 : side ? .646+.058*(fore+.78) :
        a>.69 && fore>-.989 ? .644 : a>.69 && fore>-1.182 ? .465 : .286;
      return {key:v.key,fore,port,heading:v.heading,
        z:v.z+deck-fore*Math.sin(v.pitch)+port*Math.sin(v.roll)};
    }
    const along=fore/v.length;
    const width=v.beam*.5*(v.key==='catamaran'?1:1-Math.max(0,along-.22)*2.35);
    if(Math.abs(along)>.46 || Math.abs(port)>width-Math.min(.12,width*.33)) return null;
    // Keep feet on the two side passages along the wheelhouse. The aft
    // work deck and foredeck remain accessible across their full width.
    const cabin=v.key==='launch'||v.key==='ship';
    if(cabin && along>-.315 && along<.24 && Math.abs(port)<.412*v.beam)return null;
    const deck=HELM[v.key][2]+(along>.13 && v.length>4 ? .12 : 0);
    return {key:v.key,fore,port,heading:v.heading,
      z:v.z+deck-fore*Math.sin(v.pitch)+port*Math.sin(v.roll)};
  }
  function nearestBoat(vessels=ctx.getDockedVessels()) {
    if(flight||submersion>=.12)return null;
    if(riding)return vessels.find(v=>v.key===riding.key);
    let best=null, min=Infinity;
    const {boat}=ctx.current();
    for(const v of vessels){
      if(v.active&&Math.hypot(boat.u,boat.v)>.38)continue;
      const dx=pos.x-v.east, dy=pos.y-v.north;
      const c=Math.sin(v.heading),s=Math.cos(v.heading);
      const x=dx*c+dy*s, y=Math.abs(-dx*s+dy*c);
      const gap=Math.hypot(Math.max(0,x-v.length/2,-x-v.length/2-v.leg),Math.max(0,y-v.beam/2));
      // On a shared finger the side of the walkway selects its neighbour.
      const b=ctx.site.berths.find(b=>b.id===v.berth);
      const lane=Math.abs(dy)/((b ? b.beam : v.beam)*.5+.78);
      const score=swimming?gap:lane+.025*gap;
      // Long hulls can be boarded from the stern as well as amidships.
      if(gap<(swimming?1.65:4.1) && Math.hypot(dx,dy)<Math.max(7.2,v.length/2+v.leg+2) && score<min){best=v;min=score;}
    }
    return best;
  }

  function landing(boat) {
    let p=null, min=Infinity;
    for(const f of ctx.site.footprints){
      if(f.x>21 || f.x<4) continue;
      const x=Math.max(f.x-f.w+.34,Math.min(f.x+f.w-.34,boat.east));
      const y=f.d<1 ? f.y+Math.sign(boat.north-f.y)*.10 : Math.max(f.y-f.d+.34,Math.min(f.y+f.d-.34,boat.north));
      const d=Math.hypot(x-boat.east,y-boat.north);
      if(d<min && d<4.4 && pierHeight(x,y)!==null){
        p={x,y,z:pierHeight(x,y),yaw:Math.PI,kind:'下船漫步'};min=d;
      }
    }
    if(p)return p;
    const vessels=ctx.getDockedVessels();
    const own=vessels.find(v=>v.active);
    return own ? shore.overSide(own,vessels) : null;
  }

  function useKeeperItem(event){
    const visit=shore?.light?.visit;
    if(!visit)return;
    releaseKeys();
    if(visit.interact(event)==='exit')exitStation();
  }
  function exitStation(){
    const outside=shore.light.leave();
    if(!outside)return;
    Object.assign(pos,outside);
    pos.z=shore.surface(pos.x,pos.y);
    camPitch=.29;camDist=3.6;
    setWalking(true,true);
  }
  async function transfer() {
    if(!ctx?.env.harborMode || boarding || flight || submersion>=.12)return;
    if(crane?.active){startOnIsland('apron');return;}
    if(fishing?.active){startOnIsland('angler');return;}
    const trip=nearTrip();
    if(trip){enterTrip(trip);return;}
    if(atFishing()){operateRod();return;}
    const door=stationDoor();
    if(door){resetMotion();ctx.room.enter(door);return;}
    if(atHoist()){operateHoist();return;}
    const light=shore.light;
    if(walking && light){
      if(light.zone){
        releaseKeys();
        if(light.visit?.back())return;
        if(light.zone==='tower')light.climb();
        else exitStation();
        return;
      }
      const kind=grounded&&!swimming&&!riding&&light.door(pos);
      if(kind){
        resetMotion();
        light.enter(kind,cam);
        return;
      }
    }
    const {boat}=ctx.current();
    if(!walking){
      // Stop first at speed. A second F then takes the captain over the side.
      const moving=Math.hypot(boat.u,boat.v)>.55;
      ctx.leaveFreeCamera();
      ctx.secureAtPier();
      nextLanding=0;
      if(moving)return;
      const spot=landing(boat);
      if(!spot)return;
      pos.x=spot.x;pos.y=spot.y;pos.z=spot.z;pos.yaw=spot.yaw;
      const wet=!!spot.wet && spot.z< -swimIn;
      if(wet)pos.z=ctx.waterAt(pos.x,pos.y).z-1;
      camPitch=.29;
      camDist=3.6;
      setWalking(true,true,wet);
      return;
    }
    const v=nearestBoat();
    if(!v)return;
    boarding=true;
    try {
      if(await ctx.boardVessel(v.key)){
        setWalking(false);
        embarked=ctx.current().boat;
        if(ctx.currentBridge())ctx.pilot.begin('walk');
      }
    } finally {boarding=false;}
  }

  window.addEventListener('keydown', (e) => {
    if(ctx?.sand?.active||ctx?.trips?.active||ctx?.fishDeck?.active)return;
    if(e.ctrlKey || e.metaKey || e.altKey || (e.target.matches?.('input,select,textarea,[contenteditable=true]') &&
       !(e.target.type==='range' && (crane?.active || fishing?.active || (e.code==='KeyF' && (atFishing() || atHoist() || nearTrip() || stationDoor()))))) ||
       document.body.classList.contains('chart-open') || $('suiteMenu')?.hidden===false) return;
    if(!walking && ctx?.pilot?.keydown(e))return;
    if(fishing?.active){fishing.keyDown(e);return;}
    if(crane?.active){
      if(['KeyF','Escape','Space','KeyA','KeyD','KeyW','KeyS','KeyQ','KeyE','ShiftLeft','ShiftRight'].includes(e.code)){
        e.preventDefault();e.stopImmediatePropagation();
        if(e.repeat)return;
        if(e.code==='KeyF'||e.code==='Escape')startOnIsland('apron');
        else if(e.code==='Space')crane.action();
        else keys.add(e.code);
      }
      return;
    }
    if(!walking && ctx?.env.harborMode && !document.body.classList.contains('exploring') &&
       ['KeyW','KeyA','KeyS','KeyD'].includes(e.code)){
      e.preventDefault();
      if(!e.repeat && !helmKeys.has(e.code)){
        helmKeys.add(e.code);
        ctx.helmInput(...axes(helmKeys));
      }
      return;
    }
    const visit=walking && shore?.light?.visit;
    if(visit && (e.code==='KeyE'||(visit.active && ['KeyF','Space','Escape'].includes(e.code)))){
      e.preventDefault();e.stopImmediatePropagation();
      if(!e.repeat)useKeeperItem();
      return;
    }
    if(walking && swimming && (e.code==='KeyQ'||e.code==='KeyE')){
      e.preventDefault();e.stopImmediatePropagation();keys.add(e.code);return;
    }
    if(walking && e.code==='Space'){
      // Keep Space as pause in helm view. Never repeat a jump while airborne.
      e.preventDefault();e.stopImmediatePropagation();
      if(!e.repeat && grounded && !swimming && !flight && !boarding && !shore.light?.zone){
        flight={vz:4.25, vx:0, vy:0, fromPier:!riding && shore.deck(pos.x,pos.y)!==null};
        grounded=false;
        riding=null;
      }
      return;
    }
    if(walking){
      keys.add(e.code);
      if(e.code.startsWith('Arrow'))e.preventDefault();
    }
    if(e.code==='Escape' && walking) {
      if(shore.light?.zone){exitStation();return;}
      setWalking(false);$('homeView').click();return;
    }
    if(!ctx?.env.harborMode) return;
    if(e.code==='KeyG' && !e.repeat){walkBtn.click();return;}
    if(e.code!=='KeyF')return;
    e.preventDefault();e.stopImmediatePropagation();
    if(!e.repeat)transfer();
  },true);
  window.addEventListener('keyup', e => {
    if(fishing?.active)fishing.keyUp(e);
    keys.delete(e.code);
    if(helmKeys.delete(e.code))ctx.helmInput(...axes(helmKeys));
  });
  window.addEventListener('blur',releaseKeys);
  document.addEventListener('visibilitychange',()=>{if(document.hidden)releaseKeys();});

  // Reject solid obstacles but slide along them. Split long frames so sprinting
  // cannot skip a narrow rail, even when running at the 30 fps cap.
  function canMove(x,y,vessels){
    if(fishing?.blocks(x,y)&&(!swimming||shore.deck(x,y)!==null))return false;
    if(shore.blocked(x,y,swimming)||ctx.trips?.blocked(x,y))return false;
    if(swimming&&submersion>.08){
      // Don't snap up through a landing, a quay or the side of a reef.
      if(Math.max(Math.abs(x),Math.abs(y))>Math.max(98,Math.abs(pos.x),Math.abs(pos.y)) ||
         (shore.deck(x,y)!==null && !(x>30&&x<44.5)) ||
         swimFloor(x,y)>pos.z+.19)return false;
    }
    if(flight){
      // Arrest the cross-deck component once over a clear landing. Otherwise
      // one normal walking jump overshoots the entire 47 cm wide USV.
      if(flight.fromPier){
        for(const v of vessels){
          const here=deckHit(v,pos.x,pos.y);
          if(!here)continue;
          const next=deckHit(v,x,y);
          if(!next || Math.abs(next.port)>Math.abs(here.port)+1e-6)return false;
        }
      }
      return true;
    }
    if(shore.deck(x,y)!==null)return true;
    if(riding) return vessels.some(v=>v.key===riding.key && deckHit(v,x,y));
    for(const boat of vessels){
      const c=Math.sin(boat.heading),s=Math.cos(boat.heading);
      const dx=x-boat.east,dy=y-boat.north;
      const along=dx*c+dy*s;
      if(Math.abs(-dx*s+dy*c)<boat.beam/2+.12 && along<boat.length/2+.1 &&
         along> -boat.length/2-boat.leg-.1)return false;
    }
    return true;
  }

  // Small contact shadow, sampled in world space so the feet don't float
  // above the sloped path. No extra shadow-map pass is needed for the robot.
  function makeFootprint(){
    const geo=new T.PlaneGeometry(.76,.49,4,4);
    const mesh=new T.Mesh(geo,new T.ShaderMaterial({
      transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-2,
      vertexShader:`varying vec2 footprint;
        void main(){footprint=2.*uv-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader:`varying vec2 footprint;
        void main(){float shade=1.-smoothstep(.0,1.,length(footprint));
        gl_FragColor=vec4(.015,.033,.046,shade*.57);}`
    }));
    mesh.name='G1 contact';
    mesh.renderOrder=3;
    ctx.scene.add(mesh);
    const p=geo.attributes.position;
    mesh.visible=false;
    return {
      hide(){mesh.visible=false;},
      update(){
        const x=pos.x-.048,y=pos.y+.021;
        mesh.visible=true;
        if(x===mesh.position.x && y===mesh.position.y && mesh.position.z===pos.z)return;
        mesh.position.set(x,y,pos.z);
        for(let i=0;i<p.count;i++){
          const d=shore.surface(x+p.getX(i),y+p.getY(i))-pos.z;
          p.setZ(i,Math.abs(d)>.29?-.05:d+.009);
        }
        p.needsUpdate=true;
      }
    };
  }

  // Overlay only. The navigation chart continues to track the selected boat.
  const chartCanvas=$('dockMap')?.querySelector('canvas');
  let pin=null,lastPin=0;
  function locate(t){
    if(!chartCanvas || t<lastPin)return;
    lastPin=t+.1;
    if(!pin){
      pin=document.createElement('span');
      pin.style.cssText='position:absolute;display:none;pointer-events:none;width:9px;height:9px;'+
        'border:2px solid white;border-radius:50%;background:#ff842a;transform:translate(-50%,-50%);'+
        'box-shadow:0 0 0 2px #062233a8,0 0 0 5px #ff842a38';
      pin.setAttribute('aria-label','G1 位置');
      chartCanvas.parentElement.appendChild(pin);
    }
    const w=chartCanvas.clientWidth,h=chartCanvas.clientHeight;
    const {boat}=ctx.current(),scale=Math.min(w/184,h/176);
    const ce=Math.abs(boat.east)>83?Math.round(boat.east/50)*50:0;
    const cn=Math.abs(boat.north+5)>80?Math.round(boat.north/50)*50:-5;
    const x=w/2+(pos.x-ce)*scale,y=h/2-(pos.y-cn)*scale;
    pin.style.display=x>3&&x<w-3&&y>3&&y<h-3?'block':'none';
    pin.style.left=chartCanvas.offsetLeft+x+'px';
    pin.style.top=chartCanvas.offsetTop+y+'px';
  }

  // shore.ground uses -3 as its open-water sentinel. Sample the actual
  // bathymetry below that, including the raised pipeline on its supports.
  function swimFloor(x,y){
    const land=shore.ground(x,y),bed=land> -2.999?land:ctx.env.seabedZ(x,y);
    // The wide concrete WT-01 footing projects past the steel monopile.
    if((x-11)**2+(y+78)**2<2.05**2)return bed+1;
    return Math.max(ctx.env.livingReefs?.height(x,y)??-Infinity,
      bed+T.MathUtils.clamp((2.9-ctx.env._clearance(x,y))*.85,0,1.32));
  }
  function diveControl(dt,surfaceZ,fast){
    const down=Number(keys.has('KeyQ')||verticalKeys.has('KeyQ'));
    const up=Number(keys.has('KeyE')||verticalKeys.has('KeyE'));
    let bed=swimFloor(pos.x,pos.y);
    if(submersion>0||down){
      // Include trailing feet and hands at either side, even when turning.
      for(let i=0;i<8;i++){
        const a=i*Math.PI/4;
        bed=Math.max(bed,swimFloor(pos.x+.84*Math.cos(a),pos.y+.84*Math.sin(a)));
      }
    }
    const maxDepth=Math.max(0,-bed-1.23);
    const demand=(down-up)*(fast?2.45:1.43);
    diveRate+=(demand-diveRate)*(1-Math.exp(-dt*(demand?8:15)));
    submersion=T.MathUtils.clamp(submersion+dt*diveRate,0,maxDepth);
    if(submersion===0||submersion===maxDepth)diveRate=0;
    // Fade wave-induced heave near the surface. Once immersed, releasing
    // both keys holds the world-space depth instead of chasing wave crests.
    const wet=T.MathUtils.smoothstep(submersion,0,.74);
    const z=surfaceZ*(1-wet)-submersion;
    pos.z=z-1;
    bottomGap=Math.max(0,z-bed);
    return wet;
  }
  function swimControls(){
    if(!swimBar){
      swimBar=document.createElement('div');
      swimBar.id='swimControls';
      swimBar.style.cssText='max-width:100%;font-size:12px;color:#ddf3f5;background:var(--panel,#092438ed);border:1px solid #8bc8d53a;border-radius:12px;padding:6px;box-sizing:border-box';
      for(const [code,label] of [['KeyQ','Q 下潜'],['KeyE','E 上浮']]){
        const b=document.createElement('button');
        b.type='button';b.textContent=label;
        b.style.cssText='display:inline-flex;min-height:32px;padding:4px 7px;margin:1px;color:#94efdc;background:#33617370;border:1px solid #70b8b554;border-radius:7px;font-size:12px;touch-action:none;user-select:none';
        b.onpointerdown=e=>{e.preventDefault();b.setPointerCapture(e.pointerId);verticalKeys.add(code);};
        b.onlostpointercapture=()=>verticalKeys.delete(code);
        swimBar.appendChild(b);
      }
      gauge=document.createElement('span');gauge.style.cssText='padding:4px 6px;display:inline-block;font-variant-numeric:tabular-nums';
      swimBar.appendChild(gauge);
      prompt.parentElement.appendChild(swimBar);
    }
    if(swimBar.hidden)swimBar.hidden=false;
    const label=(bottomGap<1.25?'离底保护  ·  ':'')+'深度 '+submersion.toFixed(1)+' m  ·  距底 '+bottomGap.toFixed(1)+' m';
    if(gauge.textContent!==label)gauge.textContent=label;
  }
  function followDiver(dt){
    const {x,y}=pos,tz=pos.z+.94;
    const vx=-Math.cos(camYaw),vy=-Math.sin(camYaw);
    const pitch=T.MathUtils.clamp(camPitch,-.64,.94);
    let limit=Math.min(6,camDist)*Math.cos(pitch);
    for(let d=.56;d<limit;d+=.25){
      const ex=x+d*vx,ey=y+d*vy,z=Math.min(-.16,tz+d*Math.tan(pitch));
      if(swimFloor(ex,ey)>z-.27||shore.cameraBarrier(ex,ey,z)||ctx.trips?.blocked(ex,ey)){
        limit=Math.max(.84,d-.23);break;
      }
    }
    clearance=Math.min(limit,clearance+(limit-clearance)*Math.min(1,dt*6));
    const cx=x+clearance*vx,cy=y+clearance*vy;
    const high=Math.min(-.16,ctx.waterAt(cx,cy).z-.12);
    const cz=Math.max(swimFloor(cx,cy)+.29,Math.min(high,tz+clearance*Math.tan(pitch)));
    // Pass through the surface once, even when looking down at a shallow swimmer.
    const blend=T.MathUtils.smoothstep(submersion,.04,.49);
    const outside=Math.max(.33,ctx.waterAt(cx,cy).z+.34,tz+clearance*Math.tan(pitch));
    cam.position.set(cx,cy,T.MathUtils.lerp(outside,cz,blend));cam.lookAt(x,y,tz);
  }

  // Raise the camera over low rocks instead of snapping into the swimmer's
  // head. Retract behind tall obstructions, and ease out when clear again.
  let pitchFloor=-.15,clearance=4;
  function followCaptain(dt){
    const {x,y}=pos,tz=pos.z+(swimming?1.18:1.01);
    const vx=-Math.cos(camYaw),vy=-Math.sin(camYaw);
    let pitch=riding?Math.max(.48,camPitch):camPitch,limit=camDist;
    for(let d=.34;d<camDist;d+=.19){
      const ex=x+d*vx,ey=y+d*vy;
      const floor=swimming && ex>30 && ex<44.5 ? shore.ground(ex,ey):shore.surface(ex,ey);
      pitch=Math.max(pitch,Math.min(1.13,Math.atan2(floor+.22-tz,d)));
      if(shore.cameraBarrier(ex,ey,tz+d*Math.tan(pitch))){
        limit=Math.max(.92,d-.21);break;
      }
    }
    pitchFloor=Math.max(pitch,pitchFloor+(pitch-pitchFloor)*Math.min(1,6*dt));
    clearance=Math.min(limit,clearance+(limit-clearance)*Math.min(1,7*dt));
    const range=clearance*Math.cos(pitchFloor);
    const cx=x+range*vx,cy=y+range*vy;
    const water=ctx.waterAt(cx,cy).z;
    cam.position.set(cx,cy,Math.max(tz+clearance*Math.sin(pitchFloor),water+.33,.22,shore.ground(cx,cy)+.17));
    cam.lookAt(x,y,tz);
  }

  function moveCaptain(dt,t){
    if(ctx.trips?.active){
      ctx.trips.frame(dt,t,cam,capModel,pos);
      // A descent may reach water inside frame(). Apply the new pose now.
      if(ctx.trips.active){locate(t);return;}
    }
    if(fishing?.active){
      fishing.frame(dt,t,cam,capModel,pos);
      footprint ??= makeFootprint();
      footprint.update();
      return;
    }
    if(crane?.active){
      crane.frame(dt,t,cam,keys,capModel,pos,ctx.isPaused());
      return;
    }
    if(document.body.classList.contains('chart-open')){keys.clear();verticalKeys.clear();}
    const held=(a,b)=>Number(keys.has(a)||keys.has(b));
    const forward=held('KeyW','ArrowUp')-held('KeyS','ArrowDown');
    const right=held('KeyD','ArrowRight')-held('KeyA','ArrowLeft');
    const fast=held('ShiftLeft','ShiftRight');
    const light=shore.light;
    if(light?.zone){
      capModel.root.visible=false;
      footprint?.hide();
      light.update(dt,t,forward,right,fast,pos);
      locate(t);
      const room=light.zone;
      const name=room==='house'?'守塔人小屋':room==='tower'?'灯塔旋梯':'塔顶观景台';
      if($('viewName').textContent!==name)$('viewName').textContent=name;
      const text=room==='tower'?'W / S 上下楼 · 直达塔顶':room==='house'?(light.visit?.active?'返回房间':'离开小屋'):'A / D 环行 · 返回塔下';
      showPrompt(text,true);
      prompt.title='WASD 移动，拖动环顾，Esc 返回门前';
      return;
    }
    const speed=swimming ? (fast?2.45:1.36) : (fast?4.4:2.15);
    const moving=!!(forward||right);
    const vessels=ctx.getDockedVessels();
    if(riding){
      const v=vessels.find(v=>v.key===riding.key);
      if(!v)riding=null;
      else {
        const s=Math.sin(v.heading),c=Math.cos(v.heading);
        pos.x=v.east+s*riding.fore-c*riding.port;
        pos.y=v.north+c*riding.fore+s*riding.port;
        pos.yaw+=riding.heading-v.heading;
      }
    }
    const wasGrounded=grounded;
    let dist=0;
    walkSpeed+=((moving?speed:0)-walkSpeed)*Math.min(1,dt*12);
    if(!moving&&walkSpeed<.02)walkSpeed=0;
    if(moving){
      const yaw=camYaw+Math.atan2(-right,forward);
      const angle=Math.atan2(Math.sin(yaw-pos.yaw),Math.cos(yaw-pos.yaw));
      turn+=(Math.sin(angle)-turn)*Math.min(1,dt*6);
      pos.yaw+=angle*Math.min(1,dt*12);
      if(flight){
        flight.vx=Math.cos(yaw)*speed;
        flight.vy=Math.sin(yaw)*speed;
      }
      const steps=Math.max(1,Math.ceil(walkSpeed*dt/(flight?.fromPier ? .055 : .095)));
      const dx=Math.cos(yaw)*dt*walkSpeed/steps,dy=Math.sin(yaw)*dt*walkSpeed/steps;
      for(let i=0;i<steps;i++){
        const x=pos.x,y=pos.y;
        if(canMove(x+dx,y+dy,vessels)){pos.x+=dx;pos.y+=dy;}
        else if(Math.abs(dx)>1e-6&&canMove(x+dx,y,vessels))pos.x+=dx;
        else if(Math.abs(dy)>1e-6&&canMove(x,y+dy,vessels))pos.y+=dy;
        dist+=Math.hypot(pos.x-x,pos.y-y);
      }
      if(dist<.00001)walkSpeed*=.4;
    }else {
      turn*=Math.exp(-dt*5);
      if(flight){
        // Releasing the direction keys brakes the jump gently in midair.
        const n=Math.max(1,Math.ceil(Math.hypot(flight.vx,flight.vy)*dt/.055));
        for(let i=0;i<n;i++){
          const nx=pos.x+flight.vx*dt/n,ny=pos.y+flight.vy*dt/n;
          if(!canMove(nx,ny,vessels))break;
          pos.x=nx;pos.y=ny;
        }
        flight.vx*=Math.exp(-8*dt);flight.vy*=Math.exp(-8*dt);
      }
    }

    const x=pos.x,y=pos.y,w=ctx.waterAt(x,y);
    let floor=shore.surface(x,y);
    // The gangway is high enough to swim beneath. Do not jump up to it
    // from water while crossing between the shore and the landing.
    const deck=shore.deck(x,y);
    if(x>30&&x<44.5&&deck!==null&&(swimming||(!flight&&pos.z<deck-.4)))floor=shore.ground(x,y);
    // The harbour's mean sea level is ENU zero. Even a long swell must
    // not repeatedly stand a stationary swimmer up on the same sandbar.
    const depth=-floor;
    const deep=depth>(swimming?swimOut:swimIn);
    // Ease wave heave out on a shallow shelf. A trough must not push the
    // collar below ankle clearance as the character rises onto the beach.
    const heave=T.MathUtils.smoothstep(depth,1,1.42);
    // Build buoyancy continuously from planted soles. On a 1:10 beach a
    // hard float height would lift both feet 4 cm in the first swim frame.
    const lift=T.MathUtils.smoothstep(depth,swimIn,1.10);
    const surfaceZ=T.MathUtils.lerp(floor+1,Math.max(floor+1,w.z*heave),lift);
    if(riding)riding=deckHit(vessels.find(v=>v.key===riding.key),x,y);
    if(flight){
      const before=pos.z;
      pos.z+=(flight.vz-.5*9.81*dt)*dt;
      flight.vz-=9.81*dt;
      if(flight.vz<=0){
        for(const v of vessels){
          const hit=deckHit(v,x,y);
          if(!hit || before<hit.z-.045 || pos.z>hit.z)continue;
          riding=hit;flight=null;break;
        }
        const landingZ=deep?surfaceZ-1:floor;
        if(flight && pos.z<=landingZ){
          if(before>=landingZ)pos.z=landingZ;
          flight=null;
        }
      }
    }
    if(riding)floor=riding.z;
    const afloat=!flight&&!riding&&deep;
    const feet=afloat?surfaceZ-1:floor;
    // Fall off the edge before transitioning to a stroke, rather than
    // posing horizontally in mid-air. Rises are faster to avoid buried feet.
    if(riding)pos.z=feet;
    else if(!flight&&!(swimming&&afloat)){
      // Water resists a fall progressively from toe entry to collar depth.
      const descent=afloat?1.15+4.65*T.MathUtils.smoothstep(pos.z-feet,0,1):5.8;
      pos.z+=T.MathUtils.clamp(feet-pos.z,-descent*dt,8*dt);
    }
    grounded=!flight&&!afloat&&Math.abs(pos.z-floor)<.08;
    // Finish the descent on the same physical datum used by diveControl.
    // A premature switch here used to drop the whole body by another 26 cm.
    swimming=afloat&&(swimming||Math.abs(pos.z-feet)<.001);
    if(swimming){
      const wet=diveControl(dt,surfaceZ,fast);
      swimPhase+=dt*(1.5+1.75*walkSpeed+Math.abs(diveRate));
      // -3 is shore.ground's open-sea sentinel. In deep water the dive
      // controller has already sampled the actual bed under the swimmer.
      const clearance=floor<=-2.999?bottomGap:Math.max(0,pos.z+1-floor);
      capModel.swim(t,swimPhase,walkSpeed,wet,diveRate,dt,clearance);
      if(submersion<.21){
        ripples ??= createRipples();
        ripples.update(t,w);
      }else ripples?.hide();
      swimControls();
    } else {
      clearDive();
      ripples?.hide();
      if(flight)capModel.jump(flight.vz,dt);
      else if(!grounded&&(afloat||pos.z>feet+.23))capModel.jump(-5.8,dt);
      else{
        // Only planted travel advances a stride. A rail can stop the feet
        // even while a movement key remains down.
        if(grounded&&wasGrounded&&dist>0){
          const run=T.MathUtils.clamp((walkSpeed-2.15)/(4.4-2.15),0,1);
          walkPhase+=dist*(4.6-1.6*run);
        }
        const stride=grounded?(moving?Math.min(walkSpeed,dist/dt):walkSpeed):0;
        capModel.walk(t,walkPhase,stride,turn,dt);
      }
    }
    const root=capModel.root;
    root.visible=true;
    root.scale.setScalar(1);
    root.position.set(x,y,pos.z+(swimming?1:0));
    root.rotation.set(0,0,pos.yaw);

    if(flight || riding || swimming || pos.z<w.z || Math.abs(pos.z-floor)>.23)footprint?.hide();
    else {
      footprint ??= makeFootprint();
      footprint.update();
    }
    locate(t);
    if(swimming&&submersion>.035)followDiver(dt);
    else followCaptain(dt);
    const atLight=!!light?.nearIsland(x,y);
    if(atLight!==lightBtn.classList.contains('active')){
      lightBtn.classList.toggle('active',atLight);
      walkBtn.classList.toggle('active',!atLight);
    }
    const name=riding?'甲板漫步':swimming?(submersion>=.32?'水下潜游':'水面游泳'):(atLight?lightBtn:walkBtn).textContent;
    if($('viewName').textContent!==name)$('viewName').textContent=name;
    const v=nearestBoat(vessels);
    let hint;
    if(flight){prompt.hidden=true;return;}
    const trip=nearTrip();
    if(trip){
      showPrompt(trip==='ladder'?'攀爬风机检修梯':'登上观光潜艇',true,true);
      prompt.title=trip==='ladder'?'按 F 抓梯，登上风机平台':'按 F 登艇，C 切换到舱内观察';
      return;
    }
    if(stationDoor()){
      showPrompt('进入观察室',true,true);
      prompt.title='点击红门或按 F 进入 PIER 02，观察海面、海底和编队';
      return;
    }
    if(atFishing()){
      showPrompt('码头海钓',true,true);
      prompt.title='点击钓具或按 F，开始海钓';
      return;
    }
    if(atHoist()){
      showPrompt('操作吊机',true,true);
      prompt.title='点击梯子、机身或按 F 操作吊机';
      return;
    }
    const entry=grounded&&!swimming&&!riding&&light?.door(pos);
    if(entry){
      showPrompt(entry==='tower'?'进入灯塔':'进入守塔人小屋',true);
      prompt.title='按 F 进入，拖动环顾';
      return;
    }
    if(riding && v)hint='驾驶'+v.name;
    else if(v)hint='登上'+v.name+(deck!==null && x<22 && x>4 ? ' · '+v.berth : '');
    else if(swimming)hint='WASD '+(submersion>=.32?'潜游':'游泳')+' · Shift 加速 · G 回岛';
    else if(light&&Math.abs(x+42)<1.56&&y>37.5&&y<43.4)hint='左侧灯塔 · 前方小屋 · 靠近按 F 进入';
    else if(light&&Math.abs(x+42)<1.55&&y>30.6&&y<=37.5)hint='沿木阶上岛 · W 前进 · Shift 跑动';
    else if(!deck)hint='WASD 漫步 · 空格跳跃 · Shift 跑动';
    else if(x>22&&x<30&&y< -36&&y> -39)hint='沿右侧黄色扶手楼梯下到浮桥';
    else hint='空格跳上甲板 · F 登船驾驶';
    showPrompt(hint,!!v);
  }

  const origExplorer = window.createExplorer;
  if (typeof origExplorer === 'function') {
    window.createExplorer = function (THREE, camera, canvas) {
      cam = camera;
      const exp = origExplorer.apply(this, arguments);
      const origUpdate = exp.update;
      const exit=exp.exit;
      exp.exit=function(){ctx?.pilot?.close();releaseKeys();setWalking(false);exit.call(exp);};
      exp.bindCaptain=(options)=>{
        ctx=options; T=ctx.T; shore=ctx.shore; ctx.captain=captain; crane=ctx.site.crane;
        fishing=window.createPierFishing?.(ctx);
        ctx.pilot=window.createBridgePilot(ctx,showPrompt,()=>prompt.hidden=true,transfer,releaseKeys);
      };
      exp.startOnIsland=startOnIsland;
      Object.defineProperty(exp,'onFoot',{get:()=>walking});
      let prevT = performance.now();

      canvas.addEventListener('pointerdown', (e) => {
        if(ctx?.trips?.active){drag=null;return;}
        if(fishing?.active){drag=null;fishing.down(e);return;}
        if(crane?.active && e.button===0){canvas.setPointerCapture(e.pointerId);crane.dragStart(e);return;}
        if (walking && e.button === 0) drag = { x:e.clientX,y:e.clientY,sx:e.clientX,sy:e.clientY };
      });
      window.addEventListener('pointermove', (e) => {
        if(fishing?.active){fishing.move(e);return;}
        if(crane?.active){crane.dragMove(e);return;}
        if(walking && shore.light?.visit && !drag && e.target===canvas)shore.light.visit.hover(e);
        if (!walking || !drag) return;
        if(shore.light?.zone)shore.light.drag(e.clientX-drag.x,e.clientY-drag.y);
        else{
          camYaw -= (e.clientX - drag.x) * 0.006;
          camPitch = Math.max(-0.15, Math.min(1.05, camPitch + (e.clientY - drag.y) * 0.005));
        }
        drag.x=e.clientX;drag.y=e.clientY;
      });
      canvas.addEventListener('pointercancel',()=>{drag=null;if(crane?.active)crane.cancelDrag();if(fishing?.active)fishing.stop();});
      window.addEventListener('pointerup',e=>{
        if(fishing?.active){fishing.up(e);drag=null;return;}
        if(e.target===canvas && e.button===0){
          if(crane?.active)crane.dragEnd(e,cam);
          else if(drag && Math.hypot(e.clientX-drag.sx,e.clientY-drag.sy)<6){
            if(walking && shore.light?.visit){useKeeperItem(e);drag=null;return;}
            if(atFishing() && fishing.hit(e,cam)){operateRod();drag=null;return;}
            const door=stationDoor();
            if(door ? ctx.room.hit(e,cam,door) : atHoist() && crane.hitMachine(e,cam))transfer();
          }
        }
        drag=null;
      });
      canvas.addEventListener(
        'wheel',
        (e) => {
          if (!walking) return;
          if(ctx?.trips?.active)return;
          if(crane?.active){crane.zoom(e.deltaY);return;}
          if(fishing?.active){fishing.zoom(e.deltaY);return;}
          camDist = Math.max(1.44, Math.min(14, camDist * Math.exp(e.deltaY * 0.001)));
        },
        { passive: true }
      );

      exp.update = function (nowMs) {
        origUpdate.apply(this, arguments);
        if (!ctx?.scene || !T) return;
        if (!capModel) {
          capModel = buildCaptain(T);
          euler = new T.Euler(0, 0, 0, 'ZYX');
          qBoat = new T.Quaternion();
          ctx.scene.add(capModel.root);
        }

        const dt = Math.min(0.05, Math.max(0.001, (nowMs - prevT) / 1000));
        prevT = nowMs;
        const t = nowMs * 0.001;
        capModel.head.visible=true;
        for(const child of capModel.torso.children)if(child.isMesh)child.visible=true;
        const info = ctx.current();
        const boat = info?.boat;
        if (walking && !ctx.env.harborMode) setWalking(false);
        walkBtn.hidden = !ctx.env.harborMode;
        lightBtn.hidden = !ctx.env.harborMode || !shore.light;
        craneBtn.hidden = !ctx.env.harborMode || !crane;
        fishingBtn.hidden = !ctx.env.harborMode || !fishing;
        fishing?.enable(ctx.env.harborMode);
        for(const btn of tripButtons)btn.hidden=!ctx.env.harborMode||!ctx.trips;
        ctx.trips?.passive(ctx.env.harborMode);

        // Reuse the loaded G1 rig. An observed vessel never has a second operator aboard.
        if(ctx.room?.atDesk){
          prompt.hidden=true;
          ctx.room.operator(capModel,t);
          return;
        }
        if(capModel.root.parent!==ctx.scene)ctx.scene.add(capModel.root);
        if (walking && ctx.sand?.active) {
          releaseKeys();prompt.hidden=true;capModel.root.visible=false;
          footprint?.hide();ripples?.hide();
          return;
        }
        if (walking) {
          moveCaptain(dt,t);
          return;
        }

        if(ctx.pilot.update(capModel,t,dt))return;
        // Open-deck craft
        const cfg = HELM[info?.key];
        if (!boat || !cfg || info.spec?.mode === 'uuv') {
          prompt.hidden = true;
          capModel.root.visible = false;
          return;
        }
        const drone=info.key==='usv175'||info.key==='catamaran';
        // No operator is spawned by the bare model selector on a remotely
        // operated craft. A physical F transfer puts G1 on its clear aft pad.
        capModel.root.visible=!drone||embarked===boat;
        const [lx,ly,lz] = cfg;
        const scale = ctx.visualScale?.() || 1;
        if (ctx.env.harborMode && Math.hypot(boat.u,boat.v)<=.55) {
          if (nowMs>=nextLanding || exitChoice?.boat!==boat) {
            nextLanding=nowMs+300;
            exitChoice={boat,spot:landing(boat)};
          }
          if(exitChoice.spot){
            showPrompt(exitChoice.spot.kind,true);
            prompt.title='W / S 前进与倒车，A / D 转向，F 下船';
          }else prompt.hidden=true;
        } else if(!prompt.hidden)prompt.hidden=true;
        const sc=scale;
        capModel.root.scale.setScalar(Math.min(1,sc));
        const yaw = Math.PI * 0.5 - boat.heading;
        euler.set(boat.roll || 0, boat.pitch || 0, yaw, 'ZYX');
        qBoat.setFromEuler(euler);
        capModel.root.position.set(lx*sc,ly*sc,lz*sc).applyQuaternion(qBoat);
        capModel.root.position.x+=boat.east;
        capModel.root.position.y+=boat.north;
        capModel.root.position.z+=boat.z;
        capModel.root.quaternion.copy(qBoat);
        const rud=Number($('rudder')?.value || 0)*Math.PI/180;
        if(capModel.root.visible)capModel.ride(t,rud,boat.roll||0,boat.pitch||0,info.key);
      };
      return exp;
    };
  }
})();
