import {test} from 'node:test';
import assert from 'node:assert/strict';
import {gunzipSync} from 'node:zlib';
import {bake} from '../src/bake.js';
import {capRatio,measurements,assess,series} from '../src/metrics.js';
import {layout,initialRoute,node,simulate,challenge} from '../src/engine.js';
import {createCourseScene,cameraPose,apply} from '../src/scene.js';
import {T} from '../src/mesh.js';
import {handler} from '../server.mjs';
import {cohort} from '../benchmarks/cohort.mjs';

test('a late first frame and a stall during boarding cannot disappear into the simulation time clamp',()=>{
  const m=measurements('test');
  m.drawn(210);m.action(250);m.drawn(298);m.rebuild(8);
  m.start('link',1,300,340,1,true,true);
  m.tick(370,'zoom',false,'1920 × 1080');
  m.tick(386,'zoom',false,'1920 × 1080');
  m.tick(440,'ride',false,'1920 × 1080');
  m.tick(450,'ride',false,'1920 × 1080');
  m.tick(490,'ride',true,'1920 × 1080');
  m.tick(2500,'ride',false,'1920 × 1080');
  m.finish(2600,true);
  const a=m.report();
  assert.equal(a.boarding.over50ms,2);assert.equal(a.boarding.max,70);
  assert.equal(a.ride.samples,1);assert.equal(a.ride.fps,100);
  assert.equal(a.firstRideMs,340);assert.equal(a.firstWinMs,2600);assert.equal(a.inputToDrawMs.p95,48);
  assert.equal(a.perRide[0].setupMs,40);
  assert.equal(series([]).p95,null)
});
test('a simulated host, a hidden tab or a missing phase cannot satisfy live GPU targets',()=>{
  const m=measurements('benchmark');
  for(const [i,id] of ['link','rise','pass','narrows','divide'].entries()){
    m.start(id,i+1,0,1,1,true,false);m.tick(8,'ride',false,'3840 × 2160');m.finish(10,true)
  }
  const r={...m.report(),rendering:'simulated',profile:'desktop',protocol:'file:'};
  assert.equal(assess(r).fps,null);
  r.rendering='WebGL';assert.equal(assess(r).fps,true);assert.equal(assess(r).boarding,null);
  assert.equal(assess(r).coldLoad,null);assert.equal(assess(r).warmLoad,null);
  r.interruptions=1;assert.equal(assess(r).fps,null)
});
test('a replay counts once and neither the rival nor an abandoned ride clears a level',()=>{
  const m=measurements('study');
  m.start('link',1,0,1,0,false,true);m.finish(300,false);
  m.start('link',1,500,502,0,true,true);m.finish(800,false);
  assert.equal(m.report().cleared.length,0);
  m.start('link',1,1000,1001,1,true,true);m.finish(1100,true);
  m.start('link',1,2000,2001,3,true,true);m.finish(2100,true);
  const r=m.report();
  assert.equal(r.replay,true);assert.equal(r.revised,true);assert.deepEqual(r.cleared,['link']);
  assert.equal(r.firstWinMs,1100);assert.equal(r.allFiveMs,null)
});
test('cohort thresholds require participant observations and include missing and crashed sessions',()=>{
  assert.throws(()=>cohort([{source:'benchmark'}]));
  assert.throws(()=>cohort([{source:'study',rendering:'simulated'}]));
  const rows=Array.from({length:1000},(_,i)=>({source:'study',cleared:i<980?['link']:[],crashed:i===999,
    observations:{surprised:i<800,shared:i<100}}));
  const result=cohort(rows);
  assert.equal(result.crashFree.pass,true);assert.equal(result.firstWin.pass,true);
  assert.equal(result.surprised.pass,true);assert.equal(result.shared.pass,false);
  assert.equal(result.recommend.pass,null);assert.equal(result.allFiveMs.pass,null);
  assert.equal(cohort(rows.slice(0,20)).crashFree.pass,null)
});
test('4K is available on desktop with a separate mobile cap',()=>{
  assert.equal(capRatio(1920,1080,2,true),2);
  assert.equal(capRatio(3840,2160,1,true),1);
  assert.ok(capRatio(3840,2160,1,false)<1);
  assert.ok(capRatio(5000,1200,1,true)*5000<=3840)
});
test('server compresses HTML, revalidates the same build and honours gzip opt-out',async()=>{
  const html='<!doctype html>G-Force',respond=handler(null,html);
  async function get(headers){
    const r={};
    await respond({url:'/',method:'GET',headers},{writeHead(status,values){r.status=status;r.headers=values},end(data){r.data=data}});
    return r
  }
  const packed=await get({'accept-encoding':'br, gzip'});
  assert.equal(gunzipSync(packed.data).toString(),html);
  assert.equal(packed.headers['content-encoding'],'gzip');
  assert.equal((await get({'if-none-match':packed.headers.etag})).status,304);
  assert.equal((await get({'accept-encoding':'gzip;q=0'})).data,html)
});
test('background and fallback landscapes match, and camera culling restores every track fitting',()=>{
  const g=challenge('link'),n=initialRoute(g);n.splice(4,0,...g.site.guide.map(node));
  const assets={alps:new T.Texture(),rock:new T.Texture(),spruce:new T.Texture()};
  const data=bake(g.id),made=createCourseScene(true,assets,g.id,data),plain=createCourseScene(true,assets,g.id);
  try{
    const t=layout(n),r=simulate(t,g);assert.ok(r.valid);
    made.refresh(t,g);plain.refresh(t,g);
    const get=(s,name)=>s.scene.getObjectByName(name);
    assert.deepEqual(get(made,'Limestone basin').geometry.attributes.position.array,get(plain,'Limestone basin').geometry.attributes.position.array);
    assert.deepEqual(get(made,'Forest').instanceMatrix.array,get(plain,'Forest').instanceMatrix.array);
    assert.deepEqual(get(made,'Lake reflection').material.uniforms.lakeBed.value.image.data,get(plain,'Lake reflection').material.uniforms.lakeBed.value.image.data);
    const details=made.rails.children.filter(m=>m.cullBlocks);
    assert.ok(details.length>0);
    const initial=details.map(m=>m.instanceMatrix.array.slice());
    const camera=new T.PerspectiveCamera(60,1.77,.05,3600);
    for(let i=0;i<60;i++){
      apply(camera,cameraPose(t,t.length*i/60,'seat',1.77,15));
      made.prepareCamera(camera)
    }
    assert.ok(details.some((m,i)=>m.count*16<initial[i].length));
    details.forEach((m,i)=>{
      m.cullBlocks({intersectsBox:()=>true});
      assert.equal(m.count*16,initial[i].length);
      assert.deepEqual(m.instanceMatrix.array,initial[i])
    })
  }finally{made.dispose();plain.dispose()}
})

