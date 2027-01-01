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
    this.reset();
  }
  reset(){this.spool=0;this.usedAh=0;this.burst=0;this.elapsed=0;this.rpm=0;this.prevRpm=0;}
  update(throttle,forward=0,dt=0,density=1.225) {
    const p=this.p,a=this.a;
    this.elapsed+=dt;
    const soc=clamp(1-this.usedAh/(p.battery_capacity_mah/1000),0,1);
    const target=soc>0?clamp(throttle,0,1):0;
    this.spool+=(target-this.spool)*(-Math.expm1(-dt/p.spool_time_constant_tau_s));
    // Brief spin-up current, limited by both pack/motor and ESC. The reference
    // endurance is a comparator, not an artificial battery clock.
    const lag=Math.max(0,target-this.spool);
    const current=soc>0?clamp(p.max_continuous_current_a*this.spool**2.7+
      p.peak_current_a*lag,0,Math.min(p.esc_amps,p.peak_current_a)):0;
    this.usedAh+=current*dt/3600;
    // Linearised LiPo open-circuit curve; no measured SOC curve supplied.
    const ocv=p.battery_nominal_voltage_v+p.battery_cells_s*(0.5*soc-0.27*(1-soc)**3);
    const voltage=Math.max(0,ocv-current*a.battery_internal_res_ohm);
    // Calibrate the supplied static thrust to a fresh, loaded pack at
    // continuous rated current rather than silently exceeding the reference.
    const referenceLoaded=p.battery_nominal_voltage_v+.5*p.battery_cells_s-
      p.max_continuous_current_a*a.battery_internal_res_ohm;
    const vRatio=clamp(voltage/referenceLoaded,0,1.15);
    const speed=Math.max(0,forward);
    const rpmNom=this.isEDF?this.kv*p.battery_nominal_voltage_v*.76:
      Math.min(this.kv*p.battery_nominal_voltage_v,p.pitch_speed_m_s/p.prop_pitch_m*60);
    this.rpm=rpmNom*this.spool*vRatio;
    const rotorAccel=dt>0?(this.rpm-(this.prevRpm??0))*Math.PI/30/dt:0;
    this.prevRpm=this.rpm;
    const dynamic=this.isEDF?clamp(1-p.dynamic_thrust_decay_factor*(speed/p.efflux_velocity_m_s),0,1):
      clamp(1-(speed/Math.max(.1,p.prop_pitch_m*this.rpm/60))**2.8,0,1);
    const thrust=p.static_thrust_n*this.spool**2*vRatio**2*dynamic*density/1.225;
    const ramDrag=.5*density*this.diskArea*a.ram_drag_coeff*speed**2;
    const direction=a.rotation_dir_from_pilot==='CW'?-1:a.rotation_dir_from_pilot==='CCW'?1:0;
    const shaftTorque=(voltage*current*.82/Math.max(45,this.rpm*Math.PI/30)+a.prop_inertia_kg_m2*rotorAccel)*direction*a.torque_roll_gain;
    return {throttle:this.spool,rpm:this.rpm,thrustN:thrust,ramDragN:ramDrag,voltageV:voltage,currentA:current,
      capacityUsed:clamp(this.usedAh/(p.battery_capacity_mah/1000),0,1),rotorMomentum:direction*a.prop_inertia_kg_m2*this.rpm*Math.PI/30,
      reactionTorque:shaftTorque,remainingAh:Math.max(0,p.battery_capacity_mah/1000-this.usedAh),
      ratedEnduranceS:this.reference.flight_time_s,expectedAvgCurrentA:(p.battery_capacity_mah/1000)*3600/this.reference.flight_time_s,
      estimatedRemainingS:current>1?Math.max(0,p.battery_capacity_mah/1000-this.usedAh)*3600/current:Infinity,motorKv:this.kv, ratedRPM:rpmNom,blades:this.blades};
  }
}
