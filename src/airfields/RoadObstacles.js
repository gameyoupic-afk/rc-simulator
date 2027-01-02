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

// A steel container with closed ends and a lid of two leaves, close to the right
// edge of the road as seen toward the factory (pilot's pin on a picture of the
// game, 2027-01-02; good to about 2 m along the road). Long side along the road.
export const CONTAINER=Object.freeze({lengthM:3.7,widthM:2.6,toKerbM:.05,u:139,source:'pilot pin, along the road +-2 m'});
export const containerPlace={u:CONTAINER.u,v:asphaltWidthM/2-CONTAINER.toKerbM-CONTAINER.widthM/2};

// Solid parts in metres; the truck faces +Z and stands on y=0. Measured on the model.
const truckSolids=[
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
const containerSolids=[
  {min:[-1.2,0,-1.83],max:[1.2,2.37,1.83]},
  {min:[-.85,2.37,-1.66],max:[.85,2.55,1.56]},  // the lid, a low roof
  {min:[-.45,2.55,-1.66],max:[.45,2.76,1.56]}
];
const kinds=[
  {name:'Tank truck',file:'tank_truck',places:truckPlaces,solids:truckSolids},
  {name:'Steel container',file:'green_container',places:[containerPlace],solids:containerSolids}
];
// A little less than a plain far view would need: the pilot's camera zooms in.
const FAR_M=70;

export function roadObstacles(runwayGroup,url=new URL('../../assets/obstacles/',import.meta.url)){
  const root=new THREE.Group();root.name='Trucks and container on the road (approximate positions)';
  for(const {name,file,places,solids} of kinds)for(const {u,v} of places){
    const body=new THREE.LOD();body.name=name;
    // Runway frame: +Z runs toward the factory, +X toward the village side.
    body.position.set(-v,.135,u);body.rotation.y=Math.PI;
    Object.assign(body.userData,{solids,file});root.add(body);
  }
  runwayGroup.add(root);
  // Bodies of one kind share the two meshes and their textures. One that cannot
  // be drawn is taken away: it must not stay behind as an invisible wall.
  root.userData.load=async()=>{
    const loader=new GLTFLoader();let complete=true;
    await Promise.all(kinds.map(async({file})=>{
      const bodies=root.children.filter(o=>o.userData.file===file);
      try{
        const meshes=await Promise.all([file+'.glb',file+'_far.glb'].map(async name=>{
          const {scene}=await loader.loadAsync(new URL(name,url).href);let mesh;
          scene.traverse(o=>{if(o.isMesh)mesh=o;});
          mesh.material.map.anisotropy=4;
          // The scans mark their paint as bare metal. Painted steel is not.
          mesh.material.metalness=0;return mesh;
        }));
        for(const body of bodies){
          meshes.forEach((source,i)=>{
            const mesh=new THREE.Mesh(source.geometry,source.material);
            mesh.castShadow=mesh.receiveShadow=true;
            body.addLevel(mesh,i*FAR_M,.05);
          });
          body.traverse(o=>{o.updateMatrix();o.matrixAutoUpdate=false;});
        }
      }catch(error){
        console.warn('장애물 모델 로딩 실패',file,error);complete=false;
        for(const body of bodies)body.removeFromParent();
      }
    }));
    root.updateMatrixWorld(true);return complete;
  };
  return root;
}