test('the offline lighting pass leaves the canvas, destination and camera untouched',async()=>{
  const {optics}=await import('../src/optics.js');
  const camera=new T.PerspectiveCamera(),pose=camera.matrixWorld.clone();
  const original={},draws=[],targets=[];
  let dest=original;
  const renderer={
    extensions:{has:()=>true},getDrawingBufferSize:s=>s.set(850,430),
    setRenderTarget:v=>{dest=v},getRenderTarget:()=>dest,
    compile:()=>{},compileAsync:async()=>{},
    render:(scene,cam)=>{assert.ok(dest?.isWebGLRenderTarget);targets.push(dest);draws.push([scene,cam])}
  };
  const full={scene:new T.Scene(),prepareCamera(){},animate(){}};
  const film=optics(renderer);
  film.prime(full,camera);
  await film.warm(full,camera);
  film.preview(full,camera);
  assert.equal(draws.length,2);
  assert.deepEqual(draws[0],[full.scene,camera]);
  assert.equal(dest,original);assert.deepEqual(camera.matrixWorld,pose);
  const model={scene:new T.Scene()};
  film.preview(full,camera,model);
  assert.equal(draws.length,5);
  assert.deepEqual(draws[2],[model.scene,camera]);assert.deepEqual(draws[3],[full.scene,camera]);
  assert.equal(new Set(targets.slice(2)).size,3);
  assert.deepEqual(targets.slice(2).map(t=>[t.width,t.height]),[[850,430],[850,430],[212,107]]);
  assert.equal(dest,original);assert.deepEqual(camera.matrixWorld,pose);
  renderer.render=()=>{throw new Error('test render failed')};
  assert.throws(()=>film.preview(full,camera),/test render failed/);
  assert.equal(dest,original)
});
test('action details and frame positions preserve measured tail delays',()=>{
  const m=measurements('benchmark');
  m.drawn(26);m.action(33,'nextCourse');m.action(42,'guidePoint');m.drawn(129);
  m.warmup(9);m.rebuild(2,true);m.rebuild(11,false);
  m.start('link',1,220,223,1,true,true,true);
  m.tick(229,'zoom',false,'2400 × 1476',0);
  m.tick(389,'zoom',false,'2400 × 1476',.128);
  m.finish(800,true);
  const a=m.report();
  assert.equal(a.previewHits,1);assert.equal(a.rebuildMs.samples,2);
  assert.equal(a.perRide[0].previewed,true);assert.equal(a.warmupDrawMs.max,9);
  assert.deepEqual(a.actions,[{control:'nextCourse',at:33,ms:96}]);
  assert.equal(a.inputToDrawMs.max,96);assert.equal(a.boarding.max,160);
  assert.deepEqual(a.perRide[0].slowFrames,[{phase:'boarding',elapsedMs:169,ms:160,transition:.13}])
});
test('all prefetched editor contours, normals and lake pixels match direct creation',async()=>{
  const {contours}=await import('../src/contours.js');
  const {gridFor,landscapeFor}=await import('../src/landforms.js');
  const {scatter}=await import('../src/bake.js');
  for(const id of ['rise','pass','narrows','divide']){
    const map=landscapeFor(id);
    const data={...contours(map),...scatter(map,false),modelHeights:gridFor(map,'model').values.slice()};
    const direct=createCourseScene(false,{},id);
    const staged=createCourseScene(false,{},id,structuredClone(data));
    const obj=(s,name)=>s.scene.getObjectByName(name);
    try{
      const a=obj(direct,'Cut contours').geometry,b=obj(staged,'Cut contours').geometry;
      for(const field of ['position','normal','color'])assert.deepEqual(a.attributes[field].array,b.attributes[field].array);
      b.computeVertexNormals();
      assert.deepEqual(a.attributes.normal.array,b.attributes.normal.array);
      const pigment=s=>obj(s,'Resin lake').material.map.image.data;
      assert.deepEqual(pigment(direct),pigment(staged));
      assert.deepEqual(obj(direct,'Forest').instanceMatrix.array,obj(staged,'Forest').instanceMatrix.array)
    }finally{direct.dispose();staged.dispose()}
  }
})

