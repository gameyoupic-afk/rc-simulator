import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {Vector3} from 'three';
import {ConfiguredFlight} from '../src/core/ConfiguredFlight.js';
import {FLIGHT_STEP as dt} from '../src/core/PhysicsClock.js';
import {RateSettings} from '../src/input/RateSettings.js';
import {AircraftSwitches} from '../src/input/AircraftSwitches.js';
import {aircraftVoice,sourceAtPilot} from '../src/audio/Acoustics.js';
import {FlightRecorder,refly} from '../src/replay/FlightRecording.js';

const names=['angel_f3a','fms_voodoo_1100mm','fms_f4u_corsair_1400mm','freewing_vulcan_70mm'];
const config=n=>JSON.parse(fs.readFileSync(new URL('../data/aircrafts/'+n+'.json',import.meta.url)));
const ground={sample:()=>({hit:true,surface:'runway',height:0,normal:new Vector3(0,1,0)})};
const run=(f,seconds,throttle,options,speed=0)=>{let r;for(let i=0;i<seconds/dt;i++)r=f.motor.update(throttle,speed,dt,1.225,options);return r;};

test('reverse gives full power the other way at any throttle, after the motor has stopped',()=>{
  for(const n of names){
    const c=config(n),f=new ConfiguredFlight(c),ratio=c.aircraft_physics.propulsion_advanced.reverse_thrust_ratio;
    const forward=run(f,2,1).thrustN;
    assert.ok(run(f,.2,0,{reverse:true}).thrustN>=0,n); // still turning forward
    const back=run(f,2,0,{reverse:true});
    assert.ok(Math.abs(back.thrustN/-forward-ratio)<.06,n+' '+back.thrustN/forward);
    assert.ok(back.currentA>20);
    const again=run(f,2,1);assert.ok(Math.abs(again.thrustN-forward)<forward*.03);assert.equal(again.reversed,false);
  }
});
test('reverse shortens the landing roll of every aircraft',()=>{
  for(const n of names){
    const roll=reverse=>{
      const f=new ConfiguredFlight(config(n),ground);f.reset(new Vector3(0,.02,0),0);f.velocity.set(0,-.2,-13);f.motor.update(0,13,1);
      let t=0;for(;t<20&&f.velocity.length()>1.5&&!f.crashed;t+=dt)f.step(dt,{throttle:0,flap:2,gyro:0,pitch:.5,reverse:reverse&&f.velocity.length()>2});
      return -f.position.z;
    };
    assert.ok(roll(true)<roll(false)*.8,n);
  }
});
test('the throttle brake holds the propeller only at zero throttle and is off by default',()=>{
  globalThis.localStorage={getItem:()=>null,setItem(){}};
  const c=config('fms_voodoo_1100mm'),f=new ConfiguredFlight(c),rates=new RateSettings(c);
  rates.apply(f.controls);assert.ok(!f.controls.tx.motorBrake);
  run(f,1,1);const free=run(f,2,0,{},15),held=run(f,2,0,{motorBrake:true},15);
  assert.ok(free.rpm>2000&&held.rpm<100);
  assert.ok(held.thrustN<0&&held.thrustN>free.thrustN);
  const on=run(f,2,.6,{motorBrake:true},15).thrustN;assert.ok(Math.abs(on-run(f,2,.6,{},15).thrustN)<.05);
  rates.setMotorBrake(true);rates.apply(f.controls);assert.equal(f.controls.tx.motorBrake,true);assert.ok(rates.changed);
  rates.setMotorBrake(false);assert.ok(!rates.changed);
  delete globalThis.localStorage;
});
test('the reverse switch never starts engaged, and a recorded landing repeats exactly',()=>{
  const pad={id:'A',index:0,axes:[0,0,0,0,1],buttons:[]},tx={currentPad:()=>pad,settings:{axis:{}},device:pad,armed:true};
  const s=new AircraftSwitches(tx,()=>true,new EventTarget());
  s.reset(config('freewing_vulcan_70mm'));s.read({});s.assign('reverse','axis:4');
  const at=v=>{pad.axes[4]=v;return s.read({throttle:.4}).reverse;};
  assert.deepEqual([1,1,0,1,0,-1,1].map(at),[false,false,false,true,false,false,true]);
  tx.armed=false;assert.equal(at(1),false);
  const c=config('freewing_vulcan_70mm'),f=new ConfiguredFlight(c,ground),recorder=new FlightRecorder();
  f.reset(new Vector3(0,0,0),0);recorder.begin({start:{x:0,y:0,z:0,headingDeg:0},boundaryM:900},f);
  const wind={directionDeg:0,speedMps:0,gustMps:0,pattern:'steady'};
  for(let i=0;i<1400;i++){const e=recorder.input({throttle:1,reverse:i>700},wind);f.step(dt,e.command,e.wind);recorder.after(f);}
  assert.equal(refly(recorder.current,new ConfiguredFlight(c,ground)).maxPositionError,0);
});
test('reverse is suddenly loud: far above idle and above full power',()=>{
  for(const [n,type] of [['freewing_vulcan_70mm','edf'],['fms_voodoo_1100mm','prop']]){
    const f=new ConfiguredFlight(config(n)),at=new Vector3(0,0,20),right=new Vector3(1,0,0);
    const profile=aircraftVoice(type,f.config,run(f,2,1).ratedRPM);
    const heard=(throttle,reverse)=>{const r=run(f,2,throttle,{reverse},8);Object.assign(f,{power:r,rpm:r.rpm,thrustN:r.thrustN});return sourceAtPilot(f,at,right,profile).gain;};
    const full=heard(1,false),idle=heard(0,false),back=heard(0,true);
    assert.ok(back>full*1.25&&back>idle*3,n+[full,idle,back]);
  }
});
