import { aircraftRegistry, defaultAircraftId } from '../config/aircraft.js';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

// Loading and network-error fallback only. Never swap out a loaded scan.
function silhouette() {
  const group=new THREE.Group();
  const paint=new THREE.MeshStandardMaterial({color:0xf1efe8});
  const trim=new THREE.MeshStandardMaterial({color:0xf04b25});
  const glass=new THREE.MeshStandardMaterial({color:0x211e25});
  function part(x,y,z,w,h,l,mat=paint,geo=new THREE.SphereGeometry(.5,12,8)){
    const obj=new THREE.Mesh(geo,mat);
    obj.position.set(x,y,z);
    obj.scale.set(w,h,l);
    obj.castShadow=true;
    group.add(obj);
    return obj;
  }
  const body=part(0,0,.185,.126,.99,.15,paint,new THREE.CylinderGeometry(.54,.12,1,12));
  body.rotation.x=-Math.PI/2;
  part(0,.073,.04,.114,.12,.36,glass);
  part(0,.054,.145,.114,.064,.77,trim);
  part(0,.02,.19,.134,.04,.78,glass);
  part(0,-.025,.606,.45,.024,.14);
  part(0,.04,.65,.023,.175,.14,trim,new THREE.BoxGeometry());
  part(0,.024,-.29,.077,.077,.12,trim);
  for(const s of [-1,1]){
    // Straight trailing edge and swept leading edge. Adjacent paint panels
    // share a common edge to avoid shimmer when viewed at a grazing angle.
    const strip=(a,b,material)=>{
      const points=[];
      for(const x of [a,b]){
        const z=-.106+.196*x;
        points.push(x*s,0,z, x*s,.016,(z+.17)/2, x*s,0,.17, x*s,-.013,(z+.17)/2);
      }
      const indices=[];
      for(let k=0;k<4;k++){
        const n=(k+1)%4;
        indices.push(k,n,k+4,n,n+4,k+4);
      }
      const g=new THREE.BufferGeometry();
      g.setAttribute('position',new THREE.Float32BufferAttribute(points,3));
      g.setIndex(s>0?indices:indices.reverse());
      g.computeVertexNormals();
      part(0,0,0,1,1,1,material,g);
    };
    strip(0,.427,paint);
    strip(.427,.458,glass);
    strip(.458,.585,trim);
    part(.135*s,-.141,-.15,.046,.058,.098,trim);
    part(.09*s,-.075,-.15,.015,.16,.025).rotation.z=s*.61;
  }
  return group;
}

// The decimated GLB is one welded mesh. In source coordinates both blade
// tips lie within z=.420–.443 and the spinner stays within a 19 mm radius.
// Separate only the indexed blade faces, leaving the spinner and cowl fixed.
const hub=new THREE.Vector3(-.0058,.195,.431);
const shaft=new THREE.Vector3(0,.074,1).normalize();

function blades(mesh) {
  const geometry=mesh.geometry;
  const {position}=geometry.attributes;
  const prop=[],fixed=[];
  const exterior=i=>position.getZ(i)>.419 && position.getZ(i)<.444 &&
    Math.hypot(position.getX(i)-hub.x,position.getY(i)-hub.y)>.019;
  const index=geometry.index.array;
  for(let i=0;i<index.length;i+=3){
    const a=index[i],b=index[i+1],c=index[i+2];
    (exterior(a)||exterior(b)||exterior(c)?prop:fixed).push(a,b,c);
  }
  if(!prop.length)return null;
  const bladeGeometry=new THREE.BufferGeometry();
  for(const [name,attribute] of Object.entries(geometry.attributes))bladeGeometry.setAttribute(name,attribute);
  bladeGeometry.setIndex(prop);
  geometry.setIndex(fixed);
  const rotor=new THREE.Group();
  rotor.position.copy(hub);
  const blade=new THREE.Mesh(bladeGeometry,mesh.material);
  blade.position.copy(hub).negate();
  blade.castShadow=true;
  rotor.add(blade);
  // Fill the two openings in the welded spinner where the blades used to join.
  const collar=new THREE.Mesh(new THREE.CylinderGeometry(.016,.018,.027,32),
    new THREE.MeshStandardMaterial({color:0xe5e3df,roughness:.42}));
  collar.position.copy(hub);
  collar.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),shaft);
  mesh.add(collar,rotor);
  return rotor;
}

