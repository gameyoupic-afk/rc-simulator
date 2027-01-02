import {Quaternion,Vector3} from 'three';
import {applyRates} from '../input/RateSettings.js';
import {validRates} from '../input/RateRules.js';
import {DamageState} from '../physics/Damage.js';
import {FLIGHT_STEP} from '../core/PhysicsClock.js';

// One flight, stored twice on purpose:
//  inputs  every 240 Hz step, enough to fly the identical flight again
//  states  every 4th step (60 Hz), for instant seeking and later analysis
// Commands are rounded to 32 bits BEFORE they reach the solver, so the stored
// numbers are exactly the ones that were flown.
export const STATE_EVERY=4,MAX_SECONDS=900;
const VERSION=1,MAGIC=0x46435242; // "BRCF"
const inputFields=['throttle','pitch','roll','yaw','brake','switches','windFrom','windSpeed','windGust','windPattern'];
const stateFields=['x','y','z','qx','qy','qz','qw','vx','vy','vz','wx','wy','wz',
  'roll','pitch','yaw','power','flap','rpm','phase','airspeed','alpha','gForce','agl','gear','battery',
  'voltage','current','thrust','flapAngle','strut0','strut1','strut2','flags'];
const patterns=['steady','gust','random'];
export const inputStride=inputFields.length,stateStride=stateFields.length;
const I=Object.fromEntries(inputFields.map((name,i)=>[name,i])),S=Object.fromEntries(stateFields.map((name,i)=>[name,i]));
const fround=v=>Number.isFinite(v)?Math.fround(v):0;
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const lerp=(a,b,t)=>a+(b-a)*t;

class Track {
  constructor(stride,data){this.stride=stride;this.data=data??new Float32Array(stride*4096);this.count=data?data.length/stride:0;}
  next(){
    const at=this.count++*this.stride;
    if(at+this.stride>this.data.length){const grown=new Float32Array(this.data.length*2);grown.set(this.data);this.data=grown;}
    return at;
  }
  used(){return this.data.subarray(0,this.count*this.stride);}
}

export class FlightRecording {
  constructor(header,inputs,states){
    this.header=header;
    this.inputs=new Track(inputStride,inputs);this.states=new Track(stateStride,states);
  }
  get duration(){return Math.max(0,this.states.count-1)*STATE_EVERY*FLIGHT_STEP;}
  get full(){return this.inputs.count>=MAX_SECONDS/FLIGHT_STEP;}

