import * as THREE from 'three';

// A light index over the unchanged vertices: all vertices in the same small cell
// that face the same way share one representative. At the distances where it is
// used a cell is smaller than a pixel, while the full scan would put several
// triangles into every pixel and sparkle.
export function clusterIndex(geometry,cell=.02){
  const p=geometry.attributes.position,n=geometry.attributes.normal,index=geometry.index.array;
  const first=new Map(),map=new Uint32Array(p.count),out=[];
  for(let i=0;i<p.count;i++){
    const side=n?(n.getX(i)>.4?1:n.getX(i)<-.4?2:0)*9+(n.getY(i)>.1?1:n.getY(i)<-.1?2:0)*3+(n.getZ(i)>.5?1:n.getZ(i)<-.5?2:0):0;
    const key=((Math.round(p.getX(i)/cell)+1024)*4194304+(Math.round(p.getY(i)/cell)+1024)*2048+Math.round(p.getZ(i)/cell)+1024)*32+side;
    const seen=first.get(key);
    if(seen===undefined)first.set(key,map[i]=i);else map[i]=seen;
  }
  for(let i=0;i<index.length;i+=3){
    const a=map[index[i]],b=map[index[i+1]],c=map[index[i+2]];
    if(a!==b&&b!==c&&a!==c)out.push(a,b,c);
  }
  return out;
}

// Swaps the light index in for one drawing pass only. Everything else, such as
// the damage model and the fragments, keeps seeing the original geometry.
export class FarMesh {
  constructor(){this.meshes=[];this.swapped=false;}
  collect(aircraft){
    this.release();this.aircraft=aircraft;
    aircraft.traverse(mesh=>{
      const g=mesh.geometry;
      if(!mesh.isMesh||!g.index||g.index.count<6000||mesh.morphTargetInfluences?.length)return;
      const index=clusterIndex(g);
      if(index.length>g.index.count*.7)return;
      const light=new THREE.BufferGeometry();
      for(const [name,attribute] of Object.entries(g.attributes))light.setAttribute(name,attribute);
      light.setIndex(index);light.boundingSphere=g.boundingSphere;light.boundingBox=g.boundingBox;
      this.meshes.push({mesh,full:g,light});
    });
  }
  begin(){
    for(const e of this.meshes)if(e.mesh.geometry===e.full)e.mesh.geometry=e.light;
    this.swapped=true;
  }
  end(){
    if(this.swapped)for(const e of this.meshes)if(e.mesh.geometry===e.light)e.mesh.geometry=e.full;
    this.swapped=false;
  }
  // The vertex buffers belong to the full geometry, only the index is ours.
  release(){
    this.end();
    for(const {light} of this.meshes){light.attributes={};light.dispose();}
    this.meshes=[];
  }
}
