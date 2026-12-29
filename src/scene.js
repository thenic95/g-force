import {hardware} from './finishes.js';
import {T,box,cyl,mesh,Batch,material,attach,moveTrain,makeTrain,railwork,empty,up} from './mesh.js';
import {V,terrain,pi,sample,clamp,mix,sameRoute} from './engine.js';
import {altitude,landscapeFor} from './landforms.js';
import {environment} from './alpine.js';
export function editorPose(aspect,view={}){
  const {yaw=-.32,elev=.54,zoom=1,x=0,z=7}=view;
  const fov=17;
  const span=Math.max(225,417/aspect)*zoom;
  const distance=span/(2*Math.tan(fov*pi/360));
  const target=V(x,16,z);
  const position=target.clone().addScaledVector(V(Math.sin(yaw)*Math.cos(elev),Math.sin(elev),Math.cos(yaw)*Math.cos(elev)),distance);
  const q=new T.Quaternion().setFromRotationMatrix(new T.Matrix4().lookAt(position,target,up));
  return {position,q,fov};
}
function gaze(position,target,vertical=up){
  return new T.Quaternion().setFromRotationMatrix(new T.Matrix4().lookAt(position,target,vertical))
}
export function cameraPose(track,d,mode,aspect,speed=0){
  const a=sample(track,d),surface=track.map?.altitude??altitude;
  if(mode==='seat'){
    const position=a.p.clone().addScaledVector(a.n,1.82).addScaledVector(a.f,.36);
    const fov=clamp(81.4-12.5*aspect+speed*.215,57,84);
    // Keep a slim, stable rim of the nose at the bottom of the frame on wide
    // and narrow screens, even as the lens opens a few degrees at speed.
    const pitch=clamp(.689-fov*pi/360*.81,.095,.266);
    // Dampen the change of pitch at spline joints without flipping at a vertical.
    const neighbours=sample(track,d-1.2).q.slerp(sample(track,d+1.2).q,.5);
    const q=a.q.clone().slerp(neighbours,.44).multiply(new T.Quaternion().setFromAxisAngle(V(1,0,0),-pitch));
    return {position,q,fov};
  }
  if(mode==='chase'){
    const b=sample(track,d-18);
    const position=b.p.addScaledVector(b.n,7.44).addScaledVector(b.r,3.8);
    position.y=Math.max(position.y,surface(position.x,position.z)+3,2.4);
    return {position,q:gaze(position,a.p.clone().addScaledVector(a.f,4),b.n),fov:69};
  }
  const position=a.p.clone().add(V(16,23,37));
  position.y=Math.max(position.y,surface(position.x,position.z)+11);
  return {position,q:gaze(position,a.p),fov:52};
}
export function apply(camera,p){
  camera.position.copy(p.position);camera.quaternion.copy(p.q);camera.fov=p.fov;
  camera.near=p.fov<25?2:.075;camera.updateProjectionMatrix();camera.updateMatrixWorld(true)
}
export function interpolate(a,b,t){
  const u=t*t*(3-2*t);
  return {position:a.position.clone().lerp(b.position,u),q:a.q.clone().slerp(b.q,u),fov:mix(a.fov,b.fov,u**3)};
}
export const BOARD_SECONDS=3.85;
const smooth=t=>t*t*(3-2*t);
const fade=(lo,hi,x)=>smooth(clamp((x-lo)/(hi-lo),0,1));

