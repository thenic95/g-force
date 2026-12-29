import {grids,gridFor,noise} from './landforms.js';

const clamp=(x,a,b)=>Math.max(a,Math.min(x,b));
function ease(x){const u=clamp(x,0,1);return u*u*(3-2*u)}
function palette(hex){
  return [16,8,0].map(shift=>{
    const c=((hex>>shift)&255)/255;
    return c<.04045?c*.0773993808:(c*.9478672986+.0521327014)**2.4
  })
}

// Build the exact XZ plane directly into transferable storage. Avoid
// expanding the same 95,823 points into JS arrays on the rendering thread.
export function basinData(map){
  const {w,d,nx,nz}=grids.ride,stride=nx+1;
  const {get,values}=gridFor(map,'ride'),count=values.length;
  const position=new Float32Array(count*3),normal=new Float32Array(count*3);
  const color=new Float32Array(count*3),uv=new Float32Array(count*2),faces=new Uint32Array(nx*nz*6);
  for(let j=0,k=0;j<=nz;j++)for(let i=0;i<=nx;i++,k+=3){
    position[k]=i*(w/nx)-w/2;position[k+1]=get(i,j);position[k+2]=j*(d/nz)-d/2
  }
  const warm=palette(0xf4eee5),grass=palette(0x9ca86e),pine=palette(0x344c39);
  for(let i=0;i<count;i++){
    const x=position[3*i],z=position[3*i+2],h=values[i],u=i%stride;
    const left=u?i-1:i,right=u<nx?i+1:i,top=i>=stride?i-stride:i,base=i+stride<count?i+stride:i;
    const dx=(values[right]-values[left])*nx/(2*w),dz=(values[base]-values[top])*nz/(2*d);
    const slope=Math.sqrt(dx*dx+dz*dz);
    const far=ease((Math.max(Math.abs(x)-165,Math.abs(z)-101))/58);
    const vegetation=Math.max(ease((1.14-slope)*1.45),far*.91)*ease((h-1)/4.3);
    const hue=noise(x*.068,z*.068);
    const avg=i<2*stride||i+2*stride>=count?h:
      (values[u<2?left:i-2]+values[u>nx-2?right:i+2]+values[i-2*stride]+values[i+2*stride])*.25;
    const ao=clamp(1.06+(h-avg)*.056,.52,1);
    const lum=ao*(.88+.34*hue)*(1-.24*far);
    for(let k=0;k<3;k++){
      const cover=grass[k]+(pine[k]-grass[k])*hue;
      color[3*i+k]=(warm[k]+(cover-warm[k])*vegetation)*lum
    }
    uv[2*i]=(x+.21*h)*.078;uv[2*i+1]=(z+.74*h)*.078
  }
  // Accumulate area-weighted face normals in the same order as Three.
  let at=0;
  function face(i,j,k){
    faces[at++]=i;faces[at++]=j;faces[at++]=k;
    i*=3;j*=3;k*=3;
    const x=position[k]-position[j],y=position[k+1]-position[j+1],z=position[k+2]-position[j+2];
    const u=position[i]-position[j],v=position[i+1]-position[j+1],w=position[i+2]-position[j+2];
    const a=y*w-z*v,b=z*u-x*w,c=x*v-y*u;
    normal[i]+=a;normal[i+1]+=b;normal[i+2]+=c;
    normal[j]+=a;normal[j+1]+=b;normal[j+2]+=c;
    normal[k]+=a;normal[k+1]+=b;normal[k+2]+=c
  }
  for(let j=0;j<nz;j++)for(let i=0;i<nx;i++){
    const a=j*stride+i,b=a+stride;
    face(a,b,a+1);face(b,b+1,a+1)
  }
  for(let i=0;i<normal.length;i+=3){
    const x=normal[i],y=normal[i+1],z=normal[i+2],s=1/(Math.sqrt(x*x+y*y+z*z)||1);
    normal[i]*=s;normal[i+1]*=s;normal[i+2]*=s
  }
  return {position,normal,color,uv,faces}
}
