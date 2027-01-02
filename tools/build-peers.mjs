// Builds assets/peers/<aircraft id>.glb, the light models that stand in for the
// aircraft of other pilots. Node names, hinges and coordinates stay as they are,
// so control surfaces, gear and propeller move with the same code as your own.
//   npm i --no-save meshoptimizer @gltf-transform/core @gltf-transform/extensions @gltf-transform/functions sharp
//   node tools/build-peers.mjs [aircraft id]
import {readFileSync,mkdirSync,statSync} from 'node:fs';
import {NodeIO} from '@gltf-transform/core';
import {ALL_EXTENSIONS} from '@gltf-transform/extensions';
import {weld,compactPrimitive,textureCompress,prune} from '@gltf-transform/functions';
import {MeshoptSimplifier} from 'meshoptimizer';
import sharp from 'sharp';

// The Corsair scan is cut into far more texture patches than the others.
const totals={fms_f4u_corsair_1400mm:42000},NORMALS=.35,only=process.argv[2];
await MeshoptSimplifier.ready;
// Weighs the normals as well: without that, smooth skin turns lumpy in the sun.
function lighten(p,ratio){
  const index=Uint32Array.from(p.getIndices().getArray()),goal=Math.floor(index.length*ratio/3)*3;
  const points=p.getAttribute('POSITION').getArray(),normals=p.getAttribute('NORMAL').getArray();
  const [out]=MeshoptSimplifier.simplifyWithAttributes(index,points,3,normals,3,[NORMALS,NORMALS,NORMALS],null,goal,.05);
  p.getIndices().setArray(out);compactPrimitive(p);
}
const io=new NodeIO().registerExtensions(ALL_EXTENSIONS);
mkdirSync('assets/peers',{recursive:true});
for(const entry of JSON.parse(readFileSync('data/aircrafts/manifest.json')).aircrafts){
  if(only&&entry.aircraft_id!==only)continue;
  const doc=await io.read(entry.model_path),faces=p=>p.getIndices().getCount()/3;
  await doc.transform(weld());
  const parts=doc.getRoot().listMeshes().flatMap(m=>m.listPrimitives()),sum=parts.reduce((n,p)=>n+faces(p),0);
  for(const p of parts){
    // Small parts keep enough faces to stay recognisable.
    const ratio=Math.min(1,Math.max((totals[entry.aircraft_id]??22000)/sum,120/faces(p)));
    if(ratio<1)lighten(p,ratio);
  }
  const size=max=>[max,max],shared={encoder:sharp,targetFormat:'webp',quality:82};
  await doc.transform(
    textureCompress({...shared,slots:/baseColor|emissive/,resize:size(1024)}),
    textureCompress({...shared,slots:/normal/,resize:size(512)}),
    textureCompress({...shared,slots:/metallic|occlusion/,resize:size(256)}),
    prune({keepLeaves:true,keepExtras:true}));
  const out='assets/peers/'+entry.aircraft_id+'.glb';
  await io.write(out,doc);
  console.log(out,Math.round(statSync(out).size/1024)+' KB',sum+' -> '+parts.reduce((n,p)=>n+faces(p),0)+' triangles');
}
