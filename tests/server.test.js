import test from 'node:test';
import assert from 'node:assert/strict';
import {Readable} from 'node:stream';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {handler,service} from '../server.mjs';
import {starter,encode,challenge} from '../src/engine.js';
import {rivals,verify} from '../src/scores.js';
const goal=challenge();
const entry={name:'Taylor',id:'link',key:goal.key,code:rivals(goal)[1].code,score:1000000};
test('SQLite persists verified personal bests and isolates challenges',()=>{
  const dir=mkdtempSync(join(tmpdir(),'gforce-test-')),path=join(dir,'scores.sqlite');
  let db=service(path);
  try{
    assert.deepEqual(db.query('GET','link'),[]);
    assert.equal(db.query('POST','link',entry)[0].score,verify(entry).score);
    const other={...rivals(goal)[0],name:'TAYLOR'};
    db.query('POST','link',other);db.query('POST','link',entry);
    db.close();db=service(path);
    const best=db.query('GET','link');
    assert.equal(best.length,1);assert.equal(best[0].score,Math.max(verify(entry).score,other.score));
    assert.deepEqual(db.query('GET','rise'),[]);
    assert.throws(()=>db.query('POST','sandbox',entry));
    assert.throws(()=>db.query('POST','link',{...entry,key:'old'}));
  }finally{db.close();rmSync(dir,{recursive:true,force:true})}
});
test('HTTP handler serves the game, recomputes submitted scores and handles invalid entries',async()=>{
  const api=service(),respond=handler(api,'<html>game</html>');
  async function request(url,method='GET',data=null){
    const req=Readable.from(data?[Buffer.from(JSON.stringify(data))]:[]);
    Object.assign(req,{method,url,headers:{'content-type':'application/json'}});
    const result={};await respond(req,{writeHead:n=>result.status=n,end:s=>result.body=s});return result
  }
  try{
    const url='/api/scores?id=link';
    assert.equal((await request('/')).body,'<html>game</html>');
    assert.equal((await request('/bad')).status,404);
    assert.equal((await request(url,'POST',entry)).status,200);
    assert.equal(JSON.parse((await request(url)).body)[0].score,verify(entry).score);
    assert.equal((await request(url,'POST',{...entry,code:'bad'})).status,400);
    assert.equal((await request(url,'POST',{...entry,code:'a'.repeat(8001)})).status,413)
  }finally{api.close()}
});
test('terrain rankings check the chosen map and reject a track drawn through rock',()=>{
  const db=service();
  try{
    for(const id of ['link','rise','pass','narrows','divide']){
      const route=rivals(challenge(id))[0];
      assert.throws(()=>db.query('POST',id,{...route,code:encode(starter())}),/Terrain contact/);
      assert.deepEqual(db.query('GET',id),[]);
      assert.equal(db.query('POST',id,{...route,score:999999})[0].score,route.score)
    }
    assert.throws(()=>db.query('GET','daily'))
  }finally{db.close()}
});
