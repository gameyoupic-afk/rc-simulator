// Does a parked aircraft stay put?   node tools/parked-creep.mjs
// Throttle closed on the runway, heading along it: millimetres moved and
// degrees turned between second 3 and second 13.
import {Vector3} from 'three';
import {ConfiguredFlight} from '../src/core/ConfiguredFlight.js';
import {FLIGHT_STEP as dt} from '../src/core/PhysicsClock.js';
import {aircraftConfig} from './aircraft-config.mjs';

export const parkedAircraft=['angel_f3a','fms_voodoo_1100mm','fms_dago_red_1100mm','freewing_vulcan_70mm','fms_f4u_corsair_1400mm'];
// slope: degrees, downhill towards +x (to the right of the nose).
export const flat=(slope=0,surface='runway')=>{
  const t=Math.tan(slope*Math.PI/180),normal=new Vector3(t,1,0).normalize();
  return {sampleGround:x=>({hit:true,surface,height:-x*t,normal})};
};
export function park(name,{wind={},slope=0,heading=0,command={},surface,settle=3,seconds=10}={}){
  const f=new ConfiguredFlight(aircraftConfig(name),flat(slope,surface));f.reset(new Vector3(),heading);
  const run=s=>{for(let i=0;i<s/dt&&!f.crashed;i++)f.step(dt,{gyro:0,throttle:0,...command},wind);};
  run(settle);const from=f.position.clone(),turn=f.quaternion.clone();run(seconds);
  return {f,moved:f.position.distanceTo(from)*1000,turned:f.quaternion.angleTo(turn)*180/Math.PI};
}
if(process.argv[1]===new URL(import.meta.url).pathname){
  const steady=(speedMps,directionDeg=0)=>({speedMps,directionDeg,pattern:'steady'});
  const gusty=(speedMps,directionDeg=0)=>({speedMps,directionDeg,pattern:'gust'});
  const cases={'calm':{},'slope .5° across':{slope:.5},'slope .5° along':{slope:.5,heading:90},
    'head 2':{wind:steady(2)},'head 3 gusty':{wind:gusty(3)},'head 5':{wind:steady(5)},'head 10':{wind:steady(10)},
    'tail 3':{wind:steady(3,180)},'cross 2':{wind:steady(2,90)},'cross 3 gusty':{wind:gusty(3,90)},'cross 5':{wind:steady(5,90)},'cross 10':{wind:steady(10,90)},
    'throttle 1%':{command:{throttle:.01}},'throttle 3%':{command:{throttle:.03}},'throttle 10%':{command:{throttle:.1}}};
  for(const name of parkedAircraft){
    console.log('\n'+name);
    for(const [label,options] of Object.entries(cases)){
      const r=park(name,options);
      console.log(' ',label.padEnd(18),r.moved.toFixed(2).padStart(9)+' mm',r.turned.toFixed(3).padStart(8)+'°',r.f.crashed?'crashed':'','thrust',r.f.thrustN.toFixed(3)+' N');
    }
  }
}
