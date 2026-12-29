// Rebuild the offline comparison from recorded A/B runs and frame captures.
import {cohort} from './cohort.mjs';
import {studyReport} from './study-report.mjs';
import {round,series} from '../src/metrics.js';
import {desktopResult,displayDesktop} from './desktop-report.mjs';
import {readFileSync,writeFileSync} from 'node:fs';
const path='benchmarks/results/';
const currentBytes=readFileSync('dist/index.html').length;
const read=f=>JSON.parse(readFileSync(path+f+'.json','utf8'));
const image=f=>'data:image/png;base64,'+readFileSync(path+f+'.png').toString('base64');
const med=a=>a.slice().sort((x,y)=>x-y)[Math.floor(a.length/2)];
const saved=Array.from({length:10},(_,i)=>read('chrome-'+(i+1)));
const [,previous,third,fourth]=saved;
const batch=saved.slice(4,7),latestRuns=saved.slice(7,10);
const latestMedian=field=>med(latestRuns.map(field));
const sumLatest=field=>latestRuns.reduce((n,r)=>n+field(r),0);
const maxLatest=field=>Math.max(...latestRuns.map(field));
const middle=field=>med(batch.map(field));
const total=field=>batch.reduce((n,r)=>n+field(r),0);
const placement=read('placement');
const preparation=read('editor-preparation');
const editor=read('editor-comparison');
const handoff=read('release-switch'),visibility=read('visibility');
const aggregate=key=>{
  const rows=[1,2,3].map(i=>read(key+'-'+i));
  const levels=rows.flatMap(r=>r.levels);
  const a=rows[0];
  return {mb:a.standaloneBytes/1e6,initial:(a.http?.initialBytes??a.gzipBytes)/1000,total:(a.http?.totalBytes??a.gzipBytes)/1000,
    setup:med(levels.map(v=>v.setupMs)),world:med(levels.map(v=>v.worldSetupMs)),
    prepared:med(levels.map(v=>v.preparedSceneMs)),median:med(rows.map(v=>v.editMs.p50)),
    p95:med(rows.map(v=>v.editMs.p95)),p99:med(rows.map(v=>v.editMs.p99)),
    max:Math.max(...rows.map(v=>v.editMs.max)),rows}
};
const pair=['paired','release'].map(aggregate);
const follow=['handoff-base','handoff'].map(aggregate);
const levels=pair[1].rows[0].levels,render=read('frames');
const names=['First Link','Rock Hop','Split Ridge','The Narrows','High Divide'];
const pct=(x,y)=>x===y?'0%':(y>x?'+':'−')+Math.abs(100*(y-x)/x).toFixed(1)+'%';
const line=(name,b,a,u='ms')=>'<tr><td>'+name+'</td><td>'+b.toFixed(2)+' '+u+'</td><td>'+a.toFixed(2)+' '+u+'</td><td class="'+(a===b?'':a>b?'slower':'good')+'">'+pct(b,a)+'</td></tr>';
const stat=(key,name,u)=>line(name,pair[0][key],pair[1][key],u);
const html=`<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>G-FORCE · Performance report</title>
<style>
*{box-sizing:border-box}body{margin:auto;padding:38px 5vw 62px;background:#0b1c21;color:#f8fbf8;font:16px/1.53 -apple-system,system-ui,sans-serif;max-width:1080px}
header,nav,.legend{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}
.logo,h1,h2{font-style:italic;letter-spacing:-.05em;line-height:1;font-weight:850}h1{font-size:clamp(36px,6vw,67px);margin:38px 0 16px}
h2{font-size:clamp(26px,4vw,36px);margin:0 0 15px}.logo{font-size:27px}
aside,section{margin-top:32px;border-top:1px solid #33515b;padding-top:29px}
p,li{color:#c3d0d5;max-width:78ch}.good,.logo,summary{color:#d5ff19}.slower{color:#ffb773}strong{color:white}
a{font-weight:700;color:white;text-decoration:none}nav a:first-child{background:#d5ff19;color:#0c1a21;padding:9px 14px;border-radius:8px}
table{width:100%;border-collapse:collapse;font-variant-numeric:tabular-nums}td,th{border-bottom:1px solid #263d43;text-align:right;padding:10px 0 10px 8px}td:first-child,th:first-child{text-align:left;padding-left:0}td:nth-child(3){font-weight:750}#comparison td:nth-child(3){font-weight:400}#comparison td:nth-last-child(2){font-weight:750}.scroll{overflow-x:auto}#comparison{min-width:1050px}#batch,#latest-batch{min-width:460px}
#comparison :is(td,th):first-child,.frame-row>span:first-child{position:sticky;left:0;z-index:1;background:#0b1c21;padding-right:10px}
#comparison :is(td,th):not(:first-child){white-space:nowrap}#frame-legend{max-width:none}.highlights b.miss{color:#ffb773}#frame-chart{min-width:calc((var(--runs) + 1) * 92px)}
th,.legend{font-size:12px;color:#b1c7ce;text-transform:uppercase;letter-spacing:.06em}
.highlights{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:16px;margin:26px 0}
.highlights div{padding:18px 20px;background:#132d34;border-radius:12px}
.highlights small{color:#ccdfe5;display:block}.highlights b{font-size:clamp(26px,4vw,36px);color:#d5ff19;letter-spacing:-.04em}
.frame-row{display:grid;grid-template-columns:1fr repeat(var(--runs),1.35fr);gap:12px;margin:10px 0;align-items:center}
.delay{position:relative;font-variant-numeric:tabular-nums;background:#1a3038;padding:4px 8px;text-align:right}
.delay i{position:absolute;inset:0 auto 0 0;background:#48803a;border-right:2px solid #d5ff19}
.delay i.late{background:#804d29;border-color:#ffb773}.delay span{position:relative}
#device-caption{font-size:.92em}input[type=file]{display:block;max-width:100%;margin:12px 0}
input[type=file]::file-selector-button{border:0;background:#d5ff19;padding:9px 14px;border-radius:8px;font-weight:700;cursor:pointer}
.frame{position:relative;overflow:hidden;border-radius:12px;max-width:780px;margin:17px auto 10px}.frame img{width:100%;display:block}
#new{position:absolute;inset:0;clip-path:inset(0 0 0 50%)}
#bar{position:absolute;width:2px;inset:0 auto 0 50%;background:#d5ff19}
input[type=range],.legend{display:flex;width:100%;max-width:780px;margin:auto;accent-color:#d5ff19}
input{cursor:ew-resize;margin-top:8px}summary{cursor:pointer;font-weight:700}
@media(max-width:580px){.frame-row{font-size:11px;gap:4px;grid-template-columns:1fr repeat(var(--runs),1fr)}.delay{padding:5px 3px}body{font-size:15px}table{font-size:12px}th{font-size:10px;letter-spacing:0}header{gap:20px}td,th{padding:10px 4px}td:first-child{max-width:32vw}}
</style>
<header><div class="logo">G-FORCE</div><nav><a href="benchmark.html">Test this device</a><a href="#study">Player study</a><a href="index.html">Play the game ↗</a></nav></header>
<h1>Five rides, measured.</h1>
<p><strong>Desktop Chrome · runs 8–10</strong></p>
<p>The new build passed all three editor targets on each run. Across 15 rides, Chrome reported zero errors, interruptions or intervals over 50 ms. The three remaining checks measure ride frame rate and frame timing.</p>
<div class="highlights">
<div><small>Checks passed per run</small><b>10 / 13</b><small>Previously 7 / 13</small></div>
<div><small>Intervals over 50 ms</small><b>${sumLatest(r=>r.editor.over50ms+r.boarding.over50ms+r.ride.over50ms)} / ${sumLatest(r=>r.editor.samples+r.boarding.samples+r.ride.samples).toLocaleString('en-US')}</b><small>Editor, boarding and rides</small></div>
<div><small>Ride cadence</small><b class="miss">${latestMedian(r=>r.ride.fps)} fps</b><small>Blank tab · ${latestMedian(r=>r.idleFps)} fps</small></div>
</div>
<section id="chrome-update"><h2>Before and after the editor update</h2>
<p>Each column shows the median of three runs at 2400 × 1476. For p95 and p99, the table uses the median of the three per-run percentiles. Times are in milliseconds. Orange values missed their target.</p>
<div class="scroll"><table id="latest-batch"><tr><th>Measurement</th><th>Runs 5–7</th><th>Runs 8–10</th><th>Target</th></tr>
${[
  ['Action to draw · p95',r=>r.response.p95,'&lt; 33',v=>v<33],
  ['Track rebuild · p95',r=>r.rebuild.p95,'&lt; 8',v=>v<8],
  ['Longest editor interval',r=>r.editor.max,'≤ 50',v=>v<=50],
  ['Slowest level change',r=>r.groups.nextCourse.max],
  ['Rock Hop slider rebuild',r=>r.sliderRebuildMs??(r.worstBuild.control==='drawHeight'?r.worstBuild.ms:null)],
  ['Cold start',r=>r.coldMs,'&lt; 1,500',v=>v<1500],
  ['Cached start',r=>r.readyMs,'&lt; 300',v=>v<300],
  ['Longest boarding interval',r=>r.boarding.max,'≤ 50',v=>v<=50],
  ['Worst level · ride p99',r=>Math.max(...r.levels.map(l=>l.ride.p99)),'≤ 10',v=>v<=10]
].map(([label,field,goal='—',test])=>{
  const cell=v=>'<td class="'+(test?test(v)?'good':'slower':'')+'">'+v+'</td>';
  return '<tr><td>'+label+'</td>'+cell(middle(field))+cell(latestMedian(field))+'<td>'+goal+'</td></tr>'
}).join('')}</table></div>
<p><strong>Level changes.</strong> The editor reused all ${sumLatest(r=>r.openings)} prepared courses. The slowest switch across all three runs took ${maxLatest(r=>r.groups.nextCourse.max)} ms. All ${sumLatest(r=>r.response.samples)} scripted actions reached draw submission in at most ${maxLatest(r=>r.response.max)} ms. This timer ends before the display presents the frame.</p>
<p><strong>Slider.</strong> The script moved the Rock Hop slider once per run. Each run prepared 24 options and used one. Those jobs consumed a median of ${latestMedian(r=>r.heightPrepMs)} ms in total per run. The longest single job took ${maxLatest(r=>r.heightTaskMaxMs)} ms. The time shown for the slider excludes that background work.</p>
<p><strong>Remaining margin.</strong> First Link’s initial build was the slowest of the 18 rebuilds in each run, peaking at ${maxLatest(r=>r.rebuild.max)} ms. The longest editor interval was ${maxLatest(r=>r.editor.max)} ms. The rock texture upload took 45.5–47 ms across the three runs. Slower devices could still exceed the 50 ms limit.</p>
<p><strong>Refresh rate.</strong> The empty tab and the rides both averaged 60 fps. Overall cadence, the slowest level and worst-level p99 missed their targets. To test 120 fps and 10 ms p99, use a display and browser that sustain at least 120 fps in the blank-tab test.</p>
</section>
<section id="editor-update"><h2>Editor update · local tests</h2>
<p>The ${preparation.buildBytes.toLocaleString('en-US')}-byte build prepares the next editor and slider options during idle time. It also splits the first offscreen preview into separate render passes. Runs 8–10 measured this build in Chrome.</p>
<div class="scroll"><table style="min-width:470px"><tr><th>Arbitrary edits · CPU</th><th>Previous</th><th>Updated</th><th>Change</th></tr>
${['p50','p95','p99'].map((key,i)=>line(['Median','95th percentile','99th percentile'][i],med(preparation.priorEdits.map(r=>r[key])),med(preparation.rounds.map(r=>r.editMs[key])))).join('')}</table></div>
<p>Each build had three separate CPU runs of 150 edits. The table shows the middle value for each percentile. All updated runs passed the 8 ms p95 and 12 ms p99 targets. These timings exclude browser rendering and do not establish an improvement in Chrome.</p>
<details><summary>Rock Hop · 360 paired height changes</summary>
<div class="scroll"><table style="min-width:470px"><tr><th>Slider · CPU</th><th>Direct</th><th>Prepared</th><th>Change</th></tr>
${['p50','p95','p99'].map((key,i)=>line(['Median','95th percentile','99th percentile'][i],med(preparation.rounds.map(r=>r.height.directMs[key])),med(preparation.rounds.map(r=>r.height.preparedMs[key])))).join('')}</table></div>
<p>Each round covered all 24 changes from the starting height. Preparing all options cost a median of ${med(preparation.rounds.flatMap(r=>r.height.allIdleTasksMs))} ms spread over separate idle callbacks. That work is additional to the time shown for a prepared edit. The game still computes forces, clearance and score when the player moves the slider.</p></details>
</section>
<section><details><summary>Earlier comparison · run 4 and runs 5–7</summary>
<p>Each run started with a fresh Chrome profile. The table compares the previous build’s single run with the median of three new runs. For p95 and p99, it shows the middle of the three per-run percentiles. Times are in milliseconds. Orange values missed the target.</p>
<div class="scroll"><table id="batch"><tr><th>Measurement</th><th>Run 4</th><th>Median 5–7</th><th>Target</th></tr>
${[
  ['Cold start',r=>r.coldMs,'&lt; 1,500',v=>v<1500],
  ['Cached start',r=>r.readyMs,'&lt; 300',v=>v<300],
  ['Track rebuild · median',r=>r.rebuild.p50],
  ['Track rebuild · p95',r=>r.rebuild.p95,'&lt; 8',v=>v<8],
  ['Action to draw · p95',r=>r.response.p95,'&lt; 33',v=>v<33],
  ['Longest editor interval',r=>r.editor.max,'≤ 50',v=>v<=50],
  ['Worst level · ride p99',r=>Math.max(...r.levels.map(l=>l.ride.p99)),'≤ 10',v=>v<=10]
].map(([label,field,goal='—',test])=>{
  const value=middle(field);
  return '<tr><td>'+label+'</td><td>'+field(fourth)+'</td><td class="'+(test?test(value)?'good':'slower':'')+'">'+value+'</td><td>'+goal+'</td></tr>'
}).join('')}</table></div>
<p><strong>Suggested points.</strong> The editor reused all ${total(r=>r.staged)} prepared rail sections. Median rebuild time for these placements fell from 4.9 to 1.9 ms. The height slider on Rock Hop was the slowest rebuild in each run, taking 15.3–15.9 ms. Geometry accounted for 10.3–10.4 ms of that time.</p>
<p><strong>Level changes.</strong> Six of 75 actions missed 33 ms. Every miss came from opening Rock Hop (42.3–44.3 ms) or The Narrows (35.0–36.6 ms). All other controls finished within 20.4 ms.</p>
<p><strong>First Link.</strong> All four long editor intervals occurred before the first scripted action. Three overlapped the first offscreen draw. One overlapped rail construction and shader preparation. Runs 8–10 recorded zero editor stalls.</p>
<p><strong>Display cadence.</strong> The active Chrome session delivered 60 fps on an empty tab. Testing the 120 fps and 10 ms targets requires a setup that can deliver that cadence. Overall and per-level frame rates are separate checks.</p>
</details></section>
<section><h2>Desktop Chrome · all runs</h2>
<p>All ten saved runs completed five levels at 2400 × 1476 with a 50 Mbps download and 20 ms of latency. They used scripted controls, hints and muted audio. Each recorded zero errors and zero interruptions.</p>
<div class="scroll"><table id="comparison" aria-label="Chrome performance comparison"></table></div>
<p id="device-caption" role="status"></p>
<details open><summary>Time from action to draw</summary><div id="diagnostics"></div>
<p>The timer starts at the scripted action and ends when JavaScript submits drawing commands. It excludes the wait for the display to show the frame. The slider has only one sample per run.</p></details>
<label for="load-run"><strong>Compare another Chrome report</strong></label>
<input id="load-run" type="file" accept=".json,application/json">
<p>Choose an individual desktop JSON report. The comparison and boarding charts add it alongside all ten saved runs. Both three-run summaries stay fixed. Reload to remove the imported column. Your data stays on this device.</p>
<details open><summary>Longest boarding frame per level</summary>
<div class="scroll"><div id="frame-chart"><div id="frame-legend" class="frame-row legend"></div><div id="frame-list"></div></div></div>
<p>The first cold start measured 3,188.8 ms. Its transfer size was unavailable at the first frame, so the cold check remains unverified. The updated test reads the final navigation data after loading and keeps the original first-frame timestamp.</p>
<p>Each run includes 25 scripted actions and 18 track builds. With 18 builds the nearest-rank 95th percentile is the maximum. Runs 8–10 recorded ${sumLatest(r=>r.editor.samples).toLocaleString('en-US')} editor, ${sumLatest(r=>r.boarding.samples).toLocaleString('en-US')} boarding and ${sumLatest(r=>r.ride.samples).toLocaleString('en-US')} ride intervals. Preview submission time sums the work for the model, reflection and world. From run 8 onward these steps can take place in separate frames.</p></details>
</section>
<section><h2>What changed in run 4</h2>
<p>Median time to place a point fell from ${third.groups.guidePoint.p50} to ${fourth.groups.guidePoint.p50} ms. Of 25 actions, only the first level change took longer than 33 ms. The two slowest actions were both level changes. The first draw after queuing shaders took 37.2 ms, down from 449.4 ms. This pair of measurements cannot isolate the effect of driver caching.</p>
<p>Boarding p95 rose from ${third.boarding.p95} to ${fourth.boarding.p95} ms, while its longest interval fell from ${third.boarding.max} to ${fourth.boarding.max} ms. The worst ride p99 across levels remained 17.9 ms. Chrome sampled an empty tab at 60 fps, leaving the 120 fps goal open.</p>
<p class="slower">The new editor timer counted ${fourth.editor.over50ms} intervals over 50 ms out of ${fourth.editor.samples}. The longest editor interval lasted ${fourth.editor.max} ms. An offscreen draw took ${fourth.warmupDrawMs.max} ms. This run lacks timestamps to confirm whether those two events overlapped.</p></section>
<section><h2>After run 4 · local tests</h2>
<p>In run 4, building geometry took ${fourth.worstBuild.geometryMs} of the ${fourth.worstBuild.ms} ms spent on the slowest rebuild. The updated game prepares one suggested rail section while idle. It discards the result if the path, gap or display mode changes. It also queues the three texture uploads individually and records tasks that overlap long editor frames.</p>
<table><tr><th>Suggested placement · CPU</th><th>Median</th><th>p95</th><th>Slowest</th></tr>
${['direct','idle','staged','combined'].map((k,i)=>'<tr><td>'+['Original placement','New preparation','New placement after preparation','New combined work'][i]+'</td>'+['p50','p95','max'].map(q=>'<td>'+placement[k][q]+' ms</td>').join('')+'</tr>').join('')}</table>
<p>Each path reused an evaluated route in ${placement.direct.samples} paired Node tests. The new path shifts work ahead of a click. This test excludes startup, free placement, screen drawing and GPU work. Chrome measured 18 rebuilds per run, including startup, level changes and the height lesson.</p></section>
<section><h2>What changed in run 3</h2>
<p>During run 2 every long boarding frame came at 12% of the transition. In run 3 the longest interval fell from ${previous.boarding.max} to ${third.boarding.max} ms. Boarding p95 improved from ${previous.boarding.p95} to ${third.boarding.p95} ms. Each ride averaged 60 fps. A faster display and browser cadence are needed to verify 120 fps.</p>
<p>The editor reused all 12 suggested points. Median placement time fell from ${previous.groups.guidePoint.p50} to ${third.groups.guidePoint.p50} ms. The height slider improved from ${previous.groups.drawHeight.max} to ${third.groups.drawHeight.max} ms in one observation per run. Opening the next level was the slowest action in run 3 at ${third.groups.nextCourse.max} ms.</p>
<p class="slower">Cold startup rose from ${previous.coldMs} to ${third.coldMs} ms. The first draw after queuing shaders took 449.4 ms, up from 38.5 ms. The slowest of ${third.warmupDrawMs.samples} offscreen submissions took ${third.warmupDrawMs.max} ms. This work happened in the editor and falls outside the boarding and riding samples.</p>
</section>
<section><h2>Local checks for runs 3 and 4</h2>
<p>The game now starts compiling the lens shader before the first map loads and keeps station panels in memory during edits. The benchmark records editor frame intervals and separates the wait before a draw from the work inside its animation callback. Run 4 measured these changes in Chrome.</p>
<p>In the local software renderer, three edits required ${editor.programs.before} new graphics programs before the change and ${editor.programs.after} after it. All ${editor.matchedFrames} images matched byte for byte. Across 180 route comparisons the simulation and editor geometry agreed.</p>
<table><tr><th>CPU · 450 edits per version</th><th>Run 3 build</th><th>Run 4 build</th><th>Change</th></tr>
${['p50','p95','p99','max'].map((key,i)=>line(['Median','95th percentile','99th percentile','Slowest edit'][i],editor.before[key],editor.after[key])).join('')}</table>
<p>Three paired Node tests on Apple M1. The slowest edits took longer. All three new runs stayed under the CPU limits of 8 ms at p95 and 12 ms at p99. These tests exclude the graphics driver and display.</p></section>
<section><h2>Local checks for runs 2 and 3</h2>
<p>After run 2, the editor began reusing the calculation for each suggested point. It also draws both scales offscreen when there is time before boarding. The transition now applies both lens filters only where the two scenes overlap.</p>
<p>The simulated browser reused all 12 suggested points and drew all five final tracks before boarding. Three 480 × 270 software-rendered images of Split Ridge matched the earlier captures byte for byte. These checks cover the miniature, 22% of boarding and the front seat at 21 metres.</p>
<table><tr><th>CPU · 450 edits per version</th><th>Run 2 build</th><th>Run 3 build</th><th>Change</th></tr>
${['median','p95','p99','max'].map((key,i)=>line(['Median','95th percentile','99th percentile','Slowest edit'][i],follow[0][key],follow[1][key])).join('')}</table>
<p>Three fresh pairs of Node runs on Apple M1. These edits use arbitrary heights and include simulation and miniature rebuilding. The values above use the middle percentile result across runs and the single slowest edit. All three new runs passed the 8 ms p95 and 12 ms p99 CPU limits. The separate Chrome timings for this change appear in run 3.</p></section>
<section><h2>Preparing the next level</h2>
<p>The background worker calculates the terrain, contour geometry and lake colours while the train runs. The main thread can then install the next model in <strong>${handoff.staged.p50} ms</strong> at the median.</p>
<table><tr><th>Next editor · CPU</th><th>On demand</th><th>Prepared</th><th>Change</th></tr>
${['p50','p95','max'].map((key,i)=>line(['Median','95th percentile','Slowest'][i],handoff.direct[key],handoff.staged[key])).join('')}</table>
<p>Twenty paired comparisons across the four level changes. These measurements include assembly, route evaluation and the first track build. They exclude the background computation, GPU uploads and screen presentation.</p>
</section>
<section><h2>Earlier changes · size and CPU time</h2>
<p>Build measured in run 2 · Three paired CPU runs on Apple M1, 450 edits per version. The hosted editor loads before the ride textures. The worker now builds the mountains and calculates their surface normals while you play.</p>
<div class="highlights"><div><small>Initial HTTP body</small><b>${pair[1].initial.toFixed(0)} KB</b><small>${pct(pair[0].initial,pair[1].initial)} · compressed</small></div>
<div><small>Track rebuild · p95</small><b>${pair[1].p95} ms</b><small>${pct(pair[0].p95,pair[1].p95)} · CPU only</small></div>
<div><small>Ride scene assembly</small><b>${pair[1].prepared} ms</b><small>${pct(pair[0].prepared,pair[1].prepared)} · worker data ready</small></div></div>
<p>The tested build transferred ${pair[1].total.toFixed(1)} KB in total on a cold visit. The textures are unchanged and have their own cache entries. The standalone game still contains every asset.</p>

<table><tr><th>Measurement</th><th>Before</th><th>After</th><th>Change</th></tr>
${stat('mb','Standalone game','MB')}${stat('initial','HTTP · first response','KB')}${stat('total','HTTP · all bodies','KB')}${stat('setup','Editor setup')}${stat('world','Ride scene · fallback')}${stat('prepared','Ride scene · prepared')}${stat('median','Edit · median')}${stat('p95','Edit · 95th percentile')}${stat('p99','Edit · 99th percentile')}${stat('max','Slowest edit')}
</table>
<p>With the worker data available, the main thread built the ride scene in <strong>${pair[1].prepared.toFixed(2)} ms</strong> at the median. That excludes the worker’s own time. The separate fallback row includes synchronous data generation. Initial editor setup and the single slowest edit were slightly slower in these runs.</p>
<details><summary>How to read these measurements</summary>
<p>Node 26 on Apple M1. Three runs per build. This earlier comparison ends with the build used for run 2. Each pair starts with the earlier build. Each round exercised 30 height edits per level after eight warmups. Each edit includes layout, simulation and rebuilding the miniature. Percentiles use the middle of the three run values. The maximum covers all 450 edits. Scene setup values use the median of 15 maps. MB is decimal.</p>
<p>All three runs met the tighter targets of 8 ms at p95 and 12 ms at p99. The largest single edit took ${pair[1].max} ms. Chrome measures the complete route sequence separately. CPU measurements exclude WebGL, screen presentation and download time.</p>
<table><tr><th>Round</th><th>Before p95</th><th>After p95</th><th>After max</th></tr>
${pair[0].rows.map((r,i)=>'<tr><td>'+(i+1)+'</td><td>'+r.editMs.p95+' ms</td><td>'+pair[1].rows[i].editMs.p95+' ms</td><td>'+pair[1].rows[i].editMs.max+' ms</td></tr>').join('')}</table></details></section>
<section><h2>Camera visibility</h2>
<p>The main camera and the lake reflection now select terrain patches and rail sections independently. Offscreen objects still cast shadows. These three captures matched byte for byte with camera culling enabled and disabled on the two builds.</p>
<table><tr><th>Triangles submitted</th><th>Before</th><th>After</th><th>Change</th></tr>
${visibility.map(o=>line(o.view,o.before/1000,o.after/1000,'k')).join('')}</table>
<p>Split Ridge · Apple software renderer · 480 × 270. Triangle counts include shadow and reflection passes. They measure rendering work. Actual frame rates still require a device test.</p>
<details><summary>Earlier rendering comparison</summary><p>Drag the slider to compare the first drop on Split Ridge. The reflection uses a coarser terrain mesh. Small fittings outside the camera view are skipped.</p>
<div class="frame"><img alt="Original first drop" src="${image('before')}"><img id="new" alt="Optimised first drop" src="${image('after')}"><div id="bar"></div></div>
<div class="legend"><span>Before</span><span>After</span></div>
<input type="range" min="0" max="100" value="50" aria-label="Reveal original frame" oninput="document.getElementById('new').style.clipPath='inset(0 0 0 '+this.value+'%)';document.getElementById('bar').style.left=this.value+'%'">
<p>Submitted triangles, including reflections, shadows and other passes. Each view is a single 480 × 270 offscreen capture with Apple’s software renderer. These captures cannot establish device FPS.</p>
<table><tr><th>Camera</th><th>Before</th><th>After</th><th>Change</th></tr>
${render.map(o=>line(o.view,o.before/1e6,o.after/1e6,'M')).join('')}</table></details>
</section>
<section><h2>Route checks</h2>
<table><tr><th>Level</th><th>Clearance</th><th>Ride incl. boarding</th><th>Score</th></tr>
${levels.map((o,i)=>'<tr><td>'+names[i]+'</td><td>'+o.minimumClearance+' m</td><td>'+o.boardingAndRideSeconds+' s</td><td>'+o.score+'</td></tr>').join('')}</table>
<p>The five scripted routes spent ${pair[1].rows[0].totalRideSeconds} seconds in boarding and playback. The automated test including button delays finished in 117.68 seconds of virtual time. Human build time is still unknown.</p>
<p>The maximum deviation between sampled track centres and the two generated rail meshes was below 0.013 mm. Across 10,840 sampled seat positions, none entered the terrain. Camera endpoints matched in landscape and portrait.</p>
</section>
<section id="study"><h2>First-time player study</h2>
<p>Invite 20 people to try the game individually. Get consent and use a fresh browser profile each time. <a href="index.html#study=1">Start a player session ↗</a>. Let them play without hints from you. Watch the first transition to full scale and give them a chance to replay, compete or share on their own.</p>
<p>After play, ask whether they would recommend the game. Press <strong>P</strong> in the editor, record what you observed and save the report. Leave unknown responses blank. Use one anonymous filename per person.</p>
<label for="study-files"><strong>Choose all participant JSON files together</strong></label>
<input id="study-files" type="file" accept=".json,application/json" multiple>
<p id="study-count" role="status"></p>
<div class="scroll"><table style="min-width:500px"><thead><tr><th>Observation</th><th>Observed</th><th>Goal for 20</th><th>Result</th></tr></thead><tbody id="study-rows"></tbody></table></div>
<p>Each selection replaces the last. Reports stay on this device. A result stays open until at least 20 sessions have been recorded with no missing answers for that measure. The larger study of first wins, next-day returns and crashes requires 1,000 sessions.</p></section>
<section><h2>Open measurements</h2>
<ul><li><strong>Hardware</strong> · Each ride should average at least 120 fps on desktop or 60 fps on a phone. Keep p99 within 10 ms or 20 ms respectively. No boarding or ride interval should exceed 50 ms. Aim for action to draw under 33 ms at p95 and verify 4K on a capable display.</li>
<li><strong>Network</strong> · Under 1.5 s cold at 50 Mbps and 300 ms cached. Runs 2–10 passed both checks at 50 Mbps. Loading the standalone file directly bypasses the network.</li>
<li><strong>Visual review</strong> · Check for visible clipping, popping, rail seams and camera cuts on actual displays.</li>
<li><strong>Players</strong> · Learning time, completion, surprise, replay, sharing, recommendations and next-day returns require human sessions. Crash-free rates require independent session counts.</li></ul>
<p>Open <a href="benchmark.html">Test this device</a> to run the five levels or start an observed play test. Your game saves remain separate. Reports stay on your device.</p></section>
<script>
const round=${round.toString()};
${series.toString()}
${cohort.toString()}
${studyReport.toString()}
studyReport();
${desktopResult.toString()}
${displayDesktop.toString()}
const saved=${JSON.stringify(saved)},bytes=${currentBytes};
displayDesktop(saved,bytes);
document.getElementById('load-run').onchange=async e=>{
  const file=e.target.files[0];if(!file)return;
  try{
    if(file.size>5000000)throw Error('Choose a single desktop JSON report.');
    const data=desktopResult(JSON.parse(await file.text()));
    displayDesktop(saved,bytes,data)
  }catch(error){
    displayDesktop(saved,bytes);
    const caption=document.getElementById('device-caption');
    caption.textContent='Could not compare this file. '+error.message+' '+caption.textContent
  }
};
</script></html>`;
writeFileSync('dist/results.html',html)
