// Builds assets/models/voodoo_sealed.glb from the untouched voodoo_optimized.glb.
//   node tools/seal-voodoo.mjs
// The supplied skin is torn into separate shells with open gaps of a few mm.
// 1. Move the blades and spinner into their own nodes so they can rotate.
// 2. Extend every torn border to the facing border, sunk slightly below it.
//    Each skirt keeps the UV and normal of its own border, so paint never
//    bleeds across. Original vertices, UVs, normals and textures are unchanged.
import {readFileSync,writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';

const MM=.001,ROTOR_Z=-.4305,HUB=[0,.214],SPINNER_R=.0365;
const sub=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]],dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const mad=(a,b,t)=>[a[0]+b[0]*t,a[1]+b[1]*t,a[2]+b[2]*t],len=a=>Math.hypot(...a);
const unit=a=>{const l=len(a);return l>1e-12?a.map(x=>x/l):[0,0,0];};
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];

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
export function seal(mesh,index,reach){
  const {position,normal}=mesh,P=i=>[position[i*3],position[i*3+1],position[i*3+2]];
  const {id,borders:all}=openBorders(position,index),rim=new Map();
  // Missing single triangles and other tiny holes: cap the closed loop directly.
  const next=new Map(),patches=[],capped=new Set();
  for(const e of all)next.set(id[e.b],next.has(id[e.b])?null:e);
  for(const first of all){
    if(capped.has(first))continue;
    const loop=[first];let e=first;
    while(loop.length<=12&&(e=next.get(id[e.a]))&&e!==first&&!capped.has(e))loop.push(e);
    if(e!==first||loop.length<3||loop.length>12)continue;
    const p=loop.map(x=>P(x.b)),size=Math.max(...p.map(q=>len(sub(q,p[0]))));
    if(size>12*MM)continue;
    for(let i=1;i<loop.length-1;i++)patches.push(loop[0].b,loop[i].b,loop[i+1].b);
    loop.forEach(x=>capped.add(x));
  }
  const borders=all.filter(e=>!capped.has(e));
  for(const e of borders){
    const a=P(e.a),b=P(e.b),along=unit(sub(b,a)),inward=sub(P(e.c),a);
    e.out=unit(mad(inward,along,-dot(inward,along))).map(x=>-x);
    for(const [v,o] of [[e.a,e.b],[e.b,e.a]]){
      const r=rim.get(id[v])??rim.set(id[v],{v,p:P(v),out:[0,0,0],near:new Set([id[v]])}).get(id[v]);
      r.out=mad(r.out,e.out,1);r.near.add(id[o]);
    }
  }
  const cell=8*MM,grid=new Map(),key=p=>p.map(x=>Math.floor(x/cell));
  borders.forEach(e=>{
    const a=P(e.a),b=P(e.b),lo=key(a.map((x,i)=>Math.min(x,b[i]))),hi=key(a.map((x,i)=>Math.max(x,b[i])));
    for(let x=lo[0];x<=hi[0];x++)for(let y=lo[1];y<=hi[1];y++)for(let z=lo[2];z<=hi[2];z++){
      const k=x+','+y+','+z;(grid.get(k)??grid.set(k,[]).get(k)).push(e);
    }
  });
  for(const r of rim.values()){
    r.out=unit(r.out);
    const limit=reach(r.p),k=key(r.p),n=Math.ceil(limit/cell);let best=limit;
    for(let x=-n;x<=n;x++)for(let y=-n;y<=n;y++)for(let z=-n;z<=n;z++)
      for(const e of grid.get((k[0]+x)+','+(k[1]+y)+','+(k[2]+z))??[]){
        if(r.near.has(id[e.a])||r.near.has(id[e.b]))continue;
        const a=P(e.a),ab=sub(P(e.b),a),t=Math.max(0,Math.min(1,dot(sub(r.p,a),ab)/dot(ab,ab)));
        const q=mad(a,ab,t),d=sub(q,r.p),l=len(d);
        // Only reach across a gap in front of this border, never back over its skin.
        if(l<best&&(l<.05*MM||dot(d,r.out)>.25*l)){best=l;r.to=q;r.floor=Math.min(q[1],r.p[1]);}
      }
  }
  // Junction corners often face no border directly. Follow their neighbours.
  for(let pass=0;pass<2;pass++){
    const add=[];
    for(const r of rim.values())if(!r.to){
      const l=[...r.near].map(i=>rim.get(i)).filter(x=>x?.to).map(x=>len(sub(x.to,x.p)));
      if(l.length)add.push([r,mad(r.p,r.out,Math.min(2*MM,l.reduce((a,b)=>a+b)/l.length))]);
    }
    for(const [r,to] of add)r.to=to;
  }
  const extra=[],faces=patches,made=new Map();
  const skirt=v=>{
    if(made.has(v))return made.get(v);
    const r=rim.get(id[v]);let out=null;
    if(r.to){
      const d=sub(r.to,r.p),n=unit([normal[v*3],normal[v*3+1],normal[v*3+2]]);
      const p=mad(mad(r.to,unit(d),.4*MM),n,-Math.min(.25*MM,len(d)*.2+.05*MM));
      // Never hang a patch below the tyre or belly border that it belongs to.
      p[1]=Math.max(p[1],r.floor??r.p[1]);
      extra.push({from:v,p});
      out=position.length/3+extra.length-1;
    }
    made.set(v,out);return out;
  };
  for(const {a,b} of borders){
    const a2=skirt(a),b2=skirt(b);
    if(a2!==null)faces.push(b,a,a2);
    if(b2!==null)faces.push(...(a2!==null?[b,a2,b2]:[b,a,b2]));
  }
  return {extra,faces,borders:all.length,capped:capped.size};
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
function build(source){
  const mesh=readMesh(source),{json,position}=mesh,{index,flipped}=repairWinding(position,mesh.index);
  console.log({flipped});
  const body=[],spinner=[],blades=[];
  for(let i=0;i<index.length;i+=3){
    const t=[index[i],index[i+1],index[i+2]];
    const rotor=t.every(k=>position[k*3+2]<=ROTOR_Z);
    const far=t.some(k=>Math.hypot(position[k*3]-HUB[0],position[k*3+1]-HUB[1])>SPINNER_R);
    (!rotor?body:far?blades:spinner).push(...t);
  }
  const reach=p=>(p[1]<.13&&p[2]<0?3:8)*MM;   // separate gear parts stay separate
  const skins=[['P51_Voodoo_1100mm',body],['Spinner',spinner],['Propeller',blades]].map(([name,faces])=>{
    const sealed=seal(mesh,faces,name==='P51_Voodoo_1100mm'?reach:()=>3*MM);
    const old=[...new Set(faces)].sort((a,b)=>a-b),map=new Map(old.map((v,i)=>[v,i]));
    const N=position.length/3,index=new Uint32Array([...faces,...sealed.faces].map(v=>v<N?map.get(v):old.length+v-N));
    const count=old.length+sealed.extra.length,pos=new Float32Array(count*3),nor=new Float32Array(count*3),uv=new Float32Array(count*2);
    const put=(i,v,p)=>{
      pos.set(p??position.subarray(v*3,v*3+3),i*3);nor.set(mesh.normal.subarray(v*3,v*3+3),i*3);uv.set(mesh.uv.subarray(v*2,v*2+2),i*2);
    };
    old.forEach((v,i)=>put(i,v));sealed.extra.forEach((e,i)=>put(old.length+i,e.from,e.p));
    console.log(name,{faces:faces.length/3,added:sealed.faces.length/3,borders:sealed.borders,capped:sealed.capped});
    return {name,pos,nor,uv,index};
  });
  return writeGlb(mesh,skins,skins.map((s,i)=>({name:s.name,mesh:i,...(i?{}:{children:[1,2]})})),'tools/seal-voodoo.mjs');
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
if(process.argv[1]===fileURLToPath(import.meta.url)){
  const at=p=>new URL('../assets/models/'+p,import.meta.url);
  writeFileSync(at('voodoo_sealed.glb'),build(readFileSync(at('voodoo_optimized.glb'))));
}
