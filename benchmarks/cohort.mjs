import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {series} from '../src/metrics.js';

// One first session per participant, supplemented by an observer's answers.
// Missing responses stay unknown. A crashed session must also be counted.
export function cohort(rows){
  if(rows.some(r=>r.source!=='study'||r.automated||r.rendering==='simulated'))throw Error('Use participant study reports only');
  const results={};
  function rate(key,target,choose,minimum=20){
    const sample=rows.map(choose).filter(v=>typeof v==='boolean');
    const hits=sample.filter(Boolean).length;
    const value=sample.length?100*hits/sample.length:null;
    results[key]={sample:sample.length,hits,missing:rows.length-sample.length,value,target,
      pass:sample.length<minimum||sample.length<rows.length?null:value>=target}
  }
  for(const [key,target] of Object.entries({unassisted:100,surprised:80,rankAttempt:40,shared:15,returned:30,recommend:85})){
    rate(key,target,r=>r.observations?.[key],key==='returned'?1000:20)
  }
  rate('firstWin',98,r=>r.cleared?.includes('link')??false,1000);
  rate('secondRide',90,r=>r.started?.includes('rise')??false);
  rate('allFive',65,r=>r.cleared&&new Set(r.cleared).size===5||false);
  rate('replay',50,r=>r.replay??false);
  rate('crashFree',99.9,r=>r.crashed==null?null:!r.crashed,1000);
  for(const [metric,target] of Object.entries({firstActionMs:2000,firstRideMs:5000,firstWinMs:25000,allFiveMs:300000})){
    const a=series(rows.map(r=>r[metric]).filter(Number.isFinite));
    results[metric]={...a,missing:rows.length-a.samples,target,pass:a.samples>=20?a.p95<target:null}
  }
  return results
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
  console.table(cohort(process.argv.slice(2).map(p=>JSON.parse(readFileSync(p,'utf8')))))
}
