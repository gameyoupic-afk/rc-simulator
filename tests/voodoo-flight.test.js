import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {Vector3} from 'three';
import {ConfiguredFlight} from '../src/core/ConfiguredFlight.js';
import {grounds} from '../src/physics/Damage.js';
import {FLIGHT_STEP as dt} from '../src/core/PhysicsClock.js';
import {ConfiguredPowertrain} from '../src/physics/ConfiguredPowertrain.js';
import {AircraftSwitches} from '../src/input/AircraftSwitches.js';

const read=n=>JSON.parse(fs.readFileSync(new URL('../data/aircrafts/'+n+'.json',import.meta.url)));
const voodoo=()=>read('fms_voodoo_1100mm'),G=9.81;
const ground=surface=>({sample:()=>({hit:true,surface,height:0,normal:new Vector3(0,1,0)})});
// Positive is nose right, degrees.
const heading=({quaternion:q})=>Math.atan2(-2*(q.x*q.z+q.w*q.y),1-2*(q.x*q.x+q.y*q.y))*180/Math.PI;
function spin(motor,throttle,speed,seconds=2){
  let p;for(let i=0;i<seconds/dt;i++)p=motor.update(throttle,speed,dt);return p;
}
test('motor and propeller meet the supplied static rating and unload in flight',()=>{
  const c=voodoo(),rest=spin(new ConfiguredPowertrain(c),1,0),fast=spin(new ConfiguredPowertrain(c),1,25);
  assert(Math.abs(rest.thrustN-c.aircraft_physics.propulsion.static_thrust_n)<.15,rest.thrustN);
  assert(Math.abs(rest.currentA-62)<.6&&Math.abs(rest.voltageV-15.8)<.05);
  assert(fast.rpm>rest.rpm&&fast.currentA<rest.currentA&&fast.thrustN<rest.thrustN);
});
test('idle propeller windmills, drags and consumes no battery',()=>{
  const m=new ConfiguredPowertrain(voodoo());spin(m,1,25);
  const p=spin(m,0,25,4);
  assert(p.rpm>3000&&p.rpm<7000&&p.currentA===0&&p.thrustN<0&&p.reactionTorque===0,[p.rpm,p.thrustN].join());
  const used=m.usedAh;spin(m,0,25,1);assert.equal(m.usedAh,used);
  // Current must never flow while throttle has no effect on the shaft speed.
  let last=-1;for(const t of [0,.25,.4,.5,.6,.8,1]){
    const x=spin(new ConfiguredPowertrain(voodoo()),t,25,4);assert(x.thrustN>=last-1);last=x.thrustN;
  }
});
test('full throttle without rudder swings left; right rudder counters it',()=>{
  const go=yaw=>{const f=new ConfiguredFlight(voodoo());for(let i=0;i<240;i++)f.step(dt,{throttle:1,gyro:0,yaw});return heading(f);};
  const free=go(0),held=go(.25),over=go(.5);
  assert(free<-15&&held>free+10&&over>0,[free,held,over].join());
  const c=voodoo();c.aircraft_physics.propulsion_advanced.spiral_wash_ratio=0;
  const f=new ConfiguredFlight(c);for(let i=0;i<240;i++)f.step(dt,{throttle:1,gyro:0});
  assert(heading(f)>0);
});
// Whole-wing lift coefficient in still air at a fixed attitude.
function wingCl(flapDeg,aoaDeg,c=voodoo()){
  const f=new ConfiguredFlight(c);f.position.y=100;f.agl=100;f.quaternion.identity();f.inverse.identity();
  const a=aoaDeg*Math.PI/180,V=12;f.localVelocity.set(0,-V*Math.sin(a),-V*Math.cos(a));f.air.copy(f.localVelocity);
  f.windField.update({speedMps:0},0,f.position,null);f.gearExtension=0;f.alpha=a;
  f.controlAngles={roll:0,pitch:0,yaw:0,flap:flapDeg*Math.PI/180};
  f.force.set(0,0,0);f.torque.set(0,0,0);f.aerodynamics(.5*1.225*V*V,0);
  return {cl:f.strips.reduce((s,x)=>s+x.cl*x.area,0)/f.geometry.wingAreaM2,f};
}
test('area-averaged maximum lift approaches the clean, take-off and landing values',()=>{
  for(const [flap,target] of [[0,1.15],[18,1.48],[38,1.72]]){
    let peak=0;for(let a=0;a<20;a+=.25)peak=Math.max(peak,wingCl(flap,a).cl);
    assert(Math.abs(peak-target)<.14,flap+' '+peak);
  }
  assert(Math.abs(wingCl(18,4).cl-wingCl(0,4).cl-.38)<.02);
});
test('supplied tip reduction lets the outer wing stall earlier',()=>{
  const c=voodoo();c.aircraft_physics.aerodynamics_advanced.tip_stall_reduction_deg=0;
  const first=config=>{for(let a=8;a<20;a+=.05){const {f}=wingCl(0,a,config),s=f.strips.filter(x=>x.stalled&&x.t>.9);if(s.length)return a;}};
  const normal=first(c),reduced=first(voodoo());
  assert(normal-reduced>1&&normal-reduced<1.4,[normal,reduced].join());
});
test('wheel brakes stop the roll, respect the surface and lift the tail without up elevator',t=>{
  const stop=(surface,brake,pitch=0)=>{
    const f=new ConfiguredFlight(voodoo(),ground(surface));f.velocity.z=-9;let t=0;
    for(;t<8&&f.velocity.length()>.3&&!f.crashed;t+=dt)f.step(dt,{throttle:0,brake,pitch,highRate:true,gyro:0});
    return {t,f};
  };
  // Rough ground would break the aircraft first; compare the brakes on a flat field.
  const field={...grounds.grass};t.after(()=>Object.assign(grounds.grass,field));
  Object.assign(grounds.grass,{bump:0,snag:0});
  const paved=stop('runway',1,1),grass=stop('grass',1,1),none=stop('runway',0);
  assert(paved.t<grass.t&&grass.t<none.t&&!paved.f.crashed);
  const e=new ConfiguredFlight(read('freewing_vulcan_70mm'));e.step(dt,{brake:1});assert.equal(e.brake,0);
  const tail=p=>{const f=new ConfiguredFlight(voodoo(),ground('runway'));f.velocity.z=-9;let y=-1;
    for(let i=0;i<150;i++){f.step(dt,{brake:1,pitch:p,highRate:true,gyro:0});y=Math.max(y,f.tmp.set(0,0,1).applyQuaternion(f.quaternion).y);}return y;};
  assert(tail(0)>tail(1)+.03);
});
test('brake key acts only while held and clears on focus loss; pedal axis is proportional',()=>{
  const on={},target={addEventListener:(k,f)=>{on[k]=f;}};let pad=null;
  const s=new AircraftSwitches({currentPad:()=>pad},()=>true,target);s.reset(voodoo());
  const key={code:'KeyB',preventDefault(){}};
  assert.equal(s.read({}).brake,0);on.keydown(key);assert.equal(s.read({}).brake,1);
  on.keyup(key);assert.equal(s.read({}).brake,0);on.keydown(key);on.blur();assert.equal(s.read({}).brake,0);
  s.mapping.brake='axis:4';pad={axes:[0,0,0,0,0],buttons:[]};assert.equal(s.read({}).brake,.5);
});
test('take-off flap roll without elevator keeps the propeller clear; flaps need little retrim',()=>{
  const c=voodoo(),roll=(config,ramp)=>{
    const f=new ConfiguredFlight(config,ground('runway'));
    for(let i=0;i<480;i++)f.step(dt,{flap:1,gyro:0,throttle:0});
    for(let i=0;i<240*5&&!f.crashed&&f.agl<f.gearHeight+.3;i++)f.step(dt,{flap:1,gyro:0,yaw:.2,throttle:Math.min(1,i*dt/ramp)});
    return f;
  };
  for(const ramp of [.3,1.3,3]){const f=roll(c,ramp);assert(!f.damage.level&&f.agl>f.gearHeight+.2,'ramp '+ramp+' '+f.damage.describe());}
  const old=voodoo();old.aircraft_physics.aerodynamics_advanced.flap_downwash_factor=0;
  assert(roll(old,1.3).damage.prop);
  // Lifting-line wake angle agrees with the supplied take-off mix within 0.5 degrees.
  const p=c.aircraft_physics,wake=2*p.aerodynamics.delta_cl_flaps_takeoff/(Math.PI*p.geometry.aspect_ratio)*180/Math.PI;
  assert(Math.abs(wake+c.default_tx_profile.flap_elevator_mix_deg.takeoff)<.5);
});
