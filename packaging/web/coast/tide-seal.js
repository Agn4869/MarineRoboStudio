// Tidal cipher on the WT-01 door. One contiguous stone profile and a
// baked engraving shared by the entire visit, no per-frame canvas work.
(function(global) {
  'use strict';
  global.createTideSeal=function(T,parent){
    const canvas=document.createElement('canvas'),g=canvas.getContext?.('2d');
    if(!g)return null;
    canvas.width=384;canvas.height=512;
    const tau=2*Math.PI;
    let seed=2102;
    function noise(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;}
    const ground=g.createLinearGradient(35,0,335,512);
    ground.addColorStop(0,'#6c817b');ground.addColorStop(.36,'#293e43');
    ground.addColorStop(.85,'#112932');ground.addColorStop(1,'#35585b');
    g.fillStyle=ground;g.fillRect(0,0,384,512);
    for(let i=0;i<7400;i++){
      g.fillStyle=noise()>.5?'#d8fde41e':'#01121642';
      g.fillRect(noise()*384,noise()*512,1+noise()*3,.6+noise()*2);
    }
    g.translate(192,256);
    function line(points,color,w,close=false){
      g.beginPath();points.forEach(([x,y],i)=>i?g.lineTo(x,y):g.moveTo(x,y));if(close)g.closePath();
      g.strokeStyle=color;g.lineWidth=w;g.stroke();
    }
    function ring(radius,c,w){g.beginPath();g.arc(0,0,radius,0,tau);g.strokeStyle=c;g.lineWidth=w;g.stroke();}
    const edges=[[0,-239],[90,-212],[173,-131],[173,142],[75,217],[0,239],[-75,217],[-173,142],[-173,-131],[-90,-212]];
    line(edges,'#171f20',14,true);line(edges,'#ba8e4c',7,true);line(edges,'#f0d49c',2,true);
    g.lineJoin='round';g.lineCap='round';
    const glyphs=[
      [[-7,9],[0,-9],[7,9],[0,4],[-7,9]],[[0,10],[0,-10],[-8,-3],[6,4]],
      [[-8,0],[0,-11],[8,0],[0,9],[-8,0]],[[-8,-7],[0,0],[8,-7],[0,0],[0,11]],
      [[-8,6],[0,-9],[8,6],[0,0],[-8,6]],[[6,8],[-6,0],[6,-8],[6,8]]
    ];
    for(const r of [92,101,145,150]){ring(r,'#051c1f',6);ring(r,'#deb977',2.8);}
    for(let i=0;i<24;i++){
      g.save();g.rotate(i*tau/24);g.translate(0,-123);
      const stroke=glyphs[(i*5+Math.floor(i/4))%6];
      line(stroke,'#051417',7);line(stroke,i%3===0?'#9bf6df':'#e7c88c',3.2);
      g.restore();
    }
    for(const side of [-1,1]){
      g.save();g.scale(1,side);
      line([[-44,161],[0,209],[44,161],[0,188],[-44,161]],'#e3bf74',4);
      line([[0,173],[0,159]],'#a2ffdf',6);
      g.restore();
    }
    for(let i=0;i<8;i++){
      g.save();g.rotate(i*tau/8);
      line([[-14,-32],[0,i%2?-66:-87],[14,-32]],'#edd392',4.5);
      g.restore();
    }
    ring(30,'#e7bd74',5);ring(20,'#89f6db',3);
    for(let i=0;i<3;i++)line([[-13,-4+i*5],[-4,-8+i*5],[4,-4+i*5],[13,-8+i*5]],'#b0ffe4',1.8);
    const tex=new T.CanvasTexture(canvas);tex.encoding=T.sRGBEncoding;tex.anisotropy=4;
    const housing=new T.Group();housing.name='Keeper’s tide seal';
    housing.rotation.order='ZXY';housing.rotation.z=-Math.PI/2+.82;housing.rotation.x=Math.PI/2;
    housing.position.set(11-1.03*Math.cos(.82),-78-1.03*Math.sin(.82),6.274);parent.add(housing);
    const stone=new T.Shape();
    edges.forEach(([x,y],i)=>stone[i?'lineTo':'moveTo'](x*.00122,-y*.00122));stone.closePath();
    const frame=new T.Mesh(new T.ExtrudeGeometry(stone,{depth:.021,bevelSize:.013,bevelThickness:.007,bevelSegments:3}),
      new T.MeshPhongMaterial({color:0x97744d,specular:0x8a744f,shininess:24}));
    const face=new T.ShapeGeometry(stone);
    const {position,uv}=face.attributes;
    for(let i=0;i<position.count;i++)uv.setXY(i,.5+position.getX(i)/(.00122*384),.5+position.getY(i)/(.00122*512));
    const inscribed=new T.Mesh(face,new T.MeshBasicMaterial({map:tex}));
    inscribed.position.z=.0285;
    const gem=new T.Mesh(new T.OctahedronGeometry(.018,1),new T.MeshBasicMaterial({color:0x91f5d6}));
    gem.position.z=.032;
    housing.add(frame,inscribed,gem);
    const ray=new T.Raycaster(),ndc=new T.Vector2();
    return {
      update(t,active){
        gem.scale.setScalar(active?1+.16*Math.sin(t*2.7):.76);
        inscribed.material.color.setScalar(active?1+.09*Math.sin(t*2.7):.71);
      },
      hit(e,cam) {
        const r=e.currentTarget.getBoundingClientRect();
        ray.setFromCamera(ndc.set(2*(e.clientX-r.left)/r.width-1,1-2*(e.clientY-r.top)/r.height),cam);
        return ray.intersectObject(frame,false).length>0;
      }
    };
  };
})(window);
