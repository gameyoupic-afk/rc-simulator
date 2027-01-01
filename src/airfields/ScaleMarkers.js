import * as THREE from 'three';
import {world} from './SagotRiLayout.js';
import {SAGOT_AIRFIELD} from './SagotRiAirfield.js';
// Optional training reference props, not claims of surveyed structures.
// Stay on the shoulder, beyond the asphalt and outside marked flight paths.
export function scaleMarkers(scene,query){
  const root=new THREE.Group();root.name='Training scale references (provisional)';
  const brown=new THREE.MeshStandardMaterial({color:0x8b7866,roughness:.88});
  const steel=new THREE.MeshStandardMaterial({color:0x55595a,metalness:.45,roughness:.62});
  const orange=new THREE.MeshStandardMaterial({color:0xf27822,roughness:.86});
  const white=new THREE.MeshStandardMaterial({color:0xe9e4d5,roughness:.66});
  const black=new THREE.MeshStandardMaterial({color:0x2c2f30,roughness:.9});
  function place(obj,u,v){
    const [x,z]=world(u,v),s=query.sampleGround(x,z);
    if(!s.hit||s.surface==='water')return;
    obj.position.set(x,s.height,z);obj.rotation.y=-SAGOT_AIRFIELD.runway.headingDeg*Math.PI/180;
    root.add(obj);
    obj.traverse(m=>{if(m.isMesh){m.castShadow=m.receiveShadow=true;m.userData.airfieldSurface='obstacle';}});
  }
  const box=(w,h,d,mat,x,y,z)=>{
    const m=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),mat);m.position.set(x,y,z);return m;
  };
  const table=new THREE.Group();table.add(box(1.3,.044,.62,brown,0,.728,0));
  for(const x of [-.56,.56])for(const z of [-.24,.24])table.add(box(.045,.706,.045,steel,x,.353,z));
  place(table,SAGOT_AIRFIELD.lineup.u-4,9.25);
  for(const u of [-SAGOT_AIRFIELD.runway.lengthM/2+3,SAGOT_AIRFIELD.runway.lengthM/2-3]){
    const cone=new THREE.Group();
    cone.add(box(.33,.035,.33,black,0,.0175,0));
    const base=new THREE.Mesh(new THREE.CylinderGeometry(.035,.14,.465,20),orange);
    base.position.y=.2675;cone.add(base);
    const band=new THREE.Mesh(new THREE.CylinderGeometry(.072,.092,.085,20),white);
    band.position.y=.30;cone.add(band);place(cone,u,8.8);
  }
  scene.add(root);query.refresh();return root;
}
