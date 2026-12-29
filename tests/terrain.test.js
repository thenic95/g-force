import {test} from 'node:test';
import {strict as assert} from 'node:assert';
import {challenge,sites,initialRoute,starter,node,layout,simulate,survey,encode,decode,V} from '../src/engine.js';
import {floorFor,landscapeFor} from '../src/landforms.js';
import {rivals,verify} from '../src/scores.js';
import {createCourseScene,cameraPose} from '../src/scene.js';
import {T} from '../src/mesh.js';

const pass=challenge('pass');
function bridge(goal,...points){
  const n=initialRoute(goal);
  n.splice(goal.site.start+1,0,...points.map(node));
  return layout(n)
}
test('each terrain course starts blocked and rejects the old loop at score verification',()=>{
  for(const id of Object.keys(sites)){
    const goal=challenge(id),t=bridge(goal),r=simulate(t,goal);
    assert.ok(r.ground.min<0);
    assert.ok(!r.valid);
    assert.ok(r.issues.some(i=>i.text==='Build between connectors'));
    assert.ok(r.ground.zones.some(z=>z.seg===goal.site.start));
    for(const n of [t.nodes,starter()]){
      assert.throws(()=>verify({name:'Tester',id,key:id,code:encode(n)}),/Terrain contact/)
    }
  }
  assert.equal(landscapeFor('daily'),landscapeFor('sandbox'));
  const legacy=challenge('daily'),r=simulate(layout(initialRoute(legacy)),legacy);
  assert.equal(legacy.id,'sandbox');assert.ok(r.completed&&!r.valid)
});
test('a low detour and a high crossing both finish Split Ridge',()=>{
  const direct=bridge(pass,[31,14,33]);
  assert.ok(survey(direct,pass).min<0);
  for(const p of [[30,14,55],[31,31,33]]){
    const t=bridge(pass,p),r=simulate(t,pass);
    assert.ok(r.completed&&r.valid);
    assert.ok(r.ground.min>4&&r.ground.zones.length===0);
    assert.equal(verify({name:'Tester',id:'pass',key:'pass',code:encode(t.nodes)}).score,r.score)
  }
});
test('a curved section can hit terrain even when every construction point clears it',()=>{
  const t=bridge(pass,[60,14,38]),floor=floorFor(pass.id);
  for(const n of t.nodes)assert.ok(n.y-floor(n.x,n.z)>2);
  const r=simulate(t,pass);
  assert.equal(r.issues[0].text,'Terrain contact');
  const z=r.ground.zones.find(z=>z.index===r.ground.at);
  assert.ok(z.first<z.index&&z.index<z.last);
  assert.equal(r.ground.min,z.min)
});
test('clear centre line alone is insufficient on a steep shoulder',()=>{
  const t=bridge(pass,[31,20,33]),floor=floorFor(pass.id);
  for(const {p} of t.frames)assert.ok(p.y-floor(p.x,p.z)>3);
  assert.ok(survey(t,pass).min<2);
  assert.ok(!simulate(t,pass).valid)
});
test('the far arch must be reached on both longer courses',()=>{
  for(const id of ['narrows','divide']){
    const goal=challenge(id);
    assert.ok(simulate(bridge(goal),goal).issues.some(i=>i.text==='Missed arch'));
    for(const rival of rivals(goal)){
      const t=layout(decode(rival.code)),r=simulate(t,goal);
      assert.ok(r.distances[2]<=goal.radius);
      assert.ok(r.valid&&r.ground.min>=2&&t.cost<=goal.budget)
    }
  }
});
test('the editor leaves a real gap and the clearance surface matches both terrain meshes',()=>{
  const m=createCourseScene(false,{},pass.id),t=bridge(pass);
  const assets={alps:new T.Texture(),rock:new T.Texture(),spruce:new T.Texture()};
  const real=createCourseScene(true,assets,pass.id);
  try{
    m.refresh(t,pass);
    const indices=m.rails.children[0].geometry.index.count;
    t.openSegment=pass.site.start;
    m.refresh(t,pass);
    assert.ok(m.rails.children[0].geometry.index.count<indices*.85);
    assert.equal(m.map,real.map);
    const ground=floorFor(pass.id);
    for(const [x,z] of [[30,23],[8,-13],[57,-18],[29,-26],[30,55],[-30,61],[113,5],[42,32]]){
      const ray=new T.Raycaster(V(x,150,z),V(0,-1,0));
      const height=(s,name)=>ray.intersectObject(s.scene.getObjectByName(name))[0]?.point.y??0;
      const h=Math.max(0,height(m,'Cut contours'),height(real,'Limestone basin'));
      assert.ok(Math.abs(ground(x,z)-h)<.002,'mismatch at '+x+', '+z)
    }
    const ride=bridge(pass,[31,31,33]);
    real.refresh(ride,pass);
    for(let d=0;d<ride.length;d+=2){
      const p=cameraPose(ride,d,'seat',1.8,20).position;
      assert.ok(p.y>ground(p.x,p.z))
    }
  }finally{m.dispose();real.dispose()}
});
test('the full-size checkpoint is aligned to the train on both rival approaches',()=>{
  const goal=challenge('narrows'),assets={alps:new T.Texture(),rock:new T.Texture(),spruce:new T.Texture()};
  const s=createCourseScene(true,assets,goal.id);
  try{
    for(const rival of rivals(goal)){
      const t=layout(decode(rival.code));
      s.refresh(t,goal);
      const arch=s.scene.getObjectByName('Checkpoint arch');
      const p=goal.gates[2];
      assert.ok(arch.position.equals(p));
      const a=t.frames.reduce((best,a)=>a.p.distanceToSquared(p)<best.p.distanceToSquared(p)?a:best);
      assert.ok(V(0,0,1).applyQuaternion(arch.quaternion).dot(a.f)>.999);
      assert.ok(a.p.distanceTo(p)+2<arch.geometry.parameters.radius-arch.geometry.parameters.tube)
    }
  }finally{s.dispose()}
});
