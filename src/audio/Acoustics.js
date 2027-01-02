// Acoustic tuning is provisional. World units are metres and seconds.
// LOS listens at the fixed pilot; other flight views use their moving camera.
const c = 343;
const clamp = (x,lo,hi)=>Math.max(lo,Math.min(hi,x));
export const profiles = {
  // Harmonic orders relative to the shaft. Two blades and a 14-pole outrunner.
  prop: { rated:10000, tones:[[1,.045],[2,.235],[4,.10],[6,.052],[7,.028],[14,.015]],
    wash:.42, center:1100, bandwidth:.72, mix:.45, body:0, bodyHz:230, bright:1, air:850 },
  // Mid-size 80 mm, 12-blade electric ducted fan.
  edf: { rated:36000, tones:[[1,.035],[2,.021],[6,.015],[12,.095],[24,.012]],
    wash:.82, center:2450, bandwidth:.54, mix:1, body:.55, bodyHz:1000, bright:1, air:850 }
};

// Size on a saturating scale: 0 is the reference aircraft, -1 tiny, +1 giant.
// Saturation keeps ordinary park flyers and 1.4 m warbirds clearly apart.
const PROP_M=.3048,SPAN_M=1.219,FAN_M=.08;
export const sizeWeight=ratio=>Math.tanh(2.2*Math.log2(ratio));

// Derive a voice from the aircraft data, so new aircraft need no hand tuning.
// Pitch is never altered: it stays the true shaft speed times the blade count,
// because pilots judge power by ear. Size sets the timbre around that pitch.
// Small: strong upper harmonics, motor whine, high wash. Large: shaft-rate
// growl, low rumble, quickly fading harmonics. Amounts are tuned, not measured.
export function aircraftVoice(type,config,ratedRPM){
  const base=profiles[type],p=config?.aircraft_physics;
  if(!p)return {...base,weight:0};
  const fan=type==='edf',d=p.propulsion;
  const w=sizeWeight(fan?d.fan_diameter_m/FAN_M:
    Math.sqrt(d.prop_diameter_m/PROP_M*p.geometry.wingspan_m/SPAN_M));
  const blades=(fan?d.fan_blades:d.prop_blades)??(fan?12:2),heavy=Math.max(0,w)**.7;
  const tilt=octaves=>2**(octaves*w),levels=new Map();
  const add=(order,level)=>levels.set(order,(levels.get(order)??0)+level);
  if(fan){
    add(1,.035*tilt(1.4));add(2,.021*tilt(1.2));add(6,.015);
    add(blades,.095*tilt(-.7));add(2*blades,.012*tilt(-1.2));
  }else{
    add(1,.045*tilt(1.6));
    // Blade-to-blade differences of a large propeller beat at the shaft rate.
    if(heavy){add(2,.42*heavy);add(3,.24*heavy);}
    const pass=.235*(1-.5*heavy);
    [1,.1/.235,.052/.235].forEach((level,i)=>add(blades*(i+1),pass*level*tilt(-1.1*i)));
    if(w<0)add(blades*4,-.05*w);
    add(7,.028*tilt(-1.6));add(14,.015*tilt(-2));
  }
  return {...base,weight:w,mix:base.mix*tilt(fan?.2:.6),rated:ratedRPM??base.rated,tones:[...levels],
    wash:base.wash*tilt(.25),center:base.center*tilt(-1.1),
    body:fan?base.body*tilt(1.2):2.6*heavy,
    // A duct resonates at a pitch set by its size, whatever the fan speed.
    bodyHz:fan?base.bodyHz*FAN_M/d.fan_diameter_m:base.bodyHz*tilt(-.6),
    bright:tilt(-.9),air:base.air*tilt(-.6)};
}

export function sourceAtPilot(flight,station,right,profile,listenerVelocity={x:0,y:0,z:0}){
  const {position:p,velocity:v}=flight;
  const x=p.x-station.x,y=p.y-station.y,z=p.z-station.z;
  const distance=Math.hypot(x,y,z),r=Math.max(.1,distance);
  const radial=clamp((x*(v.x-listenerVelocity.x)+y*(v.y-listenerVelocity.y)+z*(v.z-listenerVelocity.z))/r,-120,120);
  const rpm=flight.crashed?0:flight.rpm;
  const speed=clamp(rpm/profile.rated,0,1.15);
  const load=clamp(flight.power.throttle,0,1);
  // Blades that work backwards are stalled: rougher, lower and clearly louder than
  // full power forward (amount by ear, estimate). Swells with the motor.
  const back=(flight.thrustN??0)<-.3?clamp((load-.2)/.5,0,1):0;
  // A soft near field prevents a gain spike at the pilot's feet.
  const attenuation=1/Math.hypot(1,distance/10);
  return {
    travel:distance/c,
    hz:rpm/60*c/(c+radial),
    gain:attenuation*speed*(.36+.64*load)*(1+.5*back),
    cutoff:540+(4200+9700*speed)*profile.bright/(1+distance*.027),
    pan:.84*(x*right.x+z*right.z)/r,
    whoosh:flight.crashed?0:attenuation*.22*clamp(((flight.airspeed??0)-13)/38,0,1)**1.7*(.65+.35*clamp(Math.abs(flight.gForce??1)/4,0,1)),
    whooshHz:profile.air*c/(c+radial),
    wash:profile.wash*(.28+.72*load)*(1+.8*back),
    body:profile.body*(.28+.72*load),
    bodyHz:profile.bodyHz*c/(c+radial),
    center:profile.center*(.35+.65*speed)*(1-.25*back)*c/(c+radial)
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
      wash:mix('wash'),body:mix('body'),bodyHz:mix('bodyHz'),center:mix('center'),whoosh:mix('whoosh'),whooshHz:mix('whooshHz')};
  }
}
