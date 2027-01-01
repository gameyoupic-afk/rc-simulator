import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';

// Separate only the documented blade envelope from a merged asset. Preserve
// all original attributes/UVs; no source file mutation. Return null rather
// than removing arbitrary geometry when the envelope does not match.
export function partitionPropeller(geometry,spec){
  const p=geometry.attributes.position,index=geometry.index?.array;
  if(!index||!p)return null;
  const [hx,hy]=spec.hub_xyz,[lo,hi]=spec.axial_range_m,body=[],blades=[];
  for(let i=0;i<index.length;i+=3){
    const tri=[index[i],index[i+1],index[i+2]];
    const blade=tri.every(k=>p.getZ(k)>=lo&&p.getZ(k)<=hi&&
      Math.hypot(p.getX(k)-hx,p.getY(k)-hy)>=spec.root_radius_m&&
      Math.hypot(p.getX(k)-hx,p.getY(k)-hy)<=spec.visual_radius_m+.006);
    (blade?blades:body).push(...tri);
  }
  if(blades.length<30||blades.length>index.length*.18)return null;
  return {body,blades};
}
export function createConfiguredModel(entry){
  const config=entry.config,p=config.aircraft_physics,m=config.model_asset;
  const cg=new THREE.Vector3(...p.local_offsets_threejs.cg_offset_xyz);
  const lod=new THREE.LOD(),near=new THREE.Group();
  lod.name=entry.aircraft_id;lod.addLevel(near,0);
  lod.userData.config=config;lod.userData.tyres=Object.values(p.local_offsets_threejs.gear_contact_xyz)
    .map(x=>new THREE.Vector3(...x).sub(cg));
  // Intentionally no fabricated substitute geometry after an asset failure.
  const empty=new THREE.Group();near.add(empty);
  let animated=[],model,propeller,blur;
  if(p.propulsion.type==='PROPELLER'){
    const diameter=m.visual_propeller?.visual_radius_m??p.propulsion.prop_diameter_m/2;
    blur=new THREE.Mesh(new THREE.CircleGeometry(diameter,48),new THREE.MeshBasicMaterial({
      color:0x726a61,side:THREE.DoubleSide,transparent:true,opacity:.17,depthWrite:false}));
    blur.name='Procedural propeller motion blur';
    blur.userData.propCoverage=true;
    blur.position.set(...(m.visual_propeller?.hub_xyz??p.local_offsets_threejs.thrust_origin_xyz)).sub(cg);
    blur.visible=false;near.add(blur);
  }
  lod.userData.update=(dt,rpm,servos,flight)=>{
    for(const {node,rest,axis,direction} of animated){
      node.quaternion.copy(rest).multiply(new THREE.Quaternion().setFromAxisAngle(axis,direction*(1-flight.gearExtension)*Math.PI/2));
    }
    if(blur){
      blur.visible=lod.userData.loaded&&rpm>1500;
      blur.material.opacity=Math.min(.23,.07+rpm/flight.power.ratedRPM*.13);
    }
    if(propeller){
      propeller.visible=!blur?.visible;
      propeller.rotateZ(-dt*rpm*Math.PI/30*(p.propulsion_advanced.rotation_dir_from_pilot==='CW'?1:-1));
    }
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
    if(!propeller&&m.visual_propeller&&root?.isMesh){
      const parts=partitionPropeller(root.geometry,m.visual_propeller);
      if(parts){
        const bladeGeometry=new THREE.BufferGeometry();
        for(const [name,attr] of Object.entries(root.geometry.attributes))bladeGeometry.setAttribute(name,attr);
        bladeGeometry.setIndex(parts.blades);
        root.geometry.setIndex(parts.body);
        const bladeMesh=new THREE.Mesh(bladeGeometry,root.material);
        bladeMesh.castShadow=bladeMesh.receiveShadow=true;
        propeller=new THREE.Group();propeller.position.set(...m.visual_propeller.hub_xyz);
        bladeMesh.position.copy(propeller.position).negate();propeller.add(bladeMesh);root.add(propeller);
        lod.userData.propellerSeparated=true;
      }
    }
    lod.userData.gearAnimation=animated.length>0;
    lod.userData.mergedMesh=m.merged_mesh;
    near.remove(empty);near.add(model);lod.userData.loaded=true;
  },undefined,error=>{lod.userData.failed=true;console.error('Aircraft GLB failed',entry.aircraft_id,error);});
  return lod;
}
