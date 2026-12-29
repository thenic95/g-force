import {capRatio,measurements} from './metrics.js';
import {guidedRun,observeInputs,reportFor,studyPanel} from './trial.js';
import {prepareLandscape} from './prep.js';
import {prepareOpening,matchesOpening,drawingStart,heightTasks,raiseLimits} from './opening.js';
import {sameRoute} from './engine.js';
import {V,tau,clamp,node,starter,initialRoute,challenge,challenges,normalize,modes,layout,simulate,sample,telemetry,encode,decode} from './engine.js';
import {T,moveTrain,up} from './mesh.js';
import {optics,revealAmount} from './optics.js';
import {apply,cameraPose,riderPose,editorPose,textureSet,createCourseScene,boardingPose,BOARD_SECONDS} from './scene.js';
import {leaderboard,verify,rivals} from './scores.js';
import {icon} from './icons.js';
import {RideSound} from './sounds.js';
import alps from '../assets/alps.webp';
import rock from '../assets/rock.webp';
import spruce from '../assets/spruce.webp';

const $=s=>document.getElementById(s),world=$('world'),ink=$('ink'),g=ink.getContext('2d'),modal=$('modal'),paper=$('paper');
const stat=(s,n)=>'<div class="row"><span>'+s+'</span><b>'+n+'</b></div>';
const fmt=n=>Math.round(n).toLocaleString('en-US');
const money=n=>'€'+fmt(n);
const fmtS=t=>Math.floor(t/60)+':'+String(Math.floor(t%60)).padStart(2,'0');
const el=(tag,c,txt)=>{const a=document.createElement(tag);a.className=c;a.textContent=txt;return a};
const clampNode=()=>{selected=clamp(selected,1,nodes.length-1)};
const launch=new URLSearchParams(location.hash.slice(1));
const profile=launch.get('bench'),bench=['desktop','mobile'].includes(profile),study=!bench&&launch.get('study')==='1';
const metrics=measurements(bench?'benchmark':study?'study':'play');
const prefix=study?'gf-study:':'gf1:';
let drive=null,preview=null;
let warmedTrack=null;
const saved=(key,def)=>{if(bench)return def;try{return JSON.parse(localStorage.getItem(prefix+key)??'null')??def}catch{return def}};
let tested=null,disk=true;
function keep(key,val){if(bench)return;try{localStorage.setItem(prefix+key,JSON.stringify(val))}catch{disk=false}}
const progress=saved('fiveBests',{});
const local=bench||study||location.protocol==='file:';
const firstVisit=study?saved('firstVisit',null):null;
if(study&&!firstVisit)keep('firstVisit',Date.now());
const returned=firstVisit&&Date.now()-firstVisit<=86400000&&Date.now()-firstVisit>1800000;
if(study||bench)observeInputs(metrics);
const survey=()=>studyPanel({metrics,render,pop,$,returned});
const sound=new RideSound(),undo=[],redo=[];
const cam=new T.PerspectiveCamera(17,1,.05,3600);
cam.layers.enable(1);
const urlHash=new URLSearchParams(location.hash.slice(1));
let shared=false,nodes=starter(),goal=challenge(saved('fiveActive','link')),player=saved('name','Rider');
try{
  if(urlHash.has('track')){nodes=decode(urlHash.get('track'));goal=challenge(urlHash.get('challenge'));shared=true}
  else nodes=storedLayout(goal)??initialRoute(goal);
}catch{nodes=storedLayout(goal)??initialRoute(goal)}
let render,film,mini,real,assets,selected=4,dirty=true,tool='track',track,run,view={},drag=null,ghost=null,compare=null,playing=null;
let width,height,dpi,toastTimer,heatOn=false,mode='build',lockHUD=false,camera='seat',paused=false,rate=1;
let time=0,last=0,rideTime=0,transition=0,hudAt=0,runs=0,edits=0;
let savedRuns=saved('scores',[]),remote=[],connected=false,points=[],stats=[];
let bestResult=0,sessionStart=performance.now(),firstEdit=null,firstRide=null,buildMS=0;
const reduceMotion=matchMedia('(prefers-reduced-motion: reduce)').matches;
const userRuns=()=>savedRuns.filter(e=>e.key===goal.key);
const leaders=()=>leaderboard([...userRuns(),...remote,...rivals(goal)]);
const serverUrl=()=>'/api/scores?id='+goal.id;
const issueText=()=>run.issues[0]?.text;
function show(msg,ms=3800){
  clearTimeout(toastTimer);$('toast').hidden=!msg;$('toast').textContent=msg;
  if(msg)toastTimer=setTimeout(()=>$('toast').hidden=true,ms)
}
function pop(content,side=false){
  if(!modal.open)modal.showModal();
  modal.className=side?'side':'';
  paper.innerHTML=content;modal.scrollTop=0;cancelDrag()
}
function dismiss(){modal.close();last=0;dirty=true}
$('close').onclick=dismiss;
modal.addEventListener('close',()=>{last=0;dirty=true});
modal.addEventListener('click',e=>{
  if(e.target===modal){const r=modal.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dismiss()}
});
let resolution=1,challengeFrame=0;
let job=null,prepared=null,materialsReady=false,upcoming=null,imagesReady,opening=null;
function idle(task){
  if(window.requestIdleCallback)requestIdleCallback(task,{timeout:1600});
  else setTimeout(task,65)
}
// Multiple idle callbacks can share one frame. Leave time for input and
// drawing between expensive first-use GPU submissions.
const nextIdle=task=>setTimeout(()=>idle(task),18);
const desktop=!matchMedia('(pointer:coarse)').matches;

