import {basinData} from './basin.js';
import {noise,landscapeFor,gridFor} from './landforms.js';

// Data only. Both the worker and the synchronous fallback use these functions.
// Never transfer a live THREE object or a buffer used by the active editor.
export const houses=[[-141,66,1.15],[-82,105,1.31],[128,113,1.37],[165,58,1.17],[160,-98,1.34],[-161,-104,1.25],[-91,-34,1.08],[73,-37,.76]];
const tau=Math.PI*2,clamp=(n,a,b)=>Math.max(a,Math.min(n,b));
function seed(n){return ()=>((n=(Math.imul(n,1664525)+1013904223)>>>0)/4294967296)}
export function scatter(map,real){
  const r=seed(957),items=[],stones=[];
  const height=real?map.altitude:map.modelHeight;
  for(let k=0;k<(real?20100:385);k++){
    const x=(r()-.5)*(real?518:374),z=(r()-.5)*(real?397:248),h=height(x,z);
    if(h<1.6||h>142||x< -125&&x> -172&&z<44&&z>7)continue;
    if(z< -86&&z> -121&&x>74&&x<107)continue;
    if(z< -102&&z> -121&&x> -123&&x<70)continue;
    if(houses.some(([a,c,s])=>Math.abs(a-x)<6*s&&Math.abs(z-c)<6*s))continue;
    const gradient=Math.abs(height(x+2,z)-h)+Math.abs(height(x,z+2)-h);
    if(real&&gradient>4.6&&r()<.925)continue;
    const far=Math.abs(x)>212||Math.abs(z)>143;
    if(k>13400&&!far&&h<27)continue;
    const thickness=noise(x*.032,z*.028);
    if(!far&&thickness<.29&&r()<.76)continue;
    const size=real?(4.3+r()*13.8)*(.66+thickness*.64)*(gradient>4?.71:1):7.9+r()*6.81;
    const light=real?clamp(.91+(h-height(x+5,z-2.6))*.07,.45,1.24):1;
    const shade=r(),level=(.81+thickness*.42+r()*.43)*light;
    items.push(x,z,h,size,r()*tau,shade,level,.5+r()*.21)
  }

  if(real){
    for(let i=0;i<11400;i++){
      const x=(r()-.5)*410,z=(r()-.5)*281,h=height(x,z);
      if(h< -1.65||h>64)continue;
      if(houses.some(([cx,cz,size])=>Math.abs(cx-x)<7*size&&Math.abs(cz-z)<6*size))continue;
      const slope=Math.abs(h-height(x+2,z))+Math.abs(h-height(x,z+2));
      if(slope<2.1&&h>2.9)continue;
      if(x< -130&&z>-30&&z<41&&h>49)continue;
      const big=h>6&&slope>3,sz=(.22+r()**2*(big?3.9:1.75));
      // Keep the solid part of a crag inside the surveyed clearance volume.
      stones.push(i%3,.83+.67*r(),x,h-.16*sz,z,sz*(1.09+r()*.6),sz*(.74+r()*.41),sz*.89,.4+r()*.46);
    }
  }
  return {trees:new Float64Array(items),stones:new Float64Array(stones)}
}
export function pixels(n,draw){
  const pixels=new Uint8Array(n*n*4);
  for(let i=0;i<n*n;i++){
    const c=draw((i%n)/n,Math.floor(i/n)/n,i);
    for(let k=0;k<4;k++)pixels[i*4+k]=Math.round(255*clamp(c[k]??1,0,1))
  }
  return pixels
}
export function grain(kind){
  return pixels(256,(x,y)=>{
    const dots=noise(x*256,y*256,256);
    const wide=noise(x*8,y*8,8),grit=noise(x*64,y*64,64);
    let value=.74+wide*.12+grit*.08+dots*.06;
    if(kind==='timber'){
      const w=y+.005*Math.sin(tau*x*3)+.009*wide;
      value=.55+.19*wide+.11*grit+.08*dots+.057*Math.sin(tau*w*91);
    }
    if(kind==='steel')value=.69+.13*noise(x*32,y*256,32)+.1*dots+.08*Math.sin(tau*y*61);
    if(kind==='rubber')value=.59+.19*dots+.22*grit;
    if(kind==='concrete')value=.63+.12*wide+.11*grit+.09*dots-(dots<.054?.18:0);
    if(kind==='paint')value=.86+.06*wide+.04*grit+.04*dots-(grit<.075&&dots<.08?.29:0);
    return [value,value,value]
  });
}
function rippleMap(){
  const n=256;
  // Sum periodic ripples in a height field, then sample its derivatives. The
  // longer wave fronts run down the valley with a finer crosswind on top.
  function height(x,y){
    x+=1;y+=1;
    return noise(x*12,y*64,4)*.69+noise(x*32,y*128,32)*.34
     +.25*noise(x*64,y*16,16)+.096*noise(x*128,y*192,64);
  }
  return pixels(n,(x,y)=>{
    const dx=height(x+1/n,y)-height(x-1/n,y);
    const dy=height(x,y+1/n)-height(x,y-1/n);
    return [.5+dx*.32,.5+dy*.2,1]
  })
}

export function waterPixels({terrain}){
  const extentX=446,extentZ=312;
  const depth=pixels(384,(u,v)=>{
    const x=(u-.5)*extentX,z=(v-.5)*extentZ;
    const floor=terrain(x,z),slow=noise(x*.034,z*.034),fast=noise(x*.3,z*.3);
    const shallow=clamp(1+floor/7,0,1);
    const foam=Math.exp(-.012*((x-91)**2+(z+84)**2));
    return [shallow,slow*.71+fast*.29,foam]
  });
  const foam=pixels(256,(x,t)=>[noise(x*64,t*8,8),noise(x*128,t*32,32),noise(x*8,t*4,4)]);
  return {depth,foam,ripple:rippleMap()}
}
export function bake(id,withPatterns=true){
  const map=landscapeFor(id),{values}=gridFor(map,'ride');
  const out={heights:values,...basinData(map),...scatter(map,true),...waterPixels(map)};
  if(withPatterns)for(const kind of ['paint','steel','concrete','rubber','timber'])out[kind]=grain(kind);
  return out
}
