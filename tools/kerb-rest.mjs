// How a kerb strike ends, judged on the real skin: does it sink into the
// blocks, hover, or keep twitching?   node tools/kerb-rest.mjs
import {Vector3} from 'three';
import {regionOf} from '../src/aircraft/DamageRig.js';
import {FLIGHT_STEP as dt} from '../src/core/PhysicsClock.js';
import {local} from '../src/airfields/SagotRiLayout.js';
import {SAGOT_AIRFIELD} from '../src/airfields/SagotRiAirfield.js';
import {bodyVertices,thin} from './mesh-points.mjs';
import {prepareRun} from './ground-probe.mjs';

const {runway,kerb}=SAGOT_AIRFIELD,inner=runway.asphaltWidthM/2,outer=inner+kerb.widthM;
const skins=new Map();
function skin(f,name){
  if(!skins.has(name)){const region=regionOf(f);skins.set(name,thin(bodyVertices(name,f.config),.012).map(p=>({p,part:region(p.x,p.y,p.z)})));}
  return skins.get(name);
}
// Largest depth of the skin inside the solid, and its smallest clearance above it.
export function fit(f,name){
  const w=new Vector3();let depth=0,clearance=Infinity,where='';
  for(const {p,part} of skin(f,name)){
    if(part.startsWith('wheel')||part==='prop'||f.damage.parts.has(part))continue;
    w.copy(p).applyQuaternion(f.quaternion).add(f.position);
    const v=Math.abs(local(w.x,w.z)[1]),floor=v<inner?.135:-.065,top=.135+kerb.heightM;
    clearance=Math.min(clearance,w.y-(v>=inner&&v<=outer?top:floor));
    const d=Math.max(floor-w.y,v>inner&&v<outer?Math.min(top-w.y,v-inner,outer-v):0);
    if(d>depth){depth=d;where=(part||'body')+' '+[p.x,p.y,p.z].map(n=>n.toFixed(2));}
  }
  return {depth,clearance,where};
}
export function strike(name,speed,angle,throttle=0,side=-1,seconds=6){
  const f=prepareRun(name,speed,angle,throttle,undefined,side);let deepest=0;
  for(let i=0;i<seconds/dt&&!f.crashed;i++){
    f.step(dt,{gyro:0,throttle:f.damage.level?0:throttle});
    if(i%12===0)deepest=Math.max(deepest,fit(f,name).depth);
  }
  const from=f.position.clone(),turn=f.quaternion.clone();
  if(!f.crashed)for(let i=0;i<240;i++)f.step(dt,{gyro:0});
  return {f,deepest,rest:fit(f,name),drift:f.position.distanceTo(from),twist:f.quaternion.angleTo(turn)*180/Math.PI,spin:f.angularVelocity.length()};
}
if(process.argv[1]===new URL(import.meta.url).pathname){
  for(const n of ['angel_f3a','fms_voodoo_1100mm','fms_dago_red_1100mm','freewing_vulcan_70mm','fms_f4u_corsair_1400mm'])
    for(const side of [-1,1])for(const [s,a,t] of [[5,30,0],[7,25,0],[9,20,0],[9,40,0],[12,20,0],[6,35,1],[10,20,1],[10,35,1]]){
      const r=strike(n,s,a,t,side);
      console.log(n.slice(0,7),side<0?'왼쪽':'오른쪽',`${s}@${a}${t?' 이륙':''}`.padEnd(10),'L'+r.f.damage.level,'max',(r.deepest*100).toFixed(1),'| rest depth',(r.rest.depth*100).toFixed(1),'cm gap',(r.rest.clearance*100).toFixed(1),
        '| drift',(r.drift*100).toFixed(1),'cm',r.twist.toFixed(1)+'° w',r.spin.toFixed(2),r.rest.where);
    }
}
