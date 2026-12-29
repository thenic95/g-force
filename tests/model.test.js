import {test} from 'node:test';
import {strict as assert} from 'node:assert';
import {starter,layout,challenge,sample,simulate,terrain,V} from '../src/engine.js';
import {cameraPose,boardingPose,editorPose,createCourseScene} from '../src/scene.js';
import {T} from '../src/mesh.js';
import {altitude} from '../src/topography.js';

const t=layout(starter()),goal=challenge('sandbox','2026-12-26');
const scene=createCourseScene(true,{alps:new T.Texture(),rock:new T.Texture(),spruce:new T.Texture()});
scene.refresh(t,goal);
scene.scene.updateMatrixWorld(true);
test('starter pricing is stable and all rail samples clear the new landscape',()=>{
  assert.equal(t.cost,31103);
  assert.equal(simulate(t,goal).score,6108);
  for(const a of t.frames){
    const {x,y,z}=a.p;
    assert.ok(y-Math.max(0,altitude(x,z),terrain(x,z))>5.8)
  }
});
test('boarding avoids the platform and canopy and arrives exactly in the seat',()=>{
  const shell=scene.rails.children.filter(o=>o.name==='Station envelope');
  assert.ok(shell.length>=3);
  for(const aspect of [.46,1.77,2.4])for(const view of [{},{yaw:1.55},{yaw:3},{yaw:5},{elev:.3,zoom:.31}]){
    const from=editorPose(aspect,view),start=boardingPose(from,t,0,aspect,8);
    assert.ok(start.position.distanceTo(from.position)<1e-5);
    let prev=start;
    for(let i=1;i<=180;i++){
      const a=boardingPose(from,t,i/180,aspect,8);
      const delta=a.position.clone().sub(prev.position),len=delta.length();
      const ray=new T.Raycaster(prev.position,delta.normalize(),0,len);
      assert.equal(ray.intersectObjects(shell).length,0);
      assert.ok(a.q.angleTo(prev.q)<.081);
      prev=a
    }
    const p=cameraPose(t,0,'seat',aspect,8);
    assert.ok(prev.position.distanceTo(p.position)<1e-5);
    assert.ok(prev.q.angleTo(p.q)<1e-5)
  }
});
test('wheel tread meets the enamel on both sides without a seam',()=>{
  const strip=scene.rails.children.filter(o=>o.material?.name==='Burnished rail'&&!o.isInstancedMesh);
  assert.equal(strip.length,2);
  for(const [i,m] of strip.entries()){
    const arc=m.geometry.attributes.position,side=2*i-1;
    const painted=scene.rails.children[scene.rails.children.indexOf(m)-1].geometry.attributes.position;
    for(let j=0;j<=t.count;j+=23){
      const a=t.frames[j%t.count];
      const center=a.p.clone().addScaledVector(a.r,side*.715);
      for(const [j1,j2] of [[10*j,14*j+13],[10*j+9,14*j]]){
        const p=V().fromBufferAttribute(arc,j1);
        assert.ok(Math.abs(center.distanceTo(p)-.101)<.00002);
        assert.ok(p.distanceTo(V().fromBufferAttribute(painted,j2))<.00002);
      }
    }
  }
});
test('animated water and custom material sources use the expected Three.js shader interfaces',()=>{
  const water=scene.scene.getObjectByName('Lake reflection');
  assert.ok(water.isWater);
  assert.ok(water.material.uniforms.lakeBed.value.isDataTexture);
  assert.match(water.material.fragmentShader,/vec3 outgoingLight = mix\(body/);
  const cliff=scene.scene.getObjectByName('Limestone basin');
  const source={...T.ShaderLib.standard};
  cliff.material.onBeforeCompile(source);
  assert.match(source.vertexShader,/cliffPoint =/);
  assert.match(source.fragmentShader,/limestone =/);
  assert.doesNotMatch(source.fragmentShader,/#include <map_fragment>/);
  scene.animate(4,sample(t,21).p);
  assert.ok(water.material.uniforms.time.value>0)
});
test('moving an edited track thins the forest and restoring it is reversible',()=>{
  const stand=scene.scene.getObjectByName('Forest');
  const original=stand.count;
  const n=starter();n[5].z=92;n[5].y=5;n[5].type='track';
  scene.refresh(layout(n),goal);
  assert.ok(stand.count<original);
  scene.refresh(t,goal);assert.equal(stand.count,original)
});
