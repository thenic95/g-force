// One prediction per destination. Neither the active editor nor the current
// ride owns these objects until the player actually changes courses.
import {node,initialRoute,layout,simulate,sameRoute,survey} from './engine.js';
import {createCourseScene} from './scene.js';

export const raiseLimits={min:10,max:34};

export function drawingStart(goal){
  const nodes=initialRoute(goal);
  if(goal.site.lesson==='raise'){
    const {guide:[[x,,z]],height,start}=goal.site;
    nodes.splice(start+1,0,node([x,height,z]))
  }
  return nodes
}

// Bundle the terrain contacts for each untouched starting layout. The
// proximity score needs only the stretches below seven metres, so store
// ranges instead of a float for every sample along the track.
export function bakeOpeningTerrain(goal){
  const t=layout(drawingStart(goal)),clearances=new Float32Array(t.count);
  const ground=survey(t,goal,clearances),near=[];
  for(let i=0;i<t.count;i++){
    if(clearances[i]>=7)continue;
    const start=i;
    while(i+1<t.count&&clearances[i+1]<7)i++;
    near.push([start,i+1])
  }
  return {nodes:t.nodes,count:t.count,ground,near}
}

// Keep the work separable so a frame can run between steps. A partial
// prediction can still supply the terrain if the player is already there.
export function prepareOpening(goal,data){
  const state={id:goal.id,model:null,ready:false};
  let track,run;
  state.tasks=[
    ['next landscape',()=>{
      data.preview.rideHeights=data.heights;
      state.model=createCourseScene(false,{},goal.id,data.preview)
    }],
    ['next spline',()=>{track=layout(drawingStart(goal))}],
    ['next simulation',()=>{
      run=simulate(track,goal);
      if(!run.valid&&goal.site.lesson!=='raise')track.openSegment=goal.site.start
    }],
    ['next rails',()=>state.model.prepareRails(track,track.openSegment)],
    ['next editor',()=>{
      state.model.refresh(track,goal);
      state.track=track;state.run=run;state.ready=true
    }]
  ];
  return state
}

export function matchesOpening(state,goal,nodes,selected,drawing,heat){
  return !!(state?.ready&&state.id===goal.id&&drawing&&!heat&&
    selected===goal.site.start+(goal.site.lesson==='raise'?1:0)&&sameRoute(state.track.nodes,nodes))
}

// Only the introductory slider has a finite set of possible edits. Keep
// detached meshes, never a set of full simulations or precomputed scores.
export function heightTasks(goal,state){
  if(goal.site.lesson!=='raise')return [];
  const tasks=[];
  for(let h=raiseLimits.min;h<=raiseLimits.max;h++){
    if(h===goal.site.height)continue;
    tasks.push(['height rails',()=>{
      const nodes=drawingStart(goal);
      nodes[goal.site.start+1].y=h;
      state.model.prepareHeight(layout(nodes))
    }])
  }
  return tasks
}
