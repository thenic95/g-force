import {scatter} from './bake.js';
import {T,cyl,leaf,attach,Batch} from './mesh.js';
import {V,clamp} from './engine.js';
import {rockFace} from './topography.js';
import {noise} from './finishes.js';

function stone(seedValue){
  const g=new T.IcosahedronGeometry(1,0);
  const pts=g.attributes.position;
  for(let i=0;i<pts.count;i++){
    const x=pts.getX(i),y=pts.getY(i),z=pts.getZ(i);
    const r=.78+.38*noise(x*5+z*2+seedValue,y*5-3*x);
    pts.setXYZ(i,x*r+.25*y,clamp(y*r,-.59,.563)+.225*x,z*r)
  }
  g.computeVertexNormals();
  return g
}
function branchCards(){
  const g=new T.PlaneGeometry(1,1,2,1);
  const p=g.attributes.position,colors=[];
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),y=p.getY(i);
    p.setXYZ(i,x,y-.24*Math.abs(x),Math.abs(x)*.25);
    const light=.26+(y+.5)*.91;
    colors.push(light,light,light)
  }
  g.setAttribute('color',new T.Float32BufferAttribute(colors,3));g.computeVertexNormals();
  return g
}

// Positions are deterministic. Only instances near an edited section need
// clearance testing, and no new textures are needed when the track changes.
export function forest(scene,real,assets,map,data){
  const items=[],root=attach(scene,new T.Group()),outcrops=new Batch();
  const trees=real?new T.MeshBasicMaterial({map:assets.spruce,side:T.DoubleSide,alphaTest:.47,vertexColors:true}):null;
  const branch=real?branchCards():null;
  if(real){
    // Use the luminance of the needles to retain individual branches while
    // separating the blue-green core from the sunlit tips of the tree.
    trees.onBeforeCompile=shader=>{
      shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',
        '#include <map_fragment>\n float tip=smoothstep(.026,.38,diffuseColor.g); diffuseColor.rgb=mix(vec3(.009,.028,.024),vec3(.39,.455,.175),tip*.72)*.51+diffuseColor.rgb*vec3(.38,.51,.69);')
    }
  }
  const scale=real?1:1.55,{trees:plants,stones}=data?.trees?data:scatter(map,real);
  const sunlight=new T.Color(0xfff6d6);
  for(let i=0;i<plants.length;i+=8){
    const color=new T.Color(0x83a5bc).lerp(sunlight,plants[i+5]).multiplyScalar(plants[i+6]);
    items.push({x:plants[i],z:plants[i+1],h:plants[i+2],size:plants[i+3],angle:plants[i+4],color,wide:plants[i+7]})
  }
  const rocks=[];
  if(real){
    const rockMat=rockFace(assets.rock,0xf6f5eb),shapes=[stone(94),stone(317),stone(646)];
    for(let i=0;i<stones.length;i+=9){
      const mat=new T.Color(0xf6f4f1).multiplyScalar(stones[i+1]);
      outcrops.add(shapes[stones[i]],rockMat,V().fromArray(stones,i+2),V().fromArray(stones,i+5),stones[i+8],mat)
    }
    const group=attach(scene,new T.Group());
    outcrops.finish(group);
    // Keep an untouched copy so a later edit can bring back the same stones.
    for(const obj of group.children){
      obj.name='Shore rock';
      const bounds=[],matrix=new T.Matrix4(),box=new T.Box3();
      obj.geometry.computeBoundingBox();
      for(let i=0;i<obj.count;i++){
        obj.getMatrixAt(i,matrix);box.copy(obj.geometry.boundingBox).applyMatrix4(matrix);
        bounds.push(box.clone().expandByScalar(2.6))
      }
      rocks.push({obj,bounds,transforms:obj.instanceMatrix.array.slice(),colors:obj.instanceColor.array.slice()})
    }
  }
  const stamps=[];
  function cluster(){
    const b=new Batch();
    // Write directly to the final instance buffer. Reuse transformation
    // scratch space instead of allocating two matrices per tree.
    const cards=real?new T.InstancedMesh(branch,trees,items.length*2):null;
    const transform=new T.Matrix4(),axis=V(0,1,0),q=new T.Quaternion(),p=V(),scale=V();
    let index=0;
    for(const a of items){
      const {x,z,h,size,angle,color,wide}=a;
      const bottom=h-(real?Math.min(size*.31,2.25):1.32);
      if(real){
        p.set(x,bottom+size*.5,z);scale.set(size*wide,size,size*wide);
        for(let side=0;side<2;side++){
          q.setFromAxisAngle(axis,angle+side*Math.PI*.5);
          cards.setMatrixAt(index,transform.compose(p,q,scale));
          cards.setColorAt(index++,color)
        }
      }else{
        b.add(cyl,0x765d47,V(x,bottom+size*.22,z),V(.57,size*.44,.57));
        b.add(leaf,0x3c5647,V(x,bottom+size*.54,z),V(size*.31,size*.65,size*.31));
        b.add(leaf,0x637b50,V(x,bottom+size*.794,z),V(size*.226,size*.61,size*.226))
      }
    }
    if(cards){cards.castShadow=cards.receiveShadow=true;root.add(cards)}else b.finish(root);
    for(const obj of root.children){
      obj.name='Forest';obj.frustumCulled=false;
      stamps.push({obj,colors:obj.instanceColor?.array.slice(),saved:obj.instanceMatrix.array.slice(),copies:obj.count/items.length})
    }
  }
  cluster();
  return track=>{
    const nearby=new Map(),cell=10;
    for(let j=0;j<track.count;j+=3){
      if(track.frames[j].seg===track.openSegment)continue;
      const p=track.frames[j].p,key=1000*Math.floor(p.x/cell)+Math.floor(p.z/cell);
      if(!nearby.has(key))nearby.set(key,[]);
      nearby.get(key).push(p)
    }
    const blocked=a=>{
      const x=Math.floor(a.x/cell),z=Math.floor(a.z/cell);
      const r2=(2*scale+.24*a.size)**2;
      for(let i=x-1;i<=x+1;i++)for(let j=z-1;j<=z+1;j++){
        const list=nearby.get(1000*i+j);
        if(list?.some(p=>p.y<a.h+a.size+2&&(a.x-p.x)**2+(a.z-p.z)**2<r2))return true
      }
      return false
    };
    // Cull stones projecting from steep faces into the swept path.
    for(const {obj,bounds,transforms,colors} of rocks){
      let count=0;
      for(let index=0;index<bounds.length;index++){
        const box=bounds[index];
        let hit=false;
        for(let x=Math.floor(box.min.x/cell);!hit&&x<=Math.floor(box.max.x/cell);x++){
          for(let z=Math.floor(box.min.z/cell);z<=Math.floor(box.max.z/cell);z++){
            if(nearby.get(1000*x+z)?.some(p=>box.containsPoint(p))){hit=true;break}
          }
        }
        if(hit)continue;
        obj.instanceMatrix.array.set(transforms.subarray(index*16,index*16+16),count*16);
        obj.instanceColor.array.set(colors.subarray(index*3,index*3+3),count*3);
        count++
      }
      obj.count=count;obj.instanceMatrix.needsUpdate=obj.instanceColor.needsUpdate=true;
      obj.boundingSphere=null
    }
    // Copy complete runs of unchanged trees. Preserve the pristine
    // transformations so an undo can restore every occluded instance.
    const spans=[];
    let first=-1;
    for(let i=0;i<=items.length;i++){
      if(i<items.length&&!blocked(items[i])){
        if(first<0)first=i
      }else if(first>=0){spans.push([first,i]);first=-1}
    }
    for(const {obj,saved,copies,colors} of stamps){
      let count=0;
      for(const [a,b] of spans){
        obj.instanceMatrix.array.set(saved.subarray(a*copies*16,b*copies*16),count*16);
        if(colors)obj.instanceColor.array.set(colors.subarray(a*copies*3,b*copies*3),count*3);
        count+=(b-a)*copies
      }
      obj.count=count;obj.instanceMatrix.needsUpdate=true;
      if(obj.instanceColor)obj.instanceColor.needsUpdate=true
    }
  }
}
