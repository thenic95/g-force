import {pixels,grain} from './bake.js';
export {noise} from './landforms.js';
import * as T from 'three';

export function texture(n,draw,repeat=true){
  return textureData(n,pixels(n,draw),repeat)
}
export function textureData(n,pixels,repeat=true){
  const t=new T.DataTexture(pixels,n,n);
  if(repeat)t.wrapS=t.wrapT=T.RepeatWrapping;
  t.generateMipmaps=true;t.minFilter=T.LinearMipmapLinearFilter;t.magFilter=T.LinearFilter;
  t.anisotropy=4;t.needsUpdate=true;
  return t
}
const shared=new Map();
export function primeFinishes(data){
  for(const name of ['paint','steel','rubber','concrete','timber']){
    if(data[name]&&!shared.has(name))shared.set(name,textureData(256,data[name]))
  }
}
function pattern(kind){
  if(shared.has(kind))return shared.get(kind);
  const t=textureData(256,grain(kind));
  shared.set(kind,t);
  return t
}
export function finish(name,color,roughness,metalness=0,kind='',bump=0){
  if(shared.has(name))return shared.get(name);
  const m=new T.MeshStandardMaterial({color,roughness,metalness});
  if(kind){
    m.map=pattern(kind);m.roughnessMap=m.map;
    if(bump){m.bumpMap=m.map;m.bumpScale=bump}
  }
  m.name=name;m.userData.keep=true;
  shared.set(name,m);return m
}
function lamp(name,color,power){
  const m=finish(name,color,.34,.12);
  m.emissive.setHex(color);m.emissiveIntensity=power;return m
}
export function hardware(){
  return {
    light:lamp('Opal luminaire',0xffd796,3.8),
    signal:lamp('Green signal',0x2dff91,3.2),
    marker:lamp('Tail marker',0xff370e,1.52),
    lacquer:finish('Vermilion enamel',0xf96c16,.335,.245,'paint',.00063),
    tread:finish('Burnished rail',0xe8ecf1,.265,.75,'steel',.0002),
    screw:finish('Stainless bolt',0xd1d7dc,.3,.76),
    zinc:finish('Zinc plated',0x939da3,.49,.59),
    iron:finish('Cast frame',0x26373e,.61,.4),
    teal:finish('Marine blue',0x14505d,.48,.28,'paint'),
    stone:finish('Cast concrete',0xbab9af,.98,.01,'concrete',.042),
    pad:finish('Textured vinyl',0x202830,.62,.045,'rubber',.00065),
    trim:finish('Porcelain trim',0xffe6c6,.35,.14,'paint'),
    wood:finish('Larch',0xbc8051,.82,.02,'timber',.007),
    roof:finish('Standing seam roof',0x3e4749,.48,.42,'paint')
  }
}
