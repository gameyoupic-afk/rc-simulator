// How far the camera has moved in for takeoff or landing, 0 to 1. It only reads
// the flight state, so live flight and replay behave alike and physics is untouched.
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const ease=(x,a,b)=>{const t=clamp((x-a)/(b-a),0,1);return t*t*(3-2*t);};

export const LANDING_ZOOM={
  pilot:1.25,chase:1.15,    // magnification on the ground before a landing
  span:11,narrow:18,wide:36,// m, deg, deg: pilot view height at a landing aircraft, limits
  chaseLand:1.5,            // magnification of the chase view for a landing
  run:32,                   // deg: widest pilot view during the takeoff run
  high:15,low:6,            // m above ground: starts, complete
  liftoff:1,away:6,         // m: a takeoff starts letting go, has let go
  arm:3.5,sink:-.5,         // m, m/s: a takeoff that comes down again is landing
  rest:1.5,                 // m/s: the roll-out is over, the next takeoff begins
  rate:2.2                  // 1/s, critically damped: about 2 s in or out
};

// Exact critically damped step: no jump in speed, same at any frame rate.
class Glide {
  constructor(){this.reset();}
  reset(){this.value=this.rate=0;}
  update(goal,dt){
    const k=LANDING_ZOOM.rate,x=this.value-goal,c=this.rate+k*x,e=Math.exp(-k*dt);
    this.value=clamp(goal+(x+c*dt)*e,0,1);
    this.rate=(c-k*(x+c*dt))*e;
  }
}

// amount: the close-up. run: how firmly the pilot view is kept from widening
// while the aircraft rolls away on its takeoff run.
export class LandingZoom {
  constructor(){this.time=NaN;this.close=new Glide();this.final=new Glide();this.hold=new Glide();this.reset();}
  get amount(){return this.close.value;}
  get run(){return this.hold.value;}
  // How far the landing view has taken over.
  get land(){return this.final.value;}
  reset(){this.close.reset();this.final.reset();this.hold.reset();this.climb=0;this.armed=this.landed=false;}
  target(f){
    const z=LANDING_ZOOM,height=f.agl-(f.gearHeight??0);
    if(f.crashed){this.armed=false;return 0;}
    // On the ground the steering needs fine correction: line-up, takeoff run,
    // roll-out and taxi share one framing, so it never pumps between them.
    if(f.grounded){
      if(this.armed)this.landed=true;
      if(f.velocity.length()<z.rest)this.landed=false;
      this.armed=false;return 1;
    }
    if(height>z.high||height>z.arm&&this.climb<z.sink)this.armed=true;
    if(!this.armed)return 1-ease(height,z.liftoff,z.away);
    const q=f.quaternion,upright=1-2*(q.x*q.x+q.z*q.z);
    let near=(1-ease(height,z.low,z.high))*(1-ease(this.climb,.6,2))*ease(upright,.3,.7)*(f.gearExtension??1);
    // Fixed gear gives no signal, so the approach speed has to: fast low
    // passes keep the normal view.
    const stall=f.performanceTargets?.stallCleanMps;
    if(!f.gear?.retractable&&stall)near*=1-ease(f.airspeed/stall,2.3,3);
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
    this.close.update(goal,dt);
    const landing=this.armed||this.landed;
    this.hold.update(landing?0:goal,dt);this.final.update(landing?goal:0,dt);
    return this.amount;
  }
}
