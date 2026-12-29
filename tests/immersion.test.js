import test from 'node:test';
import assert from 'node:assert/strict';
import {V,layout,challenge,simulate,telemetry,decode,starter} from '../src/engine.js';
import {rivals} from '../src/scores.js';
import {T} from '../src/mesh.js';
import {riderPose,cameraPose,boardingPose,editorPose,apply,BOARD_SECONDS} from '../src/scene.js';
import {optics,revealAmount} from '../src/optics.js';
import {acoustics,spliceEvents} from '../src/sounds.js';
import {tiePitch} from '../src/spacing.js';

const neutral={x:0,y:0};
const finite=p=>[...p.position.toArray(),...p.q.toArray(),p.fov].every(Number.isFinite);
test('the dolly starts on the edited view and merges into the first live camera sample',()=>{
  const t=layout(starter()),run=simulate(t,challenge('sandbox'));
  const a=telemetry(run,0),epsilon=.0001;
  for(const aspect of [.52,1.77,2.4]){
    const from=editorPose(aspect,{yaw:1.04,elev:.62,x:49,z:-21,zoom:.85});
    const pose=v=>boardingPose(from,t,v,aspect,a.speed);
    const start=pose(0),last=pose(1);
    assert.ok(start.position.distanceTo(from.position)<1e-6);
    assert.ok(start.q.angleTo(from.q)<1e-6);
    assert.equal(start.fov,from.fov);
    const live=riderPose(t,a,'seat',aspect,neutral);
    assert.ok(finite(live));
    assert.ok(last.position.distanceTo(live.position)<1e-6);
    assert.ok(last.q.angleTo(live.q)<1e-6);
    assert.ok(Math.abs(last.fov-live.fov)<1e-5);
    const entrySpeed=last.position.distanceTo(pose(1-epsilon).position)/(epsilon*BOARD_SECONDS);
    assert.ok(Math.abs(entrySpeed-a.speed)<.35)
  }
});
test('camera stays finite through the turns and inversions, with reduced motion and repeatable seeks',()=>{
  for(const id of ['link','rise','pass','narrows','divide','sandbox']){
    const g=challenge(id),t=layout(g.site?decode(rivals(g)[0].code):starter()),r=simulate(t,g);
    for(let i=0;i<401;i++){
      const a=telemetry(r,r.time*i/400);
      assert.ok(Number.isFinite(a.lateral));
      const p=riderPose(t,a,'seat',1.78,neutral);
      assert.ok(finite(p));assert.ok(Math.abs(p.q.length()-1)<1e-6);
      const base=cameraPose(t,a.d,'seat',1.78,a.speed);
      assert.ok(p.position.distanceTo(base.position)<.09);
      const calm=riderPose(t,a,'seat',1.78,neutral,true);
      assert.ok(calm.position.equals(base.position));
      assert.ok(calm.q.angleTo(base.q)<1e-6);
      assert.deepEqual(p,riderPose(t,a,'seat',1.78,neutral))
    }
  }
});
test('only the scale change needs both scenes and they share one projection',()=>{
  const camera=new T.PerspectiveCamera(17,1.77,.05,3600);
  const mini={scene:new T.Scene()},real={scene:new T.Scene(),sun:{position:V(185,218,-97)}};
  let calls=[],dest=null;
  const renderer={
    extensions:{has:()=>false},
    getDrawingBufferSize:s=>s.set(1280,720),
    setRenderTarget:t=>dest=t,
    render:(o,c)=>calls.push({o,c,dest})
  };
  const film=optics(renderer),track=layout(starter());
  const from=editorPose(camera.aspect);
  let prev=0;
  for(let i=0;i<=100;i++){
    const v=i/100,f=revealAmount(v);calls=[];
    assert.ok(f>=prev&&f<=1);prev=f;
    apply(camera,boardingPose(from,track,v,camera.aspect,8));
    film.draw(mini,real,camera,{focus:track.frames[0].p,progress:v,dt:1/60});
    const scenes=calls.filter(c=>c.o.isScene);
    assert.equal(scenes.length,f>0&&f<1?2:1);
    assert.ok(scenes.every(c=>c.c===camera&&c.dest.depthTexture.isDepthTexture));
    const display=calls.at(-1),u=display.o.material.uniforms;
    assert.equal(display.dest,null);
    assert.equal(u.world.value,f);
    assert.ok(u.unproject.value.elements.every(Number.isFinite));
    assert.ok(u.sunlight.value.toArray().every(Number.isFinite))
  }
  assert.equal(prev,1)
});
test('the two wheels strike each splice in order, and a time jump produces no impact burst',()=>{
  const length=830,spacing=tiePitch(length),s=3*spacing-.273;
  const impacts=spliceEvents(0,7,length);
  assert.deepEqual(impacts.map(e=>e.at),[s-.89,s+.89]);
  assert.deepEqual(spliceEvents(0,35,length),[]);
  assert.deepEqual(spliceEvents(70,0,length),[]);
  assert.deepEqual(spliceEvents(null,6,length),[]);
  const q=new T.Quaternion(),position=V(50,8,-84);
  const a=acoustics(position,q),b=acoustics(position,q.setFromAxisAngle(V(0,1,0),Math.PI));
  assert.ok(a.pan>.85&&b.pan<-.85);
  assert.ok(acoustics(V(90,8,-84),q).water>a.water);
  assert.ok(acoustics(V(-90,8,-84),q).water<a.water)
});
