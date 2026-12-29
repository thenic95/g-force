import * as T from 'three';
import {V,clamp} from './engine.js';

// The two scales share a camera. The wave travels across the actual model
// surface from the station, so changing the editor angle also changes the reveal.
export function revealAmount(progress){
  const u=clamp((progress-.115)/.29,0,1);
  return u*u*(3-2*u)
}
const vertexShader=`
varying vec2 coord;
void main(){
  coord=position.xy*.5+.5;
  gl_Position=vec4(position.xy,0.,1.);
}`;
const shared=`
varying vec2 coord;
uniform sampler2D frame,rangeMap;
uniform vec2 pixel;
uniform vec3 sunlight;
uniform float aspect,world;
float luma(vec3 x){return dot(x,vec3(.2126,.7152,.0722));}
`;
// Quarter resolution. Integrate sky visibility towards the projected sun,
// then combine it with filtered highlights. Shafts end at solid occluders.
const lightSource=shared+`
void main(){
  vec3 glow=vec3(0.);
  for(int i=0;i<4;i++){
    vec2 k=vec2(float(i/2),float(i-2*(i/2)))-.5;
    vec3 c=texture2D(frame,coord+pixel*k*2.).rgb;
    glow+=min(c,vec3(4.))*smoothstep(.60,1.7,luma(c));
  }
  float light=0.;
  if(sunlight.z>.0 && world>.0){
    vec2 ray=sunlight.xy-coord;
    float d=length(ray*vec2(aspect,1.));
    float jitter=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.005837))));
    if(d<.95){
      for(int i=0;i<14;i++){
        float f=(float(i)+jitter)/14.;
        vec2 p=coord+ray*f;
        float edge=min(min(p.x,p.y),min(1.-p.x,1.-p.y));
        light+=smoothstep(.99998,.999999,texture2D(rangeMap,p).r)*smoothstep(0.,.04,edge)*(.3+f);
      }
      light*=sunlight.z*exp(-5.4*d)/11.2;
    }
  }
  gl_FragColor=vec4(glow*.25,light);
}`;

