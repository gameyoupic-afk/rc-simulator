import {profiles,sourceAtPilot,SoundPath} from './audio/Acoustics.js';
import {FieldAmbience,noiseBuffer,noiseBand} from './audio/FieldAmbience.js';

export class PropAudio {
  constructor(station,right,type='prop'){
    this.station=station;
    this.right=right;
    this.profile=profiles[type];
    this.path=new SoundPath();
    this.engine=.8;
    this.nature=.35;
    this.enabled=true;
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
    this.tones=this.profile.tones.map(([order,level])=>{
      const osc=c.createOscillator(),volume=gain();
      osc.frequency.value=0;
      volume.gain.value=level;
      osc.connect(volume).connect(this.motor);
      osc.start();
      return {order,osc,volume,level};
    });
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
