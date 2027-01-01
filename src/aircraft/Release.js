// Free the GPU memory of an aircraft that left the scene. Each aircraft loads
// its own geometry and textures, so nothing here is shared with the next one.
export function releaseAircraft(aircraft){
  const textures=new Set();
  aircraft.traverse(node=>{
    if(!node.isMesh)return;
    node.geometry.dispose();
    for(const material of [node.material].flat()){
      for(const value of Object.values(material))if(value?.isTexture)textures.add(value);
      material.dispose();
    }
  });
  for(const texture of textures){
    texture.dispose();
    texture.source.data?.close?.();
  }
}
