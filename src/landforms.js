// The same immutable map definition drives the editor, full-scale mesh,
// shoreline shader, support placement and score verification.
export const sites={
  link:{
    name:'First Link',description:'Tap the marked spot to join the rails.',
    start:3,end:6,height:14,limit:8,lesson:'tap',guide:[[12,14,43]],
    rocks:[[16,20,18,16,14,-.33],[57,-31,30,23,43,.4],[124,4,19,18,28,.26],[-16,78,27,17,23,.4]]
  },
  rise:{
    name:'Rock Hop',description:'Raise the track above a low hill.',
    start:3,end:6,height:10,limit:8,lesson:'raise',guide:[[13,24,23]],
    rocks:[[13,23,24,24,19,.13],[14,-17,18,29,39,.2],[73,84,38,19,32,.14],[111,-16,15,34,32,-.4]]
  },
  pass:{
    name:'Split Ridge',description:'Find your own way around the ridge.',
    start:3,end:7,height:14,limit:8,guide:[[30,14,55]],
    rocks:[
      [30,23,26,21,21,-.19],[12,-9,34,32,49,.31],[29,-26,20,26,63,.08],
      [56,-18,28,21,33,-.46],[-30,62,31,23,24,.24],[113,5,21,29,39,.2]
    ]
  },
  narrows:{
    name:'The Narrows',description:'Thread the channel and pass through the gold arch.',
    start:3,end:9,height:15,limit:7,turn:[105,18,40],
    guide:[[0,15,0],[55,15,39],[105,18,40]],
    rocks:[
      [-6,31,30,31,54,.24],[17,52,26,29,39,.31],[16,-36,38,26,36,-.17],
      [56,-9,26,37,61,-.43],[89,13,26,19,29,.3],[125,60,22,22,44,.41],
      [154,26,20,36,34,.02],[-51,84,38,20,32,-.4]
    ]
  },
  divide:{
    name:'High Divide',description:'Clear the saddle and arch within €34,000.',
    start:3,end:12,height:18,limit:7,turn:[151,20,37],
    guide:[[19,36,24],[72,22,49],[117,18,58],[151,20,37],[164,22,-15],[127,19,-58],[57,27,-75]],
    rocks:[
      [-37,-39,19,21,34,.1],[18,25,35,47,28,.12],[17,-20,31,36,60,.13],[28,67,40,28,55,.21],
      [-23,54,24,17,33,.3],[108,30,23,28,42,-.22],[136,-18,25,24,38,-.3],
      [53,-68,27,22,19,.32],[72,-38,24,18,42,-.3]
    ]
  }
};
export const siteFor=id=>Object.hasOwn(sites,id)?sites[id]:null;
const clamp=(n,lo,hi)=>Math.max(lo,Math.min(hi,n));
// Periodic value noise makes the brushed and cast surfaces continuous around a tube.
export function noise(x,z,period=1024){
  const u=Math.floor(x),v=Math.floor(z);
  function hash(i,j){
    let h=Math.imul(i&(period-1),0x6a8a2359)^Math.imul(j&(period-1),0x542a2105);
    h=Math.imul(h^(h>>>16),0x45d9f3b);
    h=Math.imul(h^(h>>>16),0x45d9f3b);
    return ((h^(h>>>16))>>>0)/4294967296;
  }
  const fade=t=>t*t*(3-2*t);
  const a=fade(x-u),b=fade(z-v);
  return (hash(u,v)*(1-a)+hash(u+1,v)*a)*(1-b)+(hash(u,v+1)*(1-a)+hash(u+1,v+1)*a)*b
}
// Construction costs use the original bearing surface. Decorative contours
// can affect physical clearance without repricing a saved design.
export function foundation(x,z){
  // Low basin with a raised station headland, steep shoreline and a gorge beyond the return.
  const a=Math.sin(x*.085+z*.051)*1.5+Math.cos(z*.135-x*.09)*.89;
  const cliff=clamp((-x-109+a*1.8)*.047,0,1)*clamp((z+46)*.027,0,1)*clamp((78-z)*.042,0,1);
  const shore=Math.max((Math.abs(x)-157)*1.53,(Math.abs(z)-91)*1.55,
    (z-73+13*Math.sin(.037*x))*1.13,(-z-84+5*Math.sin(x*.076))*.85,0)+a;
  const ridges=Math.max(0,Math.abs(z)-153)*.26+Math.max(0,Math.abs(x)-212)*.23;
  // The lowest possible cap is 6 m. In the basin it cannot limit the bank.
  if(shore<=11)return Math.max(-5+shore,cliff*(60+.7*a)-4);
  const capHeight=11+20*clamp((-z-57)/68,0,1)+5*Math.sin(.046*x+z*.029);
  return Math.max(Math.min(-5+shore,capHeight+Math.min(36,ridges)),cliff*(60+.7*a)-4)
}
const lakeBed=(x,z)=>{
  const a=Math.sin(x*.085+z*.051)*1.5+Math.cos(z*.135-x*.09)*.89;
  // A rocky spur divides the drop from the return. The coves dip below the
  // waterline so the same height field can drive clearance, shores and depth.
  const spur=Math.min((-x-56+a*2.35)*.86,(-z-12+a)*2.21,(z+54+a)*2.53,43)-5;
  const island=12-Math.hypot((x-78)*.78,(z+38)*1.32)+a*1.6;
  const bank=21-Math.hypot((x-153)*.61,(z-82)*1.31)+a;
  const shelf=10-Math.hypot((x+58)*.56,(z-69)*.94)+a;
  return Math.max(foundation(x,z),spur,island,bank,shelf);
};

