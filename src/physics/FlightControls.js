import {Euler} from 'three';
const rad=Math.PI/180,clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const axes={roll:'aileron',pitch:'elevator',yaw:'rudder'};
export const surfaceGeometry=g=>({
  roll:{area:g.wing_area_m2*.115,chord:g.mac_m},
  pitch:{area:g.horizontal_stabilizer.area_m2*.39,chord:(g.horizontal_stabilizer.root_chord_m+g.horizontal_stabilizer.tip_chord_m)*.5},
  yaw:{area:g.vertical_stabilizer.area_m2*.43,chord:(g.vertical_stabilizer.root_chord_m+g.vertical_stabilizer.tip_chord_m)*.5},
  flap:{area:g.wing_area_m2*.18,chord:g.mac_m}
});
export function servoLimit(q,area,chord,coeff,torque,maxAngle) {
  // C_h = coeff * sin(deflection). Static torque equilibrium, not an
  // instantaneous hard clipping of the aircraft attitude.
  const ratio=torque/Math.max(1e-9,q*area*chord*coeff);
  return Math.min(maxAngle,Math.asin(Math.min(1,ratio)));
}
export class FlightControls {
  constructor(config){this.c=config.aircraft_physics.control_dynamics;this.tx=config.default_tx_profile;
    this.geo=surfaceGeometry(config.aircraft_physics.geometry);this.euler=new Euler(0,0,0,'YXZ');this.reset();}
  reset(){
    this.actual={roll:0,pitch:0,yaw:0,flap:0};this.integral={roll:0,pitch:0,yaw:0};this.prev={roll:0,pitch:0,yaw:0};
    this.mode=this.tx.gyro_default_mode;this.high=false;this.flap=0;this.lastMode=this.mode;this.blowback={};
  }
  update(cmd,q,quaternion,w,dt){
    this.mode=clamp(Math.round(cmd.gyro??this.mode),0,2);
    this.high=cmd.highRate??this.high;
    this.flap=clamp(Math.round(cmd.flap??this.flap),0,2);
    if(this.mode!==this.lastMode){for(const k in axes)this.integral[k]=this.prev[k]=0;this.lastMode=this.mode;}
    const angles=this.euler.setFromQuaternion(quaternion,'YXZ');
    const rates={pitch:w.x,yaw:-w.y,roll:-w.z};
    const attitude={pitch:angles.x,roll:-angles.z};
    const limits={pitch:35*rad,roll:55*rad};
    const throws=this.c.max_throw_deg;
    const demand={};
    for(const [k,name] of Object.entries(axes)){
      const raw=clamp(cmd[k]??0,-1,1),expo=this.tx.expo[name];
      let input=(raw*(1-expo)+raw**3*expo)*(this.high?this.tx.dual_rate_high[name]:this.tx.dual_rate_low[name]);
      if(this.mode===1&&this.c.gyro_system==='FMS_Reflex_V2'){
        // Optimized is rate damping only. Never integrate attitude or hold level.
        input=clamp(input-this.c.gyro_pid_gains[k].d*rates[k],-1,1);
      }else if(this.mode){
        const desired=this.mode===2&&k!=='yaw'?clamp((input*limits[k]-attitude[k])*3,-3,3):input*3.6;
        const error=desired-rates[k],g=this.c.gyro_pid_gains[k];
        this.integral[k]=clamp(this.integral[k]+error*dt,-1,1);
        const derivative=clamp((error-this.prev[k])/dt,-15,15);this.prev[k]=error;
        const correction=clamp(g.p*error+g.i*this.integral[k]+g.d*derivative,-.65,.65);
        input=this.mode===2&&k!=='yaw'?clamp(correction,-1,1):clamp(input+correction,-1,1);
      }
      demand[k]=input*throws[name]*rad;
    }
    // Chosen angles stay within the aircraft's own travel.
    const flaps=this.tx.flap;
    demand.flap=[0,flaps?.mid??throws.flap_takeoff,flaps?.full??throws.flap_landing][this.flap]*rad;

    const max={roll:throws.aileron*rad,pitch:throws.elevator*rad,yaw:throws.rudder*rad,flap:throws.flap_landing*rad};
    for(const key of ['flap','roll','pitch','yaw']){
      if(key==='pitch'){
        const mix=this.tx.flap_elevator_mix_deg,t=throws.flap_takeoff,l=throws.flap_landing;
        const angle=this.actual.flap/rad;
        // Follow actual servo travel for staged flaps, including hinge limits.
        if(t)demand.pitch+=rad*(angle<=t?mix.takeoff*angle/t:mix.takeoff+(mix.landing-mix.takeoff)*(angle-t)/(l-t));
      }
      const {area,chord}=this.geo[key];
      const limit=servoLimit(typeof q==='number'?q:q[key],area,chord,this.c.hinge_moment_coeff,this.c.servo_torque_nm,max[key]);
      this.blowback[key]=max[key]>0?limit/max[key]:1;
      const wanted=clamp(demand[key],-limit,limit);
      let speed=this.c.servo_speed_deg_per_sec*rad*dt;
      const stage=key==='flap'&&(flaps?.seconds??this.c.flap_stage_s);
      if(stage){
        // Every stage takes the same time, whatever its angle.
        const mid=(flaps?.mid??throws.flap_takeoff)*rad,full=(flaps?.full??throws.flap_landing)*rad,now=this.actual.flap;
        const step=(wanted>now?now<mid-1e-9:now<=mid+1e-9)?mid:full-mid;
        speed=Math.min(speed,(step<rad?Math.max(full,rad):step)/stage*dt);
      }
      this.actual[key]+=clamp(wanted-this.actual[key],-speed,speed);
    }
    return this.actual;
  }
}
