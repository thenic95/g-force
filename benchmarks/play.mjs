// Optional DOM/integration test. Executes the shipping bundle, substituting
// only the renderer and browser host. Never treat this clock as a GPU test.
import {readFileSync,writeFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {Worker} from 'node:worker_threads';
import {resolve} from 'node:path';
import {strict as assert} from 'node:assert';
const require=createRequire(resolve(process.env.PLAY_DEPS||'.','package.json'));
const {Window}=require('happy-dom'),{createCanvas}=require('@napi-rs/canvas');
const html=readFileSync(process.env.PLAY_HTML||'dist/index.html','utf8');
const automatic=process.argv.includes('--auto');
const offscreen=process.argv.includes('--offscreen');
const mobile=process.argv.includes('--mobile'),warm=process.argv.includes('--warm');
const w=new Window({url:'file:///test/index.html'+(automatic?'#bench='+(mobile?'mobile':'desktop'):''),width:mobile?375:1400,height:mobile?720:800});
const doc=w.document,$=k=>doc.getElementById(k);
doc.write(html.split('<script>')[0]+'</body></html>');
let next,now=0,pending,workerCount=0;
const idle=[];
async function runIdle(){
  // Drain microtasks between frames, including resolved shader and image
  // promises. Keep callbacks added inside an idle task for the next turn.
  if(offscreen){w.flushTimers();await new Promise(resolve=>setImmediate(resolve))}
  for(const task of idle.splice(0))task()
}
w.requestAnimationFrame=f=>next=f;
w.HTMLCanvasElement.prototype.getContext=function(){return this.simCtx??=createCanvas(1500,1000).getContext('2d')};
w.HTMLCanvasElement.prototype.setPointerCapture=()=>{};
w.structuredClone=structuredClone;w.Math=Math;
w.console=console;
w.FakeRenderer=class{
 shadowMap={};info={render:{triangles:0,calls:0}};
 setSize(){}setPixelRatio(){}
 render(scene,cam){scene.updateMatrixWorld();assert.ok(cam.position.toArray().every(Number.isFinite))}
};
w.Worker=undefined;
if(warm){
  // Run the actual inlined data generator on a separate thread.
  const blobs=new Map();
  w.URL.createObjectURL=b=>{const key='blob:'+workerCount;blobs.set(key,b);return key};
  w.URL.revokeObjectURL=k=>blobs.delete(k);
  w.Worker=class{
    constructor(url){this.blob=blobs.get(url);workerCount++}
    postMessage(data){
      pending=this.blob.text().then(text=>new Promise((resolve,reject)=>{
        const source="const {parentPort:p}=require('node:worker_threads');global.self={postMessage:(v,t)=>p.postMessage(v,t)};"+text+";p.on('message', data=>self.onmessage({data}))";
        this.worker=new Worker(source,{eval:true});
        this.worker.on('error',reject);
        this.worker.once('message',data=>{this.onmessage({data});resolve()});
        this.worker.postMessage(data)
      }))
    }
    terminate(){this.worker?.terminate()}
  };
  w.requestIdleCallback=fn=>idle.push(fn);
  w.FakeRenderer.prototype.compileAsync=async()=>{};
}
if(offscreen){
  assert.ok(warm&&automatic,'use --warm --auto with --offscreen');
  // Advance idle retries on the same virtual clock as animation frames.
  const timers=new Map();
  w.setTimeout=(fn,ms=0,...args)=>{
    const id=Symbol();
    timers.set(id,{due:now+ms,call:()=>fn(...args)});
    return id
  };
  w.clearTimeout=id=>timers.delete(id);
  w.flushTimers=()=>{
    for(const [id,t] of [...timers])if(now>=t.due&&timers.delete(id))t.call()
  };
  // Simulate image readiness without a GPU or a network. This enables
  // the real preparation and render-target code under the DOM driver.
  Object.defineProperty(w.HTMLImageElement.prototype,'src',{set(){
    this.width=this.height=1;
    queueMicrotask(()=>this.dispatchEvent(new w.Event('load')))
  }});
  Object.assign(w.FakeRenderer.prototype,{
    extensions:{has:()=>true},initTexture(tex){assert.ok(tex.image.width)},compile(){},getDrawingBufferSize:s=>s.set(w.innerWidth,w.innerHeight),
    setRenderTarget(t){this.target=t},getRenderTarget(){return this.target??null}
  })
}
if(automatic)Object.defineProperty(w.performance,'now',{value:()=>now});
const ticks=n=>{while(n--){now+=80;next(now)}};
const cpu=()=>performance.now();
const reports=[];
const script=html.split('<script>')[1].split('</script>')[0];
const source=script.replace(/new \w+\.WebGLRenderer\(\{canvas:/,'new window.FakeRenderer({canvas:');
assert.notEqual(source,script);
const boot=cpu();
w.eval(source);ticks(1);
const startup=cpu()-boot;
assert.ok($('loading').hidden,$('boot').textContent);
function click(id){const e=$(id);assert.ok(e&&!e.hidden&&!e.disabled,id);e.click();ticks(1)}
function slider(h){const bar=$('drawHeight');bar.value=h;bar.dispatchEvent(new w.Event('input'));bar.dispatchEvent(new w.Event('change'));ticks(1)}
if(automatic){
  while(!w.gforceBenchmark&&now<200000){
    if(pending){await pending;pending=null}
    await runIdle();
    ticks(1)
  }
  const r=w.gforceBenchmark;
  assert.ok(r,doc.getElementById('paper').textContent);assert.equal(r.error,null);
  assert.ok(r.editor.samples>0);
  assert.equal(r.builds.length,r.rebuildMs.samples);
  assert.equal(r.builds[0].control,'initial');
  assert.ok(r.actions.every(a=>a.beforeFrameMs+a.frameWorkMs===a.ms));
  if(warm){
    assert.equal(r.builds.filter(b=>b.staged).length,12);
    assert.equal(r.previewHits,12,'all twelve placed points should reuse the displayed preview');
    assert.equal(r.previewMs.samples,12);
    assert.equal(r.rebuildMs.samples,18)
  }
  if(offscreen){
    assert.equal(r.textures.failed,0);
    assert.deepEqual(Array.from(r.builds.filter(b=>b.preparedOpening),b=>b.id),['rise','pass','narrows','divide']);
    assert.equal(r.background.filter(x=>x.task==='next shaders').length,4);
    assert.equal(r.builds.filter(b=>b.preparedHeight&&b.control==='drawHeight').length,1);
    assert.equal(r.background.filter(x=>x.task==='height rails').length,24);
    for(const key of ['alps','rock','spruce'])assert.equal(r.background.filter(x=>x.task===key).length,1);
    assert.ok(r.warmupDrawMs.samples>=5);
    assert.deepEqual(Array.from(r.perRide,l=>l.previewed),[true,true,true,true,true]);
    console.log('Prepared all five final tracks, four editors and the slider. Reused',r.previewHits,'displayed point previews')
  }
  assert.equal(r.cleared.length,5);assert.equal(r.rendering,'simulated');
  assert.equal(r.checks.fps,null);assert.equal(r.checks.boarding,null);
  assert.equal(w.localStorage.length,0);assert.ok($('saveTrial'));
  console.log('Automated driver completed',r.cleared.length,'levels. Virtual elapsed ms',r.allFiveMs,'Real device measurements left open.');
}else{
for(const [i,count] of [1,0,1,3,7].entries()){
  // Let the background terrain job finish before the virtual clock jumps
  // from a ride into the next level. Real rides give it several seconds.
  if(pending){await pending;pending=null}
  if(i)click('nextCourse');
  assert.match($('goal').textContent,new RegExp('^'+(i+1)+' / 5'));
  const ready=cpu();
  if(pending){await pending;pending=null}
  await runIdle();
  const backgroundMs=cpu()-ready;
  assert.ok($('keepDraw').disabled);
  if(i===1){slider(21);assert.ok($('keepDraw').disabled);slider(24)}
  if(i>=2)click('hint');
  for(let n=0;n<count;n++){
    const marker=$('guidePoint');
    assert.ok(parseFloat(marker.style.left)>20&&parseFloat(marker.style.left)<w.innerWidth-20);
    assert.ok(parseFloat(marker.style.top)>80&&parseFloat(marker.style.top)<w.innerHeight-180);
    click('guidePoint')
  }
  await runIdle();
  const time=cpu(),sim=now;
  click('keepDraw');
  const rideClickMs=cpu()-time;
  assert.ok(!$('riding').hidden);
  while(!$('riding').hidden&&now-sim<65000)ticks(1);
  assert.ok($('modal').open&&$('nextCourse'));
  const row={level:i+1,score:doc.querySelector('.score').textContent,
    backgroundMs:+backgroundMs.toFixed(2),rideClickMs:+rideClickMs.toFixed(2),virtualMs:now-sim};
  reports.push(row);console.log(row)
}
assert.match($('paper').textContent,/All five complete/);
click('nextCourse');assert.equal(doc.querySelectorAll('.challengeGrid button').length,5);
assert.match($('paper').textContent,/5 \/ 5 complete/);
}
if(warm)assert.equal(workerCount,5);
const out={type:'DOM simulation with a virtual clock and no WebGL',mobile,warm,workerCount,startup,levels:reports};
if(process.env.PLAY_OUTPUT)writeFileSync(process.env.PLAY_OUTPUT,JSON.stringify(out,null,2)+'\n');
console.log('All levels passed. Worker runs',workerCount,'DOM boot ms',startup);
await w.happyDOM.abort()
