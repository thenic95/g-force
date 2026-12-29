import test from 'node:test';
import assert from 'node:assert/strict';
import {starter,initialRoute,node,challenge,challenges,normalize,encode,decode,layout,simulate,sample,telemetry,V} from '../src/engine.js';
import {verify,rivals,leaderboard} from '../src/scores.js';
import {cameraPose,editorPose,createCourseScene,apply,interpolate} from '../src/scene.js';
import {T,moveTrain} from '../src/mesh.js';

const day='2026-12-26',goal=challenge('link',day);
const course=layout(decode(rivals(goal)[0].code)),run=simulate(course,goal);
const entry={name:'Nico',id:goal.id,key:goal.key,code:encode(course.nodes)};
test('First Link qualifies and reproduces the same full lap from a share code',()=>{
  assert.deepEqual(decode(entry.code),course.nodes);
  assert.equal(run.completed,true);assert.equal(run.valid,true);assert.equal(run.gates,2);
  assert.ok(run.time>49&&run.time<50);assert.ok(run.maxSpeed>120&&run.maxSpeed<122);
  assert.ok(run.maxG>6&&run.maxG<6.5);assert.ok(run.air>2.5);
  assert.equal(run.inversions,0);assert.ok(run.score>=5000&&run.score<=10000);
  assert.deepEqual(simulate(layout(decode(entry.code)),goal).log,run.log);
  assert.ok(sample(course,course.length).p.distanceTo(sample(course,0).p)<1e-6);
  assert.equal(run.log.at(-1).d,course.length);
});
test('track frames stay perpendicular through verticals, roll, helix and the station join',()=>{
  const edited=starter();edited[11].type='roll';edited[7].type='helix';
  for(const t of [course,layout(edited)])for(let i=0;i<t.count;i++){
    const a=sample(t,i*t.ds);
    assert.ok(Math.abs(a.q.length()-1)<1e-6);
    assert.ok(Math.abs(a.f.dot(a.n))+Math.abs(a.r.dot(a.n))+Math.abs(a.f.dot(a.r))<1e-6);
    for(const mode of ['seat','chase','drone']){
      const pose=cameraPose(t,a.p.y+t.ds*i,mode,1.67,22);
      assert.ok([...pose.position,...pose.q,pose.fov].every(Number.isFinite));
    }
  }
  for(const f of course.frames){
    assert.ok(f.q.angleTo(sample(course,f.d+course.ds).q)<.2,'discontinuous rail at '+f.d)
  }
});
test('replay position increases monotonically at arbitrary playback rates',()=>{
  let last=-1;
  for(let i=0;i<2001;i++){
    const a=telemetry(run,i*run.time/2000);
    assert.ok(a.d>=last&&a.d<=course.length);last=a.d;
    assert.ok(a.speed>0&&Number.isFinite(a.g))
  }
  assert.ok(Math.abs(last-course.length)<.001)
});
test('stalled, overlapping and collapsed courses have usable feedback and cannot rank',()=>{
  const stopped=starter();stopped[2].y=109;
  const overlap=starter();overlap[6]={...overlap[5]};
  const all=starter().map(()=>({...starter()[0]}));
  for(const n of [stopped,overlap,all]){
    const t=layout(n),r=simulate(t,goal);
    assert.ok(!r.valid&&r.issues.length);
    assert.ok(t.frames.every(a=>Number.isFinite(a.q.w)));
    assert.throws(()=>verify({...entry,code:encode(n)},day));
  }
  assert.ok(simulate(layout(stopped),goal).issues.some(i=>i.text==='Train stalled'))
});
test('all five challenges have multiple valid, rideable rivals',()=>{
  const ranked=challenges.filter(([id])=>id!=='sandbox');
  assert.equal(ranked.length,5);
  for(const [id] of ranked){
    const c=challenge(id,day),best=rivals(c);
    assert.ok(best.length>=2,id);
    for(const rival of best){
      assert.ok(rival.demo);
      assert.equal(verify(rival,day).score,rival.score)
    }
  }
  assert.equal(simulate(course,challenge('sandbox')).valid,false);
  assert.throws(()=>verify({...entry,id:'sandbox'},day))
});
test('five ordered levels have a short ride and a fully verified lap',()=>{
  const keys=['link','rise','pass','narrows','divide'];
  assert.equal(challenge().id,keys[0]);
  assert.deepEqual(challenges.map(([id])=>id),keys);
  for(const [i,id] of keys.entries()){
    const g=challenge(id),n=initialRoute(g);
    assert.equal(g.level,i+1);assert.equal(g.next,keys[i+1]);
    assert.equal(g.site.guide.length,[1,1,1,3,7][i]);
    n.splice(g.site.start+1,0,...g.site.guide.map(node));
    const t=layout(n),r=simulate(t,g);
    assert.ok(r.valid&&r.completed,id);
    assert.ok(r.sectionTime<r.time&&r.sectionTime<31);
    assert.ok(telemetry(r,r.sectionTime).d>t.spans[g.site.start+g.site.guide.length+1]);
    assert.equal(verify({name:'Tester',id,key:g.key,code:encode(n)}).score,r.score);
    assert.equal(r.log.at(-1).d,t.length);
  }
  assert.throws(()=>verify({...entry,key:'rise'}));
  for(const id of ['daily','air','speed','sandbox'])assert.throws(()=>verify({...entry,id,key:id}));
});
test('Rock Hop has one continuous range of winning heights and scores change with height',()=>{
  const g=challenge('rise'),n=initialRoute(g),scores=new Set();
  const [[x,,z]]=g.site.guide;
  n.splice(g.site.start+1,0,node([x,g.site.height,z]));
  for(let h=10;h<=34;h++){
    n[4].y=h;
    const r=simulate(layout(n),g);
    assert.equal(r.valid,h>=22,h+' m');
    if(r.valid)scores.add(r.score)
  }
  assert.ok(scores.size>1)
});
test('score recomputation ignores client estimates and differentiates humans from built-in rivals',()=>{
  const actual=verify({...entry,score:99999999,speed:1,demo:true},day);
  assert.equal(actual.score,run.score);assert.equal(actual.demo,undefined);
  assert.throws(()=>verify({...entry,name:'<bad>'},day));
  const board=leaderboard([actual,{...actual,score:1,name:'NICO'},{...actual,demo:true},...rivals(goal)]);
  assert.equal(board.length,2+rivals(goal).length);
  assert.ok(board.every((r,i)=>!i||board[i-1].score>=r.score));
});
test('edits and share data are bounded',()=>{
  const n=starter();n[0].y=500;n[2].x=-1e6;
  assert.equal(normalize(n)[0].y,66);
  assert.equal(normalize(n)[2].x,-174);
  assert.throws(()=>decode('oops'));assert.throws(()=>decode('A'.repeat(8000)));
  assert.throws(()=>normalize(n.slice(1,3)));assert.throws(()=>normalize(Array(71).fill(n[0])));
  n[2].y=NaN;assert.throws(()=>normalize(n))
});
test('both 3D scenes build and update every camera and the articulated train',()=>{
  const tex=()=>new T.Texture(),assets={alps:tex(),spruce:tex(),rock:tex()};
  const cam=new T.PerspectiveCamera(42,1.67,.05,3600);
  for(const real of [false,true]){
    const env=createCourseScene(real,assets,goal.id);
    env.refresh(course,goal);
    if(!real){env.refresh(course,goal,run.profile);env.showGhost(course);assert.ok(env.ghost.children.length);env.showGhost(null)}
    assert.ok(env.rails.children.length>3);
    const origin=editorPose(cam.aspect);
    for(let i=0;i<=30;i++){
      const target=cameraPose(course,i*course.length/30,'seat',cam.aspect,18);
      apply(cam,interpolate(origin,target,i/30));
      moveTrain(env.cars,course,i*course.length/30,real);env.animate(i,cam.position);
      env.scene.updateMatrixWorld(true);
      assert.ok(V().project(cam).toArray().every(Number.isFinite))
    }
    env.scene.traverse(obj=>{
      assert.ok(obj.matrixWorld.elements.every(Number.isFinite));
      if(obj.geometry)assert.ok(obj.geometry.attributes.position.array.every(Number.isFinite));
      if(obj.instanceMatrix)assert.ok(obj.instanceMatrix.array.every(Number.isFinite));
    });
  }
});
