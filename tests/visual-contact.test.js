import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {BufferAttribute,BufferGeometry,Group,LOD,Mesh,Vector3} from 'three';
import {ConfiguredFlight} from '../src/core/ConfiguredFlight.js';
import {FLIGHT_STEP as dt} from '../src/core/PhysicsClock.js';
import {WheelRig,wheelWeight} from '../src/aircraft/WheelRig.js';
import {bladeBlur} from '../src/aircraft/ConfiguredModel.js';
import {readMesh,openBorders,repairWinding} from '../tools/seal-voodoo.mjs';

const file=p=>new URL('../'+p,import.meta.url);
const entries=JSON.parse(fs.readFileSync(file('data/aircrafts/manifest.json'))).aircrafts;
// Same registration as the browser loaders, without textures.
function rigged(entry,surface){
  const config=JSON.parse(fs.readFileSync(file(entry.config_path))),flight=new ConfiguredFlight(config,surface);
  const holder=new Group(),near=new Group(),lod=new LOD(),bytes=fs.readFileSync(file(entry.model_path)),meshes=[];
  for(const {mesh:i,translation} of readMesh(bytes).json.nodes){
    const mesh=new Mesh(new BufferGeometry());mesh.geometry.setAttribute('position',new BufferAttribute(readMesh(bytes,i).position,3));
    if(translation)mesh.position.fromArray(translation);
    holder.add(mesh);meshes.push(mesh);
  }
  if(entry.visual_rig==='angel'){holder.rotation.y=Math.PI;holder.position.set(-.0054,-.17,.13);}
  else holder.position.copy(flight.cg).negate();
  near.add(holder);lod.addLevel(near,0);lod.userData.loaded=true;
  return {flight,lod,meshes,rig:new WheelRig(lod,flight,config.model_asset.wheel_regions_m)};
}
function lowest({flight,lod,meshes}){
  lod.position.copy(flight.position);lod.quaternion.copy(flight.quaternion);lod.updateMatrixWorld(true);
  const p=new Vector3(),low=flight.wheels.map(()=>Infinity);
  const wheels=flight.wheels.map(w=>w.arm.clone().applyMatrix4(lod.matrixWorld));
  for(const mesh of meshes)for(let i=0,a=mesh.geometry.attributes.position;i<a.count;i++){
    p.fromBufferAttribute(a,i).applyMatrix4(mesh.matrixWorld);
    wheels.forEach((w,k)=>{if(Math.abs(p.x-w.x)<.04&&Math.abs(p.z-w.z)<.045)low[k]=Math.min(low[k],p.y);});
  }
  return low;
}
for(const entry of entries)test(entry.aircraft_id+': rendered tyres rest within 1 mm of the ground and recover in the air',()=>{
  const s=rigged(entry),shapes=()=>s.meshes.map(m=>m.geometry.attributes.position.array.slice()),original=shapes();
  for(let i=0;i<240;i++)s.flight.step(dt,{gyro:0,throttle:0});
  const before=lowest(s),y=s.flight.position.y;
  s.rig.update();
  const after=lowest(s);
  assert(before.every(x=>x<-.003),before.join());
  assert(after.every(x=>Math.abs(x)<=.001),after.join());
  assert.equal(s.flight.position.y,y);
  s.flight.position.y=50;s.flight.step(dt,{gyro:0});s.rig.update();
  assert.deepEqual(shapes(),original);
  // Restart settles again without accumulating the earlier deformation.
  s.flight.reset();for(let i=0;i<240;i++)s.flight.step(dt,{gyro:0,throttle:0});s.rig.update();
  assert(lowest(s).every(x=>Math.abs(x)<=.001));
});
test('tyres stay rigid while the strut blends into the airframe',()=>{
  const r=[.04,.06,.06,.11];
  assert.equal(wheelWeight(0,0,0,r),1);assert.equal(wheelWeight(0,.06,0,r),1);
  assert.equal(wheelWeight(0,.11,0,r),0);assert.equal(wheelWeight(.05,0,0,r),0);
  assert(Math.abs(wheelWeight(0,.085,0,r)-.5)<1e-9);
});
test('blade to disc cross-fade is monotonic and keeps slow blades visible',()=>{
  assert.equal(bladeBlur(300),0);assert.equal(bladeBlur(1500),1);
  for(let r=0,last=0;r<=3000;r+=50){const x=bladeBlur(r);assert(x>=last);last=x;}
});
test('sealed Voodoo keeps every source vertex position and separates the rotor',()=>{
  const bytes=fs.readFileSync(file('assets/models/voodoo_sealed.glb')),source=readMesh(fs.readFileSync(file('assets/models/voodoo_optimized.glb')));
  const json=readMesh(bytes).json,keys=new Set();
  assert.deepEqual(json.nodes.map(n=>n.name),['P51_Voodoo_1100mm','Spinner','Propeller']);
  const size=bytes.readUInt32LE(12);
  for(const m of json.meshes){
    const a=json.accessors[m.primitives[0].attributes.POSITION],o=28+size+json.bufferViews[a.bufferView].byteOffset;
    if(m.name!=='P51_Voodoo_1100mm')assert(a.max[2]<-.425);
    for(let i=0;i<a.count;i++)keys.add([0,4,8].map(k=>bytes.readFloatLE(o+i*12+k)).join());
  }
  const used=new Set(source.index);
  for(const i of used)assert(keys.has([...source.position.subarray(i*3,i*3+3)].join()));
  const fixed=repairWinding(source.position,source.index);
  assert(fixed.flipped>0);
  assert.equal(openBorders(source.position,fixed.index).borders.length,openBorders(source.position,source.index).borders.length);
});