  // Stores one step and returns the rounded command and wind to fly.
  input(cmd,wind,command={},air={}){
    const at=this.inputs.next(),d=this.inputs.data;
    d[at+I.throttle]=fround(cmd.throttle);d[at+I.pitch]=fround(cmd.pitch);d[at+I.roll]=fround(cmd.roll);
    d[at+I.yaw]=fround(cmd.yaw);d[at+I.brake]=fround(cmd.brake);
    d[at+I.switches]=(cmd.gearDown===false?0:1)|(cmd.highRate?2:0)|clamp(Math.round(cmd.flap??0),0,2)<<2|clamp(Math.round(cmd.gyro??0),0,2)<<4|(cmd.reverse?64:0);
    d[at+I.windFrom]=fround(wind.directionDeg);d[at+I.windSpeed]=fround(wind.speedMps);d[at+I.windGust]=fround(wind.gustMps);
    d[at+I.windPattern]=Math.max(0,patterns.indexOf(wind.pattern??'gust'));
    return this.inputAt(this.inputs.count-1,command,air);
  }
  inputAt(step,command={},wind={}){
    const d=this.inputs.data,at=clamp(step,0,Math.max(0,this.inputs.count-1))*inputStride,bits=d[at+I.switches];
    command.throttle=d[at+I.throttle];command.pitch=d[at+I.pitch];command.roll=d[at+I.roll];command.yaw=d[at+I.yaw];command.brake=d[at+I.brake];
    command.gearDown=!!(bits&1);command.highRate=!!(bits&2);command.flap=bits>>2&3;command.gyro=bits>>4&3;command.reverse=!!(bits&64);
    wind.directionDeg=d[at+I.windFrom];wind.speedMps=d[at+I.windSpeed];wind.gustMps=d[at+I.windGust];wind.pattern=patterns[d[at+I.windPattern]]??'gust';
    return {command,wind};
  }
  state(f){
    const at=this.states.next(),d=this.states.data,{position:p,quaternion:q,velocity:v,angularVelocity:w,servos:s,power}=f;
    d.set([p.x,p.y,p.z,q.x,q.y,q.z,q.w,v.x,v.y,v.z,w.x,w.y,w.z,s.roll,s.pitch,s.yaw,s.throttle,s.flap??0,
      f.rpm,power.phase??0,f.airspeed,f.alpha,f.gForce,f.agl,f.gearExtension,f.battery,power.voltageV,power.currentA,f.thrustN,
      f.controlAngles?.flap??0,...f.wheels.map(wheel=>wheel.compression),(f.grounded?1:0)|(f.damage?.mask??0)<<1],at);
  }
  markDamage(f){
    if(this.states.count)this.states.data[(this.states.count-1)*stateStride+S.flags]=(f.grounded?1:0)|(f.damage?.mask??0)<<1;
  }
  sample(seconds,out){
    const n=this.states.count;if(!n)return out;
    const x=clamp(seconds/(STATE_EVERY*FLIGHT_STEP),0,n-1),i=Math.min(Math.floor(x),Math.max(0,n-2)),t=n>1?x-i:0;
    const d=this.states.data,a=i*stateStride,b=Math.min(i+1,n-1)*stateStride;
    const mix=key=>lerp(d[a+S[key]],d[b+S[key]],t);
    out.position.set(mix('x'),mix('y'),mix('z'));out.velocity.set(mix('vx'),mix('vy'),mix('vz'));
    out.angularVelocity.set(mix('wx'),mix('wy'),mix('wz'));
    out.quaternion.fromArray(d,a+S.qx).slerp(out.scratch.fromArray(d,b+S.qx),t).normalize();
    for(const key of ['roll','pitch','yaw','flap'])out.servos[key]=mix(key);
    out.servos.throttle=out.power.throttle=mix('power');
    out.rpm=out.power.rpm=mix('rpm');
    // Blades turn several times between samples: continue from the earlier one.
    out.power.phase=d[a+S.phase]+out.rpm*Math.PI/30*t*STATE_EVERY*FLIGHT_STEP;
    for(const key of ['airspeed','alpha','gForce','agl','battery'])out[key]=mix(key);
    out.gearExtension=mix('gear');out.thrustN=mix('thrust');out.power.voltageV=mix('voltage');out.power.currentA=mix('current');
    out.controlAngles.flap=mix('flapAngle');
    out.wheels.forEach((wheel,k)=>{wheel.compression=mix('strut'+k);});
    // Bit 0: on the ground. Higher bits: broken parts, see DamageState.
    const flags=d[(t<.5?a:b)+S.flags];out.grounded=!!(flags&1);out.damage.load(flags>>1);out.time=Math.min(seconds,this.duration);
    return out;
  }
  path(stride=3){
    const points=[],d=this.states.data;
    for(let i=0;i<this.states.count;i+=stride)points.push(d[i*stateStride],d[i*stateStride+1],d[i*stateStride+2]);
    return new Float32Array(points);
  }

  toBuffer(){
    const text=new TextEncoder().encode(JSON.stringify({...this.header,version:VERSION,inputs:this.inputs.count,states:this.states.count}));
    const head=Math.ceil(text.length/4)*4,a=this.inputs.used(),b=this.states.used();
    const buffer=new ArrayBuffer(8+head+a.byteLength+b.byteLength);
    new Uint32Array(buffer,0,2).set([MAGIC,head]);new Uint8Array(buffer,8,head).fill(32).set(text);
    new Float32Array(buffer,8+head,a.length).set(a);new Float32Array(buffer,8+head+a.byteLength,b.length).set(b);
    return buffer;
  }
  // Files may come from other people: check everything before using a number.
  static fromBuffer(buffer){
    const fail=()=>{throw Error('읽을 수 없는 비행 기록 파일입니다.');};
    if(buffer.byteLength<8||buffer.byteLength%4)fail();
    const [magic,head]=new Uint32Array(buffer,0,2);
    if(magic!==MAGIC||head%4||head>65536||8+head>buffer.byteLength)fail();
    let header;
    try{header=JSON.parse(new TextDecoder().decode(new Uint8Array(buffer,8,head)));}catch{fail();}
    if(header?.version!==VERSION)throw Error('지원하지 않는 버전의 비행 기록입니다.');
    const {inputs,states,start}=header,limit=MAX_SECONDS/FLIGHT_STEP+1;
    if(!Number.isInteger(inputs)||!Number.isInteger(states)||inputs<1||states<2||inputs>limit||states>limit||
      states!==Math.floor(inputs/STATE_EVERY)+1||
      buffer.byteLength!==8+head+4*(inputs*inputStride+states*stateStride))fail();
    if(typeof header.aircraftId!=='string'||!start||!['x','y','z','headingDeg'].every(k=>Number.isFinite(start[k]))||
      !Number.isFinite(header.boundaryM)||header.boundaryM<=0)fail();
    const a=new Float32Array(buffer.slice(8+head,8+head+4*inputs*inputStride)),b=new Float32Array(buffer.slice(8+head+4*inputs*inputStride));
    if(!a.every(Number.isFinite)||!b.every(Number.isFinite))fail();
    return new FlightRecording(header,a,b);
  }
}

