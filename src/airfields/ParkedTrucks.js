import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {SAGOT_AIRFIELD} from './SagotRiAirfield.js';

// Three tank trucks where the runway road ends on the factory side, side by side
// across the asphalt with their noses away from the factory (pilot's request,
// 2027-01-02). The exact spacing and the distance to the end are estimates.
const {lengthM,asphaltWidthM}=SAGOT_AIRFIELD.runway;
export const TRUCKS=Object.freeze({lengthM:10.8,widthM:2.5,tailToEndM:.6,across:Object.freeze([-4,0,4]),source:'pilot description, spacing estimated'});
export const truckPlaces=TRUCKS.across.map(v=>({u:lengthM/2-TRUCKS.tailToEndM-TRUCKS.lengthM/2,v}));
if(Math.max(...TRUCKS.across)+TRUCKS.widthM/2>asphaltWidthM/2)throw Error('Trucks stand outside the asphalt');

// Solid parts in metres; the truck faces +Z and stands on y=0. Measured on the model.
const solids=[
  {min:[-1.25,.35,2.4],max:[1.25,3.75,5.2]},    // cab
  {min:[-1.22,.45,-5.45],max:[1.22,1.45,2.4]},  // frame, tool boxes, mudguards
  {min:[-.72,1.45,-5.35],max:[.72,3.05,1.75]},  // the round tank in two steps
  {min:[-1,1.8,-5.3],max:[1,2.7,1.7]},
  {min:[-.78,3.05,-5.35],max:[.78,3.46,1.75]},  // hatches, walkway and rails
  {min:[.3,1.45,1.95],max:[.65,3.96,2.4]},      // exhaust
  {min:[-1.22,0,-4.95],max:[1.22,.45,-1.9]},    // wheels
  {min:[-1.22,0,0],max:[1.22,.45,1]},
  {min:[-1.19,0,3.35],max:[1.19,.45,4.4]}
];
// A little less than a plain far view would need: the pilot's camera zooms in.
const FAR_M=70;

export function parkTrucks(runwayGroup,url=new URL('../../assets/obstacles/',import.meta.url)){
  const root=new THREE.Group();root.name='Tank trucks at the factory end (approximate position)';
  for(const {u,v} of truckPlaces){
    const truck=new THREE.LOD();truck.name='Tank truck';
    // Runway frame: +Z runs toward the factory, +X toward the village side.
    truck.position.set(-v,.135,u);truck.rotation.y=Math.PI;
    truck.userData.solids=solids;root.add(truck);
  }
  runwayGroup.add(root);
  // All trucks share the two meshes and their textures.
  root.userData.load=async()=>{
    const loader=new GLTFLoader(),names=['tank_truck.glb','tank_truck_far.glb'];
    const meshes=await Promise.all(names.map(async name=>{
      const {scene}=await loader.loadAsync(new URL(name,url).href);let mesh;
      scene.traverse(o=>{if(o.isMesh)mesh=o;});
      mesh.material.map.anisotropy=4;
      // The scan marks its paint as bare metal. Painted cab and tank are not.
      mesh.material.metalness=0;return mesh;
    }));
    for(const truck of root.children){
      meshes.forEach((source,i)=>{
        const mesh=new THREE.Mesh(source.geometry,source.material);
        mesh.castShadow=mesh.receiveShadow=true;
        truck.addLevel(mesh,i*FAR_M,.05);
      });
      truck.traverse(o=>{o.updateMatrix();o.matrixAutoUpdate=false;});
    }
    root.updateMatrixWorld(true);
  };
  return root;
}
