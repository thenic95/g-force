// CPU only. Compare the same 24 slider positions with and without prepared
// rails. Include the price of speculation separately, even for unused heights.
import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
import {challenge,layout,simulate} from '../src/engine.js';
import {createCourseScene} from '../src/scene.js';
import {drawingStart,heightTasks,raiseLimits} from '../src/opening.js';
import {series,round} from '../src/metrics.js';

const goal=challenge('rise'),index=goal.site.start+1;
const manual=[],prepared=[],work=[],rounds=[];
const heights=[];
for(let y=raiseLimits.min;y<=raiseLimits.max;y++)if(y!==goal.site.height)heights.push(y);
for(let roundIndex=0;roundIndex<=5;roundIndex++){
  const nodes=drawingStart(goal);
  const a=createCourseScene(false,{},goal.id),b=createCourseScene(false,{},goal.id);
  try{
    for(const m of [a,b])m.refresh(layout(nodes),goal);
    const jobs=heightTasks(goal,{model:b});
    const costs=jobs.map(([,prepare])=>{
      const start=performance.now();
      prepare();
      return performance.now()-start
    });
    if(roundIndex){
      work.push(...costs);
      rounds.push(round(costs.reduce((x,y)=>x+y,0)))
    }
    for(const [i,y] of heights.entries()){
      nodes[index].y=y;
      let previous;
      for(const m of (i+roundIndex)%2?[a,b]:[b,a]){
        const start=performance.now(),t=layout(nodes),r=simulate(t,goal);
        const reused=m.refresh(t,goal);
        const duration=performance.now()-start;
        if(roundIndex)(m===a?manual:prepared).push(duration);
        assert.equal(reused,m===b);
        const check=[r.score,r.valid,r.ground.min,t.cost,t.count];
        previous??=check;
        assert.deepEqual(check,previous)
      }
    }
  }finally{a.dispose();b.dispose()}
}
const result={type:'Node CPU. One warmup and five rounds over all changed slider positions, alternating pair order.',
  directMs:series(manual),preparedMs:series(prepared),oneIdleTaskMs:series(work),allIdleTasksMs:rounds};
console.log(JSON.stringify(result,null,2));
if(process.argv[2])writeFileSync(process.argv[2],JSON.stringify(result,null,2)+'\n');
