// Mesh inspection helpers shared by the aircraft tests and tools.
// voodoo_sealed.glb used to be built here by bridging the torn optimized file;
// it is now built from the intact original by tools/refine-aircraft/aircraft.py.
export function readMesh(bytes,mesh=0){
  const size=bytes.readUInt32LE(12),json=JSON.parse(bytes.toString('utf8',20,20+size)),base=28+size;
  const view=i=>{const v=json.bufferViews[i],s=base+(v.byteOffset??0);return bytes.subarray(s,s+v.byteLength);};
  const array=i=>{const a=json.accessors[i],raw=Uint8Array.from(view(a.bufferView)).buffer;
    return a.componentType===5126?new Float32Array(raw):a.componentType===5125?new Uint32Array(raw):new Uint16Array(raw);};
  const p=json.meshes[mesh].primitives[0];
  return {json,view,position:array(p.attributes.POSITION),uv:array(p.attributes.TEXCOORD_0),
    normal:array(p.attributes.NORMAL),index:array(p.indices)};
}
// Weld by position for topology only; UV seams are not open borders.
export function openBorders(position,index){
  const ids=new Map(),id=new Uint32Array(position.length/3);
  for(let i=0;i<id.length;i++){
    const k=[0,1,2].map(j=>Math.round(position[i*3+j]*1e6)).join();
    if(!ids.has(k))ids.set(k,ids.size);id[i]=ids.get(k);
  }
  const edges=new Map();
  for(let i=0;i<index.length;i+=3)for(let j=0;j<3;j++){
    const a=index[i+j],b=index[i+(j+1)%3],c=index[i+(j+2)%3];
    if(id[a]===id[b])continue;
    const k=id[a]<id[b]?id[a]+'_'+id[b]:id[b]+'_'+id[a],e=edges.get(k);
    if(e)e.count++;else edges.set(k,{a,b,c,count:1});
  }
  return {id,borders:[...edges.values()].filter(e=>e.count===1)};
}
// Decimation reversed some single triangles, which then vanish under back-face
// culling. Flip those that run against most of their neighbours.
export function repairWinding(position,index){
  const {id}=openBorders(position,index),edges=new Map(),out=index.slice();let flipped=0;
  for(let i=0;i<index.length;i++){
    const f=i-i%3,a=id[index[i]],b=id[index[f+(i+1)%3]],k=a<b?a+'_'+b:b+'_'+a;
    (edges.get(k)??edges.set(k,[]).get(k)).push([f,a<b]);
  }
  const votes=new Map();
  for(const e of edges.values())if(e.length===2&&e[0][0]!==e[1][0]){
    const same=e[0][1]===e[1][1]?1:-1;
    for(const [f] of e)votes.set(f,(votes.get(f)??0)+same);
  }
  for(const [f,v] of votes)if(v>0){
    [out[f+1],out[f+2]]=[out[f+2],out[f+1]];flipped++;
  }
  return {index:out,flipped};
}
// One shared material and its images, one mesh per skin, and the given nodes.
export function writeGlb(mesh,skins,nodes,generator){
  const {json}=mesh;
  const out={asset:{version:'2.0',generator},scene:0,scenes:[{nodes:[0]}],
    nodes,meshes:[],materials:json.materials,
    textures:json.textures,samplers:json.samplers,images:[],accessors:[],bufferViews:[],buffers:[]};
  const chunks=[];let offset=0;
  const push=(data,target)=>{
    const b=Buffer.from(data.buffer,data.byteOffset,data.byteLength),pad=Buffer.alloc((4-b.length%4)%4);
    out.bufferViews.push({buffer:0,byteOffset:offset,byteLength:b.length,...(target?{target}:{})});
    chunks.push(b,pad);offset+=b.length+pad.length;return out.bufferViews.length-1;
  };
  const accessor=(data,type,size,target,bounds)=>{
    const a={bufferView:push(data,target),componentType:data instanceof Float32Array?5126:5125,count:data.length/size,type};
    if(bounds){a.min=[0,1,2].map(k=>data.reduce((m,x,i)=>i%3===k?Math.min(m,x):m,Infinity));
      a.max=[0,1,2].map(k=>data.reduce((m,x,i)=>i%3===k?Math.max(m,x):m,-Infinity));}
    out.accessors.push(a);return out.accessors.length-1;
  };
  for(const s of skins)out.meshes.push({name:s.name,primitives:[{material:0,indices:accessor(s.index,'SCALAR',1,34963),
    attributes:{POSITION:accessor(s.pos,'VEC3',3,34962,true),NORMAL:accessor(s.nor,'VEC3',3,34962),TEXCOORD_0:accessor(s.uv,'VEC2',2,34962)}}]});
  for(const image of json.images)out.images.push({mimeType:image.mimeType,bufferView:push(mesh.view(image.bufferView))});
  if(!out.samplers)delete out.samplers;
  out.buffers.push({byteLength:offset});
  let text=Buffer.from(JSON.stringify(out));text=Buffer.concat([text,Buffer.alloc((4-text.length%4)%4,32)]);
  const head=Buffer.alloc(20),bin=Buffer.alloc(8);
  head.write('glTF');head.writeUInt32LE(2,4);head.writeUInt32LE(28+text.length+offset,8);head.writeUInt32LE(text.length,12);head.write('JSON',16);
  bin.writeUInt32LE(offset,0);bin.write('BIN\0',4);
  return Buffer.concat([head,text,bin,...chunks]);
}