// Empty target for FlightRecording.sample(). Everything that replay does not
// store (configuration, wheel positions, motor type) is inherited from the aircraft.
export function replayFlight(flight){
  const own=(value)=>({value,writable:true,enumerable:true,configurable:true});
  return Object.create(flight,{
    position:own(new Vector3()),velocity:own(new Vector3()),angularVelocity:own(new Vector3()),quaternion:own(new Quaternion()),
    scratch:own(new Quaternion()),servos:own({roll:0,pitch:0,yaw:0,throttle:0,flap:0}),power:own({...flight.power}),
    controlAngles:own({...flight.controlAngles}),controls:own({mode:0,high:false}),
    wheels:own(flight.wheels.map(wheel=>Object.create(wheel,{compression:own(0),sought:own(null)}))),
    rpm:own(0),airspeed:own(0),alpha:own(0),gForce:own(1),agl:own(0),gearExtension:own(1),battery:own(1),thrustN:own(0),
    grounded:own(false),damage:own(new DamageState()),time:own(0),brake:own(0),startHeight:own(0),
    crashed:own(false),crashReason:own(''),impact:own(null),landedUntil:own(0)
  });
}

// Flies the stored inputs through the current solver. With unchanged physics,
// configuration and terrain the result is identical to the last bit; after a
// physics change it shows what the same sticks would do now.
export function refly(recording,flight){
  const {start,boundaryM}=recording.header;
  applyRates(flight.controls,validRates(recording.header.rates)?recording.header.rates:null,flight.config);
  flight.reset(new Vector3(start.x,start.y,start.z),start.headingDeg);
  const again=new FlightRecording(recording.header);again.state(flight);
  const command={},wind={};
  for(let i=0;i<recording.inputs.count&&!flight.crashed;i++){
    recording.inputAt(i,command,wind);flight.step(FLIGHT_STEP,command,wind);
    if(!flight.crashed&&Math.hypot(flight.position.x,flight.position.z)>boundaryM)flight.crash('boundary');
    if((i+1)%STATE_EVERY===0)again.state(flight);
    if(flight.crashed)again.markDamage(flight);
  }
  let error=0;const n=Math.min(again.states.count,recording.states.count);
  for(let i=0;i<n;i++)for(let k=0;k<3;k++)
    error=Math.max(error,Math.abs(again.states.data[i*stateStride+k]-recording.states.data[i*stateStride+k]));
  return {flight,recording:again,maxPositionError:error,sameLength:again.states.count===recording.states.count};
}

export class FlightRecorder {
  constructor(){this.current=this.previous=null;this.command={};this.wind={};}
  begin(header,flight){
    if(this.current&&this.worthwhile(this.current))this.previous=this.current;
    this.current=new FlightRecording({...header,date:new Date().toISOString()});
    this.moved=false;this.current.state(flight);
  }
  worthwhile(recording){return recording===this.current?this.moved&&(recording.duration>=2||!!recording.header.end):true;}
  // The flight just flown, or the one before when nothing has happened yet.
  get latest(){return this.current&&this.worthwhile(this.current)?this.current:this.previous;}
  // Always returns the rounded command so flying and recording never differ.
  input(cmd,wind){
    if(this.current.full){
      this.spare??=new FlightRecording({});this.spare.inputs.count=0;
      return this.spare.input(cmd,wind,this.command,this.wind);
    }
    this.pending=true;
    return this.current.input(cmd,wind,this.command,this.wind);
  }
  after(flight){
    if(!this.pending)return;
    this.pending=false;
    if(!this.moved&&flight.velocity.lengthSq()>1)this.moved=true;
    if(this.current.inputs.count%STATE_EVERY===0)this.current.state(flight);
    if(flight.crashed){
      this.current.header.end=flight.crashReason;
      // The parts that broke since the last sample belong in the last picture.
      this.current.markDamage(flight);
    }
  }
}
