import {gridFor,grids,levels,tops,noise} from './landforms.js';
import {pixels} from './bake.js';

const mix=(a,b,t)=>a+(b-a)*t,V=(x,y,z)=>({x,y,z});
function ease(x){const u=Math.max(0,Math.min(x,1));return u*u*(3-2*u)}

// For the model, cut the same terrain triangles along level sets. Flat tops
// and vertical sides meet at the identical interpolated shoreline vertices.
export function contours(map){
  const grid=gridFor(map,'model');
  const {nx,nz,w,d}=grids.model;
  let pos=new Float32Array(524288),colour=new Float32Array(pos.length),k=0;
  const grow=a=>{const out=new Float32Array(a.length*2);out.set(a);return out};
  // sRGB palette converted once. Keep the worker independent of Three.
  const paint=new Map();
  function linear(byte){
    const c=(byte&255)/255;
    return c<.04045?c*.0773993808:(c*.9478672986+.0521327014)**2.4
  }
  function point(a,y,c){
    if(!paint.has(c))paint.set(c,{r:linear(c>>16),g:linear(c>>8),b:linear(c)});
    const {r,g,b}=paint.get(c);
    if(k+3>pos.length){pos=grow(pos);colour=grow(colour)}
    pos[k]=a.x;colour[k++]=r;pos[k]=y;colour[k++]=g;pos[k]=a.z;colour[k++]=b
  }
  const between=(a,b,h)=>{
    const u=(h-a.y)/(b.y-a.y);return V(mix(a.x,b.x,u),h,mix(a.z,b.z,u))
  };
  function cut(poly,h,above){
    const out=[];
    let a=poly.at(-1),inside=(a.y>=h)===above;
    for(const b of poly){
      const inB=(b.y>=h)===above;
      if(inB!==inside)out.push(between(a,b,h));
      if(inB)out.push(b);
      a=b;inside=inB
    }
    return out
  }
  function wall(a,b,low,high,cb,ct){
    point(a,low,cb);point(a,high,ct);point(b,high,ct);
    point(a,low,cb);point(b,high,ct);point(b,low,cb)
  }
  function tile(a,b,c){
    const lo=Math.min(a.y,b.y,c.y),hi=Math.max(a.y,b.y,c.y);
    for(let i=0;i<levels.length;i++){
      const cutAt=levels[i],next=levels[i+1]??Infinity,h=tops[i];
      if(cutAt>hi)break;
      if(lo>=next)continue;
      let layer=[a,b,c];
      if(lo<cutAt)layer=cut(layer,cutAt,true);
      if(hi>=next)layer=cut(layer,next,false);
      for(let j=2;j<layer.length;j++){
        const tint=i===0?0xa2bd8c:i%2?0xaabd8f:0xb0c392;
        point(layer[0],h,tint);point(layer[j-1],h,tint);point(layer[j],h,tint)
      }
      for(let j=0;j<layer.length;j++){
        const p=layer[j],q=layer[(j+1)%layer.length];
        if(p.y===cutAt&&q.y===cutAt){
          const bottom=i?tops[i-1]:-1;
          wall(p,q,bottom,h-.29,0x89887d,0xcecabd);wall(p,q,h-.29,h,0x757d61,0xe1e3bd);
        }
        if((p.x===q.x&&Math.abs(q.x)===w/2)||(p.z===q.z&&Math.abs(q.z)===d/2)){
          wall(p,q,-1,h,0x968674,0xcfc5ae)
        }
      }
    }
  }
  const pts=[];
  for(let j=0;j<=nz;j++){
    const row=[];
    for(let i=0;i<=nx;i++){
      const x=w*(i/nx-.5),z=d*(j/nz-.5);
      row.push(V(x,grid.get(i,j),z))
    }
    pts.push(row)
  }
  for(let j=1;j<=nz;j++)for(let i=1;i<=nx;i++){
    const a=pts[j-1][i-1],b=pts[j][i-1],c=pts[j][i],e=pts[j-1][i];
    tile(a,b,c);tile(a,c,e)
  }
  const pigment=pixels(256,(u,v)=>{
    // Match the exact diagonal used to cut the maquette shoreline.
    const a=u*nx,b=(1-v)*nz,i=Math.min(nx-1,Math.floor(a)),j=Math.min(nz-1,Math.floor(b));
    const dx=a-i,dz=b-j,k=i+j*(nx+1),data=grid.values;
    const A=data[k],B=data[k+1],C=data[k+nx+1],D=data[k+nx+2];
    const h=dx>dz?A+(B-A)*dx+(D-B)*dz:A+(C-A)*dz+(D-C)*dx;
    const shallow=ease(1+h/5.6);
    const tint=.042*(noise(u*8,v*8)-.5);
    return [.077+.213*shallow+tint,.355+.244*shallow+tint,.369+.19*shallow+tint]
  });

  // Flat triangles with independent vertices. Compute from rounded positions
  // so the transferred normals agree with BufferGeometry's face normals.
  const normal=new Float32Array(k);
  for(let i=0;i<k;i+=9){
    const x=pos[i+6]-pos[i+3],y=pos[i+7]-pos[i+4],z=pos[i+8]-pos[i+5];
    const u=pos[i]-pos[i+3],v=pos[i+1]-pos[i+4],w=pos[i+2]-pos[i+5];
    const a=Math.fround(y*w-z*v),b=Math.fround(z*u-x*w),c=Math.fround(x*v-y*u);
    const scale=1/(Math.sqrt(a*a+b*b+c*c)||1);
    for(let j=i;j<i+9;j+=3){normal[j]=a*scale;normal[j+1]=b*scale;normal[j+2]=c*scale}
  }
  return {position:pos.subarray(0,k),colour:colour.subarray(0,k),normal,pigment}
}
