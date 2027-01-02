// Original procedural field ambience. Separate noise streams avoid mono combing.
export function noiseBand(ctx,destination,buffer,center,q,offset=0){
  const noise=ctx.createBufferSource(),band=ctx.createBiquadFilter(),level=ctx.createGain();
  noise.buffer=buffer;
  noise.loop=true;
  band.type='bandpass';
  band.frequency.value=center;
  band.Q.value=q;
  level.gain.value=0;
  noise.connect(band).connect(level).connect(destination);
  noise.start(0,offset);
  return {level:level.gain,center:band.frequency,bandwidth:band.Q};
}

export function noiseBuffer(ctx){
  const buffer=ctx.createBuffer(1,ctx.sampleRate*6,ctx.sampleRate);
  const samples=buffer.getChannelData(0);
  for(let i=0;i<samples.length;i++)samples[i]=Math.random()*2-1;
  return buffer;
}

function call(ctx,destination,now){
  const pan=ctx.createStereoPanner();
  pan.pan.value=Math.random()*1.4-.7;
  pan.connect(destination);
  const pitch=1750+Math.random()*1350;
  const count=2+Math.floor(Math.random()*3);
  let start=now+.025;
  for(let i=0;i<count;i++){
    const chirp=ctx.createOscillator(),amp=ctx.createGain();
    const f=pitch*(.87+.22*Math.random()),length=.08+.105*Math.random();
    const volume=.011+.012*Math.random();
    chirp.frequency.setValueAtTime(f*.87,start);
    chirp.frequency.exponentialRampToValueAtTime(f*1.17,start+.3*length);
    chirp.frequency.exponentialRampToValueAtTime(f*(.72+.35*Math.random()),start+length);
    amp.gain.setValueAtTime(0,start);
    amp.gain.linearRampToValueAtTime(volume,start+.018);
    amp.gain.exponentialRampToValueAtTime(.00005,start+length);
    chirp.connect(amp).connect(pan);
    if(i===count-1)chirp.onended=()=>pan.disconnect();
    chirp.start(start);
    chirp.stop(start+length);
    start+=length+.038+.105*Math.random();
  }
}

// The pilot hears the same instantaneous wind as the HUD, including gusts.
export function windMix(speed) {
  if (!(speed >= 4)) return 0;
  const u = Math.min(1, (speed - 4) / 5);
  return .14 + .26 * u * u * (3 - 2 * u);
}

// Levels tuned by ear-weighted measurement against the motor: tools/gust-sound.mjs.
const GUST_RUSH=1.1,GUST_HISS=.5;

// A gust is an extra rush above the steady bed. It follows the rise over the
// selected wind, and keeps the rule that nothing is heard below 4 m/s.
export function gustMix(wind){
  const speed=wind.speedMps+wind.gustMps;
  if(!(speed>=4&&wind.gustMps>.6))return 0;
  const u=Math.min(1,(wind.gustMps-.6)/4);
  return u**.8*Math.min(1,.35+(speed-4)*.25);
}

export class FieldAmbience {
  constructor(ctx,destination,buffer){
    this.ctx=ctx;
    this.bed=ctx.createGain();
    this.bed.gain.value=0;
    this.bed.connect(destination);
    this.birds=ctx.createGain();
    this.birds.connect(this.bed);
    this.wind=ctx.createGain();
    this.wind.gain.value=0;
    this.wind.connect(this.bed);
    this.windTarget=0;
    // Outside the bed: a motor ducks the calm background, not a passing gust.
    this.gust=ctx.createGain();
    this.gust.gain.value=0;
    this.gustPan=ctx.createStereoPanner();
    this.gust.connect(this.gustPan).connect(destination);
    this.gustTarget=0;
    this.rush=noiseBand(ctx,this.gust,buffer,300,.6,3.7);
    this.hiss=noiseBand(ctx,this.gust,buffer,900,.9,5.1);
    this.next=ctx.currentTime+2.5;
    this.bands=[-.62,.62].map((side,i)=>{
      const pan=ctx.createStereoPanner();
      pan.pan.value=side;
      pan.connect(this.wind);
      return {low:noiseBand(ctx,pan,buffer,270,.8,i*2.4),
        leaves:noiseBand(ctx,pan,buffer,1650,.95,1.2+i*2.6)};
    });
  }
  update(t,wind,hour,volume,engine,right){
    const speed=Math.max(0,wind.speedMps+wind.gustMps);
    const breeze=Math.min(1,speed/9);
    const target=windMix(speed);
    if(target!==this.windTarget){
      const gain=this.wind.gain;
      // A short release reaches digital silence without a click on gust edges.
      const current=gain.value;
      gain.cancelScheduledValues(t);
      gain.setValueAtTime(current,t);
      if(target===0)gain.linearRampToValueAtTime(0,t+.018);
      else gain.setTargetAtTime(target,t,.12);
      this.windTarget=target;
    }
    this.blow(t,wind,speed,volume,engine,right);
    const daylight=hour>=6&&hour<19;
    const duck=1/(1+4*engine);
    this.bed.gain.setTargetAtTime(volume*duck,t,.19);
    this.birds.gain.setTargetAtTime(daylight?(1-.75*breeze)*duck:0,t,.18);
    this.bands.forEach(({low,leaves},i)=>{
      const rustle=.83+.12*Math.sin(.97*t+2*i)+.05*Math.sin(2.3*t+i);
      low.level.setTargetAtTime((.038+.114*breeze)*rustle,t,.24);
      low.center.setTargetAtTime(195+195*breeze,t,.32);
      leaves.level.setTargetAtTime((.006+.032*breeze)*rustle,t,.21);
    });
    if(t>=this.next){
      if(daylight&&volume>0&&engine<.11)call(this.ctx,this.birds,t);
      this.next=t+9+Math.random()*19;
    }
  }
  blow(t,wind,speed,volume,engine,right){
    const mix=gustMix(wind),gain=this.gust.gain;
    if(!mix){
      if(!this.gustTarget)return;
      // Reach digital silence; faster once the air is below the audible limit.
      const current=gain.value;
      gain.cancelScheduledValues(t);
      gain.setValueAtTime(current,t);
      gain.linearRampToValueAtTime(0,t+(speed<4?.018:.3));
      this.gustTarget=0;
      return;
    }
    // Uneven buffeting, a quick onset and a slower tail. Brighter when stronger.
    const buffet=.86+.14*Math.sin(7.3*t)*Math.sin(3.1*t+1);
    const target=mix*buffet*volume/(1+.6*engine);
    gain.cancelScheduledValues(t);
    gain.setTargetAtTime(target,t,target>this.gustTarget?.07:.22);
    this.gustTarget=target;
    this.rush.level.setTargetAtTime(GUST_RUSH,t,.03);
    this.hiss.level.setTargetAtTime(GUST_HISS*mix,t,.08);
    this.rush.center.setTargetAtTime(240+260*mix,t,.12);
    this.hiss.center.setTargetAtTime(650+950*mix,t,.12);
    // Heard from the side it blows from.
    const from=(wind.directionDeg??0)*Math.PI/180;
    const side=right?Math.sin(from)*right.x-Math.cos(from)*right.z:0;
    this.gustPan.pan.setTargetAtTime(.55*side,t,.12);
  }
}