function applyResolution(){
  render.setPixelRatio(capRatio(width,height,dpi,desktop)*resolution);
  render.setSize(width,height,false)
}
// Prefer full resolution. A long series of slow frames can lower the pixel
// count during a ride. Never resize a canvas while it is being recorded.
function pace(){
  if(stats.length-challengeFrame<72||recorder)return;
  challengeFrame=stats.length;
  const ordered=stats.slice(-72).sort((a,b)=>a-b);
  const target=desktop&&ordered[5]<10?1000/120:1000/60;
  const next=clamp(resolution+(ordered[36]>target*1.35?-.125:ordered[66]<target*1.08?.0625:0),.56,1);
  if(next!==resolution){resolution=next;applyResolution()}
}
function resize(){
  width=innerWidth;height=innerHeight;dpi=Math.min(devicePixelRatio||1,2);
  cam.aspect=width/height;
  ink.width=Math.round(width*dpi);ink.height=Math.round(height*dpi);
  g.setTransform(dpi,0,0,dpi,0,0);
  resolution=1;applyResolution();
  dirty=true
}
function remember(){
  if(!shared&&!drawing){keep(projectKey(goal),encode(nodes));keep('fiveActive',goal.id)}
}
// Keep at most one hover result. Coordinates must match at the exact
// precision used by the score verifier, including every element and bank.
function matchesPreview(normalized){
  return preview?.goal===goal&&sameRoute(preview.track.nodes,normalized)
}
function evaluate(){
  const start=performance.now();
  nodes=normalize(nodes);clampNode();
  const reused=matchesPreview(nodes);
  const ready=matchesOpening(opening,goal,nodes,selected,drawing,heatOn);
  if(ready){
    track=opening.track;run=opening.run
  }else if(reused){
    track=preview.track;run=preview.run
  }else{
    track=layout(nodes);run=simulate(track,goal)
  }
  preview=opening=null;
  if(drawing&&!(run.valid||goal.site?.lesson&&drawing.count))track.openSegment=selected;
  const simulation=bench?performance.now()-start:undefined;
  const staged=!ready&&mini.refresh(track,goal,heatOn?run.profile:null);
  const preparedHeight=staged&&goal.site?.lesson==='raise';
  buildMS=performance.now()-start;metrics.rebuild(buildMS,reused,goal.id,simulation,staged&&!preparedHeight,ready,preparedHeight);
  dirty=true;updateLabels();
  if(drawing&&run.valid&&real&&render.compileAsync){
    const candidate=track;
    const prebuild=()=>{
      if(mode!=='build'||!real||candidate!==track||requested||drag)return;
      if(dirty){setTimeout(prebuild,32);return}
      timedPreparation('ride rails',()=>real.refresh(candidate,goal));
      schedulePreview(real,candidate)
    };
    idle(prebuild)
  }
}
function updateLabels(){
  if(drawing)drawLabels();
  $('goal').textContent=(goal.level?goal.level+' / '+challenges.length+' · ':'')+goal.name+'  ›';
  $('objective').textContent=drawing?'Levels':goal.site?(run.ground.zones.length?'Terrain blocked':run.ground.min.toFixed(1)+' m clearance'):fmt(track.length)+' m  ·  Levels';
  $('budget').hidden=!!drawing&&goal.level<5&&track.cost<=goal.budget;
  const rem=goal.budget-track.cost;
  $('budget').textContent=rem===Infinity?money(track.cost):rem<0?money(-rem)+' over':money(rem)+' left';
  $('budget').classList.toggle('warn',rem<0);
  const status=$('status');
  status.textContent=issueText()?issueText()+'  ›':goal.id==='sandbox'?'Ride data  ›':fmt(run.score)+' pts  ·  '+run.maxG.toFixed(1)+' G';
  const blocked=run.ground?.zones.length;
  if(blocked)status.textContent=clearanceText(run.ground)+'  ›';
  $('test').classList.toggle('blocked',!!blocked);
  $('test').innerHTML=blocked?'Find obstacle':'<span class="play"></span>Test ride';
  status.className=issueText()?'warn':'good';
  $('undo').disabled=!undo.length;$('redo').disabled=!redo.length;$('redo').hidden=!redo.length;
  $('ghost').hidden=!ghost;$('ghost').className=compare?'on':'';
  $('ghost').textContent=compare?'Ghost on':'Ghost off';
}
function commit(before,rebuild=true){
  if(encode(nodes)!==encode(before)){
    undo.push(before);if(undo.length>75)undo.shift();redo.length=0;edits++;
    firstEdit??=(performance.now()-sessionStart)/1000;
  }
  if(rebuild)evaluate();else updateLabels();
  remember();dirty=true
}
function change(fn){
  if(mode!=='build')return;
  const before=structuredClone(nodes);
  fn();commit(before);controls()
}
function navigate(stack,back){
  if(mode!=='build'||!stack.length)return;
  back.push(nodes);nodes=stack.pop();evaluate();controls();remember()
}
$('undo').onclick=()=>navigate(undo,redo);$('redo').onclick=()=>navigate(redo,undo);
function drawingView(){
  const short=height<580&&width>height;
  return {yaw:-.111,elev:.91,zoom:short?1.26:1.04,z:short?54:width<670?72:31}
}
$('fit').onclick=()=>{view=drawing?drawingView():{};drawPoint=null;dirty=true};
function select(i,open=true){
  selected=i;clampNode();
  tool=nodes[selected].type;
  if(open)$('edit').hidden=false;
  controls();dirty=true
}
function controls(){
  const item=nodes[selected];
  if(!item)return;
  const active=tool==='bank'?'bank':item.type;
  for(const btn of $('dock').children)btn.classList.toggle('active',btn.id==='cmd-'+active);
  $('pointTitle').textContent='Point '+String(selected+1).padStart(2,'0')+' / '+String(nodes.length).padStart(2,'0');
  if($('edit').hidden)return;
  const target=$('nodeControl');
  target.replaceChildren();
  const select=document.createElement('select');select.setAttribute('aria-label','Element to next point');
  for(const [k,v] of Object.entries(modes)){
    const o=document.createElement('option');o.value=k;o.textContent=v;select.appendChild(o)
  }
  select.value=item.type;select.onchange=()=>applyElement(select.value);target.appendChild(select);
  function range(key,label,min,max,unit){
    const row=el('label','',null),text=el('div','line',''),out=el('output','',item[key]+unit);
    text.append(el('span','',label),out);
    const bar=document.createElement('input');Object.assign(bar,{type:'range',min,max,step:key==='bank'?1:.5,value:item[key]});
    bar.id='slide-'+key;bar.setAttribute('aria-label',label);
    let previous=null;
    bar.oninput=()=>{
      previous??=structuredClone(nodes);nodes[selected][key]=+bar.value;out.textContent=bar.value+unit;
      requestEval();
    };
    bar.onchange=()=>{if(previous){requested=false;commit(previous);previous=null}};
    row.append(text,bar);target.append(row)
  }
  range('y','Height',3,109,' m');range('bank','Bank',-85,85,'°');
  if(['loop','helix','roll'].includes(item.type))range('size',item.type==='roll'?'Rise factor':'Radius',10,31,' m');
  $('insert').disabled=nodes.length>=70;$('delete').disabled=nodes.length<=5
}
let requested=false;
function requestEval(){requested=true}
function applyElement(type){
  if(type==='bank'){
    tool='bank';$('edit').hidden=false;controls();$('slide-bank')?.focus();return
  }
  tool=type;
  $('edit').hidden=false;
  change(()=>{nodes[selected].type=type});
  if(issueText())show(issueText()+'. Open ride analysis for details.',2300)
}
const buttons=['track','lift','bank','loop','brake'];
for(const name of buttons){
  const btn=document.createElement('button');btn.id='cmd-'+name;
  btn.innerHTML=icon(name,true)+(modes[name]||'Bank');
  btn.onclick=()=>applyElement(name);
  $('dock').append(btn);
}
for(const k of ['new','board','undo','redo','fit','inspect','share','hideHUD','audio','pause'])$(k).innerHTML=icon(k);
$('prev').onclick=()=>select(selected===1?nodes.length-1:selected-1);
$('next').onclick=()=>select(selected===nodes.length-1?1:selected+1);
$('hideEdit').onclick=()=>{$('edit').hidden=true;dirty=true};
function split(){
  if(nodes.length>=70)return;
  const i=selected;
  if(['loop','helix','roll'].includes(nodes[i].type)){show('Set this element to Track before splitting it.');return}
  change(()=>{
    const p=sample(track,(track.spans[i]+(track.spans[i+1]??track.length))/2).p;
    const a=nodes[i],b=nodes[(i+1)%nodes.length];
    nodes.splice(i+1,0,{x:p.x,y:p.y,z:p.z,bank:(a.bank+b.bank)/2,type:a.type,size:18});selected++;
  })
}
function remove(){
  if(nodes.length<=5)return;
  change(()=>{nodes.splice(selected,1);selected=Math.max(1,selected-1)})
}
$('insert').onclick=split;$('delete').onclick=remove;
function project(p){
  const a=p.clone().project(cam);
  return {x:(1+a.x)*width/2,y:(1-a.y)*height/2};
}
function path(list,col,w){
  if(!list.length)return;
  g.beginPath();g.moveTo(list[0].x,list[0].y);
  for(const a of list.slice(1))g.lineTo(a.x,a.y);
  g.strokeStyle=col;g.lineWidth=w;g.stroke();
}
function dot(x,y,r,fill,line='#14242b',weight=1.6){
  g.beginPath();g.arc(x,y,r,0,tau);g.fillStyle=fill;g.fill();g.strokeStyle=line;g.lineWidth=weight;g.stroke();
}
let drawing=null,drawPoint=null,hover=-1,inkDirty=false;
const sketchKey=()=> 'sketch:'+goal.id;
function storeSketch(){
  if(!shared&&drawing&&goal.site)keep(sketchKey(),{code:encode(nodes),height:+$('drawHeight').value})
}
const instructions={
  link:['Join the rails','Tap the + on the model to finish the track.'],
  rise:['Lift the track','Move the slider right until the red section clears the hill.'],
  pass:['Bend around the ridge','Tap to bend the line around the ridge. Red shows where it hits rock.'],
  narrows:['Reach the gold arch','Start at blue. Follow the channel, then tap the gold arch on the way to green.'],
  divide:['Cross the divide','Climb over the ridge and through the arch. Finish at green within €34,000.'],
  sandbox:['Draw a circuit','Tap to place points from blue to green.']
};
function nextGuide(){
  if(!drawing?.guided)return null;
  const guide=goal.site.guide;
  // Never replace a custom design when a hint is requested partway through.
  for(let i=0;i<drawing.count;i++){
    const n=nodes[drawing.start+i+1],p=guide[i];
    if(!p||Math.hypot(n.x-p[0],n.y-p[1],n.z-p[2])>.25)return null
  }
  return guide[drawing.count]??null
}
function drawLabels(){
  const {count,previous,guided}=drawing,lesson=goal.site?.lesson;
  const ok=count>0&&(!goal.site||run.valid);
  $('drawCount').textContent=count+' placed';
  $('drawCount').hidden=!!lesson;
  $('nextHeight').textContent=$('drawHeight').value+' m';
  $('keepDraw').disabled=!ok;
  $('keepDraw').textContent=goal.site?'Ride  ›':'Connect';
  $('stepBack').disabled=!count||lesson==='raise';
  $('stepBack').hidden=lesson==='raise'||lesson==='tap'&&!count;
  $('hint').hidden=!goal.site||!!lesson||ok;
  $('hint').setAttribute('aria-pressed',String(guided));
  $('hint').textContent=guided?'Hints on':'Hint';
  $('cancelDraw').hidden=!previous;
  $('drawTitle').textContent=ok&&goal.site?'Ready to ride':instructions[goal.id][0];
  $('drawHelp').textContent=ok&&goal.site?'Take the front seat and try your track.':
    nextGuide()&&!lesson?'Tap the + to place the suggested point at '+nextGuide()[1]+' m.':
    guided&&!lesson?'Tap Undo until the next suggested point appears.':instructions[goal.id][1]
}
function refreshDraw(){
  selected=drawing.start+drawing.count;
  requested=false;drawPoint=null;evaluate()
}
function startDraw(fresh=false,sketch=null){
  dismiss();cancelDrag();show('');drawPoint=null;requested=false;
  const previous=fresh?null:nodes;
  const base=goal.site?initialRoute(goal):starter().filter((_,i)=>i<=2||i>=13);
  const lesson=goal.site?.lesson,start=goal.site?.start??2;
  nodes=base.slice();
  if(sketch){
    try{
      const partial=decode(sketch.code);
      if(partial.length>=base.length&&(!lesson||partial.length===base.length+1))nodes=partial
    }catch{}
  }
  if(lesson==='raise'&&nodes.length===base.length){
    nodes=drawingStart(goal)
  }
  drawing={previous,selected,view,count:nodes.length-base.length,start,heatOn,guided:lesson==='tap'};
  heatOn=false;view=drawingView();
  const bar=$('drawHeight');
  bar.min=lesson==='raise'?raiseLimits.min:3;bar.max=lesson==='raise'?raiseLimits.max:90;
  bar.value=lesson==='raise'?nodes[start+1].y:sketch?.height??goal.site?.height??6;
  $('heightCaption').textContent=lesson==='raise'?'Height':'Next height';
  bar.setAttribute('aria-label',$('heightCaption').textContent);
  $('drawing').dataset.lesson=lesson??'';
  $('editor').classList.add('drawing');$('drawing').hidden=false;
  $('edit').hidden=true;
  refreshDraw()
}
function clearDrawing(){
  const old=drawing;drawing=drawPoint=null;drag=null;
  $('guidePoint').hidden=$('drawing').hidden=true;$('editor').classList.remove('drawing');
  if(old){heatOn=old.heatOn;view=old.view}
  return old
}
function endDraw(save){
  if(!drawing||save&&!drawing.count)return;
  if(!shared&&goal.site)keep(sketchKey(),null);
  const before=clearDrawing();
  if(save){
    // The preview has already simulated and meshed this exact closed track.
    const reuse=run.valid&&!requested&&!heatOn&&track.openSegment==null;
    if(before.previous)commit(before.previous,!reuse);
    else{edits+=before.count;if(reuse)updateLabels();else evaluate();remember()}
    if(!goal.site)show('Connected. Select a point to adjust your route.')
  }else{
    nodes=before.previous;selected=before.selected;evaluate()
  }
  tool=nodes[selected].type;controls();
  if(save)scheduleWarmup()
}
function rideDraw(){
  if(!drawing)return;
  if(requested)refreshDraw();
  if($('keepDraw').disabled)return;
  const from=view;
  endDraw(true);
  if(goal.site){
    view=from;
    startRide()
  }
}
function nearestNode(index){
  const seg=track.frames[index].seg,next=(seg+1)%nodes.length;
  const d=track.frames[index].d,mid=(track.spans[seg]+(track.spans[seg+1]??track.length))/2;
  return Math.max(1,d>=mid&&next?next:seg)
}
function isConnector(x,y){
  const target=points[selected+1];
  return drawing.count&&target&&Math.hypot(target.x-x,target.y-y)<(width<670?17:13)
}
function newPoint(x,y){
  if(goal.site?.lesson||nextGuide())return null;
  if(goal.site?.turn){
    const t=goal.gates[2],p=project(t);
    if(Math.hypot(p.x-x,p.y-y)<(width<650?14:19))return t.clone()
  }
  const p=ground(x,y,+$('drawHeight').value);
  if(!p||Math.abs(p.x)>174||Math.abs(p.z)>110)return null;
  return p
}
function candidate(p){
  const a=nodes[selected];
  if(!p||nodes.length>=70||p.distanceTo(V(a.x,a.y,a.z))<6)return null;
  return {x:p.x,y:p.y,z:p.z,type:'track',size:18,bank:0}
}
function appendPoint(p){
  if(nodes.length>=70){show('Undo a point to make room.');return}
  const item=candidate(p);
  if(!item){show('Leave at least 6 m between points.',1700);return}
  drawing.count++;
  firstEdit??=(performance.now()-sessionStart)/1000;
  nodes.splice(selected+1,0,item);
  show('');refreshDraw();storeSketch()
}
function useGuide(){
  const target=nextGuide();
  if(!target)return;
  $('drawHeight').value=target[1];
  appendPoint(V(...target))
}
function place(x,y){
  if(isConnector(x,y)&&!$('keepDraw').disabled){rideDraw();return}
  const target=nextGuide();
  if(target){
    const p=project(V(...target));
    if(Math.hypot(p.x-x,p.y-y)<31){useGuide();return}
  }
  if(target){show('Tap the + to place this point.',1600);return}
  if(goal.site?.lesson){
    show(run.valid?'Tap Ride to board.':instructions[goal.id][1],1900);return
  }
  if(isConnector(x,y)){show('Clear the red track and check the route before riding.',2200);return}
  const p=newPoint(x,y);
  if(!p){show('Place the next point inside the valley.',1700);return}
  appendPoint(p)
}
$('guidePoint').onclick=useGuide;
$('hint').onclick=()=>{
  drawing.guided=!drawing.guided;preview=null;
  if(drawing.guided&&nextGuide())view=drawingView();
  drawPoint=null;drawLabels();dirty=true
};
$('new').onclick=()=>startDraw();
$('drawHeight').oninput=()=>{
  const h=+$('drawHeight').value;
  $('nextHeight').textContent=h+' m';drawPoint=null;dirty=true;
  if(goal.site?.lesson==='raise'){
    nodes[selected].y=h;firstEdit??=(performance.now()-sessionStart)/1000;requestEval()
  }
};
$('drawHeight').onchange=()=>{
  // Keep dragging batched. Commit a pending final change at release,
  // letting the next animation callback spend its time drawing the result.
  if(drawing&&goal.site?.lesson==='raise'&&requested)refreshDraw();
  storeSketch()
};
$('stepBack').onclick=()=>{if(drawing.count&&goal.site?.lesson!=='raise'){nodes.splice(selected,1);drawing.count--;refreshDraw();storeSketch()}};
$('keepDraw').onclick=rideDraw;$('cancelDraw').onclick=()=>endDraw(false);
world.addEventListener('pointerleave',()=>{if(drawPoint){drawPoint=null;dirty=true}});
function traceSection(t,first,last,color,weight=3,dashed=false){
  const pts=[];
  for(let i=first;i<=last;i+=2)pts.push(project(t.frames[i].p));
  pts.push(project(t.frames[last].p));
  g.save();g.lineJoin='round';g.lineCap='round';
  if(dashed)g.setLineDash([6,7]);
  path(pts,'#12252aaa',weight+2.6);path(pts,color,weight);g.restore()
}
function rockHits(t,result){
  for(const z of result.ground?.zones??[]){
    traceSection(t,Math.max(0,z.first-1),Math.min(t.count-1,z.last+1),'#ff5b50',4.2);
    const p=project(t.frames[z.index].p);
    dot(p.x,p.y,5.1,'#ff5148','#fff5e0')
  }
}
function drawOverlay(){
  let course=track,info=run;
  const guide=nextGuide();
  const proposed=candidate(guide&&goal.site.lesson==='tap'?V(...guide):drawPoint);
  if(proposed){
    const next=nodes.slice();next.splice(selected+1,0,proposed);
    if(!matchesPreview(normalize(next))){
      const start=performance.now();
      course=layout(next);info=simulate(course,goal);
      preview={track:course,run:info,goal};
      metrics.preview(performance.now()-start)
    }else{
      course=preview.track;info=preview.run
    }
  }
  let first=Math.floor(course.spans[selected]/course.ds);
  if(proposed){
    const end=Math.floor(course.spans[selected+1]/course.ds);
    traceSection(course,first,end,'#54ebff',3.3);
    first=end
  }
  const last=Math.min(course.count-1,Math.ceil(course.spans[selected+(proposed?2:1)]/course.ds));
  if((proposed||!run.valid)&&(!goal.site?.lesson||!drawing.count))traceSection(course,first,last,'#dffbff',2.8,true);
  rockHits(course,info);
  if(goal.site?.turn){
    const arch=project(goal.gates[2]);
    const reached=info.distances[2]<=goal.radius;
    const c=reached?'#d7ff21':'#ffce54';
    g.save();g.translate(arch.x,arch.y);
    dot(0,0,10,'#15232ce8',c,2.4);
    if(reached){
      g.strokeStyle=c;g.lineWidth=2;g.beginPath();g.moveTo(-5,0);g.lineTo(-1,4);g.lineTo(5,-4);g.stroke()
    }else dot(0,0,4,c);
    g.restore()
  }
  for(let i=drawing.start;i<=selected;i++)dot(points[i].x,points[i].y,4.6,'#fff');
  const from=points[selected],to=points[selected+1];
  if(drawPoint&&proposed){
    const p=project(drawPoint);
    const floor=mini.map.modelHeight(drawPoint.x,drawPoint.z);
    const foot=project(V(drawPoint.x,floor,drawPoint.z));
    path([p,foot],'#f4fcff',1.45);
    dot(foot.x,foot.y,3.8,'#143039','#fff',1.2);
    dot(p.x,p.y,6.2,drawPoint.y<floor+2?'#ff5447':'#fff')
  }
  for(const [p,c] of [[from,'#54ebff'],[to,'#d7ff21']]){
    dot(p.x,p.y,11.3,'#10252b',c,2.7);dot(p.x,p.y,5.2,c)
  }
  if(goal.site?.lesson==='raise'){
    const c=run.valid?'#d7ff21':'#fff',h=from.y-43;
    const line=[{x:from.x,y:from.y-14},{x:from.x,y:h}];
    const head=[{x:from.x-6,y:h+8},line[1],{x:from.x+6,y:h+8}];
    for(const [color,w] of [['#10252b',6],[c,3]]){path(line,color,w);path(head,color,w)}
    g.save();g.fillStyle='#10252b';g.beginPath();g.roundRect(from.x-30,h-32,60,26,8);g.fill();
    g.fillStyle=c;g.textAlign='center';g.font='bold 15px Arial';g.fillText(nodes[selected].y+' m',from.x,h-14);g.restore()
  }
  const blocked=info.ground?.zones.length;
  const reason=info.issues.find(i=>i.text!=='Build between connectors');
  const text=blocked?clearanceText(info.ground):reason?reason.text:info.ground?info.ground.min.toFixed(1)+' m clearance':'Track clear';
  const gapOnly=blocked&&info.ground.zones.every(z=>z.first>=first-1&&z.last<=last+1);
  const label=gapOnly&&(proposed||drawing.count)?'Gap to green':proposed?'Preview':'';
  const marker=$('guidePoint');
  marker.hidden=!guide;
  if(guide){
    const p=project(V(...guide));
    marker.style.left=p.x+'px';marker.style.top=p.y+'px';
    marker.classList.toggle('lowLabel',p.y<105);
    marker.setAttribute('aria-label',goal.site.lesson?'Join the rails':'Place suggested point at '+guide[1]+' metres');
    marker.lastElementChild.textContent=goal.site.lesson?'Tap here':guide[1]+' m'
  }
  // A displayed hint predicts one possible edit. Use spare time after
  // drawing it to calculate the same spline and checks as free placement.
  if(guide&&render.compileAsync&&!preview?.staged){
    const base=track;
    idle(()=>{
      if(mode!=='build'||base!==track||preview?.staged||nextGuide()!==guide||drag||requested||document.hidden)return;
      if(!preview){
        const item=candidate(V(...guide));
        if(!item)return;
        const next=nodes.slice();next.splice(selected+1,0,item);
        const start=performance.now(),future=layout(next);
        preview={track:future,run:simulate(future,goal),goal};
        metrics.preview(performance.now()-start)
      }
      const gap=preview.run.valid||goal.site.lesson?undefined:selected+1;
      const start=performance.now();
      if(mini.prepareRails(preview.track,gap))metrics.background('rails',start,performance.now(),goal.id);
      preview.staged=true
    })
  }
  $('routeState').hidden=goal.site?.lesson==='tap';
  $('routeState').textContent=goal.site?.lesson==='raise'?
    (blocked?'Lift at least '+Math.ceil(2-info.ground.min)+' m more':'Clear · '+info.ground.min.toFixed(1)+' m above rock'):
    (label?label+' · ':'')+text;
  $('routeState').className=reason?'warn':'good';
  $('routeState').title=reason?'Check the dashed route before connecting.':'Minimum terrain clearance is 2 m.';
  const left=goal.budget-course.cost;
  $('budget').textContent=isFinite(left)?money(Math.abs(left))+(left<0?' over':' left'):money(course.cost);
  $('budget').classList.toggle('warn',left<0)
}
function clearanceText(ground){
  if(!Number.isFinite(ground.min))return 'Outside valley';
  return 'Rock · '+(Math.ceil((2-ground.min)*10)/10).toFixed(1)+' m short'
}
function overlay(){
  g.clearRect(0,0,width,height);
  points=nodes.map(n=>project(V(n.x,n.y,n.z)));
  if(drawing){drawOverlay();return}
  const start=track.spans[selected-1],end=track.spans[selected+1]??track.length;
  const arc=[];
  for(let m=start;m<=end;m+=1.2)arc.push(project(sample(track,m).p));
  path(arc,'#003b4e91',7);path(arc,'#70fcff',3.3);
  rockHits(track,run);
  const point=points[selected],focus=nodes[selected],sz=width<650?.82:1;
  for(let i=1;i<points.length;i++){
    const p=points[i],near=Math.abs(i-selected)<=1;
    if(near||i===hover||!$('edit').hidden||drag?.before)dot(p.x,p.y,(near||i===hover?6.1:4.1)*sz,'#fff','#142933d4',1.5);
    else dot(p.x,p.y,3.2*sz,'#ffffffaa','#18363d99',1)
  }
  const {x,y}=point;
  g.save();g.translate(x,y);g.scale(sz,sz);g.lineCap='round';g.lineJoin='round';
  for(let side of [-1,1]){
    const line=[{x:0,y:side*10},{x:0,y:side*38}],arrow=[{x:-5,y:side*32},{x:0,y:side*38},{x:5,y:side*32}];
    for(const [c,w] of [['#06556c',5.5],['#62fbff',3]]){path(line,c,w);path(arrow,c,w)}
  }
  dot(0,0,8,'white','#14242b',2);
  const side=x>width-200?-1:1;
  const label=tool==='bank'?'Bank  '+focus.bank+'°':'Height  '+focus.y.toFixed(1)+' m';
  const h=y<155?48:-73,bx=side>0?32:-164;
  path([{x:6*side,y:-6},{x:side*35,y:h+16}],'#ffffff',1.6);
  g.fillStyle='#0a1a21f5';g.beginPath();g.roundRect(bx,h,133,33,8);g.fill();
  g.font='600 15px Arial';g.fillStyle='white';g.textAlign='center';g.fillText(label,bx+66,h+22);
  g.restore();
  if(heatOn){
    const swatches=[['Low G','#2796ff'],['Normal','#36d982'],['High','#ffb52c'],['Over 6 G','#ff3346']];
    g.save();g.translate(width*.5,Math.min(height-154,112));
    g.fillStyle='#07191eea';g.beginPath();g.roundRect(-151,-18,302,35,9);g.fill();
    g.font='600 13px Arial';swatches.forEach(([s,c],i)=>{dot(i*72-137,0,5,c);g.fillStyle='white';g.fillText(s,i*72-128,4)});g.restore()
  }
}
function ground(x,y,h){
  const ray=new T.Raycaster();
  ray.setFromCamera(new T.Vector2(x/width*2-1,1-y/height*2),cam);
  return ray.ray.intersectPlane(new T.Plane(up,-h),V());
}
function pick(x,y){
  const a=points[selected];
  if(a&&Math.abs(x-a.x)<16&&Math.abs(y-a.y)<45&&Math.abs(y-a.y)>8)return {i:selected,kind:'height'};
  let best=width<680?17:13,hit=null;
  points.forEach((p,i)=>{
    const d=Math.hypot(x-p.x,y-p.y);
    if(i&&d<best){best=d;hit={i,kind:'position'}}
  });
  return hit
}
function cancelDrag(){
  if(drag?.before&&drag.moved){nodes=drag.before;requestEval()}
  drag=null
}
const fingers=new Map();
let pinch=null;
function touchDistance(){
  const [a,b]=[...fingers.values()];
  return Math.max(1,Math.hypot(a.x-b.x,a.y-b.y))
}
function releaseTouch(e){
  fingers.delete(e.pointerId);
  if(fingers.size<2)pinch=null
}
world.addEventListener('pointerdown',e=>{
  if(modal.open||mode!=='build')return;
  if(e.pointerType==='touch'){
    fingers.set(e.pointerId,{x:e.clientX,y:e.clientY});
    if(fingers.size===2){
      world.setPointerCapture(e.pointerId);cancelDrag();
      pinch={zoom:view.zoom??1,distance:touchDistance()};return
    }
  }
  if(drag||pinch)return;
  const x=e.clientX,y=e.clientY,hit=drawing?null:pick(x,y);
  world.setPointerCapture(e.pointerId);
  if(hit){
    const n=nodes[hit.i];
    select(hit.i,false);
    drag={...hit,x,y,origin:ground(x,y,n.y),id:e.pointerId,before:structuredClone(nodes),moved:false};
    if(e.shiftKey)drag.kind='height'
  }else{
    drag={x,y,id:e.pointerId,kind:e.button===2||e.shiftKey?'pan':'orbit',view:{...view},start:ground(x,y,16)}
  }
});
world.addEventListener('pointermove',e=>{
  if(mode!=='build'){reveal();return}
  const x=e.clientX,y=e.clientY;
  if(fingers.has(e.pointerId))fingers.set(e.pointerId,{x,y});
  if(pinch){view.zoom=clamp(pinch.zoom*pinch.distance/touchDistance(),.29,1.94);dirty=true;return}
  if(drawing&&!drag){
    const green=isConnector(x,y);
    drawPoint=green?null:newPoint(x,y);
    world.style.cursor=green?'pointer':goal.site?.lesson||nextGuide()?'grab':'crosshair';
    if(!goal.site?.lesson)inkDirty=true;
    return
  }
  if(!drag){const h=pick(x,y);if(hover!==(h?.i??-1)){hover=h?.i??-1;dirty=true}world.style.cursor=h?h.kind==='height'?'ns-resize':'move':'grab';return}
  if(drag.id!==e.pointerId)return;
  const dx=x-drag.x,dy=y-drag.y;
  if(!drag.moved&&Math.hypot(dx,dy)<(e.pointerType==='touch'?7:3))return;
  drawPoint=null;
  drag.moved=true;
  if(drag.before){
    const old=drag.before[selected];
    if(drag.kind==='height'){
      const pixels=Math.max(.31,Math.abs(project(V(old.x,old.y+1,old.z)).y-project(V(old.x,old.y,old.z)).y));
      nodes[selected].y=clamp(old.y-dy/pixels,3,109);
    }else{
      const p=ground(x,y,old.y);
      if(!p||!drag.origin)return;
      nodes[selected].x=old.x+p.x-drag.origin.x;nodes[selected].z=old.z+p.z-drag.origin.z;
    }
    requestEval()
  }else if(drag.kind==='pan'){
    const a=ground(x,y,16);
    if(a&&drag.start){view.x=clamp((view.x??0)+drag.start.x-a.x,-160,160);view.z=clamp((view.z??7)+drag.start.z-a.z,-110,110)}
  }else{
    view.yaw=(drag.view.yaw??-.32)-dx*.005;
    view.elev=clamp((drag.view.elev??.54)+dy*.004,.19,1.48)
  }
  dirty=true
});
world.addEventListener('pointerup',e=>{
  releaseTouch(e);
  if(!drag||drag.id!==e.pointerId)return;
  const was=drag;drag=null;
  if(was.before){
    if(was.moved){requested=false;commit(was.before);controls()}
    else select(was.i);
  }else if(!was.moved&&drawing){if(was.kind==='orbit')place(was.x,was.y)}else if(!was.moved){
    let d=15,hit=-1;
    for(const f of track.frames){
      const p=project(f.p),r=Math.hypot(was.x-p.x,was.y-p.y);
      if(r<d){d=r;hit=f.seg}
    }
    if(hit>0)select(hit);else $('edit').hidden=true;
  }
  dirty=true
});
world.addEventListener('pointercancel',e=>{releaseTouch(e);cancelDrag()});
world.oncontextmenu=e=>e.preventDefault();
world.addEventListener('wheel',e=>{
  if(mode!=='build')return;
  e.preventDefault();drawPoint=null;view.zoom=clamp((view.zoom??1)*Math.exp(e.deltaY*.00092),.29,1.94);dirty=true
},{passive:false});