// The first move is a dolly around a moving focus. Start on exactly the
// editor's optical axis, even if the player panned away from the station.
// The second leg is a Hermite curve in metres along the actual track.
export function boardingPose(from,t,v,aspect,speed){
  const split=.61;
  function approach(d,b){
    const pose=cameraPose(t,d,'seat',aspect,speed);
    const hover=1-fade(.625,1,b);
    pose.position.y+=1.04*hover;
    pose.q.multiply(new T.Quaternion().setFromAxisAngle(V(1,0,0),(.113-.095*Math.sin(Math.PI*b))*hover));
    return pose
  }
  if(v>=split){
    const b=(v-split)/(1-split);
    const d=-22*(1-smooth(b))+speed*BOARD_SECONDS*(1-split)*b*b*(b-1);
    return approach(d,b)
  }
  const u=v/split,k=smooth(u);
  const end=approach(-22,0),lead=V(0,0,-1).applyQuaternion(end.q);
  const target=end.position.clone().addScaledVector(lead,14);
  const direction=V(0,0,-1).applyQuaternion(from.q);
  const dist=Math.max(24,from.position.distanceTo(target));
  const focus=from.position.clone().addScaledVector(direction,dist).lerp(target,fade(0,.68,u));
  const azimuth=Math.atan2(-direction.x,-direction.z),exit=Math.atan2(-lead.x,-lead.z);
  const yaw=azimuth+Math.atan2(Math.sin(exit-azimuth),Math.cos(exit-azimuth))*k;
  const pitch=clamp(mix(Math.asin(clamp(-direction.y,-1,1)),Math.asin(clamp(-lead.y,-1,1)),k)+.35*Math.sin(Math.PI*k),-.5,1.52);
  const axis=V(Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch),Math.cos(yaw)*Math.cos(pitch));
  const travel=1-u*u*(2-u);
  const position=focus.clone().addScaledVector(axis,14+(dist-14)*travel**4);
  const q=gaze(position,focus).slerp(end.q,fade(.84,1,u));
  return {position,q,fov:mix(from.fov,end.fov,k)}
}

