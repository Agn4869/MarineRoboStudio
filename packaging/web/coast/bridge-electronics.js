// The chart and conning repeaters use the same SI state as the physics integrator.
(function(root){
  'use strict';
  let water,bed,field;
  const pi=Math.PI,rad=pi/180,blue='#62dfff',gold='#ffbf66',ice='#f4fcff',mint='#69efca',frost='#a1bbce';
  const canvas=(w,h)=>Object.assign(document.createElement('canvas'),{width:w,height:h});
  function text(c,s,x,y,size,clr=ice,align='left'){
    c.textBaseline='middle';c.textAlign=align;c.fillStyle=clr;
    c.font='600 '+size+'px "Bahnschrift","Microsoft YaHei",sans-serif';c.fillText(s,x,y);
  }
  function line(c,x,y,u,v,color,w=2){c.strokeStyle=color;c.lineWidth=w;c.beginPath();c.moveTo(x,y);c.lineTo(u,v);c.stroke();}
  function arc(c,x,y,r,color,w=2,a=0,b=2*pi){
    c.strokeStyle=color;c.lineWidth=w;c.beginPath();c.arc(x,y,r,a,b);c.stroke();
  }
  function bg(c){
    const g=c.createLinearGradient(0,0,0,640);g.addColorStop(0,'#172e40');g.addColorStop(1,'#060f1a');
    c.fillStyle=g;c.fillRect(0,0,1024,640);
  }
  function depth(x,y){return water?-water.seabedZ(x,y):0;}
  function map(){
    if(!water||bed&&field===water.bedField)return;
    field=water.bedField;
    bed=canvas(512,512);
    const b=bed.getContext('2d'),d=b.createImageData(512,512);
    for(let y=0;y<512;y++)for(let x=0;x<512;x++){
      const v=depth((x-256)*.5,(256-y)*.5),j=(y*512+x)*4;
      const m=Math.max(0,Math.min(1,v*.067));
      const contour=Math.abs(v-2*Math.round(v/2))<.085?22:0;
      d.data[j]=v<.1?194:26-m*11+contour;d.data[j+1]=v<.1?171:131-m*87+contour;
      d.data[j+2]=v<.1?114:148-m*79+contour;d.data[j+3]=255;
    }
    b.putImageData(d,0,0);
    b.setTransform(2,0,0,-2,256,256);b.fillStyle='#cab686';
    for(const p of [...water.islands,...water.reefs]){
      b.beginPath();b.ellipse(p.x,p.y,p.r||p.rx,p.r||p.ry,0,0,2*pi);b.fill();
      b.strokeStyle='#ffe8b0';b.lineWidth=.64;b.stroke();
    }
    for(const p of water.station?.footprints||[]){
      b.fillStyle='#adbdbe';b.fillRect(p.x-p.w,p.y-p.d,p.w*2,p.d*2);
    }
  }
  function vessel(c,x,y,h,size,col){
    c.save();c.translate(x,y);c.rotate(h);c.fillStyle=col;c.strokeStyle='#061b27';c.lineWidth=3;
    c.beginPath();c.moveTo(0,-size);c.lineTo(size*.53,size*.83);c.lineTo(0,size*.54);c.lineTo(-size*.53,size*.83);
    c.closePath();c.fill();c.stroke();c.restore();
  }
  function chart(c,b,history,sq){
    c.save();const W=sq?640:1024,X=W*.5,Y=322,e=b.east,n=b.north,s=sq?5:6.6;
    map();bg(c);
    c.fillStyle='#143857';c.fillRect(0,0,W,640);
    if(bed)c.drawImage(bed,X-s*(128+e),Y-s*(128-n),s*256,s*256);
    const x=u=>X+(u-e)*s,y=v=>Y-(v-n)*s;
    c.save();c.beginPath();c.rect(0,58,W,509);c.clip();
    for(let k=-5;k<=5;k++){
      const i=20*(Math.round(e/20)+k),j=20*(Math.round(n/20)+k);
      line(c,x(i),0,x(i),640,'#9cd5f631');line(c,0,y(j),W,y(j),'#9cd5f631');
      const z=depth(i,j);
      if(z>.35&&Math.abs(x(i)-X)>86)text(c,z.toFixed(1),x(i)+16,y(j)+8,19,'#b9dfed');
    }
    for(const r of [s*20,s*40])arc(c,X,Y,r,'#adf7e880',2);
    for(let i=0;i<72;i++){
      const a=i*pi/36,cs=Math.sin(a),sn=Math.cos(a),r=s*40;
      line(c,X+cs*r,Y+sn*r,X+cs*(r+(i%3?4:11)),Y+sn*(r+(i%3?4:11)),'#a9d6d8a8',2);
    }
    for(const p of water?.buoyCoords||[]){arc(c,x(p.x),y(p.y),6,gold,5);arc(c,x(p.x),y(p.y),11,'#ffeeaa');}
    function plot(points,color,w){
      c.beginPath();for(const p of points)c.lineTo(x(p[0]),y(p[1]));
      c.strokeStyle=color;c.lineWidth=w;c.stroke();
    }
    if(water?.pipelinePoints)plot(water.pipelinePoints,'#f1bf70b0',3);
    const prev=history[history.length-1];
    if(prev&&Math.hypot(e-prev[0],n-prev[1])>8)history.length=0;
    if(!prev||Math.hypot(e-prev[0],n-prev[1])>.26)history.push([e,n]);
    if(history.length>340)history.shift();
    plot(history,mint,4);
    for(const o of water?.escortMembers||[]){
      const a=o.boat||o;if(a!==b&&Number.isFinite(a.east+a.north))vessel(c,x(a.east),y(a.north),a.heading,15,gold);
    }
    c.setLineDash([13,8]);line(c,X,Y,X+Math.sin(b.heading)*420,Y-Math.cos(b.heading)*420,ice,3);c.setLineDash([]);
    vessel(c,X,Y,b.heading,31,ice);c.restore();
    c.fillStyle='#051626ec';c.fillRect(0,0,W,57);c.fillRect(0,566,W,74);
    text(c,'CHART    /    N UP',21,31,28);
    text(c,'20 m',W-23,31,29,mint,'right');
    line(c,W-250,31,W-250+s*20,31,ice,5);
    text(c,'E   '+e.toFixed(1),21,605,31,ice);text(c,'N   '+n.toFixed(1),W*.34,605,31);
    text(c,Math.max(0,depth(e,n)).toFixed(1)+' m',W-19,605,41,blue,'right');
    c.restore();
  }
  function conning(c,b,rudder,thrust,sq){
    const h=((b.heading/rad)%360+360)%360,s=Math.hypot(b.u||0,b.v||0)*1.94384;
    const roll=b.roll||0,pitch=b.pitch||0;
    c.save();bg(c);
    const X=320,Y=315;
    c.save();c.translate(X,Y);
    c.beginPath();c.arc(0,0,183,0,2*pi);c.clip();
    c.rotate(-roll);c.translate(0,pitch*395);
    const g=c.createLinearGradient(0,-190,0,190);
    for(const [v,col] of [[0,'#194e89'],[.499,'#6fc1dc'],[.5,'#ac7550'],[1,'#40291e']])g.addColorStop(v,col);
    c.fillStyle=g;c.fillRect(-240,-690,480,1380);
    for(let k=-5;k<=5;k++){
      const l=k===0?215:k%2?27:65;line(c,-l,k*33,l,k*33,ice,k===0?4:2);
      if(k%2===0&&k)text(c,Math.abs(k*5),l+9,k*33,20);
    }
    c.restore();
    arc(c,X,Y,186,'#091c2a',10);arc(c,X,Y,191,'#abbabe',2);
    arc(c,X,Y,245,'#425e71',3);
    for(let i=0;i<72;i++){
      const a=i*5;c.save();c.translate(X,Y);c.rotate((a-h)*rad);
      line(c,0,-245,0,i%2?-233:-225,i%6?frost:ice,3);
      if(i%6===0)text(c,['N','E','S','W'][a/90]||a,0,-211,23,a%90?ice:gold,'center');
      c.restore();
    }
    for(const d of [-1,1]){line(c,X+d*124,Y,X+d*55,Y,gold,10);line(c,X+d*55,Y,X+d*55,Y+20,gold,9);}
    arc(c,X,Y,7,gold,6);
    c.fillStyle='#03101b';c.fillRect(X-103,37,206,77);
    text(c,(h%360).toFixed(1).padStart(5,'0')+'°',X,77,49,mint,'center');
    text(c,'HDG',18,35,27,frost);
    text(c,s.toFixed(1)+' kt',616,34,34,ice,'right');
    const deg=rudder/rad;
    line(c,78,590,562,590,'#517286',4);
    for(let i=-4;i<=4;i++)line(c,320+i*60,582,320+i*60,598,i<0?'#ff967b':mint,3);
    line(c,320,590,320+6*deg,590,deg<0?'#ff8069':mint,12);
    text(c,'RUD   '+Math.round(deg)+'°',320,620,25,ice,'center');
    if(!sq){
      c.fillStyle='#0a1b27';c.fillRect(646,0,378,640);
      const vars=[['SOG',s.toFixed(1),'kt'],['DEPTH',Math.max(0,depth(b.east,b.north)).toFixed(1),'m'],['ROLL',(roll/rad).toFixed(1),'°'],['PITCH',(pitch/rad).toFixed(1),'°']];
      vars.forEach(([k,v,u],i)=>{
        const y=30+i*137;text(c,k,676,y,27,frost);text(c,v,936,y+57,73,i===0?mint:i===1?blue:ice,'right');
        text(c,u,989,y+65,34,frost,'right');line(c,670,y+103,1001,y+103,'#344957');
      });
      text(c,'THR',675,590,25,frost);text(c,Math.round(thrust)+' N',992,590,39,gold,'right');
    }
    c.restore();
  }
  function create(){
    const left=canvas(800,500),right=canvas(800,500),history=[];
    const a=left.getContext('2d'),b=right.getContext('2d');
    a.scale(800/1024,800/1024);b.scale(800/1024,800/1024);
    return {left,right,update(t,boat,rudder,thrust){
      chart(a,boat,history,false);conning(b,boat,rudder,thrust,false);
    }};
  }
  root.MarineElectronics={create,connect(env){water=env;bed=null;},chart,conning};
})(window);