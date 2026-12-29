import {createHash} from 'node:crypto';
import {gzipSync} from 'node:zlib';
import {createServer} from 'node:http';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,mkdirSync} from 'node:fs';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {join,resolve} from 'node:path';
import {verify,leaderboard} from './src/scores.js';
import {challenge,challenges} from './src/engine.js';
export function service(path=':memory:'){
  const db=new DatabaseSync(path);
  db.exec('CREATE TABLE IF NOT EXISTS rides (course TEXT, player TEXT, score INTEGER, payload TEXT, PRIMARY KEY(course,player))');
  const add=db.prepare('INSERT INTO rides VALUES (?, ?, ?, ?) ON CONFLICT(course,player) DO UPDATE SET score=excluded.score,payload=excluded.payload WHERE excluded.score>rides.score');
  const get=db.prepare('SELECT payload FROM rides WHERE course=? ORDER BY score DESC LIMIT 100');
  return {close:()=>db.close(),query(method,id,data){
    if(!challenges.some(c=>c[0]===id)||id==='sandbox')throw Error('Invalid challenge');
    const key=challenge(id).key;
    if(method==='POST'){
      const entry=verify({...data,id});
      if(entry.key!==key)throw Error('Choose the matching level');
      add.run(key,entry.name.toLowerCase(),entry.score,JSON.stringify(entry));
    }else if(method!=='GET')throw Error('Invalid request');
    return leaderboard(get.all(key).map(r=>JSON.parse(r.payload)));
  }};
}
// The downloadable HTML remains self-contained. On HTTP the editor can
// boot as soon as the script arrives. Only the full-scale ride needs the
// three WebPs. Their content-addressed URLs survive code-only updates.
export function splitPage(source){
  const textures=new Map();
  const html=source.toString().replace(/data:image\/webp;base64,([A-Za-z0-9+/=]+)/g,(_,encoded)=>{
    const bytes=Buffer.from(encoded,'base64');
    const id=createHash('sha256').update(bytes).digest('hex');
    const path='/textures/'+id+'.webp';
    textures.set(path,bytes);
    return path
  });
  return {html,textures}
}
export function handler(api,source,launcher){
  const {html,textures}=splitPage(source),packed=gzipSync(html);
  // A new server process serves one immutable build for its lifetime.
  const etag='W/"'+Date.now().toString(36)+'-'+packed.length+'"';
  return async(req,res)=>{
    const send=(status,body,type='application/json')=>{
      res.writeHead(status,{'content-type':type+'; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff'});
      res.end(type==='application/json'?JSON.stringify(body):body)
    };
    try{
      const url=new URL(req.url,'http://localhost');
      if(req.method==='GET'&&textures.has(url.pathname)){
        const asset=textures.get(url.pathname);
        res.writeHead(200,{'content-type':'image/webp','content-length':asset.length,
          'cache-control':'public, max-age=31536000, immutable','x-content-type-options':'nosniff'});
        res.end(asset);return
      }
      if(launcher&&req.method==='GET'&&url.pathname==='/benchmark.html')return send(200,launcher,'text/html');
      if(req.method==='GET'&&['/','/index.html'].includes(url.pathname)){
        const headers={'content-type':'text/html; charset=utf-8','cache-control':'public, max-age=60, must-revalidate',
          'x-content-type-options':'nosniff',vary:'Accept-Encoding',etag};
        if(req.headers['if-none-match']===etag){
          res.writeHead(304,headers);res.end();return
        }
        const gzip=(req.headers['accept-encoding']||'').split(',').some(t=>/^gzip\s*(?:;\s*q=(?!0(?:\.0*)?$)[0-9.]+)?$/i.test(t.trim()));
        if(gzip)headers['content-encoding']='gzip';
        res.writeHead(200,headers);res.end(gzip?packed:html);return
      }
      if(url.pathname!=='/api/scores')return send(404,{error:'No such page'});
      let data=null;
      if(req.method==='POST'){
        if(!req.headers['content-type']?.startsWith('application/json'))return send(415,{error:'Use JSON'});
        const chunks=[];
        let size=0;
        for await(const buf of req){
          size+=buf.length;
          if(size>8000)return send(413,{error:'Track too large'});
          chunks.push(buf);
        }
        data=JSON.parse(Buffer.concat(chunks).toString('utf8'));
      }
      send(200,api.query(req.method,url.searchParams.get('id'),data));
    }catch(error){send(400,{error:error.message?.slice(0,100)||'Invalid entry'})}
  };
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
  const dir=fileURLToPath(new URL(typeof BUNDLED_GAME==='undefined'?'.':'../',import.meta.url));
  mkdirSync(join(dir,'.data'),{recursive:true});
  const api=service(join(dir,'.data','scores.sqlite'));
  const server=createServer(handler(api,readFileSync(join(dir,'dist','index.html')),readFileSync(join(dir,'dist','benchmark.html'))));
  const port=Number(process.env.PORT||19485),host=process.env.HOST||'127.0.0.1';
  server.listen(port,host,()=>console.log('G-FORCE listening on http://'+host+':'+server.address().port));
}