test('desktop comparisons require a completed, uninterrupted and cached Chrome run',async()=>{
  const {desktopResult}=await import('../benchmarks/desktop-report.mjs');
  const ids=['link','rise','pass','narrows','divide'];
  const perRide=ids.map(id=>({id,won:true,ride:{samples:100},boarding:{samples:5}}));
  const data={cold:{readyMs:1200,checks:{coldLoad:null}},downloadMbps:50,latencyMs:20,
    run:{source:'benchmark',automated:true,profile:'desktop',rendering:'WebGL',checks:{allFive:true},
      cleared:ids,perRide,buffers:['2400 × 1476'],boarding:{samples:2},ride:{samples:2},
      transferBytes:0,encodedBytes:1500000}};
  const r=desktopResult(data);
  assert.equal(r.coldVerified,false);
  assert.throws(()=>desktopResult({...data,run:{...data.run,perRide:Array(5).fill(perRide[0])}}));
  const textures={textureCount:3,textureBytes:8000,textures:{readyMs:420,failed:0}};
  const current={...data,cold:{...data.cold,...textures,encodedBytes:2000},
    run:{...data.run,...textures,textureTransferBytes:0,previewHits:12,
      actions:[{control:'guidePoint',ms:35},{control:'guidePoint',ms:22}],
      perRide:perRide.map((l,i)=>({...l,previewed:i!==1,slowFrames:i?[]:[{phase:'boarding',transition:.12,ms:82,elapsedMs:540}]}))}};
  const summary=desktopResult(current);
  assert.equal(summary.coldBodyBytes,10000);assert.equal(summary.prepared,4);
  assert.equal(summary.groups.guidePoint.p50,22);assert.equal(summary.groups.guidePoint.p95,35);
  assert.deepEqual(summary.slow,[{id:'link',phase:'boarding',progress:.12,ms:82,at:540}]);
  assert.throws(()=>desktopResult({...current,run:{...current.run,textureTransferBytes:9}}));
  assert.throws(()=>desktopResult({...data,run:{...data.run,rendering:'simulated'}}));
  assert.throws(()=>desktopResult({...data,run:{...data.run,interruptions:1}}));
  assert.throws(()=>desktopResult({...data,run:{...data.run,transferBytes:789}}));
  assert.throws(()=>desktopResult({...data,run:{...data.run,reducedMotion:true}}))
})

