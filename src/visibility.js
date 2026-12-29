import {Box3,BufferAttribute,DynamicDrawUsage,Frustum,Matrix4,Vector3} from 'three';

// These meshes are in world coordinates. Retain the original index range
// for raycasts and shadows, plus a compact range per active camera. The
// lake has its own projection, including the oblique shoreline clip plane.
function ranges(geometry,blocks,views){
  const source=geometry.index.array,n=source.length;
  const array=new source.constructor((views+1)*n);
  array.set(source);
  const index=new BufferAttribute(array,1).setUsage(DynamicDrawUsage);
  geometry.setIndex(index);
  geometry.setDrawRange(0,n);
  const states=Array.from({length:views},(_,i)=>({
    start:(i+1)*n,mask:new Uint8Array(blocks.length)
  }));
  const frustum=new Frustum(),matrix=new Matrix4();
  return camera=>{
    const state=states[views===2&&!camera.layers.isEnabled(1)?1:0];
    const {mask,start}=state;
    frustum.setFromProjectionMatrix(matrix.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
    let offset=0,changed=-1;
    for(let i=0;i<blocks.length;i++){
      const b=blocks[i],inside=+frustum.intersectsBox(b.box);
      if(inside!==mask[i]){
        if(changed<0)changed=offset;
        mask[i]=inside
      }
      if(!inside)continue;
      if(changed>=0)array.set(b.indices,start+offset);
      offset+=b.indices.length
    }
    if(changed>=0&&offset>changed){
      index.addUpdateRange(start+changed,offset-changed);
      index.needsUpdate=true
    }
    geometry.setDrawRange(start,offset)
  }
}
function install(mesh,geometries){
  // Shadow maps use a separate callback and always see the full mesh.
  mesh.onBeforeRender=(_renderer,_scene,camera,geometry)=>geometries.get(geometry)?.select(camera);
  mesh.onAfterRender=(_renderer,_scene,_camera,geometry)=>{
    const data=geometries.get(geometry);
    if(data)geometry.setDrawRange(0,data.count)
  }
}
export function terrainVisibility(mesh,reflection){
  const {widthSegments:nx,heightSegments:nz}=mesh.geometry.parameters;
  const geometries=new Map(),point=new Vector3();
  for(const [g,step] of [[mesh.geometry,1],[reflection,2]]){
    const blocks=[],input=g.index.array,width=nx/step;
    // The full and reduced grids share vertices. Every box encloses the
    // complete patch, including the outer row and column along its seams.
    for(let y=0;y<nz;y+=34)for(let x=0;x<nx;x+=50){
      const w=Math.min(nx-x,50),h=Math.min(nz-y,34);
      const box=new Box3(),indices=new input.constructor(w*h*6/(step*step));
      for(let j=y;j<=y+h;j+=step){
        for(let i=x;i<=x+w;i+=step)box.expandByPoint(point.fromBufferAttribute(g.attributes.position,j*(nx+1)+i));
        if(j===y+h)continue;
        const k=(j/step*width+x/step)*6;
        indices.set(input.subarray(k,k+w/step*6),(j-y)/step*w/step*6)
      }
      blocks.push({box:box.expandByScalar(.005),indices})
    }
    geometries.set(g,{count:input.length,select:ranges(g,blocks,1)})
  }
  install(mesh,geometries)
}
export function railVisibility(rails,track){
  const boxes=[];
  for(let i=0;i<track.count;i+=32){
    const box=new Box3(),end=Math.min(i+32,track.count);
    for(let j=i;j<=end;j++)box.expandByPoint(track.frames[j%track.count].p);
    // Both running rails and the spine lie within one metre of the spline.
    boxes.push({box:box.expandByScalar(1.01),i,end})
  }
  for(const mesh of rails){
    const g=mesh.geometry,indices=g.index.array,pitch=indices.length/track.count;
    // Incomplete construction sketches can omit entire spans.
    if(!Number.isInteger(pitch)||track.openSegment!=null)continue;
    const blocks=boxes.map(({box,i,end})=>({box,indices:indices.subarray(i*pitch,end*pitch)}));
    install(mesh,new Map([[g,{count:indices.length,select:ranges(g,blocks,2)}]]))
  }
}
