import * as THREE from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {controls,objects,datum} from './SurveyData.js';
import {Builder,house as dwelling,factory} from './Buildings.js';
import {pavementScan} from './RunwayScan.js';
import {rng} from './SagotRiLayout.js';

// Namyang bridge axis follows H04–H07. Coordinates of the junctions resolve
// to 310 m vs ~325 m reported. Arch rise, piers and hangers are provisional.
export function crossing(root){
  const group=new THREE.Group(),[x,z,h]=controls[5];
  const dx=controls[7][0]-controls[4][0],dz=controls[7][1]-controls[4][1];
  const len=Math.hypot(dx,dz),deck=datum+h;
  group.name='38 • Namyang through arch';group.position.set(x,deck,z);
  group.rotation.y=-Math.atan2(dz,dx);root.add(group);
  const batches=new Map();
  function part(color,geometry,surface){
    const key=color+surface;
    if(!batches.has(key))batches.set(key,{color,surface,list:[]});
    batches.get(key).list.push(geometry);
  }
  const pale=0xe1ded0,steel=0x647275,concrete=0xa7a18f;
  const box=(col,x,y,z,w,h,d,s)=>part(col,new THREE.BoxGeometry(w,h,d).translate(x,y,z),s);
  function beam(color,x,y,z,X,Y,Z,r,s){
    const a=new THREE.Vector3(x,y,z),b=new THREE.Vector3(X,Y,Z),dir=b.clone().sub(a);
    const geo=new THREE.CylinderGeometry(r,r,dir.length(),8);
    geo.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,1,0),dir.normalize()));
    geo.translate((x+X)/2,(y+Y)/2,(z+Z)/2);part(color,geo,s);
  }
  const half=len/2,span=80,rise=objects[2]-.93,arc=t=>.34+rise*(1-(t/span)**2);
  box(0x535450,0,-.14,0,span*2,.28,10,'bridge');
  box(0xd6ac49,0,.009,0,span*2,.016,.16);
  for(const s of [-1,1]){
    const l=half-span,mid=s*(half+span)/2;
    const drop=h-controls[s<0?4:7][2];
    const slab=(col,y,z,w,d,surface)=>part(col,new THREE.BoxGeometry(Math.hypot(l,drop),w,d)
      .rotateZ(-s*Math.atan2(drop,l)).translate(mid,y-drop/2,z),surface);
    slab(0x535450,-.14,0,.28,10,'bridge');slab(0xd6ac49,.009,0,.016,.16);
    for(const side of [-1,1]){
      slab(steel,-.65,side*3.65,.85,.64);
      slab(pale,.37,side*4.82,.74,.3,'obstacle');
      slab(pale,.008,side*4.2,.015,.14);
    }
    for(const t of [82,114,144]){
      box(concrete,t*s,-1.64,0,2.2,1,9.6,'obstacle');
      for(const j of [-1,1])beam(concrete,t*s,-1.9,j*3,t*s,-7,j*3,.8,'obstacle');
    }
    const a=4.8*s;
    box(pale,0,.29,a,160,.58,.34,'obstacle');
    box(pale,0,.009,4.2*s,160,.016,.14);
    box(steel,0,-.68,a,160,1.13,.55);
    beam(steel,-80,1,a,80,1,a,.086);
    for(let t=-80;t<80;t+=4){
      beam(pale,t,arc(t),a,t+4,arc(t+4),a,.59,'obstacle');
      beam(steel,t,.51,a,t,1,a,.063);
      if(t%8===0&&t>-80)beam(steel,t,.5,a,t,arc(t),a,.094,'obstacle');
      if(s===1&&Math.abs(t)<=56&&t%16===0)beam(pale,t,arc(t),-a,t,arc(t),a,.27,'obstacle');
    }
  }
  for(const {color,surface,list} of batches.values()){
    const m=new THREE.Mesh(mergeGeometries(list),new THREE.MeshStandardMaterial({color,roughness:.72}));
    if(color===0x535450){
      // The deck continues the asphalt of the road on either side.
      const {position,uv}=m.geometry.attributes;
      for(let i=0;i<uv.count;i++)uv.setXY(i,(.8*position.getX(i)+.6*position.getZ(i))/5.3,(.8*position.getZ(i)-.6*position.getX(i))/5.3);
      group.userData.ready=pavementScan().then(maps=>{
        if(!maps)return;
        Object.assign(m.material,{map:maps[0],normalMap:maps[1],roughness:.92});
        m.material.color.setRGB(2.0,1.85,1.62);m.material.needsUpdate=true;
      });
    }
    if(surface)m.userData.airfieldSurface=surface;
    m.castShadow=m.receiveShadow=true;group.add(m);
    for(const g of list)g.dispose();
  }
}

