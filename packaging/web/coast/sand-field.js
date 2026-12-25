// A small, fixed-step shallow water grid in metres. The north edge is inland.
// Each signed edge flow is a depth transferred from one cell to its neighbour
// in one step. Only the offshore reservoirs may add or remove water.
(function(root){
  'use strict';
  const W=291, H=176, N=W*H, X=-53.6, Y=20.8, DX=.08, DT=1/60;
  const clamp=(v,a,b)=>Math.max(a,Math.min(v,b));
  const fade=x=>{x=clamp(x,0,1);return x*x*(3-2*x);};
  const array=()=>new Float32Array(N);
  class SandField {
    constructor(height){
      this.base=array(); this.bed=array(); this.water=array(); this.wet=array();
      this.rim=array(); this.flowX=array(); this.flowY=array();
      this.foam=array(); this.editable=array(); this.impact=0; this.mouth=[];
      this.waveFront=new Float32Array(W);this.inlet=array();
      this.rocks=[]; this.undoStack=[];
      for(let j=0,k=0;j<H;j++)for(let i=0;i<W;i++,k++){
        const x=X+i*DX, y=Y+j*DX;
        const z=this.base[k]=height(x,y);
        // Protect the stair foundations, reef toes and the outside seam.
        const back=32.62-.42*fade((1.56-Math.abs(x+42))/.62)-.045*Math.max(0,Math.abs(x+42)-2)**2;
        this.editable[k]=fade((10.15-Math.abs(x+42))/.82)*fade((back-y)/.27)*fade((y-23.95)/.78);
        // Feather offshore forcing into free flow. A hard reservoir line
        // here creates a ruler-straight standing breaker at low tide.
        const edge=Math.min(y-24+.31*Math.sin(x*.91),Math.min(i,W-1-i)*DX-1.25);
        const mix=fade(-edge/1.42)*fade((-z-.14)/.24);
        if(mix>0){
          this.inlet[k]=.36*mix;
          this.mouth.push(k);
        }
      }
      this.reset();
    }
    reset(){
      this.bed.set(this.base);
      this.rocks.length=0;
      this.fill();
    }
    fill(){
      this.rim.fill(0);this.foam.fill(0);this.flowX.fill(0);this.flowY.fill(0);
      for(let k=0;k<N;k++){
        this.water[k]=Math.max(0,-this.base[k]);
        this.wet[k]=fade((.22-this.base[k])/.29);
      }
    }
    remember(){
      if(this.undoStack.length===12)this.undoStack.shift();
      this.undoStack.push([this.bed.slice(),this.water.slice(),this.wet.slice(),this.rim.slice(),this.rocks.map(stone=>({...stone}))]);
    }
    undo(){
      const snapshot=this.undoStack.pop();
      if(!snapshot)return false;
      [this.bed,this.water,this.wet,this.rim].forEach((v,i)=>v.set(snapshot[i]));
      this.rocks=snapshot[4];
      this.flowX.fill(0);this.flowY.fill(0);this.foam.fill(0);
      return true;
    }
    sample(x,y,v=this.bed){
      const u=clamp((x-X)/DX,0,W-1.0001),r=clamp((y-Y)/DX,0,H-1.0001);
      const i=u|0,j=r|0,a=u-i,b=r-j,k=i+j*W;
      return (1-b)*((1-a)*v[k]+a*v[k+1])+b*((1-a)*v[k+W]+a*v[k+W+1]);
    }
    seatRocks(){
      const {bed,rim}=this;
      // Rebuild the obstruction from the live sand instead of leaving
      // an immovable pedestal beneath a rock after a terrain edit.
      rim.fill(0);
      for(const rock of this.rocks){
        const {x,y,r}=rock;
        rock.z=this.sample(x,y);
        const cx=(x-X)/DX,cy=(y-Y)/DX,span=Math.ceil(r/DX)+1;
        for(let j=(cy|0)-span;j<=(cy|0)+span;j++)for(let i=(cx|0)-span;i<=(cx|0)+span;i++){
          if(i<1||i>=W-1||j<1||j>=H-1)continue;
          const k=i+j*W,d2=((i-cx)**2+(j-cy)**2)*DX*DX/(r*r);
          if(d2<1)rim[k]=Math.max(rim[k],rock.z+Math.sqrt(1-d2)*r*.89-bed[k]);
        }
      }
    }
    brush(x,y,r,tool,amount){
      // Bell-shaped cuts with low spoil banks along the two rims.
      const {bed,base,editable,rim}=this;
      const cx=(x-X)/DX,cy=(y-Y)/DX, span=r*1.52/DX;
      const left=Math.max(1,Math.floor(cx-span)),right=Math.min(W-2,Math.ceil(cx+span));
      const top=Math.min(H-2,Math.ceil(cy+span)),bottom=Math.max(1,Math.floor(cy-span));
      const rock=tool==='stone';
      let changed=false;
      if(tool==='smooth' && this.rocks.length){
        this.rocks=this.rocks.filter(stone=>{
          if(Math.hypot(stone.x-x,stone.y-y)>r+stone.r*.85)return true;
          changed=true;
          // Clear the full hidden footprint even with a narrow brush.
          const cx=Math.round((stone.x-X)/DX),cy=Math.round((stone.y-Y)/DX),n=Math.ceil(stone.r/DX)+1;
          for(let j=cy-n;j<=cy+n;j++)for(let i=cx-n;i<=cx+n;i++){
            if(i<1||i>=W-1||j<1||j>=H-1)continue;
            const k=i+j*W;
            if(Math.hypot(X+i*DX-stone.x,Y+j*DX-stone.y)>stone.r+DX*.5)continue;
            bed[k]=base[k];this.foam[k]=this.flowX[k]=this.flowY[k]=0;
            this.water[k]=Math.max(0,-base[k]);
          }
          return false;
        });
        if(changed&&!this.rocks.length)this.rim.fill(0);
      }
      if(rock){
        if(this.rocks.length>=32||this.sample(x,y,editable)<.7||this.sample(x,y,rim)>.01)return false;
        this.rocks.push({x,y,r,angle:(this.rocks.length*2.4+x*y)%6.28,z:this.sample(x,y)});
      }
      for(let j=bottom;j<=top;j++)for(let i=left;i<=right;i++){
        const k=i+j*W, d2=((i-cx)**2+(j-cy)**2)*DX*DX/(r*r);
        if(d2>=2.25||!editable[k])continue;
        if(rock){
          if(d2<1){
            this.water[k]=Math.max(0,this.water[k]-Math.sqrt(1-d2)*r*.89);
            this.foam[k]=1;
          }
          continue;
        }
        const fall=1-fade(d2);
        let dz;
        if(tool==='smooth'){
          dz=(base[k]-bed[k])*Math.min(1,amount*11)*fall;
        }else{
          dz=tool==='dig'? -fall+.102*(1-fade(Math.abs(Math.sqrt(d2)-1.03)/.46)):fall;
          dz*=amount;
        }
        const old=bed[k],limit=editable[k];
        bed[k]=clamp(old+dz*limit,base[k]-.99*limit,base[k]+.98*limit);
        if(Math.abs(bed[k]-old)>.00001)changed=true;
      }
      if(changed){
        // Slump unstable faces, conserving sand during each exchange.
        for(let pass=0;pass<2;pass++)for(let j=bottom;j<=top;j++)for(let i=left;i<=right;i++){
          const k=i+j*W;
          if(editable[k]<.95)continue;
          for(let offset=1;offset<=W;offset+=W-1){
            const l=k+offset;
            if(editable[l]<.95)continue;
            const q=bed[k]-bed[l], excess=Math.abs(q)-DX*(1.1+.45*this.wet[k]);
            if(excess>0){
              const shift=.36*excess*Math.sign(q);
              bed[k]-=shift;bed[l]+=shift;
            }
          }
        }
      }
      if((changed||rock) && this.rocks.length)this.seatRocks();
      return changed||rock;
    }
    step(t,strength=1,swell=0){
      const {water:h,bed:b,rim,flowX:qx,flowY:qy,wet,foam}=this;
      const coeff=9.81*DT*DT/(DX*DX);
      // Keep the local shoreline coupled to the incoming swell, with a
      // smaller cross-wave to break up the run-up along the sand.
      if(strength!==null){
        const crest=Math.sin(1.51*t)+.31*Math.sin(2.79*t+.7);
        const level=.002+clamp(swell,-.13,.13)*.46+.114*strength*crest;
        for(let i=0;i<W;i++){
          const a=i*DX;
          this.waveFront[i]=level+strength*(.071*Math.sin(2.18*t+.89*a)+.046*Math.cos(1.37*a-.89*t));
        }
        for(let n=0;n<this.mouth.length;n++){
          const k=this.mouth[n],target=this.waveFront[k%W];
          h[k]+=this.inlet[k]*(Math.max(0,target-b[k]-rim[k])-h[k]);
        }
      }
      let energy=0;
      for(let k=0;k<N;k++){
        const z=b[k]+rim[k],s=z+h[k];
        let out=0;
        for(let axis=0;axis<2;axis++){
          if(axis===0?k%W===W-1:k>=N-W)continue;
          const l=k+(axis?W:1), flux=axis?qy:qx;
          const zz=b[l]+rim[l],head=zz+h[l],sill=Math.max(z,zz);
          const dh=Math.max(s,head)-sill;
          if(dh<=.0003){flux[k]=0;continue;}
          const drive=Math.max(s,sill)-Math.max(head,sill);
          // Limit the donor to a quarter of its volume per edge, so that
          // even four outgoing fluxes can never create negative depth.
          let f=flux[k]*(dh<.022?.66:.967)+coeff*Math.min(.38,dh)*drive;
          f=clamp(f,-.249*Math.min(h[l],Math.max(0,head-sill)),.249*Math.min(h[k],Math.max(0,s-sill)));
          flux[k]=f;
          out+=Math.abs(f);
        }
        if(out>.001 && h[k]<.19 && k>W*44 && k%W>21 && k%W<W-22)energy+=out;
      }
      for(let k=0;k<N;k++){
        const incoming=(k?qx[k-1]:0)+(k>=W?qy[k-W]:0);
        const dh=incoming-qx[k]-qy[k];
        h[k]=Math.max(0,h[k]+dh);
        wet[k]=h[k]>.004?1:Math.max(0,wet[k]-.00165);
        foam[k]=Math.min(1,foam[k]*.934+Math.max(0,dh)*7.6);
      }
      this.impact+=.064*(energy/(energy+24)-this.impact);
    }
  }
  root.SandField=SandField;
  Object.assign(SandField,{W,H,X,Y,DX,DT});
})(typeof window==='undefined'?module.exports:window);
