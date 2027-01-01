// Headless manoeuvre bench. Still air, no terrain, high rates, expo removed.
// Every run starts from a stated condition and only ever moves the controls,
// except the two "held" measurements, which clamp the airframe like a test stand.
import {Euler,Quaternion,Vector3} from 'three';
import {ConfiguredFlight} from '../../src/core/ConfiguredFlight.js';
import {FLIGHT_STEP as DT} from '../../src/core/PhysicsClock.js';

const G=9.81,DEG=180/Math.PI;
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const mean=a=>a.reduce((s,v)=>s+v,0)/Math.max(1,a.length);

export function prepare(source,{height=300,speed=0,pitch=0}={}){
  const config=structuredClone(source);
  for(const key of Object.keys(config.default_tx_profile.expo))config.default_tx_profile.expo[key]=0;
  const f=new ConfiguredFlight(config).reset(new Vector3(0,height,0));
  f.quaternion.setFromEuler(new Euler(pitch,0,0));
  f.velocity.set(0,0,-speed).applyQuaternion(f.quaternion);
  f.gearCommand=!f.gear.retractable;f.gearExtension=f.gearCommand?1:0;
  return f;
}
function fly(f,seconds,command,sample){
  for(let i=0,n=Math.round(seconds/DT);i<n&&!f.crashed;i++){
    const t=i*DT;
    f.step(DT,{gearDown:!f.gear.retractable,highRate:true,gyro:0,throttle:0,...command(f,t)},{});
    sample?.(f,t+DT);
  }
  return f;
}
// Simple pilot for straight flight: climb rate to pitch attitude, wings level.
export function levelPilot(climb=0){
  let trim=0;const euler=new Euler();
  return f=>{
    euler.setFromQuaternion(f.quaternion,'YXZ');
    const error=climb-f.velocity.y;trim=clamp(trim+clamp(error*.0015,-.01,.01),-1,1);
    return {pitch:clamp((clamp(error*.06,-.5,.5)-euler.x)*3-f.angularVelocity.x*.4+trim,-1,1),
      roll:clamp(euler.z*2+f.angularVelocity.z*.2,-1,1),yaw:0};
  };
}
// A developed spin stays beyond the stall while speed settles. A spiral dive
// has the same look from the ground, but it accelerates with attached flow.
export function classifyRotation({alphaDeg,stallDeg,speedStart,speedEnd,turnDegS}){
  if(Math.abs(turnDegS)<60)return 'none';
  if(Math.abs(alphaDeg)>stallDeg+4&&speedEnd<=speedStart*1.25)return 'spin';
  return speedEnd>speedStart*1.15||Math.abs(alphaDeg)<=stallDeg+4?'spiral':'unsteady';
}