export function village(root,{ground}){
  const blocks=[],bounds=[],builder=new Builder();
  const dummy=new THREE.Object3D();
  const toWorld=(a,b)=>[(a-1317)/1.433,(b-1335)/1.433];
  // Polytunnels with curved film and hoops, following the garden parcel.
  function tunnel(a,b){
    const [x,z]=toWorld(a,b),theta=-48*Math.PI/180,c=Math.cos(theta),s=Math.sin(theta);
    const base=ground(x,z),height=objects[8],w=38,d=10;
    const span=(u,v,t,width,h,depth,col,pitch=0)=>
      blocks.push([x+u*c-t*s,base+v,z+t*c+u*s,width,h,depth,col,-theta,pitch]);
    let low=base;
    for(const u of [-19,19])for(const t of [-5,5])low=Math.min(low,ground(x+u*c-t*s,z+t*c+u*s));
    const bottom=low-base-.24;
    const step=Math.PI/12;
    for(let i=0;i<12;i++){
      const p=i*step,q=p+step;
      const y1=.95+(height-.95)*Math.sin(p),y2=.95+(height-.95)*Math.sin(q);
      const t1=-5*Math.cos(p),t2=-5*Math.cos(q);
      const depth=Math.hypot(t2-t1,y2-y1)+.04,pitch=-Math.atan2(y2-y1,t2-t1);
      span(0,(y1+y2)/2,(t1+t2)/2,w,.075,depth,0xbecfca,pitch);
      for(let u=-18;u<=18;u+=6)span(u,(y1+y2)/2+.055,(t1+t2)/2,.095,.049,depth,0x637479,pitch);
      span(0,(bottom+Math.min(y1,y2))/2,(t1+t2)/2,w-.04,Math.min(y1,y2)-bottom,t2-t1+.01,0x9fae9e);
    }
    for(const u of [-19,19])span(u,1,0,.12,2.25,2.5,0x637373);
    bounds.push([x,z,Math.abs(w*c)+Math.abs(d*s),Math.abs(d*c)+Math.abs(w*s),base+height]);
  }
  function house(a,b,w,d,h,angle,style='house'){
    const [x,z]=toWorld(a,b),theta=angle*Math.PI/180,c=Math.cos(theta),s=Math.sin(theta);
    const base=ground(x,z),van=style==='van',wall=0xe4e0d3,roof=0xdfdfd2;
    function block(u,v,t,width,height,depth,color,pitch=0){
      blocks.push([x+u*c-t*s,base+v,z+t*c+u*s,width,height,depth,color,-theta,pitch]);
    }
    let low=base;
    for(const u of [-w/2,w/2])for(const v of [-d/2,d/2])low=Math.min(low,ground(x+u*c-v*s,z+v*c+u*s));
    if(van){
      // Caravans sit on a chassis with roof vents, dark window strips and steps.
      block(0,.37,0,w*.8,.18,d*.89,0x3a4040);
      block(0,(h+.26)/2,0,w,h-.54,d,wall);
      block(0,h-.14,0,w+.04,.12,d+.08,roof);
      block(.2,h-.045,-1.2,.88,.09,1.08,0x9ea9aa);
      block(0,h-.05,1.2,1.1,.09,.63,0xc4ccc9);
      for(const side of [-1,1]){
        block(w*.5*side,1.65,-1.1,.05,.68,2.4,0x35494e);
        block(w*.5*side,1.18,0,.065,.12,d-.13,0x637679);
        block(w*.41*side,.32,.4,.32,.68,.72,0x313336);
        block(0,1.67,side*d*.5,w*.7,.66,.05,0x4c5e60);
      }
      block(w*.5+.25,.26,2.24,.57,.2,1.15,0x797d77);
      bounds.push([x,z,Math.abs(w*c)+Math.abs(d*s),Math.abs(d*c)+Math.abs(w*s),base+h]);
      return;
    }
    (style==='factory'?factory:dwelling)(builder,{x,y:base,z,w,d,h,angle:theta,sink:base-low+.24,seed:a*31+b});
    bounds.push([x,z,Math.abs(w*c)+Math.abs(d*s),Math.abs(d*c)+Math.abs(w*s),base+h]);
  }
  for(const [x,y] of [[566,1272],[608,1301],[570,1368],[644,1353],[696,1303],[726,1322],[736,1244],[677,1271]])house(x,y,15,10,objects[6],-24);
  for(let i=0;i<9;i++)house(81+i*38,1402+i*12+Math.sin(1.8*i)*31,14,10,objects[7],15);
  for(let i=0;i<5;i++)house(1160+10*Math.sin(i*2),905+i*26,12,8,5.3,-10+i*4);
  for(let i=0;i<4;i++)tunnel(458+19*i,1532+i*17);
  house(495,1476,12,8,5,32);house(575,1546,13,8,5,30);
  for(let i=0;i<10;i++)house(1060+i*12,232-i,3,8,objects[9],-5,'van');
  for(let i=0;i<12;i++)house(1239+11.5*i,207-19*Math.sin(i*.26),3,8,objects[9],5,'van');
  for(let i=0;i<8;i++)house(1377-i*11,246-i*3,3,8,objects[9],-39+i*3,'van');
  house(1196,211,20,8,4,-15);house(1337,215,20,7,4,4);
  house(1889,660,110,45,objects[3],-42,'factory');
  house(1925,732,51,24,7,-42,'factory');
  house(1848,794,42,17,6,-42,'factory');
  for(const [a,b] of [[1776,731],[1805,708],[1806,754]]){
    const [x,z]=toWorld(a,b),y=ground(x,z);
    builder.drum(x,y-.15,z,7.6,objects[4]+.15);
    bounds.push([x,z,15,15,y+objects[4]]);
  }
  // Small provisional sluice across the connecting channel at basin 5.
  const [gx,gz]=toWorld(1226,1591);
  for(const side of [-1,1]){
    blocks.push([gx+side*3.1,.1,gz-side*2.7,.65,4,.65,0x918c79,0,0]);
  }
  blocks.push([gx,1.75,gz,9.2,.32,1.1,0x586464,.716,0]);
  blocks.push([gx,-.68,gz,8,1.9,.28,0x57665e,.716,0]);
  bounds.push([gx,gz,6.9,6.1,1.91]);
  for(const mesh of builder.meshes())root.add(mesh);
  for(const [geo,items] of [[new THREE.BoxGeometry(),blocks]]){
    const batch=new THREE.InstancedMesh(geo,new THREE.MeshStandardMaterial({roughness:.77}),items.length);
    items.forEach(([x,y,z,w,h,d,col,theta,pitch],i)=>{
      dummy.position.set(x,y,z);dummy.rotation.set(pitch,theta,0,'YXZ');dummy.scale.set(w,h,d);dummy.updateMatrix();
      batch.setMatrixAt(i,dummy.matrix);batch.setColorAt(i,new THREE.Color(col));
    });
    batch.userData.collisionBoxes=bounds;
    batch.castShadow=batch.receiveShadow=true;
    root.add(batch);
  }
  return bounds;
}
