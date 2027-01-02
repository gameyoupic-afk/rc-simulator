import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {Vector3,Quaternion} from 'three';
import {ConfiguredFlight,stallState} from '../src/core/ConfiguredFlight.js';
import {ConfiguredPowertrain} from '../src/physics/ConfiguredPowertrain.js';
import {FlightControls} from '../src/physics/FlightControls.js';
import {FLIGHT_STEP} from '../src/core/FlightDynamics.js';
import {loadAircraftCatalog} from '../src/aircraft/Registry.js';
const read=name=>JSON.parse(fs.readFileSync(new URL('../data/aircrafts/'+name+'.json',import.meta.url),'utf8'));
const configs=['freewing_vulcan_70mm','fms_voodoo_1100mm','fms_f4u_corsair_1400mm'].map(read);
const run=(f,seconds,cmd={})=>{for(let n=0;n<Math.round(seconds/FLIGHT_STEP);n++)f.step(FLIGHT_STEP,cmd);};
const close=(a,b,tol=1e-6)=>assert.ok(Math.abs(a-b)<tol,`${a} vs ${b}`);
test('catalog loads original manifest, ANGEL and both configured aircraft without changing assets',async()=>{
  const list=await loadAircraftCatalog(async u=>({ok:true,json:async()=>JSON.parse(fs.readFileSync(u,'utf8'))}));
  assert.deepEqual(list.map(e=>e.propulsion_type),['PROPELLER','PROPELLER','EDF','PROPELLER']);
  assert(list.every(e=>e.ready));
  for(const c of configs){
    const file=new URL('../assets/models/'+c.model_asset.file,import.meta.url);
    const bytes=fs.readFileSync(file);assert.equal(bytes.toString('utf8',0,4),'glTF');
    const j=JSON.parse(bytes.toString('utf8',20,20+bytes.readUInt32LE(12)));
    assert(j.nodes.some(n=>n.name===c.model_asset.root_node));
  }
});
test('240 Hz, exact 12-strip areas, washout, geometry and CG anchor',()=>{
  assert.equal(FLIGHT_STEP,1/240);
  for(const c of configs){
    const f=new ConfiguredFlight(c);assert.equal(f.strips.length,12);
    close(f.strips.reduce((a,s)=>a+s.area,0),f.geometry.wingAreaM2);
    const arm=new Vector3();for(const s of f.strips)arm.addScaledVector(s.arm,s.area/f.geometry.wingAreaM2);
    assert.ok(arm.distanceTo(f.wingAC)<1e-9);
    assert.ok(f.strips[0].fwd.y>f.strips[5].fwd.y);
    assert.equal(f.wheels.length,3);
  }
});
test('stall hysteresis holds until below the reattachment threshold',()=>{
  const r=Math.PI/180;
  assert(stallState(false,14.5*r,14.5*r,2.5*r));
  assert(stallState(true,13*r,14.5*r,2.5*r));
  assert(!stallState(true,11.9*r,14.5*r,2.5*r));
});
test('different local span flow and independently latched stall',()=>{
  const f=new ConfiguredFlight(configs[0]).reset(new Vector3(0,40,0));
  f.quaternion.identity();f.velocity.set(0,-3,-14);f.angularVelocity.set(0,0,3.2);
  f.step(FLIGHT_STEP,{});
  assert(f.strips.some(s=>s.stalled)&&f.strips.some(s=>!s.stalled));
  assert(f.strips[0].aoa>f.strips.at(-1).aoa);
  assert(f.strips.every(s=>Number.isFinite(s.lift.length())));
});
test('EDF spool tau, battery sag, dynamic thrust, ram drag; prop torque and P-factor paths differ',()=>{
  const e=new ConfiguredPowertrain(configs[0]),p=new ConfiguredPowertrain(configs[1]);
  const initial=e.update(1,0,.12);
  close(initial.throttle,1-Math.exp(-1));
  assert(initial.voltageV<25.2&&initial.currentA>0&&initial.currentA<=71);
  for(let i=0;i<480;i++)e.update(1,0,FLIGHT_STEP);
  const slow=e.update(1,0,0),fast=e.update(1,51.4,0);
  assert(fast.thrustN<slow.thrustN&&fast.ramDragN>0);
  close(slow.thrustN,configs[0].aircraft_physics.propulsion.static_thrust_n,.15);
  assert.equal(fast.reactionTorque,0);assert.equal(fast.rotorMomentum,0);
  const prop=p.update(1,0,.06);
  assert(prop.reactionTorque<0&&prop.rotorMomentum<0&&prop.ramDragN===0);
  e.usedAh=4;for(let i=0;i<480;i++)e.update(1,0,FLIGHT_STEP);
  assert(e.update(1,0,0).thrustN<.001);
});
test('servo speed cap, input rates and mixes, high-speed hinge blowback; SAFE limits response',()=>{
  const c=configs[0],ctrl=new FlightControls(c),q=new Quaternion(),w=new Vector3();
  let s=ctrl.update({roll:1,highRate:true},0,q,w,FLIGHT_STEP);
  close(s.roll,600*Math.PI/180*FLIGHT_STEP);
  for(let i=0;i<300;i++)s=ctrl.update({roll:1,highRate:true,flap:2},0,q,w,FLIGHT_STEP);
  close(s.roll,23.9*Math.PI/180);close(s.flap,36.9*Math.PI/180);close(s.pitch,-2.5*Math.PI/180);
  for(let i=0;i<100;i++)s=ctrl.update({roll:1,highRate:true,flap:1},.5*1.225*51.4**2,q,w,FLIGHT_STEP);
  assert(s.roll<23.9*Math.PI/180&&ctrl.blowback.roll<1);
  ctrl.update({gyro:2},100,q,w,FLIGHT_STEP);assert.equal(ctrl.mode,2);
});
test('landing gear independent compression, extension timings and reset, runway versus grass friction',()=>{
  for(const c of configs){
    const f=new ConfiguredFlight(c);
    run(f,1);
    assert(f.grounded&&!f.crashed&&f.wheels.every(w=>w.compression>0));
    assert(f.wheels.every(w=>w.compression<f.gear.strut_travel_m));
    f.position.y=80;f.velocity.set(0,0,-18);
    run(f,f.gear.retract_time_s,{gearDown:false,throttle:.6});
    close(f.gearExtension,0,.002);assert(!f.crashed);
    f.reset();assert.equal(f.gearExtension,1);assert.equal(f.battery,1);assert.equal(f.events.length,0);
  }
  const f=new ConfiguredFlight(configs[0],{sample:()=>({hit:true,surface:'runway',height:0,normal:new Vector3(0,1,0)})});
  const grass=new ConfiguredFlight(configs[0],{sample:()=>({hit:true,surface:'grass',height:0,normal:new Vector3(0,1,0)})});
  for(const x of [f,grass]){x.velocity.z=-4;run(x,.25);}
  assert(grass.velocity.length()<f.velocity.length());
});
test('both aircraft can taxi, lift off and reset on clean runway',()=>{
  for(const c of configs){
    const f=new ConfiguredFlight(c);run(f,2,{throttle:1,gyro:0});
    run(f,1.3,{throttle:1,pitch:.40,gyro:0});
    assert(!f.crashed&&f.position.y>1&&!f.grounded);
    assert(f.velocity.length()>15&&f.battery===1);
    close(f.quaternion.length(),1);
    f.reset();assert(f.grounded&&!f.crashed);
  }
});
test('severe wheel impact emits damage event with pre-impact impulse; retracted wheels do not contact',()=>{
  const f=new ConfiguredFlight(configs[0]);
  f.position.y=.13;f.velocity.set(0,-100,0);f.step(FLIGHT_STEP,{});
  assert(f.crashed&&f.impact.impulse>=24&&f.events[0].part==='gear');
  f.reset();f.gearExtension=0;f.gearCommand=false;f.position.y=.13;
  f.step(FLIGHT_STEP,{gearDown:false});
  assert(f.wheels.every(x=>x.compression===0));
});

test('performance references and static ground effect / knife-edge remain inspectable',()=>{
  for(const c of configs){
    const f=new ConfiguredFlight(c);const t=f.performanceTargets;
    assert(Math.abs(t.predictedCleanStallMps-t.stallCleanMps)<1.3);
    assert(Math.abs(t.predictedFlapStallMps-t.stallFlapMps)<1.3);
    assert(t.maxSpeedMps>t.cruiseSpeedMps);
  }
  const f=new ConfiguredFlight(configs[0]);f.quaternion.identity();f.velocity.set(0,-1,-15);
  f.position.set(0,40,0);f.step(FLIGHT_STEP,{});const far=f.strips.reduce((a,s)=>a+s.lift.y,0);
  f.quaternion.identity();f.velocity.set(0,-1,-15);f.angularVelocity.set(0,0,0);f.position.y=.2;
  f.step(FLIGHT_STEP,{});const near=f.strips.reduce((a,s)=>a+s.lift.y,0);assert(near>far);
  f.reset(new Vector3(0,40,0));f.quaternion.identity();f.velocity.set(7,0,-21);
  f.step(FLIGHT_STEP,{});assert(f.force.x<0);
});