test('editor updates preserve fixed site gates and replace edited rails',()=>{
  const g=challenge('pass'),nodes=initialRoute(g),mini=createCourseScene(false,{},g.id);
  const gates=()=>{
    const result=[];
    mini.scene.traverse(o=>{if(o.geometry?.isTorusGeometry||o.geometry?.type==='TorusGeometry')result.push(o)});
    return result
  };
  try{
    mini.refresh(layout(nodes),g);
    const previous=gates(),rail=mini.rails.children[0];
    assert.ok(previous.length>=2);
    nodes[2].y+=5;mini.refresh(layout(nodes),g);
    assert.notEqual(mini.rails.children[0],rail);
    assert.deepEqual(gates().map(m=>m.uuid),previous.map(m=>m.uuid));
    mini.sun.shadow.needsUpdate=false;
    mini.showGhost(null);
    assert.equal(mini.sun.shadow.needsUpdate,false)
  }finally{mini.dispose()}
});

test('station panels follow arbitrary edits without releasing and relinking the materials',()=>{
  const g=challenge('pass'),nodes=initialRoute(g);
  const assets={alps:new T.Texture(),rock:new T.Texture(),spruce:new T.Texture()};
  const panels=s=>s.rails.children.filter(o=>o.name==='Station envelope');
  for(const real of [false,true]){
    const scene=createCourseScene(real,assets,g.id),direct=createCourseScene(real,assets,g.id);
    let disposed=0;
    scene.refresh(layout(nodes),g);
    const original=panels(scene);
    assert.equal(original.length,3);
    for(const obj of original){
      obj.material.addEventListener('dispose',()=>disposed++);
      obj.geometry.computeBoundingSphere()
    }
    const change=structuredClone(nodes);
    change[1].y-=10;change.at(-1).x+=7;
    const oldPosition=original[0].geometry.attributes.position.array.slice();
    try{
      scene.refresh(layout(change),g);direct.refresh(layout(change),g);
      assert.equal(disposed,0);
      assert.notDeepEqual(original[0].geometry.attributes.position.array,oldPosition);
      for(const [i,obj] of panels(scene).entries()){
        assert.equal(obj,original[i]);
        const geo=obj.geometry,ref=panels(direct)[i].geometry;
        for(const attr of ['position','normal','uv'])assert.deepEqual(geo.attributes[attr].array,ref.attributes[attr].array);
        assert.deepEqual(geo.index.array,ref.index.array);
        assert.equal(geo.boundingSphere,null)
      }
    }finally{scene.dispose();direct.dispose()}
    assert.equal(disposed,original.length)
  }
});

