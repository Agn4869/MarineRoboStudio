// Tsim Sha Tsui ferry terminal. Local metres, tide at z=0.
// U-shaped footprint inferred from OpenStreetMap contributors, locally rotated.
// Historical survey views: Harbourfront Commission 31 May 2011, pp. 1, 4, 5,
// 19-21. Details inferred from photographs, not the proposed redevelopment.
// https://www.hfc.org.hk/filemanager/files/TFKLN_20110531_ppt_item3b.pdf
window.buildHKPier=async function(T,scene){
  'use strict';
  const root=new T.Group();root.name='尖沙咀天星碼頭';scene.add(root);
  const {sin,cos,PI}=Math,tau=PI*2,V=(...a)=>new T.Vector3(...a);
  const C=n=>new T.Color(n).convertSRGBToLinear();
  let seed=1957;
  const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const white=0xe8e7db,edge=0x9da59c,deep=0x143832,green=0x17604b,paint=0x286d53,
        deck=0x92928a,felt=0x5e6861,ink=0x222b2a,ochre=0xdfab37,iron=0x657172;
  const sets=[[],[],[],[],[],[]],o=new T.Object3D(),axis=V(0,0,1);
  function put(k,tint,tone=1){
    o.updateMatrix();sets[k].push([o.matrix.clone(),C(tint).multiplyScalar(tone)]);
  }
  function box(x,y,z,w,d,h,c,k=0,a=0,tone=1){
    o.position.set(x,y,z);o.scale.set(w,d,h);o.rotation.set(0,0,a);
    put(k,c,tone);
  }
  function beam(a,b,w,d,c,k=0){
    const v=V(...b).sub(V(...a));
    o.position.set(...a).addScaledVector(v,.5);
    o.quaternion.setFromUnitVectors(axis,v.clone().normalize());
    o.scale.set(w,d,v.length());put(k,c);
  }
  const tube=(a,b,r,c)=>beam(a,b,r,r,c,1);
  const cyl=(x,y,z,r,h,c)=>box(x,y,z,r,r,h,c,1);
  const wall=(a,b,z,h,w,c,k=0)=>{
    const dx=b[0]-a[0],dy=b[1]-a[1];
    box((a[0]+b[0])/2,(a[1]+b[1])/2,z,Math.hypot(dx,dy)+.008,w,h,c,k,Math.atan2(dy,dx));
  };
  function body(x){
    // Lower deck, upper departure gallery and a curved service end.
    for(const [z,h,c] of [[2.91,.55,deck],[6.185,.36,white],[9.77,.31,edge]]){
      box(x,-35.8,z,5.44,58.4,h,c);
      box(x,-14.55,z,13.63,16.1,h,c);
      box(x,-59.925,z,13.63,10.15,h,c);
      box(x,-65,z,6.815,6.815,h,c,4);
    }
    box(x,-35.52,9.917,13.94,59.2,.19,felt);
    box(x,-65,9.917,6.97,6.97,.19,felt,4);
    for(let j=0;j<18;j++){
      const curve=t=>[x+6.698*cos(t*PI/18),-65-6.698*sin(t*PI/18)];
      const a=curve(j),b=curve(j+1);
      wall(a,b,3.72,1.135,.235,white);
      wall(a,b,5.013,1.48,.103,0x253d3f,2);
      wall(a,b,6.232,1.031,.245,white);
      wall(a,b,7.113,.782,.254,white);
      wall(a,b,8.373,1.763,.112,0x314344,2);
      wall(a,b,9.55,.617,.261,white);
      wall(a,b,9.976,.133,.542,green);
      box(...a,6.611,.167,.17,6.456,white);
    }
    for(const s of [-1,1]){
      const xx=x+6.678*s;
      box(xx,-35.86,9.653,.432,58.613,.496,white);
      box(xx+s*.121,-35.86,9.976,.498,58.66,.153,green);
      box(xx,-35.86,6.247,.424,58.616,.531,white);
      for(let j=0;j<19;j++){
        const y=-6.77-j*3.227;
        box(xx,y,6.398,.411,.318,6.659,white);
        if(j===18)continue;
        const v=y-1.614;
        if(j>=10&&j<=12)continue;
        box(xx-s*.19,v,7.038,.166,3.192,1.091,green);
        box(xx-s*.21,v,8.416,.097,3.207,1.759,j%4?0x304444:0x415255,2);
        box(xx-s*.097,v,8.521,.134,3.205,.082,edge);
        for(const k of [-1,0,1])
          box(xx-s*.097,v+k*.721,8.467,.081,.066,1.892,white);
        box(xx-s*.244,v,4.662,.067,3.142,2.625,deep);
        for(let k=0;k<8;k++)box(xx-s*.146,v,3.679+.287*k,.165,3.073,.171,paint);
      }
      box(xx,-11.83,6.48,.514,9.681,6.64,white);
      // Passenger ramps descending inside the side galleries.
      for(const [z0,z1] of [[3.19,1.55],[6.378,4.035]]){
        const d=x+4.676*s;
        const pitch=Math.atan2(z1-z0,18.1);
        o.position.set(d,-31.65,(z0+z1)*.5-.087);
        o.scale.set(3.89,18.1/cos(pitch),.164);o.rotation.set(-pitch,0,0);put(0,deck);
        box(d,-47.756,z1-.103,3.917,14.118,.207,deck);
      }
    }
    // Machine room spans the moving gangways.
    box(x,-43.5,11.728,13.69,10.182,3.458,white);
    box(x,-43.5,13.516,14.561,10.899,.224,edge);
    box(x,-43.5,13.668,14.599,10.916,.113,green);
    for(const s of [-1,1]){
      box(x,-43.5+s*5.12,11.744,10.12,.089,1.886,0x1d3737,2);
      for(let k=-6;k<=6;k++)box(x+k*.806,-43.5+s*5.19,11.74,.087,.144,1.912,white);
    }
  }
  function hall(){
    for(const [z,h,w,d,c] of [[3.137,.126,112,22,deck],[6.223,.348,105,19,white],
        [9.718,.39,104,16,white],[9.959,.137,104.13,16.14,green]]){
      box(0,1.513,z,w,d,h,c);
    }
    for(let i=-13;i<=13;i++){
      const x=i*3.94;
      for(const s of [-1,1]){
        const y=1.513+s*7.55;
        box(x,y,6.468,.393,.498,6.608,white);
        if(i===13)continue;
        box(x+1.97,y,8.031,3.627,.186,2.118,0x314341,2);
        box(x+1.97,y,6.87,3.691,.219,.939,green);
        for(let j=1;j<=3;j++)box(x+j*.984,y+s*.087,8.186,.086,.196,2.315,white);
        if(Math.abs(x+1.97)<28)box(x+1.97,y-s*.38,4.647,3.842,.188,2.895,deep);
      }
    }
    box(0,12.303,6.18,108,7.254,.176,felt);
    for(let i=-7;i<=7;i++)box(i*7.428,15.417,4.642,.223,.22,2.899,white);
  }
  hall();
  for(const x of [-40,40]){body(x);fenders(x);landing(x);}
  function fenders(x){
    for(const s of [-1,1]){
      const u=x+s*7.116;
      for(let i=0;i<44;i++){
        const v=-8.28-i*1.299;
        if(Math.abs(v+43.5)<1.5)continue;
        const top=3.39+.213*random();
        box(u,v,(top-1)/2,.388,.379,top+1,0x473e31,0,0,.65+random()*.65);
        box(u,v,.18,.422,.396,.99,0x282c22);
        box(u,v,top,.428,.417,.169,ochre);
        if(i%3===0)cyl(x+4.8*s,v,.727,.467,4.6,0x675e4c);
      }
      for(const h of [.915,2.179])box(u-s*.342,-36.15,h,.398,57.384,.347,ink);
    }
    for(let i=0;i<=16;i++){
      const a=PI*i/16;
      box(x+7.09*cos(a),-65-7.09*sin(a),1.05,.39,.38,4.931,0x3d392f,0,-a);
      box(x+7.09*cos(a),-65-7.09*sin(a),3.494,.412,.413,.133,ochre,0,-a);
    }
  }
  function landing(x){
    for(const s of [-1,1]){
      for(const z of [1.55,4.03]){
        box(x+7.427*s,-43.5,z-.085,2.128,1.918,.159,0x866748);
        for(const q of [-1,1]){
          for(const k of [6.55,8.245])cyl(x+k*s,-43.5+q*.909,z+.491,.034,1.027,white);
          box(x+s*7.397,-43.5+q*.909,z+.984,1.847,.071,.072,white);
        }
      }
    }
  }
  // Shared, original bilingual enamel sign atlas. The advertising panels are
  // illustrative destination graphics, not reproductions of a live campaign.
  const atlas=document.createElement('canvas');atlas.width=2048;atlas.height=2048;
  const pen=atlas.getContext('2d'),points=[],uv=[],indices=[];
  const boards=[
    ['天 星 小 輪','STAR    FERRY','#104533'],
    ['尖 沙 咀','TSIM  SHA  TSUI','#163f35'],
    ['中 環','CENTRAL','#145139'],
    ['灣 仔','WAN  CHAI','#1a525d'],
    ['上 層  ↑','UPPER  DECK','#1c493c'],
    ['下 層  ↑','LOWER  DECK','#19475c'],
    ['小 心 空 隙','MIND   THE   GAP','#994229'],
    ['不 得 進 入','NO   ENTRY','#893830'],
    ['維 港 遊','HARBOUR    TOUR','#085460'],
    ['渡 輪 乘 客','FERRY  PASSENGERS','#133c3a'],
    ['往 中 環  →','TO    CENTRAL','#285443'],
    ['←  往 灣 仔','TO    WAN  CHAI','#22465d'],
    ['香 港','HONG    KONG','#21575e'],
    ['天 星 碼 頭','STAR   FERRY  PIER','#114435'],
    ['出 口  →','EXIT','#165137'],
    ['禁 止 吸 煙','NO   SMOKING','#9d4232']];
  boards.forEach(([zh,en,bg],i)=>{
    const x=i%2*1024,y=(i>>1)*256;
    pen.fillStyle=bg;pen.fillRect(x,y,1024,256);
    pen.strokeStyle='#e1dcc6';pen.lineWidth=4;pen.strokeRect(x+13,y+11,998,234);
    pen.textAlign='center';pen.fillStyle='#f9f3de';
    pen.font='bold 119px "Microsoft JhengHei",sans-serif';pen.fillText(zh,x+512,y+132,957);
    pen.font='bold 70px Arial';pen.fillText(en,x+512,y+219,967);
  });
  function board(i,x,y,z,w,h,a){
    const u=cos(a),v=sin(a),p=points.length/3;
    const i0=(i%2+.003)/2,j0=1-(Math.floor(i/2)+.009)/8;
    for(const [s,t] of [[-1,-1],[1,-1],[1,1],[-1,1]]){
      points.push(x+s*u*w/2,y+s*v*w/2,z+t*h/2);
      uv.push(i0+(s+1)*.2485,j0-(1-t)*.061375);
    }
    indices.push(p,p+1,p+2,p,p+2,p+3);
    box(x-v*.065,y+u*.065,z,w+.088,.111,h+.086,ink,0,a);
  }
  const hoop=(x,y,z,r,c,a)=>{
    o.position.set(x,y,z);o.rotation.set(0,0,a);o.rotateX(PI/2);o.scale.setScalar(r);put(3,c);
  };
  // Counterbalanced tidal ways under the two headhouses. Both levels align
  // with the 36 m ferries, including rubber side protection at ±4.25 m.
  for(const x of [-40,40]){
    const route=x<0?2:3;
    for(const s of [-1,1]){
      const a=s*PI/2,far=x+7.213*s,u=x+6.693*s;
      board(route,u+.292*s,-43.5,11.793,7.24,1.945,a);
      board(1,u+.38*s,-11.88,6.877,7.589,2.115,a);
      for(let j=0;j<44;j++){
        const v=-8.28-j*1.299;
        if(Math.abs(v+43.5)<1.55)continue;
        for(const h of [.87,2.252]){
          box(far-.09*s,v,h,.457,.408,.094,iron);
          if(j%2===0)tube([far+.112*s,v,h],[far+.18*s,v,h],.045,edge);
        }
        if(j%3===1){
          hoop(far+.152*s,v,1.64,.365,ink,a);
          for(const k of [-1,1])tube([far+.128*s,v+k*.203,1.933],[far+.105*s,v+k*.17,2.633],.022,0x564636);
        }
      }
      for(const h of [1.55,4.03]){
        const d=x+5.881*s;
        box(d,-43.5,h+.004,1.487,2.116,.032,0x646b63);
        for(const t of [-1,1]){
          const y=-43.5+t*.941;
          for(const z of [.127,.477,.851])
            box(x+7.439*s,y,h+z,1.951,.041,z===.127?.24:.04,z===.127?green:edge);
          tube([x+6.374*s,y,h+.092],[x+8.24*s,y,h+.88],.029,iron);
          box(x+7.313*s,y,h-.143,2.113,.128,.18,deep);
          cyl(d,y,h+.531,.058,1.139,ochre);
          box(x+5.053*s,y,h+.15,2.532,.047,.261,green);
          box(x+5.053*s,y,h+.968,2.532,.052,.069,white);
          box(x+6.748*s,y,h+.775,.156,.126,1.525,green);
          box(x+6.75*s,y,h+1.506,.197,.151,.079,ochre);
          for(const z of [.472,.71])box(x+5.053*s,y,h+z,2.532,.027,.029,iron);
          tube([x+8.211*s,y,h-.124],[x+6.454*s,y+.474*t,h+1.807],.018,ink);
          const b=x+4.143*s;
          box(b,y,h+1.139,.112,.11,2.271,green);
          box(x+6.667*s,-43.5+2.583*t,h+.203,.151,3.144,.487,green);
          for(let j=0;j<10;j++)cyl(x+6.667*s,-43.5+t*(1.089+j*.309),h+.761,.024,.724,edge);
          box(x+6.665*s,-43.5+2.583*t,h+1.113,.118,3.16,.088,white);
        }
        box(x+4.143*s,-43.5,h+2.205,.114,2.145,.151,green);
        board(6,x+3.984*s,-43.5,h+2.134,1.946,.308,-a);
        for(let i=0;i<12;i++){
          const xx=x+s*(6.45+i*.173);
          box(xx,-43.5,h+.004,.16,1.744,.021,i%3?0x9f7c54:0xab8d68);
          if(i%2===0)box(xx,-43.5,h+.017,.035,1.64,.007,ink);
        }
        box(x+8.421*s,-43.5,h+.017,.092,1.865,.029,ochre);
        for(let n=0;n<8;n++)box(d,-43.5+(n-3.5)*.25,h+.028,.213,.113,.033,ochre);
        // Riveted moving guide frame, sheave ropes and inner rail returns.
        for(const t of [-1,1]){
          const y=-43.5+1.491*t;
          cyl(x+6.257*s,y,h+1.293,.093,2.345,white);
          tube([x+6.52*s,y,h+.187],[x+6.52*s,y,9.374],.018,0x3e342b);
          hoop(x+6.52*s,y,h+1.893,.126,iron,a);
          box(x+6.36*s,y,h+1.591,.386,.239,.191,deep);
        }
      }
      for(const t of [-1,1]){
        const y=-43.5+t*4.575;
        box(x+6.221*s,y,6.325,.351,.33,6.437,green);
        for(let k=0;k<5;k++){
          const z=3.531+1.166*k;
          beam([x+6.274*s,y,z],[x+6.274*s,y+t*1.463,z+1.141],.126,.098,green);
          beam([x+6.274*s,y,z+1.141],[x+6.274*s,y+t*1.463,z],.115,.098,green);
        }
      }
      // Upper truss, ceiling battens and pipes run the length of each gallery.
      box(x+5.644*s,-35.63,9.051,.124,57.869,.169,green);
      for(let j=0;j<18;j++){
        const y=-7.638-j*3.173;
        box(x+4.661*s,y,9.477,4.255,.128,.172,deep);
        for(let k=0;k<2;k++)beam([x+5.643*s,y+1.578*k,9.051+.412*k],
             [x+5.643*s,y+1.578*(k+1),9.469-.412*k],.085,.074,green);
        if(j%2===0)box(x+s*4.484,y,9.315,1.873,.147,.072,0xfff3cc,5);
      }
      box(x+6.215*s,-43.5,6.651,.168,9.57,.171,green);
      for(let j=0;j<6;j++)beam([x+6.219*s,-48.18+j*1.571,6.667],
        [x+6.219*s,-46.61+j*1.571,7.387],.092,.098,green);
      box(x+6.215*s,-43.5,7.405,.175,9.57,.167,green);
      for(let h=0;h<2;h++){
        const z=6.485+h*2.733;
        box(u,-35.754,z,.424,58.37,.103,edge);
      }
      // Rooftop marine aerials, air intakes, uneven membrane and parapet caps.
      for(let j=0;j<9;j++){
        const y=-9.151-j*6.432;
        box(x+s*6.837,y,10.119,.183,6.428,.274,edge);
        box(x+s*6.855,y,10.256,.229,6.436,.061,white);
        box(x+s*3.393,y,10.027,6.586,6.387,.045,0x656b63,0,0,.77+random()*.23);
      }
      for(let j=0;j<4;j++){
        const y=-48+j*2.985;
        box(x+s*5.554,y,13.972,.813,.755,.623,0xb7bab1);
        for(let k=0;k<5;k++)box(x+s*5.979,y,13.816+k*.088,.047,.62,.051,iron);
      }
      for(const h of [3.394,6.816,9.311])
        box(u,-65,h,.559,.511,.106,0x78877c);
      for(let j=0;j<5;j++){
        const y=-7.97-14.229*j;
        cyl(x+s*6.942,y,6.418,.071,6.922,edge);
        for(const z of [4.21,6.66,8.79])cyl(x+s*6.942,y,z,.092,.069,iron);
      }
    }
    cyl(x,-62.12,12.921,.074,5.873,iron);
    for(let j=0;j<4;j++)box(x,-62.12,15.304-.399*j,1.753,.047,.035,edge);
    cyl(x,-62.12,15.892,.13,.153,0xff7548);
    for(const s of [-1,1])tube([x,-62.12,14.83],[x+s*2.307,-62.12,10.14],.013,iron);
    for(const z of [1.361,2.582]){
      for(let i=0;i<16;i++){
        const here=t=>[x+6.646*cos(t*PI/16),-65-6.646*sin(t*PI/16)];
        wall(here(i),here(i+1),z,.301,.421,0x443b31);
      }
    }
    for(let i=-2;i<=2;i++)cyl(x+i*2.072,-67.21,.756,.5,4.501,deck);
    for(let i=0;i<11;i++)if(i<2||i>9)box(x,-63.663+i*4.379,2.322,12.726,.652,.623,0x565f58);
  }
  // Harbour-side fascia, canopied bus interchange and passenger turnstiles.
  for(const s of [-1,1]){
    const x=s*40;
    const route=s<0?2:3;
    for(const f of [-1,1]){
      const d=x+f*4.037;
      board(f<0?4:5,d,10.373,5.527,5.491,.927,PI);
      board(route,d,7.832,8.471,5.828,1.407,PI);
      for(let j=-1;j<2;j++){
        const k=d+j*1.462;
        box(k,7.161,3.817,.319,1.451,1.231,green);
        box(k,7.161,4.351,.351,1.456,.178,edge);
        box(k,7.535,4.466,.237,.318,.077,ink);
        box(k,7.538,4.507,.156,.217,.013,ochre);
        tube([k-.155,7.297,4.133],[k-.684,7.555,3.984],.027,iron);
        tube([k-.155,7.297,4.133],[k-.665,7.022,4.205],.027,iron);
        box(k,7.926,4.034,.243,.056,.125,0x46bc7a,5);
      }
      for(const u of [-2.896,2.896]){
        box(d+u,4.391,3.829,.082,9.087,.119,green);
        for(let j=0;j<5;j++)cyl(d+u,.066+j*2.241,3.721,.046,1.048,green);
        box(d+u,4.391,4.241,.108,9.087,.082,green);
      }
    }
    board(route,x,15.967,6.049,11.675,1.662,PI);
    board(9,x,-6.988,8.434,8.221,1.703,0);
    for(const y of [-8.15,-5.549,-2.949]){
      for(let j=0;j<5;j++)cyl(x+(j-2)*4.357,y,.948,.478,4.097,0x595e52);
    }
    box(x,-5.66,2.38,21.155,5.211,.634,0x596053);
    box(x,-8.168,3.113,21.196,.289,.511,0xacac9d);
    // Tall service stairs enclosed on the two end walls.
    box(s*51.107,1.141,6.523,1.062,15.121,6.482,white);
    box(s*51.705,1.141,5.967,.219,14.815,.236,green);
    box(s*51.735,1.141,7.959,.242,13.757,1.992,0x354a45,2);
    for(let j=-8;j<9;j++)box(s*51.894,1.141+j*.809,7.967,.117,.109,2.105,white);
    for(let i=0;i<21;i++){
      box(s*48.08,5.834-.367*i,3.212+.153*i,3.69,.379,.162,edge);
      box(s*48.08,6-.367*i,3.277+.153*i,3.722,.051,.052,ochre);
    }
    for(const side of [-1,1]){
      beam([s*48.08+side*1.82,6,4.323],[s*48.08+side*1.82,-1.627,7.369],.075,.082,green);
      for(let j=0;j<8;j++)cyl(s*48.08+side*1.82,5.921-j*1.095,3.809+.441*j,.038,1.117,green);
    }
  }
  for(let i=-7;i<=7;i++){
    const x=i*7.428;
    box(x,12.038,6.038,.188,7.438,.211,green);
    cyl(x,15.416,3.66,.214,.947,deep);
    beam([x,15.406,5.031],[x,13.811,6.03],.125,.166,green);
    for(const s of [-1,1])beam([x,15.416,5.248],[x+1.157*s,15.416,6.042],.098,.128,green);
    if(i===7)continue;
    box(x+3.714,13.736,6.015,2.327,.172,.082,0xffecc6,5);
    for(const u of [0,1,2,3]){
      const a=x+u*1.858;
      beam([a,15.641,5.734],[a+1.858,15.641,6.182],.089,.084,green);
    }
    if(Math.abs(x+3.714)<28){
      box(x+3.714,9.51,4.411,7.349,.314,2.294,0x344542,2);
      for(let j=1;j<8;j++){
        box(x+.929*j,9.701,4.437,.061,.107,2.426,edge);
        box(x+.929*j-.442,9.712,3.728,.811,.084,.718,green);
      }
      box(x+3.714,9.821,5.671,7.361,.293,.634,green);
      board([10,8,13,12,8,1,11,14][i+4],x+3.714,10.038,5.677,5.426,.689,PI);
    }
  }
  box(0,15.664,6.193,107.816,.189,.306,green);
  box(0,15.686,6.386,107.829,.214,.065,white);
  for(const f of [-1,1]){
    board(0,0,f<0?-6.94:9.757,7.941,14.197,2.831,f<0?0:PI);
    for(const x of [-18,18])board(f<0?8:1,x,f<0?-6.984:9.845,7.963,9.733,2.299,f<0?0:PI);
  }
  for(let i=-7;i<=7;i++){
    const x=i*3.917;
    cyl(x,-7.829,.19,.303,5.741,0x504d3e);
    box(x,-8.243,1.296,.346,.322,4.277,0x574a3b);
    box(x,-8.245,3.451,.411,.383,.179,ochre);
    box(x,-8.09,3.725,.128,.136,1.162,green);
    if(i%2===0)board(i%4===0?8:12,x,-8.51,3.717,3.598,.861,0);
  }
  for(const h of [1.838,2.667,3.804,4.269])box(0,-8.144,h,55.629,.122,h<3?.35:.067,h<3?ink:green);
  box(0,-6.971,2.249,58.02,2.112,.805,0x75796c);
  box(0,-7.466,6.313,57.99,2.292,.144,green);
  box(0,-7.448,6.401,57.979,2.284,.041,edge);
  for(let j=-9;j<=9;j++)box(j*5.142,1.448,10.047,5.112,15.776,.064,felt,0,0,.81+random()*.22);
  const signGeo=new T.BufferGeometry();
  signGeo.setAttribute('position',new T.Float32BufferAttribute(points,3));
  signGeo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));signGeo.setIndex(indices);
  const signMap=new T.CanvasTexture(atlas);signMap.encoding=T.sRGBEncoding;signMap.anisotropy=4;
  const fascia=new T.Mesh(signGeo,new T.MeshBasicMaterial({map:signMap}));
  fascia.name='客運導引';root.add(fascia);
  // Weathering is sampled in metres so a 90 m lintel and a short post
  // keep the same grain. Restrict darker sea growth to the splash zone.
  const noise=document.createElement('canvas');noise.width=noise.height=512;
  const ctx=noise.getContext('2d'),im=ctx.createImageData(512,512);
  for(let i=0;i<512*512;i++){
    const x=i%512,y=i>>9;
    const val=206+31*random()+7*sin(x*.15+sin(.051*y))+4*sin(.034*y+.004*x);
    im.data.set([val,val,val,255],i*4);
  }
  ctx.putImageData(im,0,0);
  const patina=new T.CanvasTexture(noise);patina.wrapS=patina.wrapT=T.RepeatWrapping;
  const enamel=new T.MeshStandardMaterial({roughness:.782});
  enamel.onBeforeCompile=shader=>{
    shader.uniforms.saltMap={value:patina};
    shader.vertexShader='varying vec3 wharfP;\n'+shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\nwharfP = (instanceMatrix * vec4(position,1.)).xyz;');
    shader.fragmentShader='varying vec3 wharfP;uniform sampler2D saltMap;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      vec2 uvW=vec2(wharfP.x+wharfP.y*.899,wharfP.z+(wharfP.x-wharfP.y)*.11);
      float wash=texture2D(saltMap,uvW*vec2(.24,.041)).r;
      float grain=texture2D(saltMap,uvW*.44).g;
      float damp=smoothstep(.16,1.62,wharfP.z-.2*sin(wharfP.y*15.5));
      diffuseColor.rgb*=vec3(.71+.18*damp,.73+.16*damp,.63+.26*damp)*(.24+.82*wash*grain);
    `);
  };
  for(const s of [-1,1]){
    for(const d of [-1,1]){
      const a=V(32.82*s,-43.5+21.62*d,3.631);
      const b=V(29.676*s,-43.5+14.527*d,1.75);
      const c=a.clone().lerp(b,.5);c.z-=.611;
      const q=new T.QuadraticBezierCurve3(a,c,b).getPoints(10);
      for(let i=0;i<10;i++)tube(q[i].toArray(),q[i+1].toArray(),.043,0xa28352);
      cyl(a.x,a.y,3.432,.209,.405,ink);cyl(a.x,a.y,3.679,.274,.114,ochre);
    }
  }
  const materials=[enamel,enamel,new T.MeshStandardMaterial({metalness:.24,roughness:.21}),
    new T.MeshStandardMaterial({roughness:.89}),enamel,new T.MeshBasicMaterial()];
  const geo=[new T.BoxGeometry(),new T.CylinderGeometry(1,1,1,8).rotateX(PI/2),
    new T.BoxGeometry(),new T.TorusGeometry(1,.289,6,19),
    new T.CylinderGeometry(1,1,1,40,1,false,-PI/2,PI).rotateX(PI/2),new T.BoxGeometry()];
  sets.forEach((list,k)=>{
    if(!list.length)return;
    const batch=new T.InstancedMesh(geo[k],materials[k],list.length);
    batch.name=['Concrete and joinery','Pile caps and tubes','Glazing','Rubber rings','Roundheads','Platform lights'][k];
    list.forEach(([m,c],i)=>{batch.setMatrixAt(i,m);batch.setColorAt(i,c);});
    batch.frustumCulled=false;batch.castShadow=k===0||k===4;batch.receiveShadow=true;root.add(batch);
  });
  return {views:[
    {name:'天星碼頭',eye:[-21,-132,23.41],look:[-2,-31,5.56]},
    {name:'候船廊',eye:[1,-62,7.81],look:[-35,-39.6,5.09]},
    {name:'登船口',eye:[-37.852,-43.286,5.23],look:[-29.45,-43.5,5.22]},
    {name:'尖沙咀站',eye:[-21,34.28,5.39],look:[-35,10,5.73]}
  ]};
};