function ease(x){
  const u=clamp(x,0,1);return u*u*(3-2*u)
}
function geography(id){
  const site=siteFor(id);
  const formations=site?.rocks.map(([x,z,rx,rz,h,a])=>({x,z,rx,rz,h,c:Math.cos(a),s:Math.sin(a),range:1.55*Math.max(rx,rz)}))??[];
  function terrain(x,z){
    let h=lakeBed(x,z);
    if(!site)return h;
    let warp=NaN;
    for(const f of formations){
      const dx=x-f.x,dz=z-f.z;
      if(Math.abs(dx)>f.range||Math.abs(dz)>f.range)continue;
      if(isNaN(warp))warp=(noise(x*.072,z*.072)-.5)*.11+.036*Math.sin(x*.275-z*.12);
      const u=(f.c*dx-f.s*dz)/f.rx,v=(f.s*dx+f.c*dz)/f.rz;
      const r=Math.hypot(u,v)+warp;
      const rise=1-ease((r-.21)/.89);
      if(!rise){h=Math.max(h,-4);continue}
      h=Math.max(h,-4+(f.h+4)*rise + rise*(1.9*noise(x*.109,z*.12)-.94));
    }
    return h
  }
  function ridge(x,z){
    const rim=ease((Math.max(Math.abs(x)-176,Math.abs(z)-104))/93);
    const outcrop=ease((-z-89)/24)*ease((x-55)/29)*ease((136-x)/42);
    const span=ease((-z-87)/25)*ease((-88-x)/34);
    // Inside the valley most of the masks are exactly zero. In that case
    // their noise fields cannot change the -3 m floor.
    const peaks=rim?rim*(6+Math.max(0,noise(x*.012,z*.014)-.19)*91+noise(x*.043,z*.042)*18):0;
    const bank=Math.max(outcrop,span);
    const abutment=z>=-92.3?0:ease((-z-96+(noise(x*.067,z*.025)-.5)*7.4)/13)*Math.max(ease((x-55)/15),ease((-x-112)/18));
    return Math.max(terrain(x,z)+peaks,bank?bank*(48+noise(x*.072,z*.071)*21)-3:-3,
      abutment?abutment*(65+noise(x*.034,z*.062)*18)-3:-3);
  }
  function altitude(x,z){
    const h=ridge(x,z);
    if(h<=1)return h;
    const texture=(noise(.337*x,.249*z)-.5)*.84+(noise(x*.097,z*.1)-.5)*1.6;
    return h+texture*ease((h-1)/5)
  }
  function modelHeight(x,z){
    return shelf(ridge(x,z))
  }
  return {id,site,terrain,ridge,altitude,modelHeight}
}
export const levels=[.06,5.6,10,14,19,24,30,37,43,48,55.8,62.2,69];
export const tops=levels.map(h=>h<1?1.9:h+.75);
export function shelf(h){
  // The majority of route samples are over open water.
  if(h<levels[0])return 0;
  for(let i=levels.length-1;i>=0;i--)if(h>=levels[i])return tops[i];
  return 0
}
const maps=new Map();
export function landscapeFor(id){
  const key=siteFor(id)?id:'lake';
  if(!maps.has(key))maps.set(key,geography(key));
  return maps.get(key)
}
export const {terrain,ridge,altitude,modelHeight}=landscapeFor('lake');

// Match the two triangle grids exactly. The editor cuts a flat contour out of
// each triangle, while the full-scale plane uses the opposite diagonal.
export const grids={
  ride:{w:600,d:474,nx:350,nz:272},model:{w:380,d:256,nx:136,nz:96}
};
// Only sample vertices needed by the first clearance sweep. Later the
// detailed mesh reuses the same heights, including their float rounding.
export function gridFor(map,kind){
  const key=kind+'Heights';
  if(map[key])return map[key];
  const {w,d,nx,nz}=grids[kind],stride=nx+1;
  const height=kind==='model'?map.ridge:map.altitude;
  const values=new Float32Array(stride*(nz+1)).fill(NaN);
  const get=(i,j)=>{
    const k=j*stride+i;
    if(Number.isNaN(values[k]))values[k]=height(w*(i/nx-.5),d*(j/nz-.5));
    return values[k]
  };
  return map[key]={get,values}
}
function sampler({w,d,nx,nz},grid,model){
  const n=nx+1,{values:data,get}=grid;
  return (x,z)=>{
    const u=(x/w+.5)*nx,v=(z/d+.5)*nz;
    if(u<0||u>=nx||v<0||v>=nz)return -20;
    const i=Math.floor(u),j=Math.floor(v),a=u-i,b=v-j,k=i+j*n;
    if(Number.isNaN(data[k]+data[k+1]+data[k+n]+data[k+n+1])){
      get(i,j);get(i+1,j);get(i,j+1);get(i+1,j+1)
    }
    const A=data[k],B=data[k+1],C=data[k+n],D=data[k+n+1];
    if(model)return shelf(a>b?A+(B-A)*a+(D-B)*b:A+(C-A)*b+(D-C)*a);
    return a+b<=1?A+(B-A)*a+(C-A)*b:D+(C-D)*(1-a)+(B-D)*(1-b)
  }
}
export function floorFor(id){
  const map=landscapeFor(id);
  if(!map.floor){
    const model=sampler(grids.model,gridFor(map,'model'),true),ride=sampler(grids.ride,gridFor(map,'ride'),false);
    map.floor=(x,z)=>Math.max(0,model(x,z),ride(x,z))
  }
  return map.floor
}