const opticsSource=shared+`
uniform sampler2D modelColor,modelDepth,glowMap;
uniform mat4 unproject,previous;
uniform vec3 station;
uniform vec2 planes;
uniform float focal,travel,shutter,exposure;
float depthMetres(float z){return planes.x*planes.y/(planes.y-z*(planes.y-planes.x));}
vec3 worldPos(vec2 uv,float z){
  vec4 p=unproject*vec4(uv*2.-1.,z*2.-1.,1.);
  return p.xyz/p.w;
}
// Opposing depth samples cancel on a sloping plane. Restrict the radius
// to the scale of the object so distant trees don't outline the foreground.
float shade(sampler2D depths,float z,float radius){
  float occ=0.;
  vec2 v=vec2(1.,.37);
  for(int i=0;i<5;i++){
    vec2 off=v*pixel*(1.55+float(i)*1.71);
    float a=(z-depthMetres(texture2D(depths,coord-off).r))/radius;
    float b=(z-depthMetres(texture2D(depths,coord+off).r))/radius;
    occ+=max(0.,a*exp(-abs(a))+b*exp(-abs(b)));
    v=mat2(-.738,.675,-.675,-.738)*v;
  }
  return exp(-occ*.38);
}
// Luma-guided edge filtering also works on single-sampled float targets.
vec3 antialias(sampler2D img){
  vec3 c=texture2D(img,coord).rgb;
  float m=luma(c);
  float a=luma(texture2D(img,coord+vec2(-.65,.65)*pixel).rgb);
  float b=luma(texture2D(img,coord+vec2(.65,.65)*pixel).rgb);
  float d=luma(texture2D(img,coord+vec2(-.65,-.65)*pixel).rgb);
  float e=luma(texture2D(img,coord+vec2(.65,-.65)*pixel).rgb);
  float top=max(max(a,b),max(d,e)),bottom=min(min(a,b),min(d,e));
  if(top-bottom<max(.015,top*.14))return c;
  vec2 dir=vec2(a+b-d-e,a+d-b-e);
  dir=clamp(dir/(min(abs(dir.x),abs(dir.y))+.08*top+.003),-3.,3.)*pixel*.33;
  vec3 avg=(texture2D(img,coord-dir).rgb+texture2D(img,coord+dir).rgb)*.5;
  return mix(c,avg,.54);
}
vec3 model(sampler2D img,sampler2D depths,float z){
  vec3 c=antialias(img)*shade(depths,z,max(.25,z*.006));
  // Macro lens. Keep the central working area sharp when the builder is active.
  float coc=smoothstep(.058,.30,abs(z-focal)/max(z,1.));
  float b=min(1.,coc*(.44+travel*.98));
  if(b>.05){
    vec2 v=vec2(.82,.36);
    vec3 sum=vec3(0.);
    for(int i=0;i<10;i++){
      sum+=texture2D(img,coord+v*pixel*b*(1.3+.36*float(i))).rgb;
      v=mat2(-.738,.675,-.675,-.738)*v;
    }
    c=mix(c,sum*.1,b*.91);
  }
  return c;
}
vec3 ride(float depth){
  float distanceToEye=depthMetres(depth);
  vec3 c=antialias(frame);
  if(shutter>.0 && distanceToEye>1.8){
    vec4 old=previous*vec4(worldPos(coord,depth),1.);
    vec2 delta=(old.xy/max(.001,old.w)*.5+.5)-coord;
    vec2 span=delta*min(shutter,.014/max(.0001,length(delta)));
    float w=1.;
    if(length(span)>.65*pixel.y){
      for(int i=1;i<=5;i++){
        vec2 uv=coord+span*float(i)*.2;
        float z=depthMetres(texture2D(rangeMap,uv).r);
        float k=smoothstep(.55,.95,z/distanceToEye);
        c+=k*texture2D(frame,uv).rgb;w+=k;
      }
    }
    c/=w;
  }
  c*=shade(rangeMap,distanceToEye,clamp(.015*distanceToEye,.075,2.1));
  vec4 glow=texture2D(glowMap,coord)*.20;
  vec2 arm=vec2(.76,.65);
  for(int i=0;i<8;i++){
    glow+=texture2D(glowMap,coord+arm*pixel*(3.+float(i)*1.48))*.1;
    arm=mat2(-.738,.675,-.675,-.738)*arm;
  }
  c+=glow.rgb*.108;
  vec2 toSun=(coord-sunlight.xy)*vec2(aspect,1.);
  float r=length(toSun);
  c+=vec3(1.,.765,.429)*glow.a*(.46+4.5*exp(-r*62.));
  return c*exposure;
}
// Highlight shoulder with restrained desaturation. Avoid crushing the
// blacks under the train canopy and preserve the enamel's saturated hue.
vec3 printLight(vec3 c){
  c=max(c,vec3(0.));
  float peak=max(max(c.r,c.g),c.b);
  float k=max(peak-.69,0.);
  c*=1.-(k-k/(1.+k/.31))/max(.001,peak);
  c=mix(c,vec3(max(max(c.r,c.g),c.b)),.34*k/(1.3+k));
  return c;
}
void main(){
  float d=texture2D(rangeMap,coord).r;
  vec3 color;
  float realMix=world;
  if(world<=0.)color=model(frame,rangeMap,depthMetres(d));
  else if(world>=1.)color=ride(d);
  else{
    float z=texture2D(modelDepth,coord).r;
    vec3 p=worldPos(coord,z);
    float dist=length((p-station)*vec3(1.,.65,1.));
    float phase=world*1.41-.19-min(.99,dist/430.);
    realMix=smoothstep(-.17,.17,phase);
    // Only the moving edge needs both the macro and ride lens filters.
    if(phase<=-.17)color=model(modelColor,modelDepth,depthMetres(z));
    else if(phase>=.17)color=ride(d);
    else color=mix(model(modelColor,modelDepth,depthMetres(z)),ride(d),realMix);
    color+=vec3(.23,.165,.075)*exp(-phase*phase*183.)*sin(world*3.141593);
  }
  vec2 lens=coord*2.-1.;
  float edge=smoothstep(.25,2.,dot(lens,lens));
  color*=1.-edge*mix(.19,.155,realMix);
  color*=mix(vec3(1.02,1.015,1.045),vec3(1.045,1.013,.968),realMix);
  color=printLight(color);
  color+=vec3(.0018,.004,.006)*(1.-smoothstep(.0,.13,luma(color)));
  gl_FragColor=vec4(color,1.);
  #include <colorspace_fragment>
  gl_FragColor.rgb+=(fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.005837))))-.5)/255.;
}`;

