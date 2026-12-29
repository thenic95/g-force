import {waterPixels} from './bake.js';
import {T,mesh,seed} from './mesh.js';
import {V,tau,clamp} from './engine.js';
import {texture,textureData,noise} from './finishes.js';
import {Water} from 'three/addons/objects/Water.js';

export function lake(scene,map,data=waterPixels(map)){
  const extentX=446,extentZ=312;
  const depth=textureData(384,data.depth,false);
  const surface=new Water(new T.PlaneGeometry(extentX,extentZ,38,26),{
    textureWidth:864,textureHeight:486,waterNormals:textureData(256,data.ripple),alpha:1,
    sunDirection:V(.74,.87,-.39).normalize(),sunColor:0xfff0d7,
    waterColor:0x105356,distortionScale:.97,fog:true
  });
  const shader=surface.material;
  shader.uniforms.lakeBed={value:depth};
  shader.fragmentShader='uniform sampler2D lakeBed;\n'+shader.fragmentShader
    .replace('vec4 noise = getNoise( worldPosition.xz * size );',`
      vec2 p = worldPosition.xz;
      vec2 swell = texture2D(normalSampler,p*.019+vec2(time*.013,0.)).xy - .5;
      vec2 waves = texture2D(normalSampler,p*.057+vec2(-time*.021,.031*time)+.053*swell).xy - .5;
      waves += .66*(texture2D(normalSampler,p.yx*.113+.018*time).xy-.5);
      vec4 noise = vec4(waves*.85 + .48*swell,1.,1.);
    `)
    .replace('0.001 + 1.0 / distance','0.045 + 0.63 / max(4.,distance)')
    .replace('vec3 outgoingLight = albedo;',`
      vec3 bed = texture2D(lakeBed,p/vec2(446.,312.)+.5 + waves*.005).rgb;
      float sun = getShadowMask();
      float sand = smoothstep(.3,1.,bed.r);
      vec3 deep = mix(vec3(.004,.058,.068),vec3(.016,.143,.151),bed.g);
      vec3 shallows = mix(vec3(.032,.221,.209),vec3(.197,.369,.295),sand);
      vec3 body = mix(deep,shallows,pow(bed.r,1.66));
      body *= (.46+.54*sun)*(.83+diffuseLight.g*.57+waves.x*.38);
      vec3 glitter = pow(max(dot(reflect(-sunDirection,surfaceNormal),eyeDirection),0.),200.)*sunColor*2.35;
      float fresnel = clamp(.123+.75*pow(1.-clamp(theta,0.,1.),3.8),.11,.92);
      float shoreRipples=.5+.5*sin(bed.r*99.+bed.g*18.-time*3.+waves.y*14.);
      body *= 1.+sand*(shoreRipples-.5)*.18;
      vec3 outgoingLight = mix(body, reflectionSample, fresnel) + sun*(glitter+specularLight*.39);
      float froth = smoothstep(.85,1.,bed.r+waves.y*.44)*(.09+shoreRipples*.16)+bed.b*(.62+waves.x); 
      outgoingLight = mix(outgoingLight,vec3(.77,.94,1.),clamp(froth,0.,.9));
    `);
  surface.receiveShadow=true;surface.rotation.x=-Math.PI*.5;surface.name='Lake reflection';scene.add(surface);
  return surface
}

// The lip and tail of the waterfall follow a parabolic stream. Texture velocity
// is constant in time along the parabola so the falling water stretches.
export function waterfall(scene,real,data){
  const sheet=(x,t,offset=0)=>V(90+x*(6.8+2*t)+Math.sin(7*t+2*x)*.36,58-59*t*t,-106+22*t+offset+1.41*x*x);
  if(!real){
    for(let i=0;i<4;i++){
      const path=new T.CatmullRomCurve3(Array.from({length:16},(_,k)=>sheet((i-1.5)*.49,k/15)));
      mesh(scene,new T.TubeGeometry(path,15,1.98,7,false),i%2?0xd7ebef:0xf7fbf8).castShadow=false;
    }
    mesh(scene,new T.CylinderGeometry(11,12,1.6,13),0xf3fafb,90,.33,-83,1,1,.65).castShadow=false;
    return ()=>{}
  }
  const clock={value:0},rand=seed(609);
  const foam=data?textureData(256,data.foam):texture(256,(x,t)=>[noise(x*64,t*8,8),noise(x*128,t*32,32),noise(x*8,t*4,4)]);
  const water=new T.MeshBasicMaterial({side:T.DoubleSide,transparent:true,opacity:.9,depthWrite:false,color:0xe9f9ff,map:foam});
  water.onBeforeCompile=shader=>{
    shader.uniforms.flowTime=clock;
    shader.fragmentShader='uniform float flowTime;\n'+shader.fragmentShader.replace('#include <map_fragment>',`
      vec2 stream = vMapUv;
      vec3 fibres = texture2D(map,stream-vec2(0.,flowTime*.305)).rgb;
      vec3 spray = texture2D(map,stream*vec2(.55,.74)-vec2(.0,flowTime*.234)).rgb;
      float opacity = smoothstep(.22,.74,.34*fibres.r+.13*fibres.g+.36*spray.b+.17*fibres.b);
      float edge = smoothstep(.0,.13,stream.x)*smoothstep(.0,.13,1.-stream.x);
      diffuseColor.a *= edge*(.24+.74*opacity);
      diffuseColor.rgb *= mix(vec3(.36,.55,.63),vec3(1.),.24+.74*opacity);
    `)
  };
  for(let i=0;i<4;i++){
    const g=new T.PlaneGeometry(1,1,48,48),pos=g.attributes.position,uv=g.attributes.uv;
    for(let j=0;j<pos.count;j++){
      const x=uv.getX(j)*2-1,t=uv.getY(j);
      const p=sheet(x*(1+i*.068),t,.88*i+noise(x*22,t*9)*.74+1.9*Math.sin(x*5));
      pos.setXYZ(j,p.x,p.y,p.z)
    }
    g.computeVertexNormals();const curtain=mesh(scene,g,water);
    curtain.castShadow=false;curtain.receiveShadow=false;curtain.renderOrder=2;
  }
  const mist=texture(64,(x,y)=>[1,1,1,Math.max(0,1-Math.hypot(x-.5,y-.5)*2)**2]);
  const steam=new T.MeshBasicMaterial({color:0xe3f6fc,map:mist,transparent:true,depthWrite:false,opacity:.31,side:T.DoubleSide});
  const plume=new T.InstancedMesh(new T.PlaneGeometry(1,1),steam,112),tmp=new T.Object3D();
  const drops=Array.from({length:plume.count},()=>[rand()*2-1,rand(),rand()*tau,rand()]);
  plume.frustumCulled=false;plume.renderOrder=3;scene.add(plume);
  return (time,eye)=>{
    clock.value=time;
    drops.forEach(([x,phase,dir,s],i)=>{
      const isFall=i<56,age=(time*(isFall?.322:.24)+phase)%1;
      const scale=(isFall?1.5+5*age:8+10*s)*Math.sin(Math.PI*age);
      if(isFall)tmp.position.copy(sheet(x,age,4.2+Math.cos(dir)*1.6));
      else tmp.position.set(90+x*10+age*6*Math.sin(dir),.27+age*(5+9*s),-83+Math.cos(dir)*5+age*5);
      tmp.scale.set(scale,scale*(isFall?1.9:.94),1);tmp.lookAt(eye);
      tmp.updateMatrix();plume.setMatrixAt(i,tmp.matrix)
    });
    plume.instanceMatrix.needsUpdate=true
  }
}
