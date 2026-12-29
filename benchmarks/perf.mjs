// Run from the project root. Host CPU wall time and deterministic geometry only.
// Browser paint, GPU and human metrics have their own tests.
import {readFileSync,writeFileSync} from 'node:fs';
import {cpus} from 'node:os';
import {splitPage} from '../server.mjs';
import {gzipSync} from 'node:zlib';
import assert from 'node:assert/strict';
const bake=process.env.NO_PREP?null:(await import('../src/bake.js')).bake;
import {T} from '../src/mesh.js';
import {challenges,challenge,initialRoute,node,simulate,layout,telemetry} from '../src/engine.js';
import {createCourseScene,BOARD_SECONDS,editorPose,boardingPose,cameraPose} from '../src/scene.js';
const now=()=>performance.now(),round=x=>Math.round(x*100)/100;
function distribution(a){
  const copy=a.slice().sort((x,y)=>x-y);
  const p=q=>round(copy[Math.ceil(copy.length*q)-1]);
  return {samples:a.length,p50:p(.5),p95:p(.95),p99:p(.99),max:p(1)}
}
const bytes=readFileSync('dist/index.html');
const results={platform:cpus()[0].model,node:process.version,standaloneBytes:bytes.length,gzipBytes:gzipSync(bytes).length,
  transferFloor50MbpsMs:round(bytes.length/6250),levels:[]};
const {html,textures}=splitPage(bytes);
const initialBytes=gzipSync(html).length,textureBytes=[...textures.values()].reduce((s,t)=>s+t.length,0);
results.http={initialBytes,textureBytes,totalBytes:initialBytes+textureBytes,
  initialFloor50MbpsMs:round(initialBytes/6250),coldFloor50MbpsMs:round((initialBytes+textureBytes)/6250)};
