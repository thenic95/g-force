// The renderer can also construct the same scene without a worker (e.g.
// local file previews, restrictive content policies or an instant Ride).
export function prepareLandscape(id,patterns,onReady,preview=false){
  if(typeof BAKE_SOURCE==='undefined'||typeof Worker==='undefined')return null;
  let worker,url;
  const cancel=()=>{
    if(worker)worker.terminate();
    if(url)URL.revokeObjectURL(url);
    worker=url=null
  };
  try{
    url=URL.createObjectURL(new Blob([BAKE_SOURCE],{type:'text/javascript'}));
    worker=new Worker(url);
    worker.onmessage=({data})=>{if(worker){cancel();onReady(data)}};
    worker.onerror=event=>{event.preventDefault();if(worker){cancel();onReady(null)}};
    worker.postMessage({id,patterns,preview});
    return cancel
  }catch{cancel();return null}
}
