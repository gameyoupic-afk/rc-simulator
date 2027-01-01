import * as THREE from 'three';
import { pavement } from './SagotRiPavement.js';

// Surveyed runway geometry. Coordinate convention: Three.js X=east, Y=up, Z=south.
// The local +Z runway axis is rotated to the surveyed 047-degree heading.
export const SAGOT_AIRFIELD = Object.freeze({
  id: 'sagot-ri-rc-airfield',
  name: 'Bluesky RC 비행장',
  origin: { latitude: 37.151573, longitude: 126.742989 },
  runway: { lengthM: 341.5, asphaltWidthM: 14, shoulderWidthM: 3, headingDeg: 47, surface: 'asphalt' },
  // Raised blocks along both asphalt edges. The pilot confirmed that aircraft
  // hit them; height and width are estimates until the site photos arrive.
  kerb: Object.freeze({ heightM:.10, widthM:.16, source:'estimate' }),
  // User-marked simulator view, approximate metres along 047° and toward
  // the wetland. The runway origin and survey calibration remain unchanged.
  lineup: Object.freeze({ u:-63.5, v:3.5, pilotV:8.55, windsockV:-9.5, windsockRightM:5 }),
  site: { radiusM: 800, approximateElevationM: 3 }
});

function createWindsock() {
  const mast = new THREE.Group();
  mast.name = 'observed red windsock (approximate position)';
  mast.userData.isWindsock = true;
  const metal = new THREE.MeshStandardMaterial({color:0xc1c1b6, roughness:0.52, metalness:0.34});
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.038,0.063,5.2,12),metal);
  pole.position.y=2.6;
  pole.userData.airfieldSurface='obstacle';
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.24,0.009,6,24),metal);
  ring.position.set(0,4.82,0.26);
  const cloth = new THREE.CylinderGeometry(0.055,0.24,1.65,16,12,true);
  // The wide mouth is at the pole. +Z in mast space points downwind.
  cloth.translate(0,0.825,0).rotateX(Math.PI/2);
  const rest=cloth.attributes.position.clone();
  const sock = new THREE.Mesh(cloth,new THREE.MeshStandardMaterial({
    color:0xd43621, roughness:0.83, side:THREE.DoubleSide
  }));
  sock.name='Windsock cloth';
  sock.position.copy(ring.position);
  mast.add(pole,ring,sock);
  const {u,windsockV,windsockRightM}=SAGOT_AIRFIELD.lineup;
  mast.position.set(-windsockV,0.065,u+windsockRightM);
  let bearing,sockSpeed,lag=0;
  mast.userData.advance=(time,wind,dt)=>{
    const target=-(wind.directionDeg??0)*Math.PI/180;
    const speed=Math.max(0,wind.speedMps+(wind.gustMps ?? 0));
    if(bearing===undefined||time===0||dt===undefined){
      bearing=target;
      sockSpeed=speed;
      lag=0;
      dt=0;
    }
    // Let the swivel lead the fabric. Keep the last direction in still air.
    const difference=Math.atan2(Math.sin(target-bearing),Math.cos(target-bearing));
    const delta=difference*(1-Math.exp(-dt*Math.min(11,speed*2.4)));
    bearing+=delta;
    lag=(lag-delta)*Math.exp(-dt*6);
    sockSpeed+=(speed-sockSpeed)*(1-Math.exp(-dt*(speed>sockSpeed?8:3.8)));
    mast.rotation.y=bearing-(mast.parent?.rotation.y??0);
  };
  mast.userData.update=(time,wind,dt)=>{
    if(dt!==0||bearing===undefined||time===0)mast.userData.advance(time,wind,dt);
    const tilt=1.52*Math.exp(-sockSpeed*.48);
    const flutter=Math.min(1,sockSpeed/4);
    const p=cloth.attributes.position;
    for(let i=0;i<p.count;i++) {
      const t=cloth.attributes.uv.getY(i), d=t*1.65;
      const angle=tilt*(0.66+0.34*t);
      const tangent=angle*Math.min(1,t*5);
      const wave=flutter*t*(Math.sin(time*10-7*t)+.32*Math.sin(time*17-13*t));
      const twist=lag*t*.7;
      const lateral=rest.getX(i)+.064*wave;
      const forward=d*Math.cos(angle)+rest.getY(i)*Math.sin(tangent);
      p.setXYZ(i,lateral*Math.cos(twist)+forward*Math.sin(twist),
        rest.getY(i)*Math.cos(tangent)-d*Math.sin(angle)+.031*wave,
        forward*Math.cos(twist)-lateral*Math.sin(twist));
    }
    p.needsUpdate=true;
    cloth.computeVertexNormals();
  };
  mast.userData.update(0,{speedMps:2});
  cloth.boundingSphere=new THREE.Sphere(new THREE.Vector3(),1.95);
  return mast;
}

export function createRunway(scene,survey=false) {
  const {runway,kerb}=SAGOT_AIRFIELD;
  const {lengthM,asphaltWidthM,shoulderWidthM,headingDeg}=runway;
  const group = new THREE.Group();
  group.name='Sagot-ri surveyed runway and shoulders';
  group.rotation.y=THREE.MathUtils.degToRad(180-headingDeg);

  function slab(name,w,h,d,x,y,z,material,surface) {
    const mesh=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),material);
    mesh.position.set(x,y,z);
    mesh.name=name;
    mesh.userData.airfieldSurface=surface;
    group.add(mesh);
  }
  // Extend the side walls to the surrounding plain while retaining the old
  // contact heights of +0.065 m at the shoulders and +0.135 m at the asphalt.
  const width=asphaltWidthM+shoulderWidthM*2;
  slab('Runway shoulders',width,0.24,lengthM+42,0,survey?-.185:-0.055,-21,
    pavement('shoulder',0x958d7c,runway,survey),'rough');
  slab('Runway asphalt and painted lines',asphaltWidthM,survey ? .25 : 0.12,lengthM,0,survey ? .01 : 0.075,0,
    pavement('runway',0x505152,runway,survey),'runway');

  // Raised edging blocks stand outside the surveyed asphalt width. They are
  // solid for wheels, propellers and airframes (AirfieldSurfaceQuery.kerbContact).
  const curb=pavement('curb',0xb7b3a7,runway,survey);
  const depth=(survey ? .22:.095)+kerb.heightM;
  for(const side of [-1,1]) {
    slab('Concrete edging',kerb.widthM,depth,lengthM,side*(asphaltWidthM+kerb.widthM)/2,.135+kerb.heightM-depth/2,0,curb,'concrete');
    group.children.at(-1).userData.kerb=true;
    group.children.at(-1).castShadow=true;
  }
  // Local X already crosses the runway. The 88.2° report angle belongs to
  // the Namyang bridge and does not define this transverse approach.
  slab('South-west crossroad',92,0.32,9,0,-0.025,-(lengthM/2+21),
    pavement('crossroad',0x5b5a57,runway,survey),'road');

  const windsock=createWindsock();
  if(survey)windsock.position.y=-.065;
  group.add(windsock);
  group.userData.windsock=windsock;
  group.traverse(o=>{if(o.isMesh) o.receiveShadow=true;});
  scene.add(group);
  return group;
}
