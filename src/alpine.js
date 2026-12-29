import {terrainVisibility} from './visibility.js';
import {houses,waterPixels} from './bake.js';
import {gridFor} from './landforms.js';
import {primeFinishes} from './finishes.js';
import {land,rockFace} from './topography.js';
import {hardware} from './finishes.js';
import {T,box,attach,mesh,Batch,lighting} from './mesh.js';
import {V,clamp} from './engine.js';
import {forest} from './forest.js';
import {lake,waterfall} from './lake.js';

function landscape(scene,real,assets,map,data){
  const b=new Batch(),height=real?map.altitude:map.modelHeight;
  const clearTrees=forest(scene,real,assets,map,data);
  const rustic=real?hardware().wood:0xf8f2e7;
  function chalet(x,z,h,s){
    const y=h+s*2;
    b.block(real?0x887967:0xc2b7a3,x,h-4.1*s,z,8.17*s,8.7*s,6.14*s);
    if(real)for(const dir of [-1,1]){
      b.block(0x302a23,x+dir*4.06*s,y+.65*s,z, .16*s,1.42*s,1.52*s);
      b.block(0xf6ebdf,x+dir*4.15*s,y+.65*s,z, .07*s,1.47*s,.084*s)
    }
    if(real){
      b.block(rustic,x,y+1.26*s,z,8.11*s,1.76*s,6.05*s);
      b.block(0x745d50,x-2.35*s,y+4.51*s,z+1.47*s,.95*s,3*s,1.1*s)
    }
    b.block(real?0xf9e4c4:0xf6ebd6,x,y,z,8*s,5*s,6*s);
    for(const dir of [-1,1]){
      const q=new T.Quaternion().setFromAxisAngle(V(0,0,1),-dir*.501);
      b.add(box,real?0x713623:0xd9cdb8,V(x+dir*2.35*s,y+3.45*s,z),V(5.57*s,.6*s,7.88*s),q);
      if(real){
        for(let j=-1;j<2;j++)b.block(0x463b2f,x+s*j*2.46,y+.42*s,z+dir*3.025*s,1.12*s,1.49*s,.21*s);
        b.block(0x623826,x,y-s,z+dir*3.1*s,8.52*s,.32*s,.89*s);
        for(let i=0;i<8;i++)b.block(0x915332,x+(i-3.5)*s,y-s*.5,z+dir*3.62*s,.13*s,s,.17*s);
        b.block(0x663722,x,y,z+dir*3.63*s,8.35*s,.104*s,.18*s);
      }
    }
    b.block(real?0x753827:0xefdec0,x,y+3.055*s,z,5.28*s,1.67*s,5.96*s);
  }
  for(const [x,z,k] of houses)chalet(x,z,height(x,z)-.35,k);
  // Railway viaduct and cascading falls behind the reservoir.
  const y=53;
  const masonry=real?rockFace(assets.rock,0xe3daca):0xc4bda9;
  for(let i=0;i<7;i++){
    const x=-107+26*i,span=10.6;
    b.block(masonry,x,y-3,-110,26,6,6.18);
    b.block(0xc2b8a2,x,y+.31,-110,26,.69,6.92);
    b.block(masonry,x-13,23,-110,4.84,48.2,5.98);
    const shape=new T.Shape();
    shape.moveTo(-span,0);shape.lineTo(-span,-span);shape.absarc(0,-span,span,Math.PI,0,true);shape.lineTo(span,0);shape.closePath();
    const arches=mesh(scene,new T.ExtrudeGeometry(shape,{depth:6,bevelEnabled:false,curveSegments:12}),masonry,x,y-6,-113);
    const uv=arches.geometry.attributes.uv;
    for(let j=0;j<uv.count;j++)uv.setXY(j,uv.getX(j)/13,uv.getY(j)/13)
    arches.castShadow=true;
    if(real){
      b.block(0x413631,x,y+1.51,-107,.11,1.8,.11);
      b.block(0x49362c,x,y+2.42,-107,26,.17,.138);
      for(let i=-6;i<=6;i++)b.block(0x443630,x+2*i,y+1.51,-107,.12,1.8,.12)
    }
    if(real){
      for(let j=0;j<13;j++){
        const ang=Math.PI/13*(j+.5);
        b.add(box,0xb7b2a1,V(x+11.47*Math.cos(ang),y-6-span+11.47*Math.sin(ang),-106.9),V(1.59,2.4,.51),new T.Quaternion().setFromAxisAngle(V(0,0,1),ang));
      }
    }
  }
  b.block(0xafa898,62,23,-110,5,50,6);
  for(const [x,sign] of [[-120,-1],[62,1]]){
    b.block(masonry,x+sign*5,36,-110,10.6,34,8.48);
    b.block(masonry,x+sign*9,59.42,-110,12,2.58,10.63);
    for(const z of [-114,-106])b.block(masonry,x+sign*9,55.58,z,12,5.61,2.41);
    b.block(0x262525,x+sign*14,55.48,-110,.3,5.2,6.99);
    if(real){
      for(const z of [-113.81,-106.19])b.block(0xb9ae9d,x+sign*3.1,55.61,z,.58,5.86,1.96);
      b.block(0x9f9b8e,x+sign*3.1,58.76,-110,.79,1.14,10.79)
    }
  }
  // Light rail crossing the valley. The outer sections of the line enter the
  // two hills, giving the train a concealed place to start its next crossing.
  const railcars=attach(scene,new T.Group()),cable=attach(scene,new T.Group());
  if(real){
    const train=new Batch();
    for(let i=0;i<4;i++){
      const x=-i*13.85;
      train.block(0x631c13,x,54.44,-110,13.23,1.14,3.09);
      train.block(0xce3b23,x,55.66,-110,13.53,2.77,3.16);
      train.block(0xece4d8,x,55.84,-110,13.59,1.28,3.21);
      train.block(0x2d3f48,x,57.16,-110,13.54,.34,3.15);
      for(let j=0;j<8;j++)train.block(0x263645,x-5.5+1.57*j,55.89,-110,1.26,.92,3.24);
      for(const sign of [-1,1])train.block(0x383735,x+4.3*sign,53.87,-110,2.42,.51,2.91)
    }
    train.finish(railcars);
    for(const z of [-110.78,-109.22])b.block(0x616664,-27,53.7,z,204,.143,.131);
    const line=u=>V(-182+u*395,88+28*u-13*Math.sin(Math.PI*u),-113+u*48);
    for(const u of [.035,.952]){
      const head=line(u),foot=head.clone();foot.y=height(foot.x,foot.z)-1;
      b.rod(0x41494b,foot,head,.655);
      b.rod(0x353837,head.clone().add(V(0,0,-3)),head.clone().add(V(0,0,3)),.47)
    }
    for(let j=0;j<39;j++)b.rod(0x333333,line(j/39),line((j+1)/39),.072);
    for(let j=0;j<7;j++){
      const obj=attach(cable,new T.Group()),pod=new Batch();
      pod.block(0x262d30,0,-1.07,0,.115,2.16,.13);
      pod.block(0xdd8c1f,0,-3.49,0,3.5,2.88,2.96);
      pod.block(0x274251,0,-3.22,0,3.58,1.71,3.02);
      pod.block(0xdec19a,0,-2.14,0,3.72,.24,3.17);
      for(const x of [-1,0,1])pod.block(0x142126,x*1.72,-3.24,0,.105,1.83,3.09);
      pod.finish(obj);obj.userData.line=line
    }
  }
  b.finish(scene);
  const cascade=waterfall(scene,real,data);
  function animate(t,eye){
    if(!real)return;
    cascade(t,eye);
    const u=((t+21)%52)/52;
    railcars.position.x=-245+u*490;
    railcars.visible=railcars.position.x>=-153&&railcars.position.x<137;
    cable.children.forEach((cab,i)=>cab.position.copy(cab.userData.line((i/7+t*.006)%1)))
  }
  return {clearTrees,animate}
}
function sky(scene,texture){
  texture.wrapS=T.MirroredRepeatWrapping;
  const sphere=new T.SphereGeometry(900,96,60);
  const uv=sphere.attributes.uv;
  for(let i=0;i<uv.count;i++){
    const v=uv.getY(i);
    uv.setXY(i,uv.getX(i)*2+.22,clamp(.525+(v-.5)*2.48,0,1))
  }
  const m=new T.MeshBasicMaterial({map:texture,side:T.BackSide,depthWrite:false,fog:false,toneMapped:false});
  m.onBeforeCompile=shader=>{
    shader.vertexShader='varying vec3 skyLocal;\n'+shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n skyLocal=position;');
    shader.fragmentShader='varying vec3 skyLocal;\n'+shader.fragmentShader.replace('#include <map_fragment>',`#include <map_fragment>
    vec3 ray=normalize(skyLocal);
    float facing=max(0.,dot(ray,normalize(vec3(.74,.87,-.39))));
    vec3 clearSky=mix(vec3(.398,.638,.887),vec3(.066,.234,.536),smoothstep(.22,1.,ray.y));
    diffuseColor.rgb=mix(diffuseColor.rgb,clearSky,smoothstep(.86,1.,vMapUv.y));
    float haze=.205*(1.-smoothstep(.01,.37,ray.y));
    diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.44,.576,.713),haze);
    diffuseColor.rgb+=vec3(1.,.809,.541)*(.28*pow(facing,14.)+2.6*pow(facing,380.)+11.*pow(facing,15000.));`)
  };
  const backdrop=mesh(scene,sphere,m);backdrop.castShadow=false;backdrop.renderOrder=-10;
  return backdrop;
}
export function environment(real,assets,map,data){
  if(!real&&data?.rideHeights)gridFor(map,'ride').values.set(data.rideHeights);
  if(!real&&data?.modelHeights)gridFor(map,'model').values.set(data.modelHeights);
  if(real){
    data??=waterPixels(map);
    if(data.heights)gridFor(map,'ride').values.set(data.heights);
    primeFinishes(data)
  }
  const s=new T.Scene();
  s.background=new T.Color(real?0x94c4eb:0x34404c);
  if(real)s.fog=new T.FogExp2(0x84a8c6,.00129);
  const sun=lighting(s,real);
  const canopy=real?sky(s,assets.alps):null;
  if(real&&assets.probe){
    s.environment=assets.probe;s.environmentIntensity=.61
  }else if(real){
    const env=assets.alps.clone();
    env.mapping=T.EquirectangularReflectionMapping;
    // PMREM only needs a small irradiance source. Keep the sky texture
    // itself sharp, and avoid convolving the whole panorama at boot.
    if(typeof document!=='undefined'){
      const small=document.createElement('canvas');
      small.width=512;small.height=256;
      const resize=()=>{
        if(!assets.alps.image?.width)return;
        try{
          small.getContext('2d').drawImage(assets.alps.image,0,0,512,256);
          env.source=new T.TextureSource(small)
        }catch{
          // A missing second drawing context only disables downsampling.
          env.source=assets.alps.source
        }
        env.needsUpdate=true
      };
      if(assets.alps.image?.width)resize();else assets.alps.userData.ready?.then(resize)
    }
    env.needsUpdate=true;
    s.environment=env;s.environmentIntensity=.61;
    // The app owns one panorama and one prefiltered lighting map across
    // levels. Standalone scene callers still own and dispose their probe.
    if(assets.probe===null)assets.probe=env;
  }
  land(s,real,assets,map,data);
  const detail=landscape(s,real,assets,map,data);
  const surface=real?lake(s,map,data):null;
  if(surface){
    // Share all vertex attributes with the visible terrain. Water distorts
    // the reflection, so each two-by-two patch can share one pair of faces.
    const basin=s.getObjectByName('Limestone basin'),full=basin.geometry;
    const reduced=new T.BufferGeometry(),indices=[];
    const {widthSegments:nx,heightSegments:nz}=full.parameters;
    for(const [name,attribute] of Object.entries(full.attributes))reduced.setAttribute(name,attribute);
    for(let j=0;j<nz;j+=2)for(let i=0;i<nx;i+=2){
      const a=i+(nx+1)*j,b=a+(nx+1)*2;
      indices.push(a,b,a+2,b,b+2,a+2)
    }
    reduced.setIndex(indices);
    terrainVisibility(basin,reduced);
    const reflect=surface.onBeforeRender;
    surface.onBeforeRender=function(...args){
      basin.geometry=reduced;
      try{reflect.apply(this,args)}finally{basin.geometry=full}
    };
    full.addEventListener('dispose',()=>reduced.dispose())
  }
  function dispose(){
    const resources=new Set();
    s.traverse(o=>{
      if(o.isInstancedMesh)resources.add(o);
      if(o.geometry&&!o.geometry.userData.keep)resources.add(o.geometry);
      if(o.material&&!o.material.userData.keep){
        resources.add(o.material);
        if(o.material.map?.isDataTexture&&!o.material.name)resources.add(o.material.map)
      }
    });
    if(surface){
      const u=surface.material.uniforms;
      resources.add(u.normalSampler.value);resources.add(u.lakeBed.value);
      u.mirrorSampler.value.renderTarget?.dispose()
    }
    for(const obj of resources)obj.dispose();
    sun.shadow.dispose();if(s.environment!==assets.probe)s.environment?.dispose()
  }
  let shadowTime=-Infinity;
  return {scene:s,canopy,sun,surface,dispose,map,clearTrees:detail.clearTrees,animate(t,pos){
    // The light and mountain shadows are stationary. Only update for the
    // moving train, railway and gondolas, independently of display refresh.
    if(real&&Math.abs(t-shadowTime)>=1/22){sun.shadow.needsUpdate=true;shadowTime=t}
    if(surface){canopy.position.copy(pos);surface.material.uniforms.time.value=t*.87}
    detail.animate(t,pos)
  }}
}
