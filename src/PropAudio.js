// Synthesised blade-pass harmonics, motor whine and filtered air turbulence.
export class PropAudio {
  async toggle() {
    if(!this.ctx) this.init();
    await this.ctx.resume();
    this.enabled=!this.enabled;
    return this.enabled;
  }
  init() {
    const c=this.ctx=new AudioContext();
    this.master=c.createGain();
    this.master.gain.value=0;
    this.master.connect(c.destination);
    this.motor=c.createGain();
    this.motor.gain.value=0;
    this.filter=c.createBiquadFilter();
    this.motor.connect(this.filter).connect(this.master);
    this.harmonics=[1,2,4,7,14].map((factor,i)=>{
      const osc=c.createOscillator(), gain=c.createGain();
      osc.type=i===1?'triangle':'sine';
      gain.gain.value=[.055,.28,.07,.045,.02][i];
      osc.connect(gain).connect(this.motor);
      osc.start();
      return {osc,factor};
    });
    const buffer=c.createBuffer(1,c.sampleRate*4,c.sampleRate);
    const data=buffer.getChannelData(0);
    for(let i=0;i<data.length;i++) data[i]=Math.random()*2-1;
    const noise=c.createBufferSource();
    noise.buffer=buffer;
    noise.loop=true;
    const breeze=c.createBiquadFilter();
    breeze.type='bandpass';
    breeze.frequency.value=470;
    this.air=c.createGain();
    noise.connect(breeze).connect(this.air).connect(this.master);
    noise.start();
  }
  update(f,camera,wind,dt,paused) {
    if(!this.ctx)return;
    const c=this.ctx;
    const drive=(param,v)=>param.setTargetAtTime(v,c.currentTime,.055);
    drive(this.master.gain,this.enabled&&!paused ? .72 : 0);
    const d=camera.position.distanceTo(f.position);
    const relative=dt>0?(d-(this.last??d))/dt:0;
    this.last=d;
    const shift=343/(343+Math.max(-55,Math.min(55,relative)));
    const rpm=f.crashed?0:f.rpm;
    for(const {osc,factor} of this.harmonics) drive(osc.frequency,Math.max(1,rpm*factor*shift/60));
    drive(this.motor.gain,Math.min(1,rpm/7000)/(1+d*.075));
    drive(this.filter.frequency,300+4500/(1+d*.018));
    drive(this.air.gain,.015+.017*wind.speedMps+.004*f.airspeed/(1+d*.09));
  }
}
