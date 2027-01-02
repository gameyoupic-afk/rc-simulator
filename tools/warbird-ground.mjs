// Take-off swing and ground loops of the tail-wheel warbirds, headless.
//   node tools/warbird-ground.mjs
// Three pilots: none (rudder never touched), stick (proportional, .2 s late),
// keys (A/D taps decided every .3 s, .25 s late, through KeyRudder).
import fs from 'node:fs';
import {Vector3} from 'three';
import {ConfiguredFlight} from '../src/core/ConfiguredFlight.js';
import {FLIGHT_STEP as dt} from '../src/core/PhysicsClock.js';
import {KeyRudder} from '../src/input/KeyRudder.js';

export const warbirds=['fms_voodoo_1100mm','fms_f4u_corsair_1400mm'];
const DEG=180/Math.PI,clamp=(v,a=-1,b=1)=>Math.max(a,Math.min(b,v));
const ground={sample:()=>({hit:true,surface:'runway',height:0,normal:new Vector3(0,1,0)})};
const config=n=>JSON.parse(fs.readFileSync(new URL('../data/aircrafts/'+n+'.json',import.meta.url)));
// Positive is nose right, degrees.
export const heading=({quaternion:q})=>Math.atan2(-2*(q.x*q.z+q.w*q.y),1-2*(q.x*q.x+q.y*q.y))*DEG;
const bank=f=>Math.asin(new Vector3(1,0,0).applyQuaternion(f.quaternion).y)*DEG;
function pilot(kind){
  const seen=[],assist=new KeyRudder();let stick=0,hold=0,dir=0;
  return f=>{
    if(kind==='none')return 0;
    const turn=-f.angularVelocity.y*DEG,late=kind==='keys'?60:48;
    seen.push([heading(f),turn,f.position.x]);
    const [h,r,x]=seen[Math.max(0,seen.length-1-late)],want=-(h+clamp(x*3,-12,12)+r*(kind==='keys'?.5:.35));
    if(kind==='stick')return clamp(want*.05);
    const phase=seen.length%72;
    if(phase===1){hold=Math.abs(want)>1.5?Math.min(72,Math.abs(want)*5+10):0;dir=Math.sign(want);}
    const key=phase<hold?dir*.5:0;stick+=(key-stick)*(1-Math.exp(-dt/(key?.055:.1)));
    return assist.update({yaw:stick},f,dt).yaw;
  };
}
// Full power over `ramp` seconds. Ends .15 m above the ground or after 6 s.
export function takeoff(name,ramp,kind){
  const f=new ConfiguredFlight(config(name),ground),yaw=pilot(kind);let left=0,right=0;
  for(let t=0;t<6&&!f.crashed&&f.agl<f.gearHeight+.15;t+=dt){
    f.step(dt,{throttle:Math.min(1,t/ramp),gyro:0,highRate:kind==='stick',yaw:yaw(f),pitch:f.velocity.length()>12?.22:.1,
      roll:kind==='none'?0:clamp(bank(f)*.03,-.6,.6)});
    left=Math.min(left,heading(f));right=Math.max(right,heading(f));
  }
  return {left,right,aside:f.position.x,speed:f.velocity.length()};
}
// Touchdown at .4 m/s sink. crab: nose right of the track, degrees.
export function landing(name,kind,{crab=0,wind=0,tailLow=false}={}){
  const f=new ConfiguredFlight(config(name),ground),yaw=pilot(kind);
  f.reset(new Vector3(0,.03,0),crab);if(!tailLow)f.quaternion.setFromAxisAngle(new Vector3(0,1,0),-crab/DEG);
  const v=name.includes('f4u')?11.5:9.5;f.velocity.set(0,-.4,-v);f.motor.update(0,v,1);
  let turned=0,last=heading(f),at=0;
  for(let t=0;t<8&&!f.crashed&&f.velocity.length()>.8;t+=dt){
    f.step(dt,{throttle:0,gyro:0,flap:2,highRate:true,yaw:yaw(f),pitch:tailLow||t>1?.5:0},
      {speedMps:Math.abs(wind),directionDeg:wind>0?270:90,pattern:'steady'});
    const h=heading(f);turned+=((h-last+540)%360)-180;last=h;
    if(!at&&Math.abs(turned)>45)at=f.velocity.length();
  }
  return {turned,at,loop:Math.abs(turned)>90,aside:f.position.x};
}
if(process.argv[1]===new URL(import.meta.url).pathname)for(const name of warbirds){
  console.log('\n'+name+'\n take-off  ramp pilot  left/right°  aside m');
  for(const ramp of [.3,1.5,3])for(const kind of ['none','stick','keys']){
    const r=takeoff(name,ramp,kind);console.log('          ',ramp,kind.padEnd(6),r.left.toFixed(0),'/',r.right.toFixed(0),' ',r.aside.toFixed(1));
  }
  console.log(' landing   attitude crab wind | turned° none, stick, keys');
  for(const tailLow of [false,true])for(const [crab,wind] of [[0,0],[3,0],[-3,0],[6,0],[0,2],[0,-2]])
    console.log('          ',tailLow?'3-point':'mains  ',String(crab).padStart(3),String(wind).padStart(3),'|',
      ...['none','stick','keys'].map(k=>{const r=landing(name,k,{crab,wind,tailLow});return (r.turned.toFixed(0)+(r.loop?'@'+r.at.toFixed(1):'')).padStart(9);}));
}
