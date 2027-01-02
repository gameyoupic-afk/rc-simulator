import test from 'node:test';
import assert from 'node:assert/strict';
import {warbirds,takeoff,landing} from '../tools/warbird-ground.mjs';
import {swirlSpeed} from '../src/core/ConfiguredFlight.js';
import {tireSideForce,pavementGrain} from '../src/physics/GroundContact.js';
import {KeyRudder} from '../src/input/KeyRudder.js';

test('a jammed throttle swings a warbird hard to the left; stick and keys keep the runway',()=>{
  for(const n of warbirds){
    const free=takeoff(n,.3,'none');assert(free.left<-30&&free.right<2,n+' '+free.left);
    for(const kind of ['stick','keys']){const r=takeoff(n,1.5,kind);assert(Math.abs(r.aside)<2,n+kind+' '+r.aside);}
  }
});
test('an uncorrected roll-out ends in a ground loop to either side; rudder prevents it',()=>{
  for(const n of warbirds){
    const a=landing(n,'none',{wind:2}),b=landing(n,'none',{wind:-2});
    assert(a.loop&&b.loop&&a.turned*b.turned<0,[n,a.turned,b.turned].join());
    assert(a.at>3&&a.at<9,n+' '+a.at);
    for(const kind of ['stick','keys'])for(const wind of [2,-2])for(const crab of kind==='keys'?[0]:[0,3]){
      const r=landing(n,kind,{wind,crab});assert(!r.loop&&Math.abs(r.aside)<4,[n,kind,wind,crab,r.turned].join());
    }
  }
});
test('slipstream swirl needs air torque and thrust, and fades with speed',()=>{
  const rest=swirlSpeed(.5,23,0,.1335,.4),fast=swirlSpeed(.5,23,25,.1335,.4);
  assert(rest>fast&&fast>0);assert.equal(swirlSpeed(.5,0,0,.1335,.4),0);
});
test('tyre side force follows slip angle; pavement grain is fixed by position',()=>{
  const near=tireSideForce(9,9*Math.tan(2/57.3),7),far=tireSideForce(9,9*Math.tan(20/57.3),7);
  assert(near>.2&&near<.35&&far>.98&&Math.abs(tireSideForce(3,-.2,7)+tireSideForce(3,.2,7))<1e-12);
  assert.equal(pavementGrain(3.2,8.1),pavementGrain(3.2,8.1));
  for(let i=0;i<50;i++)assert(Math.abs(pavementGrain(i*1.7,i))<=1);
});
test('key rudder acts only on the ground, only for warbirds and only while a key is used',()=>{
  const k=new KeyRudder(),f={gear:{tire:{}},agl:.1,gearHeight:.1,velocity:{length:()=>8},angularVelocity:{y:-2},crashed:false};
  assert.equal(k.update({yaw:0},f,.01).yaw,0);
  assert(k.update({yaw:.5},f,.01).yaw<0,'already turning faster than asked');
  assert(k.update({yaw:0},f,.01).yaw<0);assert.equal(k.update({yaw:0},f,1).yaw,0);
  assert.equal(k.update({yaw:.5},{...f,agl:3},.01).yaw,.5);
  assert.equal(k.update({yaw:.5},{...f,gear:{}},.01).yaw,.5);
});
