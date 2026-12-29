// Report time in milliseconds. Use unmodified frame timestamps, not the
// clamped simulation delta. Missing data must never look like a pass.
export const round=n=>Number.isFinite(n)?Math.round(n*100)/100:null;
export function series(a){
  const n=a.length;
  if(!n)return {samples:0,p50:null,p95:null,p99:null,max:null};
  const b=a.slice().sort((x,y)=>x-y);
  return {samples:n,p50:round(b[Math.ceil(.50*n)-1]),p95:round(b[Math.ceil(.95*n)-1]),p99:round(b[Math.ceil(.99*n)-1]),max:round(b[n-1])}
}
export function frames(a){
  return {...series(a),fps:a.length?round(1000*a.length/a.reduce((s,n)=>s+n,0)):null,
    over50ms:a.length?a.filter(x=>x>50).length:null}
}
export function capRatio(width,height,dpr,desktop){
  return Math.min(dpr,Math.sqrt((desktop?3840*2160:2950000)/(width*height)),3840/Math.max(width,height))
}
export function measurements(source){
  const m={source,previewHits:0,readyMs:null,firstActionMs:null,firstRideMs:null,firstWinMs:null,allFiveMs:null,
    started:[],cleared:[],replay:false,revised:false,copied:false,usedHelp:false,errors:0,interruptions:0};
  const actions=[],previews=[],warmups=[],rebuild=[],boarding=[],ride=[],response=[],events=new Map(),resolutions=new Set(),perRide=[];
  const builds=[],editor=[],background=[],editorStalls=[];
  let active=null,pending=null,lastEditor=null;
  function action(time,control){
    m.firstActionMs??=round(time);
    pending??={time,control}
  }
  function finish(now,won){
    if(!active)return;
    const {id,level,start,setup,editCount,player}=active;
    if(player&&won){
      if(!m.cleared.includes(id))m.cleared.push(id);
      if(level===1)m.firstWinMs??=round(now);
      if(m.cleared.length===5)m.allFiveMs??=round(now)
    }
    perRide.push({id,previewed:active.previewed,startMs:round(start),setupMs:round(setup),endMs:round(now),player,won,editCount,
      slowFrames:active.slowFrames,boarding:frames(active.boarding),ride:frames(active.ride)});
    active=null
  }
  function start(id,level,start,now,editCount,player,zoom,previewed=null){
    if(player){
      m.firstRideMs??=round(now);
      m.started.push(id);
      if(m.cleared.includes(id)){
        m.replay=true;
        const previous=perRide.find(r=>r.id===id&&r.player&&r.won);
        if(previous&&editCount>previous.editCount)m.revised=true
      }
    }
    active={id,level,start,previewed,setup:now-start,editCount,player,boarding:[],ride:[],last:start,zoom,slowFrames:[]}
  }
  function tick(now,mode,paused,dim,transition=0){
    if(active){
      if(paused){active.last=null;return}
      if(active.last!=null&&now>active.last){
        const dt=now-active.last,phase=active.zoom?'boarding':'ride';
        active[phase].push(dt);(active.zoom?boarding:ride).push(dt);
        if(dt>50&&active.slowFrames.length<40){
          active.slowFrames.push({phase,elapsedMs:round(now-active.start),ms:round(dt),
            transition:active.zoom?round(transition):null})
        }
        resolutions.add(dim)
      }
      active.last=now;active.zoom=mode==='zoom'
    }
  }
  return {m,action,start,finish,tick,
    rebuild:(t,reused,id,simulation,staged=false,preparedOpening=false,preparedHeight=false)=>{
      rebuild.push(t);if(reused)m.previewHits++;
      if(source==='benchmark'&&Number.isFinite(simulation))builds.push({
        id,control:pending?.control??'initial',reused,staged,preparedOpening,preparedHeight,ms:round(t),
        simulationMs:round(simulation),geometryMs:round(t-simulation)
      })
    },
    // Include quiet intervals. A slow background draw can block a tap
    // even if the script happens to wait until the work has finished.
    background:(task,start,end,id)=>{
      if(source==='benchmark')background.push({id,task,at:round(start),ms:round(end-start)})
    },
    editorFrame:(now,id)=>{
      if(source!=='benchmark')return;
      if(now!=null&&lastEditor!=null&&now>lastEditor){
        const dt=now-lastEditor;
        editor.push(dt);
        if(dt>50&&editorStalls.length<40){
          const tasks=background.filter(x=>x.at>=round(lastEditor)&&x.at<round(now));
          editorStalls.push({id,at:round(lastEditor),ms:round(dt),tasks})
        }
      }
      lastEditor=now
    },
    warmup:t=>{if(source!=='play')warmups.push(t)},
    preview:t=>{if(source!=='play')previews.push(t)},
    event:(key,t)=>{if(key)events.set(key,Math.max(t,events.get(key)||0))},
    drawn:(t,frameStart)=>{
      m.readyMs??=round(t);
      if(pending!==null){
        const ms=t-pending.time;
        response.push(ms);
        if(source==='benchmark'&&pending.control){
          const sample={control:pending.control,at:round(pending.time),ms:round(ms)};
          if(frameStart>=pending.time&&frameStart<=t){
            sample.beforeFrameMs=round(frameStart-pending.time);
            sample.frameWorkMs=round(t-frameStart)
          }
          actions.push(sample)
        }
        pending=null
      }
    },
    report:()=>({...m,actions:actions.slice(),builds:builds.slice(),editor:frames(editor),editorStalls:editorStalls.slice(),background:background.slice(),warmupDrawMs:series(warmups),previewMs:series(previews),rebuildMs:series(rebuild),inputToDrawMs:series(response),eventTimingMs:series([...events.values()]),
      boarding:frames(boarding),ride:frames(ride),buffers:[...resolutions],perRide:[...perRide]})
  }
}

