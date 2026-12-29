// Three independent Chrome launches of the same bundle. A missed performance
// target makes browser.mjs exit 1 even when it wrote a complete measurement.
import {spawnSync} from 'node:child_process';
import {mkdirSync,mkdtempSync,readFileSync,writeFileSync,existsSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {desktopResult} from './desktop-report.mjs';

export function runThree(folder,launch){
  const bundle=()=>readFileSync('dist/index.html');
  const source=bundle(),runs=[];
  const file=join(folder,'summary.json');
  function save(){
    const valid=runs.filter(r=>r.metrics);
    const summary={planned:3,buildBytes:source.length,runs,valid:valid.length};
    if(valid.length===3){
      const sameBuffer=valid[0].buffers.length>0&&valid.every(r=>JSON.stringify(r.buffers)===JSON.stringify(valid[0].buffers));
      summary.sameBuffer=sameBuffer;
      if(sameBuffer){
        summary.median=Object.fromEntries(Object.keys(valid[0].metrics).map(key=>{
          const values=valid.map(r=>r.metrics[key]);
          return [key,values.every(Number.isFinite)?values.sort((a,b)=>a-b)[1]:null]
        }))
      }
    }
    writeFileSync(file,JSON.stringify(summary,null,2)+'\n');
    return summary
  }
  save();
  for(let i=1;i<=3;i++){
    if(!bundle().equals(source))throw Error('The game build changed during the series. Stopping.');
    const name='desktop-'+i+'.json',path=join(folder,name);
    console.log('Chrome run '+i+' of 3');
    const result=launch(path);
    if(!existsSync(path))throw result.error||Error('No report from Chrome on run '+i+'. Stopping before another launch.');
    try{
      const data=JSON.parse(readFileSync(path,'utf8'));
      const r=desktopResult(data);
      if(!bundle().equals(source)||r.standaloneBytes!==source.length)throw Error('Game build changed');
      if(![0,1].includes(result.status))throw Error('Driver did not exit normally');
      const checks={...data.run.checks,coldLoad:data.cold.checks.coldLoad};
      const p99=r.levels.map(l=>l.ride.p99);
      runs.push({file:name,buffers:r.buffers,checks,metrics:{
        coldMs:r.coldVerified?r.coldMs:null,cachedMs:r.readyMs,actionP95:r.response.p95,rebuildP95:r.rebuild.p95,
        editorStalls:r.editor?.over50ms,editorMax:r.editor?.max,boardingStalls:r.boarding.over50ms,
        boardingMax:r.boarding.max,rideStalls:r.ride.over50ms,rideFps:r.ride.fps,blankFps:r.idleFps,
        worstRideP99:p99.every(Number.isFinite)?Math.max(...p99):null,allFiveMs:r.allFiveMs,
        preparedOpenings:r.openings??null,preparedHeightHits:r.heights??null,preparedHeightOptions:r.idleHeights??null
      }})
    }catch(error){runs.push({file:name,invalid:error.message})}
    if(i<3)save()
  }
  return save()
}

if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
  mkdirSync('Chrome-results',{recursive:true});
  const stamp=new Date().toISOString().replace(/[-:.]/g,'');
  const folder=mkdtempSync(resolve('Chrome-results','series-'+stamp+'-'));
  console.log('Results in '+folder);
  const summary=runThree(folder,path=>spawnSync(process.execPath,['benchmarks/browser.mjs',path],{
    stdio:'inherit',env:{...process.env,CHROME_CHANNEL:'chrome',PLAY_DEPS:resolve('.data/chrome-bench')}
  }));
  console.table(summary.runs.map(r=>({file:r.file,...(r.metrics??{invalid:r.invalid})})));
  if(summary.median)console.table(summary.median);
  console.log('Valid reports '+summary.valid+' of 3. See '+join(folder,'summary.json'));
  if(!summary.median){
    console.log('Medians require three valid runs with matching drawing-buffer sizes.');
    process.exitCode=1
  }else if(summary.runs.some(r=>Object.values(r.checks).some(v=>v!==true))){
    console.log('All three runs finished. Some performance targets were missed or could not be verified.');
    process.exitCode=1
  }
}
