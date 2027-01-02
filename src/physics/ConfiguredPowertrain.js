import {BrushlessMotor,torqueShape} from './BrushlessMotor.js';
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
export class ConfiguredPowertrain {
  constructor(config) {
    this.p=config.aircraft_physics.propulsion;
    this.a=config.aircraft_physics.propulsion_advanced;
    this.reference=config.performance_reference;
    this.isEDF=this.p.type==='EDF';
    this.kv=Number(this.p.motor_spec.match(/(\d+)\s*KV/i)?.[1]);
    this.diameter=this.isEDF?this.p.fan_diameter_m:this.p.prop_diameter_m;
    this.blades=this.isEDF?this.p.fan_blades:this.p.prop_blades;
    this.diskArea=Math.PI*(this.diameter/2)**2;
    const {p,a}=this;
    if(a.motor_model==='brushless')this.shaft=new BrushlessMotor({kv:this.kv,ratedRPM:p.pitch_speed_m_s/p.prop_pitch_m*60,
      ratedCurrent:p.max_continuous_current_a,ratedVoltage:p.battery_nominal_voltage_v+.5*p.battery_cells_s-
        p.max_continuous_current_a*a.battery_internal_res_ohm,
      staticThrust:p.static_thrust_n,inertia:a.prop_inertia_kg_m2,pitch:p.prop_pitch_m,burstCurrent:1.5*p.esc_amps});
    this.reset();
  }
  reset(){this.phase=0;this.windRPM=0;this.spool=0;this.usedAh=0;this.burst=0;this.elapsed=0;this.rpm=0;this.prevRpm=0;this.shaft?.reset();}
  update(throttle,forward=0,dt=0,density=1.225) {
    const p=this.p,a=this.a;
    this.elapsed+=dt;
    const soc=clamp(1-this.usedAh/(p.battery_capacity_mah/1000),0,1);
    // Soft pack cutoff: limit demanded current to what is available under load.
    const ocv=p.battery_nominal_voltage_v+p.battery_cells_s*(0.5*soc-0.27*(1-soc)**3);
    const available=p.battery_cutoff_v?Math.max(0,(ocv-p.battery_cutoff_v)/a.battery_internal_res_ohm):Infinity;
    const limit=Math.min(p.esc_amps,p.peak_current_a,available,(p.battery_c_rating??Infinity)*p.battery_capacity_mah/1000);
    if(this.shaft)return this.runShaft(soc>0?clamp(throttle,0,1):0,Math.max(0,forward),dt,density,ocv,limit);
    const target=soc>0?clamp(throttle,0,Math.min(1,(limit/p.max_continuous_current_a)**(1/2.7))):0;
    this.spool+=(target-this.spool)*(-Math.expm1(-dt/p.spool_time_constant_tau_s));
    // Brief spin-up current, limited by both pack/motor and ESC. The reference
    // endurance is a comparator, not an artificial battery clock.
    const lag=Math.max(0,target-this.spool);
    const current=soc>0?clamp(p.max_continuous_current_a*this.spool**2.7+
      p.peak_current_a*lag,0,limit):0;
    this.usedAh+=current*dt/3600;
    const voltage=Math.max(0,ocv-current*a.battery_internal_res_ohm);
    // Calibrate the supplied static thrust to a fresh, loaded pack at
    // continuous rated current rather than silently exceeding the reference.
    const referenceLoaded=p.battery_nominal_voltage_v+.5*p.battery_cells_s-
      p.max_continuous_current_a*a.battery_internal_res_ohm;
    const vRatio=clamp(voltage/referenceLoaded,0,1.15);
    const speed=Math.max(0,forward);
    const rpmNom=this.isEDF?this.kv*p.battery_nominal_voltage_v*.76:
      Math.min(this.kv*p.battery_nominal_voltage_v,p.pitch_speed_m_s/p.prop_pitch_m*60);
    // Air-driven windmilling is not motor power. Blade pitch sets axial advance.
    const advance=this.isEDF?0:speed/p.pitch_speed_m_s;
    const driven=rpmNom*this.spool*vRatio*(1+(a.unloading_gain??0)*clamp(advance,0,1));
    const free=rpmNom*advance*(a.windmill_ratio??0);
    this.windRPM+=(free-this.windRPM)*(-Math.expm1(-dt/(3*p.spool_time_constant_tau_s)));
    this.rpm=Math.max(driven,this.windRPM);
    this.phase=(this.phase+(this.prevRpm+this.rpm)*Math.PI/60*dt)%(2*Math.PI);
    const rotorAccel=dt>0?(this.rpm-(this.prevRpm??0))*Math.PI/30/dt:0;
    this.prevRpm=this.rpm;
    const dynamic=this.isEDF?clamp(1-p.dynamic_thrust_decay_factor*(speed/p.efflux_velocity_m_s),0,1):
      clamp(1-(speed/Math.max(.1,p.prop_pitch_m*this.rpm/60))**2.8,0,1);
    const thrust=p.static_thrust_n*this.spool**2*vRatio**2*dynamic*density/1.225;
    const ramDrag=.5*density*this.diskArea*a.ram_drag_coeff*speed**2;
    const direction=a.rotation_dir_from_pilot==='CW'?-1:a.rotation_dir_from_pilot==='CCW'?1:0;
    const shaftTorque=(voltage*current*.82/Math.max(45,this.rpm*Math.PI/30)+
      a.prop_inertia_kg_m2*rotorAccel*(driven>=this.windRPM?1:0))*direction*a.torque_roll_gain*
      // Blade drag, and so its reaction, fades as the propeller unloads with speed.
      (this.isEDF?1:Math.max(0,torqueShape(speed/Math.max(.1,p.prop_pitch_m*this.rpm/60))));
    return {phase:this.phase,throttle:this.spool,rpm:this.rpm,thrustN:thrust,ramDragN:ramDrag,voltageV:voltage,currentA:current,
      capacityUsed:clamp(this.usedAh/(p.battery_capacity_mah/1000),0,1),rotorMomentum:direction*a.prop_inertia_kg_m2*this.rpm*Math.PI/30,
      reactionTorque:shaftTorque,remainingAh:Math.max(0,p.battery_capacity_mah/1000-this.usedAh),
      ratedEnduranceS:this.reference.flight_time_s,expectedAvgCurrentA:(p.battery_capacity_mah/1000)*3600/this.reference.flight_time_s,
      estimatedRemainingS:current>1?Math.max(0,p.battery_capacity_mah/1000-this.usedAh)*3600/current:Infinity,motorKv:this.kv, ratedRPM:rpmNom,blades:this.blades};
  }
  // Torque balance for propeller aircraft with a full motor description.
  runShaft(duty,speed,dt,density,ocv,limit){
    const p=this.p,a=this.a,m=this.shaft,before=m.omega;
    // ESC input smoothing only; rotor lag comes from its inertia.
    this.spool+=(duty-this.spool)*(-Math.expm1(-dt/.02));
    if(dt>0)m.step(dt,this.spool,ocv,a.battery_internal_res_ohm,limit,speed);
    const current=m.current,capacity=p.battery_capacity_mah/1000,voltage=Math.max(0,ocv-current*a.battery_internal_res_ohm);
    this.usedAh+=current*dt/3600;
    this.rpm=m.omega*30/Math.PI;
    this.phase=(this.phase+(before+m.omega)*.5*dt)%(2*Math.PI);
    const direction=a.rotation_dir_from_pilot==='CW'?-1:1;
    return {phase:this.phase,throttle:this.spool,rpm:this.rpm,thrustN:m.thrust(speed)*density/1.225,ramDragN:0,voltageV:voltage,currentA:current,
      capacityUsed:clamp(this.usedAh/capacity,0,1),rotorMomentum:direction*a.prop_inertia_kg_m2*m.omega,
      // The stator feels exactly the torque that drives the shaft.
      airTorque:m.airTorque(speed),reactionTorque:m.motorTorque*direction*a.torque_roll_gain,remainingAh:Math.max(0,capacity-this.usedAh),
      ratedEnduranceS:this.reference.flight_time_s,expectedAvgCurrentA:capacity*3600/this.reference.flight_time_s,
      estimatedRemainingS:current>1?Math.max(0,capacity-this.usedAh)*3600/current:Infinity,motorKv:this.kv,
      ratedRPM:m.rated*30/Math.PI,blades:this.blades};
  }
}