// Approximate hinge lines in the supplied mesh. Relative morph targets
// preserve the neutral scan and avoid cracks at shared control-surface edges.
function rig(mesh) {
  const g=mesh.geometry;
  const p=g.attributes.position;
  const deltas=Array.from({length:3},()=>new THREE.BufferAttribute(new Float32Array(p.count*3),3));
  const smooth=THREE.MathUtils.smoothstep;
  for(let i=0;i<p.count;i++){
    const x=p.getX(i)-hub.x,y=p.getY(i),z=p.getZ(i),r=Math.abs(x);
    if(z>-.055 && z<.016 && r>.095){
      const arm=.016-z;
      deltas[0].setY(i,-Math.sign(x)*arm*.35*smooth(r,.095,.135));
    }
    if(z<-.49 && y>.125 && y<.161 && r>.014){
      deltas[1].setY(i,(-.49-z)*.34*smooth(r,.014,.036));
    }
    if(z<-.521 && r<.014 && y>.09){
      deltas[2].setX(i,-(-.521-z)*.43*smooth(y,.09,.115));
    }
  }
  g.morphAttributes.position=deltas;
  g.morphTargetsRelative=true;
  mesh.updateMorphTargets();
  return mesh.morphTargetInfluences;
}

// Approximate blade coverage decreases with radius and tapers at the tips.
function propDisc(){
  const size=64, pixels=new Uint8Array(size*size*2);
  for(let i=0;i<size*size;i++){
    const r=Math.hypot(i%size+.5-size/2,Math.floor(i/size)+.5-size/2)/(size/2);
    const fraction=Math.min(.32,.056/Math.max(.1,r))*(1-THREE.MathUtils.smoothstep(r,.83,1));
    pixels[i*2+1]=Math.round(255*fraction);
  }
  const coverage=new THREE.DataTexture(pixels,size,size,THREE.RGFormat);
  coverage.magFilter=coverage.minFilter=THREE.LinearFilter;
  coverage.needsUpdate=true;
  const material=new THREE.MeshBasicMaterial({color:0x191d27,side:THREE.DoubleSide,
    transparent:true,depthWrite:false,opacity:0,alphaMap:coverage});
  return new THREE.Mesh(new THREE.CircleGeometry(.151,64),material);
}

export function createAngel(){
  const lod=new THREE.LOD();
  const near=new THREE.Group();
  lod.addLevel(near,0);
  // Breakup reads level zero. One aircraft stays affordable even at full pilot zoom.
  near.add(silhouette());
  const blur=propDisc();
  blur.userData.propCoverage=true;
  blur.position.copy(hub);
  blur.quaternion.setFromUnitVectors(new THREE.Vector3(0,0,1),shaft);
  let rotor,controls;
  lod.userData.update=(dt,rpm,servos={})=>{
    if(controls){
      controls[0]=servos.roll??0;
      controls[1]=servos.pitch??0;
      controls[2]=servos.yaw??0;
    }
    if(!rotor)return;
    // Above twelve revolutions per second use a disc to avoid temporal aliasing.
    rotor.visible=rpm<720;
    if(rotor.visible)rotor.rotateOnAxis(shaft,-dt*rpm*Math.PI/30);
    blur.material.opacity=1.25*THREE.MathUtils.smoothstep(rpm,200,720);
    blur.visible=rpm>200;
  };
  new GLTFLoader().load(aircraftRegistry[defaultAircraftId].modelUrl,({scene})=>{
    // X extrema are wingtips. The empennage spans 0.46 m at -Z and the spinner is at +Z.
    // Keep source units. Register the wheel bottoms and a provisional CG near the wing.
    scene.rotation.y=Math.PI;
    scene.position.set(-.0054,-.17,.13);
    const mesh=scene.getObjectByProperty('isMesh',true);
    mesh.castShadow=mesh.receiveShadow=true;
    if(mesh.material.map)mesh.material.map.anisotropy=8;
    rotor=blades(mesh);
    controls=rig(mesh);
    mesh.add(blur);
    near.remove(near.children[0]);
    near.add(scene);
    lod.userData.loaded=true;
  },undefined,error=>{lod.userData.failed=true;console.warn('ANGEL F3A 경량 모델 사용',error);});
  return lod;
}