// All small movements are functions of distance and load. A replay, a seek
// and a slow device see the same seat position for the same point on the ride.
export function riderPose(t,a,mode,aspect,look,still=false){
  const p=cameraPose(t,a.d,mode,aspect,a.speed);
  if(mode!=='seat')return p;
  const seat=sample(t,a.d);
  const v=still?0:clamp(a.speed/35,0,1)*fade(0,6,a.d);
  const load=clamp(a.g-1,-1.7,3.8)*v,side=clamp(a.lateral??0,-2,2)*v;
  const road=v*(Math.sin(a.d*1.77)+Math.sin(a.d*2.83+.41)*.38);
  p.position.addScaledVector(seat.n,-.014*load+.0026*road).addScaledVector(seat.r,.017*side);
  const angle=new T.Euler(look.y-.006*load+.0009*road,look.x,-.012*side+.0006*road,'YXZ');
  p.q.multiply(new T.Quaternion().setFromEuler(angle));
  return p
}
// Sweep both platform edges around the return bend in a level frame. The
// station is a series of short trusses so the last carriage stays on the deck.
function station(s,t,ride,envelopes){
  const b=new Batch(),H=ride?hardware():null;
  const wood=ride?H.wood:0xf4eee2,metal=ride?H.iron:0x9d998e;
  const roof=ride?H.roof:0xdbd6c9,trim=ride?0xf9eedc:0xfff9ed;
  const width=ride?4.25:5.8,clearance=ride?1.27:2.22,roofH=ride?4.12:5.14;
  function section(d){
    const c=sample(t,d);
    const r=V().crossVectors(c.f,up).normalize();
    const pos=(x,y)=>c.p.clone().addScaledVector(r,x).addScaledVector(up,y);
    pos.q=new T.Quaternion().setFromUnitVectors(V(1,0,0),r);
    return pos
  }
  const sheets=new Map();
  function sheet(a,b,c,d,color){
    if(!sheets.has(color))sheets.set(color,{pos:[],uv:[],idx:[]});
    const {pos,uv,idx}=sheets.get(color),o=pos.length/3;
    pos.push(...a,...b,...c,...d);uv.push(0,0,1,0,1,1,0,1);idx.push(o,o+1,o+2,o,o+2,o+3)
  }
  // Boxes local to each radial station section follow the platform curve.
  const part=(at,m,x,y,w,h,d)=>b.add(box,m,at(x,y),V(w,h,d),at.q);
  function bay(dir,a,c,i){
    const x=dir*width,k=dir*clearance;
    const seam=dir*(width-.14),inner=k+dir*.14;
    const seamEnd=k+dir*.30;
    b.rod(H.zinc,a(inner,.324),c(inner,.324),.023);
    b.rod(H.zinc,a(seamEnd,.324),c(seamEnd,.324),.017);
    b.rod(H.iron,a(k,.186),c(k,.186),.074);
    // Recesses between boards and stainless heads at the ends of each plank.
    for(let j=0;j<4;j++){
      const pl=section(-16+(i+j*.25)*20/n);
      b.rod(H.iron,pl(seam,.32),pl(k+dir*.32,.32),.009);
      for(const pin of [seam-dir*.18,k+dir*.43])b.add(cyl,H.zinc,pl(pin,.327),V(.019,.007,.019));
      part(pl,0xffcb49,k+dir*.219,.337,.11,.015,.096)
    }
    for(const h of [.48,.817,1.19])b.rod(H.iron,a(x,h),c(x,h),.019);
    b.rod(H.zinc,a(x,.605),c(x,.605),.012);
    b.rod(H.wood,a(dir*3.04,4.52),c(dir*3.04,4.52),.084);
    b.rod(H.iron,a(dir*2.39,4.52),c(dir*2.39,4.52),.057);
    // Low-level boarding gates, clear of the cars and the station exit.
    if(i>1&&i<21){
      const gate=dir*2.125;
      b.rod(H.iron,a(gate,.383),c(gate,.383),.043);
      if(i%4===2||i%4===3){
        b.rod(H.zinc,a(gate,1.231),c(gate,1.231),.039);
        b.rod(H.iron,a(gate,.658),c(gate,.658),.023);
        for(let j=0;j<5;j++){
          const post=section(-16+(i+j*.2)*20/n);
          b.rod(H.iron,post(gate,.66),post(gate,1.23),.012)
        }
      }
      if(!(i%2)){
        part(a,H.teal,gate,.785,.139,.918,.15);
        part(a,H.zinc,gate,.373,.21,.091,.224);
        part(a,H.trim,gate,1.204,.141,.04,.16)
      }
    }
    if(i%4===0){
      part(a,H.iron,x,roofH-.292,.36,.62,.376);
      part(a,H.iron,x,1.456,.353,.236,.38);
      for(const y of [roofH-.444,roofH-.205,1.46]){
        b.rod(H.screw,a(x-dir*.152,y),a(x-dir*.21,y),.043)
      }
      part(a,H.iron,dir*2.39,roofH-.34,1.54,.159,.219);
      part(a,H.light,dir*2.39,roofH-.429,1.37,.05,.151);
      part(a,H.iron,x-dir*.22,1.91,.158,.48,.21);
      part(a,H.light,x-dir*.305,1.91,.028,.37,.11)
    }
    if(i===21||i===2){
      const edge=dir*2.38;
      part(a,H.iron,edge,1.115,.1,1.59,.094);
      part(a,H.zinc,edge,.373,.21,.11,.22);
      part(a,H.teal,edge,1.917,.32,.548,.24);
      const n=V(0,0,1).applyQuaternion(a.q);
      for(let j=0;j<2;j++){
        const pos=a(edge,1.813+.217*j);
        b.rod(j?H.iron:H.signal,pos,pos.clone().addScaledVector(n,.131),.079)
      }
    }
  }
  const n=ride?24:12;
  for(let i=0;i<=n;i++){
    const d=-16+20*i/n,a=section(d),c=section(d+20/n);
    const frame=i%(n/6)===0;
    for(const dir of [-1,1]){
      const x=dir*width,k=dir*clearance;
      if(frame){
        const p=a(x,0);
        const ground=Math.min(-1.26,terrain(p.x,p.z)-p.y-.65);
        b.rod(wood,a(x,ground),a(x,roofH+.09),ride?.172:.37);
        b.rod(wood,a(x,roofH-.89),a(x*.68,roofH+.24),ride?.114:.27);
        b.rod(wood,a(0,roofH+1.39),a(x*1.14,roofH-.11),ride?.149:.32);
        b.rod(wood,a(x,-.61),a(0,-1.14),ride?.218:.44);
        if(ride)b.rod(metal,a(x,-.17),a(x,.43),.205)
      }
      if(i===0||i===n){
        sheet(a(k,.325),a(x,.325),a(x,-.88),a(k,-.88),wood);
      }
      if(i===n)continue;
      sheet(a(k,.325),c(k,.325),c(x,.325),a(x,.325),wood);
      sheet(a(k,.325),c(k,.325),c(k,-.88),a(k,-.88),metal);
      sheet(a(x,.325),c(x,.325),c(x,-.88),a(x,-.88),wood);
      sheet(a(x*1.16,roofH),c(x*1.16,roofH),c(0,roofH+1.5),a(0,roofH+1.5),roof);
      b.rod(trim,a(x*1.16,roofH),c(x*1.16,roofH),ride?.105:.29);
      b.rod(wood,a(x,1.54),c(x,1.54),ride?.078:.212);
      if(ride){
        bay(dir,a,c,i);
        b.rod(metal,a(x,.318),a(x,1.52),.04);
        b.rod(metal,a(x,.95),c(x,.95),.038);
        b.rod(0xfebb36,a(k,.33),c(k,.33),.052);
        b.rod(metal,a(x*1.15,roofH+.026),a(0,roofH+1.531),.04)
      }
    }
    if(frame){
      b.rod(wood,a(-width,roofH-.18),a(width,roofH-.18),ride?.123:.27);
      if(ride){
        part(a,H.iron,0,roofH-.316,2.1,.26,.23);
        part(a,H.light,0,roofH-.457,1.89,.054,.152);
        part(a,H.iron,0,roofH+.48,.19,1.34,.182);
        for(const dir of [-1,1]){
          b.rod(H.zinc,a(dir*.09,roofH+.84),a(dir*2.23,roofH-.11),.043);
          part(a,H.zinc,dir*3.26,roofH-.18,.256,.281,.26)
        }
      }
    }
  }
  for(const [color,{pos,uv,idx}] of sheets){
    // Station topology is fixed per scale. The vectors change with the
    // approach curve, but the same double-sided shader can stay linked.
    let shell=envelopes.get(color);
    if(!shell){
      const geo=new T.BufferGeometry();
      geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));
      geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));geo.setIndex(idx);
      const m=material(color).clone();m.userData.keep=false;m.side=T.DoubleSide;
      shell=mesh(s,geo,m);shell.name='Station envelope';
      envelopes.set(color,shell)
    }else{
      const geo=shell.geometry;
      geo.attributes.position.array.set(pos);geo.attributes.position.needsUpdate=true;
      geo.boundingBox=geo.boundingSphere=null;
      s.add(shell)
    }
    shell.geometry.computeVertexNormals()
  }
  b.finish(s)
}
// Orient a full-size checkpoint perpendicular to the actual crossing. The
// ring's inside edge leaves room for the train even near the edge of the gate.
function landmark(group,p,t,goal,map){
  const a=t.frames.reduce((best,a)=>a.p.distanceToSquared(p)<best.p.distanceToSquared(p)?a:best);
  const normal=a.f.clone(),q=new T.Quaternion().setFromUnitVectors(V(0,0,1),normal);
  const R=goal.radius+2.6,H=hardware(),b=new Batch();
  const gold=new T.MeshStandardMaterial({color:0xffbd19,metalness:.26,roughness:.36,emissive:0x5c3002});
  const ring=mesh(group,new T.TorusGeometry(R,.39,12,100),gold);
  ring.name='Checkpoint arch';ring.position.copy(p);ring.quaternion.copy(q);
  const side=V().crossVectors(normal,up).normalize();
  if(side.lengthSq()<.5)side.set(1,0,0);
  const vertical=V().crossVectors(side,normal).normalize();
  for(let i=0;i<20;i++){
    const u=i*Math.PI/10;
    const radial=side.clone().multiplyScalar(Math.cos(u)).addScaledVector(vertical,Math.sin(u));
    const joint=p.clone().addScaledVector(radial,R);
    const tangent=V().crossVectors(normal,radial);
    b.rod(0xfff4cd,joint.clone().addScaledVector(tangent,-.22),joint.clone().addScaledVector(tangent,.22),.403);
    if(i===0||i===10){
      const base=joint.clone();
      base.y=Math.max(0,map.altitude(joint.x,joint.z));
      if(base.y>=joint.y-.6)continue;
      b.rod(H.iron,base,joint,.34);
      b.block(H.stone,base.x,base.y-.5,base.z,2.4,2.1,2.4)
    }
  }
  b.finish(group)
}
export function createCourseScene(real,assets={},id,data){
  const e=environment(real,assets,landscapeFor(id),data),s=e.scene;
  const rails=attach(s,new T.Group()),gates=attach(s,new T.Group()),ghost=attach(s,new T.Group());
  const cars=makeTrain(s,real);
  let holder=null,markers=null;
  const envelopes=new Map();
  // Keep the next suggested rails detached from the visible scene. No
  // tree removal, station deformation or shader uploads happen here.
  const spare=real?null:new T.Group();
  let staged=null;
  const heights=new Map();
  function prepareHeight(t){
    if(real||e.map.site?.lesson!=='raise'||t.openSegment!=null)return;
    const y=t.nodes[e.map.site.start+1].y;
    if(heights.has(y))return;
    const group=new T.Group();
    railwork(group,{...t,map:e.map},false);
    heights.set(y,{group,nodes:t.nodes})
  }
  function prepareRails(t,openSegment){
    if(real||staged?.track===t&&staged.openSegment===openSegment)return false;
    if(staged)empty(spare);
    railwork(spare,{...t,map:e.map,openSegment},false);
    staged={track:t,openSegment};
    return true
  }
  function dispose(){
    for(const entry of heights.values())empty(entry.group);
    heights.clear();
    if(staged){empty(spare);staged=null}
    e.dispose()
  }
  const frustum=new T.Frustum(),vp=new T.Matrix4();
  function prepareCamera(camera){
    frustum.setFromProjectionMatrix(vp.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
    for(const obj of rails.children)obj.cullBlocks?.(frustum)
  }
  function refresh(t,goal,heat=null){
    if(holder===t&&real)return;
    // Retain the panels through this edit only. They are back in the
    // scene before rendering, so normal scene disposal still owns them.
    for(const panel of envelopes.values())rails.remove(panel);
    empty(rails);
    // Model gates belong to the site. Full-scale arches still follow the
    // local tangent of the edited rails and must be oriented again.
    const gatesChanged=real||markers!==goal.site;
    if(gatesChanged){empty(gates);markers=goal.site}
    holder=t;t.map=e.map;e.sun.shadow.needsUpdate=true;
    e.clearTrees(t);
    let useStaged=!!staged&&!heat&&staged.track===t&&staged.openSegment===t.openSegment;
    if(useStaged)rails.add(...spare.children);
    else{
      if(staged)empty(spare);
      const y=heights.size&&t.nodes[e.map.site.start+1]?.y;
      const cached=heights.size&&!heat&&t.openSegment==null&&heights.get(y);
      if(cached&&sameRoute(cached.nodes,t.nodes)){
        useStaged=true;
        heights.delete(y);
        rails.add(...cached.group.children)
      }else railwork(rails,t,real,real?null:heat)
    }
    staged=null;
    station(rails,t,real,envelopes);
    if(gatesChanged&&goal.site?.turn){
      for(const [i,p] of goal.gates.entries()){
        if(i<2)continue;
        if(real){landmark(gates,p,t,goal,e.map);continue}
        const tor=mesh(gates,new T.TorusGeometry(goal.radius, .58,8,56),new T.MeshBasicMaterial({color:0xffca4e,transparent:true,opacity:.93}),p.x,p.y,p.z);
        tor.rotation.y=1.12;tor.castShadow=false
      }
    }
    if(gatesChanged&&!real&&goal.site){
      for(const [i,p] of goal.gates.slice(0,2).entries()){
        const mat=new T.MeshBasicMaterial({color:i?0xd4ff21:0x42ebff});
        const cap=mesh(gates,new T.TorusGeometry(3,.8,8,32),mat,p.x,p.y,p.z);
        cap.rotation.x=Math.PI/2;cap.castShadow=false
      }
    }
    moveTrain(cars,t,0,real);
    return useStaged
  }
  function showGhost(t){
    if(!t&&!ghost.children.length)return;
    empty(ghost);e.sun.shadow.needsUpdate=true;
    if(t)railwork(ghost,t,false,null,true);
  }
  return {...e,cars,refresh,showGhost,rails,ghost,prepareCamera,prepareRails,prepareHeight,dispose}
}
export function textureSet(src){
  const loader=new T.TextureLoader(),res={};
  for(const [key,url] of Object.entries(src)){
    let loaded;
    const ready=new Promise(resolve=>{loaded=resolve});
    const tex=loader.load(url,()=>loaded(),undefined,()=>loaded());tex.userData.ready=ready;tex.colorSpace=T.SRGBColorSpace;
    if(key==='alps')tex.wrapS=T.MirroredRepeatWrapping;
    if(key==='rock'){tex.wrapS=tex.wrapT=T.RepeatWrapping;tex.anisotropy=6}
    res[key]=tex;
  }
  return res
}
