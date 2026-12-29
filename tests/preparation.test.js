import test from 'node:test';
import assert from 'node:assert/strict';
import {challenge,challenges,initialRoute,layout,simulate,node,routeGround,survey} from '../src/engine.js';
import {createCourseScene} from '../src/scene.js';
import {T} from '../src/mesh.js';
import {bakeOpeningTerrain,heightTasks,prepareOpening,matchesOpening,raiseLimits} from '../src/opening.js';
import {optics} from '../src/optics.js';
import {gridFor,landscapeFor} from '../src/landforms.js';
import {scatter,bake} from '../src/bake.js';
import {contours} from '../src/contours.js';

function fresh(goal){
  const n=initialRoute(goal);
  if(goal.site.lesson==='raise'){
    const [[x,,z]]=goal.site.guide;
    n.splice(goal.site.start+1,0,node([x,goal.site.height,z]))
  }
  return n
}
function compareRails(a,b){
  assert.equal(a.rails.children.length,b.rails.children.length);
  for(const [i,x] of a.rails.children.entries()){
    const y=b.rails.children[i];
    for(const key of ['position','normal','uv','color']){
      assert.deepEqual(x.geometry.attributes[key]?.array,y.geometry.attributes[key]?.array)
    }
    assert.deepEqual(x.geometry.index?.array,y.geometry.index?.array);
    assert.deepEqual(x.instanceMatrix?.array,y.instanceMatrix?.array);
    assert.deepEqual(x.instanceColor?.array,y.instanceColor?.array)
  }
}

test('bundled terrain contacts match every live sample and never apply to a changed track',()=>{
  for(const [id] of challenges){
    const goal=challenge(id),n=fresh(goal),t=layout(n);
    const cache=JSON.parse(JSON.stringify({[id]:bakeOpeningTerrain(goal)}));
    const heights=new Float32Array(t.count),live=survey(t,goal,heights);
    const result=routeGround(t,goal,cache);
    assert.deepEqual(result.ground,live);
    assert.deepEqual(result.near,Uint8Array.from(heights,h=>h<7?1:0));
    result.ground.zones[0].min=123;
    assert.deepEqual(routeGround(t,goal,cache).ground,live);
    n[1].bank+=1;
    const edited=layout(n);
    assert.equal(edited.count,t.count);
    assert.deepEqual(routeGround(edited,goal,cache),routeGround(edited,goal,null));
    cache[id].count++;
    assert.deepEqual(routeGround(t,goal,cache),routeGround(t,goal,null))
  }
});

test('each prepared opening matches an unvisited site and rejects partial, edited and unrelated layouts',()=>{
  for(const [id] of challenges.slice(1)){
    const goal=challenge(id),map=landscapeFor(id),n=fresh(goal);
    const data=bake(id,false);
    data.preview={...contours(map),...scatter(map,false),modelHeights:gridFor(map,'model').values.slice()};
    const p=prepareOpening(goal,data),reference=createCourseScene(false,{},id);
    const index=goal.site.start+Number(goal.site.lesson==='raise');
    try{
      while(p.tasks.length){
        assert.equal(matchesOpening(p,goal,n,index,true,false),false);
        p.tasks.shift()[1]()
      }
      assert.equal(matchesOpening(p,challenge(id),n,index,true,false),true);
      assert.equal(matchesOpening(p,goal,n,index,false,false),false);
      assert.equal(matchesOpening(p,goal,n,index,true,true),false);
      assert.equal(matchesOpening(p,challenge('link'),n,index,true,false),false);
      assert.equal(matchesOpening(p,goal,n,index+1,true,false),false);
      const t=layout(n),run=simulate(t,goal);
      if(!goal.site.lesson)t.openSegment=index;
      reference.refresh(t,goal);
      assert.deepEqual(p.run,run);
      compareRails(p.model,reference);
      n[index].bank+=1;
      assert.equal(matchesOpening(p,goal,n,index,true,false),false)
    }finally{p.model?.dispose();reference.dispose()}
  }
});

test('the slider accepts all 24 prepared height changes once, preserving exact rails and the live scene',()=>{
  const goal=challenge('rise'),n=fresh(goal),index=goal.site.start+1;
  const model=createCourseScene(false,{},goal.id),direct=createCourseScene(false,{},goal.id);
  try{
    model.refresh(layout(n),goal);
    const before=model.rails.children.map(o=>o.uuid);
    const tasks=heightTasks(goal,{model});
    assert.equal(tasks.length,24);
    for(const [,work] of tasks)work();
    assert.deepEqual(model.rails.children.map(o=>o.uuid),before);
    for(let y=raiseLimits.min;y<=raiseLimits.max;y++){
      n[index].y=y;
      const t=layout(n);
      assert.equal(model.refresh(t,goal),y!==goal.site.height);
      direct.refresh(layout(n),goal);
      compareRails(model,direct)
    }
    assert.equal(model.refresh(layout(n),goal),false);
    assert.equal(heightTasks(challenge('pass'),{model}).length,0)
  }finally{model.dispose();direct.dispose()}
});

test('an unfinished route, force overlay or different node cannot consume a prepared height',()=>{
  const goal=challenge('rise'),n=fresh(goal),i=goal.site.start+1;
  const model=createCourseScene(false,{},goal.id);
  try{
    n[i].y=19;
    model.prepareHeight(layout(n));
    const gap=layout(n);gap.openSegment=i;
    assert.equal(model.refresh(gap,goal),false);
    const hot=layout(n);
    assert.equal(model.refresh(hot,goal,simulate(hot,goal).profile),false);
    n[i+1].x+=1;
    assert.equal(model.refresh(layout(n),goal),false);
    n[i+1].x-=1;
    assert.equal(model.refresh(layout(n),goal),true)
  }finally{model.dispose()}
});

test('independent model, reflection and world submissions restore the renderer on cancellation and errors',()=>{
  const dest={},cam=new T.PerspectiveCamera(),calls=[];
  let target=dest,fail=false;
  const renderer={
    isWebGLRenderer:true,xr:{enabled:true},shadowMap:{autoUpdate:true},
    getRenderTarget:()=>target,setRenderTarget:t=>target=t,
    getDrawingBufferSize:s=>s.set(640,360),extensions:{has:()=>true},
    render(scene){
      assert.ok(target.isWebGLRenderTarget);
      if(scene===world.scene)water.onBeforeRender(renderer,scene,cam);
      if(fail)throw Error('draw failed');
      calls.push(scene)
    }
  };
  const water={visible:true,onBeforeRender:reflect};
  function reflect(){
    calls.push('reflect');water.visible=false;renderer.xr.enabled=false;
    renderer.shadowMap.autoUpdate=false;target={};
    if(fail)throw Error('reflection failed')
  }
  const world={surface:water,scene:new T.Scene(),prepareCamera(){},animate(){}};
  const mini={scene:new T.Scene()},film=optics(renderer);
  const steps=film.previewSteps(world,cam,mini);
  const restored=()=>{
    assert.equal(target,dest);assert.equal(water.onBeforeRender,reflect);assert.ok(water.visible);
    assert.ok(renderer.xr.enabled);assert.ok(renderer.shadowMap.autoUpdate)
  };
  for(const [,work] of steps){work();restored()}
  assert.deepEqual(calls.slice(0,3),[mini.scene,'reflect',world.scene]);
  assert.equal(calls.length,4);
  fail=true;
  assert.throws(steps[1][1],/reflection failed/);restored();
  assert.throws(steps[2][1],/draw failed/);restored()
});