const all=[],compute=[];
for(const [id] of challenges){
  const g=challenge(id),n=initialRoute(g),at=g.site.start+1;
  const before=now(),model=createCourseScene(false,{},id);
  const initial=layout(n);
  model.refresh(initial,g);
  const init=simulate(initial,g);assert.ok(!init.valid);
  const setupMs=round(now()-before);
  n.splice(at,0,...g.site.guide.map(node));
  const y=n[at].y,edit=[],mesh=[],calc=[];
  for(let i=0;i<38;i++){
    n[at].y=y+Math.sin(i*.65)*2;
    const start=now(),t=layout(n),r=simulate(t,g),built=now();
    if(i%2===0)t.openSegment=at;
    model.refresh(t,g);
    const end=now();
    if(i<8)continue;
    edit.push(end-start);mesh.push(end-built);calc.push(built-start)
  }
  all.push(...edit);compute.push(...calc);
  n[at].y=y;
  const t=layout(n),run=simulate(t,g);assert.ok(run.valid&&run.completed);
  model.refresh(t,g);

  const assets={alps:new T.Texture(),rock:new T.Texture(),spruce:new T.Texture()};
  const ready=now(),full=createCourseScene(true,assets,id),created=now();
  full.refresh(t,g);
  const done=now();
  let pathError=0,railTurn=0,cameraCut=0,frames=0;
  assert.equal(model.map,full.map);
  // Recover the centre of each pair of running rails independently from
  // the generated tube surfaces and normals. Include the station seam.
  function centre(rails,radius,i){
    const c=new T.Vector3(),v=new T.Vector3();
    for(const rail of rails){
      const {position,normal}=rail.geometry.attributes;
      const j=i*position.count/(t.count+1);
      assert.ok(Number.isInteger(j)&&j<position.count);
      c.add(v.fromBufferAttribute(position,j));
      c.addScaledVector(v.fromBufferAttribute(normal,j),-radius)
    }
    return c.multiplyScalar(.5)
  }
  const leftRight=model.rails.children.slice(0,2);
  const treads=full.rails.children.filter(obj=>obj.material.name==='Burnished rail'&&!obj.isInstancedMesh);
  assert.equal(treads.length,2);
  for(let i=0;i<=t.count;i++){
    const a=centre(leftRight,.49,i),b=centre(treads,.101,i);
    pathError=Math.max(pathError,a.distanceTo(b),a.distanceTo(t.frames[i%t.count].p),b.distanceTo(t.frames[i%t.count].p));
    if(i===t.count)break;
    railTurn=Math.max(railTurn,t.frames[i].q.angleTo(t.frames[(i+1)%t.count].q))
  }
  for(const ratio of [16/9,375/720]){
    const from=editorPose(ratio,{yaw:-.111,elev:.91,zoom:1.04,z:31});
    const v=run.log[0].speed;
    let prev=from;
    for(let i=0;i<=462;i++){
      const pose=boardingPose(from,t,i/462,ratio,v);
      cameraCut=Math.max(cameraCut,prev.q.angleTo(pose.q));
      assert.ok(Number.isFinite(pose.position.length()));
      prev=pose
    }
    const seat=cameraPose(t,0,'seat',ratio,v);
    assert.ok(prev.position.distanceTo(seat.position)<1e-6&&prev.q.angleTo(seat.q)<1e-6);
  }
  for(let i=0;i<run.sectionTime*120;i++){
    const a=telemetry(run,i/120),pose=cameraPose(t,a.d,'seat',16/9,a.speed);
    assert.ok(pose.position.y>full.map.altitude(pose.position.x,pose.position.z),id+' seat inside terrain');
    frames++
  }
  assert.ok(pathError<.00003&&railTurn<.2&&cameraCut<.12&&run.ground.min>=2,id);
  const row={id,setupMs,editMs:distribution(edit),computeMs:distribution(calc),meshMs:distribution(mesh),worldSetupMs:round(created-ready),
    rideTrackMs:round(done-created),score:run.score,minimumClearance:round(run.ground.min),pathError,
    maxFrameTurnDegrees:round(railTurn*180/Math.PI),maxBoardingTurnDegrees:round(cameraCut*180/Math.PI),
    seatSamples:frames,boardingAndRideSeconds:round(run.sectionTime+BOARD_SECONDS)};
  results.levels.push(row);
  console.log(id,{setupMs,edit:row.editMs.p95,calc:row.computeMs.p95,mesh:row.meshMs.p95,scene:row.worldSetupMs,rails:row.rideTrackMs,score:row.score});
  full.dispose();
  if(!bake){model.dispose();continue}
  const pre=bake(id),w=now(),warm=createCourseScene(true,assets,id,pre),createdWarm=now();
  warm.refresh(t,g);
  const endWarm=now();
  row.preparedSceneMs=round(createdWarm-w);
  row.preparedRideTrackMs=round(endWarm-createdWarm);
  const matched=now();warm.refresh(t,g);
  row.reusedTrackMs=round(now()-matched);
  const edited=layout(n);
  const c=now();warm.refresh(edited,g);
  row.hotRideRebuildMs=round(now()-c);
  console.log('Prepared scene, track, hot track',row.preparedSceneMs,row.preparedRideTrackMs,row.hotRideRebuildMs);
  warm.dispose();model.dispose()
}
results.editMs=distribution(all);results.computeMs=distribution(compute);
results.totalRideSeconds=round(results.levels.reduce((s,r)=>s+r.boardingAndRideSeconds,0));
results.pass={size:results.standaloneBytes<3000000,rebuildP95:results.editMs.p95<16};
results.stretch={editorPayload:initialBytes<300000&&textures.size===3,editP95:results.editMs.p95<8,editP99:results.editMs.p99<12};
console.log({...results,levels:results.levels.length});
if(process.env.PERF_STRETCH&&!Object.values(results.stretch).every(Boolean))process.exitCode=1;
if(process.argv[2])writeFileSync(process.argv[2],JSON.stringify(results,null,2)+'\n');
if(process.env.PERF_STRICT&&!Object.values(results.pass).every(Boolean))process.exitCode=1;
