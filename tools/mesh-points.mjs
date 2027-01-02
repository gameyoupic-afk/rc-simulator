// Aircraft vertices in the physics body frame, read straight from the GLB files.
import fs from 'node:fs';
import {Matrix4,Quaternion,Vector3} from 'three';
const types={5120:Int8Array,5121:Uint8Array,5122:Int16Array,5123:Uint16Array,5125:Uint32Array,5126:Float32Array};
export const aircraftFiles={angel_f3a:'aircraft',fms_voodoo_1100mm:'models',fms_dago_red_1100mm:'models',freewing_vulcan_70mm:'models',fms_f4u_corsair_1400mm:'models'};
export function bodyVertices(name,config){
  const file=new URL('../assets/'+aircraftFiles[name]+'/'+config.model_asset.file,import.meta.url);
  const bytes=fs.readFileSync(file),length=bytes.readUInt32LE(12),json=JSON.parse(bytes.toString('utf8',20,20+length)),base=28+length;
  const angel=name==='angel_f3a',cg=config.aircraft_physics.local_offsets_threejs.cg_offset_xyz;
  const root=new Matrix4().makeRotationY(config.model_asset.forward_rotation_y_rad);
  root.setPosition(...(angel?[-.0054,-.17,.13]:cg.map(v=>-v)));
  const out=[];
  const visit=(id,parent)=>{
    const node=json.nodes[id],local=node.matrix?new Matrix4().fromArray(node.matrix):new Matrix4().compose(
      new Vector3(...node.translation??[0,0,0]),new Quaternion(...node.rotation??[0,0,0,1]),new Vector3(...node.scale??[1,1,1]));
    const matrix=parent.clone().multiply(local);
    if(node.mesh!==undefined&&!node.extras?.stowed)for(const primitive of json.meshes[node.mesh].primitives){
      const a=json.accessors[primitive.attributes.POSITION],view=json.bufferViews[a.bufferView],Type=types[a.componentType];
      const stride=view.byteStride??3*Type.BYTES_PER_ELEMENT,start=base+(view.byteOffset??0)+(a.byteOffset??0),scale=a.normalized?{5122:32767,5120:127,5123:65535,5121:255}[a.componentType]:1;
      for(let i=0;i<a.count;i++){
        const at=start+i*stride,slice=new Type(bytes.buffer.slice(bytes.byteOffset+at,bytes.byteOffset+at+3*Type.BYTES_PER_ELEMENT));
        const p=new Vector3(slice[0]/scale,slice[1]/scale,slice[2]/scale).applyMatrix4(matrix);p.node=node.name;out.push(p);
      }
    }
    for(const child of node.children??[])visit(child,matrix);
  };
  for(const id of json.scenes[json.scene??0].nodes)visit(id,root);
  return out;
}
// One vertex per cell, enough to see where the skin really is.
export function thin(points,size){
  const cells=new Map();
  for(const p of points){const k=[p.x,p.y,p.z].map(v=>Math.round(v/size)).join();if(!cells.has(k))cells.set(k,p);}
  return [...cells.values()];
}
