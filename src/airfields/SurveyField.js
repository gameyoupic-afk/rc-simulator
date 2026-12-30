import * as THREE from 'three';
import {surfaceMesh} from './SurveyMesh.js';
import {village,crossing} from './SurveyStructures.js';
import {addVerge} from './SurveyVerge.js';
import {addReeds,replaceCard} from './SurveyReeds.js';
import {addWoodland,inFrontStand} from './SurveyWoodland.js';
import {addReedRange,vergeRow} from './SurveyRange.js';
import {plants} from './SagotRiVegetation.js';
import {land,standDensity} from './SurveyAtlas.js';
import {local,world,rng} from './SagotRiLayout.js';
import {objects,controls,zones,zoneData} from './SurveyData.js';

function populate(root,terrain,buildings,treeStudy){
  const {ground,kind,water}=terrain;
  const random=rng(65334),matrix=new THREE.Object3D(),tint=new THREE.Color();
  const wood=[],grass=[],reeds=[],bushes=[],stand=[],outer=[],scrub=[];
  function put(list,x,z,h,w,color){
    list.push([x,ground(x,z)-h*.045,z,w,h,color]);
  }
  const forest=[0x435d32,0x495a26,0x596832,0x67743a,0x455e37,0x34482a];
  const clear=(u,v)=>Math.abs(v)<13&&Math.abs(u)<216||Math.abs(u+192)<7&&Math.abs(v)<48;
  for(let i=0;i<31500;i++){
    const x=-995+1050*random(),z=-795+940*random();
    if(kind(x,z)!==land.forest||kind(x+3,z)!==land.forest||kind(x,z+3)!==land.forest||water(x,z))continue;
    if(buildings.some(([a,b,w,d])=>Math.abs(x-a)<w/2+4&&Math.abs(z-b)<d/2+4))continue;
    const h=objects[5]+5*(random()-.5);
    const variety=Math.min(.99,random()*.58+.21+.12*Math.sin(x*.055)+.09*Math.cos(z*.08));
    put(wood,x,z,h,h*(.64+random()*.52),forest[Math.floor(6*variety)]);
  }
  // Ribbon-shaped wetland clusters vary in density without a regular planting grid.
  for(let i=0;i<132000;i++){
    const u=random()*2200-1080,v=random()*720-176;
    if(clear(u,v)||Math.abs(u+190-(v-182)*.055)<9&&v>30&&v<495)continue;
    const [x,z]=world(u,v),id=kind(x,z);
    if(water(x,z))continue;
    if(id===land.bank){
      const h=objects[10]+random()-.5;
      const clump=standDensity(x*.56,z*.56);
      const chance=random(),width=random(),tone=random();
      if(chance<.04+.41*clump*clump)put(bushes,x,z,h,h*(1.25+width),tone<.6?0x758139:0x61743c);
      else put(reeds,x,z,h,2.7+width*3.3,clump>.66?0x909344:tone<.55?0xb09053:0x968652);
    }else if(id===land.scrub){
      put(bushes,x,z,.84+random()*.52,1.6+random()*2.8,0x667234);
    }
  }
  // Trace the open edges, planting broken lines of reeds in the shallows.
  const bank=rng(2241);
  for(let i=0;i<132000;i++){
    const u=bank()*2300-1150,v=bank()*565-28;
    if(clear(u,v)||Math.abs(u+190-(v-182)*.055)<10&&v>30&&v<495)continue;
    const [x,z]=world(u,v),w=water(x,z);
    if((w!==1&&w!==3)||kind(x,z)<128)continue;
    const near=w===1?land.bank:land.scrub;
    const d=1.5+bank()*3.7;
    if(kind(x-d,z)!==near&&kind(x+d,z)!==near&&kind(x,z-d)!==near&&kind(x,z+d)!==near)continue;
    const density=standDensity(x,z);
    if(bank()>density+.13)continue;
    const h=(w===1?1.48:.54)+bank()*.94;
    put(reeds,x,z,h,h*(.83+bank()*.62),density>.65?0x78813b:0xad9052);
    // Grow small colonies around the same roots instead of isolated wide cards.
    for(let j=0;j<4;j++){
      const a=x+bank()*3-1.5,b=z+bank()*3-1.5;
      if(water(a,b)!==w||kind(a,b)<128)continue;
      put(reeds,a,b,h*(.71+.35*bank()),h*(.74+.56*bank()),bank()<.6?0x82904d:0xab935b);
    }
  }
  for(let i=0;i<56000;i++){
    const u=random()*422-155,v=-16-random()*147;
    const [x,z]=world(u,v),id=kind(x,z);
    if(id!==land.reed&&id!==land.lowReed)continue;
    const coverage=standDensity(x,z);
    if(random()>coverage)continue;
    const stand=coverage*2-1;
    const h=(id===land.reed?2:1)*(.88+.22*random()+.06*stand);
    put(reeds,x,z,h,1.9+random()*2.2,stand<-.55?0x808445:random()<.48?0xb49555:0xa18e45);
  }
  for(let i=0;i<11700;i++){
    const u=random()*366-194,v=(10.46+random()**2*6.9)*(random()<.5?1:-1);
    if(Math.abs(u+192)<7)continue;
    const [x,z]=world(u,v);
    if(water(x,z)||kind(x,z)>=land.gravel)continue;
    const h=.16+random()**2*.52;
    put(grass,x,z,h,Math.min(h*2.1,.44+random()*.65),random()<.51?0x999352:0x818336);
  }
  // Small growth on the upper scrub, pond island and the triangular grass field.
  // Use independent scatter so new parcels cannot shift the existing forest.
  const fill=rng(2876);
  for(const [x0,z0,sx,sz,count] of [[250,-620,290,310,3800],[455,-320,78,62,520]]){
    for(let i=0;i<count;i++){
      const x=x0+sx*(fill()-.5),z=z0+sz*(fill()-.5);
      if(kind(x,z)!==land.scrub||water(x,z))continue;
      const h=z0===-620 ? .5+fill():.85+.3*fill();
      put(bushes,x,z,h,1.6+h*.95,fill()<.5?0x798342:0x627238);
    }
  }
  for(const [x0,z0,sx,sz,tag,base,variation,count] of [
    [110,-350,280,320,land.short,.16,.08,9000],
    [300,650,540,440,land.meadow,.3,.5,13000],
    [-380,340,640,600,land.lot,.2,.3,13000]
  ]){
    for(let i=0;i<count;i++){
      const x=x0+sx*(fill()-.5),z=z0+sz*(fill()-.5);
      if(kind(x,z)!==tag||water(x,z))continue;
      const h=base+variation*fill();
      put(grass,x,z,h,.65+h*2.8,fill()<.5?0xa69450:0x859447);
    }
  }
  const trees=plants(true,true),blades=plants(false);
  for(const [items,[geo,material],name] of [[wood,trees,'Forest canopy'],[bushes,trees,'Shrub cover'],[grass,blades,'Short verge'],[reeds,blades,'Marsh reeds']]){
    // Split by location so the pilot frustum and small shadow camera discard whole stands.
    const cells=new Map();
    for(const item of items){
      const key=Math.floor(item[0]/320)+':'+Math.floor(item[2]/320);
      if(!cells.has(key))cells.set(key,[]);
      cells.get(key).push(item);
    }
    for(const part of cells.values()){
      const remodel=treeStudy&&items===wood;
      const convert=treeStudy&&items!==grass;
      const skip=items===grass?row=>replaceCard(row)||treeStudy&&vergeRow(row):
        items===reeds?replaceCard:null;
      if(convert){
        for(const item of part){
          random();const yaw=random()*Math.PI;random();
          const light=.7+random()*.6;
          if(remodel)(inFrontStand(item)?stand:outer).push([...item,yaw,light]);
          if(items===bushes)scrub.push([...item,yaw,light]);
        }
        continue;
      }
      const count=skip?part.reduce((n,row)=>n+Number(!skip(row)),0):part.length;
      const mesh=new THREE.InstancedMesh(geo,material,count),boxes=[];
      let i=0;
      part.forEach(item=>{
        const [x,y,z,w,h,col]=item;
        matrix.position.set(x,y,z);matrix.scale.set(w,h,w);
        matrix.rotation.set(.23*(random()-.5),random()*Math.PI,.26*(random()-.5));
        // Consume the original random sequence even for replaced plants.
        const brightness=.7+random()*.6;
        if(skip?.(item))return;
        matrix.updateMatrix();mesh.setMatrixAt(i,matrix.matrix);
        mesh.setColorAt(i++,tint.setHex(col).multiplyScalar(brightness));
        if(items===wood||items===bushes)boxes.push([x,z,w*.49,w*.49,y+h*.89]);
      });
      if(!count)continue;
      mesh.userData.collisionBoxes=boxes;mesh.name=name;
      mesh.receiveShadow=true;mesh.castShadow=items===wood||items===bushes;
      root.add(mesh);
    }
  }
  if(treeStudy){
    addWoodland(root,stand.concat(outer),scrub);
    addReedRange(root,terrain,reeds);
  }
}

export async function surveyField(scene,treeStudy=false){
  const response=await fetch(new URL('../../assets/terrain/sagot-glo30.bin',import.meta.url));
  if(!response.ok)throw Error('GLO-30 '+response.status);
  const grid=new DataView(await response.arrayBuffer());
  if(grid.byteLength!==321*321*2)throw Error('Invalid GLO-30 tile');
  const root=new THREE.Group();
  root.name='Sagot • 39 / airfield';
  const terrain=surfaceMesh(root,grid);
  crossing(root);
  const buildings=village(root,terrain);
  populate(root,terrain,buildings,treeStudy);
  addReeds(root,terrain);
  addVerge(root,terrain);
  scene.add(root);
  const calibration={originX:1317,originY:1335,metresPerDisplayPixel:1/1.433};
  return {root,grid,controls,zones,calibration,zoneData};
}
