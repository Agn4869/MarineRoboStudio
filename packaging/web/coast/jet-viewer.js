// Independent inspection stage. Same external assembly, signs and actuator
// speeds as the installed units. The inboard housing is only visible here.
(function () {
  'use strict';
  const get = id => document.getElementById(id);
  window.addEventListener('error', () => { get('error').hidden = false; });
  const T = window.THREE;
  const stage = get('stage');
  const renderer = new T.WebGLRenderer({ canvas: stage, antialias: true, alpha: true });
  renderer.outputEncoding = T.sRGBEncoding;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFSoftShadowMap;
  renderer.setClearColor(0x000000, 0);
  const camera = new T.PerspectiveCamera(27, 1, 0.025, 55);
  camera.up.set(0, 0, 1);
  const scene = new T.Scene(), unit = window.createJetUnit(T);
  const pump = window.createJetIntake(T);
  scene.add(unit.group, pump);
  scene.traverse(o => {
    if (!o.isMesh) return;
    o.castShadow = o.receiveShadow = true;
    // Leave the shafts polished. Painted castings scatter the highlights.
    if (o.material.roughness >= .35) o.material.roughness = Math.max(.455, o.material.roughness);
  });

  // Rectangular soft boxes create broad highlights on the painted castings
  // and narrow white reflections on the exposed rods.
  const room = new T.Scene();
  room.background = new T.Color(0x262c33);
  function panel(pos, w, h, bright, tint) {
    const mat = new T.MeshBasicMaterial({color:new T.Color(tint).multiplyScalar(bright), side:T.DoubleSide});
    const panel = new T.Mesh(new T.PlaneGeometry(w,h), mat);
    panel.position.set(...pos);
    panel.lookAt(0, 0, 0);
    room.add(panel);
  }
  panel([-2,-1,4], 5, 2.8, 1.8, 0xf9fcff);
  panel([0,3,1.5], 6, 1.25, 2.65, 0xf2f7ff);
  panel([3,-2,0.8], 2, 2.3, 1.4, 0xfff1d9);
  panel([-1,0,-3], 7, 6, .21, 0xe6edf0);
  panel([-3,-3,0], 1, 5, .12, 0x22282e);
  const gen = new T.PMREMGenerator(renderer);
  scene.environment = gen.fromScene(room, .015, .1, 12).texture;
  gen.dispose();
  for (const p of room.children) { p.geometry.dispose(); p.material.dispose(); }
  scene.add(new T.HemisphereLight(0xeaf4ff, 0x9fa7ab, .245));
  const sun = new T.DirectionalLight(0xfff7ec, 1.05);
  sun.position.set(-3.4, -4.1, 6);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, {left:-1.8, right:1.8, top:1.8, bottom:-1.8, near:.5, far:14});
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.normalBias = .0018;
  sun.shadow.bias = -.0001;
  scene.add(sun);
  const rim = new T.DirectionalLight(0xddecff, 1.15);
  rim.position.set(2, 4, 3);
  scene.add(rim);
  const floor = new T.Mesh(new T.PlaneGeometry(12,12),
    new T.ShadowMaterial({color:0x20303b,opacity:.125,transparent:true,depthWrite:false}));
  floor.position.z = -.57;
  scene.add(floor);
  const roundedShadow = new T.Mesh(new T.PlaneGeometry(3.45,1.2),new T.ShaderMaterial({
    transparent:true,depthWrite:false,
    vertexShader:'varying vec2 local; void main(){ local=uv*2.-1.; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader:'varying vec2 local; void main(){float d=dot(local,local); gl_FragColor=vec4(.08,.14,.18,.335*exp(-4.2*d));}'
  }));
  roundedShadow.position.set(.1,0,-.54);
  scene.add(roundedShadow);

  const views = {oblique:[-2.127, .23], aft:[-Math.PI, .11], side:[-Math.PI/2, .035]};
  const modes = document.querySelectorAll('[data-view]');
  let [yaw,elevation] = views.oblique, zoom=1, desired=views.oblique;
  let width, height;
  const focus = new T.Vector3(.068,0,-.012);
  const nozzle = get('nozzle'), bucket = get('bucket');
  const gates = document.querySelectorAll('[data-gate]');
  const actuator = window.createWaterjetControl();
  actuator.bucket = 1;
  const command = {rudder:0,bucket:1,force:0};
  let last = 0, frame;
  function schedule() {
    if (!frame) frame=requestAnimationFrame(render);
  }
  function updateInput() {
    command.rudder = +nozzle.value*Math.PI/180;
    command.bucket = +bucket.value/100;
    get('angle').value = (+nozzle.value > 0 ? '+' : '') + nozzle.value + '°';
    get('gate').value = bucket.value+'%';
    for (const slider of [nozzle, bucket]) {
      slider.style.setProperty('--fill', 100*(+slider.value-slider.min)/(slider.max-slider.min)+'%');
    }
    for (const b of gates) b.setAttribute('aria-pressed', String(b.dataset.gate===bucket.value));
    schedule();
  }
  nozzle.oninput = bucket.oninput = updateInput;
  for (const b of gates) b.onclick = () => {bucket.value=b.dataset.gate;updateInput();};
  function setView(v) {
    desired=views[v];
    if (desired) zoom = 1;
    for (const b of modes) b.setAttribute('aria-pressed', String(b.dataset.view===v));
    schedule();
  }
  for (const b of modes) b.onclick = () => setView(b.dataset.view);
  get('reset').onclick = stage.ondblclick = () => setView('oblique');
  function resize() {
    width=innerWidth; height=innerHeight;
    renderer.setPixelRatio(Math.min(2,devicePixelRatio));
    renderer.setSize(width,height,false);
    camera.aspect=width/height;
    camera.updateProjectionMatrix();
    schedule();
  }
  function render(ms) {
    frame=0;
    const dt=Math.max(0,Math.min((ms-last)/1000,.05));
    last=ms;
    if (desired) {
      const d=desired[0]-yaw, dy=Math.atan2(Math.sin(d),Math.cos(d));
      const ease=1-Math.exp(-13*dt);
      yaw+=dy*ease;
      elevation+=(desired[1]-elevation)*ease;
      if (Math.abs(dy)+Math.abs(desired[1]-elevation)<.001) {
        [yaw,elevation]=desired;
        desired=null;
      }
    }
    actuator.update(dt,command);
    unit.setJets(actuator.angle,actuator.bucket);
    const gap=Math.abs(actuator.angle-command.rudder)+Math.abs(actuator.bucket-command.bucket);
    const top=document.querySelector('header').getBoundingClientRect().bottom;
    const bottom=document.querySelector('footer').getBoundingClientRect().top;
    const available=Math.max(.3*height,bottom-top);
    const side=Math.abs(Math.sin(yaw));
    const span=Math.max((3.85+side*.14)*height/available*.90,(3.48+side*2.74)*height/width);
    // Fit the long axis when orbiting over or below the unit.
    const lengthOnScreen = Math.abs(Math.sin(elevation)*Math.cos(yaw));
    const dist=span/zoom*(1+Math.max(0,lengthOnScreen-.21)*1.39), r=dist*Math.cos(elevation);
    focus.z = -.012 + .165 * (1 - actuator.bucket);
    camera.position.set(r*Math.cos(yaw),r*Math.sin(yaw),dist*Math.sin(elevation)).add(focus);
    camera.lookAt(focus);
    camera.setViewOffset(width,height,0,(height-top-bottom)*.5,width,height);
    floor.visible=roundedShadow.visible=elevation>.07;
    if (floor.visible) {
      const fade=Math.min(1,(elevation-.07)/.13);
      floor.material.opacity=.115*fade;
      roundedShadow.visible=fade>.3;
    }
    renderer.render(scene,camera);
    if (desired || gap>1e-6) schedule();
  }
  const pointers=new Map();
  let separation=0;
  const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));
  stage.onpointerdown=e=>{
    stage.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId,[e.clientX,e.clientY]);separation=0;
  };
  stage.onlostpointercapture=e=>{pointers.delete(e.pointerId);separation=0;};
  stage.onpointermove=e=>{
    const a=pointers.get(e.pointerId);
    if(!a)return;
    const dx=e.clientX-a[0],dy=e.clientY-a[1];
    a[0]=e.clientX; a[1]=e.clientY;
    if (pointers.size===2) {
      const [p,q]=pointers.values(), dist=Math.hypot(q[0]-p[0],q[1]-p[1]);
      if(separation>0) zoom=clamp(zoom*dist/separation,.6,3);
      separation=dist;
    } else {
      yaw-=dx*.007;elevation=clamp(elevation+dy*.007,-1.53,1.53);
      setView(null);
    }
    schedule();
  };
  stage.addEventListener('wheel',e=>{
    e.preventDefault();
    zoom=clamp(zoom*Math.exp(-e.deltaY*.001),.6,3);
    schedule();
  },{passive:false});
  addEventListener('resize',resize);
  resize();updateInput();
})();