export function assess(r){
  const valid=r.rendering==='WebGL'&&!r.interruptions&&!r.error&&!r.errors;
  const rate=r.profile==='mobile'?60:120;
  const test=(when,pass)=>valid&&when?pass:null;
  const all=r.cleared.length===5&&r.perRide.length===5;
  const timed=all&&r.perRide.every(l=>l.ride?.samples>0);
  const target=r.profile==='mobile'?20:10;
  const textureOK=!r.textureCount||r.textureCount===3&&r.textures?.failed===0;
  const cacheOK=!r.textureCount||r.textureTransferBytes===0;
  return {
    allFive:all, fps:test(all&&r.ride.samples>0,r.ride.fps>=rate),
    editorNoStalls:test(all&&r.editor?.samples>0,r.editor?.over50ms===0),
    rideNoStalls:test(timed,r.ride.over50ms===0),
    rideP99:test(timed&&r.perRide.every(l=>l.ride.samples>=100&&Number.isFinite(l.ride.p99)),
      r.perRide.every(l=>l.ride?.p99<=target)),
    worstLevelFps:test(timed,r.perRide.every(l=>l.ride?.fps>=rate)),
    edit8ms:test(r.rebuildMs.samples>=15,r.rebuildMs.p95<8),
    action33ms:test(r.inputToDrawMs.samples>=20,r.inputToDrawMs.p95<33),
    boarding:test(all&&r.boarding.samples>0&&!r.reducedMotion,r.boarding.over50ms===0),
    rebuild:test(r.rebuildMs.samples>0,r.rebuildMs.p95<16),
    actionToDraw:test(r.inputToDrawMs.samples>0,r.inputToDrawMs.p95<50),
    coldLoad:test(r.protocol!=='file:'&&r.transferBytes>0&&r.encodedBytes>0,textureOK&&r.readyMs!=null&&r.readyMs<1500),
    warmLoad:test(r.protocol!=='file:'&&r.transferBytes===0&&r.encodedBytes>0,cacheOK&&textureOK&&r.readyMs!=null&&r.readyMs<300)
  }
}
