/* AgnSim Lite ENU viewport. Everything, including Three.js, is served from disk. */
'use strict';
(() => {
  window.ready = false;
  window.renderError = '';
  window.frameCount = 0;
  const status = document.getElementById('status');
  function fail(error) {
    window.ready = false;
    window.renderError = String(error.message || error);
    status.style.display = 'flex';
    status.textContent = '海域载入失败 · ' + window.renderError;
    console.error(window.renderError);
  }
  window.addEventListener('error', event => fail(event.error || event.message));
  const T = window.THREE;
  if (!T) return fail('缺少 three.min.js');
  const scene = new T.Scene();
  if(location.protocol==="http:") window.marineScene=scene;
  const camera = new T.PerspectiveCamera(55, 1, .14, 5100);
  if(location.protocol==="http:") window.marineCamera=camera;
  camera.up.set(0, 0, 1);
  const renderer = new T.WebGLRenderer({antialias: true, powerPreference: 'high-performance'});
  renderer.outputEncoding = T.sRGBEncoding;
  renderer.domElement.addEventListener('webglcontextlost', event => {
    event.preventDefault();
    fail('图形驱动已断开，请重新打开窗口');
  });
  document.body.appendChild(renderer.domElement);
  const models = new Map(), maps = new Map();
  const skyLight = new T.HemisphereLight(0xd9efff, 0x758178, .92);
  skyLight.position.set(0, 0, 1);
  const sun = new T.DirectionalLight(0xfff0d6, 1.03);
  sun.position.set(-.42, -.52, .74).normalize();
  scene.add(skyLight, sun);
  scene.fog = new T.FogExp2(0xc3dbe4, .00145);
  const clock = {value: 0};
  // A small tile of independent channels gives each octave a different slope.
  // Mipmaps remove distant ripples before they can alias into parallel bands.
  const noise=new Uint8Array(256*256*4);
  let seed=76384;
  for(let i=0;i<noise.length;i++){
    seed=(Math.imul(1664525,seed)+1013904223)>>>0;
    noise[i]=seed>>>24;
  }
  const tile=new T.DataTexture(noise,256,256,T.RGBAFormat);
  tile.wrapS=tile.wrapT=T.RepeatWrapping;
  tile.magFilter=T.LinearFilter;
  tile.minFilter=T.LinearMipmapLinearFilter;
  tile.generateMipmaps=tile.needsUpdate=true;
  const waveField = window.WaveDynamics ? new window.WaveDynamics.WaveField({hs: 1.0, tp: 6.5, dirDeg: 25}) : null;
  const waveUniforms = window.WaveDynamics ? window.WaveDynamics.WaveField.createUniforms() : {uWaveData1: {value: []}, uWaveData2: {value: []}};
  if (waveField) waveField.fillUniforms(waveUniforms);
  const surfaceFollowers = waveField ? {
    asv: new window.WaveDynamics.VerticalWaveFollower({length: 4.8, beam: 1.8}),
    sailboat: new window.WaveDynamics.VerticalWaveFollower({length: 6.2, beam: 2.1, omegaRoll: 2.6, zetaRoll: 0.22})
  } : {};
  const common = {seconds: clock, sunlight: {value: sun.position.clone()}, noiseTile:{value:tile}, ...waveUniforms};
  const atmosphere = `
    uniform float seconds;
    uniform vec3 sunlight;
    varying vec3 location;
    vec3 skyColor(vec3 d) {
      float up = max(0., d.z);
      float haze = exp(-4.2 * up);
      vec3 clear = mix(vec3(.103,.336,.615), vec3(.48,.67,.804), haze);
      float s = max(0., dot(d, sunlight));
      return clear + vec3(1.,.855,.65) * (.18*pow(s,12.) + 1.4*pow(s,440.));
    }
    vec3 depthColor(vec3 d) {
      return mix(vec3(.004,.045,.075),vec3(.04,.32,.395),smoothstep(-.8,1.,d.z));
    }
  `;
  const projection = `
    varying vec3 location;
    void main() {
      location=(modelMatrix*vec4(position,1.)).xyz;
      gl_Position=projectionMatrix * viewMatrix * vec4(location,1.);
    }
  `;
  const oceanVertex = `
    uniform float seconds;
    uniform vec4 uWaveData1[6];
    uniform vec4 uWaveData2[6];
    varying vec3 location;
    varying vec2 waveSlope;
    void main() {
      vec3 worldPos = (modelMatrix * vec4(position, 1.)).xyz;
      float dz = 0.;
      vec2 slope = vec2(0.);
      float distAtten = 1. - smoothstep(450., 1600., length(worldPos.xy - cameraPosition.xy));
      for (int i = 0; i < 6; i++) {
        vec4 d1 = uWaveData1[i];
        vec4 d2 = uWaveData2[i];
        float amp = d1.z * distAtten;
        if (amp > 0.0001) {
          float k = d1.w;
          float omega = d2.x;
          float phase = d2.z;
          float theta = k * dot(d1.xy, worldPos.xy) - omega * seconds + phase;
          float c = cos(theta);
          float s = sin(theta);
          dz += amp * s;
          slope += (amp * k * c) * d1.xy;
        }
      }
      worldPos.z += dz;
      location = worldPos;
      waveSlope = slope;
      gl_Position = projectionMatrix * viewMatrix * vec4(worldPos, 1.);
    }
  `;
  const sky = new T.Mesh(new T.SphereGeometry(3000, 30, 16),new T.ShaderMaterial({
    uniforms:common, vertexShader:projection, side:T.BackSide, depthWrite:false,
    fragmentShader:atmosphere + `
      void main(){
        vec3 d=normalize(location-cameraPosition);
        gl_FragColor=vec4(cameraPosition.z<0. ? depthColor(d) : skyColor(d),1.);
        #include <encodings_fragment>
      }`
  }));
  sky.renderOrder = -100;
  scene.add(sky);
  // Evaluate Gerstner vertex waves + micro-ripples in metres, attenuating sub-pixel waves in the distance.
  const ocean = new T.Mesh(new T.PlaneGeometry(4300,4300,160,160),new T.ShaderMaterial({
    uniforms:common, vertexShader:oceanVertex, transparent:true, depthWrite:false, side:T.DoubleSide,
    fragmentShader:atmosphere + `
      uniform sampler2D noiseTile;
      varying vec2 waveSlope;
      void main(){
        vec3 v=normalize(cameraPosition-location);
        float dist=distance(cameraPosition,location);
        vec2 p=location.xy;
        float t=seconds;
        vec2 warp=texture2D(noiseTile,(p*.117+vec2(.12,-.06)*t)/256.).rg*2.-1.;
        vec2 q=p+warp*1.65;
        vec2 longWave=texture2D(noiseTile,(mat2(.24,.18,-.13,.54)*q+vec2(.32,-.4)*t)/256.).ba*2.-1.;
        vec2 shortWave=texture2D(noiseTile,(mat2(.79,-.35,.44,1.37)*q+vec2(.57,-.76)*t)/256.).rg*2.-1.;
        vec2 wind=texture2D(noiseTile,(mat2(1.22,1.53,-.86,3.55)*q+vec2(-.43,-1.2)*t)/256.).ba*2.-1.;
        vec2 slope=waveSlope+.026*warp+.063*longWave+.069*shortWave+.068*wind;
        vec3 n=normalize(vec3(slope,1.));
        float facing=clamp(abs(dot(v,n)),0.,1.);
        float f=pow(1.-facing,4.);
        vec3 r=reflect(-v,n);
        float glint=pow(max(0.,dot(r,sunlight)),220.);
        vec3 color=mix(vec3(.013,.116,.166),vec3(.025,.214,.242),.45+.25*warp.y+.14*longWave.x);
        color=mix(color,skyColor(r),.06+.55*f)+vec3(1.,.944,.82)*glint*.8;
        float mist=1.-exp(-.00000062*dist*dist);
        color=mix(color,skyColor(-v),mist);
        float alpha=mix(.63,1.,max(mist,f));
        if(cameraPosition.z < 0.){
          float shafts=.52+.22*warp.x+.17*longWave.y+.13*shortWave.y;
          color=mix(depthColor(-v),vec3(.19,.63,.71),facing*shafts);
          color=mix(color,vec3(.008,.114,.162),smoothstep(24.,100.,dist));
          alpha=1.;
        }
        gl_FragColor=vec4(color,alpha);
        #include <encodings_fragment>
      }`
  }));
  ocean.renderOrder = 10;
  scene.add(ocean);

  function loadFile(path,type) {
    // Qt 5's Chromium supports file URLs in XHR but not in fetch().
    return new Promise((resolve,reject) => {
      const req=new XMLHttpRequest();
      req.open('GET',path,true);
      req.responseType=type;
      req.onload=()=> (req.status===0 || req.status===200) && req.response
        ? resolve(req.response) : reject(new Error('无法读取 '+path));
      req.onerror=()=>reject(new Error('本地资源不可用 '+path));
      req.send();
    });
  }
  const loader=new T.TextureLoader();
  function texture(path, color) {
    if(!path) return null;
    if(!maps.has(path)) maps.set(path,new Promise((resolve,reject)=>{
      loader.load(path, map=>{
        map.wrapS=map.wrapT=T.RepeatWrapping;
        map.encoding=color ? T.sRGBEncoding : T.LinearEncoding;
        map.anisotropy=Math.min(4,renderer.capabilities.getMaxAnisotropy());
        resolve(map);
      },undefined,()=>reject(new Error('纹理载入失败 '+path)));
    }));
    return maps.get(path);
  }
  const toColor=(rgb)=>new T.Color().fromArray(rgb);
  async function addMesh(group,m,buffers) {
    const [buf,map,normalMap]=await Promise.all([
      buffers.get(m.file),texture(m.texture,true),texture(m.normalMap,false)
    ]);
    const data=new T.InterleavedBuffer(new Float32Array(buf,m.offset,m.count*8),8);
    const geo=new T.BufferGeometry();
    for (const [key,size,offset] of [['position',3,0],['normal',3,3],['uv',2,6]])
      geo.setAttribute(key,new T.InterleavedBufferAttribute(data,size,offset));
    geo.computeBoundingSphere();
    const roughness=m.roughness==null ? .75 : m.roughness;
    const material=new T.MeshPhongMaterial({
      color:toColor(m.color || [1,1,1]), map,normalMap,
      normalScale:new T.Vector2(.58,.58), shininess:4+60*(1-roughness),
      specular:new T.Color().setScalar(.02+.21*(m.metalness || 0)),
      emissive:toColor(m.emissive || [0,0,0]),
      alphaTest:m.alphaTest || 0, side:m.doubleSided ? T.DoubleSide : T.FrontSide
    });
    material.onBeforeCompile=shader=>{
      shader.uniforms.seaTime=clock;
      shader.vertexShader='varying vec3 seaPoint;\n'+shader.vertexShader.replace('#include <project_vertex>',
        '#include <project_vertex>\nseaPoint=(modelMatrix*vec4(transformed,1.)).xyz;');
      shader.fragmentShader='varying vec3 seaPoint; uniform float seaTime;\n'+shader.fragmentShader.replace('#include <output_fragment>',`
        if(seaPoint.z < 0.) {
          float depth = -seaPoint.z;
          float pathLength = cameraPosition.z >= 0. ? length(vViewPosition)*depth/(depth+cameraPosition.z) : length(vViewPosition);
          vec2 p=seaPoint.xy;
          float ripple = sin(p.x*1.7+sin(p.y*2.+seaTime*.63))+sin(p.y*2.5+cos(p.x+seaTime*.82));
          float caustic = .26*pow(1.-abs(ripple)*.49,7.);
          outgoingLight*=vec3(.64,.97,1.08)*(.97+caustic);
          outgoingLight=mix(outgoingLight,vec3(.009,.135,.18),1.-exp(-.028*pathLength));
        }
        #include <output_fragment>`);
    };
    if(group.name==='surfaced_submarine'){
      material.color.multiplyScalar(1.38);
      material.specular.setRGB(.17,.22,.23);
      material.shininess=32;
    }
    const obj=new T.Mesh(geo,material);
    obj.name=m.name || '';
    if(m.skin){obj.userData.skin=m.skin;obj.visible=m.skin==='survey'}
    group.add(obj);
  }
  let current={eye:[-116,-122,37],target:[-69,-65,0],time:0};
  const joints=[];
  function mountEquipment(){
    const work=models.get('workrov'), drone=models.get('drone');
    if(!work||!drone)return;
    for(const part of models.get('bluerov2').children)work.add(part.clone());
    const jaw=work.getObjectByName('jaw');
    const twin=jaw.clone();
    work.add(twin);
    for(const [part,sign] of [[jaw,-1],[twin,1]]){
      part.position.set(.334,sign*.012,-.088);
      part.rotation.order='ZYX';
      part.rotation.x=sign===1?Math.PI:0;
      joints.push(()=>part.rotation.z=sign*((current.grip??.65)*.91-.14));
    }
    for(const sign of [-1,1]){
      const prop=drone.getObjectByName(sign===1?'prop2':'prop0');
      const other=prop.clone();
      drone.add(other);
      prop.position.set(.174,sign*.174,.06);
      other.position.set(-.174,-sign*.174,.06);
      joints.push(()=>prop.rotation.z=other.rotation.z=sign*clock.value*12);
    }
  }
  let pending=false, lastWaveTime=0;
  function pose(name,values,dt) {
    const obj=models.get(name);
    if(!obj || !values) return;
    let z = values[2] || 0;
    let pitch = values[4] || 0;
    let roll = values[5] || 0;
    const follower = surfaceFollowers[name];
    if (follower && waveField && dt > 0) {
      const w = follower.update(waveField, values[0] || 0, values[1] || 0, values[3] || 0, clock.value, dt);
      z += w.z;
      pitch += w.pitch;
      roll += w.roll;
    }
    obj.position.set(values[0] || 0, values[1] || 0, z);
    obj.rotation.set(roll, pitch, values[3] || 0, 'ZYX');
  }
  function draw(){
    pending=false;
    if(!window.ready) return;
    camera.position.fromArray(current.eye);
    camera.lookAt(new T.Vector3().fromArray(current.target));
    sky.position.copy(camera.position);
    ocean.position.set(camera.position.x,camera.position.y,0);
    const below=camera.position.z<0;
    scene.fog.color.setHex(below ? 0x155c70 : 0xd3e7ef);
    scene.fog.density=below ? .016 : .00085;
    skyLight.intensity=below ? 1.12 : .92;
    sun.intensity=below ? 1.54 : 1.03;
    const nextTime = Number(current.time || 0)%3600;
    const dt = lastWaveTime > 0 ? Math.min(0.05, Math.max(0, nextTime - lastWaveTime)) : 0.016;
    lastWaveTime = nextTime;
    clock.value = nextTime;
    pose('asv',current.boat,dt);
    pose('surfaced_submarine',current.sub,dt);
    pose('bluerov2',current.blue,dt);
    pose('workrov',current.work,dt);
    pose('drone',current.drone,dt);
    for(const update of joints)update();
    const sub=models.get('surfaced_submarine');
    if(sub)for(const part of sub.children)
      if(part.userData.skin)part.visible=part.userData.skin===(current.skin||'survey');
    pose('sailboat',current.sail,dt);
    renderer.render(scene,camera);
    window.frameCount++;
  }
  window.renderFrame=frame=>{
    Object.assign(current,frame);
    if(window.ready && !pending){ pending=true; requestAnimationFrame(draw); }
  };
  function resize(){
    const w=Math.max(1,innerWidth),h=Math.max(1,innerHeight);
    renderer.setPixelRatio(Math.min(devicePixelRatio,1.5,Math.sqrt(1600000/(w*h))));
    renderer.setSize(w,h,false);
    camera.aspect=w/h;
    camera.updateProjectionMatrix();
    window.renderFrame({});
  }
  window.addEventListener('resize',resize);
  resize();
  async function init(){
    const manifest=JSON.parse(await loadFile('scene.json','text'));
    const buffers=new Map();
    const jobs=[];
    for(const model of manifest.models){
      if(model.name==='water') continue;
      const group=new T.Group();
      models.set(model.name,group);
      const p=model.pose || [0,0,0,0,0,0];
      group.name=model.name;
      group.position.fromArray(p);
      group.rotation.set(p[3],p[4],p[5],'ZYX');
      scene.add(group);
      for(const m of model.meshes){
        if(!buffers.has(m.file)) buffers.set(m.file,loadFile(m.file,'arraybuffer'));
        jobs.push(addMesh(group,m,buffers));
      }
    }
    await Promise.all(jobs);
    mountEquipment();
    status.style.display='none';
    window.ready=true;
    draw();
  }
  init().catch(fail);
})();
