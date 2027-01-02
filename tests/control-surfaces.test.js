import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {BufferAttribute,BufferGeometry,Group,Mesh,Vector3} from 'three';
import {ConfiguredFlight} from '../src/core/ConfiguredFlight.js';
import {ServoBench} from '../src/core/ServoBench.js';
import {ControlSurfaces,drawnAngle,surfaceAngles} from '../src/aircraft/ControlSurfaces.js';
import {RateSettings,defaultRates,shape} from '../src/input/RateSettings.js';
import {DamageRig} from '../src/aircraft/DamageRig.js';
import {validRateStore} from '../src/input/RateRules.js';
import {FLIGHT_STEP as dt} from '../src/core/PhysicsClock.js';
import {readMesh} from '../tools/seal-voodoo.mjs';
import {FlightRecorder,refly} from '../src/replay/FlightRecording.js';
import {aircraftConfig} from '../tools/aircraft-config.mjs';

const file=p=>new URL('../'+p,import.meta.url),DEG=180/Math.PI;
globalThis.localStorage??={data:new Map(),getItem(k){return this.data.get(k)??null;},setItem(k,v){this.data.set(k,v);}};
const entries=JSON.parse(fs.readFileSync(file('data/aircrafts/manifest.json'))).aircrafts;
function load(entry){
  const config=aircraftConfig(entry.config_path),bytes=fs.readFileSync(file(entry.model_path)),holder=new Group(),nodes={};
  for(const n of readMesh(bytes).json.nodes){
    const mesh=new Mesh(new BufferGeometry()),part=readMesh(bytes,n.mesh);mesh.geometry.setAttribute('position',new BufferAttribute(part.position,3));mesh.geometry.setIndex(new BufferAttribute(part.index,1));
    if(n.translation)mesh.position.fromArray(n.translation);mesh.name=n.name;mesh.userData=n.extras??{};holder.add(mesh);nodes[n.name]=mesh;
  }
  for(const n of readMesh(bytes).json.nodes)if(n.name!==readMesh(bytes).json.nodes[0].name)for(const c of n.children??[])nodes[n.name].add(nodes[readMesh(bytes).json.nodes[c].name]);
  if(entry.visual_rig==='angel')holder.rotation.y=Math.PI;
  return {config,holder,nodes,flight:new ConfiguredFlight(config),rig:new ControlSurfaces(holder)};
}
// Mean position of the rear part of a surface, in aircraft axes (+X right, +Y up).
function edge(s,name){
  s.holder.updateMatrixWorld(true);
  const a=s.nodes[name].geometry.attributes.position,rest=s.nodes[name].userData,points=[];
  for(let i=0;i<a.count;i++)points.push(new Vector3().fromBufferAttribute(a,i));
  assert(rest.control);
  const aft=s.holder.rotation.y?-1:1,far=Math.max(...points.map(p=>p.z*aft)),tail=points.filter(p=>p.z*aft>far*.7);
  return tail.reduce((sum,p)=>sum.add(p.applyMatrix4(s.nodes[name].matrixWorld)),new Vector3()).divideScalar(tail.length);
}
for(const entry of entries){
  test(entry.aircraft_id+': every surface moves the right way, by the drawn angle',()=>{
    const s=load(entry),names=Object.keys(s.nodes).filter(n=>s.nodes[n].userData.control),flaps=!!s.config.aircraft_physics.control_dynamics.max_throw_deg.flap_landing;
    assert.deepEqual(names.sort(),['Aileron_L','Aileron_R','Elevator_L','Elevator_R','Rudder',...(flaps?['Flap_L','Flap_R']:[]),...(s.nodes.Flap_Root_L?['Flap_Root_L','Flap_Root_R','Flap_Mid_L','Flap_Mid_R']:[])].sort());
    s.rig.update(s.flight);const rest=Object.fromEntries(names.map(n=>[n,edge(s,n)]));
    assert(rest.Aileron_L.x<0&&rest.Aileron_R.x>0&&rest.Elevator_L.x<0&&rest.Elevator_R.x>0);
    const move=servos=>{Object.assign(s.flight.servos,{roll:0,pitch:0,yaw:0,flap:0},servos);s.rig.update(s.flight);return Object.fromEntries(names.map(n=>[n,edge(s,n).sub(rest[n])]));};
    let d=move({roll:1});assert(d.Aileron_R.y>.003&&d.Aileron_L.y<-.003);assert(Math.abs(d.Rudder.x)<1e-9);
    d=move({pitch:1});assert(d.Elevator_L.y>.003&&d.Elevator_R.y>.003);
    d=move({yaw:1});assert(d.Rudder.x>.003);
    d=move({flap:1});for(const n of names.filter(n=>n.startsWith('Flap')))assert(d[n].y<-.005,n);
    const node=s.nodes.Rudder;move({yaw:.5});
    assert(Math.abs(2*Math.acos(node.quaternion.w)*DEG-drawnAngle(.5*s.config.aircraft_physics.control_dynamics.max_throw_deg.rudder/DEG)*DEG)<1e-6);
  });
  test(entry.aircraft_id+': the rigged model keeps the size of the scan and its rest shape',()=>{
    const s=load(entry),box=s.config.model_asset.glb_bounds_m,p=new Vector3(),lo=new Vector3(9,9,9),hi=lo.clone().negate();
    s.rig.update(s.flight);s.holder.updateMatrixWorld(true);
    for(const m of Object.values(s.nodes)){const a=m.geometry.attributes.position;for(let i=0;i<a.count;i++){p.fromBufferAttribute(a,i).applyMatrix4(m.matrixWorld);lo.min(p);hi.max(p);}}
    hi.sub(lo);for(const [k,v] of [['x',box.width_x],['y',box.height_y],['z',box.length_z]])assert(Math.abs(hi[k]-v)<.01,k+hi[k]);
  });
}
test('retracting legs fold up into the airframe and come back',()=>{
  for(const entry of entries.slice(1)){
    const s=load(entry),legs=Object.keys(s.nodes).filter(n=>s.nodes[n].userData.gear);assert(legs.length>=2);
    const low=()=>{s.holder.updateMatrixWorld(true);return Math.min(...legs.flatMap(n=>{const a=s.nodes[n].geometry.attributes.position,p=new Vector3(),y=[];
      for(let i=0;i<a.count;i++)y.push(p.fromBufferAttribute(a,i).applyMatrix4(s.nodes[n].matrixWorld).y);return y.reduce((m,v)=>Math.min(m,v),9);}));};
    s.rig.update(s.flight);const down=low();assert(Math.abs(down)<.003);
    let last=down;for(const g of [.75,.5,.25,0]){s.flight.gearExtension=g;s.rig.update(s.flight);const y=low();assert(y>last-1e-9);last=y;}
    assert(last>.08,entry.aircraft_id+last);
    s.flight.gearExtension=1;s.rig.update(s.flight);assert(Math.abs(low()-down)<1e-9);
  }
});
test('expo percentage changes the parked surface angle at half stick, not at full stick',()=>{
  for(const entry of entries){
    const s=load(entry),rates=new RateSettings(s.config),bench=new ServoBench(s.flight),max=s.config.aircraft_physics.control_dynamics.max_throw_deg.aileron;
    const angle=(roll,expo)=>{rates.set('expo','roll',expo);rates.apply(s.flight.controls);for(let i=0;i<240;i++)bench.update({roll,highRate:true},dt);return bench.controls.actual.roll*DEG;};
    assert(Math.abs(angle(.5,0)-max*.5)<1e-6);
    assert(Math.abs(angle(.5,60)-max*shape(.5,60,100))<1e-6&&angle(.5,60)<max*.3);
    assert(Math.abs(angle(1,60)-max)<1e-6);
    // The flight solver answers with the same angle while parked.
    s.flight.controls.tx&&rates.set('expo','roll',60);rates.apply(s.flight.controls);
    for(let i=0;i<240;i++)s.flight.step(dt,{roll:.5,highRate:true,throttle:0,gyro:0});
    assert(Math.abs(s.flight.controlAngles.roll*DEG-max*shape(.5,60,100))<.01);
    rates.restore();rates.apply(s.flight.controls);assert.equal(s.flight.controls.tx,s.config.default_tx_profile);
  }
});
test('the servo check leaves the flight alone and respects fixed gear',()=>{
  const [angel,voodoo]=[load(entries[0]),load(entries[1])],a=new ServoBench(angel.flight),v=new ServoBench(voodoo.flight);
  for(let i=0;i<1200;i++){a.update({gearDown:false,flap:2},dt);v.update({gearDown:false,flap:2},dt);}
  assert.equal(a.gearExtension,1);assert.equal(v.gearExtension,0);
  assert(Math.abs(v.controls.actual.flap*DEG-38)<1e-6);assert.equal(voodoo.flight.gearExtension,1);assert.equal(voodoo.flight.controlAngles.flap,0);
  assert.equal(v.pose(voodoo.flight).gearExtension,0);
});
test('stored rates are validated, and a flight with changed expo repeats exactly',()=>{
  const {config}=load(entries[0]),rates=new RateSettings(config);assert.deepEqual(rates.values,defaultRates(config));
  rates.set('expo','pitch',55);assert(validRateStore(JSON.parse(localStorage.getItem('sagot.rates.v1'))));
  assert.equal(new RateSettings(config).values.expo.pitch,55);
  assert(!validRateStore({x:{expo:{roll:900}}}));
  const f=new ConfiguredFlight(config);f.reset();rates.apply(f.controls);const recorder=new FlightRecorder();
  recorder.begin({start:{x:0,y:0,z:0,headingDeg:0},boundaryM:800,rates:rates.values},f);
  for(let i=0;i<960;i++){const {command,wind}=recorder.input({throttle:1,pitch:.4,highRate:true},{});f.step(dt,command,wind);recorder.after(f);}
  assert.equal(refly(recorder.current,new ConfiguredFlight(config)).maxPositionError,0);rates.restore();
});
test('aileron differential lowers the down-going side only',()=>{
  const a=surfaceAngles({roll:.3},1.15);assert(Math.abs(a.aileronRight+.3)<1e-12&&Math.abs(a.aileronLeft-.3/1.15)<1e-12);
});
test('breakable parts are found in the modelled pose, whatever the gear and surfaces do',()=>{
  for(const entry of entries.slice(1)){
    const s=load(entry),group=new Group();group.add(s.holder);s.holder.position.sub(s.flight.cg);group.levels=[{object:s.holder}];
    const sort=()=>{const rig=new DamageRig(group,s.flight);rig.bind();return rig.skins.map(k=>[k.mesh.name,[...k.parts].map(([id,f])=>[id,f.length])]);};
    const rest=sort();
    for(const [leg,wheel] of [['Gear_L','wheel0'],['Gear_R','wheel1'],...(s.nodes.Nose_Wheel?[['Nose_Wheel','wheel2']]:[])]){
      const parts=Object.fromEntries(rest.find(([name])=>name===leg)[1]),total=Object.values(parts).reduce((a,b)=>a+b);
      assert(parts[wheel]>total*.6,leg+' '+JSON.stringify(parts));
    }
    Object.assign(s.flight.servos,{roll:1,pitch:-1,yaw:1});s.flight.gearExtension=0;s.rig.update(s.flight);
    const folded=s.nodes.Gear_L.quaternion.clone();
    assert.deepEqual(sort(),rest);assert(s.nodes.Gear_L.quaternion.equals(folded));
  }
});
const entryOf=id=>entries.find(e=>e.aircraft_id.includes(id));
const box=(s,name)=>{
  s.holder.updateMatrixWorld(true);const a=s.nodes[name].geometry.attributes.position,lo=new Vector3(9,9,9),hi=lo.clone().negate(),p=new Vector3();
  for(let i=0;i<a.count;i++){p.fromBufferAttribute(a,i).applyMatrix4(s.nodes[name].matrixWorld);lo.min(p);hi.max(p);}return {lo,hi};
};
test('the stowed Vulcan wheels only show while the gear is up',()=>{
  const s=load(entryOf('vulcan')),shown=e=>{s.flight.gearExtension=e;s.rig.update(s.flight);return s.nodes.Stowed_Wheel_L.visible&&s.nodes.Stowed_Wheel_R.visible;};
  assert.deepEqual([1,.5,0,1].map(shown),[false,false,true,false]);
});
test('Vulcan main gear doors hang open, wait for the leg and close flat under the wing',()=>{
  const s=load(entryOf('vulcan')),doors=['Gear_Door_L','Gear_Door_R'];
  s.rig.update(s.flight);const open=doors.map(n=>box(s,n));
  for(const b of open)assert(b.hi.y-b.lo.y>.015);
  s.flight.gearExtension=.5;s.rig.update(s.flight);doors.forEach((n,i)=>assert(Math.abs(box(s,n).lo.y-open[i].lo.y)<1e-9));
  s.flight.gearExtension=0;s.rig.update(s.flight);
  doors.forEach((n,i)=>{const b=box(s,n);assert(b.lo.y>open[i].lo.y+.008&&b.hi.z>open[i].hi.z+.01,n);});
});
test('Corsair gear folds aft into the wing and four doors close under it',()=>{
  const s=load(entryOf('corsair')),doors=Object.keys(s.nodes).filter(n=>/^Gear_Door_(Inner|Outer)/.test(n));assert.equal(doors.length,4);
  s.rig.update(s.flight);const open=doors.map(n=>box(s,n));
  s.flight.gearExtension=0;s.rig.update(s.flight);
  doors.forEach((n,i)=>{const b=box(s,n);assert(b.hi.x-b.lo.x>.04&&b.lo.y>open[i].lo.y+.03,n);});
  for(const n of ['Gear_L','Gear_R']){const b=box(s,n);assert(!s.nodes[n].visible&&b.lo.y>.12&&b.hi.z>-.03,n+JSON.stringify(b));}
});
test('Corsair tail wheel folds aft into the fuselage in 3 s and its doors close',()=>{
  const s=load(entryOf('corsair')),doors=['L','R'].flatMap(x=>['Gear_Door_Tail_'+x,'Gear_Door_Tail_Rod_'+x]);
  s.rig.update(s.flight);const open=doors.map(n=>box(s,n)),down=box(s,'Tail_Wheel');
  s.flight.reset(new Vector3(0,80,0));s.flight.velocity.set(0,0,-18);
  let t=0;for(;s.flight.gearExtension>0&&t<9;t+=dt)s.flight.step(dt,{throttle:.5,gearDown:false},{});
  assert(Math.abs(t-3)<.02,String(t));
  s.rig.update(s.flight);const up=box(s,'Tail_Wheel');
  assert(up.lo.y>down.lo.y+.06&&up.lo.z>down.hi.z-.01,JSON.stringify({down,up}));
  doors.forEach((n,i)=>{const b=box(s,n);assert(b.lo.y>open[i].lo.y+.005&&Math.min(Math.abs(b.lo.x),Math.abs(b.hi.x))<.012,n+JSON.stringify(b));});
});
test('the drawn steering wheel turns by the ground contact angle and centres when stowed',()=>{
  for(const [id,name,turn] of [['angel','Tail_Wheel',1],['voodoo','Tail_Wheel',1],['vulcan','Nose_Wheel',-1],['corsair','Tail_Wheel',1]]){
    const s=load(entryOf(id)),q=s.nodes[name],max=s.flight.gear.nose_or_tail_steering_max_deg;
    s.flight.servos.yaw=1;s.rig.update(s.flight);
    assert(Math.abs(2*Math.asin(q.quaternion.y)*DEG-turn*max)<1e-6,id);
    assert.equal(Math.sign(s.flight.steeringWheel.arm.z),turn);
    if(id==='vulcan'||id==='corsair'){s.flight.gearExtension=0;s.rig.update(s.flight);assert(Math.abs(q.quaternion.y)<1e-9);}
  }
});
test('right rudder turns every aircraft to the right while taxiing',()=>{
  for(const entry of entries){
    const {flight}=load(entry);flight.reset(new Vector3(),0);
    for(let i=0;i<.8/dt;i++)flight.step(dt,{throttle:0},{});
    flight.velocity.set(0,0,-3).applyQuaternion(flight.quaternion);
    for(let i=0;i<1/dt;i++)flight.step(dt,{throttle:0,yaw:1},{});
    assert(new Vector3(0,0,-1).applyQuaternion(flight.quaternion).x>.3,entry.aircraft_id);
  }
});
test('drawn angles are larger, keep their order and sign, and level off',()=>{
  let last=0;for(let a=1;a<=60;a++){const d=drawnAngle(a/DEG)*DEG;assert(d>last&&d<45);last=d;}
  assert(drawnAngle(6/DEG)*DEG>17);assert.equal(drawnAngle(-.2),-drawnAngle(.2));assert.equal(drawnAngle(0),0);
});