function levelSpeed(c){
  const f=prepare(c,{speed:c.performance_reference.cruise_speed_m_s}),pilot=levelPilot();
  fly(f,12,f=>({...pilot(f),throttle:1}));
  return {speed:f.airspeed,climb:f.velocity.y};
}
function stallSpeed(c){
  const ref=c.performance_reference.stall_speed_clean_m_s,f=prepare(c,{speed:ref*1.5}),pilot=levelPilot();
  let speed=Infinity;
  // Flight-test reduction: V / sqrt(load factor) is the 1 g speed at that lift
  // coefficient, so its minimum over a slow idle pull is the 1 g stall speed.
  fly(f,8,(f,t)=>({roll:pilot(f).roll,pitch:Math.min(1,t*.2)}),(f,t)=>{
    if(t>.5&&f.gForce>.5)speed=Math.min(speed,f.airspeed/Math.sqrt(f.gForce));
  });
  return Number.isFinite(speed)?speed:null;
}
function rollRate(c,side){
  const f=prepare(c,{speed:c.performance_reference.cruise_speed_m_s}),rates=[];
  fly(f,1.2,()=>({roll:side,throttle:.6}),(f,t)=>{if(t>.6)rates.push(-f.angularVelocity.z*DEG);});
  return mean(rates);
}
function loop(c){
  const f=prepare(c,{speed:c.performance_reference.cruise_speed_m_s*1.1});
  let angle=0,low=Infinity,high=-Infinity,time=null,slow=Infinity,drift=0;
  fly(f,8,()=>time===null?{pitch:.55,throttle:1}:{throttle:.5},(f,t)=>{
    if(time!==null)return;
    angle+=f.angularVelocity.x*DT*DEG;drift+=-f.angularVelocity.z*DT*DEG;
    low=Math.min(low,f.position.y);high=Math.max(high,f.position.y);slow=Math.min(slow,f.airspeed);
    if(angle>=360)time=t;
  });
  return {complete:time!==null,time,height:high-low,slowest:slow,rollDrift:drift};
}
function spin(c,side){
  const ref=c.performance_reference.stall_speed_clean_m_s,f=prepare(c,{height:500,speed:ref*1.15,pitch:.2});
  const window=[],early=[];
  fly(f,6,(f,t)=>t<.5?{pitch:Math.min(1,t*2)}:{pitch:1,yaw:side},(f,t)=>{
    if(t>2&&t<=3)early.push(f.airspeed);
    if(t>4.5)window.push({alpha:f.alpha*DEG,speed:f.airspeed,sink:-f.velocity.y,rate:f.angularVelocity.length()*DEG,
      turn:-f.angularVelocity.clone().applyQuaternion(f.quaternion).y*DEG});
  });
  const stallDeg=c.aircraft_physics.aerodynamics.stall_aoa_clean_deg;
  const r={alpha:mean(window.map(w=>w.alpha)),speedStart:mean(early),speedEnd:mean(window.map(w=>w.speed)),
    sink:mean(window.map(w=>w.sink)),rate:mean(window.map(w=>w.rate)),turn:mean(window.map(w=>w.turn))};
  r.kind=classifyRotation({alphaDeg:r.alpha,stallDeg,speedStart:r.speedStart,speedEnd:r.speedEnd,turnDegS:r.turn});
  let recovery=null;
  fly(f,4,()=>({yaw:0}),(f,t)=>{if(recovery===null&&f.angularVelocity.length()*DEG<60)recovery=t;});
  return {...r,recovery};
}
function snap(c){
  const f=prepare(c,{speed:c.performance_reference.cruise_speed_m_s}),rates=[];
  let peak=0,turns=0;
  fly(f,1.5,()=>({pitch:1,roll:1,yaw:1,throttle:.5}),(f,t)=>{
    const rate=-f.angularVelocity.z*DEG;peak=Math.max(peak,rate);turns+=rate*DT/360;
    if(t>.4)rates.push(rate);
  });
  return {peak,sustained:mean(rates),turns};
}
// Nose up, zero airspeed, thrust equal to weight. Returns angular accelerations.
function hover(c){
  const upright=new Quaternion().setFromEuler(new Euler(Math.PI/2,0,0));
  const held=cmd=>{
    const f=prepare(c,{height:300});let low=0,high=1,out;
    for(let k=0;k<22;k++){
      const throttle=(low+high)/2;f.motor.reset();
      for(let i=0;i<Math.round(.5/DT);i++){
        f.position.set(0,300,0);f.velocity.set(0,0,0);f.angularVelocity.set(0,0,0);f.quaternion.copy(upright);
        f.step(DT,{...cmd,throttle,highRate:true,gyro:0,gearDown:!f.gear.retractable},{});
      }
      out={lift:f.thrustN/(f.massKg*G),torque:f.torque.clone(),inertia:f.inertia,power:f.power,throttle};
      if(out.lift<1)low=throttle;else high=throttle;
    }
    return out;
  };
  const base=held({});
  if(base.lift<.99)return {possible:false,lift:base.lift};
  const change=(cmd,axis)=>Math.abs(held(cmd).torque[axis]-base.torque[axis])/base.inertia[axis]*DEG;
  const gain=c.aircraft_physics.propulsion_advanced.torque_roll_gain||0;
  const motor=gain?Math.abs(base.power.reactionTorque)/gain:0;
  return {possible:true,throttle:base.throttle,lift:base.lift,torqueRoll:Math.abs(base.torque.z)/base.inertia.z*DEG,
    torqueShare:motor?Math.abs(base.torque.z)/motor:0,elevator:change({pitch:1},'x'),rudder:change({yaw:1},'y'),aileron:change({roll:1},'z')};
}
// Held at a sideslip angle, wings level: what knife-edge flight has to work with.
function sideslip(c,degrees){
  const speed=c.performance_reference.cruise_speed_m_s,f=prepare(c,{speed});
  const velocity=new Vector3(0,0,-speed).applyAxisAngle(new Vector3(0,1,0),-degrees/DEG);
  const run=()=>{
    for(let i=0;i<120;i++){
      f.position.set(0,300,0);f.velocity.copy(velocity);f.angularVelocity.set(0,0,0);f.quaternion.identity();
      f.step(DT,{throttle:.6,highRate:true,gyro:0,gearDown:!f.gear.retractable},{});
    }
    return {side:f.force.x,roll:f.torque.z,pitch:f.torque.x};
  };
  const slipped=run();velocity.set(0,0,-speed);const straight=run();
  return {support:-(slipped.side-straight.side)/(f.massKg*G),
    rollCoupling:-(slipped.roll-straight.roll)/f.inertia.z*DEG,pitchCoupling:(slipped.pitch-straight.pitch)/f.inertia.x*DEG};
}
function tailslide(c){
  const f=prepare(c,{height:500,pitch:Math.PI/2-.01});f.velocity.set(0,6,0);
  const nose=new Vector3();let flip=null,back=0;
  fly(f,6,()=>({}),(f,t)=>{
    nose.set(0,0,-1).applyQuaternion(f.quaternion);
    if(nose.y>.7)back=Math.max(back,-f.velocity.y);
    if(flip===null&&nose.y<-.5)flip=t;
  });
  return {flip,backward:back};
}
function glide(c){
  let best={ratio:0};
  for(const sink of [1,1.5,2,2.5,3]){
    const f=prepare(c,{height:400,speed:c.performance_reference.cruise_speed_m_s*.7}),pilot=levelPilot(-sink);
    fly(f,8,f=>pilot(f));const start=f.position.clone(),v=f.airspeed;fly(f,3,f=>pilot(f));
    const steady=Math.abs(f.airspeed-v)<1.5,fallen=start.y-f.position.y;
    const ratio=Math.hypot(f.position.x-start.x,f.position.z-start.z)/Math.max(.1,fallen);
    if(steady&&ratio>best.ratio)best={ratio,speed:f.airspeed};
  }
  return best;
}

export function runBench(c){
  return {aircraft:c.aircraft_id,level:levelSpeed(c),stall:stallSpeed(c),
    roll:{right:rollRate(c,1),left:-rollRate(c,-1)},loop:loop(c),spinLeft:spin(c,-1),spinRight:spin(c,1),
    snap:snap(c),hover:hover(c),slip:sideslip(c,15),tailslide:tailslide(c),glide:glide(c)};
}
