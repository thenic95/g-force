import {railVisibility} from './visibility.js';
import {tieCount} from './spacing.js';
import {hardware} from './finishes.js';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';
import * as T from 'three';
import {V,tau,terrain,sample,clamp,spanBounds,spanSize} from './engine.js';
export {T};
export const up=V(0,1,0),orange=0xf86a13,blue=0x165467;
export function seed(n){return ()=>((n=(Math.imul(n,1664525)+1013904223)>>>0)/4294967296)}
const forms=new Map(),paint=new Map();
export function form(key,f){
  if(!forms.has(key)){const geo=f();geo.userData.keep=true;forms.set(key,geo)}
  return forms.get(key)
}
export const box=form('box',()=>new T.BoxGeometry()),cyl=form('cyl',()=>new T.CylinderGeometry(1,1,1,10)),rock=form('rock',()=>new T.DodecahedronGeometry(1,0)),leaf=form('leaf',()=>new T.ConeGeometry(1,1,9));
export function material(c){
  if(c.isMaterial)return c;
  if(!paint.has(c)){
    const mat=new T.MeshStandardMaterial({color:c,roughness:.79,metalness:.06});
    mat.userData.keep=true;paint.set(c,mat);
  }
  return paint.get(c);
}
export function attach(p,o,x=0,y=0,z=0){o.position.set(x,y,z);p.add(o);return o}
export function mesh(p,g,c,x=0,y=0,z=0,w=1,h=1,d=1){
  const m=attach(p,new T.Mesh(g,material(c)),x,y,z);
  m.castShadow=m.receiveShadow=true;m.scale.set(w,h,d);return m
}
export function empty(o){
  o.traverse(m=>{
    if(m.isInstancedMesh)m.dispose();
    if(m.geometry&&!m.geometry.userData.keep)m.geometry.dispose();
    if(m.material&&!m.material.userData.keep)m.material.dispose();
  });
  o.clear()
}
// Static repeated parts are instanced by shape and material, including the fasteners.
export class Batch{
  constructor(){this.parts=new Map()}
  add(shape,c,pos,scale,quat=null,tint=null){
    const base=!!c.isMaterial,key=shape.id+':'+(base?c.id:'multi')+(tint?':tint':'');
    if(!this.parts.has(key))this.parts.set(key,{shape,mat:base?c:material(0xffffff),items:[]});
    const q=typeof quat==='number'?new T.Quaternion().setFromAxisAngle(up,quat):quat;
    this.parts.get(key).items.push([new T.Matrix4().compose(pos,q??new T.Quaternion(),scale),base?tint:new T.Color(c)]);
  }
  block(c,x,y,z,w,h,d,angle=0){this.add(box,c,V(x,y,z),V(w,h,d),angle)}
  rod(c,a,b,r){
    const v=b.clone().sub(a);
    this.add(cyl,c,a.clone().lerp(b,.5),V(r,v.length(),r),new T.Quaternion().setFromUnitVectors(up,v.normalize()));
  }
  finish(root){
    for(const {shape,mat,items} of this.parts.values()){
      const m=new T.InstancedMesh(shape,mat,items.length);
      m.receiveShadow=true;m.castShadow=!['Stainless bolt','Zinc plated'].includes(mat.name);
      if(!m.castShadow)m.layers.set(1);
      items.forEach(([matrix,col],i)=>{m.setMatrixAt(i,matrix);if(col)m.setColorAt(i,col)});
      root.add(m);
    }
    this.parts.clear()
  }
}
export function lighting(scene,ride){
  scene.add(new T.HemisphereLight(ride?0xe9f3ff:0xfff8ef,ride?0xabb1a0:0xc2b6a4,ride?1.13:1.46));
  const l=attach(scene,new T.DirectionalLight(ride?0xffedd7:0xfff0d7,ride?3.45:2.08),ride?185:-166,ride?218:280,ride?-97:147);
  l.castShadow=true;
  const dim=ride?217:238;
  l.shadow.mapSize.set(2048,2048);
  Object.assign(l.shadow.camera,{left:-dim,right:dim,top:dim,bottom:-dim,near:1,far:760});
  l.shadow.camera.updateProjectionMatrix();l.shadow.normalBias=ride?.084:.143;l.shadow.bias=-.000095;l.shadow.radius=ride?1.42:2.8;
  l.shadow.autoUpdate=false;l.shadow.needsUpdate=true;
  attach(scene,new T.DirectionalLight(0xcfe0ff,ride?.42:.51),ride?-210:240,135,ride?186:-208);
  return l;
}
export function heat(a){
  if(!a)return 0xbb7ccc;
  const f=Math.hypot(a.g,a.lateral);
  return f>6?0xff3346:f>3.7?0xffb52c:a.g<.4?0x2796ff:0x36d982;
}
// The miniature's three tubes have identical sections. Sweep them
// together and upload a single set of normals, UVs and triangle indices.
// A pool belongs to one editor group. Only the last disposal returns it.
const editorBuffers=new WeakMap();
const rim=Array.from({length:8},(_,j)=>[Math.cos(tau*j/7),Math.sin(tau*j/7)]);
function modelRails(parent,t,mat,colors,ghost,span){
  const n=t.count,vertices=(n+1)*8,size=vertices*3;
  let store=editorBuffers.get(parent);
  if(!store||store.normal.length<size){
    const cap=Math.ceil(vertices/2048)*2048;
    store={pos:[0,1,2].map(()=>new Float32Array(cap*3)),normal:new Float32Array(cap*3),
      uv:new Float32Array(cap*2),index:new Uint16Array(cap*6)}
  }
  editorBuffers.delete(parent);
  const [left,right,spine]=store.pos,{normal,uv,index}=store;
  const radius=ghost?.28:.49,tint=colors?new Float32Array(size):null,color=new T.Color();
  const repeats=Math.max(1,Math.round(t.length/3));
  let count=0,maxRadius2=0;
  for(let i=0;i<=n;i++){
    const a=t.frames[i===n?0:i],r=a.r,h=a.n,p=a.p;
    maxRadius2=Math.max(maxRadius2,p.lengthSq());
    const lx=p.x-span*r.x,ly=p.y-span*r.y,lz=p.z-span*r.z;
    const rx=p.x+span*r.x,ry=p.y+span*r.y,rz=p.z+span*r.z;
    const sx=p.x-.79*h.x,sy=p.y-.79*h.y,sz=p.z-.79*h.z;
    if(tint)color.setHex(heat(colors[i===n?0:i]));
    for(let j=0;j<8;j++){
      const v=i*8+j,k=v*3,c=rim[j][0],s=rim[j][1];
      const x=r.x*c+h.x*s,y=r.y*c+h.y*s,z=r.z*c+h.z*s;
      normal[k]=x;normal[k+1]=y;normal[k+2]=z;
      left[k]=lx+x*radius;left[k+1]=ly+y*radius;left[k+2]=lz+z*radius;
      right[k]=rx+x*radius;right[k+1]=ry+y*radius;right[k+2]=rz+z*radius;
      if(!ghost){spine[k]=sx+x*.41;spine[k+1]=sy+y*.41;spine[k+2]=sz+z*.41}
      uv[2*v]=repeats*i/n;uv[2*v+1]=j/7;
      if(tint)color.toArray(tint,k);
      if(i<n&&j<7&&a.seg!==t.openSegment){
        index[count++]=v;index[count++]=v+8;index[count++]=v+9;
        index[count++]=v;index[count++]=v+9;index[count++]=v+1
      }
    }
  }
  const normals=new T.BufferAttribute(normal.subarray(0,size),3),tex=new T.BufferAttribute(uv.subarray(0,vertices*2),2);
  const indices=new T.BufferAttribute(index.subarray(0,count),1),col=tint?new T.BufferAttribute(tint,3):null;
  let remaining=ghost?2:3;
  for(const pos of ghost?[left,right]:[left,right,spine]){
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.BufferAttribute(pos.subarray(0,size),3));
    g.setAttribute('normal',normals);g.setAttribute('uv',tex);g.setIndex(indices);
    if(col)g.setAttribute('color',col);
    g.boundingSphere=new T.Sphere(V(),Math.sqrt(maxRadius2)+span+radius);
    g.addEventListener('dispose',()=>{if(--remaining===0)editorBuffers.set(parent,store)});
    mesh(parent,g,mat)
  }
}
// Only the crown of the running rail is polished. Keep the UV seam below it.
function railTube(parent,track,x,y,r,sides,mat,start=0,end=tau){
  const bands=sides+1,N=track.count,vertices=(N+1)*bands;
  const pos=new Float32Array(vertices*3),norm=new Float32Array(pos.length),uv=new Float32Array(vertices*2);
  const tri=new (vertices>65535?Uint32Array:Uint16Array)(N*sides*6);
  const repeats=Math.max(1,Math.round(track.length/3));
  const angles=Array.from({length:bands},(_,j)=>{
    const theta=start+(end-start)*j/sides;
    return [Math.cos(theta),Math.sin(theta)]
  });
  const center=V();
  let idx=0;
  for(let i=0;i<=N;i++){
    const a=track.frames[i%N];
    center.copy(a.p).addScaledVector(a.r,x).addScaledVector(a.n,y);
    for(let j=0;j<=sides;j++){
      const ca=angles[j][0],sa=angles[j][1],A=i*bands+j,B=A+bands,k=3*A;
      const nx=a.r.x*ca+a.n.x*sa,ny=a.r.y*ca+a.n.y*sa,nz=a.r.z*ca+a.n.z*sa;
      pos[k]=center.x+nx*r;pos[k+1]=center.y+ny*r;pos[k+2]=center.z+nz*r;
      norm[k]=nx;norm[k+1]=ny;norm[k+2]=nz;uv[2*A]=repeats*i/N;uv[2*A+1]=j/sides;
      if(i<N&&j<sides&&a.seg!==track.openSegment){
        tri[idx++]=A;tri[idx++]=B;tri[idx++]=B+1;
        tri[idx++]=A;tri[idx++]=B+1;tri[idx++]=A+1
      }
    }
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.BufferAttribute(pos,3));
  geo.setAttribute('normal',new T.BufferAttribute(norm,3));
  geo.setAttribute('uv',new T.BufferAttribute(uv,2));
  geo.setIndex(new T.BufferAttribute(tri.subarray(0,idx),1));
  return mesh(parent,geo,mat)
}
const nut=form('hex',()=>new T.CylinderGeometry(1,1,1,6));
const disc=form('disc',()=>new T.CylinderGeometry(1,1,1,18));
const along=new T.Quaternion().setFromAxisAngle(V(1,0,0),Math.PI*.5);
function fabricatedWeb(){
  const s=new T.Shape();
  s.moveTo(-.78,-.127);s.lineTo(.78,-.127);s.lineTo(.76,-.246);
  s.bezierCurveTo(.47,-.28,.314,-.57,.156,-.586);
  s.lineTo(-.156,-.586);s.bezierCurveTo(-.314,-.57,-.47,-.28,-.76,-.246);s.closePath();
  const hole=new T.Path();
  hole.absellipse(0,-.309,.209,.091,0,tau,false);s.holes.push(hole);
  const g=new T.ExtrudeGeometry(s,{depth:.052,bevelSegments:1,bevelThickness:.006,bevelSize:.006,curveSegments:5});
  return g.translate(0,0,-.026)
}
function realRails(root,t,b,H){
  const {lacquer,tread,iron,screw,zinc}=H;
  const gauge=.715,detail=new Batch(),first=root.children.length;
  for(const s of [-1,1]){
    railTube(root,t,gauge*s,0,.101,13,lacquer,2.52,tau+.62);
    railTube(root,t,gauge*s,0,.101,9,tread,.62,2.52);
  }
  railTube(root,t,0,-.652,.192,14,lacquer);
  railVisibility(root.children.slice(first),t);
  const web=form('pierced',fabricatedWeb),N=tieCount(t.length);
  for(let i=0;i<N;i++){
    const a=sample(t,i*t.length/N),q=a.q;
    const loc=(x,y,z=0)=>V(x,y,z).applyQuaternion(q).add(a.p);
    detail.add(web,lacquer,a.p,V(1,1,1),q);
    b.add(box,lacquer,loc(0,-.146),V(1.63,.085,.209),q);
    b.add(box,lacquer,loc(0,-.486),V(.42,.055,.23),q);
    for(const s of [-1,1]){
      const x=.497*s;
      b.add(box,lacquer,loc(.609*s,-.104),V(.39,.046,.277),q);
      detail.add(cyl,iron,loc(x,-.077),V(.05,.01,.05),q);
      detail.add(nut,screw,loc(x,-.054),V(.035,.036,.035),q);
    }
    const kind=t.nodes[a.seg].type;
    if(kind==='lift'||kind==='brake'||kind==='launch'){
      b.add(box,iron,loc(0,-.036),V(.35,.114,t.length/N+.015),q);
      if(kind==='lift'){
        for(let k=0;k<6;k++){
          const z=(k-2.5)*t.length/N/6;
          detail.add(box,zinc,loc(0,.026,z),V(.14,.056,.145),q);
          detail.add(box,iron,loc(0,.055,z),V(.066,.012,.084),q)
        }
      }else{
        for(const s of [-1,1]){
          b.add(box,kind==='brake'?0xe44923:0x98c39b,loc(.17*s,.032),V(.115,.145,.84),q);
          detail.add(box,zinc,loc(.082*s,.069),V(.058,.093,.65),q)
        }
      }
    }
    if(i%8===3){
      const cross=q.clone().multiply(along);
      detail.add(disc,lacquer,loc(0,-.652,.273),V(.242,.125,.242),cross);
      detail.add(disc,iron,loc(0,-.652,.273),V(.243,.012,.243),cross);
      for(const s of [-1,1])detail.add(disc,zinc,loc(s*gauge,0,.273),V(.102,.022,.102),cross)
    }
  }
  // Leave the continuous rails, top beams and pillars in the reflection and
  // shadow map. Tiny fasteners and the perforated plates use the main view.
  const start=root.children.length;
  detail.finish(root);
  for(const m of root.children.slice(start)){
    m.layers.set(1);m.castShadow=false;prepareCulling(m)
  }
}
function support(b,t,a,ride,H,shoulder=false){
  if(a.seg===t.openSegment)return;
  const elevation=t.map?(ride?t.map.altitude:t.map.modelHeight):terrain;
  const h=Math.max(0,elevation(a.p.x,a.p.z));
  if(a.p.y-h<2||(!shoulder&&(a.n.y<.56||Math.abs(a.f.y)>.94)))return;
  const top=a.p.clone().addScaledVector(a.n,ride?-.94:-.98);
  const lateral=shoulder?V(a.r.x,0,a.r.z).normalize():V(-a.f.z,0,a.f.x).normalize();
  const outside=V(-a.n.x,0,-a.n.z).normalize();
  const high=top.y-h>13,wide=shoulder?Math.min(11,(top.y-h)*.305):Math.min(8,(top.y-h)*.197);
  let attached=false;
  for(const sign of high?[-1,1]:[0]){
    const p=top.clone().addScaledVector(lateral,sign*wide);
    if(shoulder)p.addScaledVector(outside,wide*.62);
    p.y=Math.max(0,elevation(p.x,p.z));
    if(p.y+1>top.y)continue;
    const bounds=spanBounds(t);
    const x0=Math.min(p.x,top.x)-2.46,x1=Math.max(p.x,top.x)+2.46;
    const z0=Math.min(p.z,top.z)-2.46,z1=Math.max(p.z,top.z)+2.46;
    let blocked=false;
    for(let i=0,b=0;!blocked&&i<t.count;i+=spanSize,b+=6){
      if(bounds[b]>x1||bounds[b+1]<x0||bounds[b+4]>z1||bounds[b+5]<z0||
         bounds[b+2]>=top.y-1||bounds[b+3]<p.y-2.7)continue;
      for(let j=i;j<Math.min(i+spanSize,t.count);j+=2){
        const f=t.frames[j],q=f.p;
        if(f.seg===t.openSegment||q.y>=top.y-1||q.y<p.y-2.7||shoulder&&q.distanceToSquared(a.p)<29)continue;
        const k=clamp((q.y+1-p.y)/(top.y-p.y),0,1);
        if((q.x-p.x-(top.x-p.x)*k)**2+(q.z-p.z-(top.z-p.z)*k)**2<6){blocked=true;break}
      }
    }
    if(blocked)continue;
    attached=true;
    const radius=ride?(shoulder?.505:high?.414:.339):shoulder?1.113:.87;
    const base=p.clone().add(V(0,.5,0));
    b.rod(ride?H.teal:blue,base,top,radius);
    const skirt=p.y>0?(ride?1.9:6):0;
    b.block(ride?H.stone:0xd9d3c4,p.x,p.y-.37-skirt/2,p.z,2.62,1.94+skirt,2.62);
    if(!ride)continue;
    b.add(disc,H.iron,p.clone().add(V(0,.68,0)),V(.806,.157,.806));
    b.add(disc,H.teal,p.clone().add(V(0,.801,0)),V(.535,.165,.535));
    for(let i=0;i<8;i++){
      const theta=tau*i/8;
      b.add(nut,H.screw,p.clone().add(V(.664*Math.cos(theta),.807,.664*Math.sin(theta))),V(.068,.11,.068));
    }
    const axis=new T.Quaternion().setFromUnitVectors(up,top.clone().sub(base).normalize());
    const segments=Math.ceil((top.y-base.y)/10.5);
    for(let i=1;i<segments;i++){
      const collar=base.clone().lerp(top,i/segments);
      b.add(disc,H.teal,collar,V(radius+.104,.18,radius+.104),axis);
      b.add(disc,H.iron,collar,V(radius+.107,.028,radius+.107),axis);
    }
  }
  if(attached){
    b.add(box,ride?H.teal:blue,top,V(ride?1.32:2.36,ride?.36:.63,ride?.65:.94),a.q);
    if(ride)b.add(box,H.iron,top.clone().addScaledVector(a.n,.124),V(.632,.177,.78),a.q)
  }
}
export function railwork(root,t,ride=false,profile=null,ghost=false){
  const b=new Batch(),H=ride?hardware():null;
  if(ride)realRails(root,t,b,H);
  else{
    const bright=ghost?new T.MeshBasicMaterial({color:0xffdc54,transparent:true,opacity:.85,depthWrite:false}):null;
    const paint=bright||(profile?new T.MeshBasicMaterial({vertexColors:true}):material(0xff6405));
    const span=1.86;
    modelRails(root,t,paint,profile,ghost,span);
    for(let d=0;d<t.length;d+=Math.max(t.length/3500,ghost?6:2.83)){
      const a=sample(t,d),c=bright||(profile?heat(profile[Math.floor(d/t.ds)]):0xf87118);
      if(a.seg===t.openSegment)continue;
      b.add(box,c,a.p.clone().addScaledVector(a.n,-.243),V(span*2+.18,.41,.602),a.q);
      const kind=t.nodes[a.seg].type;
      if(!ghost&&['lift','brake','launch'].includes(kind))b.add(box,kind==='lift'?0x566373:kind==='brake'?0xe04328:0xbbff00,a.p.clone().addScaledVector(a.n,-.05),V(.51,.21,2.84),a.q);
    }
  }
  if(!ghost){
    const count=Math.min(425,Math.max(1,Math.round(t.length/13.7)));
    for(let i=0;i<count;i++)support(b,t,sample(t,(i+.28)*t.length/count),ride,H);
    // Pick the two steepest spring points on each loop, even when the
    // endpoints have been edited to different heights.
    for(let i=0;i<t.nodes.length;i++)if(t.nodes[i].type==='loop'){
      const frames=t.frames.filter(f=>f.seg===i);
      for(const dir of [-1,1]){
        const closest=frames.reduce((p,a)=>p&&dir*p.f.y>dir*a.f.y?p:a,null);
        if(closest&&dir*closest.f.y>.7)support(b,t,closest,ride,H,true)
      }
    }
  }
  b.finish(root)
}
// Moulded front fairing with a recessed hand pad and steel fasteners.
function fairing(car,b){
  const sections=[[-1.385,.80],[-1.374,.962],[-1.338,1.032],[-1.296,1.053],[-1.259,1.068],[-1.194,1.078],[-1.1,1.079],[-1.088,1.106],[-1.054,1.147],[-1.008,1.165],[-.959,1.157],[-.904,1.094],[-.87,.9]];
  const {lacquer:shell,trim:cream,pad:cushion,screw:bolt}=hardware();
  const profile=(x,z,y)=>V(x,y-.111*x*x,z+.189*x*x);
  // Share the profile normals at every colour change. The highlight travels
  // smoothly over the enamel, cream trim and leather as the car banks.
  const orientation=(x,j)=>{
    const [z0,y0]=sections[Math.max(0,j-1)],[z1,y1]=sections[Math.min(j+1,sections.length-1)];
    return V(0,y1-y0,z1-z0).cross(V(1,-.222*x,.378*x)).normalize()
  };
  for(let i=1;i<sections.length;i++){
    const verts=[],tri=[],uv=[],norm=[];
    for(let j=0;j<=54;j++){
      const x=(j/27-1)*.988;
      for(const [z,y] of [sections[i-1],sections[i]])verts.push(...profile(x,z,y).toArray());
      norm.push(...orientation(x,i-1).toArray(),...orientation(x,i).toArray());
      uv.push(x*4.8,sections[i-1][0]*5.6,x*4.8,sections[i][0]*5.6);
      const k=2*j;
      if(j)tri.push(k-2,k-1,k,k,k-1,k+1);
    }
    const geo=new T.BufferGeometry();
    geo.setIndex(tri);geo.setAttribute("uv",new T.Float32BufferAttribute(uv,2));geo.setAttribute('position',new T.Float32BufferAttribute(verts,3));geo.setAttribute('normal',new T.Float32BufferAttribute(norm,3));
    mesh(car,geo,i<5?shell:i<7?cream:cushion)
  }
  for(const x of [-.67,-.34,0,.34,.67]){
    const q=new T.Quaternion().setFromAxisAngle(V(0,0,1),-.22*x);
    b.add(cyl,cushion,profile(x,-1.181,1.081),V(.028,.004,.028),q);
    b.add(disc,hardware().zinc,profile(x,-1.181,1.084),V(.024,.007,.024),q);
    b.add(nut,bolt,profile(x,-1.181,1.089),V(.017,.009,.017),q);
    b.add(nut,cushion,profile(x,-1.181,1.094),V(.006,.002,.006),q);
  }
  for(let j=-54;j<54;j++){
    const x=j*.017;
    b.rod(0xc9a580,profile(x,-1.054,1.148),profile(x+.011,-1.054,1.148),.0016)
    b.rod(0xc9a580,profile(x,-1.068,1.134),profile(x+.011,-1.068,1.134),.0016)
  }
}
export function makeTrain(parent,ride){
  const cars=[],H=ride?hardware():null;
  const round=form('body',()=>new RoundedBoxGeometry(1,1,1,1,.14));
  const pad=form('seat',()=>new RoundedBoxGeometry(1,1,1,2,.28));
  const axle=new T.Quaternion().setFromAxisAngle(V(0,0,1),Math.PI*.5);
  const tilt=new T.Quaternion().setFromAxisAngle(V(1,0,0),.145);
  for(let i=0;i<5;i++){
    const car=attach(parent,new T.Group()),b=new Batch();
    car.name='Car '+(i+1);car.scale.setScalar(ride?1:1.64);
    if(!ride){
      b.add(round,0x1c3947,V(0,.4,0),V(1.74,.65,2.4));
      b.add(round,0xffefd7,V(0,.82,0),V(1.99,.64,2.51));
      b.block(orange,0,.722,0,2.01,.245,2.52);
      for(const s of [-1,1])b.add(round,blue,V(.48*s,1.44,.68),V(.78,1.16,.41),tilt)
    }else{
      b.add(round,H.iron,V(0,.476,0),V(1.63,.377,2.28));
      b.add(round,H.lacquer,V(0,.643,0),V(1.983,.379,2.53));
      b.add(round,H.trim,V(0,.84,.026),V(1.911,.149,2.36));
      b.add(round,H.iron,V(0,.901,.047),V(1.771,.141,2.15));
      if(!i)fairing(car,b);
      else b.add(round,H.lacquer,V(0,.99,-1.067),V(1.88,.313,.263));
      for(const s of [-1,1]){
        const x=s*.467;
        b.add(round,H.lacquer,V(s*.949,.857,.171),V(.118,.402,1.98));
        b.add(round,H.trim,V(s*.965,1.05,.159),V(.08,.07,1.92));
        b.add(pad,H.pad,V(x,1.012,.235),V(.78,.21,.842));
        b.add(pad,H.teal,V(x,1.512,.771),V(.827,1.286,.249),tilt);
        b.add(pad,H.pad,V(x,1.487,.629),V(.73,1.214,.274),tilt);
        b.add(pad,H.pad,V(x,1.95,.608),V(.596,.43,.234),tilt);
        b.add(pad,H.iron,V(x,1.77,.929),V(.58,.381,.051),tilt);
        b.add(round,H.lacquer,V(x,1.715,.956),V(.49,.042,.024),tilt);
        for(let j=-1;j<=1;j++){
          const logo=tilt.clone().multiply(new T.Quaternion().setFromAxisAngle(V(0,0,1),-.48));
          b.add(box,H.trim,V(x+j*.068,1.818,.966),V(.04,.124,.015),logo)
        }
        for(const side of [-1,1]){
          b.rod(H.zinc,V(x+.294*side,1.039,.924),V(x+.296*side,1.601,.972),.027);
          b.add(nut,H.screw,V(x+.211*side,1.87,.982),V(.016,.01,.016),along)
        }
        if(i===4){
          b.add(round,H.iron,V(x,.668,1.28),V(.611,.168,.08));
          b.add(round,H.marker,V(x,.668,1.32),V(.457,.064,.03))
        }
        b.add(pad,H.lacquer,V(x,1.317,-.232),V(.724,.165,.29));
        for(const side of [-1,1]){
          b.add(pad,H.pad,V(x+side*.326,1.426,.449),V(.13,.774,.377),tilt);
          b.rod(H.iron,V(x+side*.327,.901,.517),V(x+side*.327,1.308,-.207),.045);
          b.rod(H.screw,V(x+.226*side,1.347,-.263),V(x+.226*side,1.422,-.294),.019);
        }
        b.rod(H.iron,V(x-.227,1.42,-.295),V(x+.227,1.42,-.295),.025);
        for(const z of [-.89,.89]){
          // The road wheel runs on top, the guide wheel follows the outer face.
          b.add(disc,H.iron,V(s*.715,.251,z),V(.15,.193,.15),axle);
          b.add(disc,H.zinc,V(s*.819,.251,z),V(.087,.025,.087),axle);
          b.add(cyl,H.iron,V(s*.92,.012,z),V(.105,.13,.105));
          b.add(round,H.iron,V(s*.928,.252,z),V(.111,.316,.311));
          b.add(nut,H.screw,V(s*.992,.261,z),V(.056,.05,.056),axle);
        }
      }
      if(i<4)b.add(box,H.iron,V(0,.486,1.423),V(.274,.16,.63));
    }
    b.finish(car);cars.push(car);
  }
  return cars;
}
export function moveTrain(cars,t,d,ride){
  cars.forEach((car,i)=>{
    const a=sample(t,d-i*(ride?2.87:4.71));car.position.copy(a.p);car.quaternion.copy(a.q);
  })
}

