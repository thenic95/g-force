// Cost of installing the next model, from data ready through live track,
// excluding GPU submission. Alternate the order to reduce warm-cache bias.
import {strict as assert} from 'node:assert';
import {writeFileSync} from 'node:fs';
import {challenge,challenges,initialRoute,layout,node,simulate} from '../src/engine.js';
import {gridFor,landscapeFor} from '../src/landforms.js';
import {contours} from '../src/contours.js';
import {scatter,bake} from '../src/bake.js';
import {createCourseScene} from '../src/scene.js';
import {series,round} from '../src/metrics.js';

const results=[],staged=[],direct=[];
for(const [id] of challenges.slice(1)){
  const g=challenge(id),map=landscapeFor(id);
  const t=performance.now(),data=bake(id,false);
  const cached={...contours(map),...scatter(map,false),modelHeights:gridFor(map,'model').values.slice(),rideHeights:data.heights.slice()};
  const preparationMs=round(performance.now()-t);
  const timings=[[],[]];
  let reference;
  for(let i=0;i<6;i++)for(const p of [i%2,1-i%2]){
    // Reproduce entry to an unvisited site. The data used in the worker
    // case has separate storage, just as in an actual transferable reply.
    gridFor(map,'model').values.fill(NaN);
    gridFor(map,'ride').values.fill(NaN);
    const start=performance.now();
    const m=createCourseScene(false,{},id,p?cached:undefined);
    const n=initialRoute(g);
    if(g.site.lesson==='raise'){
      const [[x,,z]]=g.site.guide;
      n.splice(g.site.start+1,0,node([x,g.site.height,z]))
    }
    const route=layout(n),run=simulate(route,g);
    if(!g.site.lesson||g.site.lesson==='tap')route.openSegment=g.site.start;
    m.refresh(route,g);
    const duration=performance.now()-start;
    if(i>0)timings[p].push(duration);
    const shape={score:run.score,clearance:run.ground.min,count:m.scene.getObjectByName('Cut contours').geometry.attributes.position.count};
    reference??=shape;assert.deepEqual(shape,reference);
    m.dispose()
  }
  direct.push(...timings[0]);staged.push(...timings[1]);
  results.push({id,preparationMs,direct:series(timings[0]),staged:series(timings[1])})
}
const report={type:'Node CPU only, one warmup and five pairs per transition',direct:series(direct),staged:series(staged),levels:results};
console.log(JSON.stringify(report,null,2));
if(process.argv[2])writeFileSync(process.argv[2],JSON.stringify(report,null,2)+'\n');