export function optics(renderer){
  // Fallback for minimal renderers without offscreen buffers.
  if(!renderer.setRenderTarget)return {
    draw(m,r,c,p={}){renderer.render((r&&(p.progress??1)>.25?r:m).scene,c)},reset(){},warm(){}
  };
  const full=renderer.extensions.has('EXT_color_buffer_float');
  const type=full?T.HalfFloatType:T.UnsignedByteType;
  const target=()=>new T.WebGLRenderTarget(1,1,{type,depthTexture:new T.DepthTexture(1,1,T.UnsignedIntType)});
  const main=target(),model=target(),light=new T.WebGLRenderTarget(1,1,{type,depthBuffer:false});
  const quad=new T.BufferGeometry();
  quad.setAttribute('position',new T.Float32BufferAttribute([-1,-1,0,3,-1,0,-1,3,0],3));
  const values={frame:main.texture,rangeMap:main.depthTexture,modelColor:model.texture,modelDepth:model.depthTexture,glowMap:light.texture,
    planes:new T.Vector2(),pixel:new T.Vector2(),station:V(),sunlight:V(),aspect:1,world:0,focal:0,travel:0,exposure:1,shutter:0,
    previous:new T.Matrix4(),unproject:new T.Matrix4()};
  const U=Object.fromEntries(Object.entries(values).map(([k,value])=>[k,{value}]));
  function layer(fragmentShader){
    const mesh=new T.Mesh(quad,new T.ShaderMaterial({vertexShader,fragmentShader,uniforms:U,depthTest:false,depthWrite:false,toneMapped:false}));
    mesh.frustumCulled=false;return mesh
  }
  const combine=layer(opticsSource),glow=layer(lightSource);
  const lens=new T.OrthographicCamera(-1,1,1,-1,0,1);
  const size=new T.Vector2(),vp=new T.Matrix4(),prevPosition=V(),prevQ=new T.Quaternion();
  let history=false;
  function reset(){history=false}
  function buffers(){
    renderer.getDrawingBufferSize(size);
    main.setSize(size.x,size.y);
    light.setSize(Math.max(1,size.x>>2),Math.max(1,size.y>>2))
  }
  function offscreen(fn){
    const dest=renderer.getRenderTarget();
    try{return fn()}finally{renderer.setRenderTarget(dest)}
  }
  // The lens depends on no landscape assets. Start its compilation as
  // soon as the context exists, while the CPU is building the first map.
  renderer.compile?.(combine,lens,new T.Scene());
  // Compile the editor materials against their actual offscreen format.
  function prime(mini,cam){
    if(!renderer.compile)return;
    buffers();
    offscreen(()=>{
      renderer.setRenderTarget(main);
      renderer.compile(mini.scene,cam)
    })
  }
  // Compiling alone misses shadow variants, the mirror pass and the first
  // GPU uploads. Exercise these with the reveal camera, off the canvas.
  function warm(real,cam){
    return offscreen(()=>{
      buffers();
      renderer.setRenderTarget(main);
      renderer.compile(glow,lens,new T.Scene());
      return renderer.compileAsync(real.scene,cam)
    })
  }
  // The first lake reflection touches most of the terrain, textures and
  // instance buffers. Submit it separately from the train and shadow pass.
  // Never leave an altered callback, visibility or render target between jobs.
  function previewSteps(real,cam,mini,time=-3.39){
    const water=renderer.isWebGLRenderer&&real.surface;
    const steps=[['model draw',()=>offscreen(()=>{
      buffers();
      model.setSize(size.x,size.y);
      // Touch the actual colour and depth attachments. Just allocating
      // the target can defer the first write until the dual-scene frame.
      if(mini){
        renderer.setRenderTarget(model);
        renderer.render(mini.scene,cam)
      }else renderer.initRenderTarget?.(model);
      real.animate(time,cam.position);
      real.prepareCamera(cam);
    })]];
    if(water)steps.push(['lake reflection',()=>offscreen(()=>{
      const visible=water.visible,xr=renderer.xr.enabled,shadows=renderer.shadowMap.autoUpdate;
      try{
        real.scene.updateMatrixWorld();
        water.onBeforeRender(renderer,real.scene,cam)
      }finally{
        water.visible=visible;
        renderer.xr.enabled=xr;
        renderer.shadowMap.autoUpdate=shadows
      }
    })]);
    steps.push(['offscreen draw',()=>offscreen(()=>{
      buffers();
      renderer.setRenderTarget(main);
      const reflect=water?.onBeforeRender;
      if(water)water.onBeforeRender=()=>{};
      try{renderer.render(real.scene,cam)}
      finally{if(water)water.onBeforeRender=reflect}
      renderer.setRenderTarget(light);
      renderer.render(glow,lens)
    })]);
    return steps
  }
  function preview(...args){
    for(const [,work] of previewSteps(...args))work()
  }
  function draw(mini,real,cam,{progress=1,focus=null,dt=0,exposure=1,still=false}={}){
    const amount=real?revealAmount(progress):0;
    const both=amount>0&&amount<1;
    buffers();
    const {x:w,y:h}=size;
    values.planes.set(cam.near,cam.far);
    values.pixel.set(1/w,1/h);U.aspect.value=cam.aspect;U.world.value=amount;
    U.travel.value=real?Math.min(1,progress*7):0;
    U.exposure.value=exposure;
    if(focus)values.station.copy(focus);
    const centre=real?values.station:V(0,16,7);
    U.focal.value=Math.max(2,-centre.clone().applyMatrix4(cam.matrixWorldInverse).z);
    vp.multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse);
    values.unproject.copy(vp).invert();
    U.shutter.value=history&&!still&&dt>0&&dt<.09&&prevPosition.distanceToSquared(cam.position)<144&&prevQ.angleTo(cam.quaternion)<.32?clamp(.0055/dt,.05,.69):0;
    if(amount>0){
      real.prepareCamera?.(cam);
      const dir=real.sun.position.clone().normalize().transformDirection(cam.matrixWorldInverse);
      const s=dir.clone().applyMatrix4(cam.projectionMatrix);
      values.sunlight.set(.5+.5*s.x,.5+.5*s.y,clamp((-dir.z-.25)*2,0,1))
    }
    if(both){
      model.setSize(w,h);
      renderer.setRenderTarget(model);renderer.render(mini.scene,cam)
    }
    renderer.setRenderTarget(main);renderer.render((amount>0?real:mini).scene,cam);
    if(amount>0){renderer.setRenderTarget(light);renderer.render(glow,lens)}
    renderer.setRenderTarget(null);renderer.render(combine,lens);
    values.previous.copy(vp);prevPosition.copy(cam.position);prevQ.copy(cam.quaternion);
    history=amount>0;
    // Release the second full-size target once the last blended frame
    // has passed. Keep the allocation through the opening model-only frames.
    if(amount===1&&model.width>1)model.setSize(1,1)
  }
  return {draw,reset,warm,preview,previewSteps,prime}
}
