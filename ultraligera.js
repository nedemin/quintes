// V83: reversible, web-only lightweight renderer. All original geometry,
// materials, lights and collision objects remain available to the other modes.
export function ultraPixelRatio(dpr, width, height) {
  return Math.min(dpr || 1, .70, 960 / Math.max(1,width,height));
}
export function createUltraLite(T, scene, renderer, hemi, sun) {
  const materials = new WeakMap(), arrays = new WeakMap(), textures = new WeakMap();
  const alternatives = [];
  let stamp=0;
  const eye=new T.Vector3(), world=new T.Vector3();
  function lowTexture(source) {
    if (!source || !source.isTexture || source.isCompressedTexture || source.isDataTexture || source.isVideoTexture || source.isCubeTexture || source.isRenderTargetTexture) return source;
    if (textures.has(source)) return textures.get(source);
    const image=source.image, w=image?.width || image?.naturalWidth, h=image?.height || image?.naturalHeight;
    if (!w || !h) return source;
    const scale=Math.min(1,512/Math.max(w,h));
    const canvas=document.createElement('canvas');
    canvas.width=Math.max(1,Math.round(w*scale)); canvas.height=Math.max(1,Math.round(h*scale));
    try {
      const ctx=canvas.getContext('2d'); if(!ctx)return source;
      ctx.drawImage(image,0,0,canvas.width,canvas.height);
      const t=new T.CanvasTexture(canvas);
      // Do not clone a Texture source then assign image: Source is shared.
      for (const k of ['mapping','channel','wrapS','wrapT','flipY','colorSpace','premultiplyAlpha','matrixAutoUpdate','rotation']) t[k]=source[k];
      t.offset.copy(source.offset);t.repeat.copy(source.repeat);t.center.copy(source.center);t.matrix.copy(source.matrix);
      t.anisotropy=1;t.minFilter=T.LinearMipmapLinearFilter;t.magFilter=T.LinearFilter;
      t.generateMipmaps=true;t.needsUpdate=true;
      textures.set(source,t);return t;
    } catch (_) {return source;}
  }
  function lowMaterial(m) {
    if (!m?.isMeshStandardMaterial && !m?.isMeshPhongMaterial && !m?.isMeshBasicMaterial) return m;
    let entry=materials.get(m);
    if (!entry) {
      const n=m.isMeshBasicMaterial?new T.MeshBasicMaterial():new T.MeshLambertMaterial();
      n.name=m.name+' · ligera';
      entry={n,stamp:-1,map:undefined,alphaMap:undefined,emissiveMap:undefined};
      materials.set(m,entry);
    }
    const n=entry.n;
    if(entry.stamp===stamp)return n;
    entry.stamp=stamp;
    n.color.copy(m.color);
    if(n.emissive && m.emissive){n.emissive.copy(m.emissive);n.emissiveIntensity=m.emissiveIntensity;}
    for(const k of ['opacity','visible','wireframe','depthTest','depthWrite','polygonOffsetFactor','polygonOffsetUnits','colorWrite','blendSrc','blendDst','blendEquation','blendSrcAlpha','blendDstAlpha','blendEquationAlpha']) if(m[k]!==undefined)n[k]=m[k];
    for(const k of ['transparent','alphaTest','alphaHash','side','shadowSide','vertexColors','flatShading','polygonOffset','blending','premultipliedAlpha','toneMapped','fog','clippingPlanes','clipIntersection','clipShadows','forceSinglePass']){
      if(m[k]!==undefined&&n[k]!==m[k]){n[k]=m[k];n.needsUpdate=true;}
    }
    for(const k of ['map','alphaMap','emissiveMap']){
      if(k in n && entry[k]!==m[k]){entry[k]=m[k];n[k]=lowTexture(m[k]);n.needsUpdate=true;}
    }
    return n;
  }
  function lowMaterials(original) {
    if(!Array.isArray(original))return lowMaterial(original);
    let list=arrays.get(original);
    if(!list){list=new Array(original.length);arrays.set(original,list);}
    for(let i=0;i<original.length;i++)list[i]=lowMaterial(original[i]);
    return list;
  }
  function alternative(real, simple, sync) { alternatives.push({real,simple:[...simple],sync}); }
  function render(camera, viewer) {
    stamp++;
    const swapped=[], visibility=[], lights=[], choices={point:[],spot:[]};
    const oldHemi=hemi.intensity,oldSun=sun.intensity,oldMatrixAutoUpdate=scene.matrixWorldAutoUpdate;
    function setVisible(o,value){if(o.visible!==value){visibility.push([o,o.visible]);o.visible=value;}}
    try {
      // Only presentation meshes are substituted. Original positions, lights,
      // door animation, physics and source materials are never changed.
      for(const {real,simple,sync} of alternatives){
        if(!real.visible)continue;
        sync?.();
        setVisible(real,false);for(const o of simple)setVisible(o,true);
      }
      scene.updateMatrixWorld();scene.matrixWorldAutoUpdate=false;
      if(viewer){eye.copy(viewer);eye.y+=1.65;}else camera.getWorldPosition(eye);
      scene.traverseVisible(o=>{
        if(o.isMesh && o.material){
          const original=o.material, low=lowMaterials(original);
          if(low!==original){swapped.push([o,original]);o.material=low;}
        } else if(o.isPointLight || o.isSpotLight) {
          const bucket=o.isSpotLight?choices.spot:choices.point;
          lights.push(o);
          if(o.intensity>.005){
            world.setFromMatrixPosition(o.matrixWorld);
            const d=world.distanceTo(eye),range=o.distance||100;
            const score=d/(Math.max(1,range)) + d*.025;
            bucket.push({o,score});
          }
        }
      });
      const keep=new Set();
      for(const [list,limit] of [[choices.point,3],[choices.spot,4]]){
        list.sort((a,b)=>a.score-b.score);
        for(const a of list.slice(0,limit))keep.add(a.o);
      }
      for(const o of lights)if(!keep.has(o))setVisible(o,false);
      // Approximate bounce to keep rooms legible without shadows/PBR.
      hemi.intensity=oldHemi+.32;sun.intensity=oldSun*.78;
      renderer.render(scene,camera);
    } finally {
      hemi.intensity=oldHemi;sun.intensity=oldSun;scene.matrixWorldAutoUpdate=oldMatrixAutoUpdate;
      for(let i=swapped.length-1;i>=0;i--){const [o,m]=swapped[i];o.material=m;}
      for(let i=visibility.length-1;i>=0;i--){const [o,v]=visibility[i];o.visible=v;}
    }
  }
  return {render,alternative};
}