test('benchmark separates editor waits and frame work without excluding background stalls or startup builds',()=>{
  const m=measurements('benchmark');
  m.rebuild(15,false,'link',10);m.drawn(152);m.editorFrame(152);
  m.editorFrame(341);m.action(343,'guidePoint');m.rebuild(6,true,'link',.5);
  m.editorFrame(360);m.drawn(365,360);m.editorFrame(null);
  m.editorFrame(18700);m.editorFrame(18716);
  const report=m.report();
  assert.equal(report.editor.samples,3);assert.equal(report.editor.max,189);assert.equal(report.editor.over50ms,1);
  assert.equal(report.rebuildMs.p95,15);assert.equal(report.builds[0].control,'initial');
  assert.equal(report.builds[1].geometryMs,5.5);
  assert.deepEqual(report.actions[0],{control:'guidePoint',at:343,ms:22,beforeFrameMs:17,frameWorkMs:5});
  const player=measurements('play');player.editorFrame(1);player.editorFrame(300);
  assert.equal(player.report().editor.samples,0)
})

test('suggested rails stay invisible until accepted and match a fresh build for every point',()=>{
  let edits=0;
  for(const id of ['link','pass','narrows','divide']){
    const goal=challenge(id),nodes=initialRoute(goal);
    const a=createCourseScene(false,{},id),b=createCourseScene(false,{},id);
    try{
      const initial=layout(nodes);initial.openSegment=goal.site.start;
      a.refresh(initial,goal);b.refresh(initial,goal);
      for(const [i,p] of goal.site.guide.entries()){
        const selected=goal.site.start+1+i;
        nodes.splice(selected,0,node(p));
        const track=layout(nodes),run=simulate(track,goal);
        const gap=run.valid?undefined:selected;
        const current=a.rails.children.map(o=>o.uuid);
        assert.equal(a.prepareRails(track,gap),true);
        assert.equal(a.prepareRails(track,gap),false);
        assert.deepEqual(a.rails.children.map(o=>o.uuid),current);
        if(gap!=null)track.openSegment=gap;
        assert.equal(a.refresh(track,goal),true);
        assert.equal(b.refresh(track,goal),false);
        assert.equal(a.rails.children.length,b.rails.children.length);
        for(const [j,obj] of a.rails.children.entries()){
          const ref=b.rails.children[j];
          assert.deepEqual(obj.geometry.index?.array,ref.geometry.index?.array);
          for(const k of ['position','normal','uv'])assert.deepEqual(obj.geometry.attributes[k]?.array,ref.geometry.attributes[k]?.array);
          assert.deepEqual(obj.instanceMatrix?.array,ref.instanceMatrix?.array);
          assert.deepEqual(obj.instanceColor?.array,ref.instanceColor?.array)
        }
        edits++
      }
    }finally{a.dispose();b.dispose()}
  }
  assert.equal(edits,12)
});

test('a different route, changed gap or force overlay discards prepared geometry',()=>{
  const goal=challenge('link'),nodes=initialRoute(goal),scene=createCourseScene(false,{},goal.id);
  nodes.splice(4,0,...goal.site.guide.map(node));
  const suggested=layout(nodes);
  try{
    scene.prepareRails(suggested);
    nodes[4].y+=10;
    assert.equal(scene.refresh(layout(nodes),goal),false);
    scene.prepareRails(suggested,4);
    assert.equal(scene.refresh(suggested,goal),false);
    scene.prepareRails(suggested);
    assert.equal(scene.refresh(suggested,goal,simulate(suggested,goal).profile),false);
    assert.ok(scene.rails.children[0].geometry.attributes.color);
    scene.prepareRails(suggested)
  }finally{scene.dispose()}
});

test('editor stalls identify overlapping preparation without counting the ride gap',()=>{
  const m=measurements('benchmark');
  m.editorFrame(20,'link');m.background('landscape',25,62,'link');
  m.background('offscreen draw',66,87,'link');m.editorFrame(94,'link');
  m.editorFrame(null);m.editorFrame(20000,'rise');m.editorFrame(20051,'rise');
  const r=m.report();
  assert.equal(r.editor.samples,2);assert.equal(r.editor.over50ms,2);
  assert.deepEqual(r.editorStalls[0].tasks.map(t=>t.ms),[37,21]);
  assert.deepEqual(r.editorStalls[1].tasks,[]);
  const valid={...r,profile:'desktop',rendering:'WebGL',cleared:[1,2,3,4,5],perRide:Array(5).fill({})};
  assert.equal(assess(valid).editorNoStalls,false);
  assert.equal(assess({...valid,editor:undefined}).editorNoStalls,null)
});
