// Only aggregate timings belong in the portable comparison. No profile,
// graphics identifiers, browser versions, participant records or saved tracks.
export function desktopResult(data){
  const {cold,run,errors}=data;
  const ids=['link','rise','pass','narrows','divide'];
  if(!run?.automated||run.source!=='benchmark'||run.profile!=='desktop'||run.rendering!=='WebGL'||
      run.interruptions||run.errors||run.error||errors?.length||run.cleared?.length!==5||
      !run.checks?.allFive||run.perRide?.length!==5||!Array.isArray(run.buffers)||!run.ride?.samples||!run.boarding?.samples||run.reducedMotion||
      ids.some((id,i)=>run.cleared[i]!==id||run.perRide[i]?.id!==id||!run.perRide[i].won||!run.perRide[i].ride?.samples||!run.perRide[i].boarding?.samples)){
    throw Error('Choose a complete desktop Chrome benchmark with five rides, boarding enabled and no interruptions.')
  }
  const texturesOK=r=>r?.textureCount===3&&r.textures?.failed===0&&r.textureBytes>0;
  if(!cold||cold.errors||cold.interruptions||data.downloadMbps!==50||data.latencyMs!==20||run.transferBytes!==0||!(run.encodedBytes>0)||
      (run.textureCount!=null||cold.textureCount!=null)&&(!texturesOK(run)||!texturesOK(cold)||run.textureTransferBytes!==0)){
    throw Error('The comparison requires the 50 Mbps desktop test with a cached second visit.')
  }
  const groups={};
  for(const name of ['guidePoint','keepDraw','drawHeight','hint','nextCourse']){
    const values=(run.actions||[]).filter(a=>a.control===name&&Number.isFinite(a.ms)).map(a=>a.ms).sort((a,b)=>a-b);
    const samples=values.length,at=q=>values[Math.ceil(q*samples)-1];
    if(samples)groups[name]={samples,p50:at(.5),p95:at(.95),p99:at(.99),max:at(1)}
  }
  const slow=run.perRide.flatMap(l=>(l.slowFrames||[]).map(f=>({
    id:l.id,phase:f.phase,progress:f.transition,ms:f.ms,at:f.elapsedMs
  })));
  const summary={standaloneBytes:data.buildBytes??null,networkMbps:data.downloadMbps,coldMs:cold.readyMs,
    coldVerified:cold.checks?.coldLoad!=null,readyMs:run.readyMs,buffers:run.buffers,
    allFiveMs:run.allFiveMs,errors:run.errors,interruptions:run.interruptions,
    rebuild:run.rebuildMs,response:run.inputToDrawMs,boarding:run.boarding,ride:run.ride,
    levels:run.perRide.map(({id,boarding,ride})=>({id,boarding,ride}))}
  if(Number.isFinite(data.idleFps))summary.idleFps=data.idleFps;
  if(cold.textureCount===3&&cold.textures?.failed===0){
    summary.coldTextureMs=cold.textures.readyMs;
    summary.coldBodyBytes=cold.encodedBytes+cold.textureBytes
  }
  if(Object.keys(groups).length)summary.groups=groups;
  if(slow.length)summary.slow=slow;
  if(run.editor?.samples)summary.editor=run.editor;
  if(run.editorStalls?.length){
    summary.editorDelays=run.editorStalls.map(s=>({id:s.id,ms:s.ms,tasks:s.tasks.map(t=>({task:t.task,ms:t.ms}))}))
  }
  if(run.builds?.length&&run.builds.every(b=>typeof b.staged==='boolean')){
    summary.staged=run.builds.filter(b=>b.staged).length
  }
  if(run.builds?.length&&run.builds.every(b=>typeof b.preparedOpening==='boolean'&&typeof b.preparedHeight==='boolean')){
    summary.openings=run.builds.filter(b=>b.preparedOpening).length;
    summary.heights=run.builds.filter(b=>b.preparedHeight).length;
    const tasks=(run.background||[]).filter(s=>s.task==='height rails');
    summary.idleHeights=tasks.length;
    if(tasks.length&&tasks.every(t=>Number.isFinite(t.ms))){
      summary.heightPrepMs=Math.round(100*tasks.reduce((sum,t)=>sum+t.ms,0))/100;
      summary.heightTaskMaxMs=Math.max(...tasks.map(t=>t.ms))
    }
    const slider=run.builds.filter(b=>b.control==='drawHeight');
    if(slider.length===1&&Number.isFinite(slider[0].ms))summary.sliderRebuildMs=slider[0].ms
  }
  if(run.builds?.length){
    const worst=run.builds.reduce((x,y)=>x.ms>=y.ms?x:y);
    summary.worstBuild={id:worst.id,control:worst.control,ms:worst.ms,simulationMs:worst.simulationMs,geometryMs:worst.geometryMs}
  }
  if(run.actions?.length&&run.actions.every(a=>Number.isFinite(a.beforeFrameMs)&&Number.isFinite(a.frameWorkMs))){
    const worst=run.actions.reduce((x,y)=>x.ms>=y.ms?x:y);
    summary.worstAction={control:worst.control,beforeFrameMs:worst.beforeFrameMs,frameWorkMs:worst.frameWorkMs}
  }
  if(Number.isFinite(run.previewHits))summary.previewHits=run.previewHits;
  if(run.perRide.every(l=>typeof l.previewed==='boolean')){
    summary.prepared=run.perRide.filter(l=>l.previewed).length;
    summary.warmupDrawMs=run.warmupDrawMs
  }
  return summary
}
export function displayDesktop(saved,buildBytes,imported=null){
  const el=id=>document.getElementById(id);
  const target=el('comparison');
  const results=imported?[...saved,imported]:saved;
  const labels=saved.map((r,i)=>'Run '+(i+1));
  if(imported)labels.push('Imported');
  const first=results[0],next=results.at(-1),name=labels.at(-1);
  el('frame-chart').style.setProperty('--runs',results.length);
  const metrics=[
    ['Cold ready','< 1,500 ms',r=>r.coldVerified?r.coldMs:null,v=>v<1500],
    ['All textures ready','ms',r=>r.coldTextureMs],
    ['Cached ready','< 300 ms',r=>r.readyMs,v=>v<300],
    ['Blank tab','fps',r=>r.idleFps],
    ['Ride cadence','≥ 120 fps',r=>r.ride.fps,v=>v>=120],
    ['Ride frame · p95','ms',r=>r.ride.p95],
    ['Slowest level','≥ 120 fps',r=>Math.min(...r.levels.map(l=>l.ride.fps)),v=>v>=120],
    ['Worst level · p99','≤ 10 ms',r=>r.levels.every(l=>l.ride.samples>=100&&Number.isFinite(l.ride.p99))?Math.max(...r.levels.map(l=>l.ride.p99)):null,v=>v<=10],
    ['Ride frames > 50 ms','0',r=>r.ride.over50ms,v=>v===0],
    ['Longest ride frame','ms',r=>r.ride.max],
    ['Boarding · p95','ms',r=>r.boarding.p95],
    ['Boarding frames > 50 ms','0',r=>r.boarding.over50ms,v=>v===0],
    ['Longest boarding frame','≤ 50 ms',r=>r.boarding.max,v=>v<=50],
    ['Track rebuild · median','ms',r=>r.rebuild.p50],
    ['Track rebuild · p95','< 8 ms',r=>r.rebuild.samples>=15?r.rebuild.p95:null,v=>v<8],
    ['Action to draw · p95','< 33 ms',r=>r.response.samples>=20?r.response.p95:null,v=>v<33],
    ['Longest preview · submission time','ms',r=>r.warmupDrawMs?.max],
    ...(results.some(x=>x.editor?.samples)?[
      ['Editor frame · p95','ms',r=>r.editor?.p95],
      ['Longest editor frame','ms',r=>r.editor?.max],
      ['Editor frames > 50 ms','0',r=>r.editor?.over50ms,v=>v===0]
    ]:[]),
    ['Five guided levels','seconds',r=>Math.round(r.allFiveMs/10)/100]
  ];
  target.replaceChildren();
  const add=(parent,tag,text,kind='')=>{
    const node=document.createElement(tag);node.textContent=text;node.className=kind;parent.appendChild(node);return node
  };
  const top=add(target,'tr','');
  for(const title of ['Measurement',...labels,'Target / unit'])add(top,'th',title);
  const legend=el('frame-legend');legend.replaceChildren();
  for(const title of ['Level',...labels])add(legend,'span',title);
  for(const [name,goal,field,test] of metrics){
    const row=add(target,'tr','');
    add(row,'td',name);
    for(const result of results){
      const value=result?field(result):undefined;
      const style=Number.isFinite(value)&&test?(test(value)?'good':'slower'):'';
      add(row,'td',value===null?'Unverified':Number.isFinite(value)?String(value):'—',style)
    }
    add(row,'td',goal)
  }
  const lines=el('frame-list');
  lines.replaceChildren();
  for(const [i,name] of ['First Link','Rock Hop','Split Ridge','The Narrows','High Divide'].entries()){
    const item=add(lines,'div','', 'frame-row');
    add(item,'span',name);
    for(const run of results){
      const value=run?.levels[i]?.boarding?.max;
      const cell=add(item,'div','', 'delay');
      if(!Number.isFinite(value)){add(cell,'span','—');continue}
      const bar=add(cell,'i','',value>50?'late':'');
      bar.style.width=Math.min(100,100*value/first.boarding.max)+'%';
      add(cell,'span',value+' ms')
    }
  }
  // Keep the latest saved run and any imported result visible on phones.
  for(const block of [target,el('frame-chart')]){
    const scroll=block.parentElement;
    scroll.scrollLeft=scroll.scrollWidth
  }
  const details=el('diagnostics');details.replaceChildren();
  const notes=[];
  notes.push(name+' measured at '+next.buffers.join(', ')+'.');
  if(String(next.buffers)!==String(first.buffers))notes.push('Buffer sizes differ between runs.');
  if(next.standaloneBytes!==buildBytes)notes.push('This measurement predates the current build or used a different one.');
  if(next.idleFps&&next.levels.every(l=>l.ride.fps===next.idleFps)){
    notes.push('All five rides matched the blank tab at '+next.idleFps+' fps.')
  }
  const stalls=next.slow?.filter(f=>f.phase==='boarding');
  if(stalls?.length&&stalls.length===next.boarding.over50ms&&stalls.every(f=>Number.isFinite(f.progress)&&f.progress===stalls[0].progress)){
    notes.push('All '+stalls.length+' long boarding frames occurred at about '+Math.round(stalls[0].progress*100)+'% of the transition.')
  }
  if(Number.isFinite(next.coldTextureMs))notes.push('All three textures loaded by '+next.coldTextureMs+' ms on the cold visit.');
  if(Number.isFinite(next.prepared))notes.push('The game drew '+next.prepared+' of 5 finished tracks offscreen before boarding.');
  if(Number.isFinite(next.previewHits))notes.push('Edits reused '+next.previewHits+' previews.');
  if(Number.isFinite(next.staged))notes.push('Edits used '+next.staged+' prebuilt rail sections.');
  if(Number.isFinite(next.openings))notes.push('Level changes reused '+next.openings+' prepared editors. The slider used '+next.heights+' of '+next.idleHeights+' prepared height options.');
  if(next.editorDelays?.length){
    const worst=next.editorDelays.reduce((a,b)=>a.ms>b.ms?a:b);
    if(worst.tasks.length)notes.push('Work during the longest editor pause included '+worst.tasks.map(t=>t.task+' ('+t.ms+' ms)').join(', ')+'.')
  }
  const courseNames={link:'First Link',rise:'Rock Hop',pass:'Split Ridge',narrows:'The Narrows',divide:'High Divide'};
  const controls={guidePoint:'Place point',drawHeight:'Height slider',keepDraw:'Board',hint:'Hint',nextCourse:'Next level',initial:'Opening the editor'};
  if(next.worstBuild){
    const b=next.worstBuild;
    notes.push('The slowest rebuild on '+(courseNames[b.id]||b.id)+' ('+(controls[b.control]||b.control)+') took '+b.simulationMs+' ms for route evaluation and '+b.geometryMs+' ms for geometry.')
  }
  if(next.worstAction){
    const a=next.worstAction;
    notes.push('The slowest action ('+(controls[a.control]||a.control)+') spent '+a.beforeFrameMs+' ms before the next animation callback and '+a.frameWorkMs+' ms inside it.')
  }
  if(next.groups){
    const table=add(details,'table','');
    const header=add(table,'tr','');
    for(const field of [name+' · control','Samples','Median','Slowest'])add(header,'th',field);
    for(const [key,name] of Object.entries(controls)){
      const series=next.groups[key];if(!series)continue;
      const row=add(table,'tr','');
      for(const field of [name,series.samples,series.p50+' ms',series.max+' ms'])add(row,'td',field)
    }
  }
  el('device-caption').textContent=notes.join(' ')
}