// Tie hardware is stored in track order. Test one conservative world-space
// box per group, then upload only the changed groups. No distance cutoff.
function prepareCulling(m){
  if(m.count<80)return;
  const blocks=[],mat=new T.Matrix4(),bounds=new T.Box3(),original=m.instanceMatrix.array.slice();
  const geom=m.geometry;
  if(!geom.boundingBox)geom.computeBoundingBox();
  for(let i=0;i<m.count;i+=24){
    const box=new T.Box3(),end=Math.min(i+24,m.count);
    for(let j=i;j<end;j++){
      m.getMatrixAt(j,mat);
      box.union(bounds.copy(geom.boundingBox).applyMatrix4(mat))
    }
    blocks.push({box,data:original.subarray(i*16,end*16),visible:true})
  }
  m.frustumCulled=false;
  m.instanceMatrix.setUsage(T.DynamicDrawUsage);
  m.cullBlocks=frustum=>{
    let changed=false,offset=0;
    for(const b of blocks){
      const visible=frustum.intersectsBox(b.box);
      if(visible!==b.visible)changed=true;
      b.visible=visible;
      if(!visible)continue;
      if(changed)m.instanceMatrix.array.set(b.data,offset);
      offset+=b.data.length
    }
    if(changed){
      m.count=offset/16;
      m.instanceMatrix.needsUpdate=true
    }
  }
}
