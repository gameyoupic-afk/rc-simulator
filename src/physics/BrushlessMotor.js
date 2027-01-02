const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const ZERO_THRUST=1,ZERO_TORQUE=1.1,MAX_ADVANCE=4;

// Normalised fixed-pitch propeller curves against advance (flight speed over
// geometric pitch speed). One at rest. Past the zero crossing the blades are
// driven by the air: shallow negative branches, estimates without bench data.
export const thrustShape=a=>a<=ZERO_THRUST?1-Math.max(0,a)**2.8:-.5*(a-ZERO_THRUST);
export const torqueShape=a=>a<=ZERO_TORQUE?1-(Math.max(0,a)/ZERO_TORQUE)**2.8:-.3*(a-ZERO_TORQUE);

// Motor and propeller share one shaft. Supply voltage, KV, resistance and blade
// load settle the speed; nothing selects between "driven" and "windmilling".
export class BrushlessMotor {
  constructor({kv,ratedRPM,ratedCurrent,ratedVoltage,staticThrust,inertia,pitch,noLoadCurrent=1.5,burstCurrent}){
    this.ke=60/(2*Math.PI*kv);                 // V·s/rad, equal to N·m/A
    this.rated=ratedRPM*Math.PI/30;this.inertia=inertia;this.pitch=pitch;
    // Winding resistance follows from the rated operating point.
    this.resistance=(ratedVoltage-this.ke*this.rated)/ratedCurrent;
    if(!(this.resistance>0))throw Error('Inconsistent motor rating');
    this.burst=burstCurrent;
    this.friction=this.ke*noLoadCurrent;
    this.kq=(this.ke*ratedCurrent-this.friction)/this.rated**2;
    this.kt=staticThrust/this.rated**2;
    this.reset();
  }
  reset(){this.omega=0;this.current=0;this.motorTorque=0;}
  // Beyond MAX_ADVANCE the air, not the shaft, sets the blade dynamic pressure,
  // so a stopped propeller still receives a starting torque.
  blade(speed){
    const windy=2*Math.PI*speed/(this.pitch*MAX_ADVANCE),w=Math.max(this.omega,windy,1e-6);
    return {square:w*w,advance:Math.min(MAX_ADVANCE,2*Math.PI*speed/(this.pitch*w))};
  }
  // Free-wheeling drag at the usual advance, for comparison with stopped blades.
  windmillDrag(speed){const w=2*Math.PI*speed/(this.pitch*1.2);return -thrustShape(1.2)*this.kt*w*w;}
  drag(){return this.friction*(.35+.65*this.omega/this.rated)*Math.tanh(this.omega/8);}
  // duty: ESC duty 0..1, ocv/internal: pack source, limit: battery current cap
  // brake: the ESC shorts the windings. reversed: the rotor turns the other way.
  step(dt,duty,ocv,internal,limit,speed,brake=false,reversed=false){
    const n=Math.max(1,Math.ceil(dt*960-1e-9)),h=dt/n;let torque=0,pack=0;
    for(let i=0;i<n;i++){
      // ESC without active braking: it never draws power out of the shaft.
      let amps=Math.max(0,(duty*ocv-this.ke*this.omega)/(this.resistance+duty*duty*internal));
      amps=Math.min(amps,this.burst);
      // The ESC converts voltage: at low speed motor current exceeds pack current.
      const emf=this.ke*this.omega,power=Math.max(0,limit*(ocv-limit*internal));
      amps=Math.min(amps,(Math.sqrt(emf*emf+4*this.resistance*power)-emf)/(2*this.resistance));
      const used=amps*(emf+amps*this.resistance);
      torque+=this.ke*amps/n;pack+=(ocv-Math.sqrt(Math.max(0,ocv*ocv-4*internal*used)))/(2*internal)/n;
      if(brake){torque-=this.ke*this.ke*this.omega/this.resistance/n;amps-=this.ke*this.omega/this.resistance;}
      // Backwards the blades work stalled and always cost torque.
      const {square,advance}=this.blade(speed),load=(reversed?this.kq*this.omega**2:this.kq*square*torqueShape(advance))+this.drag();
      this.omega=Math.max(0,this.omega+h*(this.ke*amps-load)/this.inertia);
    }
    this.motorTorque=torque;this.current=pack;
    return this;
  }
  // Torque that the blades pass to the air, without rotor spin-up or bearings.
  airTorque(speed){const {square,advance}=this.blade(speed);return this.kq*square*torqueShape(advance);}
  thrust(speed){const {square,advance}=this.blade(speed);return this.kt*square*thrustShape(advance);}
}
