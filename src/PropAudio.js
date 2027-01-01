import {profiles,sourceAtPilot,SoundPath} from './audio/Acoustics.js';
import {FieldAmbience,noiseBuffer,noiseBand} from './audio/FieldAmbience.js';

export class PropAudio {
  constructor(station,right,type='prop'){
    this.station=station;
    this.right=right;
    this.profile=profiles[type];
    this.type=type;
    this.path=new SoundPath();
    this.engine=.8;
    this.nature=.35;
    this.enabled=true;
  }
  setAircraft(type,flight){
    this.type=type;
    const base=profiles[type],motor=flight?.motor;
    const blades=motor?.blades;
    this.profile={...base,rated:flight?.config?flight.power.ratedRPM:base.rated,
      tones:type==='edf'?[[1,.035],[2,.021],[6,.015],[blades??12,.11],[(blades??12)*2,.012]]:
        blades?[[1,.045],[blades,.235],[blades*2,.1],[blades*3,.052],[7,.028],[14,.015]]:base.tones};
    if(this.ctx){this.rebuildTones();this.wash.bandwidth.value=this.profile.bandwidth;}
    this.reset();
  }
  impact(flight){
    if(!this.ctx||!this.enabled||!flight.impact)return;
    const c=this.ctx,t=c.currentTime+flight.position.distanceTo(this.station)/343;
    const source=c.createBufferSource();source.buffer=noiseBuffer(c); // short original impact burst
    const filter=c.createBiquadFilter();filter.type='lowpass';filter.frequency.value=1900;
    const gain=c.createGain();const dist=flight.position.distanceTo(this.station);
    gain.gain.setValueAtTime(Math.min(.5,.35/(1+dist/17)),t);
    gain.gain.exponentialRampToValueAtTime(.001,t+.38);
    source.connect(filter).connect(gain).connect(this.master);source.start(t);source.stop(t+.4);
  }
  rebuildTones(){
    const c=this.ctx;
    for(const {osc,volume} of this.tones??[]){osc.stop();volume.disconnect();}
    this.tones=this.profile.tones.map(([order,level])=>{
      const osc=c.createOscillator(),volume=c.createGain();
      osc.frequency.value=0;volume.gain.value=level;
      osc.connect(volume).connect(this.motor);osc.start();
      return {order,osc,volume,level};
    });
  }
  start(){
    if(!this.enabled||!window.AudioContext)return;
    if(!this.ctx)this.init(new AudioContext());
    if(this.ctx.state!=='running')this.ctx.resume().catch(()=>{});
  }
  mute(){
    if(this.ctx)this.master.gain.setTargetAtTime(0,this.ctx.currentTime,.018);
    if(this.audible)this.mutedAt=this.ctx.currentTime;
    this.audible=false;
  }
  reset(){
    this.path.reset();
    if(this.ctx)this.motor.gain.setTargetAtTime(0,this.ctx.currentTime,.012);
  }
  init(c){
    this.ctx=c;
    const gain=()=>{const n=c.createGain();n.gain.value=0;return n;};
    this.master=gain();
    this.master.connect(c.destination);
    this.motor=gain();
    this.filter=c.createBiquadFilter();
    this.filter.Q.value=-3;
    this.stereo=c.createStereoPanner();
    this.motor.connect(this.filter).connect(this.stereo).connect(this.master);
    this.rebuildTones();
    const buffer=noiseBuffer(c);
    this.wash=noiseBand(c,this.motor,buffer,this.profile.center,this.profile.bandwidth,.6);
    this.field=new FieldAmbience(c,this.master,buffer);
  }
  update(flight,wind,hour,paused,t=this.ctx?.currentTime){
    if(!this.ctx)return;
    if(paused||!this.enabled){
      if(this.audible)this.mute();
      if(!this.enabled)this.path.reset();
      return;
    }
    if(this.mutedAt!==undefined){
      // Preserve sound already in flight while the simulation is paused.
      for(const frame of this.path.frames)frame.arrival+=t-this.mutedAt;
      this.mutedAt=undefined;
    }
    const source=sourceAtPilot(flight,this.station,this.right,this.profile);
    const heard=this.path.receive(t,source);
    const drive=(param,value,tau=.032)=>param.setTargetAtTime(value,t,tau);
    if(!this.audible)drive(this.master.gain,.82);
    this.audible=true;
    const level=(heard?.gain??0)*this.engine;
    // Scale the tones and prop wash together, preserving the original bird ducking.
    drive(this.motor.gain,level*this.profile.mix);
    if(heard){
      const limit=this.ctx.sampleRate*.46;
      for(const {order,osc,volume,level} of this.tones){
        const hz=heard.hz*order;
        drive(osc.frequency,Math.min(limit,hz));
        drive(volume.gain,level*Math.max(0,Math.min(1,10*(1-hz/limit))));
      }
      drive(this.filter.frequency,Math.min(limit,heard.cutoff));
      drive(this.stereo.pan,heard.pan);
      drive(this.wash.center,heard.center);
      drive(this.wash.level,heard.wash);
    }
    this.field.update(t,wind,hour,this.nature,level);
  }
}
