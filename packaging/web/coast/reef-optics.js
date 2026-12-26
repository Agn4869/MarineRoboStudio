// World-space wave refraction, sediment and attenuation for the reef transect.
(function(root){
  'use strict';
  root.createReefOptics=function(T,scene,floor,low){
    const clock={value:0},V=(...p)=>new T.Vector3(...p);
    // A periodic surface slope / photon convergence atlas. Trace one bundle
    // per cell through a rippled surface and splat bilinearly on a flat bed.
    const n=512,data=new Uint8Array(n*n*4),energy=new Float32Array(n*n);
    const waves=[[4,1,1],[2,4,.71],[-3,6,.49],[7,3,.37],[5,-8,.29],[13,6,.14],[7,14,.13],[15,-17,.075],[33,12,.048]];
    const at=(x,y)=>(x&511)+n*(y&511);
    for(let y=0;y<n;y++)for(let x=0;x<n;x++){
      let a=0,b=0;
      for(const [u,v,w] of waves){
        const f=.18*w*Math.cos((x*u+y*v)*Math.PI/256+u)*Math.pow(u*u+v*v,-.32);
        a+=u*f;b+=v*f;
      }
      const i=at(x,y)*4;
      data[i]=128+Math.max(-126,Math.min(126,a*152));data[i+1]=128+Math.max(-126,Math.min(126,b*152));
      data[i+3]=Math.random()*255;
      const px=x+a*37,py=y+b*37,k=Math.floor(px),l=Math.floor(py),s=px-k,t=py-l;
      energy[at(k,l)]+=(1-s)*(1-t);energy[at(k+1,l)]+=s*(1-t);energy[at(k,l+1)]+=(1-s)*t;energy[at(k+1,l+1)]+=s*t;
    }
    for(let y=0;y<n;y++)for(let x=0;x<n;x++){
      let a=0;
      for(let j=-2;j<=2;j++)for(let i=-2;i<=2;i++)a+=energy[at(x+i,y+j)]*(3-Math.abs(i))*(3-Math.abs(j));
      data[4*at(x,y)+2]=255*Math.min(1,a/244);
    }
    const map=new T.DataTexture(data,n,n);map.wrapS=map.wrapT=T.RepeatWrapping;
    map.magFilter=T.LinearFilter;map.minFilter=T.LinearMipmapLinearFilter;map.generateMipmaps=true;map.needsUpdate=true;
    const common={rcTime:clock,rcMap:{value:map},rcWhale:{value:V(-90,60,-5)},rcShell:{value:V()},rcDepth:{value:null}};
    // Collect occupied heights while geometry is CPU-resident. The diver
    // tests a small neighbourhood, never raycasts through all colonies.
    const heights=new Float32Array(200*420).fill(-40);
    function gather(mesh){
      const a=mesh.geometry.attributes.position.array;
      for(let i=0;i<a.length;i+=3){
        const u=Math.floor(a[i]*5)+100,v=Math.floor(a[i+1]*5)+40;
        if(u<0||u>=200||v<0||v>=420)continue;
        const index=v*200+u;
        heights[index]=Math.max(heights[index],a[i+2]);
      }
    }
    function clearance(x,y){
      let z=floor(x,y)+.38;
      const idx=(Math.floor(y*5)+40)*200+Math.floor(x*5)+100;
      for(let b=-200;b<=200;b+=200)for(let a=-1;a<=1;a++)
        z=Math.max(z,(heights[idx+b+a]??-40)+.23);
      return z;
    }
    // One sun-aligned depth bake for static colonies. The moving tips fit
    // inside the penumbra. No real-time shadow pass over the distant reef.
    function bake(renderer){
      const width=low?512:1024;
      const rt=new T.WebGLRenderTarget(width,width*2,{minFilter:T.NearestFilter,magFilter:T.NearestFilter});
      const m=new T.ShaderMaterial({side:T.DoubleSide,
        vertexShader:`varying float h;
          void main(){
            vec3 p=(modelMatrix*vec4(position,1.)).xyz;
            h=(p.z+24.)/24.;
            gl_Position=vec4((p.xy-p.z*vec2(.28,.17)-vec2(0.,29.))/vec2(18.,36.),1.-2.*h,1.);
          }`,
        fragmentShader:`varying float h;void main(){gl_FragColor=vec4(floor(h*255.)/255.,fract(h*255.),0.,1.);}`
      });
      const saved=[],base=scene.background,target=renderer.getRenderTarget();
      scene.background=new T.Color(0);scene.overrideMaterial=m;
      scene.traverse(o=>{if(o.isMesh||o.isPoints){saved.push([o,o.visible,o.frustumCulled]);o.visible=o.material.vertexColors===true;if(o.visible)gather(o);o.frustumCulled=false;}});
      renderer.setRenderTarget(rt);renderer.render(scene,new T.Camera());renderer.setRenderTarget(target);
      for(const [o,v,f] of saved){o.visible=v;o.frustumCulled=f;}
      scene.background=base;scene.overrideMaterial=null;
      m.dispose();common.rcDepth.value=rt.texture;
    }
    const head='uniform float rcTime;uniform sampler2D rcMap;uniform vec3 rcWhale,rcShell;uniform sampler2D rcDepth;varying vec3 rcP;\n';
    // Integrate sun shafts at several positions along the ray. Both the sky
    // and geometry converge on the same in-scattered light at the horizon.
    const column=`
      vec3 waterColumn(vec3 d,float len){
        float h=smoothstep(-.6,.82,d.z);
        vec3 tint=mix(vec3(.0012,.032,.097),vec3(.006,.207,.48),h);
        float deep=smoothstep(3.,16.,-cameraPosition.z);
        tint*=mix(vec3(1.,1.,1.05),vec3(.38,.4,.65),deep);
        vec2 origin=cameraPosition.xy-vec2(.28,.17)*cameraPosition.z;
        vec2 slope=(d.xy-vec2(.28,.17)*d.z)*min(len,16.);
        float shaft=0.;
        for(int i=0;i<4;i++){
          vec2 uv=origin+slope*(.16+.225*float(i));
          vec2 band=texture2D(rcMap,uv*vec2(.025,.038)+rcTime*vec2(.002,.003)).rg-.5;
          shaft+=band.x+.68*band.y;
        }
        vec2 axis=slope/max(length(slope),.001);
        float fringe=texture2D(rcMap,origin*.035+axis*vec2(.77,.53)+.0045*rcTime).g;
        float flicker=texture2D(rcMap,origin*.065+axis*vec2(1.18,.84)+.006*rcTime).b;
        float shafts=smoothstep(.1,1.,flicker*.48+fringe*.74+shaft*.19);
        tint*=clamp(.935+.128*shaft+.157*shafts,.77,1.29);
        float facing=max(0.,dot(d,normalize(vec3(.28,.17,1.))));
        return tint+vec3(.012,.065,.108)*pow(facing,6.)*(1.+shaft*.32);
      }
    `;
    const shade=`
      float reefMask(vec2 uv,float z){
        vec2 h=texture2D(rcDepth,uv).xy;
        return smoothstep(.025,.119,dot(h,vec2(24.,24./255.))-24.-z);
      }
    `;
    function finish(m){
      const before=m.onBeforeCompile,key=m.customProgramCacheKey();
      m.customProgramCacheKey=()=>key+'|reef-light2';
      m.onBeforeCompile=(shader,gpu)=>{
        before.call(m,shader,gpu);Object.assign(shader.uniforms,common);
        shader.vertexShader='varying vec3 rcP;\n'+shader.vertexShader.replace('#include <project_vertex>',`
          vec4 rcPoint=vec4(transformed,1.);
          #ifdef USE_INSTANCING
            rcPoint=instanceMatrix*rcPoint;
          #endif
          rcP=(modelMatrix*rcPoint).xyz;
          #include <project_vertex>`);
        shader.fragmentShader=head+column+shade+shader.fragmentShader.replace('#include <output_fragment>',`
          vec3 pathTo=rcP-cameraPosition;
          float rayLen=length(pathTo);
          vec3 rdReef=pathTo/max(rayLen,.001);
          vec2 sunUV=rcP.xy-rcP.z*vec2(.28,.17);
          float dReef=max(0.,-rcP.z);
          vec2 adv=texture2D(rcMap,sunUV*.071+rcTime*vec2(.006,.014)).xy-.5;
          vec2 cUv=sunUV*.113+.068*adv;
          vec2 cDrift=rcTime*vec2(.008,.014);
          float glint=texture2D(rcMap,cUv+cDrift).b;
          float small=texture2D(rcMap,cUv.yx*.79-cDrift.yx).b;
          float lightSide=max(0.,dot(normal,mat3(viewMatrix)*vec3(.25,.16,.94)));
          vec2 footprint=(rcP.xy-rcWhale.xy-.18*(rcP.z-rcWhale.z))*vec2(.20,.59);
          float umbra=(1.-smoothstep(.36,1.52,length(footprint)))*smoothstep(.98,2.2,rcWhale.z-rcP.z);
          float wavering=(glint+small-.55)*exp(-dReef*.064)*(1.-smoothstep(11.,29.,rayLen));
          vec2 shadowUV=(sunUV-vec2(0.,29.))/vec2(36.,72.)+.5;
          vec2 q=vec2(.00066,.00033);
          float occ=.25*(reefMask(shadowUV+q,rcP.z)+reefMask(shadowUV-q,rcP.z)
                    +reefMask(shadowUV+vec2(-q.x,q.y),rcP.z)+reefMask(shadowUV+vec2(q.x,-q.y),rcP.z));
          vec2 shadowTurtle=(sunUV-rcShell.xy+rcShell.z*vec2(.28,.17))*vec2(1.87,1.52);
          float shell=(1.-smoothstep(.52,1.46,length(shadowTurtle)))*smoothstep(.49,1.3,rcShell.z-rcP.z);
          outgoingLight*=max(.29,1.+1.03*wavering*(.17+.83*lightSide))*(1.-.7*umbra)*(1.-.55*shell)
                        *(1.-.58*occ);
          outgoingLight*=mix(vec3(1.09,1.04,1.03),vec3(.43,.73,.89),smoothstep(2.,18.,dReef));
          vec3 through=exp(-vec3(.121,.073,.054)*rayLen);
          vec3 scatter=waterColumn(rdReef,rayLen);
          outgoingLight=mix(scatter,outgoingLight,through);
          #include <output_fragment>`);
      };
      return m;
    }
    const ground=new T.PlaneGeometry(94,172,low?165:310,low?318:570);
    const attr=ground.attributes.position;
    for(let k=0;k<attr.count;k++){const x=attr.getX(k),y=attr.getY(k)+45;attr.setXYZ(k,x,y,floor(x,y));}
    ground.computeVertexNormals();
    const sand=new T.MeshPhongMaterial({color:0xffe0b1,shininess:5,specular:0x080705});
    sand.customProgramCacheKey=()=>'sand2';
    sand.onBeforeCompile=s=>{
      s.fragmentShader=s.fragmentShader.replace('#include <color_fragment>',`
        #include <color_fragment>
        vec2 sandUV=rcP.xy;
        vec2 sandNoise=texture2D(rcMap,sandUV*.057).rg-.5;
        float grains=texture2D(rcMap,sandUV*.57).a;
        float channel=abs(rcP.x-2.6*sin(rcP.y*.105));
        float wavePhase=rcP.y*23.+3.8*sin(rcP.x*1.73+rcP.y*.87)+sin(rcP.x*5.)*.6+sandNoise.x*2.7;
        float ridge=.065*cos(wavePhase)-.045*sin(2.*wavePhase);
        float sandShine=1.+ridge*(1.-smoothstep(.6,3.,fwidth(wavePhase)))+.46*(grains-.5);
        float fringe=smoothstep(1.25,3.6,channel+.47*sandNoise.y);
        float scour=texture2D(rcMap,sandUV*.186+.07*sandNoise).g;
        float pitting=smoothstep(.56,.94,scour+.17*grains)*(.18+fringe*.28);
        diffuseColor.rgb*=.49*sandShine*(1.+sandNoise.y*.33-pitting)*mix(vec3(1.),vec3(.26,.35,.34),fringe);
      `);
    };
    const bed=new T.Mesh(ground,finish(sand));bed.receiveShadow=true;scene.add(bed);
    const ceiling=new T.Mesh(new T.PlaneGeometry(220,250,168,184),new T.ShaderMaterial({
      side:T.DoubleSide,uniforms:common,
      vertexShader:head+`void main(){
        rcP=(modelMatrix*vec4(position,1.)).xyz;
        rcP.z+=.10*sin(.87*rcP.y+.53*rcP.x+rcTime*1.6)+.053*sin(1.2*rcP.x-rcP.y*.74-rcTime*1.82);
        gl_Position=projectionMatrix*viewMatrix*vec4(rcP,1.);
      }`,
      fragmentShader:head+column+`void main(){
        vec3 d=rcP-cameraPosition;
        float dist=length(d);d/=dist;
        vec2 uv=rcP.xy;
        vec2 a=texture2D(rcMap,uv*.095+vec2(.024,-.011)*rcTime).rg-.5;
        vec2 b=texture2D(rcMap,uv.yx*.254+vec2(.014,.038)*rcTime).gr-.5;
        vec2 c=texture2D(rcMap,uv*.81-rcTime*.045).rg-.5;
        vec3 N=normalize(vec3(.44*a+.255*b+.11*c,-1.));
        float mu=max(0.,-dot(N,d));
        float windowLight=smoothstep(.619,.695,mu);
        vec3 sun=normalize(vec3(.23,.13,1.));
        vec3 skyRay=refract(d,N,1.333);
        float sunDist=max(0.,dot(d,sun));
        float disc=max(0.,dot(skyRay,normalize(vec3(.31,.174,1.))));
        vec3 sky=mix(vec3(.51,.85,.94),vec3(.1,.355,.68),max(0.,skyRay.z));
        sky+=vec3(1.,.963,.87)*(pow(disc,260.)*6.+pow(disc,25.)*.96);
        vec3 trapped=mix(vec3(.004,.048,.092),vec3(.018,.28,.355),smoothstep(.32,.84,mu-.22*b.x));
        vec3 oc=mix(trapped,sky,windowLight);
        oc+=vec3(1.,.97,.89)*(.9*pow(sunDist,126.)+.25*pow(sunDist,18.));
        vec3 sea=waterColumn(d,dist);
        oc=mix(sea,oc,exp(-dist*vec3(.098,.072,.053))*(1.-smoothstep(26.,64.,dist)));
        float rim=pow(max(0.,1.-abs(mu-.67)*5.),3.)*smoothstep(.67,.95,disc+.55);
        oc+=vec3(.76,.97,.99)*rim*.45*exp(-dist*.092);
        gl_FragColor=vec4(oc,1.);
        #include <encodings_fragment>
      }`
    }));
    ceiling.position.y=42;scene.add(ceiling);
    const horizon=new T.Mesh(new T.SphereGeometry(124,32,16),new T.ShaderMaterial({
      side:T.BackSide,depthWrite:false,uniforms:common,
      vertexShader:head+`void main(){
        rcP=position;
        gl_Position=projectionMatrix*viewMatrix*vec4(cameraPosition+position,1.);
      }`,
      fragmentShader:head+column+`void main(){
        gl_FragColor=vec4(waterColumn(normalize(rcP),125.),1.);
        #include <encodings_fragment>
      }`
    }));
    horizon.frustumCulled=false;horizon.renderOrder=10;scene.add(horizon);
    // Gentle drifting, subpixel detritus, no billboard sheets.
    const pg=new T.BufferGeometry(),dust=new Float32Array((low?480:1330)*3);
    for(let i=0;i<dust.length;i++)dust[i]=Math.random()-.5;
    pg.setAttribute('position',new T.BufferAttribute(dust,3));
    const particles=new T.Points(pg,new T.ShaderMaterial({
      transparent:true,depthWrite:false,uniforms:common,
      vertexShader:`uniform float rcTime;varying float vis;
        void main(){
          vec3 p=position*21.+vec3(.08*rcTime,.09*sin(rcTime*.57+position.y*23.),.054*rcTime);
          p=mod(p-cameraPosition+10.5,21.)-10.5;
          float dist=length(p);
          vis=(1.-smoothstep(2.,10.,dist))*.27*smoothstep(.25,1.,dist);
          gl_Position=projectionMatrix*viewMatrix*vec4(cameraPosition+p,1.);
          gl_PointSize=clamp(7./dist,1.,4.);
        }`,
      fragmentShader:`varying float vis;void main(){gl_FragColor=vec4(.72,.94,1.,vis*(1.-smoothstep(.03,.47,length(gl_PointCoord-.5))));}`
    }));
    particles.frustumCulled=false;scene.add(particles);
    return {finish,bake,clearance,update(t,animal,shell){clock.value=t;common.rcWhale.value.copy(animal);if(shell)common.rcShell.value.copy(shell);}};
  };
})(window);