// Look into the bend with the mouse or a thumb, then ease back to centre.
const look={x:0,y:0};
let head=null;
function resetHead(){head=null;look.x=look.y=0;film?.reset()}
world.addEventListener('pointerdown',e=>{
  if(mode!=='ride'||camera!=='seat'||head)return;
  world.setPointerCapture(e.pointerId);
  head={id:e.pointerId,x:e.clientX,y:e.clientY,yaw:look.x,pitch:look.y}
});
world.addEventListener('pointermove',e=>{
  if(!head||head.id!==e.pointerId)return;
  const scale=1.6/Math.max(300,Math.min(height,width));
  look.x=clamp(head.yaw-(e.clientX-head.x)*scale,-1.23,1.23);
  look.y=clamp(head.pitch-(e.clientY-head.y)*scale,-.51,.69)
});
for(const event of ['pointerup','pointercancel','lostpointercapture'])world.addEventListener(event,e=>{
  if(head?.id===e.pointerId)head=null
});
function reveal(){
  hudAt=time;
  if(!lockHUD||paused)$('riding').classList.remove('hide')
}
world.addEventListener('pointerdown',()=>{if(mode!=='build'){lockHUD=false;reveal()}});
$('riding').addEventListener('pointermove',reveal);
$('riding').addEventListener('focusin',reveal);
function toggleHUD(){
  lockHUD=!$('riding').classList.contains('hide');
  if(lockHUD)$('riding').classList.add('hide');else reveal()
}
function pause(value=!paused){
  paused=value;$('riding').classList.toggle('paused',paused);
  $('pause').innerHTML=icon(paused?'play':'pause');
  if(paused)sound.update();
  reveal()
}
function setView(c){
  resetHead();camera=c;
  $('view').textContent={seat:'Front',chase:'Chase',drone:'Drone'}[c];reveal()
}
$('view').onclick=()=>setView(({seat:'chase',chase:'drone',drone:'seat'})[camera]);
$('rate').onclick=()=>{rate=rate>=4?1:rate*2;$('rate').textContent=rate+'×';reveal()};
$('audio').onclick=()=>{
  sound.enabled=!sound.enabled;
  if(sound.enabled)sound.init();else sound.update();
  $('audio').innerHTML=icon(sound.enabled?'audio':'mute');reveal()
};
$('hideHUD').onclick=toggleHUD;
$('pause').onclick=()=>pause();
$('seek').oninput=()=>{
  rideTime=playing.duration*Number($('seek').value)/1000;
  mode='ride';resetHead();sound.update();reveal()
};
let flyFrom;
function startRide(entry=null,at=null,full=false){
  const requestTime=performance.now();
  if(mode!=='build')return;
  dismiss();show('');
  if(!entry&&drawing){show('Place track and connect the gap before riding.');return}
  if(requested){requested=false;evaluate()}
  if(!entry&&run.ground?.zones.length){
    const j=nearestNode(run.ground.at);focusNode(j);
    show('Move the red section sideways or raise it. Leave 2 m above terrain.',4700);return
  }
  const course=entry?layout(decode(entry.code)):track;
  const result=entry?simulate(course,goal):run;
  if(result.ground?.zones.length){show('This route hits rock. Edit it before riding.');return}
  const quick=result.valid&&!entry&&at===null&&!full;
  playing={track:course,run:result,entry,quick,duration:quick?result.sectionTime:result.time};
  sound.init();$('audio').innerHTML=icon(sound.enabled?'audio':'mute');
  ensureWorld();real.refresh(course,goal);
  flyFrom=editorPose(cam.aspect,view);
  $('editor').hidden=ink.hidden=true;
  $('riding').hidden=false;
  if(entry)mini.refresh(course,goal);
  mini.showGhost(null);
  $('riderName').textContent=entry?entry.name+'  ·  '+fmt(entry.score)+' pts':result.issues.length?'Preview  ·  '+result.issues[0].text:goal.name;
  $('seek').value=0;
  mode=reduceMotion||at!==null?'ride':'zoom';transition=0;
  rideTime=at??0;rate=1;$('rate').textContent='1×';lockHUD=false;
  pause(at!==null);setView('seat');stats=[];challengeFrame=0;last=0;
  if(mode==='zoom')$('riding').classList.add('hide');
  world.style.cursor='default';world.focus();
  metrics.start(goal.id,goal.level,requestTime,performance.now(),edits,!entry,mode==='zoom',warmedTrack===course);
  warmedTrack=null;
  if(!entry){runs++;firstRide??=(performance.now()-sessionStart)/1000}
}
const canRecord=typeof MediaRecorder!=='undefined'&&typeof world.captureStream==='function';
let recorder=null,clip=null;
function refreshClip(){
  const target=$('clipArea');
  if(!target||!clip)return;
  target.replaceChildren();
  const link=el('a','downloadClip','Save ride clip  ↓');
  link.href=clip.url;link.download=clip.name;
  target.append(link,el('small','',clip.description))
}
function recordRide(){
  if(!canRecord||recorder)return;
  if(drawing||run.ground?.zones.length){startRide();return}
  let stream;
  try{
    const type=['video/webm;codecs=vp9','video/webm;codecs=vp8','video/mp4','video/webm'].find(t=>MediaRecorder.isTypeSupported(t));
    stream=world.captureStream(30);
    const capture=new MediaRecorder(stream,{...(type?{mimeType:type}:{}),videoBitsPerSecond:9400000});
    const chunks=[],id=goal.key;
    capture.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)};
    capture.onstop=()=>{
      stream.getTracks().forEach(t=>t.stop());
      recorder=null;
      if(!chunks.length){show('No video captured. Try a different browser.');return}
      if(clip)URL.revokeObjectURL(clip.url);
      const mime=capture.mimeType||type||chunks[0].type;
      const blob=new Blob(chunks,{type:mime});
      clip={url:URL.createObjectURL(blob),name:'G-Force-'+id+(mime.includes('mp4')?'.mp4':'.webm'),
        description:'Last recording  ·  '+(blob.size/1048576).toFixed(1)+' MB  ·  Silent video'};
      refreshClip()
    };
    capture.onerror=()=>{show('Recording interrupted. The ride can continue.')};
    startRide(null,null,true);
    capture.start(1000);recorder=capture;
    $('riderName').textContent='●  Recording  ·  '+goal.name;
  }catch{
    stream?.getTracks().forEach(t=>t.stop());recorder=null;
    if(mode!=='build')endRide();share();$('notice').textContent='Video capture is unavailable in this browser.'
  }
}
function endRide(finished=false){
  if(mode==='build')return;
  const prev=playing,recording=!!recorder;
  metrics.finish(performance.now(),!!(finished&&run.valid&&!playing.entry));
  if(recorder&&recorder.state!=='inactive')recorder.stop();
  if(resolution!==1){resolution=1;applyResolution()}
  if(prev.entry)mini.refresh(track,goal,heatOn?run.profile:null);
  if(compare)mini.showGhost(compare);
  resetHead();
  render.toneMapping=T.NoToneMapping;mode='build';playing=null;paused=false;dirty=true;
  $('riding').hidden=true;$('editor').hidden=ink.hidden=false;
  sound.update();world.style.cursor='grab';
  if(!finished){if(recording)share();return}
  if(prev.entry){details(prev.entry);return}
  if(run.valid){
    tested={code:encode(nodes),key:goal.key};bestResult=Math.max(bestResult,run.score);
    finishLevel(prev.quick)
  }else analysis(true)
}
$('test').onclick=()=>startRide();
$('exit').onclick=()=>endRide();
function rideFrame(dt){
  const r=playing.run,t=playing.track;
  if(mode==='zoom'){
    if(!paused)transition=Math.min(1,transition+dt/BOARD_SECONDS);
    if(transition===1){mode='ride';reveal()}
  }else if(!paused){
    rideTime=Math.min(playing.duration,rideTime+dt*rate);
    if(rideTime>=playing.duration){endRide(true);return}
  }
  const a=telemetry(r,rideTime);
  const fly=mode==='zoom';
  if(!head){
    const relax=reduceMotion?0:Math.exp(-dt*5.8);
    look.x*=relax;look.y*=relax
  }
  apply(cam,fly?boardingPose(flyFrom,t,transition,cam.aspect,a.speed):riderPose(t,a,camera,cam.aspect,look,reduceMotion));
  // Until the reveal, the miniature is the only scene on screen.
  // Leave the prepared world and its shadow map at the first visible pose.
  if(!fly||revealAmount(transition)>0){
    moveTrain(real.cars,t,a.d,true);
    real.animate(fly?(transition-1)*BOARD_SECONDS:rideTime,cam.position)
  }
  const canopy=fly?clamp((transition-.46)*5,0,1):clamp(1-a.d/10,0,1);
  film.draw(mini,real,cam,{progress:fly?transition:1,focus:t.frames[0].p,dt,
    exposure:1+canopy*.23,still:paused||reduceMotion});
  if(!paused){
    if(!fly&&rideTime>1&&playing.quick&&goal.next&&!upcoming)prefetchLevel(goal.next);
    const phase=fly?transition:1;
    const frame=t.frames[Math.min(t.count-1,Math.floor(a.d/t.ds))];
    sound.update(a.speed,a.g,a.d,{phase,position:cam.position,q:cam.quaternion,length:t.length,rail:frame.type,canopy,lateral:a.lateral})
  }
  const speed=Math.round(a.speed*3.6),load=a.g.toFixed(1),seek=Math.round(1000*rideTime/playing.duration);
  if(playing.speed!==speed){$('speed').textContent=speed+' km/h';playing.speed=speed}
  if(playing.load!==load){$('load').textContent=load+' G';playing.load=load}
  if(playing.seek!==seek){$('seek').value=seek;playing.seek=seek}
  if(!paused&&time-hudAt>2.25)$('riding').classList.add('hide')
}
const record=(r)=>'<div class="record"><div>Top speed<b>'+fmt(r.maxSpeed)+' km/h</b></div><div>Peak load<b>'+r.maxG.toFixed(2)+' G</b></div><div>Airtime<b>'+r.air.toFixed(2)+' s</b></div></div>';
function drawChart(){
  const cnv=$('chart'),ctx=cnv.getContext('2d');
  cnv.width=920;cnv.height=220;
  const w=cnv.width,h=cnv.height;
  const max=Math.max(7,run.maxG),min=Math.min(-2,run.minG);
  const y=g=>h-7-(h-14)*(g-min)/(max-min);
  ctx.strokeStyle='#ffffff36';ctx.lineWidth=2;
  for(const g of [0,1,4,6]){
    ctx.beginPath();ctx.moveTo(0,y(g));ctx.lineTo(w,y(g));ctx.stroke()
  }
  for(const [color,key] of [['#53e4ee','speed'],['#dcff0f','g']]){
    ctx.beginPath();ctx.strokeStyle=color;ctx.lineWidth=3;
    for(const a of run.log)ctx.lineTo(w*a.time/run.time,key==='g'?y(a.g):h-7-a.speed*3.6/Math.max(1,run.maxSpeed)*(h-14));
    ctx.stroke()
  }
  cnv.onclick=e=>{
    const rect=cnv.getBoundingClientRect();
    const t=clamp((e.clientX-rect.left)/rect.width,0,.998)*run.time;
    startRide(null,t)
  }
}
function performanceData(){
  const sorted=[...stats].sort((a,b)=>a-b);
  const pc=n=>sorted.length?+sorted[Math.floor((sorted.length-1)*n)].toFixed(2):null;
  return {session:reportFor(metrics,render),frames:stats.length,medianFrameMs:pc(.5),p95FrameMs:pc(.95),lastRebuildMs:+buildMS.toFixed(1),edits,rideStarts:runs,bestResult,
    levelsComplete:cleared(),secondsToFirstEdit:firstEdit,secondsToFirstTest:firstRide,sessionSeconds:(performance.now()-sessionStart)/1000}
}
function download(){
  const {profile,log,...summary}=run;
  const data={challenge:goal.key,layout:nodes,length:track.length,cost:track.cost,summary,measurements:performanceData(),samples:log};
  const link=el('a','','Report');link.href=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));
  link.download='G-Force-'+goal.key+'.json';link.click();setTimeout(()=>URL.revokeObjectURL(link.href),4000)
}
function focusNode(i){
  dismiss();select(i);const n=nodes[selected];
  view={...view,zoom:.59,x:n.x+Math.min(width/12,37),z:n.z};dirty=true
}
const hints={
  'Train stalled':'Lower the next crest or add a lift on the climb.',
  'Nodes too close':'Keep adjacent points at least 6 m apart.',
  'Terrain contact':'Raise the red section or move it around the ridge. Keep at least 2 m clear.',
  'Missed arch':'Route through the gold ring on the far side of the valley.',
  'Missed connector':'Bring the track back to the blue and green connectors.',
  'Build between connectors':'Keep both connectors and add a point between them.',
  'Track overlap':'Separate the two rails in height or move the crossing.',
  'Over budget':'Shorten a detour or remove a powered element.'
};
function analysis(finished=false){
  if(drawing){dismiss();show('Connect your track to see the ride analysis.');return}
  const metrics=performanceData(),review=run.issues.length?'Needs work':finished?'Ride complete':'Ride analysis';
  const issueList=run.issues.map((s,i)=>'<button class="choice" id="issue-'+i+'">'+s.text+'  ›<span>'+(hints[s.text]||(/ G$/.test(s.text)?'Widen the turn or flatten the change in slope.':goal.detail))+'</span></button>').join('');
  pop('<div class="kicker">'+goal.name+'</div><h1>'+review+'</h1><p>'+goal.detail+'</p>'+issueList+
    (run.ground?stat('Terrain clearance',run.ground.zones.length?clearanceText(run.ground):run.ground.min.toFixed(1)+' m'):'')+record(run)+'<small><span class="good">Vertical G</span>  ·  <span style="color:var(--aqua)">Speed</span>  ·  Click the graph to replay from that moment.</small><canvas id="chart" title="Replay from here"></canvas>'+
    '<div class="flex"><button id="hot">'+(heatOn?'Hide':'Show')+' force map</button><button id="peak">Find peak load</button><button id="again" class="primary">Test ride</button></div><br>'+
    '<div id="clipArea"></div><details id="numbers"><summary>Score breakdown and data</summary>'+stat('Length / duration',fmt(track.length)+' m  ·  '+fmtS(run.time))+stat('Budget used',money(track.cost)+(isFinite(goal.budget)?' / '+money(goal.budget):''))+
    stat('Side load / limit on total load',run.maxLat.toFixed(2)+' G  /  '+goal.maxG+' G')+
    stat('Inversions',run.inversions)+stat('Gate distances',run.distances.map(x=>x.toFixed(1)).join('  ·  ')+' m')+
    '<br><h2>'+fmt(run.score)+' / 10,000</h2><small>Each category contributes to the total.</small>'+
    Object.entries(run.breakdown).map(([k,v])=>stat(k,fmt(v))).join('')+
    '<br><h2>Session</h2>'+stat('Edits / ride starts',edits+' / '+runs)+stat('Latest rebuild',metrics.lastRebuildMs+' ms')+
    (stats.length?stat('Ride frame time · median / 95th',metrics.medianFrameMs+' / '+metrics.p95FrameMs+' ms'):'')+
    '<div class="flex"><button id="export">Export ride data</button></div></details><div class="flex"><button id="editMore">Keep building</button></div>',true);
  drawChart();refreshClip();
  run.issues.forEach((s,i)=>$('issue-'+i).onclick=()=>focusNode(s.text==='Terrain contact'?nearestNode(s.index):s.seg));
  $('hot').onclick=()=>{heatOn=!heatOn;dismiss();evaluate()};
  $('peak').onclick=()=>focusNode(track.frames[run.peakIndex].seg);
  $('export').onclick=download;$('editMore').onclick=dismiss;$('again').onclick=()=>startRide()
}
for(const id of ['budget','inspect','status'])$(id).onclick=()=>analysis();

