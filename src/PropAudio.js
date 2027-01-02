import {Vector3} from 'three';
import {profiles,aircraftVoice,sourceAtPilot,SoundPath} from './audio/Acoustics.js';
import {FieldAmbience,noiseBuffer,noiseBand} from './audio/FieldAmbience.js';

export class PropAudio {
  constructor(station,right,type='prop'){
    this.station=station;
    this.right=right;
    this.listener=station.clone();this.listenerVelocity=new Vector3();this.listenerRight=new Vector3(right.x,0,right.z);
    this.profile=profiles[type];
    this.type=type;
    this.path=new SoundPath();
    this.engine=.8;
    this.nature=.35;
    this.voice=.9;
    this.enabled=true;
  }
  setAircraft(type,flight){
    this.type=type;
    this.profile=aircraftVoice(type,flight?.config,flight?.power?.ratedRPM);
    if(this.ctx){this.rebuildTones();this.wash.bandwidth.value=this.profile.bandwidth;}
    this.reset();
  }
  listen(camera,mode,dt){
    const pos=mode===1?this.station:camera.position;
    if(this.viewMode!==mode||!(dt>0)||this.listener.distanceTo(pos)>40){
      this.listenerVelocity.set(0,0,0);
      if(this.viewMode!==mode)this.path.reset();
    }else this.listenerVelocity.subVectors(pos,this.listener).divideScalar(dt).clampLength(0,120);
    this.listener.copy(pos);this.viewMode=mode;
    if(mode===1)this.listenerRight.set(this.right.x,0,this.right.z);
    else this.listenerRight.set(1,0,0).applyQuaternion(camera.quaternion);
  }
  impact(flight){
    if(!this.ctx||!this.enabled||!flight.impact)return;
    const c=this.ctx,t=c.currentTime+flight.position.distanceTo(this.listener)/343;
    const source=c.createBufferSource();source.buffer=noiseBuffer(c); // short original impact burst
    const filter=c.createBiquadFilter();filter.type='lowpass';filter.frequency.value=1900;
    const gain=c.createGain();const dist=flight.position.distanceTo(this.listener);
    gain.gain.setValueAtTime(Math.min(.5,.35/(1+dist/17)),t);
    gain.gain.exponentialRampToValueAtTime(.001,t+.38);
    source.connect(filter).connect(gain).connect(this.master);source.start(t);source.stop(t+.4);
  }
  contact(event){
    if(!this.ctx||!this.enabled||!event.point||event.impulse<.1)return;
    const c=this.ctx,dist=event.point.distanceTo(this.listener),t=c.currentTime+dist/343;
    const source=c.createBufferSource();source.buffer=this.noise;
    const filter=c.createBiquadFilter();filter.type='bandpass';
    const hard=event.surface==='asphalt';
    filter.frequency.setValueAtTime(hard?1700:430,t);
    filter.frequency.exponentialRampToValueAtTime(hard?560:180,t+.13);
    filter.Q.value=hard?3.6:.75;
    const gain=c.createGain(),snap=event.type==='break';
    // A breaking part cracks: louder, and the propeller higher than a wing.
    if(snap){
      filter.frequency.setValueAtTime(event.part==='prop'?3100:event.level===3?900:1900,t);
      filter.Q.value=1.1;
    }
    gain.gain.setValueAtTime(snap?(.2+.06*event.level)/(1+dist/14):
      Math.max(.001,Math.min(.2,event.impulse*.035)*(hard?1:.6)/(1+dist/10)),t);
    gain.gain.exponentialRampToValueAtTime(.0002,t+.15);
    source.connect(filter).connect(gain).connect(this.master);source.start(t);source.stop(t+.17);
    source.onended=()=>{source.disconnect();filter.disconnect();gain.disconnect();};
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
  duck(seconds){
    const level=this.back.gain,t=this.ctx.currentTime;
    level.cancelScheduledValues(t);level.setTargetAtTime(.5,t,.04);level.setTargetAtTime(1,t+seconds,.12);
  }
  reset(){
    this.path.reset();
    if(this.ctx)this.motor.gain.setTargetAtTime(0,this.ctx.currentTime,.012);
  }
  init(c){
    this.ctx=c;
    const gain=()=>{const n=c.createGain();n.gain.value=0;return n;};
    this.master=gain();
    // Steps back while a timer call is spoken, apart from the mute of the master.
    this.back=c.createGain();
    this.master.connect(this.back).connect(c.destination);
    this.motor=gain();
    this.filter=c.createBiquadFilter();
    this.filter.Q.value=-3;
    this.stereo=c.createStereoPanner();
    this.motor.connect(this.filter).connect(this.stereo).connect(this.master);
    this.rebuildTones();
    const buffer=this.noise=noiseBuffer(c);
    this.whoosh=noiseBand(c,this.filter,buffer,850,1.4,1.9);
    this.wash=noiseBand(c,this.motor,buffer,this.profile.center,this.profile.bandwidth,.6);
    this.body=noiseBand(c,this.motor,buffer,this.profile.bodyHz,.9,3.1);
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
    const source=sourceAtPilot(flight,this.listener,this.listenerRight,this.profile,this.listenerVelocity);
    const heard=this.path.receive(t,source);
    const drive=(param,value,tau=.032)=>param.setTargetAtTime(value,t,tau);
    if(!this.audible)drive(this.master.gain,.82);
    this.audible=true;
    const level=(heard?.gain??0)*this.engine;
    drive(this.whoosh.level,(heard?.whoosh??0)*this.engine);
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
      drive(this.body.center,heard.bodyHz);
      drive(this.body.level,heard.body);
      drive(this.whoosh.center,heard.whooshHz??850);
    }
    this.field.update(t,wind,hour,this.nature,level,this.listenerRight);
  }
}
