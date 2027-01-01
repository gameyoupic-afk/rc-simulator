import test from 'node:test';
import assert from 'node:assert/strict';
import { Euler, Vector3 } from 'three';
import { FlightDynamics, FLIGHT_STEP } from '../src/core/FlightDynamics.js';

function run(flight, steps, inputs = {}, wind = {}) {
  // Preserve the original scenario durations (specified in 180 Hz ticks).
  for (let i = 0; i < Math.max(1,Math.round(steps / 180 / FLIGHT_STEP)); i++) flight.step(FLIGHT_STEP, inputs, wind);
}

test('stationary in wind, takeoff toward 227 degrees, right roll at 240 Hz', () => {
  const f = new FlightDynamics().reset(new Vector3(), 227);
  const wind = { directionDeg: 235, speedMps: 2.5, gustMps: 0.5 };
  run(f, 540, {}, wind);
  assert.equal(f.velocity.length(), 0);
  assert.equal(f.battery, 1);
  run(f, 270, { throttle: 1 }, wind);
  assert.ok(f.grounded && f.position.x < 0 && f.position.z > 0);
  assert.ok(f.airspeed > f.velocity.length());
  assert.ok(f.power.currentA <= 52 && f.rpm > 9500);
  run(f, 60, { throttle: 1, pitch: 0.5 }, wind);
  run(f, 180, { throttle: 0.75 }, wind);
  assert.ok(!f.grounded && !f.crashed && f.position.y > 2);
  run(f, 40, { throttle: 0.75, roll: 1 }, wind);
  assert.ok(f.angularVelocity.z < -1);
  assert.ok(Math.abs(f.quaternion.length() - 1) < 1e-10);
  assert.ok(f.battery < 1);
});

test('sink rate, rolling friction, impact and reset', () => {
  const f = new FlightDynamics().reset(new Vector3(0, 0.05, 0));
  f.velocity.set(0, -0.6, -11);
  run(f, 360);
  assert.ok(f.grounded && !f.crashed && f.velocity.length() < 11);
  f.reset(new Vector3(0, 0.05, 0));
  f.velocity.set(0, -7, -11);
  run(f, 30);
  assert.equal(f.crashReason, 'impact');
  f.reset();
  assert.ok(!f.crashed && f.battery === 1);
});

test('water and obstacles stop the aircraft, bridge supports the wheels', () => {
  for (const surface of ['water', 'obstacle', 'bridge']) {
    const f = new FlightDynamics({ sample: () => ({ hit: true, height: 5, surface }) });
    f.reset(new Vector3(0, 5, 0));
    run(f, 10);
    assert.equal(f.crashReason, surface === 'bridge' ? '' : surface);
  }
});

test('symmetric airfoil produces negative lift during inverted flight', () => {
  const f = new FlightDynamics().reset(new Vector3(0, 15, 0));
  f.quaternion.setFromEuler(new Euler(-0.051, 0, Math.PI));
  f.velocity.set(0, 0, -16.65);
  f.servos.pitch = -0.27;
  run(f, 540, { pitch: -0.27, throttle: 0.66 });
  assert.ok(f.alpha < 0 && f.position.y > 12 && !f.crashed);
  assert.ok(new Vector3(0, 1, 0).applyQuaternion(f.quaternion).y < -0.9);
});

test('depleted battery disables propulsion without disabling aerodynamics', () => {
  const f = new FlightDynamics().reset(new Vector3(0, 50, 0));
  f.motor.usedCapacityAh = f.motor.capacityAh;
  run(f, 90, { throttle: 1 });
  assert.equal(f.thrustN, 0);
  assert.equal(f.battery, 0);
  assert.ok(f.velocity.y < 0);
});

test('runway speed alone does not break the gear, rebound delays the landing indication',()=>{
  const fast=new FlightDynamics();
  fast.velocity.set(0,-.6,-26);
  run(fast,60);
  assert.equal(fast.impact,null);
  assert.equal(fast.crashed,false);
  assert.equal(fast.landedUntil,0); // taxi without preceding flight

  const f=new FlightDynamics(null,{gearDamping:20});
  f.position.y+=.3;
  f.velocity.y=-1.5;
  run(f,32);
  assert.ok(f.grounded);
  run(f,20);
  assert.ok(!f.grounded&&!f.crashed);
  assert.equal(f.landedUntil,0);
  run(f,135);
  assert.ok(f.grounded&&f.landedUntil>f.time);
  assert.equal(f.impact,null);
});

test('wheel impact uses closing velocity along the slope and stores pre-impact motion',()=>{
  const normal=new Vector3(0,1,.1).normalize();
  const f=new FlightDynamics({sample:()=>({hit:true,height:0,normal,surface:'road'})});
  f.quaternion.setFromUnitVectors(new Vector3(0,1,0),normal);
  f.velocity.set(0,-3,-15);
  run(f,1);
  assert.equal(f.impact.part,'gear');
  assert.ok(f.impact.sink>4.2);
  assert.equal(f.impact.velocity.z,-15);
  assert.equal(f.velocity.length(),0);
  f.reset();
  assert.equal(f.impact,null);
  assert.equal(f.crashed,false);
});

test('identify first airframe contact and keep water and boundary free of solid debris',()=>{
  for (const [pitch,roll,part] of [[0,.65,'left'],[0,-.65,'right'],[-1,0,'nose'],[1,0,'tail'],[0,Math.PI,'canopy']]) {
    const f=new FlightDynamics();
    f.position.y=part==='canopy' ? .13 : .3;
    f.quaternion.setFromEuler(new Euler(pitch,0,roll));
    run(f,1);
    assert.equal(f.crashReason,'airframe');
    assert.equal(f.impact.part,part);
  }
  for (const hit of [true,false]) {
    const f=new FlightDynamics({sample:()=>({hit,height:0,surface:hit?'water':'unknown'})});
    f.quaternion.setFromEuler(new Euler(-1,0,0));
    run(f,1);
    assert.equal(f.crashReason,hit?'water':'boundary');
    assert.equal(f.impact,null);
  }
});