let refreshId=0;
async function sync(entry=null){
  if(local||goal.id==='sandbox')return false;
  const id=++refreshId;
  try{
    const options=entry?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(entry)}:{};
    const res=await fetch(serverUrl(),{...options,signal:AbortSignal.timeout(6000)});
    if(!res.ok)throw Error();
    const rows=await res.json();
    if(!Array.isArray(rows)||id!==refreshId)return false;
    remote=rows.filter(row=>row.key===goal.key&&typeof row.name==='string'&&Number.isFinite(row.score)&&typeof row.code==='string');
    connected=true;return true
  }catch{if(id===refreshId)connected=false;return false}
}
function projectKey(g){return g.site?'route:'+g.id:'track'}
function storedLayout(g){
  try{
    const code=saved(projectKey(g),null);
    if(code)return decode(code)
  }catch{}
  return g.site?null:starter()
}
// The next editor and ride share one worker job, started in steady play.
// Keep only one prediction. A level jump or unavailable worker falls back
// to the same geometry functions synchronously.
function prefetchLevel(id){
  const next=upcoming={id,data:null};
  next.cancel=prepareLandscape(id,false,data=>{
    if(next!==upcoming)return;
    next.cancel=null;next.data=data;
    if(!data?.preview||!film.prime||!render.compileAsync)return;
    const dest=challenge(id);
    if(storedLayout(dest)||saved('sketch:'+id,null))return;
    const state=next.opening=prepareOpening(dest,data);
    state.tasks.push(['next shaders',()=>film.prime(state.model,cam)]);
    if(window.requestIdleCallback)state.tasks.push(...heightTasks(dest,state));
    function advance(deadline){
      if(next!==upcoming||document.hidden)return;
      const height=state.tasks[0][0]==='height rails';
      if(height&&mode!=='ride')return;
      if(deadline&&!deadline.didTimeout&&deadline.timeRemaining()<5){
        setTimeout(()=>idle(advance),34);return
      }
      if(height&&deadline?.didTimeout)return;
      const [name,work]=state.tasks.shift();
      timedPreparation(name,work,id);
      if(state.tasks.length)setTimeout(()=>idle(advance),height?160:32)
    }
    idle(advance)
  },true)
}
function useMap(){
  const site=goal.site?goal.id:'lake';
  if(mini?.map.id===site)return;
  job?.();job=prepared=null;
  const cached=upcoming?.id===site?upcoming.data:null;
  opening=cached?upcoming.opening:null;
  if(!cached)upcoming?.opening?.model?.dispose();
  upcoming?.cancel?.();upcoming=null;
  const previous=mini,oldWorld=real;
  real=warmedTrack=null;
  if(cached)cached.preview.rideHeights=cached.heights;
  mini=opening?.model??createCourseScene(false,{},site,cached?.preview);
  if(previous){
    // Retain linked shader programs until the replacement editor has drawn.
    const release=()=>{previous.dispose();oldWorld?.dispose()};
    if(render.compileAsync)idle(release);else release()
  }
  if(cached){
    delete cached.preview;
    prepared=cached;
    return
  }
  const current=mini;
  job=prepareLandscape(site,!materialsReady,data=>{
    if(current!==mini)return;
    job=null;
    if(!real){prepared=data;scheduleWarmup()}
  });
  scheduleWarmup()
}
function selectChallenge(id,replacement=null,link=false){
  const next=challenge(id),different=projectKey(next)!==projectKey(goal);
  const open=!!drawing;
  if(open)clearDrawing();
  goal=next;refreshId++;remote=[];connected=false;
  compare=null;ghost=null;mini.showGhost(null);
  if(different||replacement||open){
    const src=replacement||storedLayout(goal);
    if(different||open){undo.length=redo.length=0;tested=null}
    else if(replacement)undo.push(nodes);
    shared=link;view={};$('edit').hidden=true;
    nodes=src??initialRoute(goal);selected=4;tool='track';
    if(replacement&&!link&&goal.site)keep(sketchKey(),null)
  }
  useMap();
  const sketch=goal.site&&!replacement?saved(sketchKey(),null):null;
  if(!replacement&&goal.site&&(!storedLayout(goal)||sketch)){
    startDraw(!storedLayout(goal),sketch)
  }else{evaluate();controls();remember()}
  if(!shared)keep('fiveActive',goal.id);
  scheduleWarmup();
  sync()
}
const cleared=()=>challenges.filter(([id])=>progress[id]>0).length;
function goToLevel(id){
  dismiss();show('');selectChallenge(id)
}
function choose(){
  pop('<div class="kicker">Alpine Valley  ·  '+cleared()+' / '+challenges.length+' complete</div><h1>Levels</h1><div class="challengeGrid">'+
    challenges.map(([id,name,detail],i)=>'<button class="choice '+(id===goal.id?'selected':'')+'" id="course-'+id+'">'+
      '<strong>'+(i+1)+' · '+name+(progress[id]?'<b>✓ '+fmt(progress[id])+'</b>':'')+'</strong><span>'+detail+'</span></button>').join('')+
    '</div><button id="course-sandbox" class="choice">Free build<span>Open the lake and build without a score.</span></button>');
  for(const [id] of [...challenges,['sandbox']])$('course-'+id).onclick=()=>goToLevel(id)
}
function finishLevel(quick){
  const best=progress[goal.id]||0;
  progress[goal.id]=Math.max(best,run.score);keep('fiveBests',progress);
  const complete=cleared()===challenges.length;
  const next=goal.next??challenges.find(([id])=>!progress[id])?.[0];
  if(next&&!shared&&!progress[next])keep('fiveActive',next);
  const ahead=rivals(goal).filter(r=>r.score>run.score).sort((a,b)=>a.score-b.score)[0];
  const target=ahead?fmt(ahead.score-run.score+1)+' pts to beat '+ahead.name:'Ahead of the built-in rivals';
  const title=complete&&(!best||!goal.next)?'All five complete!':'Level complete!';
  pop('<div class="kicker">'+goal.level+' / '+challenges.length+' · '+goal.name+'</div><h1>'+title+'</h1>'+
    '<span class="score">'+fmt(run.score)+' pts</span><small>'+
    (best&&run.score>best?'New personal best':target)+'  ·  Full lap scored</small>'+
    '<button class="primary" id="nextCourse">'+(next?'Next · '+challenge(next).name+'  ›':'Back to levels')+'</button>'+
    '<div class="flex"><button id="showBoard">Leaderboard</button>'+
    (quick?'<button id="fullLap">Full lap · '+fmtS(run.time)+'</button>':'')+
    '<button id="keepEditing">Edit track</button><button id="copyResult">Share</button></div><div id="clipArea"></div>');
  $('nextCourse').onclick=()=>next?goToLevel(next):choose();
  $('copyResult').onclick=async e=>{
    const button=e.currentTarget;
    try{
      await navigator.clipboard.writeText(shareCode());
      button.textContent=local?'Code copied':'Link copied';metrics.m.copied=true
    }catch{if(button.isConnected)share()}
  };
  $('showBoard').onclick=()=>board();$('keepEditing').onclick=dismiss;
  if(quick)$('fullLap').onclick=()=>startRide(null,null,true);
  refreshClip()
}
$('challenge').onclick=choose;
function toggleGhost(entry){
  if(ghost?.code===entry.code&&compare){compare=null}
  else {compare=layout(decode(entry.code));ghost=entry}
  mini.showGhost(compare);updateLabels();dismiss();dirty=true;
  show(compare?'Gold track  ·  '+entry.name:'Ghost hidden',2000)
}
$('ghost').onclick=()=>{if(ghost)toggleGhost(ghost)};
function details(entry){
  let other;
  try{other=simulate(layout(decode(entry.code)),goal)}catch{show('Could not read that track.');return}
  const gap=entry.score-run.score;
  pop('<div class="kicker">'+(entry.demo?'Built-in rival':goal.name)+'</div><h1 id="rival"></h1>'+
    '<span class="score">'+fmt(entry.score)+' pts</span>'+record(other)+stat('Total cost',money(entry.cost))+
    stat('Inversions',other.inversions)+stat('Gap to your design',(gap>0?'+':'')+fmt(gap)+' pts')+
    '<div class="flex"><button id="watch" class="primary">Ride it</button><button id="trace">'+(compare&&ghost?.code===entry.code?'Hide':'Show')+' ghost</button><button id="remix">Remix</button></div>'+
    '<small>Remix loads this track in the editor. Undo restores your previous design.</small><button id="backBoard">‹ Rankings</button>',true);
  $('rival').textContent=entry.name;
  $('watch').onclick=()=>startRide(entry);
  $('trace').onclick=()=>toggleGhost(entry);
  if(drawing){
    $('remix').hidden=true;$('remix').parentElement.nextElementSibling.hidden=true
  }
  $('remix').onclick=()=>{dismiss();selectChallenge(goal.id,decode(entry.code))};
  $('backBoard').onclick=()=>board()
}
async function submit(e){
  e.preventDefault();
  const field=$('player'),submit=$('submit'),status=$('notice');
  if(tested?.code!==encode(nodes)||tested.key!==goal.key)return;
  try{
    const entry=verify({id:goal.id,key:goal.key,name:field.value,code:tested.code});
    player=entry.name;keep('name',player);
    const others=savedRuns.filter(r=>r.key!==goal.key);
    savedRuns=[...leaderboard([...userRuns(),entry]),...others].slice(0,320);
    keep('scores',savedRuns);
    submit.disabled=true;
    const online=connected&&await sync(entry);
    if(modal.open&&paper.contains(submit)){
      const message=(online?'Submitted to the shared board.':disk?'Recorded on this device.':'Recorded for this session. Storage unavailable.')+' Your highest score counts.';
      board(message)
    }
  }catch(err){status.textContent=err.message;submit.disabled=false}
}
function board(message=''){
  if(goal.id==='sandbox'){choose();return}
  const ready=!drawing&&run.valid&&tested?.key===goal.key&&tested.code===encode(nodes);
  const next=ready&&goal.next;
  const title='Leaderboard';
  const form='<form id="enter"><label for="player">Display name</label><div class="line"><input type="text" autocomplete="off" id="player" maxlength="18" required><button class="primary" id="submit">'+(connected?'Submit score':'Save score')+'</button></div><small id="notice">'+(connected?'Submitting shares this name, score and ride with players on this server.':'Scores are saved on this device.')+'</small></form>';
  const entries=leaders();
  pop('<div class="kicker">'+goal.name+'</div><h1>'+title+'</h1>'+
    (next?'<button id="nextCourse" class="primary">Next · '+challenge(next).name+'  ›</button>':'')+
    (ready?'<span class="score">'+fmt(run.score)+' pts</span>'+record(run)+(message?'<small id="notice"></small>':form):'')+
    '<div class="line"><h2>'+(connected?'Shared':'Local')+' rankings</h2><button id="changeCourse">Levels</button></div>'+
    '<div id="clipArea"></div><small>Pick a design to ride it or see its ghost. Rivals are built-in tracks.</small><div id="ranks"></div>'+
    '<div class="flex"><button id="return">Keep building</button><button id="analyse">Ride data</button>'+
    (!ready?'<button id="qualify" class="primary">Test ride</button>':'<button id="sendTrack">Share</button>')+'</div>',true);
  refreshClip();
  if($('player')){$('player').value=player;$('enter').onsubmit=submit}
  if(message&&$('notice'))$('notice').textContent=message;
  entries.forEach((entry,i)=>{
    const mine=!entry.demo&&entry.name.toLowerCase()===player.toLowerCase()&&userRuns().some(e=>e.code===entry.code);
    const btn=el('button','rank'+(mine?' mine':''),'');
    btn.append(el('b','',i+1),el('span','',entry.name),el('small','',entry.demo?'Rival':mine?'You':'Player'),el('b','',fmt(entry.score)));
    btn.onclick=()=>details(entry);$('ranks').append(btn)
  });
  $('return').onclick=dismiss;$('changeCourse').onclick=choose;
  if($('nextCourse'))$('nextCourse').onclick=()=>goToLevel(next);
  if(drawing){$('analyse').hidden=true;$('qualify').hidden=true}
  $('analyse').onclick=()=>analysis();
  if($('qualify'))$('qualify').onclick=()=>startRide();
  if($('sendTrack'))$('sendTrack').onclick=share
}
$('board').onclick=()=>{
  board();
  const pane=$('ranks');
  if(pane&&!local)sync().then(ok=>{if(modal.open&&$('ranks')===pane&&document.activeElement!==$('player')&&ok)board()})
};
function shareCode(){return (local?'':location.origin+location.pathname)+'#challenge='+goal.id+'&track='+encode(nodes)}
function share(){
  const url=shareCode();
  pop('<div class="kicker">Alpine Valley</div><h1>Share a ride</h1><p>'+(local?'Send this code to another player. They can open the same game and paste it here.':'Anyone with this link can open and try your design.')+'</p>'+
    '<input aria-label="Layout code" type="text" readonly id="outgoing"><div class="flex"><button id="copy" class="primary">Copy '+(local?'code':'link')+'</button></div><details id="importPanel"><summary>Open a layout</summary>'+
    '<input type="text" id="incoming" placeholder="Layout code or link" aria-label="Import layout"><div class="flex"><button id="import">Load track</button></div></details><div class="flex">'+(shared?'<button id="adopt">Keep as my draft</button>':'')+'</div><small id="notice"></small>');
  if(drawing){
    const panel=$('importPanel'),notice=$('notice');
    panel.open=true;
    paper.replaceChildren(el('div','kicker','Alpine Valley'),el('h1','','Import a ride'),panel,notice)
  }else if(canRecord){
    const area=el('section','','');
    area.innerHTML='<br><h2>Ride clip</h2><p>Save a silent video without controls. Download it before reloading.</p><button id="record">Record test ride</button><div id="clipArea"></div>';
    paper.append(area);$('record').onclick=recordRide;refreshClip()
  }
  if(!drawing)$('outgoing').value=url;
  if(!drawing)$('copy').onclick=async()=>{
    $('outgoing').select();
    try{await navigator.clipboard.writeText(url);metrics.m.copied=true;$('copy').textContent='Copied'}catch{$('notice').textContent='Select the code above and use your browser’s Copy command.'}
  };
  $('import').onclick=()=>{
    try{
      const data=$('incoming').value.trim(),params=new URLSearchParams(data.split('#').pop());
      const track=decode(params.get('track')||data);
      selectChallenge(params.get('challenge')||goal.id,track,!!drawing);
      view={};dismiss();show(shared?'Preview · Use Share to keep this layout.':'Layout imported')
    }catch{$('notice').textContent='That layout could not be opened. Check the full code.'}
  };
  if($('adopt'))$('adopt').onclick=()=>{
    shared=false;if(goal.site)keep(sketchKey(),null);remember();dismiss();try{history.replaceState(null,'',location.pathname)}catch{}
    show(disk?'Saved to this browser.':'Storage unavailable')
  }
}
$('share').onclick=share;
function help(){
  metrics.m.usedHelp=true;
  if(drawing){
    pop('<div class="kicker">'+goal.name+'</div><h1>Building the route</h1><p>'+goal.detail+'</p>'+
      (goal.site?.lesson?'<p>'+instructions[goal.id][1]+' Tap Ride to try it.</p>':
      '<p>Tap to place each point. The dashed line connects to green. Red marks rock in the way.</p>'+
      (goal.site?'<p>Tap Hint for a suggested route. Keep 2 m above the rocks and stay below '+goal.maxG+' G. '+(goal.site.turn?'Tap the gold marker to snap to the arch.':'')+'</p>':''))+
      '<p>Drag the model to rotate it. Scroll or pinch to zoom. Right-drag to pan.</p>'+
      (goal.site&&!goal.site.lesson&&drawing.count?'<button id="editDraft">Finish drawing and edit points</button>':'')+
      '<div class="flex"><button id="centreMenu">Reset view</button><button id="shareMenu">Open a layout</button><button id="done" class="primary">Keep building</button></div>');
    if($('editDraft'))$('editDraft').onclick=()=>{dismiss();endDraw(true);if(run.ground?.zones.length)focusNode(nearestNode(run.ground.at))};
    $('done').onclick=dismiss;$('shareMenu').onclick=share;
    $('centreMenu').onclick=()=>{dismiss();$('fit').click()};return
  }
  pop('<div class="kicker">Alpine Valley</div><h1>G-FORCE</h1>'+
    '<div class="menuItems"><button id="shareMenu">'+icon('share')+'Share or record</button>'+
    '<button id="measureMenu">'+icon('inspect')+'Ride analysis</button>'+
    '<button id="centreMenu">'+icon('fit')+'Reset view</button></div>'+
    '<details><summary>Change layout</summary><div class="flex"><button id="basic">Simple circuit</button><button id="restore">Starter coaster</button></div><small>Undo restores your previous track.</small></details>'+
    '<details><summary>Controls</summary><p>Drag a white point to move it. Use the blue arrows for height. Click a point for more elements, including rolls and launches.</p>'+
    '<p>Orbit by dragging the model. Scroll or pinch to zoom. Right-drag to pan. F resets the view.</p>'+
    '<p>Press T to ride. Drag to look around from the front seat. Use Space to pause, C for cameras, M for sound, H for controls and Esc to exit. Pause to change replay speed.</p></details>'+
    (shared?'<small>This shared design is temporary. Keep it through Share.</small>':'')+
    '<div class="flex"><button id="done" class="primary">Back to building</button></div>');
  $('done').onclick=dismiss;
  $('shareMenu').onclick=share;$('measureMenu').onclick=()=>analysis();
  $('centreMenu').onclick=()=>{dismiss();$('fit').click()};
  function reset(basic){
    if(goal.site){startDraw();return}
    dismiss();view={};heatOn=false;$('edit').hidden=true;
    change(()=>{
      nodes=starter();
      if(basic){
        nodes=nodes.filter((n,i)=>![4,5,7,9,10,12].includes(i));
        nodes[4].y=8;
      }
      selected=basic?3:4;tool='track'
    })
  }
  if(goal.site){$('basic').hidden=true;$('restore').textContent='Redraw route'}
  $('basic').onclick=()=>reset(true);$('restore').onclick=()=>reset(false)
}
$('settings').onclick=()=>{
  help();
  if(study){const button=el('button','','Study report');button.onclick=survey;paper.append(button)}
};
addEventListener('keydown',e=>{
  if(modal.open||e.altKey||e.target?.tagName==='SELECT')return;
  const k=e.key.toLowerCase();
  if(study&&k==='p'&&mode==='build'){survey();return}
  if(drawing&&mode==='build'){
    if(k==='f')$('fit').click();
    if(k==='?')help();
    if(k==='escape'&&drawing.previous)endDraw(false);
    if(!e.repeat&&(k==='t'||k==='enter'&&e.target?.tagName!=='BUTTON')){
      if(k==='enter'&&nextGuide())useGuide();else rideDraw()
    }
    if((e.ctrlKey||e.metaKey)&&k==='z'){e.preventDefault();$('stepBack').click()}
    return
  }
  if(e.ctrlKey||e.metaKey){
    if(mode==='build'&&['z','y'].includes(k)){
      e.preventDefault();(e.shiftKey||k==='y'?$('redo'):$('undo')).click()
    }
    return
  }
  if(e.repeat)return;
  if(mode!=='build'){
    if(k===' '){e.preventDefault();pause()}
    if(k==='escape')endRide();
    if(k==='h')toggleHUD();
    if(k==='c')$('view').click();
    if(k==='m')$('audio').click();
    return
  }
  if(k==='f')$('fit').click();
  if(k==='t')startRide();
  if(k==='?')help();
  if(k==='escape'){cancelDrag();$('edit').hidden=true}
});
addEventListener('hashchange',()=>{
  const params=new URLSearchParams(location.hash.slice(1));
  if(!params.has('track'))return;
  try{
    const code=decode(params.get('track'));
    if(mode!=='build')endRide();
    dismiss();selectChallenge(params.get('challenge'),code,true);
    show('Shared design  ·  Use Share to keep a copy.',5500)
  }catch{show('That layout could not be opened. Check the full code.')}
});
addEventListener('resize',resize);
document.addEventListener('visibilitychange',()=>{
  last=0;
  if(document.hidden&&mode!=='build')pause(true);
  if(!document.hidden)scheduleWarmup()
});
function animate(now){
  const entered=bench?performance.now():undefined;
  if(bench)metrics.editorFrame(now&&mode==='build'&&!document.hidden?entered:null,goal.id);
  const elapsed=last?(now-last)/1000:0;
  const dt=clamp(elapsed,0,.1);
  last=now;time+=dt;
  if(mode!=='build')metrics.tick(performance.now(),mode,paused,world.width+' × '+world.height,transition);
  if(mode==='build'){
    if(requested){requested=false;evaluate()}
    if(dirty){
      apply(cam,editorPose(cam.aspect,view));film.draw(mini,null,cam);
    }
    if(dirty||inkDirty){overlay();inkDirty=dirty=false}
  }else{
    if(!paused&&mode==='ride'&&elapsed>0&&stats.length<30000){stats.push(elapsed*1000);pace()}
    rideFrame(dt)
  }
  if(now){metrics.drawn(performance.now(),entered);drive?.(mode,goal.level)}
  requestAnimationFrame(animate)
}
function ensureWorld(){
  if(real)return;
  job?.();job=null;
  real=createCourseScene(true,assets,goal.id,prepared);
  prepared=null;materialsReady=true
}
function scheduleWarmup(){
  if(job||real||!render.compileAsync)return;
  idle(prepareCourse)
}
function timedPreparation(task,fn,id=goal.id){
  if(!bench)return fn();
  const start=performance.now();
  const result=fn();
  metrics.background(task,start,performance.now(),id);
  return result
}
function prepareCourse(){
  if(mode!=='build'||job||real||document.hidden)return;
  if(drag||dirty||requested){setTimeout(scheduleWarmup,32);return}
  timedPreparation('landscape',ensureWorld);
  const target=real,course=track;
  // Leave a chance to process input between scene installation and
  // constructing the steelwork. A changed route schedules its own job.
  nextIdle(()=>{
    if(mode!=='build'||target!==real||course!==track||document.hidden||requested||drag)return;
    timedPreparation('ride rails',()=>target.refresh(course,goal));
    schedulePreview(target,course)
  })
}
// An edit may have replaced every rail since the first idle render.
// Check the course again after each async boundary. Never touch the live
// canvas or overwrite an in-progress ride with an old preview.
const primedWorlds=new WeakSet(),compiledWorlds=new WeakSet();
function schedulePreview(target,course){
  if(!film.preview||warmedTrack===course)return;
  const current=()=>mode==='build'&&target===real&&course===track&&!document.hidden;
  const wide=cam.clone();
  const phase=.12;
  apply(wide,boardingPose(editorPose(cam.aspect,view),course,phase,cam.aspect,run.log[0].speed));
  const first=!primedWorlds.has(target);
  const steps=film.previewSteps(target,wide,mini,(phase-1)*BOARD_SECONDS);
  let submitted=0;
  const drawPreview=()=>{
    if(!current()||warmedTrack===course)return;
    if(drag||dirty||requested){setTimeout(drawPreview,50);return}
    do{
      const [name,work]=steps.shift(),start=performance.now();
      timedPreparation(name,work);
      submitted+=performance.now()-start
    }while(!first&&steps.length);
    if(steps.length){nextIdle(drawPreview);return}
    primedWorlds.add(target);
    warmedTrack=course;
    metrics.warmup(submitted)
  };
  const compile=()=>{
    if(!current())return;
    if(drag||dirty||requested){nextIdle(compile);return}
    const pending=timedPreparation('shaders',()=>film.warm(target,wide));
    compiledWorlds.add(target);
    Promise.resolve(pending).then(()=>{if(current())idle(drawPreview)})
  };
  // When the user edits during a warmup the shader variants are already
  // queued. Prioritize preparing the new track over the obsolete preview.
  imagesReady.then(()=>compiledWorlds.has(target)?compile():nextIdle(compile))
}

