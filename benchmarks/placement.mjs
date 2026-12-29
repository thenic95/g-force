// Guided placement comparison. Both paths reuse the exact same evaluated
// spline. Separate extra idle work from the time to apply a confirmed edit.
import {strict as assert} from 'node:assert';
import {writeFileSync} from 'node:fs';
import {challenge,challenges,initialRoute,layout,node,simulate} from '../src/engine.js';
import {createCourseScene} from '../src/scene.js';
import {series} from '../src/metrics.js';

const direct=[],staged=[],prep=[],total=[],levels=[];
for(const [id] of challenges){
  const goal=challenge(id),site=goal.site;
  if(site.lesson==='raise')continue;
  const nodes=initialRoute(goal),at=site.start+1;
  const route=()=>{
    const track=layout(nodes),r=simulate(track,goal);
    if(!r.valid)track.openSegment=at-1+nodes.length-initial;
    return track
  };
  const initial=nodes.length,tracks=[route()];
  for(const [i,p] of site.guide.entries()){
    nodes.splice(at+i,0,node(p));tracks.push(route())
  }
  const scenes=[0,1].map(()=>createCourseScene(false,{},id));
  const result={id,edits:site.guide.length};
  const measure=(flag,t,record)=>{
    const scene=scenes[flag],start=performance.now();
    if(flag)scene.prepareRails(t,t.openSegment);
    const commit=performance.now(),used=scene.refresh(t,goal);
    const end=performance.now();
    assert.equal(used,!!flag);
    if(!record)return;
    if(flag){prep.push(commit-start);staged.push(end-commit);total.push(end-start)}
    else direct.push(end-commit)
  };
  const from=direct.length;
  for(let i=0;i<24;i++){
    for(const s of scenes)s.refresh(tracks[0],goal);
    for(const t of tracks.slice(1)){
      for(const path of [i%2,1-i%2])measure(path,t,i>=4);
    }
  }
  for(const s of scenes)s.dispose();
  levels.push({...result,direct:series(direct.slice(from)),staged:series(staged.slice(from))})
}
assert.equal(staged.length,240);
const results={type:'Node, 20 measured pairs per suggested point following four warmups',
  direct:series(direct),staged:series(staged),idle:series(prep),combined:series(total),levels};
console.log(JSON.stringify(results,null,2));
if(process.argv[2])writeFileSync(process.argv[2],JSON.stringify(results,null,2)+'\n')
