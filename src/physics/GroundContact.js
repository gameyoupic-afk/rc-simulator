import {Vector3} from 'three';
import {patch,patchRoughness} from './Damage.js';

const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const paved=new Set(['runway','asphalt','bridge','road','concrete']);
export const surfaceKind=name=>paved.has(name)?'asphalt':'grass';
export function normalizeGround(raw){
  const n={...raw,
    strut_damper_bump_c:raw.strut_damper_bump_c??raw.strut_damper_c*.65,
    strut_damper_rebound_c:raw.strut_damper_rebound_c??raw.strut_damper_c*.30,
    tire_restitution:raw.tire_restitution??.40,
    bottom_out_stiffness_multiplier:raw.bottom_out_stiffness_multiplier??8,
    bottom_out_restitution:raw.bottom_out_restitution??.48,
    bounce_sink_rate_threshold_m_s:raw.bounce_sink_rate_threshold_m_s??1.2,
    wheel_radius_m:raw.wheel_radius_m??[.03,.015],
    gear_side_break_impulse_ns:raw.gear_side_break_impulse_ns??raw.gear_break_impulse_ns*.6,
    airframe_damage_j_per_kg:raw.airframe_damage_j_per_kg??2.4,
    airframe_total_j_per_kg:raw.airframe_total_j_per_kg??18,
    surface_restitution_multiplier:{asphalt:1,grass:.45,...raw.surface_restitution_multiplier}};
  for(const key of ['strut_spring_k','strut_travel_m','strut_damper_bump_c','strut_damper_rebound_c','gear_break_impulse_ns',
    'gear_side_break_impulse_ns','airframe_damage_j_per_kg','airframe_total_j_per_kg',
    'tire_restitution','bottom_out_stiffness_multiplier','bottom_out_restitution','bounce_sink_rate_threshold_m_s']){
    if(!Number.isFinite(n[key])||n[key]<0)throw Error('Invalid ground parameter '+key);
  }
  if(!n.strut_spring_k||!n.strut_travel_m||!n.gear_break_impulse_ns||n.bottom_out_stiffness_multiplier<1)throw Error('Invalid gear limits');
  if(n.tire_restitution>1||n.bottom_out_restitution>1||Object.values(n.surface_restitution_multiplier).some(v=>!Number.isFinite(v)||v<0||v>1))throw Error('Invalid gear restitution');
  return n;
}
export function wheelState(wheel){
  wheel.compression=wheel.impulse=wheel.accumulatedImpulse=wheel.contactTime=0;
  wheel.touching=wheel.bottomed=false;
  wheel.holdAlong=wheel.holdAcross=0;wheel.footX=wheel.footZ=NaN;
  return wheel;
}
export function inverseEffectiveMass(mass,inertia,arm,normal,target=new Vector3()){
  target.crossVectors(arm,normal);
  return 1/mass+target.x**2/inertia.x+target.y**2/inertia.y+target.z**2/inertia.z;
}
// A force-based strut always acts through its actual contact point.
// The instantaneous tire pulse is computed in the normal effective mass;
// restitution cannot inject energy (e <= 1). Bottom-out pulses are separate
// one-shot events, never repeatedly applied while embedded.
export function solveWheel(gear,wheel,contact,dt,staticLoad){
  const {gap,sink,invMass,surface}=contact;
  if(gap>=0){
    wheelState(wheel);
    return {reaction:0,pulse:0,load:0,breakImpulse:0,bounced:false};
  }
  const compression=-gap,first=!wheel.touching,bottom=compression>gear.strut_travel_m,firstBottom=bottom&&!wheel.bottomed;
  if(first){wheel.touching=true;wheel.contactTime=0;wheel.accumulatedImpulse=0;}
  wheel.contactTime+=dt;wheel.compression=compression;
  const damp=sink>=0?gear.strut_damper_bump_c:gear.strut_damper_rebound_c;
  const spring=gear.strut_spring_k*(Math.min(compression,gear.strut_travel_m)+
    Math.max(0,compression-gear.strut_travel_m)*gear.bottom_out_stiffness_multiplier);
  let reaction=Math.max(0,spring+damp*sink);
  const kind=surfaceKind(surface.surface);
  const multiplier=gear.surface_restitution_multiplier[kind];
  let pulse=0,bounced=false;
  if(sink>0&&(firstBottom||(first&&sink>=gear.bounce_sink_rate_threshold_m_s))){
    // Resolve collision energy with normal effective mass; the spring/damper
    // still supports and loads any remaining compression after the pulse.
    const e=(firstBottom?gear.bottom_out_restitution:gear.tire_restitution)*multiplier;
    pulse=(1+e)*sink/invMass;
    // Do not integrate a second compression damping kick for the same impact.
    reaction=Math.max(0,spring-damp*e*sink);
    bounced=true;
  }
  if(firstBottom)wheel.bottomed=true;
  else if(!bottom)wheel.bottomed=false;
  // Accumulate actual excess load impulse through the current shock, rather
  // than adding stationary weight forever. Begin a new budget when unloaded.
  if(first||firstBottom||sink>.05||wheel.contactTime<.16)
    wheel.accumulatedImpulse+=pulse+Math.max(0,reaction-staticLoad)*dt;
  else if(sink<=0)wheel.accumulatedImpulse=Math.max(0,wheel.accumulatedImpulse-staticLoad*dt*2);
  const predicted=first||firstBottom?Math.max(0,sink)/invMass:0;
  const impulse=Math.max(predicted,pulse,reaction*dt,wheel.accumulatedImpulse);
  wheel.impulse=impulse;
  return {reaction,pulse,load:impulse,breakImpulse:impulse>=gear.gear_break_impulse_ns?impulse:0,bounced,kind,first,bottom};
}
export function steeringVectors(steer,normal,forward,side){
  forward.set(-Math.sin(steer),0,-Math.cos(steer)).projectOnPlane(normal).normalize();
  side.crossVectors(forward,normal).normalize();
}
export function rollingCoefficient(gear,surface){return surfaceKind(surface)==='asphalt'?gear.rolling_friction_asphalt:gear.rolling_friction_grass;}

// Share of the available side grip at a slip angle: linear at first, close to
// the limit by twice `slipDeg`. The .25 m/s floor keeps a parked wheel stable.
export function tireSideForce(along,across,slipDeg){
  return Math.tanh(across/(Math.abs(along)*Math.tan(slipDeg*Math.PI/180)+.25));
}
// Static friction. The speed-dependent share alone is zero at rest, so any light
// breeze kept a parked aircraft creeping. Near standstill the contact patch also
// winds up like a spring over HOLD_M and carries the load without moving, up to
// the same limit; beyond it the wheel rolls or slides. Fades out by .5 m/s.
const HOLD_M=.003;
export const holdFade=speed=>{const x=clamp((speed-.15)/.35,0,1);return 1-x*x*(3-2*x);};
// share: speed-dependent part, -1 to 1. moved: metres the contact really travelled
// since the last step; a speed that a kerb pushes back within the step would wind
// it up without any motion. Returns the total share and the new wind-up.
export function holdWheel(share,hold,moved,fade){
  if(!fade)return [share,0];
  hold=clamp(hold+moved/HOLD_M,-1-Math.min(0,share),1-Math.max(0,share));
  return [clamp(share+fade*hold,-1,1),hold];
}
// Asphalt is not uniform: each wheel meets its own cracks and grit. -1 to 1,
// fixed by position, so the same path always gives the same roll.
export const pavementGrain=(x,z)=>patchRoughness(patch(x,z))*2-1;
