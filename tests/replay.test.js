import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {Vector3} from 'three';
import {ConfiguredFlight} from '../src/core/ConfiguredFlight.js';
import {FLIGHT_STEP as dt} from '../src/core/PhysicsClock.js';
import {FlightRecorder,FlightRecording,inputStride,refly,replayFlight,stateStride} from '../src/replay/FlightRecording.js';
import {aircraftConfig} from '../tools/aircraft-config.mjs';

const config=n=>aircraftConfig(n);
const ground={sample:(x,z)=>({hit:true,surface:'runway',height:.002*x,normal:new Vector3(-.002,1,0).normalize()})};
function record(name,seconds,{surface=ground,boundaryM=800}={}){
  const c=config(name),flight=new ConfiguredFlight(c,surface).reset(new Vector3(0,0,0),47),recorder=new FlightRecorder();
  recorder.begin({aircraftId:c.aircraft_id,start:{x:0,y:0,z:0,headingDeg:47},boundaryM},flight);
  for(let i=0;i<Math.round(seconds/dt)&&!flight.crashed;i++){
    const t=i*dt,cmd={throttle:Math.min(1,t/1.3),pitch:t<2.4?.2:t<3?.35:.07*Math.sin(t*1.7),roll:t>4?.3*Math.sin(t*2.1):0,yaw:.1*Math.sin(t),
      brake:0,gearDown:t<4,highRate:t>3,flap:t>4&&t<6?1:0,gyro:t>5?1:0};
    const wind={directionDeg:33.3+4*Math.sin(t),speedMps:3.1,gustMps:.8*Math.sin(t*.7),pattern:'random'};
    const {command,wind:air}=recorder.input(cmd,wind);
    flight.step(dt,command,air);
    if(!flight.crashed&&Math.hypot(flight.position.x,flight.position.z)>boundaryM)flight.crash('boundary');
    recorder.after(flight);
  }
  return {c,flight,recorder,recording:recorder.latest};
}
test('the same inputs fly the identical flight for every aircraft, gusts and switches included',()=>{
  for(const name of ['angel_f3a','fms_voodoo_1100mm','fms_dago_red_1100mm','freewing_vulcan_70mm','fms_f4u_corsair_1400mm']){
    const {c,flight,recording}=record(name,9);
    assert(flight.position.distanceTo(new Vector3())>25,name);
    const again=refly(recording,new ConfiguredFlight(c,ground));
    assert.equal(again.maxPositionError,0,name);assert(again.sameLength);
    assert(again.flight.position.equals(flight.position)&&again.flight.quaternion.equals(flight.quaternion),name);
    assert.deepEqual(again.recording.states.used(),recording.states.used());
  }
});
test('a changed aircraft visibly departs from the recorded flight',()=>{
  const {c,recording}=record('angel_f3a',6);c.aircraft_physics.propulsion.static_thrust_n*=.9;
  assert(refly(recording,new ConfiguredFlight(c,ground)).maxPositionError>1);
});
test('a flight ending at the field boundary repeats with the same end',()=>{
  const {c,flight,recording}=record('angel_f3a',20,{boundaryM:25});
  assert.equal(flight.crashReason,'boundary');assert.equal(recording.header.end,'boundary');
  assert.equal(refly(recording,new ConfiguredFlight(c,ground)).flight.crashReason,'boundary');
});
test('files survive a round trip and damaged files are rejected',()=>{
  const {recording}=record('fms_voodoo_1100mm',4),buffer=recording.toBuffer(),back=FlightRecording.fromBuffer(buffer);
  assert.deepEqual(back.inputs.used(),recording.inputs.used());assert.deepEqual(back.states.used(),recording.states.used());
  assert.equal(back.duration,recording.duration);assert.equal(back.header.aircraftId,'fms_p51_voodoo_1100mm_4s');
  const edit=change=>{const copy=buffer.slice(0);change(copy);return copy;};
  for(const bad of [new ArrayBuffer(0),new ArrayBuffer(64),buffer.slice(0,-4),buffer.slice(0,40),
    edit(b=>{new Uint32Array(b)[1]=0xfffffffc;}),edit(b=>{new Float32Array(b,b.byteLength-4)[0]=NaN;}),edit(b=>{new Uint8Array(b)[9]=0;})])
    assert.throws(()=>FlightRecording.fromBuffer(bad));
});
test('seeking interpolates, clamps to the ends and never touches the live aircraft',()=>{
  const {flight,recording}=record('angel_f3a',5),before=flight.position.clone(),view=replayFlight(flight);
  recording.sample(3,view);const a=view.position.clone();recording.sample(3+1/60,view);const b=view.position.clone();
  recording.sample(3+1/120,view);
  assert(view.position.distanceTo(a.clone().lerp(b,.5))<1e-4);assert(Math.abs(view.quaternion.length()-1)<1e-9);
  recording.sample(-5,view);assert(view.position.length()<1&&view.time<=0);
  recording.sample(999,view);assert(view.position.distanceTo(before)<.5);assert.equal(view.time,recording.duration);
  assert(flight.position.equals(before)&&view.config===flight.config&&view.strips===flight.strips);
  assert.equal(recording.path(1).length,recording.states.count*3);
});
test('restarting keeps the last real flight and ignores an untouched aircraft',()=>{
  const {c,flight,recorder,recording}=record('angel_f3a',5),start={aircraftId:c.aircraft_id};
  flight.reset();recorder.begin(start,flight);assert.equal(recorder.latest,recording);
  for(let i=0;i<960;i++){const {command,wind}=recorder.input({throttle:0},{});flight.step(dt,command,wind);recorder.after(flight);}
  assert.equal(recorder.latest,recording);
  recorder.begin(start,flight);assert.equal(recorder.latest,recording);
});
test('recording stops at its limit while the flight continues unchanged',()=>{
  const {flight,recorder}=record('angel_f3a',3),r=recorder.current;
  const inputs=r.inputs.count;Object.defineProperty(r,'full',{get:()=>true});
  const {command}=recorder.input({throttle:.3333333333},{speedMps:2});flight.step(dt,command,{});recorder.after(flight);
  assert.equal(command.throttle,Math.fround(.3333333333));assert.equal(r.inputs.count,inputs);
  assert.equal(r.inputs.used().length,inputs*inputStride);assert.equal(r.states.used().length,r.states.count*stateStride);
});
