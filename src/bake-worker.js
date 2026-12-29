import {bake,scatter} from './bake.js';
import {contours} from './contours.js';
import {landscapeFor,gridFor} from './landforms.js';
self.onmessage=({data:{id,patterns,preview}})=>{
  const data=bake(id,patterns);
  const transfer=Object.values(data).map(a=>a.buffer);
  if(preview){
    const map=landscapeFor(id);
    data.preview={...contours(map),...scatter(map,false),modelHeights:gridFor(map,'model').values};
    for(const a of Object.values(data.preview))transfer.push(a.buffer)
  }
  self.postMessage(data,transfer)
};
