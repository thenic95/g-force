import {foundation,terrain,sites,siteFor,floorFor} from './landforms.js';
export {terrain,sites,siteFor} from './landforms.js';
import {Vector3, Quaternion, Matrix4} from 'three';
export const V=(...a)=>new Vector3(...a),pi=Math.PI,tau=2*pi,clamp=(n,a,b)=>Math.max(a,Math.min(n,b)),mix=(a,b,t)=>a+(b-a)*t;
const G=9.81,up=V(0,1,0),smooth=t=>t*t*(3-2*t);
export const STEP=1/120,VERSION=1;
export const modes={track:'Track',lift:'Lift',loop:'Loop',roll:'Zero-G roll',helix:'Helix',brake:'Brake',launch:'Launch'};
export const station=[-145,66,32,0,'track',18];
const points=[
  station,[-123,65,26],[-87,18,5,11],[-58,6,-3,17],[-12,17,0],
  [21,7,20,0,'loop',19],[81,7,48,-24],[121,13,54,-52],
  [148,20,-7,-59],[134,19,-49,-56],[91,14,-73,-20],[36,9,-79],
  [-17,16,-75],[-61,9,-68,0,'lift'],[-100,36,-59,0,'lift'],
  [-139,61,-42,0,'lift'],[-159,66,-10,-14],[-158,66,15,-14,'brake']
];
export function node([x,y,z,bank=0,type='track',size=18]){return {x,y,z,bank,type,size}}
export function starter(){return points.map(p=>node(p))}
// Only terrain levels are ranked. The original lake remains a separate
// workspace for free building and layouts from retired rule sets.
export const challenges=Object.entries(sites).map(([id,s])=>[id,s.name,s.description]);
export const today=()=>new Date().toISOString().slice(0,10);
export function challenge(id=challenges[0][0],day=today()){
  const site=siteFor(id);
  if(!site)return {id:'sandbox',key:'sandbox',name:'Free build',detail:'Experiment without a budget or ranking.',
    day,level:0,gates:[3,4,9].map(i=>V(...points[i].slice(0,3))),radius:10,budget:Infinity,maxG:8};
  const level=challenges.findIndex(([key])=>key===id)+1;
  const gates=[site.start,site.end].map(i=>V(...points[i].slice(0,3)));
  if(site.turn)gates.push(V(...site.turn));
  return {id,key:id,name:site.name,detail:site.description,day,level,next:challenges[level]?.[0],site,
    gates,radius:8,budget:id==='divide'?34000:40000,maxG:site.limit};
}
export function normalize(input){
  if(!Array.isArray(input)||input.length<5||input.length>70)throw Error('Use 5 to 70 track nodes');
  return input.map((n,i)=>{
    if(!i)return node(station);
    if(!n||![n.x,n.y,n.z,n.bank,n.size].every(Number.isFinite)||!Object.hasOwn(modes,n.type))throw Error('Invalid track node');
    const q=(n,a,b)=>Math.round(clamp(n,a,b)*10)/10;
    return {x:q(n.x,-174,174),y:q(n.y,3,109),z:q(n.z,-110,110),bank:q(n.bank,-85,85),type:n.type,size:q(n.size,10,31)};
  });
}
export function sameRoute(list,nodes){
  return list?.length===nodes.length&&nodes.every((a,i)=>{
    const b=list[i];
    return a.x===b.x&&a.y===b.y&&a.z===b.z&&a.type===b.type&&a.size===b.size&&a.bank===b.bank
  })
}
export function encode(track){
  return btoa(JSON.stringify(normalize(track).map(n=>[n.x,n.y,n.z,n.bank,Object.keys(modes).indexOf(n.type),n.size]))).replaceAll('/','_').replaceAll('+','-').replaceAll('=','');
}
export function decode(s){
  if(typeof s!=='string'||!s.length||s.length>5500)throw Error('Invalid layout');
  const data=JSON.parse(atob(s.replaceAll('_','/').replaceAll('-','+')));
  return normalize(data.map(([x,y,z,bank,k,size])=>({x,y,z,bank,type:Object.keys(modes)[k],size}))); 
}
const arcTypes=['loop','roll','helix'];
// A closed centripetal Catmull-Rom curve. Compute the cubic polynomial
// once per span. Preserve Three's parameter rounding and repeated-knot
// convention because saved scores depend on the exact sampled positions.
function splineFor(points){
  const n=points.length;
  const knots=points.map((p,i)=>p.distanceToSquared(points[(i+1)%n])**.25);
  const c=new Float64Array(12*n);
  for(let i=0;i<n;i++){
    const prev=(i+n-1)%n,next=(i+1)%n;
    const h=knots[i]<1e-4?1:knots[i];
    const left=knots[prev]<1e-4?h:knots[prev],right=knots[next]<1e-4?h:knots[next];
    let j=i*12;
    for(const axis of ['x','y','z']){
      const a=points[prev][axis],b=points[i][axis],d=points[next][axis],e=points[(i+2)%n][axis];
      const slope=(d-b)/h;
      const v0=((b-a)/left-(d-a)/(left+h)+slope)*h;
      const v1=(slope-(e-b)/(h+right)+(e-d)/right)*h;
      c[j++]=b;c[j++]=v0;c[j++]=-3*b+3*d-2*v0-v1;c[j++]=2*b-2*d+v0+v1
    }
  }
  return (parameter,p)=>{
    const u=n*parameter,i=Math.floor(u),j=(i%n)*12;
    const t=u-i,t2=t*t,t3=t2*t;
    return p.set(c[j]+c[j+1]*t+c[j+2]*t2+c[j+3]*t3,
      c[j+4]+c[j+5]*t+c[j+6]*t2+c[j+7]*t3,c[j+8]+c[j+9]*t+c[j+10]*t2+c[j+11]*t3)
  }
}
// Raw samples are private to the synchronous resampling step. The frames
// returned to the caller always own their positions and rotations.
const scratch=[];
export function layout(input){
  const nodes=normalize(input),N=nodes.length;
  const pts=nodes.map(n=>V(n.x,n.y,n.z));
  const spline=splineFor(pts);
  const raw=[],indices=[];
  let cost=1500,tooClose=false,closeSpan=0;
  for(let i=0;i<N;i++){
    const n=nodes[i],b=nodes[(i+1)%N],a=pts[i],e=pts[(i+1)%N];
    const dist=a.distanceTo(e),r=n.size;
    if(dist<6){tooClose=true;closeSpan=i}
    const steps=Math.ceil(dist*2.35)+(arcTypes.includes(n.type)?280:0);
    indices.push(raw.length);
    const dir=e.clone().sub(a);dir.y=0;dir.normalize();
    const lat=V(-dir.z,0,dir.x);
    if(n.type==='lift')cost+=dist*9;
    if(n.type==='launch')cost+=2800;
    if(n.type==='brake')cost+=290;
    if(arcTypes.includes(n.type))cost+=450;
    // The local loop plane follows the chosen span. A small sideways offset
    // separates the outgoing track from the track through the entry.
    for(let j=0;j<steps;j++){
      const u=j/steps,f=smooth(u);
      const v=n.type==='loop'||n.type==='helix'?u+.145*Math.sin(tau*u):u;
      const sample=scratch[raw.length]??{p:V(),i:0,roll:0};
      if(raw.length<4096)scratch[raw.length]=sample;
      const p=spline((i+v)/N,sample.p);
      let roll=mix(n.bank,b.bank,f)*pi/180;
      if(n.type==='loop'){
        const t=tau*u,s=Math.sin(t),c=Math.cos(t);
        const lift=r*(1-c);
        p.addScaledVector(dir,r*s);p.y+=lift;
        p.addScaledVector(lat,4.1*s*(1-c*.54));
      }else if(n.type==='roll'){
        roll+=tau*f;
        p.y+=r*.34*Math.sin(pi*u)**2;
      }else if(n.type==='helix'){
        const t=tau*u;
        p.addScaledVector(dir,r*Math.sin(t)).addScaledVector(lat,r*(1-Math.cos(t)));
        p.y+=r*.4*Math.sin(t)*Math.sin(pi*u)**2;
        roll-=1.12*Math.sin(pi*u)**2;
      }
      sample.i=i;sample.roll=roll;raw.push(sample);
    }
  }
  // A fully collapsed edit still needs a finite camera frame to let the player undo it.
  if(!raw.length||raw.every(a=>a.p.distanceToSquared(pts[0])<.001)){
    raw.length=0;tooClose=true;
    for(let i=0;i<N;i++){
      indices[i]=raw.length;
      for(let j=0;j<4;j++){
        const a=tau*(i+j/4)/N;
        raw.push({p:pts[0].clone().add(V(1-Math.cos(a),0,Math.sin(a))),i,u:j/4,roll:0})
      }
    }
  }
  let length=0;
  const offsets=[0];
  for(let j=1;j<=raw.length;j++){
    length+=raw[j-1].p.distanceTo(raw[j%raw.length].p);offsets.push(length);
  }
  const spans=indices.map(k=>offsets[k]);
  const count=clamp(Math.ceil(length/.64),24,6200),ds=length/count,frames=[];
  let k=0;
  for(let j=0;j<count;j++){
    const d=j*ds;
    while(k<raw.length-1&&offsets[k+1]<=d)k++;
    const a=raw[k],b=raw[(k+1)%raw.length],t=clamp((d-offsets[k])/Math.max(1e-8,offsets[k+1]-offsets[k]),0,1);
    const p=a.p.clone().lerp(b.p,t);
    frames.push({p,seg:a.i,d,roll:mix(a.roll,b.roll+(b.i!==a.i&&nodes[a.i].type==='roll'?tau:0),t),type:nodes[a.i].type});
    cost+=ds*(24.5+.296*Math.max(0,p.y-Math.max(0,foundation(p.x,p.z))));
  }
  const at=j=>frames[(j+count*2)%count];
  for(let j=0;j<count;j++){
    const tangent=at(j+2).p.clone().sub(at(j-2).p);
    if(tangent.lengthSq()<1e-10)tangent.copy(at(j+1).p).sub(at(j).p);
    if(tangent.lengthSq()<1e-10)tangent.set(1,0,0);
    at(j).f=tangent.normalize();
  }
  // Transport the cross-section with the curve, including through verticals.
  const matrix=new Matrix4(),rot=new Quaternion(),side=V().crossVectors(at(0).f,up).normalize();
  if(side.lengthSq()<.5)side.set(0,0,1);
  for(let j=0;j<count;j++){
    const a=at(j);
    if(j)side.applyQuaternion(rot.setFromUnitVectors(at(j-1).f,a.f));
    a.r=side.clone();
    a.curve=at(j+4).f.clone().sub(at(j-4).f).multiplyScalar(1/(8*ds));
  }
  // Recover a level frame on ordinary track. Spread any twist accumulated in an
  // inversion across that element, then apply designer banking on top.
  const horizontal=V(),tmp=V();
  const angleAt=a=>{
    horizontal.crossVectors(a.f,up).normalize();
    return Math.atan2(a.f.dot(tmp.crossVectors(a.r,horizontal)),a.r.dot(horizontal))
  };
  for(let i=0;i<N;i++){
    const start=Math.ceil(spans[i]/ds),end=Math.ceil((spans[i+1]??length)/ds);
    const loop=nodes[i].type==='loop';
    let aa=0,da=0;
    if(loop){
      aa=angleAt(at(start));
      const ab=angleAt(at(Math.min(end,count-1)));
      da=Math.atan2(Math.sin(ab-aa),Math.cos(ab-aa))
    }
    for(let j=start;j<Math.min(end,count);j++){
      const a=at(j),t=(j-start)/Math.max(1,end-start);
      const level=loop?aa+smooth(t)*da:angleAt(a);
      a.r.applyAxisAngle(a.f,level+a.roll).normalize();
      a.n=V().crossVectors(a.r,a.f).normalize();
      a.q=new Quaternion().setFromRotationMatrix(matrix.makeBasis(a.r,a.n,tmp.copy(a.f).negate()));
    }
  }
  const track={frames,length,ds,count,cost:Math.round(cost),nodes,spans,tooClose,closeSpan};
  return track;
}
export function sample(t,d){
  const f=((d%t.length+t.length)%t.length)/t.ds,j=Math.floor(f),p=f-j;
  const a=t.frames[j%t.count],b=t.frames[(j+1)%t.count];
  const q=a.q.clone().slerp(b.q,p);
  return {p:a.p.clone().lerp(b.p,p),q,n:V(0,1,0).applyQuaternion(q),r:V(1,0,0).applyQuaternion(q),f:V(0,0,-1).applyQuaternion(q),seg:a.seg};
}
// Sweep the track, both outer edges and the rider envelope through the map.
// Report separate continuous contacts so the editor can mark every obstacle.
export function survey(t,goal,clearances){
  const floor=floorFor(goal.id),zones=[];
  let min=Infinity,at=0,zone=null;
  for(let i=0;i<t.count;i++){
    const {p,r,n}=t.frames[i];
    let room=Infinity,ground=0;
    for(let edge=0;edge<3;edge++){
      const offset=edge===0?0:edge===1?-1.62:1.62;
      const x=p.x+offset*r.x,z=p.z+offset*r.z;
      const bottom=p.y+offset*r.y;
      const h=floor(x,z),gap=bottom-h;
      if(gap<room){room=gap;ground=h}
      if(n.y<.999){
        const rideFloor=floor(x+2*n.x,z+2*n.z),headroom=bottom+2*n.y-rideFloor+1.5;
        if(headroom<room){room=headroom;ground=rideFloor}
      }
    }
    const outside=Math.abs(p.x)>185||Math.abs(p.z)>123;
    if(outside)room=-Infinity;
    if(clearances)clearances[i]=room;
    if(room<min){min=room;at=i}
    if(room<2){
      if(!zone){
        zone={first:i,last:i,index:i,min:room,seg:t.frames[i].seg,ground,outside};zones.push(zone)
      }
      zone.last=i;
      if(room<zone.min)Object.assign(zone,{index:i,min:room,ground,outside,seg:t.frames[i].seg});
    }else zone=null
  }
  return {min,at,zones}
}
export function initialRoute(goal){
  const n=starter();
  if(!goal.site)return n;
  const {start,end}=goal.site;
  n.splice(start+1,end-start-1);
  n[start].type='track';
  return n
}

