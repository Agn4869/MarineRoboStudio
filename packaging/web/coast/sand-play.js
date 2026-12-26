// Lighthouse Island. Interaction lives on the same ENU shoreline as G1.
(function(root){
  'use strict';
  const {W,H,X,Y,DX,DT}=root.SandField;
  const N=W*H, clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
  const el=id=>document.getElementById(id);
  function makePatch(ctx,common,field){
    const {T,env,scene}=ctx;
    const group=new T.Group();
    group.name='Lighthouse • intertidal sand';
    scene.add(group);
    function grid(){
      const geo=new T.PlaneGeometry((W-1)*DX,(H-1)*DX,W-1,H-1);
      // Reindex south to north, preserving the upward winding.
      const p=geo.attributes.position,uv=geo.attributes.uv;
      for(let k=0;k<N;k++){
        const x=X+(k%W)*DX,y=Y+((k/W)|0)*DX;
        p.setXYZ(k,x,y,0);
        uv.setXY(k,.5+x/192,.5+y/192);
      }
      const idx=geo.index.array;
      for(let i=0;i<idx.length;i+=3){const a=idx[i];idx[i]=idx[i+1];idx[i+1]=a;}
      geo.setAttribute('color',new T.BufferAttribute(new Float32Array(3*N),3));
      return geo;
    }
    // Fine grooves live in a local relief texture, so handwriting can be
    // finer than the hydraulic cells without increasing the water mesh cost.
    const paper=document.createElement('canvas'), ink=paper.getContext('2d');
    const ppm=80;
    paper.width=Math.round((W-1)*DX*ppm);paper.height=Math.round((H-1)*DX*ppm);
    const engraving=new T.CanvasTexture(paper);
    engraving.generateMipmaps=false;engraving.minFilter=T.LinearFilter;
    const marks=[],history=[];
    function paint(mark){
      if(mark.reset)ink.clearRect(0,0,paper.width,paper.height);
      else {
        const {x,y,r,word,erase,from}=mark;
        ink.save();
        ink.translate((x-X)*ppm,paper.height-(y-Y)*ppm);
        ink.rotate(Math.PI+.122);
        ink.globalCompositeOperation=erase?'destination-out':'source-over';
        ink.fillStyle=ink.strokeStyle='white';
        if(word){
          ink.textAlign='center';ink.textBaseline='middle';
          ink.font='bold '+Math.round(r*ppm)+'px "KaiTi","STKaiti","Microsoft YaHei",sans-serif';
          ink.fillText(word,0,0,ppm*11.5);
        }else if(from){
          ink.resetTransform();ink.lineWidth=r*2*ppm;ink.lineCap='round';
          ink.beginPath();ink.moveTo((from.x-X)*ppm,paper.height-(from.y-Y)*ppm);
          ink.lineTo((x-X)*ppm,paper.height-(y-Y)*ppm);ink.stroke();
        }else{
          ink.beginPath();ink.arc(0,0,r*ppm,0,Math.PI*2);ink.fill();
        }
        ink.restore();
      }
      engraving.needsUpdate=true;
    }
    function draw(mark){
      if(mark.erase){
        const prev=marks[marks.length-1];
        if(!prev||prev.reset)return;
        if(prev.erase&&prev.r===mark.r&&Math.hypot(mark.x-prev.x,mark.y-prev.y)<.015)return;
      }
      marks.push(mark);paint(mark);
    }
    function remember(){
      field.remember();
      if(history.length===12)history.shift();
      history.push(marks.length);
    }
    function undo(){
      if(!field.undo())return false;
      marks.length=history.pop();
      ink.clearRect(0,0,paper.width,paper.height);marks.forEach(paint);engraving.needsUpdate=true;
      return true;
    }
    const source=env.bottomMaterial;
    const sand=new T.Mesh(grid(),new T.MeshPhongMaterial({
      map:source.map,normalMap:source.normalMap,normalScale:new T.Vector2(.88,.88),
      vertexColors:true,specular:0x12100c,shininess:10
    }));
    sand.receiveShadow=true;
    sand.material.onBeforeCompile=shader=>{
      shader.uniforms.beachAO=env.ao;
      shader.uniforms.engraving={value:engraving};
      shader.uniforms.sandBounds=env.sandBounds;
      shader.vertexShader='varying vec3 atSand;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\natSand=position;');
      shader.fragmentShader='varying vec3 atSand;uniform sampler2D beachAO,engraving;uniform vec4 sandBounds;\n'+shader.fragmentShader.replace(
        '#include <output_fragment>',`
          vec2 uvSand=(atSand.xy-sandBounds.xy)/(sandBounds.zw-sandBounds.xy);
          vec2 texel=vec2(1./${paper.width}.,1./${paper.height}.);
          float mark=texture2D(engraving,uvSand).a;
          float lip=texture2D(engraving,uvSand-texel*1.36).a-texture2D(engraving,uvSand+texel*1.36).a;
          outgoingLight*=max(.12,1.-.53*mark+.68*lip);
          float grain=fract(52.982*fract(dot(atSand.xy*866.,vec2(.06711,.00583))));
          outgoingLight*=mix(.888,1.108,grain)*texture2D(beachAO,atSand.xy/192.+.5).r;
          #include <output_fragment>`);
    };
    const sea=new T.Mesh(grid(),new T.ShaderMaterial({
      transparent:true,depthWrite:false,side:T.DoubleSide,vertexColors:true,
      uniforms:{noiseTile:common.noiseTile,seconds:common.seconds,sunlight:common.sunlight,
        nightMode:common.nightMode,dusk:common.dusk,sandBounds:env.sandBounds},
      vertexShader:`
        varying vec3 state,world,waterN;
        void main(){
          state=color;world=position;waterN=normal;
          gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);
        }`,
      fragmentShader:`
        varying vec3 state,world,waterN;
        uniform sampler2D noiseTile;
        uniform float seconds,nightMode,dusk;
        uniform vec3 sunlight;uniform vec4 sandBounds;
        void main(){
          float h=state.x;
          if(h<.002)discard;
          vec2 p=world.xy;
          float t=seconds;
          vec2 a=texture2D(noiseTile,p*.134+vec2(.019,-.081)*t).rg-.5;
          vec2 b=texture2D(noiseTile,p.yx*.49+vec2(-.053,.033)*t+.075*a).gr-.5;
          vec2 c=texture2D(noiseTile,p*1.27+.057*b-.038*t).rg-.5;
          vec3 n=normalize(waterN);
          if(n.z<0.)n=-n;
          vec3 v=normalize(cameraPosition-world);
          n=normalize(mix(vec3(0.,0.,1.),n,.33)+vec3(.24*a+.13*b+.068*c,0.));
          vec3 halfV=normalize(v+sunlight);
          float sun=pow(max(.0,dot(n,halfV)),112.);
          float f=pow(1.-max(0.,dot(n,v)),3.);
          float depth=1.-exp(-2.8*h);
          vec3 sea=mix(vec3(.266,.749,.719),vec3(.014,.36,.47),depth);
          sea+=vec3(.063,.067,.073)*(.4+1.16*a.x+.76*b.x+.45*c.x)+f*.32;
          sea+=sun*.57;
          float foamLine=1.-smoothstep(.008,.106,h+.066*a.x);
          float bubbles=.48+.64*b.x+.66*c.x+.43*a.y;
          float wave=smoothstep(.0004,.009,state.z);
          float froth=(foamLine*(.53+.53*wave)+state.y*.94)*smoothstep(.04,.88,bubbles);
          float foam=clamp(froth,0.,1.);
          sea=mix(sea,vec3(.91,1.,1.),foam);
          sea*=mix(vec3(1.),vec3(1.,.69,.53),dusk)*mix(vec3(1.),vec3(.17,.26,.39),nightMode);
          float alpha=smoothstep(.002,.027,h)*clamp(.34+.54*depth+.51*foam+.38*sun,0.,.98);
          vec2 margin=min(p-sandBounds.xy,sandBounds.zw-p);
          gl_FragColor=vec4(sea,alpha*smoothstep(0.,1.28,min(margin.x,margin.y)));
        }`
    }));
    sea.renderOrder=11;sea.material.forceSinglePass=true;
    sand.frustumCulled=sea.frustumCulled=false;
    group.add(sand,sea);
    const marker=new T.Mesh(new T.RingGeometry(.959,1,80),new T.MeshBasicMaterial({
      color:0xfff5c4,transparent:true,depthTest:false,depthWrite:false,opacity:.94,side:T.DoubleSide
    }));
    marker.visible=false;marker.renderOrder=110;marker.frustumCulled=false;
    const circle=marker.geometry.attributes.position.clone();
    const rockMat=new T.MeshPhongMaterial({map:env._texture('coast/rock_Diffuse.jpg'),color:0xaaa8a2,
      normalMap:env._texture('coast/rock_nor_gl.jpg',1,false),shininess:9});
    const stones=new T.InstancedMesh(env.footingFull,rockMat,32);
    stones.frustumCulled=false;stones.count=0;
    const dummy=new T.Object3D();
    const particles=new T.BufferGeometry(), pos=new T.BufferAttribute(new Float32Array(96*3),3);
    const colors=new T.BufferAttribute(new Float32Array(96*3),3);
    particles.setAttribute('position',pos);particles.setAttribute('color',colors);
    const spray=new T.Points(particles,new T.PointsMaterial({size:.024,vertexColors:true,transparent:true,opacity:.86,depthWrite:false}));
    spray.frustumCulled=false;spray.renderOrder=12;
    const motes=[];let last=0;
    for(let i=0;i<pos.count;i++){motes.push({life:0});pos.setZ(i,-50);}
    const pebble=new T.Mesh(env.footingFull,rockMat);
    pebble.visible=false;
    group.add(marker,stones,spray,pebble);
    function splash(x,y,n,wet){
      const z=field.sample(x,y)+field.sample(x,y,field.water);
      for(let k=0;k<n;k++){
        const i=last++%pos.count,a=Math.random()*Math.PI*2,v=.22+.72*Math.random();
        Object.assign(motes[i],{life:.23+Math.random()*.21,dx:v*Math.cos(a),dy:v*Math.sin(a),vz:v*(wet?2.9:1.8)});
        pos.setXYZ(i,x+.045*Math.cos(a),y+.045*Math.sin(a),z+.034);
        colors.setXYZ(i,...(wet?[.64,.96,1]:[.83,.56,.28]));
      }
      colors.needsUpdate=true;
    }
    const sp=sand.geometry.attributes.position, sc=sand.geometry.attributes.color;
    const wp=sea.geometry.attributes.position, wc=sea.geometry.attributes.color;
    const edges=new Float32Array(N);
    for(let k=0;k<N;k++){
      const i=k%W,j=(k/W)|0;
      edges[k]=clamp(Math.min(i,j,W-1-i,H-1-j)/18,0,1);
    }
    function update(dt,dirty,clock){
      const {water:h,bed:b,base,wet,foam,flowX,flowY,rim}=field;
      if(dirty){
        for(let k=0;k<N;k++)sp.setZ(k,b[k]);
        sp.needsUpdate=true;sand.geometry.computeVertexNormals();sand.geometry.computeBoundingSphere();
        stones.count=field.rocks.length;
        field.rocks.forEach(({x,y,z,r,angle},i)=>{
          dummy.position.set(x,y,z-.03*r);
          dummy.rotation.set(.15*Math.sin(angle),.19,angle);
          dummy.scale.set(1.06*r,.94*r,.9*r);dummy.updateMatrix();stones.setMatrixAt(i,dummy.matrix);
        });
        stones.instanceMatrix.needsUpdate=true;
      }
      const t=clock;
      const waves=ctx.env.waveUniforms;
      const d1=waves.uWaveData1.value,d2=waves.uWaveData2.value;
      for(let k=0;k<N;k++){
        const z=b[k], depth=h[k], damp=wet[k], x=sp.getX(k),y=sp.getY(k);
        const slope=sand.geometry.attributes.normal.getZ(k);
        let ao=1;
        if(k>3*W && k<N-3*W){
          ao-=Math.min(.38,Math.max(0,(b[k-3]+b[k+3]+b[k-3*W]+b[k+3*W])*.25-z)*2.4);
        }
        const light=ao*(.72+.28*slope)*(1.48-.58*damp)*(1-.26*clamp(base[k]-z,0,1));
        sc.setXYZ(k,light,light*(.94-.044*damp),light*(.79-.034*damp));
        let top=z+rim[k]+depth;
        // A dry vertex has no visible surface. Draw its edge BELOW the
        // occluder, never stretch the neighbouring water to the stone top.
        if(depth<=.002 && k>W && k<N-W-1){
          let limit=Infinity;
          if(h[k-1]>.002)limit=Math.min(limit,b[k-1]+rim[k-1]+h[k-1]);
          if(h[k+1]>.002)limit=Math.min(limit,b[k+1]+rim[k+1]+h[k+1]);
          if(h[k-W]>.002)limit=Math.min(limit,b[k-W]+rim[k-W]+h[k-W]);
          if(h[k+W]>.002)limit=Math.min(limit,b[k+W]+rim[k+W]+h[k+W]);
          // Include the two diagonal neighbours joined by the triangle strip.
          if(h[k-W+1]>.002)limit=Math.min(limit,b[k-W+1]+rim[k-W+1]+h[k-W+1]);
          if(h[k+W-1]>.002)limit=Math.min(limit,b[k+W-1]+rim[k+W-1]+h[k+W-1]);
          top=Math.min(z-.025,limit);
        }
        if(edges[k]<1){
          let level=0;
          for(let m=0;m<6;m++){
            const u=d1[m],v=d2[m];
            level+=u.z*Math.sin(u.w*(u.x*x+u.y*y)-v.x*t+v.z);
          }
          top=edges[k]*top+(1-edges[k])*level;
        }
        wp.setZ(k,top+.002);
        wc.setXYZ(k,Math.max(0,top-z-rim[k]),foam[k],Math.abs(flowX[k])+Math.abs(flowY[k]));
      }
      const wn=sea.geometry.attributes.normal;
      for(let k=W+1;k<N-W-1;k++)wn.setXYZ(k,wp.getZ(k-1)-wp.getZ(k+1),wp.getZ(k-W)-wp.getZ(k+W),2*DX);
      wn.needsUpdate=sc.needsUpdate=wp.needsUpdate=wc.needsUpdate=true;
      for(let i=0;i<motes.length;i++){
        const m=motes[i];if(m.life<=0)continue;
        m.life-=dt;m.vz-=9.81*dt;
        pos.setXYZ(i,pos.getX(i)+m.dx*dt,pos.getY(i)+m.dy*dt,m.life<=0?-50:pos.getZ(i)+m.vz*dt);
      }
      pos.needsUpdate=true;
    }
    function highlight(point,r){
      marker.visible=!!point;
      if(!point)return;
      const p=marker.geometry.attributes.position;
      for(let i=0;i<p.count;i++){
        const x=point.x+circle.getX(i)*r,y=point.y+circle.getY(i)*r;
        p.setXYZ(i,x,y,field.sample(x,y)+field.sample(x,y,field.water)+.015);
      }
      p.needsUpdate=true;
    }
    return {group,pebble,update,highlight,splash,draw,remember,undo};
  }
  root.createSandPlay=function(ctx,common){
    const {T,env,canvas,camera}=ctx;
    const icons={
      dig:'M5 14l5-5 6 6-5 5c-2 2-7 1-7 1s-1-5 1-7ZM13 12l6-6M16 3l5 5 1-5z',
      build:'M2 20h20M3 19l6-8 3 2 3-6 6 12M8 8V2l5 2-5 2',
      smooth:'M3 6l5 4 5-4 5 4 3-2M3 15h18M7 19h10',
      stone:'M2 15l4-7 7-5 5 3 4 10-7 5H6zM6 8l9 3 3-5M15 11v10M2 15l13-4',
      undo:'M4 10h10a6 6 0 0 1 0 12M4 10l6 6M4 10l6-6',
      reset:'M3 10a9 9 0 1 1 1 7M3 4v6h6',
      sound:'M3 9h4l5-5v16l-5-5H3zM16 8a6 6 0 0 1 0 8M19 5a10 10 0 0 1 0 14',
      wave:'M2 8q3-4 7 0t7 0 6 0M2 15q3-4 7 0t7 0 6 0',
      pen:'M4 16L16 4q2-2 4 0t0 4L8 20l-5 1zM14 6l4 4M4 16l4 4',
      pan:'M12 2v20M2 12h20M8 6l4-4 4 4M8 18l4 4 4-4M6 8l-4 4 4 4M18 8l4 4-4 4',
      in:'M12 5v14M5 12h14',out:'M5 12h14',center:'M9 4H4v5M15 4h5v5M4 15v5h5M20 15v5h-5M10 12a2 2 0 1 0 4 0 2 2 0 1 0-4 0',
      back:'M15 4l-8 8 8 8'
    };
    const svg=id=>'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="'+icons[id]+'"/></svg>';
    const button=(id,name)=>'<button type="button" data-sand="'+id+'" title="'+name+'" aria-label="'+name+'">'+svg(id)+'<span>'+name+'</span></button>';
    const panel=document.createElement('section');
    panel.id='sandPlay';panel.hidden=true;panel.setAttribute('aria-label','灯塔岛玩沙');
    panel.innerHTML='<div class="sandTop"><div>'+button('back','返回漫步')+'</div><div>'+
      button('wave','小浪')+button('sound','浪声')+'</div></div>'+
      '<div id="sandZoom">'+button('in','放大')+button('out','缩小')+button('center','全景')+button('pan','平移')+'</div>'+
      '<div id="sandWrite" hidden><input type="text" maxlength="14" autocomplete="off" spellcheck="false" aria-label="刻字内容" placeholder="直接手写，或输入文字后点沙面"><button type="button" data-sand="clear">手写</button></div>'+
      '<div id="sandNote" role="status"></div><div id="sandTools">'+
      button('dig','挖沟')+button('build','堆沙')+button('smooth','抚平')+button('stone','投石')+button('pen','写字')+
      '<label title="工具大小"><output id="sandSize"></output><input type="range" min="14" max="110" value="36" aria-label="工具大小"></label>'+
      button('undo','撤销')+button('reset','重置')+'</div>';
    document.body.appendChild(panel);
    const here=document.createElement('button'),pin=document.createElement('button');
    here.id='sandHere';here.innerHTML=svg('dig')+'海滩玩沙 <kbd>H</kbd>';here.hidden=true;
    pin.id='sandPin';pin.title='前往灯塔岛南滩玩沙';pin.innerHTML=svg('dig');pin.setAttribute('aria-label','前往灯塔岛南滩玩沙');pin.hidden=true;
    document.body.appendChild(here);
    const mini=el('dockMap')?.querySelector('canvas');
    mini?.parentElement.appendChild(pin);
    const menu=document.createElement('button');
    menu.id='walkSandView';menu.textContent='海滩玩沙';menu.hidden=true;
    el('walkLightView')?.after(menu);
    const get=k=>panel.querySelector('[data-sand="'+k+'"]');
    const size=panel.querySelector('input[type="range"]'),letters=el('sandWrite').querySelector('input');
    const sizes={dig:[12,112,43],build:[12,112,47],smooth:[9,136,62],stone:[10,42,23],pen:[2,16,6],word:[32,175,94]};
    let pan=null,previousTool='dig',cx=-42,cy=28.68,range=7;
    const ray=new T.Raycaster(),ndc=new T.Vector2();
    let field,patch,tool='dig',active=false,brush=null,mouse=null,dirty=true,seaPower=1;
    let elapsed=0,stamp=-1,lastPin=-1,alarm=0,zoom=1,flight=null;
    function note(text,ms=3400){
      const tag=el('sandNote');tag.textContent=text;tag.hidden=false;
      clearTimeout(alarm);alarm=setTimeout(()=>tag.hidden=true,ms);
    }
    const kind=()=>tool==='pen'&&letters.value.trim()?'word':tool;
    function toolSize(){return +size.value*.01;}
    size.oninput=()=>{
      const id=kind();
      sizes[id][2]=+size.value;
      el('sandSize').textContent=(id==='word'?'字高 ':id==='pen'?'笔宽 ':'半径 ')+(+size.value*(id==='pen'?2:1))+' cm';
    };
    function setSize(){
      size.parentElement.hidden=tool==='pan';
      if(tool==='pan')return;
      const [min,max,value]=sizes[kind()];
      size.min=min;size.max=max;size.value=value;size.oninput();
    }
    letters.oninput=setSize;
    function zoomBy(factor){zoom=clamp(zoom*factor,.24,1.65);mouse=null;}
    function select(key){
      if(key==='pan')previousTool=tool;
      tool=key;
      setSize();
      el('sandWrite').hidden=key!=='pen';
      canvas.style.cursor=key==='pan'?'grab':'';
      for(const id of ['dig','build','smooth','stone','pen','pan'])get(id).setAttribute('aria-pressed',id===tool);
    }
    function end(){
      brush=null;mouse=null;pan=null;
      if(patch){patch.highlight(null,0);patch.pebble.visible=false;flight=null;}
    }
    function close(){
      end();active=false;panel.hidden=true;
      document.body.classList.remove('sand-play');
      canvas.classList.remove('sand-stage');canvas.style.cursor='';
      menu.classList.remove('active');
      el('walkLightView')?.classList.add('active');
      get('back').blur();
    }
    function open(event){
      event?.stopPropagation();
      if(!env.harborMode||active||ctx.fishDeck.active)return;
      if(ctx.isPaused())el('togglePlay').click();
      if(!ctx.captain?.fix||Math.abs(ctx.captain.fix.x+42)>10.1||ctx.captain.fix.y<25.4||ctx.captain.fix.y>33.4 ||ctx.captain.fix.swimming)
        ctx.explorePort(true);
      if(!field){
        field=new root.SandField((x,y)=>env.seabedZ(x,y));
        patch=makePatch(ctx,common,field);
      }
      active=true;dirty=true;stamp=-1;menu.classList.add('active');
      canvas.classList.add('sand-stage');document.body.classList.add('sand-play');
      panel.hidden=false;here.hidden=pin.hidden=true;
      select(tool==='pan'?'dig':tool);get('undo').disabled=!field.undoStack.length;
      get('sound').setAttribute('aria-pressed',el('ambienceAudio')?.getAttribute('aria-pressed')||'false');
      note(matchMedia('(pointer:coarse)').matches?'拖动挖沟引水，点右侧四向箭头移动沙滩':'拖动挖沟引水，滚轮缩放，右键拖动平移',4800);
    }
    menu.onclick=pin.onclick=here.onclick=open;
    function stroke(x,y,force){
      if(tool==='pen'){
        patch.draw({x,y,r:toolSize(),word:letters.value.trim()});
        return;
      }
      if(force>0)patch.draw({x,y,r:toolSize(),erase:true});
      if(field.brush(x,y,toolSize(),tool,force)){
        dirty=true;
        patch.splash(x,y,3,field.sample(x,y,field.water)>.012);
      }
    }
    function point(e){
      const box=canvas.getBoundingClientRect();
      ndc.set(2*(e.clientX-box.left)/box.width-1,1-2*(e.clientY-box.top)/box.height);
      ray.setFromCamera(ndc,camera);
      const {origin:o,direction:d}=ray.ray;
      if(d.z>=-.1)return null;
      let a=(.22-o.z)/d.z,x,y;
      for(let i=0;i<5;i++){
        x=o.x+d.x*a;y=o.y+d.y*a;
        a=(field.sample(x,y)+field.sample(x,y,field.water)-o.z)/d.z;
      }
      return field.sample(x,y,field.editable)>.12?{x,y}:null;
    }
    function down(e){
      if(!active)return;
      e.preventDefault();e.stopImmediatePropagation();
      if(brush||flight||pan)return;
      if(tool==='pan'||e.button===2||e.button===1){
        pan={x:e.clientX,y:e.clientY,id:e.pointerId};canvas.setPointerCapture(e.pointerId);return;
      }
      if(e.button!==0)return;
      mouse=point(e);
      if(!mouse){note('往海边靠一点，试试浅色沙地');return;}
      const {x,y}=mouse;
      if(tool==='stone'&&(field.rocks.length>=32||field.sample(x,y,field.rim)>.01||field.sample(x,y,field.editable)<.7)){
        note('这里放不下石头，换个位置或撤销');return;
      }
      el('sandNote').hidden=true;
      if(tool==='stone'){
        const r=toolSize();
        flight={x,y,r,t:0};
        patch.pebble.scale.set(1.06*r,.94*r,.9*r);
        return;
      }
      patch.remember();get('undo').disabled=false;
      if(kind()==='word'){stroke(x,y,0);ctx.fishDeck.discover('sandmark');return;}
      canvas.setPointerCapture(e.pointerId);
      brush={x,y,id:e.pointerId};stroke(x,y,.078);
    }
    function move(e){
      if(!active)return;
      e.stopImmediatePropagation();
      if(pan){
        if(pan.id===e.pointerId){
          const dx=e.clientX-pan.x,dy=e.clientY-pan.y,s=1.12*range/canvas.clientHeight;
          cx+=s*(dx-.12*dy);cy-=s*(dy+.12*dx);
          pan.x=e.clientX;pan.y=e.clientY;
        }
        return;
      }
      if(brush&&brush.id!==e.pointerId)return;
      mouse=point(e);
      if(!brush)return;
      if(!mouse){brush.gap=true;return;}
      const {x,y}=mouse;
      if(brush.gap){brush.x=x;brush.y=y;brush.gap=false;return;}
      if(tool==='pen'){
        patch.draw({x,y,r:toolSize(),from:{x:brush.x,y:brush.y}});
        const old=brush.ink||0;
        brush.ink=old+Math.hypot(x-brush.x,y-brush.y);
        if(old<.36&&brush.ink>=.36)ctx.fishDeck.discover('sandmark');
        brush.x=x;brush.y=y;return;
      }
      const steps=Math.floor(Math.hypot(x-brush.x,y-brush.y)/(toolSize()*.24));
      if(!steps)return;
      for(let i=1;i<=steps;i++)stroke(brush.x+(x-brush.x)*i/steps,brush.y+(y-brush.y)*i/steps,.108);
      brush.x=x;brush.y=y;
    }
    canvas.addEventListener('pointerdown',down,true);
    canvas.addEventListener('pointermove',move,true);
    for(const type of ['pointerup','pointercancel','lostpointercapture'])canvas.addEventListener(type,e=>{
      if(!active)return;e.stopImmediatePropagation();
      if(brush?.id===e.pointerId)brush=null;
      if(pan?.id===e.pointerId)pan=null;
      if(e.pointerType!=='mouse')mouse=null;
    },true);
    canvas.addEventListener('contextmenu',e=>{if(active)e.preventDefault();});
    canvas.addEventListener('pointerleave',()=>{if(!brush)mouse=null;});
    canvas.addEventListener('wheel',e=>{
      if(!active)return;
      e.preventDefault();e.stopImmediatePropagation();
      zoomBy(Math.exp(.0008*e.deltaY));
    },{capture:true,passive:false});
    window.addEventListener('blur',end);
    window.addEventListener('keydown',e=>{
      if(!active){
        if(e.code==='KeyH'&&!here.hidden&&!e.repeat&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&!e.target.closest('input,textarea,[contenteditable]'))open(e);
        return;
      }
      if(e.target===letters){
        if(e.key==='Enter'&&!e.isComposing)letters.blur();
        if(e.key==='Escape')letters.blur();
        return;
      }
      if(e.ctrlKey||e.metaKey||e.altKey)return;
      if(e.key==='Tab'||e.key==='Enter'||(e.code==='Space'&&panel.contains(e.target)))return;
      e.stopImmediatePropagation();
      if(e.key==='Escape'){e.preventDefault();close();}
      else if(/^[1-5]$/.test(e.key))select(['dig','build','smooth','stone','pen'][+e.key-1]);
    },true);
    panel.onclick=e=>{
      const k=e.target.closest('button')?.dataset.sand;
      if(!k)return;
      end();
      if(k==='back'){close();return;}
      if(k==='in'||k==='out'){zoomBy(k==='in'?.77:1.3);return;}
      if(k==='center'){zoom=1.65;cx=-42;cy=28.68;mouse=null;return;}
      if(k==='clear'){letters.value='';setSize();return;}
      if(k==='pan'&&tool==='pan'){select(previousTool);return;}
      if(k==='sound'){
        el('ambienceAudio')?.click();
        get(k).setAttribute('aria-pressed',el('ambienceAudio')?.getAttribute('aria-pressed')||'false');
      }else if(k==='wave'){
        seaPower=seaPower===1?1.72:seaPower===1.72?.46:1;
        get(k).querySelector('span').textContent=seaPower===1?'小浪':seaPower>1?'涌浪':'微澜';
        note(seaPower>1?'浪变大了，堆一道沙堤试试':seaPower===1?'小浪拍岸':'潮水放缓了');
      }else if(k==='undo'){dirty=patch.undo()||dirty;}
      else if(k==='reset'){patch.remember();field.reset();patch.draw({reset:true});dirty=true;note('沙滩已复原，可撤销');}
      else select(k);
      get('undo').disabled=!field.undoStack.length;
    };
    function entrances(t){
      if(t-lastPin<.15&&t>=lastPin)return;
      lastPin=t;
      const harbor=env.harborMode&&!active;
      menu.hidden=!harbor;
      const fix=ctx.captain?.fix;
      here.hidden=!harbor||!fix||fix.swimming||Math.abs(fix.x+42)>10.1||fix.y<25.4||fix.y>33.4||
        document.body.matches('.clean,.chart-open')||ctx.trips.active||ctx.fishDeck.active;
      if(!mini||!harbor||!mini.clientWidth){pin.hidden=true;return;}
      const {boat}=ctx.current();
      const w=mini.clientWidth,h=mini.clientHeight,scale=Math.min(w/184,h/176);
      const ce=Math.abs(boat.east)>83?Math.round(boat.east/50)*50:0;
      const cn=Math.abs(boat.north+5)>80?Math.round(boat.north/50)*50:0;
      const x=w/2+(-42-ce)*scale,y=h/2-(31.72-cn)*scale;
      pin.hidden=x<22||x>w||y<0||y>h-28||el('berthView')?.classList.contains('active');
      pin.style.left=(mini.offsetLeft+x)+'px';pin.style.top=(mini.offsetTop+y)+'px';
    }
    function update(now){
      const t=now*.001;
      if(active&&(!ctx.captain.fix||!env.harborMode))close();
      entrances(t);
      if(!patch)return;
      if(active){
        const r=range=Math.min(zoom*clamp(14/camera.aspect,3.5,9.5),12.9,20.4/camera.aspect);
        // Keep the editable strip reachable under the toolbars on portrait screens.
        const width=Math.min(11.5,.46*r*camera.aspect),height=Math.min(6.04,.43*r);
        cx=clamp(cx,-53.5+width,-30.5-width);
        cy=clamp(cy,22.55+height,34.67-height);
        camera.position.set(cx+.014*r,cy+.114*r,.22+r);
        camera.lookAt(cx,cy,.22);
        camera.updateMatrixWorld();
      }
      const nearby=active||(env.harborMode && !!ctx.captain.fix&&camera.position.z>0 &&
        Math.hypot(camera.position.x+42,camera.position.y-31.2)<12);
      patch.group.visible=nearby;
      if(!nearby){env.sandBounds.value.set(0,0,0,0);env.sandBed=null;stamp=-1;return;}
      env.sandBounds.value.set(X,Y,X+(W-1)*DX,Y+(H-1)*DX);
      env.sandBed=field;
      const time=ctx.simTime();
      const dt=stamp<0?0:clamp(time-stamp,0,.086);stamp=time;
      if(flight){
        const {x,y,r}=flight;
        flight.t+=dt;
        const a=Math.min(1,flight.t/.44);
        const z=field.sample(x,y)+field.sample(x,y,field.water);
        patch.pebble.visible=a<1;
        patch.pebble.position.set(x-.47*(1-a),y+1.75*(1-a),z+(1-a)*(.76+1.95*a));
        patch.pebble.rotation.set(3*a,2*a,4*a);
        if(a>=1){
          patch.remember();get('undo').disabled=false;
          if(field.brush(x,y,r,'stone',1)){
            dirty=true;
            patch.splash(x,y,36,field.sample(x,y,field.water)>.012);
          }
          flight=null;
        }
      }
      if(brush&&mouse&&tool!=='pen'&&dt>0)stroke(mouse.x,mouse.y,dt*.92);
      elapsed+=dt;
      const swell=ctx.waterAt(-42,29.5).z;
      while(elapsed>=DT){field.step(time-elapsed,seaPower,swell);elapsed-=DT;}
      if(dt>0||dirty)patch.update(dt,dirty,time);
      patch.highlight(active&&tool!=='pan'&&mouse,kind()==='word'?toolSize()*.5:toolSize());dirty=false;
    }
    return {open,close,update,get active(){return active;},get surf(){return field?.impact||0;}};
  };
})(window);
