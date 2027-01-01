import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';

export function createConfiguredModel(entry){
  const config=entry.config,p=config.aircraft_physics,m=config.model_asset;
  const cg=new THREE.Vector3(...p.local_offsets_threejs.cg_offset_xyz);
  const lod=new THREE.LOD(),near=new THREE.Group();
  lod.name=entry.aircraft_id;lod.addLevel(near,0);
  lod.userData.config=config;lod.userData.tyres=Object.values(p.local_offsets_threejs.gear_contact_xyz)
    .map(x=>new THREE.Vector3(...x).sub(cg));
  // Intentionally no fabricated substitute geometry after an asset failure.
  const empty=new THREE.Group();near.add(empty);
  let animated=[],model,propeller;
  lod.userData.update=(dt,rpm,servos,flight)=>{
    for(const {node,rest,axis,direction} of animated){
      node.quaternion.copy(rest).multiply(new THREE.Quaternion().setFromAxisAngle(axis,direction*(1-flight.gearExtension)*Math.PI/2));
    }
    if(propeller)propeller.rotateZ(-dt*rpm*Math.PI/30*(p.propulsion_advanced.rotation_dir_from_pilot==='CW'?1:-1));
  };
  new GLTFLoader().load(entry.modelUrl,({scene})=>{
    model=scene;
    model.rotation.y=m.forward_rotation_y_rad;
    // Coordinates come from model origin at wheel-level; physics origin at CG.
    model.position.copy(cg).negate();
    const root=model.getObjectByName(m.root_node);
    if(!root)console.warn('Model root not found',m.root_node);
    model.traverse(node=>{
      if(!node.isMesh)return;
      node.castShadow=node.receiveShadow=true;
      for(const material of Array.isArray(node.material)?node.material:[node.material])if(material.map)material.map.anisotropy=8;
    });
    const bounds=new THREE.Box3().setFromObject(model).getSize(new THREE.Vector3());
    const expected=m.glb_bounds_m;
    lod.userData.assetBounds=bounds;
    if(Math.max(Math.abs(bounds.x-expected.width_x),Math.abs(bounds.y-expected.height_y),Math.abs(bounds.z-expected.length_z))>.01)
      console.warn('GLB nominal bounds differ',bounds,expected);
    for(const [name,axis,direction] of [['Gear_Nose',[1,0,0],1],['Gear_L',[0,0,1],1],['Gear_R',[0,0,1],-1],['Gear_Tail',[1,0,0],-1]]){
      const node=model.getObjectByName(name);
      if(node)animated.push({node,rest:node.quaternion.clone(),axis:new THREE.Vector3(...axis),direction});
    }
    propeller=model.getObjectByName('Propeller')??model.getObjectByName('Prop');
    lod.userData.gearAnimation=animated.length>0;
    lod.userData.mergedMesh=m.merged_mesh;
    near.remove(empty);near.add(model);lod.userData.loaded=true;
  },undefined,error=>{lod.userData.failed=true;console.error('Aircraft GLB failed',entry.aircraft_id,error);});
  return lod;
}
