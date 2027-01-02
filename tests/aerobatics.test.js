import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {Vector3} from 'three';
import {ConfiguredFlight,plateNormal,tailPolar} from '../src/core/ConfiguredFlight.js';
import {runBench} from '../tools/bench/maneuvers.js';
import {FLIGHT_STEP as dt} from '../src/core/PhysicsClock.js';

const names=['angel_f3a','fms_voodoo_1100mm','freewing_vulcan_70mm','fms_f4u_corsair_1400mm'];
const config=n=>JSON.parse(fs.readFileSync(new URL('../data/aircrafts/'+n+'.json',import.meta.url)));
const bench=Object.fromEntries(names.map(n=>[n,runBench(config(n))]));
test('separated surfaces behave like a plate through the whole circle',()=>{
  assert.equal(plateNormal(Math.PI/2,1.2),1.2);
  for(let a=-Math.PI;a<=Math.PI;a+=.05){
    const p=tailPolar(a,0,3.8,1.1,3.7),mirror=tailPolar(-a,0,3.8,1.1,3.7);
    assert(p.drag>=0&&Math.abs(p.cl)<=1.25);assert(Math.abs(p.cl+mirror.cl)<1e-9);
  }
  // Moving backwards the force must oppose the crossflow, not follow the nose.
  assert(tailPolar(Math.PI-.3,0,3.8,1.1,3.7).cl<0);
  assert(Math.abs(tailPolar(.1,0,3.8,1.1,3.7).cl-.38)<1e-9);
});
test('every aircraft holds a real spin both ways and recovers when released',()=>{
  for(const n of names)for(const [side,spin] of [[-1,bench[n].spinLeft],[1,bench[n].spinRight]]){
    assert.equal(spin.kind,'spin',n);assert.equal(Math.sign(spin.turn),side,n);
    assert(spin.recovery!==null&&spin.recovery<3,n+' '+spin.recovery);
  }
});
test('propeller reaction is felt in a hover but needs little aileron in cruise',()=>{
  for(const n of ['angel_f3a','fms_voodoo_1100mm','fms_f4u_corsair_1400mm']){
    assert(bench[n].hover.torqueShare>(n==='angel_f3a'?.4:.25)&&bench[n].hover.torqueShare<.8,n);
    assert(Math.abs(bench[n].loop.rollDrift)<75,n+' '+bench[n].loop.rollDrift);
  }
  assert(bench.angel_f3a.hover.elevator>800);
});
test('full-throttle take-off stays upright and on the runway heading without aileron',()=>{
  for(const n of ['angel_f3a','fms_voodoo_1100mm','fms_f4u_corsair_1400mm']){
    const f=new ConfiguredFlight(config(n),{sample:()=>({hit:true,surface:'runway',height:0,normal:new Vector3(0,1,0)})}).reset(new Vector3(),0);
    const right=new Vector3(),nose=new Vector3();
    for(let i=0;i<240*6&&f.agl<1.5&&!f.crashed;i++){
      nose.set(0,0,-1).applyQuaternion(f.quaternion);
      // The big four-blade propeller rolls a Corsair that is pulled off early,
      // as it did the real one. Let it fly itself off.
      f.step(dt,{throttle:Math.min(1,i*dt/1.3),pitch:n.includes('corsair')?0:.25,yaw:Math.max(-1,Math.min(1,-nose.x*4)),highRate:true},{});
    }
    right.set(1,0,0).applyQuaternion(f.quaternion);
    assert(!f.crashed&&f.agl>=1.5,n+' '+f.crashReason);assert(Math.abs(right.y)<.35,n+' bank '+right.y);
  }
});
