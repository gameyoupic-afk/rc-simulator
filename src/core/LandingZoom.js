// How far the camera has moved in for a landing, 0 to 1. It only reads the
// flight state, so live flight and replay behave alike and physics is untouched.
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const ease=(x,a,b)=>{const t=clamp((x-a)/(b-a),0,1);return t*t*(3-2*t);};

export const LANDING_ZOOM={
  pilot:1.25,chase:1.15,    // magnification at full close-up
  high:12,low:3,            // m above ground: starts, complete
  arm:3.5,                  // m: only an aircraft that has flown can land
  rest:1.5,                 // m/s: the roll-out is over
  rate:2.2                  // 1/s, critically damped: about 2 s in or out
};

export class LandingZoom {
  constructor(){this.time=NaN;this.reset();}
  reset(){this.amount=this.rate=this.climb=0;this.armed=false;}
  target(f){
    const z=LANDING_ZOOM,height=f.agl-(f.gearHeight??0),vy=f.velocity.y;
    if(f.crashed)this.armed=false;
    else if(f.grounded){if(f.velocity.length()<z.rest)this.armed=false;}
    else if(height>z.arm)this.armed=true;
    if(!this.armed)return 0;
    // Hold the framing from touchdown through the roll-out.
    if(f.grounded)return 1;
    const q=f.quaternion,upright=1-2*(q.x*q.x+q.z*q.z);
    let near=(1-ease(height,z.low,z.high))*(1-ease(this.climb,.6,2))*ease(upright,.3,.7)*(f.gearExtension??1);
    // Fixed gear gives no signal, so the approach speed has to: fast low
    // passes keep the normal view.
    const stall=f.performanceTargets?.stallCleanMps;
    if(!f.gear?.retractable&&stall)near*=1-ease(f.airspeed/stall,2,2.7);
    return near;
  }
  update(f,dt){
    if(!(f.agl>=-1e3))return this.amount;
    // A restart, another aircraft or a replay seek is not one continuous flight.
    if(!(Math.abs(f.time-this.time)<1)){this.reset();this.armed=!f.grounded&&f.velocity.y<-.3;}
    this.time=f.time;
    if(!(dt>0))return this.amount;
    // A gust or a small balloon in the flare is not a go-around.
    this.climb+=(f.velocity.y-this.climb)*(1-Math.exp(-dt/.6));
    const goal=this.target(f);
    // Exact critically damped step: no jump in speed, same at any frame rate.
    const k=LANDING_ZOOM.rate,x=this.amount-goal,c=this.rate+k*x,e=Math.exp(-k*dt);
    this.amount=clamp(goal+(x+c*dt)*e,0,1);
    this.rate=(c-k*(x+c*dt))*e;
    return this.amount;
  }
}