// The collision checks below and the pillar sweep both inspect every
// other frame. Bound consecutive samples once per layout. A box can only
// reject a whole span, never decide an actual collision.
export const spanSize=32;
const cachedBounds=new WeakMap();
export function spanBounds(t){
  if(cachedBounds.has(t))return cachedBounds.get(t);
  const a=new Float64Array(6*Math.ceil(t.count/spanSize));
  for(let i=0,k=0;i<t.count;i+=spanSize,k+=6){
    let loX=Infinity,loY=Infinity,loZ=Infinity,hiX=-Infinity,hiY=-Infinity,hiZ=-Infinity;
    for(let j=i;j<Math.min(t.count,i+spanSize);j+=2){
      const p=t.frames[j].p;
      loX=Math.min(loX,p.x);hiX=Math.max(hiX,p.x);
      loY=Math.min(loY,p.y);hiY=Math.max(hiY,p.y);
      loZ=Math.min(loZ,p.z);hiZ=Math.max(hiZ,p.z)
    }
    a[k]=loX;a[k+1]=hiX;a[k+2]=loY;a[k+3]=hiY;a[k+4]=loZ;a[k+5]=hiZ
  }
  cachedBounds.set(t,a);return a
}
function clearance(t,measured){
  const boxes=spanBounds(t),skip=10/t.ds;
  for(let j=0;j<t.count;j+=2){
    const {p}=t.frames[j];
    if(!measured&&(p.y<1.6||p.y<terrain(p.x,p.z)+1.4||Math.abs(p.x)>185||Math.abs(p.z)>123))return ['Terrain contact',j];
    const end=j-skip;
    for(let i=0,k=0;i<end;i+=spanSize,k+=6){
      if(p.x<boxes[k]-3.21||p.x>boxes[k+1]+3.21||
         p.z<boxes[k+4]-3.21||p.z>boxes[k+5]+3.21||
         p.y<boxes[k+2]-3.21||p.y>boxes[k+3]+3.21)continue;
      for(let h=i;h<Math.min(i+spanSize,j);h+=2){
        if(Math.min(j-h,t.count-j+h)>skip&&p.distanceToSquared(t.frames[h].p)<10.24)return ['Track overlap',j]
      }
    }
  }
  return null;
}
// The standalone editor knows its fixed starting sites at bundle time.
// The server, all edits and any mismatched sampling use the live sweep.
const openings=typeof OPENING_TERRAIN==='undefined'?null:OPENING_TERRAIN;
export function routeGround(t,goal,cache=openings){
  const entry=cache?.[goal.id];
  if(entry?.count===t.count&&sameRoute(entry.nodes,t.nodes)){
    const {ground}=entry,near=new Uint8Array(t.count);
    for(const [a,b] of entry.near)near.fill(1,a,b);
    return {ground:{...ground,zones:ground.zones.map(z=>({...z}))},near}
  }
  const heights=new Float32Array(t.count);
  return {ground:survey(t,goal,heights),heights}
}
export function simulate(t,goal){
  const issues=[],log=[],profile=[];
  const issue=(text,j)=>{if(!issues.some(a=>a.text===text))issues.push({text,index:j,seg:t.frames[j%t.count].seg})};
  const surface=goal.site?routeGround(t,goal):null;
  const ground=surface?.ground??null;
  if(ground?.zones.length)issue('Terrain contact',ground.at);
  const obstacle=clearance(t,ground);
  if(obstacle)issue(...obstacle);
  if(t.tooClose)issue('Nodes too close',Math.max(0,Math.min(t.count-1,Math.floor(t.spans[t.closeSpan]/t.ds))));
  let speed=8,d=0,time=0,maxSpeed=0,maxG=0,maxLat=0,minG=2,air=0,rough=0,near=0;
  let prev=1,steep=0,g=1,lateral=0,peakIndex=0;
  const distances=goal.gates.map(()=>Infinity),closest=goal.gates.map(()=>0);
  let checked=-1,holds=0,normalBend,sideBend;
  for(let tick=0;tick<120*180&&d<t.length;tick++){
    const j=Math.min(t.count-1,Math.floor(d/t.ds)),a=t.frames[j];
    const acceleration=-G*a.f.y-.068-.00069*speed*speed;
    speed=Math.max(0,speed+acceleration*STEP);
    if(a.type==='lift')speed=Math.max(speed,7.8);
    if(a.type==='launch')speed=Math.min(48,speed+STEP*11.7);
    if(a.type==='brake')speed=Math.min(speed,Math.max(7,speed-STEP*11));
    const k=speed*speed/G;
    // Several physics ticks usually share a single track sample.
    if(checked!==j){normalBend=a.curve.dot(a.n);sideBend=a.curve.dot(a.r)}
    g=a.n.y+k*normalBend;
    lateral=a.r.y+k*sideBend;
    const load=Math.hypot(g,lateral);
    if(load>maxG){maxG=load;peakIndex=j}
    minG=Math.min(minG,g);maxLat=Math.max(maxLat,Math.abs(lateral));
    maxSpeed=Math.max(speed,maxSpeed);steep=Math.max(steep,-a.f.y);
    rough+=Math.min(2,Math.abs(g-prev));prev=g;
    if(g<.41&&a.n.y>.2&&speed>7)air+=STEP;
    if(speed>18&&(surface?.near?surface.near[j]:(surface?surface.heights[j]:a.p.y)<7))near+=speed*STEP;
    if(checked!==j){
      checked=j;
      for(let i=0;i<goal.gates.length;i++){
        const delta=a.p.distanceTo(goal.gates[i]);
        if(delta<distances[i]){distances[i]=delta;closest[i]=j}
      }
      profile[j]={speed,g,lateral}
    }else{
      const latest=profile[j];latest.speed=speed;latest.g=g;latest.lateral=lateral
    }
    if(tick%4===0)log.push({d,time,g,speed,lateral});
    holds=speed<=.2?holds+1:0;
    if(holds>4){issue('Train stalled',j);break}
    d+=speed*STEP;time+=STEP;
  }
  log.push({d:Math.min(d,t.length),time,g,speed,lateral});
  if(d<t.length&&!holds)issue('Ride timeout',t.count-1);
  if(t.cost>goal.budget)issue('Over budget',0);
  if(maxG>goal.maxG)issue('Over '+goal.maxG+' G',peakIndex);
  const types=t.nodes.map(n=>n.type);
  const inversions=types.filter(k=>['loop','roll'].includes(k)).length;
  const gates=distances.filter(n=>n<=goal.radius).length;
  const id=goal.id;
  if(goal.site){
    if(distances[0]>goal.radius||distances[1]>goal.radius)issue('Missed connector',closest[distances[0]>goal.radius?0:1]);
    if(goal.site.turn&&distances[2]>goal.radius)issue('Missed arch',closest[2]);
    const [a,b]=goal.gates.slice(0,2).map(g=>t.nodes.findIndex(n=>Math.hypot(n.x-g.x,n.y-g.y,n.z-g.z)<goal.radius));
    if(a<0||b<=a+1)issue('Build between connectors',closest[0]);
  }
  const pts=(x,m)=>Math.round(clamp(x,0,1)*m);
  const breakdown={
    Airtime:pts(air/7,2000),Speed:pts(maxSpeed/43,1500),Drops:pts(steep/.91,1500),
    Inversions:pts((new Set(types.filter(k=>['roll','loop'].includes(k))).size+.2*inversions)/2.5,1500),
    Proximity:pts(near/105,1000),Smoothness:pts(1-rough/174-maxLat/24,1000),
    Economy:pts(1-t.cost/57000,1000),Precision:pts(distances.reduce((s,x)=>s+Math.max(0,1-x/goal.radius),0)/goal.gates.length,500)
  };
  const overall=Object.values(breakdown).reduce((a,b)=>a+b,0);
  const score=overall;
  // Always score the complete simulation. A short ride follows the route
  // through the return connector and a little beyond it, skipping the lift.
  const exit=goal.site&&distances[1]<=goal.radius?closest[1]:-1;
  const sectionTime=exit>=0?Math.min(time,(log.find(a=>a.d>=t.frames[exit].d)?.time??time)+.7):time;
  return {ground,score,overall,sectionTime,breakdown,issues,valid:!issues.length&&id!=='sandbox',completed:d>=t.length,profile,log,time,maxSpeed:maxSpeed*3.6,maxG,maxLat,minG,air,distances,gates,inversions,peakIndex};
}
export function telemetry(run,t){
  const log=run.log,j=clamp(Math.floor(t*30),0,log.length-2),a=log[j],b=log[j+1];
  const u=clamp((t-a.time)/Math.max(1e-6,b.time-a.time),0,1);
  return {d:mix(a.d,b.d,u),speed:mix(a.speed,b.speed,u),g:mix(a.g,b.g,u),lateral:mix(a.lateral,b.lateral,u)};
}
