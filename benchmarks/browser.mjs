// Device test. Requires Playwright and a display. No headless flags or FPS
// overrides. A phone-sized window does not qualify as a phone measurement.
import {createRequire} from 'node:module';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {resolve} from 'node:path';
import {readFileSync,writeFileSync} from 'node:fs';
import {assess} from '../src/metrics.js';
import {navigationTiming} from '../src/trial.js';
import {handler} from '../server.mjs';
const require=createRequire(resolve(process.env.PLAY_DEPS||'.','package.json'));
const {chromium}=require('playwright');
const source=readFileSync('dist/index.html','utf8');
const serve=createServer(handler(null,source));
let browser;
try{
  // Bind first. A restricted process may be unable to host the benchmark
  // or register a GUI app with the macOS window server.
  try{
    serve.listen(0,'127.0.0.1');await once(serve,'listening')
  }catch(error){
    throw new Error('Local server unavailable ('+error.code+'). Chrome was not started. Run from a desktop session with loopback access.')
  }
  browser=await chromium.launch({channel:process.env.CHROME_CHANNEL||'chrome',headless:false,chromiumSandbox:true});
  const url='http://127.0.0.1:'+serve.address().port+'/index.html#bench=desktop';
  const context=await browser.newContext({viewport:null});
  const page=await context.newPage(),cdp=await context.newCDPSession(page);
  const errors=[];
  // Sample an empty page separately to distinguish display scheduling from
  // game performance. This does not lower the 120 fps shipping target.
  await page.bringToFront();
  const idleFps=await page.evaluate(()=>new Promise(resolve=>{
    let first=0,frames=-20;
    function frame(t){
      if(++frames===0)first=t;
      else if(frames===60){resolve(Math.round(600000/(t-first))/10);return}
      requestAnimationFrame(frame)
    }
    requestAnimationFrame(frame);
    setTimeout(()=>resolve(null),5000)
  }));
  console.log('Blank page cadence',idleFps,'fps. Keep Chrome in front while all five rides run.');
  page.on('pageerror',e=>errors.push(String(e)));
  await cdp.send('Network.enable');
  await cdp.send('Network.emulateNetworkConditions',{offline:false,latency:20,downloadThroughput:6250000,uploadThroughput:1250000});
  // Start cold in a new profile, leave before the first guided action,
  // then load from the HTTP cache and play all five levels in real time.
  await page.goto(url);
  await page.waitForFunction(()=>window.gforceReady!=null,null,{timeout:30000});
  const cold=await page.evaluate(()=>window.gforceReady);
  await page.waitForFunction(()=>window.gforceAssets!=null,null,{timeout:30000});
  cold.textures=await page.evaluate(()=>window.gforceAssets);
  cold.errors=Math.max(cold.errors,cold.textures.failed);
  Object.assign(cold,await page.evaluate(navigationTiming));
  cold.checks=assess(cold);
  console.log('Cold ready',cold.readyMs,'ms. Encoded response',cold.encodedBytes,'bytes.');
  await page.goto('about:blank');await page.goto(url);
  await page.waitForFunction(()=>window.gforceBenchmark,null,{timeout:360000});
  const run=await page.evaluate(()=>window.gforceBenchmark);
  const renderer=await page.evaluate(()=>{
    const gl=document.getElementById('world').getContext('webgl2');
    const info=gl?.getExtension('WEBGL_debug_renderer_info');
    return info?gl.getParameter(info.UNMASKED_RENDERER_WEBGL):null
  });
  if(cold.textureCount!==3||!cold.textureBytes||run.textureCount!==3||!run.textures||run.textures.failed)
    errors.push('Could not verify the three full-resolution textures.');
  const result={buildBytes:Buffer.byteLength(source),cold,run,errors,downloadMbps:50,latencyMs:20,idleFps,renderer,chromeVersion:browser.version()};
  const file=process.argv[2]||'desktop-results.json';
  writeFileSync(file,JSON.stringify(result,null,2)+'\n');
  console.log(file,{idleFps,renderer,coldMs:cold.readyMs,warmMs:run.readyMs,rendering:run.rendering,fps:run.ride.fps,checks:run.checks,errors});
  if(errors.length||!cold.checks.coldLoad||!run.checks.warmLoad||!run.checks.fps||
      !run.checks.rideP99||!run.checks.rideNoStalls||!run.checks.worstLevelFps||
      !run.checks.editorNoStalls||!run.checks.edit8ms||!run.checks.action33ms||!run.checks.boarding||!run.checks.actionToDraw||!run.checks.allFive||!run.checks.rebuild)process.exitCode=1
}finally{
  await browser?.close();
  if(serve.listening)serve.close()
}
