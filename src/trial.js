import {assess} from './metrics.js';
export function saveReport(report){
  const link=document.createElement('a');
  link.href=URL.createObjectURL(new Blob([JSON.stringify(report,null,2)],{type:'application/json'}));
  link.download='G-Force-'+report.source+'.json';link.click();setTimeout(()=>URL.revokeObjectURL(link.href),4000)
}
export function observeInputs(metrics){
  const input=e=>{
    if(!e.isTrusted)return;
    const t=performance.now();
    metrics.action(e.timeStamp>0&&e.timeStamp<=t?e.timeStamp:t)
  };
  for(const name of ['pointerup','keydown','input'])addEventListener(name,input,true);
  for(const name of ['error','unhandledrejection','webglcontextlost'])addEventListener(name,()=>metrics.m.errors++,true);
  document.addEventListener('visibilitychange',()=>{if(document.hidden)metrics.m.interruptions++});
  if(typeof PerformanceObserver!=='undefined'&&PerformanceObserver.supportedEntryTypes?.includes('event')){
    new PerformanceObserver(list=>{
      for(const entry of list.getEntries())metrics.event(entry.interactionId,entry.duration)
    }).observe({type:'event',buffered:true,durationThreshold:16})
  }
}
// A streaming HTML document can run the game before responseEnd. The
// desktop driver reads these fields again after load without moving readyMs.
export function navigationTiming(){
  const nav=performance.getEntriesByType?.('navigation')?.[0];
  const textures=(performance.getEntriesByType?.('resource')||[]).filter(r=>r.name.startsWith(location.origin+'/textures/'));
  const textureCount=textures.length;
  const textureTransferBytes=textures.reduce((s,t)=>s+t.transferSize,0);
  const textureBytes=textures.reduce((s,t)=>s+t.encodedBodySize,0);
  return {textureCount,textureTransferBytes,textureBytes,
    transferBytes:nav?.transferSize??null,encodedBytes:nav?.encodedBodySize??null,
    serverResponseMs:nav?Math.round(nav.responseEnd*100)/100:null,loadType:nav?.type??null}
}
export function reportFor(metrics,render){
  const r=metrics.report();
  const gl=render.getContext?.();
  const debug=gl?.getExtension('WEBGL_debug_renderer_info');
  const gpu=debug?gl.getParameter(debug.UNMASKED_RENDERER_WEBGL):null;
  return {...r,rendering:!gl?'simulated':/software|swiftshader|llvmpipe/i.test(gpu||'')?'software':'WebGL',
    viewport:[innerWidth,innerHeight],dpr:devicePixelRatio,protocol:location.protocol,
    ...navigationTiming(),reducedMotion:matchMedia('(prefers-reduced-motion: reduce)').matches}
}

// The benchmark uses the real buttons, slider, animation clock and scoring.
// It has a separate empty profile. It cannot post scores or touch game saves.
export function guidedRun({metrics,profile,render,pop,$}){
  let due=0,steps=0,done=false;
  const wait=ms=>{due=performance.now()+ms};
  function result(error){
    done=true;
    const r=reportFor(metrics,render);
    r.profile=profile;r.automated=true;r.error=error||null;
    r.checks=assess(r);window.gforceBenchmark=r;

    const valid=r.rendering==='WebGL'&&!r.interruptions&&!error&&!r.errors;
    const status=!valid?'Review needed':r.checks.fps&&r.checks.editorNoStalls&&r.checks.boarding&&r.checks.rideP99&&r.checks.rideNoStalls&&r.checks.worstLevelFps?'Frame targets met':'Below frame targets';
    const row=(name,value)=>'<div class="row"><span>'+name+'</span><b>'+value+'</b></div>';
    pop('<div class="kicker">Benchmark · '+profile+'</div><h1>'+status+'</h1>'+
      (error?'<p>'+error+'</p>':'')+
      row('Guided levels',r.cleared.length+' / 5')+row('First interactive frame',r.readyMs+' ms')+
      row('Rebuild · p95',r.rebuildMs.p95+' ms')+row('Action to draw · p95',r.inputToDrawMs.p95+' ms')+
      row('Ride cadence', (r.ride.fps??'—')+' fps')+row('Boarding stalls over 50 ms',r.boarding.over50ms??'—')+
      row('Ride · p99', (r.ride.p99??'—')+' ms')+row('Ride stalls over 50 ms',r.ride.over50ms??'—')+
      row('Editor stalls over 50 ms',r.editor.over50ms??'—')+row('Rendering',r.rendering)+
      '<small>Scripted run. FPS uses animation callbacks. The report includes actual buffer sizes and interruptions. Repeat on the target device.</small>'+
      '<div class="flex"><button id="saveTrial" class="primary">Save results</button><button id="leaveTrial">Play game</button></div>');
    $('saveTrial').onclick=()=>saveReport(r);
    $('leaveTrial').onclick=()=>{location.hash='';location.reload()}
  }
  return (mode,level)=>{
    if(done||document.hidden||performance.now()<due)return;
    if(!steps){
      const initial=reportFor(metrics,render);
      initial.profile=profile;initial.checks=assess(initial);window.gforceReady=initial;
      steps++;wait(700);return
    }
    if(mode!=='build')return;
    if(++steps>60){result('Could not complete the next step.');return}
    const click=id=>{metrics.action(performance.now(),id);$(id).click();wait(300)};
    if($('modal').open&&$('nextCourse')){
      if(metrics.m.cleared.length===5)result();
      else click('nextCourse');
    }else if(!$('keepDraw').disabled)click('keepDraw');
    else if(!$('guidePoint').hidden)click('guidePoint');
    else if(level===2){
      metrics.action(performance.now(),'drawHeight');
      const bar=$('drawHeight');
      bar.value=24;bar.dispatchEvent(new Event('input'));bar.dispatchEvent(new Event('change'));wait(300)
    }else if(!$('hint').hidden&&$('hint').getAttribute('aria-pressed')!=='true')click('hint');
    else result('The suggested route did not qualify.')
  }
}
export function studyPanel({metrics,render,pop,$,returned}){
  const fields={unassisted:'Understood without instructions',surprised:'Spontaneous surprise during boarding',
    rankAttempt:'Tried to improve a rank',shared:'Actually shared the ride',recommend:'Would recommend to a friend',returned:'Returned within 24 hours'};
  const report=reportFor(metrics,render);
  pop('<div class="kicker">Observer · local only</div><h1>Play test</h1><p>Record only what you observed or what the player told you. Leave unknown outcomes blank.</p>'+
    Object.entries(fields).map(([k,label])=>'<label class="row">'+label+'<select id="obs-'+k+'"><option value="">—</option><option value="yes">Yes</option><option value="no">No</option></select></label>').join('')+
    '<div class="flex"><button id="saveTrial" class="primary">Save session</button></div>');
  if(returned)$('obs-returned').value='yes';
  $('saveTrial').onclick=()=>{
    const observations={};
    for(const k of Object.keys(fields)){
      const answer=$('obs-'+k).value;
      observations[k]=answer?answer==='yes':null
    }
    saveReport({...report,observations,crashed:false})
  }
}
