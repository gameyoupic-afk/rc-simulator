import test from 'node:test';
import assert from 'node:assert/strict';
import {park,parkedAircraft} from '../tools/parked-creep.mjs';
import {prepareRun} from '../tools/ground-probe.mjs';
import {holdWheel,holdFade} from '../src/physics/GroundContact.js';

const wind=(speedMps,directionDeg,pattern='gust')=>({speedMps,directionDeg,pattern});
test('a parked aircraft stands still in a breeze, on a slight slope and at a trace of throttle',()=>{
  for(const n of parkedAircraft)for(const options of [{},{wind:wind(3,0)},{wind:wind(3,90)},{wind:wind(5,180)},
    {slope:.5,heading:90},{command:{throttle:.01}},{wind:wind(3,45),surface:'grass'}]){
    const r=park(n,options);
    assert(r.moved<.5&&r.turned<.1,[n,JSON.stringify(options),r.moved,r.turned].join());
  }
});
test('throttle still gets a parked aircraft rolling, and a two-degree slope too',()=>{
  for(const n of parkedAircraft){
    assert(park(n,{command:{throttle:.25},seconds:3}).moved>1000,n);
    assert(park(n,{slope:2,heading:90}).moved>1000,n);
  }
});
test('static friction never exceeds the limit and is gone at rolling speed',()=>{
  let hold=0,share;
  for(let i=0;i<100;i++){[share,hold]=holdWheel(Math.tanh(.6),hold,.1/240,1);assert(share<=1);}
  assert(share>.99);assert.equal(holdFade(.5),0);assert.deepEqual(holdWheel(.4,.9,3,0),[.4,0]);
});
test('an aircraft leaning on the kerb does not creep along it',()=>{
  for(const n of ['freewing_vulcan_70mm','fms_f4u_corsair_1400mm']){
    const f=prepareRun(n,6,0),wind={speedMps:n.includes('f4u')?4:0,directionDeg:70,pattern:'random'};
    const run=s=>{for(let i=0;i<s*240;i++)f.step(1/240,{throttle:0,gyro:1},wind);};
    run(20);const from=f.position.clone();run(5);
    assert(f.position.distanceTo(from)<.001,n+' '+f.position.distanceTo(from));
  }
});
