import {challenge,challenges,simulate,layout,encode,decode,today,node,initialRoute} from './engine.js';
export function verify(data,day=today()){
  if(!data||typeof data.name!=='string'||!/^[\p{L}\p{N} _.-]{1,18}$/u.test(data.name.trim()))throw Error('Use 1–18 letters, spaces or numbers');
  if(!challenges.some(c=>c[0]===data.id)||data.id==='sandbox')throw Error('Select a ranked challenge');
  const goal=challenge(data.id,day);
  if(data.key!==goal.key)throw Error('The score belongs to a different level.');
  const track=layout(decode(data.code)),run=simulate(track,goal);
  if(!run.valid)throw Error(run.issues[0]?.text||'Ineligible ride');
  return {name:data.name.trim(),key:goal.key,id:goal.id,code:encode(track.nodes),score:run.score,
    speed:+run.maxSpeed.toFixed(1),air:+run.air.toFixed(2),peak:+run.maxG.toFixed(2),cost:track.cost,day};
}
export function leaderboard(list){
  const best=new Map();
  for(const entry of list){
    const who=(entry.demo?'demo:':'p:')+entry.name.toLowerCase();
    if(!best.has(who)||entry.score>best.get(who).score)best.set(who,entry);
  }
  return [...best.values()].sort((a,b)=>b.score-a.score||a.cost-b.cost||a.name.localeCompare(b.name)).slice(0,40);
}
const cache=new Map();
export function rivals(goal){
  if(cache.has(goal.key))return cache.get(goal.key);
  const items=[];
  if(!goal.site)return [];
  const paths={
      link:[['Skipper',[[11,14,47]]],['Pip',[[16,14,37]]]],
      rise:[['Summit',[[13,26,23]]],['Pine',[[13,22,23]]]],
      pass:[
        ['Fjord',[[30,14,55]]],
        ['Kite',[[22,29,25],[62,21,42]]],
        ['Ibex',[[-10,22,17],[28,32,28],[79,21,43]]]
      ],
      narrows:[
        ['Kestrel',[[-8,14,-4],[38,16,30],[86,18,47],[118,22,32,-35],[131,22,-5,-54]]],
        ['Swift',[[-8,15,-4],[38,15,30],[86,15,47],[116,15,34],[130,15,-5]]]
      ],
      divide:[
        ['Orion',[[-16,22,10],[21,36,25],[67,20,45],[104,17,62],[146,17,46],[161,20,-7],[130,20,-54],[73,22,-77],[28,26,-76]]],
        ['Tatra',[[19,36,24],[72,22,49],[117,18,58],[151,22,35],[164,22,-15],[127,19,-58],[57,27,-75]]]
      ]
    };
  for(const [name,path] of paths[goal.id]){
    const n=initialRoute(goal);n.splice(goal.site.start+1,0,...path.map(node));
    items.push({...verify({name,id:goal.id,key:goal.key,code:encode(n)},goal.day),demo:true})
  }
  cache.set(goal.key,items);return items
}
