// Read-only contact surface shared by the captain and surface-hull guard.
// Preserve the original bathymetry for sonar and underwater controllers.
(function(global){
  'use strict';

  // Orthographic top envelope of the same triangles as the rendered island.
  // Work in small tiles so a visit to the pier doesn't bake the open sea.
  function patch(T,env,centre){
    const radius=(centre.rx||centre.r)+6, resolution=8, half=Math.ceil(radius*resolution);
    const width=half*2+1, heights=new Float32Array(width*width).fill(-3);
    const v=new T.Vector3();
    let vertices=new Float32Array(0);
    function stamp(geo,matrix,ceiling=Infinity){
      const p=geo.attributes.position, index=geo.index?.array;
      if(vertices.length<p.count*3)vertices=new Float32Array(p.count*3);
      for(let i=0;i<p.count;i++){
        v.fromBufferAttribute(p,i).applyMatrix4(matrix);
        vertices[i*3]=(v.x-centre.x)*resolution+half;
        vertices[i*3+1]=(v.y-centre.y)*resolution+half;
        vertices[i*3+2]=v.z;
      }
      const n=index?index.length:p.count;
      for(let i=0;i<n;i+=3){
        const a=(index?index[i]:i)*3,b=(index?index[i+1]:i+1)*3,c=(index?index[i+2]:i+2)*3;
        const ax=vertices[a],ay=vertices[a+1],az=vertices[a+2];
        const bx=vertices[b],by=vertices[b+1],bz=vertices[b+2];
        const cx=vertices[c],cy=vertices[c+1],cz=vertices[c+2];
        if(Math.max(az,bz,cz)<-2 || Math.max(az,bz,cz)>ceiling)continue;
        const det=(bx-ax)*(cy-ay)-(by-ay)*(cx-ax);
        if(Math.abs(det)<1e-7)continue;
        const x0=Math.max(0,Math.ceil(Math.min(ax,bx,cx))), x1=Math.min(width-1,Math.max(ax,bx,cx));
        const y0=Math.max(0,Math.ceil(Math.min(ay,by,cy))), y1=Math.min(width-1,Math.max(ay,by,cy));
        for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){
          const u=((x-ax)*(cy-ay)-(y-ay)*(cx-ax))/det;
          const w=((bx-ax)*(y-ay)-(by-ay)*(x-ax))/det;
          if(u<-.00001||w<-.00001||u+w>1.00001)continue;
          const id=y*width+x;
          heights[id]=Math.max(heights[id],az+u*(bz-az)+w*(cz-az));
        }
      }
    }
    const nearby=(x,y)=>Math.abs(x-centre.x)<radius+6&&Math.abs(y-centre.y)<radius+6;
    const grove=env.islandSurfaces.find(g=>g.isl===centre);
    if(grove){
      grove.turf.updateWorldMatrix(true,false);
      stamp(grove.turf.geometry,grove.turf.matrixWorld);
      // Sample only the low granite apron and original doorstep triangles.
      const yard=centre.lighthouse && env.keeperShell?.getObjectByName('body_granite');
      if(yard){
        yard.updateWorldMatrix(true,false);
        stamp(yard.geometry,yard.matrixWorld,6.03);
      }
    }
    for(const m of env.shoreScans.children){
      if(!nearby(m.position.x,m.position.y))continue;
      m.updateWorldMatrix(true,false);
      stamp(m.fullGeometry||m.geometry,m.matrixWorld);
    }
    const matrix=new T.Matrix4(), stones=env.rockFootings;
    stones.updateWorldMatrix(true,false);
    for(let i=0;i<stones.count;i++){
      stones.getMatrixAt(i,matrix);
      matrix.premultiply(stones.matrixWorld);
      if(nearby(matrix.elements[12],matrix.elements[13]))stamp(env.footingFull,matrix);
    }
    return function(x,y){
      const u=(x-centre.x)*resolution+half,w=(y-centre.y)*resolution+half;
      if(u<0||w<0||u>=width-1||w>=width-1)return -3;
      const i=Math.floor(u),j=Math.floor(w),p=i+j*width;
      const low=heights[p]+(u-i)*(heights[p+1]-heights[p]);
      const high=heights[p+width]+(u-i)*(heights[p+width+1]-heights[p+width]);
      return low+(w-j)*(high-low);
    };
  }

  global.createShoreWalk=function({T,env,site}){
    const features=[...env.islands,...env.reefs], tiles=new Map();
    const light=global.createLightStation?.(T,env);
    let stamp=-1,shell=null;
    const spawn={x:49.5,y:-38,yaw:Math.PI};
    function ground(x,y){
      // A slow connection can finish loading the scans after the first frame.
      if(stamp!==env.shoreScans.children.length||shell!==env.keeperShell){
        tiles.clear();stamp=env.shoreScans.children.length;shell=env.keeperShell;
      }
      // Sand spits are part of the bathymetry, not the island turf mesh.
      let z=Math.max(-3,env.seabedZ(x,y));
      for(const f of features){
        if(Math.abs(x-f.x)>(f.rx||f.r)+6 || Math.abs(y-f.y)>(f.ry||f.r)+6)continue;
        if(!tiles.has(f))tiles.set(f,patch(T,env,f));
        z=Math.max(z,tiles.get(f)(x,y));
      }
      return z;
    }
    const stairs=y=>Math.abs(y+35.2)<.84||Math.abs(y+46.14)<.84;
    function deck(x,y){
      if(x>=30&&x<=45.04&&Math.abs(y+38)<=1.51)return 1.82+(x-30)*Math.tan(.177);
      if(x>=20.56&&x<=22.18&&stairs(y))return site.stairHeight?.(x,y) ?? (1.01+.81*Math.min(1,(x-20.56)/1.44));
      if(x>=22&&x<=30&&y>=-47.38&&y<=-28.62)return 1.82;
      for(const f of site.footprints){
        if(f.x<22&&Math.abs(x-f.x)<=f.w+.015&&Math.abs(y-f.y)<=f.d+.015)return 1.01;
      }
      return null;
    }
    function blocked(x,y,swimming=false){
      if(light?.rail(x,y))return true;
      if(x>21.62&&x<22.35&&y>=-47.45&&y<=-28.55&&!stairs(y))return true;
      if(x>23.72&&x<29.77&&y>-46.13&&y< -38.86)return true;
      if(x>=20.48&&x<=30.3&&y>=-53&&y<=-23){
        // The end rail has a gap at each rescue ladder. The upper stair sides
        // are solid but leave the whole central passage clear.
        if(!swimming){
          const d=Math.abs(y+38);
          if(Math.abs(x-21.845)<.216 && ((d>9.6&&d<11.38)||(d>12.09&&d<14.76)))return true;
          if(x>=20.52&&x<=22.18&&Math.abs(Math.min(Math.abs(y+35.2),Math.abs(y+46.14))-.945)<.206)return true;
        }
        if(x>22&&x<30){
          if(site.crane?.blocks){
            if(site.crane.blocks(x,y))return true;
          }else{
            if(Math.hypot(x-24.37,y+31.7)<.93)return true;
            for(const [cx,cy] of site.cargo)if(Math.abs(x-cx)<.82&&Math.abs(y-cy)<.78)return true;
          }
          // Guard the deck floodlights, flotation rings and four separate drums.
          if((x-29.54)**2+(Math.abs(y+38)-8.65)**2<.29**2)return true;
          if(Math.abs(x-22.48)<.31&&Math.min(Math.abs(y+44.64),Math.abs(y+38.13),Math.abs(y+32.9))<.4)return true;
          const u=Math.abs(x-28.41)-.32,v=Math.abs(y+36.665)-.325;
          if(u*u+v*v<.492**2)return true;
        }
      }
      if(!swimming && x>=30&&x<43.63&&Math.abs(Math.abs(y+38)-1.53)<.20)return true;
      for(const grove of env.islandSurfaces){
        const dx=x-grove.isl.x,dy=y-grove.isl.y;
        if(Math.abs(dx)>17||Math.abs(dy)>13)continue;
        for(const trunk of grove.trunks){
          if((dx-trunk.x)**2+(dy-trunk.y)**2<trunk.r**2)return true;
        }
        if(grove.isl.lighthouse){
          const u=.929*(dx+.55)+.371*(dy+.4),v=-.371*(dx+.55)+.929*(dy+.4);
          if(Math.hypot(u+2.05,v-.34)<1.78 || (u>-.96&&u<3.91&&v>-2.24&&v<2.07))return true;
        }
      }
      return false;
    }
    function surface(x,y){
      const tread=light?.stairHeight(x,y);
      if(tread!=null)return Math.max(tread,ground(x,y));
      const platform=deck(x,y);
      return platform===null ? ground(x,y) : x<36 ? platform : Math.max(ground(x,y),platform);
    }
    function cameraBarrier(x,y,z){
      if(x>23.72&&x<29.77&&y>-46.13&&y< -38.86)return z<6.4;
      // A camera looking toward the workshop passes above the oil drums.
      if(x>27.55&&x<29.22&&y>-37.47&&y< -35.91)return z<2.82;
      if(x>=22&&x<30&&y>-36.6&&y< -28.4){
        if(site.crane?.blocks?.(x,y,z,z+.045,.092))return true;
        if(Math.hypot(x-29.54,y+29.4)<.19&&z<6.48)return true;
      }
      if(x>20&&x<44)return z<3.14&&blocked(x,y);
      return z<8.5 && blocked(x,y);
    }
    // Pick a step over the gunwale, not a fixed spawn on the home island.
    // Prefer firm, low ground. A high rock face is not a walkable landing.
    function overSide(boat,vessels) {
      const s=Math.sin(boat.heading), c=Math.cos(boat.heading);
      const near=features.reduce((best,f)=>{
        const d=Math.hypot(f.x-boat.east,f.y-boat.north)-(f.rx||f.r);
        return d<best.d ? {d,f}:best;
      },{d:Infinity}).f;
      let best=null, bestScore=Infinity;
      for(let j=0;j<16;j++){
        const a=j*Math.PI/8, dx=Math.cos(a), dy=Math.sin(a);
        const forward=dx*s+dy*c, side=dx*c-dy*s;
        const edge=Math.min((boat.length*.5+(forward<0?boat.leg:0))/Math.abs(forward),
          boat.beam*.5/Math.abs(side));
        for(const step of [.72,1.1,1.5,1.94]){
          const distance=edge+step;
          const x=boat.east+distance*dx, y=boat.north+distance*dy;
          const z=surface(x,y);
          if(blocked(x,y) || z>1.2 || (step>.72 && z<-.28))continue;
          if(vessels.some(v=>{
            const vx=x-v.east,vy=y-v.north;
            const h=Math.sin(v.heading),k=Math.cos(v.heading);
            const along=vx*h+vy*k;
            return along>-.5*v.length-v.leg-.32 && along<.5*v.length+.32 &&
              Math.abs(vx*k-vy*h)<.5*v.beam+.32;
          }))continue;
          const wet=z<-.28;
          if(!wet && Math.max(surface(x+.19,y),surface(x-.19,y),surface(x,y+.19),surface(x,y-.19))>z+.39)continue;
          const score=(wet?6:0)+distance*.21+step*.25+(near?Math.hypot(near.x-x,near.y-y)*.19:0);
          if(score<bestScore) {
            bestScore=score;
            best={x,y,z,yaw:Math.atan2(dy,dx),wet,kind:wet?'下水游泳':'上岸探索'};
          }
        }
      }
      return best;
    }
    return {surface,blocked,deck,spawn,ground,cameraBarrier,overSide,light};
  };
})(window);