// A first render can otherwise upload all three images and generate all
// their mip levels in a single editor frame. Yield between uploads.
function queueImages(){
  if(!render.initTexture)return;
  const textures=['alps','rock','spruce'];
  function upload(){
    if(mode!=='build'||document.hidden)return;
    if(drag||dirty||requested){setTimeout(()=>idle(upload),50);return}
    const name=textures.shift();
    const tex=assets[name];
    if(tex.image?.width)timedPreparation(name,()=>render.initTexture(tex));
    if(textures.length)idle(upload)
  }
  idle(upload)
}
function boot(){
  const stages=metrics.m.bootMs={script:performance.now()};
  render=new T.WebGLRenderer({canvas:world,antialias:false,powerPreference:'high-performance'});
  render.shadowMap.enabled=true;render.shadowMap.type=T.PCFShadowMap;
  stages.context=performance.now();
  film=optics(render);stages.lens=performance.now();
  assets=textureSet({alps,rock,spruce});assets.probe=null;
  imagesReady=Promise.all(['alps','rock','spruce'].map(k=>assets[k].userData.ready)).then(()=>{
    const failed=['alps','rock','spruce'].filter(k=>!assets[k].image?.width);
    metrics.m.errors+=failed.length;
    const result={readyMs:Math.round(performance.now()*100)/100,failed:failed.length};
    metrics.m.textures=result;
    if(bench)window.gforceAssets=result;
    queueImages()
  });
  useMap();resize();
  stages.landscape=performance.now();
  if(bench){sound.enabled=false;drive=guidedRun({metrics,profile,render,pop,$})}
  const sketch=goal.site&&!shared?saved(sketchKey(),null):null;
  if(goal.site&&!shared&&(!storedLayout(goal)||sketch))startDraw(!storedLayout(goal),sketch);
  else{evaluate();controls()}
  stages.model=performance.now();
  film.prime?.(mini,cam);
  stages.programs=performance.now();
  animate(0);
  stages.submitted=performance.now();
  $('loading').hidden=true;
  scheduleWarmup();
  if(shared)show('Shared design  ·  Use Share to keep a copy.',5500);
  else if(urlHash.has('track'))show('Could not open that layout.');
  sync()
}
try{boot()}catch(error){
  console.error(error);
  $('boot').textContent='Could not start the 3D view. Open the game in a current browser with WebGL 2 and hardware acceleration enabled. '+error.message
}
