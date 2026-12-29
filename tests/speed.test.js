import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {handler,splitPage} from '../server.mjs';
import {challenge,challenges,initialRoute,layout,node,simulate} from '../src/engine.js';
import {createCourseScene,cameraPose,apply} from '../src/scene.js';
import {T} from '../src/mesh.js';
import {assess,frames,series} from '../src/metrics.js';

test('served editor decodes to the standalone game with three immutable lossless transfers',async()=>{
  const original=readFileSync('dist/index.html','utf8');
  const serve=handler(null,Buffer.from(original));
  async function get(url){
    const r={};
    await serve({url,method:'GET',headers:{'accept-encoding':'gzip'}},{
      writeHead:(code,headers)=>Object.assign(r,{code,headers}),end:body=>{r.body=body}
    });
    return r
  }
  const main=await get('/index.html');
  assert.equal(main.code,200);
  assert.ok(main.body.length<300000);
  let page=gunzipSync(main.body).toString();
  const urls=[...splitPage(original).textures.keys()];
  assert.equal(urls.length,3);
  assert.ok(!page.includes('data:image/webp'));
  for(const url of urls){
    assert.ok(page.includes(url));
    const r=await get(url);
    assert.equal(r.code,200);assert.equal(r.headers['content-type'],'image/webp');
    assert.match(r.headers['cache-control'],/immutable/);
    const key=['alps','rock','spruce'].find(name=>readFileSync('assets/'+name+'.webp').equals(r.body));
    assert.ok(key);
    page=page.replaceAll(url,'data:image/webp;base64,'+r.body.toString('base64'))
  }
  assert.equal(page,original);
  assert.deepEqual([...splitPage(original+'\n').textures.keys()],urls)
});

test('one rough level cannot be hidden by high mean fps on the other four',()=>{
  const sample=ms=>frames(Array(150).fill(ms));
  const perRide=challenges.map(([id])=>({id,ride:sample(7)}));
  const r={rendering:'WebGL',profile:'desktop',cleared:perRide.map(x=>x.id),perRide,
    ride:sample(8),boarding:sample(8),inputToDrawMs:series(Array(25).fill(32)),rebuildMs:series(Array(18).fill(6))};
  assert.equal(assess(r).rideP99,true);assert.equal(assess(r).worstLevelFps,true);
  r.perRide[2].ride=sample(11);
  const c=assess(r);
  assert.equal(c.fps,true);assert.equal(c.worstLevelFps,false);assert.equal(c.rideP99,false);
  r.perRide[1].ride=sample(7);r.perRide[1].ride.samples=89;
  assert.equal(assess(r).rideP99,null);
  assert.equal(assess({...r,rendering:'simulated'}).edit8ms,null);
  assert.equal(assess({...r,protocol:'http:',transferBytes:0,encodedBytes:200,textureCount:3,
    textureTransferBytes:100,textures:{failed:0},readyMs:20}).warmLoad,false)
});

test('a later spline evaluation cannot mutate an earlier course or its replay',()=>{
  const routes=challenges.map(([id])=>{
    const goal=challenge(id),n=initialRoute(goal);
    n.splice(goal.site.start+1,0,...goal.site.guide.map(node));
    const track=layout(n),run=simulate(track,goal);
    return {goal,track,run}
  });
  assert.deepEqual(routes.map(v=>v.run.score),[5481,5816,5273,5248,5221]);
  for(const {goal,track,run} of routes){
    assert.deepEqual(layout(track.nodes),track);
    assert.deepEqual(simulate(track,goal),run)
  }
});

// Test actual index streams submitted to each camera. Every triangle
// touching a visible vertex must survive. Full meshes must be restored
// for shadow draws and editor raycasts even after the camera jumps.
test('camera culling preserves every visible vertex and resets the complete shadow range',()=>{
  const goal=challenge('pass'),nodes=initialRoute(goal);
  nodes.splice(4,0,...goal.site.guide.map(node));
  const track=layout(nodes);
  const real=createCourseScene(true,{alps:new T.Texture(),rock:new T.Texture(),spruce:new T.Texture()},goal.id);
  try{
    real.refresh(track,goal);
    const objects=[real.scene.getObjectByName('Limestone basin'),...real.rails.children.slice(0,5)];
    const camera=new T.PerspectiveCamera(60,1.77,.05,3600),p=new T.Vector3(),vp=new T.Matrix4(),frustum=new T.Frustum();
    let drawn=0,all=0;
    for(let i=0;i<10;i++){
      camera.layers.toggle(1);
      apply(camera,cameraPose(track,i*track.length/10,'seat',camera.aspect,20));
      frustum.setFromProjectionMatrix(vp.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
      for(const obj of objects){
        const g=obj.geometry,pos=g.attributes.position,full=g.drawRange.count;
        assert.ok(Number.isFinite(full));
        obj.onBeforeRender(null,real.scene,camera,g);
        const {start,count}=g.drawRange;
        assert.ok(count<=full);
        const seen=new Uint8Array(pos.count);
        for(let k=start;k<start+count;k++)seen[g.index.array[k]]=1;
        for(let k=0;k<pos.count;k++){
          if(!seen[k]&&frustum.containsPoint(p.fromBufferAttribute(pos,k)))assert.fail('Visible vertex missing from '+obj.name)
        }
        drawn+=count;all+=full;
        obj.onAfterRender(null,real.scene,camera,g);
        assert.equal(g.drawRange.start,0);assert.equal(g.drawRange.count,full);
        g.index.clearUpdateRanges()
      }
    }
    assert.ok(drawn<all*.70)
  }finally{real.dispose()}
});

test('the transferred mountain has the original plane positions, faces and smoothed normals',async()=>{
  const {basinData}=await import('../src/basin.js');
  const {landscapeFor,grids}=await import('../src/landforms.js');
  const {w,d,nx,nz}=grids.ride;
  const data=basinData(landscapeFor('divide'));
  const reference=new T.PlaneGeometry(w,d,nx,nz).rotateX(-Math.PI/2);
  const pts=reference.attributes.position;
  for(let i=0;i<pts.count;i++)pts.setY(i,data.position[3*i+1]);
  reference.computeVertexNormals();
  assert.deepEqual(reference.index.array,data.faces);
  assert.deepEqual(reference.attributes.position.array,data.position);
  assert.deepEqual(reference.attributes.normal.array,data.normal);
  reference.dispose()
});
test('broad-phase span rejection agrees with exhaustive track overlap checks',()=>{
  const goal=challenge('pass'),nodes=initialRoute(goal);
  nodes.splice(4,0,...goal.site.guide.map(node));
  for(let i=0;i<25;i++){
    const n=structuredClone(nodes);
    n[4].x+=72*Math.cos(i*.64);n[4].z+=60*Math.sin(i*.89);
    if(i%4===0)n[4].type='loop';
    if(i===12)Object.assign(n[4],n[8]);
    const t=layout(n);
    let at;
    outer:for(let j=0;j<t.count;j+=2)for(let k=0;k<j;k+=2){
      if(Math.min(j-k,t.count-j+k)>10/t.ds&&t.frames[j].p.distanceToSquared(t.frames[k].p)<10.24){at=j;break outer}
    }
    const hit=simulate(t,goal).issues.find(x=>x.text==='Track overlap');
    assert.equal(hit?.index,at)
  }
})
