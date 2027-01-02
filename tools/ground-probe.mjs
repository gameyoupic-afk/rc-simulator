// Landing and ground-strike outcomes in the real airfield geometry, headless.
//   node tools/ground-probe.mjs
import fs from 'node:fs';
import {Scene,Vector3,Quaternion} from 'three';
import {createRunway,SAGOT_AIRFIELD} from '../src/airfields/SagotRiAirfield.js';
import {AirfieldSurfaceQuery} from '../src/airfields/AirfieldSurfaceQuery.js';
import {world} from '../src/airfields/SagotRiLayout.js';
import {ConfiguredFlight} from '../src/core/ConfiguredFlight.js';
import {FLIGHT_STEP as dt} from '../src/core/PhysicsClock.js';
import {aircraftConfig} from './aircraft-config.mjs';

const scene=new Scene();createRunway(scene,true);
const query=new AirfieldSurfaceQuery(scene);
const meadow={sampleGround:()=>({hit:true,surface:'grass',height:0,normal:new Vector3(0,1,0)})};
const names=['angel_f3a','fms_voodoo_1100mm','fms_dago_red_1100mm','freewing_vulcan_70mm','fms_f4u_corsair_1400mm'];
const config=n=>aircraftConfig(n);
const turn=new Quaternion(),up=new Vector3(0,1,0);

export function run(f,seconds=5,command={}){
  let peak=-Infinity,touched=false,hops=0,airborne=false;
  const base=f.position.y;
  for(let i=0;i<seconds/dt&&!f.crashed;i++){
    f.step(dt,{gyro:0,...command});
    if(f.grounded){touched=true;if(airborne)hops++;airborne=false;}
    else if(touched&&f.agl>.45*Math.max(1,f.gearHeight/.15))airborne=true;
    if(touched)peak=Math.max(peak,f.agl);
  }
  return {level:f.damage.level,text:f.damage.describe(),cause:f.damage.causeText,peak,hops,speed:f.velocity.length(),base};
}
// Rolling on the runway towards the kerb: heading offset turns to the left side.
export function prepareRun(name,speed,angleDeg,throttle=0,q=query,side=-1){
  const f=new ConfiguredFlight(config(name),q),[x,z]=world(0,4*side);
  f.reset(new Vector3(x,.135,z),SAGOT_AIRFIELD.runway.headingDeg+side*angleDeg);
  f.velocity.set(0,0,-speed).applyQuaternion(f.quaternion);f.velocity.y=0;
  f.motor.update(throttle,0,1);
  return f;
}
export function towardsKerb(name,speed,angleDeg,{query:q=query,throttle=0,pitch=0}={}){
  const f=prepareRun(name,speed,angleDeg,throttle,q);
  return [f,run(f,4,{throttle,pitch,highRate:!!pitch})];
}
export function touchdown(name,speed,sink,{query:q=query,at=[0,0],turnDeg=0,height=.05}={}){
  const f=new ConfiguredFlight(config(name),q),[x,z]=world(...at),g=q.sampleGround(x,z).height;
  f.reset(new Vector3(x,g+height,z),SAGOT_AIRFIELD.runway.headingDeg+turnDeg);
  f.velocity.set(0,0,-speed).applyQuaternion(f.quaternion);f.velocity.y=-sink;
  return [f,run(f)];
}
if(process.argv[1]===new URL(import.meta.url).pathname){
  for(const n of names){
    console.log('\n'+n);
    console.log(' kerb   speed@angle');
    for(const [s,a] of [[1,20],[2,45],[4,15],[4,45],[8,10],[8,30],[12,15],[12,45],[18,30]]){
      const [f,r]=towardsKerb(n,s,a,{throttle:.15});console.log('  ',s+'@'+a,r.text||'무손상','|',r.cause,'| v',r.speed.toFixed(1),'peak',r.peak.toFixed(2));
    }
    console.log(' runway sink');
    for(const s of [1,2,3,4,5,6,8,10,14]){const [f,r]=touchdown(n,10,s);console.log('  ',s,r.text||'무손상','| peak',r.peak.toFixed(2),'hops',r.hops);}
    for(const [label,q,ats] of [['shoulder',query,i=>[(i-20)*7.3,9]],['grass',meadow,i=>[(i-20)*7.3,40]]]){
      const c=[0,0,0,0,0];let peak=0;
      for(let i=0;i<40;i++){const [f,r]=touchdown(n,9+i%4,.6+.02*i,{query:q,at:ats(i)});c[r.level]++;peak=Math.max(peak,r.peak);}
      console.log(' '+label+' 40 landings, level 0-4:',c.join(' '),'peak',peak.toFixed(2));
    }
  }
}
