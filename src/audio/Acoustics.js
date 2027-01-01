// Acoustic tuning is provisional. World units are metres and seconds.
// LOS listens at the fixed pilot; other flight views use their moving camera.
const c = 343;
const clamp = (x,lo,hi)=>Math.max(lo,Math.min(hi,x));
export const profiles = {
  // Harmonic orders relative to the shaft. Two blades and a 14-pole outrunner.
  prop: { rated:10000, tones:[[1,.045],[2,.235],[4,.10],[6,.052],[7,.028],[8,.024],[14,.015]],
    wash:.42, center:1100, bandwidth:.72, mix:.45 },
  // Placeholder for a future 12-blade electric ducted fan. Requires actual fan RPM.
  edf: { rated:36000, tones:[[1,.048],[2,.024],[6,.016],[12,.048],[24,.009]],
    wash:.82, center:2450, bandwidth:.54, mix:1 }
};

export function sourceAtPilot(flight,station,right,profile,listenerVelocity={x:0,y:0,z:0}){
  const {position:p,velocity:v}=flight;
  const x=p.x-station.x,y=p.y-station.y,z=p.z-station.z;
  const distance=Math.hypot(x,y,z),r=Math.max(.1,distance);
  const radial=clamp((x*(v.x-listenerVelocity.x)+y*(v.y-listenerVelocity.y)+z*(v.z-listenerVelocity.z))/r,-120,120);
  const rpm=flight.crashed?0:flight.rpm;
  const speed=clamp(rpm/profile.rated,0,1.15);
  const load=clamp(flight.power.throttle,0,1);
  // A soft near field prevents a gain spike at the pilot's feet.
  const attenuation=1/Math.hypot(1,distance/10);
  return {
    travel:distance/c,
    hz:rpm/60*c/(c+radial),
    gain:attenuation*speed*(.36+.64*load),
    cutoff:540+(4200+9700*speed)/(1+distance*.027),
    pan:.84*(x*right.x+z*right.z)/r,
    whoosh:flight.crashed?0:attenuation*.22*clamp(((flight.airspeed??0)-13)/38,0,1)**1.7*(.65+.35*clamp(Math.abs(flight.gForce??1)/4,0,1)),
    whooshHz:850*c/(c+radial),
    wash:profile.wash*(.28+.72*load),
    center:profile.center*(.35+.65*speed)*c/(c+radial)
  };
}

// Delay control signals, not the audio waveform. Doppler is already in hz.
// Interpolate between wavefronts arriving at irregular render intervals.
export class SoundPath {
  frames=[];
  reset(){this.frames.length=0;}
  receive(time,source){
    const q=this.frames;
    source.arrival=time+source.travel;
    q.push(source);
    while(q.length>1&&q[1].arrival<=time)q.shift();
    const [a,b]=q;
    if(a.arrival>time)return null;
    if(!b)return a;
    const t=(time-a.arrival)/(b.arrival-a.arrival);
    const mix=k=>a[k]+t*(b[k]-a[k]);
    return {hz:mix('hz'),gain:mix('gain'),cutoff:mix('cutoff'),pan:mix('pan'),
      wash:mix('wash'),center:mix('center'),whoosh:mix('whoosh'),whooshHz:mix('whooshHz')};
  }
}
