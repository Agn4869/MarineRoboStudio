// Three r149 draws every instance in a batch, including objects behind the eye.
// Keep the source for physics, picking and complete shadow-map refreshes.
// Instances are fixed in the world; only the camera and source buffers change.
(function (root) {
  'use strict';
  class MarineViewBatch {
    constructor(T,source,bound) {
      this.source=source;
      this.bound=bound;
      const subset=this.subset=source.clone(false);
      subset.name=source.name+' (visible)';
      subset.castShadow=subset.frustumCulled=subset.visible=false;
      subset.instanceMatrix.setUsage(T.DynamicDrawUsage);
      if(subset.instanceColor)subset.instanceColor.setUsage(T.DynamicDrawUsage);
      const n=source.instanceMatrix.count;
      this.indices=new Uint32Array(n);
      this.bounds=new Float32Array(4*n);
      this.local=new T.Matrix4();
      this.world=new T.Matrix4();
      this.sphere=new T.Sphere();
    }
    select(view,mirror=null) {
      const {source,subset,bound,bounds,indices,local,world,sphere}=this;
      const matrix=source.instanceMatrix,color=source.instanceColor;
      const moved=this.version!==matrix.version||!world.equals(source.matrixWorld);
      const rebuild=moved||source.count>this.known;
      if(moved)world.copy(source.matrixWorld);
      if(color&&!subset.instanceColor)subset.instanceColor=color.clone();
      subset.geometry=source.geometry;
      let write=rebuild||this.colorVersion!==color?.version, count=0;
      for(let i=0;i<source.count;i++){
        if(rebuild){
          source.getMatrixAt(i,local);
          sphere.copy(bound).applyMatrix4(local).applyMatrix4(world);
          sphere.center.toArray(bounds,4*i);
          bounds[4*i+3]=sphere.radius+.05;
        }
        sphere.center.fromArray(bounds,4*i);
        sphere.radius=bounds[4*i+3];
        if(!view.intersectsSphere(sphere)&&!mirror?.intersectsSphere(sphere))continue;
        if(indices[count]!==i)write=true;
        indices[count++]=i;
      }
      if(rebuild)this.known=source.count;
      this.version=matrix.version;
      this.colorVersion=color?.version;
      if(write||count!==subset.count){
        subset.count=count;
        if(!count)return;
        for(let j=0;j<count;j++){
          subset.instanceMatrix.copyAt(j,matrix,indices[j]);
          if(color)subset.instanceColor.copyAt(j,color,indices[j]);
        }
        subset.instanceMatrix.updateRange.count=16*count;
        subset.instanceMatrix.needsUpdate=true;
        if(color){
          subset.instanceColor.updateRange.count=3*count;
          subset.instanceColor.needsUpdate=true;
        }
      }
    }
  }
  root.MarineViewBatch=MarineViewBatch;
})(window);
