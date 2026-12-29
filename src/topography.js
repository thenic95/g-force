import {T,box,mesh,Batch,cyl} from './mesh.js';
import {V} from './engine.js';
import {basinData} from './basin.js';
import {contours} from './contours.js';
import {textureData} from './finishes.js';

import {landscapeFor,grids} from './landforms.js';
export {ridge,altitude,modelHeight} from './landforms.js';
export function rockFace(map,color=0xc6bfb8){
  // Project in world metres. Large boulders and vertical cliffs keep the same
  // grain scale as the beach, without smearing a horizontal UV over a wall.
  const mat=new T.MeshStandardMaterial({map,color,roughness:.94});
  mat.onBeforeCompile=shader=>{
    shader.vertexShader='varying vec3 cliffPoint;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      vec4 rawRockPosition = vec4(transformed,1.);
      #ifdef USE_INSTANCING
        rawRockPosition = instanceMatrix * rawRockPosition;
      #endif
      cliffPoint = (modelMatrix * rawRockPosition).xyz;`);
    shader.fragmentShader='varying vec3 cliffPoint;\n'+shader.fragmentShader.replace('#include <map_fragment>',`
      vec3 axis = normalize(cross(dFdx(cliffPoint),dFdy(cliffPoint)));
      vec3 weights = axis * axis;
      weights *= weights;
      weights /= max(.001, dot(weights,vec3(1.)));
      vec3 p = cliffPoint * .075;
      p.y += .091 * sin(p.x*3.1 + p.z*.75);
      vec3 limestone = texture2D(map,p.zy).rgb*weights.x
                    + texture2D(map,p.xz).rgb*weights.y
                    + texture2D(map,p.xy).rgb*weights.z;
      float deposits = texture2D(map, (p.xy + p.zy*.5)*.256).g;
      float detail = texture2D(map,p.zy*3.23+p.xy*.51).r;
      float beds = .5+.5*sin(p.y*18.+p.x*3.2+p.z*1.6+deposits*5.);
      float wet = smoothstep(.12,1.8,cliffPoint.y+.35*deposits);
      limestone*=.81+detail*.39+beds*.12;
      float moss = smoothstep(.31,.77,axis.y)*smoothstep(.2,.41,detail*.4+deposits*.84)*smoothstep(1.,4.,cliffPoint.y);
      limestone=mix(limestone,limestone*vec3(.47,.68,.35),moss*.71);
      diffuseColor.rgb *= limestone * (1.45 + deposits*.91) * mix(.49,1.,wet);`)
    .replace('#include <normal_fragment_maps>',`
      #include <normal_fragment_maps>
      vec3 dxRock=dFdx(-vViewPosition),dyRock=dFdy(-vViewPosition);
      vec3 across=cross(dyRock,normal),along=cross(normal,dxRock);
      float determinantRock=dot(dxRock,across);
      float relief=dot(limestone,vec3(.036,.054,.021));
      vec3 slopeRock=dFdx(relief)*across+dFdy(relief)*along;
      normal=normalize(normal-sign(determinantRock)*slopeRock/max(.000001,abs(determinantRock)));`)
  };
  return mat
}
function massif(scene,assets,map,data){
  const {w,d,nx,nz}=grids.ride,g=new T.BufferGeometry();
  const arrays=data?.faces?data:basinData(map);
  g.parameters={width:w,height:d,widthSegments:nx,heightSegments:nz};
  for(const key of ['position','normal','color','uv']){
    g.setAttribute(key,new T.BufferAttribute(arrays[key],key==='uv'?2:3))
  }
  g.setIndex(new T.BufferAttribute(arrays.faces,1));
  const mat=rockFace(assets.rock,0xffffff);mat.vertexColors=true;
  const m=mesh(scene,g,mat);m.name='Limestone basin';m.receiveShadow=true
}

function maquette(scene,map,data){
  const {w,d}=grids.model;
  const {position,colour,normal,pigment}=data?.position?data:contours(map);
  const geom=new T.BufferGeometry();
  geom.setAttribute('position',new T.BufferAttribute(position,3));
  geom.setAttribute('color',new T.BufferAttribute(colour,3));
  geom.setAttribute('normal',new T.BufferAttribute(normal,3));
  geom.boundingSphere=new T.Sphere(V(0,34,0),Math.hypot(w/2,d/2,37));
  const cutaway=mesh(scene,geom,new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,flatShading:true,roughness:.94}));
  cutaway.name='Cut contours';
  // Scale model on a laminated plinth. The dark perimeter and metal
  // registration pins give the cut surfaces a definite physical thickness.
  const plinth=new Batch();
  plinth.block(0x263e43,0,-6.8,0,w+6,10.43,d+6);
  plinth.block(0xd5ad6d,0,-4.28,0,w+6.14,.42,d+6.14);
  plinth.block(0x13292e,0,-12.52,0,w-2,1.24,d-2);
  plinth.block(0xd0bfa1,0,-1.69,0,w+.18,1.42,d+.18);
  for(const s of [-1,1]){
    for(let i=-85;i<=85;i++){
      const big=i%5===0;
      plinth.block(0xcdcab7,i*2.15,-7.12,s*(d/2+3.06),.108,big?1.98:.78,.09)
    }
    for(const k of [-1,1]){
      const x=s*(w/2+1.41),z=k*(d/2+1.41);
      plinth.add(cyl,0xd7b775,V(x,-1.52,z),V(.92,.22,.92));
      plinth.add(cyl,0x384043,V(x,-1.393,z),V(.34,.068,.34));
    }
  }
  plinth.finish(scene);
  // A satin resin surface uses a small baked bathymetric tint. The lake is
  // horizontal, so the top of the plinth can meet it without a vertical seam.
  const resin=new T.MeshStandardMaterial({map:textureData(256,pigment,false),roughness:.43,metalness:.065});
  const lake=mesh(scene,new T.PlaneGeometry(w,d).rotateX(-Math.PI/2),resin);
  lake.castShadow=false;lake.name='Resin lake';
  const worktop=new T.MeshStandardMaterial({color:0x303f4b,roughness:.88});
  worktop.onBeforeCompile=shader=>{
    shader.fragmentShader=shader.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      vec2 p=(cameraPosition-vViewPosition*mat3(viewMatrix)).xz/15.;
      vec2 distGrid=abs(fract(p-.5)-.5)/max(vec2(.001),fwidth(p));
      float inkGrid=1.-smoothstep(.0,.82,min(distGrid.x,distGrid.y));
      diffuseColor.rgb*=1.+inkGrid*.41;`)
  };
  mesh(scene,box,worktop,0,-13.6,0,3500,.6,3500).castShadow=false;
}
export function land(scene,real,assets,map=landscapeFor(),data){if(real)massif(scene,assets,map,data);else maquette(scene,map,data)}
