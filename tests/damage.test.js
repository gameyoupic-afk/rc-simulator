import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {Vector3} from 'three';
import {ConfiguredFlight} from '../src/core/ConfiguredFlight.js';
import {FLIGHT_STEP as dt} from '../src/core/PhysicsClock.js';
import {DamageState} from '../src/physics/Damage.js';
import {FlightRecorder,refly,replayFlight} from '../src/replay/FlightRecording.js';
import {towardsKerb,touchdown} from '../tools/ground-probe.mjs';
import {aircraftConfig} from '../tools/aircraft-config.mjs';

const names=['angel_f3a','fms_voodoo_1100mm','fms_dago_red_1100mm','freewing_vulcan_70mm','fms_f4u_corsair_1400mm'];
const config=n=>aircraftConfig(n);
const meadow={sampleGround:()=>({hit:true,surface:'grass',height:0,normal:new Vector3(0,1,0)})};

test('kerb damage grows with speed and angle: untouched, propeller, gear, destroyed',()=>{
  // The Corsair flies from 11 m/s in its ground attitude, so hold it down.
  const level=(...a)=>towardsKerb(...a,{throttle:.15,pitch:a[0].includes('corsair')?-1:0})[1].level;
  for(const n of names){
    assert.equal(level(n,1,20),0,n);
    assert(level(n,12,45)>=3,n);assert(level(n,18,30)>=(n.includes('corsair')?3:4),n);
    const mild=level(n,8,30);assert(mild>=2&&mild<=3,n+' '+mild);
  }
  const [prop]=towardsKerb('angel_f3a',2,45,{throttle:.15});
  assert.deepEqual([...prop.damage.parts],['prop']);assert(!prop.crashed);
  // An EDF has no propeller to lose.
  assert(!towardsKerb('freewing_vulcan_70mm',8,30)[0].damage.prop);
});
test('a wheel cannot pass through a kerb, whatever the speed',()=>{
  for(const n of names)for(const speed of [1,2]){
    const [f]=towardsKerb(n,speed,90);
    assert(Math.hypot(f.position.x,f.position.z)<7.4,n+' '+f.position.length());
  }
});
test('broken propeller gives almost no thrust; a broken wing tip stops lifting',()=>{
  const thrust=broken=>{const f=new ConfiguredFlight(config('angel_f3a')).reset(new Vector3(0,50,0));
    if(broken)f.damage.add('prop','kerb',1);for(let i=0;i<240;i++)f.step(dt,{throttle:1,gyro:0});return f.thrustN;};
  assert(thrust(true)<.12*thrust(false));
  const f=new ConfiguredFlight(config('angel_f3a')).reset(new Vector3(0,50,0));f.quaternion.identity();f.velocity.set(0,-1,-16);
  f.hurt('left',new Vector3(-.6,0,0),'ground',{energy:5*f.massKg,closing:6,impulse:1});
  f.step(dt,{gyro:0});assert(f.torque.z>.1&&f.damage.level===3);
  f.reset();assert.equal(f.damage.level,0);assert(f.strips.every(s=>!s.lost)&&f.wheels.every(w=>!w.lost&&!w.toe));
});
test('normal landings keep the aircraft whole; hard ones break the gear and never throw it back up',()=>{
  for(const n of names){
    // Height of the centre of gravity: a larger aircraft on its nose stands higher.
    const high=.6*Math.max(1,config(n).aircraft_physics.geometry.wingspan_m/1.4);
    for(const sink of [.5,1,1.5]){
      const [f]=touchdown(n,0,sink);assert.equal(f.damage.level,0,n+' '+sink+' '+f.damage.describe());
    }
    for(const sink of [5,8,10,14]){
      const [f,r]=touchdown(n,10,sink);assert(f.damage.level>=2,n+' '+sink);assert(r.peak<high&&r.hops===0,n+' '+sink+' '+r.peak);
    }
    assert.equal(touchdown(n,10,14)[1].level,4);
  }
});
test('landing off the runway nearly always ends in a crash',()=>{
  for(const n of names){
    let damaged=0,severe=0;
    for(let i=0;i<40;i++){const [,r]=touchdown(n,9+i%4,.6+.02*i,{query:meadow,at:[(i-20)*7.3,40]});damaged+=r.level>=2;severe+=r.level>=3;}
    assert(damaged>=38&&severe>=20,n+' '+[damaged,severe]);
  }
});
test('damaged aircraft comes to rest and loses energy on every kind of ground',()=>{
  for(const n of names)for(const surface of ['runway','grass','wetland']){
    const f=new ConfiguredFlight(config(n),{sampleGround:()=>({hit:true,surface,height:0,normal:new Vector3(0,1,0)})});
    f.position.y=1.2;f.velocity.set(2,-3,-9);f.angularVelocity.set(2,1,4);
    for(let i=0;i<240*12&&!f.crashed;i++){f.step(dt,{gyro:0});assert(Number.isFinite(f.position.y)&&f.position.y<1.6,n+surface+f.position.y);}
    assert(f.crashed||f.velocity.length()<.3,n+' '+surface+' '+f.velocity.length());
  }
});
test('replay carries broken parts and refly repeats the same damage',()=>{
  const q=towardsKerb('angel_f3a',1,20)[0].surfaceQuery,f=new ConfiguredFlight(config('angel_f3a'),q),r=new FlightRecorder();
  const start={x:0,y:.135,z:0,headingDeg:5};
  f.reset(new Vector3(0,.135,0),5);r.begin({aircraftId:'angel-f3a',start,boundaryM:800},f);
  for(let i=0;i<240*5&&!f.crashed;i++){const e=r.input({throttle:.7},{speedMps:0});f.step(dt,e.command,e.wind);r.after(f);}
  assert(f.damage.level>0);
  const shown=replayFlight(f);
  r.current.sample(0,shown);assert.equal(shown.damage.level,0);assert(shown.grounded);
  r.current.sample(r.current.duration,shown);assert(shown.damage.mask&&shown.damage!==f.damage);
  const again=refly(r.current,new ConfiguredFlight(config('angel_f3a'),q));
  assert.equal(again.maxPositionError,0);assert.equal(again.flight.damage.mask,f.damage.mask);
  const d=new DamageState();assert.equal(d.load(f.damage.mask).mask,f.damage.mask);
});
