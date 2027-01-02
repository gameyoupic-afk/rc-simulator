import { Quaternion, Vector3 } from 'three';
import { FLIGHT_STEP } from './PhysicsClock.js';
import { ConfiguredPowertrain } from '../physics/ConfiguredPowertrain.js';
import { FlightControls } from '../physics/FlightControls.js';
import {normalizeGround,wheelState,solveWheel,inverseEffectiveMass,steeringVectors,rollingCoefficient,surfaceKind,tireSideForce,holdFade,holdWheel,pavementGrain} from '../physics/GroundContact.js';
import {DamageState,grounds,patch,patchRoughness,climb} from '../physics/Damage.js';
import {WindField} from '../environment/WindField.js';

const G=9.81,RHO=1.225,RAD=Math.PI/180,UP=new Vector3(0,1,0);
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const lerp=(a,b,t)=>a+(b-a)*t;
const v=a=>new Vector3(...a);
const smooth=x=>{x=clamp(x,0,1);return x*x*(3-2*x);};
export function stallState(previous,aoa,limit,hysteresis){
  return previous?Math.abs(aoa)>limit-hysteresis:Math.abs(aoa)>=limit;
}
// Normal force of a fully separated thin surface over the whole +/-180 degrees
// (Hoerner / Viterna-Corrigan). Broadside drag depends on aspect ratio.
export const broadside=aspect=>1.11+.018*aspect;
export function plateNormal(alpha,cn90){
  const s=Math.sin(alpha);return cn90*s/(.56+.44*Math.abs(s));
}
// Small tail surface: linear until its lift limit, then a flat plate. The
// deflected control turns the effective angle; the force stays near-normal.
export function tailPolar(alpha,deflection,slope,maxCl,aspect){
  const effective=alpha+deflection,limit=maxCl/slope;
  const separated=smooth((Math.abs(effective)-limit)/(14*RAD));
  const normal=plateNormal(effective,broadside(aspect));
  return {cl:lerp(clamp(slope*effective,-maxCl,maxCl),normal*Math.cos(alpha),separated),
    drag:separated*Math.max(0,normal*Math.sin(alpha))};
}
// Mean tangential speed in the slipstream at the tail. The air carries away the
// angular momentum that the shaft puts in, Q = mass flow * r * v, through a jet
// that has contracted by then. `survival` is the share left behind the wing.
export function swirlSpeed(torque,thrust,ahead,radius,survival){
  if(!(thrust>0))return 0;
  const area=Math.PI*radius*radius,jet=Math.sqrt(ahead*ahead+2*thrust/(RHO*area)),through=(ahead+jet)/2;
  return survival*Math.max(0,torque)/(RHO*area*through*.75*radius*Math.sqrt(through/jet));
}
// Three.js body +X right, +Y up, -Z forward; position is CG, forces
// assembled in body coordinates. Positive roll/yaw input rotates about -Z/-Y.
export class ConfiguredFlight {
  constructor(config,surfaceQuery){
    this.config=config;this.surfaceQuery=surfaceQuery;
    const p=this.p=config.aircraft_physics;
    const m=p.mass_and_inertia,g=p.geometry,o=p.local_offsets_threejs;
    this.massKg=m.auw_mass_kg;this.massBreakdown={dry:m.dry_mass_kg,battery:m.battery_mass_kg};
    if(Math.abs(this.massKg-m.dry_mass_kg-m.battery_mass_kg)>.005)throw Error('Inconsistent AUW');
    const inertia=m.inertia_tensor_threejs_kg_m2;
    this.inertia=v([inertia.pitch_x,inertia.yaw_y,inertia.roll_z]);
    // model-space CG is authoritative for moments; MAC/root-LE are audit references
    this.cg=v(o.cg_offset_xyz);this.cgReference={rootLE:m.cg_from_wing_root_le_m,macPercent:m.cg_percent_mac};
    this.geometry={wingspanM:g.wingspan_m,wingAreaM2:g.wing_area_m2,meanGeometricChordM:g.mac_m,fuselageLengthM:g.length_m};
    this.ref=config.performance_reference;
    this.performanceTargets={
      maxSpeedMps:this.ref.max_level_speed_m_s,cruiseSpeedMps:this.ref.cruise_speed_m_s,
      stallCleanMps:this.ref.stall_speed_clean_m_s,stallFlapMps:this.ref.stall_speed_flaps_full_m_s,
      predictedCleanStallMps:Math.sqrt(2*this.massKg*G/(RHO*g.wing_area_m2*p.aerodynamics.cl_max_clean)),
      predictedFlapStallMps:Math.sqrt(2*this.massKg*G/(RHO*g.wing_area_m2*p.aerodynamics.cl_max_flaps_full)),
      enduranceS:this.ref.flight_time_s
    };
    this.controls=new FlightControls(config);
    this.motor=new ConfiguredPowertrain(config);
    this.position=new Vector3();this.velocity=new Vector3();this.quaternion=new Quaternion();this.angularVelocity=new Vector3();
    this.force=new Vector3();this.torque=new Vector3();this.air=new Vector3();this.localVelocity=new Vector3();
    this.inverse=new Quaternion();this.axis=new Vector3();this.rotationStep=new Quaternion();
    this.slip=new Vector3();this.along=new Vector3();this.normal=new Vector3();this.tmp=new Vector3();this.load=new Vector3();this.moment=new Vector3();this.wind=new Vector3();
    this.gear=normalizeGround(p.ground_and_damage);
    this.windField=new WindField(surfaceQuery);this.airPoint=new Vector3();this.pointWind=new Vector3();
    this.wheels=Object.entries(o.gear_contact_xyz).map(([name,xyz])=>({name,arm:v(xyz).sub(this.cg),
      radius:this.gear.wheel_radius_m[name.startsWith('main')?0:1],
      steers:this.gear.configuration==='tricycle'?name==='nose_wheel':name==='tail_wheel',compression:0,impulse:0}));
    this.steeringWheel=this.wheels.find(w=>w.steers);
    this.mainArmZ=(this.wheels[0].arm.z+this.wheels[1].arm.z)/2;
    this.gearHeight=this.cg.y;
    this.wingAC=v(o.main_wing_ac_xyz).sub(this.cg);
    this.tailAC=v(o.hstab_ac_xyz).sub(this.cg);
    this.finAC=v(o.vstab_ac_xyz).sub(this.cg);
    this.thrustArm=v(o.thrust_origin_xyz).sub(this.cg);
    this.fuselageAC=v(o.fuselage_ac_xyz??o.cg_offset_xyz).sub(this.cg);
    this.thrustDirection=new Vector3(Math.tan(o.thrust_angle_deg.right*RAD),-Math.tan(o.thrust_angle_deg.down*RAD),-1).normalize();
    const n=Math.max(6,p.aerodynamics_advanced.wing_strip_count_per_side),mw=g.main_wing;
    this.strips=[];
    const semi=g.wingspan_m/2,dx=semi/n,dihedral=mw.dihedral_deg*RAD;
    const rawArea=semi*(mw.root_chord_m+mw.tip_chord_m);
    for(const side of [-1,1])for(let i=0;i<n;i++){
      const t=(i+.5)/n,chord=lerp(mw.root_chord_m,mw.tip_chord_m,t),x=side*semi*t;
      // Supplied wing AC is an area-average anchor; keep centroid at it
      // after accounting for sweep, taper and dihedral.
      const ac=this.wingAC.clone().add(v([x,Math.abs(x)*Math.tan(dihedral),
        Math.abs(x)*Math.tan(mw.le_sweep_deg*RAD)+(chord-mw.root_chord_m)*.25]));
      const span=v([Math.cos(dihedral),side*Math.sin(dihedral),0]);
      const fwd=v([0,0,-1]).applyAxisAngle(span,(mw.incidence_deg+mw.washout_deg*t)*RAD);
      const up=new Vector3().crossVectors(span,fwd).normalize();
      this.strips.push({side,t,chord,area:chord*dx*g.wing_area_m2/rawArea,arm:ac,span,fwd,up,stalled:false,
        localAir:new Vector3(),lift:new Vector3(),aoa:0,cl:0});
    }
    const centroid=new Vector3();
    for(const s of this.strips)centroid.addScaledVector(s.arm,s.area/g.wing_area_m2);
    const offset=this.wingAC.clone().sub(centroid);
    for(const s of this.strips)s.arm.add(offset);
    const h=p.geometry.horizontal_stabilizer,f=p.geometry.vertical_stabilizer;
    this.wingBroadside=p.aerodynamics_advanced.post_stall_cl_max*broadside(g.aspect_ratio);
    this.tailSlope=2*Math.PI/(1+2/(h.span_m**2/h.area_m2))*Math.cos(h.le_sweep_deg*RAD);
    this.finSlope=2*Math.PI/(1+2/(2*f.height_m**2/f.area_m2))*Math.cos(f.le_sweep_deg*RAD);
    this.airframePoints=[
      {part:'left',arm:this.strips.find(s=>s.side===-1&&s.t>1-1/n).arm.clone().setX(-semi)},
      {part:'right',arm:this.strips.at(-1).arm.clone().setX(semi)},
      {part:'nose',arm:v([0,this.cg.y*.69,-g.length_m/2]).sub(this.cg)},
      {part:'tail',arm:v([0,this.cg.y*.76,g.length_m/2]).sub(this.cg)},
      {part:'body',arm:v([0,this.cg.y*.35,0]).sub(this.cg)},
      {part:'canopy',arm:v([0,config.model_asset.glb_bounds_m.height_y,0]).sub(this.cg)}
    ];
    if(o.airframe_contact_xyz)this.airframePoints=Object.entries(o.airframe_contact_xyz).map(([part,xyz])=>({part,arm:v(xyz).sub(this.cg)}));
    // Points on the real skin (tools/contact-points.mjs). Six marker points let
    // a kerb pass through the wing and fuselage between them.
    if(o.airframe_hull)this.airframePoints=o.airframe_hull.map(([part,...xyz])=>({part,arm:v(xyz).sub(this.cg)}));
    if(this.gear.prop_strike_clearance_m>0)this.airframePoints.push({part:'prop',
      arm:this.thrustArm.clone().add(v([0,-(this.motor.diameter/2+this.gear.prop_strike_clearance_m),0]))});
    // No contact point lies further from the centre of gravity than this.
    this.reach=.1+Math.max(...[...this.airframePoints,...this.wheels].map(p=>p.arm.length()+(p.radius??0)));
    this.damage=new DamageState();
    this.tuning={inertia:this.inertia,mass:this.massKg};this.reset();
  }
  reset(position=new Vector3(),headingDeg=0){
    this.position.copy(position);this.velocity.set(0,0,0);this.angularVelocity.set(0,0,0);
    this.quaternion.setFromAxisAngle(UP,-headingDeg*RAD);
    const steer=this.steeringWheel?.arm??this.wheels[2].arm,main=this.wheels[0].arm;
    const mainZ=this.mainArmZ,steerZ=steer.z;
    // Solve static load shares and spring sag, and rotate a taildragger into its resting attitude.
    const fraction=clamp(-mainZ/(steerZ-mainZ),.03,.92);
    const cMain=this.massKg*G*(1-fraction)/(2*this.gear.strut_spring_k);
    const cSteer=this.massKg*G*fraction/this.gear.strut_spring_k;
    const angle=Math.atan2(steer.y-main.y+cSteer-cMain,steerZ-mainZ);
    // atan2 may produce a pi rotation for a tricycle; use principal tangent branch.
    const pitch=Math.atan(Math.tan(angle));
    this.quaternion.multiply(new Quaternion().setFromAxisAngle(v([1,0,0]),pitch));
    this.gearHeight=-(main.y*Math.cos(pitch)-main.z*Math.sin(pitch))-cMain;
    this.position.y+=this.gearHeight;
    this.startHeight=this.position.y;this.agl=this.gearHeight;
    this.controls.reset();this.controlAngles=this.controls.actual;this.motor.reset();this.servos={roll:0,pitch:0,yaw:0,throttle:0,flap:0};
    this.power=this.motor.update(0);this.battery=1;this.rpm=this.airspeed=this.alpha=this.time=0;this.poleAt=this.clothAt=-9;this.thrustN=0;this.gForce=1;
    this.gearExtension=1;this.gearCommand=true;this.grounded=true;this.crashed=false;this.crashReason='';this.impact=null;
    this.wasFlying=false;this.touchdownTime=this.landedUntil=0;this.surface=null;this.events=[];this.feedback=[];this.damage.reset();
    for(const s of this.strips){s.stalled=s.lost=false;s.aoa=s.cl=0;s.lift.set(0,0,0);}
    for(const w of this.wheels){wheelState(w);w.sought=null;w.lost=false;w.toe=0;w.patch=null;w.struck=-1;w.sag=w.steers?cSteer:cMain;}
    this.sought=null;
    for(const point of this.airframePoints){point.sought=null;point.patch=null;point.struck=-1;}
    return this;
  }
  sample(x,z,cache){
    const cached=cache.sought;
    if(cached&&(x-cached.x)**2+(z-cached.z)**2<.065**2)return {...cached.surface,
      height:cached.surface.height===null?null:cached.surface.height-
      ((x-cached.x)*(cached.surface.normal?.x??0)+(z-cached.z)*(cached.surface.normal?.z??0))/Math.max(.3,cached.surface.normal?.y??1)};
    const surface=(this.surfaceQuery?.sampleGround?.(x,z)??this.surfaceQuery?.sample(x,z))??{hit:true,height:0,surface:'runway',normal:UP};
    cache.sought={x,z,surface};return surface;
  }
  // Most points of the skin are off the ground; find that out cheaply.
  clear(point){
    const at=this.moment.copy(point.arm).applyQuaternion(this.quaternion).add(this.position),{x,y,z}=at,known=point.sought;
    const near=known&&(x-known.x)**2+(z-known.z)**2<.065**2,surface=near?known.surface:this.sample(x,z,point);
    if(!surface.hit||surface.height===null)return false;
    const from=point.sought,n=surface.normal;
    const height=surface.height-((x-from.x)*(n?.x??0)+(z-from.z)*(n?.z??0))/Math.max(.3,n?.y??1);
    if(y<height)return false;
    point.touching=false;return true;
  }
  addForce(force,arm){
    this.force.add(force);if(arm)this.torque.add(this.moment.crossVectors(arm,force));
  }
  flow(arm,target){
    this.airPoint.copy(arm).applyQuaternion(this.quaternion).add(this.position);
    this.windField.at(this.airPoint,this.pointWind).applyQuaternion(this.inverse);
    return target.crossVectors(this.angularVelocity,arm).add(this.localVelocity).sub(this.pointWind);
  }
  applyImpulse(normal,arm,magnitude){
    const impulse=this.moment.copy(normal).multiplyScalar(magnitude);
    this.stepImpulseY=(this.stepImpulseY??0)+impulse.y;
    this.localVelocity.addScaledVector(impulse,1/this.massKg);
    this.velocity.addScaledVector(this.load.copy(impulse).applyQuaternion(this.quaternion),1/this.massKg);
    impulse.crossVectors(arm,normal).multiplyScalar(magnitude);
    this.angularVelocity.x+=impulse.x/this.inertia.x;
    this.angularVelocity.y+=impulse.y/this.inertia.y;
    this.angularVelocity.z+=impulse.z/this.inertia.z;
  }
  emit(event){this.events.push(event);if(this.events.length>256)this.events.shift();this.feedback.push(event);if(this.feedback.length>64)this.feedback.shift();}
  drainFeedback(){return this.feedback.splice(0);}
  step(dt,cmd={},wind={}){
    if(this.crashed||!(dt>0))return this;
    if(Math.abs(dt-FLIGHT_STEP)>1e-10)throw RangeError('ConfiguredFlight requires a 240 Hz fixed step');
    dt=FLIGHT_STEP;this.stepImpulseY=0;
    this.time+=dt;
    this.surface=this.sample(this.position.x,this.position.z,this);
    this.agl=this.position.y-(this.surface.height??0);
    this.inverse.copy(this.quaternion).conjugate();
    this.localVelocity.copy(this.velocity).applyQuaternion(this.inverse);
    this.windField.update(wind,this.time,this.position,this.surface);
    this.windField.at(this.position,this.wind).applyQuaternion(this.inverse);
    this.air.copy(this.localVelocity).sub(this.wind);
    this.airspeed=this.air.length();this.alpha=Math.atan2(-this.air.y,-this.air.z);
    if(this.airspeed<.05)this.alpha=0;
    const q=.5*RHO*this.airspeed**2;
    this.brake=this.gear.brake_friction?clamp(cmd.brake??0,0,1):0;
    // A broken nose takes the motor or its wiring with it; bare blade stubs
    // keep spinning but hardly move air.
    const dead=this.damage.parts.has('nose');
    this.power=this.motor.update(dead?0:cmd.throttle??0,-this.air.z,dt,RHO,
      {reverse:!dead&&!!cmd.reverse,motorBrake:!!this.controls.tx.motorBrake,timerS:this.controls.tx.timer??0});
    if(dead||this.damage.prop)this.power={...this.power,thrustN:this.power.thrustN*(dead?0:.07),
      reactionTorque:this.power.reactionTorque*.08,rotorMomentum:this.power.rotorMomentum*.25};
    this.thrustN=this.power.thrustN;
    this.rpm=this.power.rpm;this.battery=1-this.power.capacityUsed;
    const washQ=this.p.propulsion_advanced.propwash_factor*Math.max(0,this.thrustN)/this.motor.diskArea;
    this.controlAngles=this.controls.update(cmd,{roll:q+washQ*.12,pitch:q+washQ,yaw:q+washQ,flap:q},this.quaternion,this.angularVelocity,dt);
    const angles=this.controlAngles,throws=this.p.control_dynamics.max_throw_deg;
    this.servos={roll:angles.roll/(throws.aileron*RAD),pitch:angles.pitch/(throws.elevator*RAD),
      yaw:angles.yaw/(throws.rudder*RAD),flap:throws.flap_landing?angles.flap/(throws.flap_landing*RAD):0,throttle:this.power.throttle};
    this.gearCommand=this.gear.retractable?(cmd.gearDown??this.gearCommand):true;
    this.gearExtension=clamp(this.gearExtension+(this.gearCommand?1:-1)*dt/this.gear.retract_time_s,0,1);
    this.force.set(0,0,0);this.torque.set(0,0,0);
    this.aerodynamics(q,washQ);
    this.grounded=false;
    if(this.agl<2.0){this.kerbs(dt);if(!this.crashed)this.contact(dt);}else for(const w of this.wheels)wheelState(w);
    if(!this.crashed)this.windsockContact(dt);
    if(!this.crashed)this.obstacleContact(dt);
    if(this.crashed)return this;
    if(this.agl>this.gearHeight+.25){this.wasFlying=true;this.landedUntil=0;}
    this.touchdownTime=this.grounded?this.touchdownTime+dt:0;
    if(this.wasFlying&&this.touchdownTime>=.2){this.landedUntil=this.damage.level?0:this.time+1.6;this.wasFlying=false;}
    this.gForce=(this.force.y+this.stepImpulseY/dt)/(this.massKg*G);
    this.integrate(dt);return this;
  }
  aerodynamics(q,washQ){
    const p=this.p,a=p.aerodynamics,b=p.aerodynamics_advanced,g=p.geometry,s=this.controlAngles;
    const flap=p.control_dynamics.max_throw_deg.flap_landing?clamp(s.flap/(p.control_dynamics.max_throw_deg.flap_landing*RAD),0,1):0;
    const stallLimit=lerp(a.stall_aoa_clean_deg,a.stall_aoa_flaps_full_deg,flap)*RAD;
    // Three supplied settings where available: clean, take-off and landing flap.
    const throws=p.control_dynamics.max_throw_deg,takeoff=throws.flap_landing?throws.flap_takeoff/throws.flap_landing:0;
    const staged=(clean,mid,full)=>mid===undefined||!takeoff?lerp(clean,full,flap):
      flap<takeoff?lerp(clean,mid,flap/takeoff):lerp(mid,full,(flap-takeoff)/(1-takeoff));
    const wingMaxCl=staged(a.cl_max_clean,a.cl_max_flaps_takeoff,a.cl_max_flaps_full);
    const flapCl=staged(0,a.delta_cl_flaps_takeoff,a.delta_cl_flaps_full);
    const tipLoss=(b.tip_stall_reduction_deg??0)*RAD;
    const gearDrag=a.delta_cd_gear*this.gearExtension;
    const wingHeight=this.agl+this.tmp.copy(this.wingAC).applyQuaternion(this.quaternion).y;
    const ge=clamp(b.ground_effect_factor*(1-clamp(wingHeight/g.wingspan_m,0,1))**2,0,1);
    const induced=1/(Math.PI*g.aspect_ratio*a.oswald_efficiency)*(1-.68*ge);
    const flapNorm=g.wing_area_m2/this.strips.reduce((sum,x)=>sum+x.area*(1-smooth((x.t-.55)/.30)),0);
    // Momentum theory: the jet carries thrust / disc area above the free stream,
    // so the speed it adds is largest at rest and fades as the aircraft moves.
    const ahead=Math.max(0,-this.air.z),jet=share=>washQ>0?Math.sqrt(ahead*ahead+2*washQ*share/RHO)-ahead:0;
    // A reversed propeller blows forward: the wing root and the tail behind it
    // stand in slow air. Part of the tail is outside, hence the floor (estimate).
    const against=this.power.reversed?p.propulsion_advanced.propwash_factor*Math.max(0,-this.thrustN)/this.motor.diskArea:0;
    const wake=share=>against>0?Math.max(.45*ahead,Math.sqrt(Math.max(0,ahead*ahead-2*against*share/RHO)))-ahead:0;
    const wingJet=(jet(1)+wake(1))*.38,tailJet=jet(1)+wake(1),finJet=jet(.75)+wake(.75);
    for(const strip of this.strips){
      if(strip.lost){strip.aoa=strip.cl=0;strip.stalled=false;strip.lift.set(0,0,0);continue;}
      const flow=this.flow(strip.arm,strip.localAir);
      // Only the inboard portion lies within the propeller slipstream. The EDF
      // has propwash_factor=0 and therefore receives no artificial tail authority.
      if((washQ>0||against>0)&&Math.abs(strip.arm.x)<this.motor.diameter*.66)flow.z-=wingJet;
      // The wing tip that leads in a sideslip lifts more, in proportion to lift.
      // .27 at the tip gives about -.04 CL per radian for the whole wing (estimate).
      const across=flow.dot(strip.span),lead=clamp(across/Math.max(3,Math.abs(flow.z)),-1,1)*strip.side*strip.t*.27;
      flow.addScaledVector(strip.span,-across);
      const speed=flow.length(),qs=.5*RHO*speed**2*strip.area;
      const aoa=Math.atan2(-flow.dot(strip.up),flow.dot(strip.fwd));
      strip.aoa=speed>.05?aoa:0;
      const limit=stallLimit-tipLoss*smooth((strip.t-.5)/.4);
      strip.stalled=stallState(strip.stalled,strip.aoa,limit,b.stall_hysteresis_deg*RAD);
      // Footprints are estimates unless the configuration gives a hinge line.
      const aileronWeight=b.aileron_inner_fraction===undefined?smooth((strip.t-.48)/.32):smooth((strip.t-b.aileron_inner_fraction+.05)/.1),flapWeight=1-smooth((strip.t-.55)/.30);
      const sign=strip.side*Math.sign(s.roll),diff=sign<0?1/p.control_dynamics.aileron_differential_ratio:1;
      const control=-strip.side*s.roll*1.75*aileronWeight*diff;
      const clean=a.cl0_clean+a.cl_alpha_per_rad*strip.aoa+control+flapCl*flapWeight*flapNorm;
      // Only flapped span gains maximum lift; the area average equals the wing value.
      const maxCl=a.cl_max_clean+(wingMaxCl-a.cl_max_clean)*flapWeight*flapNorm;
      // A deflected aileron still tilts the separated normal force a little.
      const normal=plateNormal(strip.aoa+control*.12,this.wingBroadside);
      const separated=normal*Math.cos(strip.aoa);
      const alphaAbs=Math.abs(strip.aoa);
      const blend=strip.stalled?lerp(.52,1,smooth((alphaAbs-limit)/(12*RAD))):0;
      const cl=lerp(clamp(clean,-maxCl,maxCl),separated,blend)*(1+lead);
      strip.cl=cl;
      const lift=strip.lift.crossVectors(strip.span,flow).normalize().multiplyScalar(qs*cl*(1+.12*ge));
      const drag=qs*(a.cd0_clean+gearDrag+a.delta_cd_flaps_full*flap+induced*cl*cl+blend*Math.max(0,normal*Math.sin(strip.aoa)));
      this.load.copy(lift).addScaledVector(flow,-drag/Math.max(.01,speed));
      this.addForce(this.load,strip.arm);
    }
    const h=g.horizontal_stabilizer,fin=g.vertical_stabilizer;
    const hw=this.flow(this.tailAC,this.tmp);
    hw.z-=tailJet;
    const tailSpeed=Math.hypot(-hw.z,hw.y);
    // Flap lift bends the wing wake down onto the tail (lifting-line far wake).
    // The transmitter's flap-to-elevator mix exists to cancel exactly this.
    const flapWake=(b.flap_downwash_factor??0)*2*flapCl/(Math.PI*g.aspect_ratio);
    // Downwash follows the lift the inboard wing really makes, so it fades at the stall.
    let downwash=0,span=0;
    for(const strip of this.strips)if(strip.t<.5){downwash+=strip.cl;span++;}
    downwash=.28*clamp((downwash/span-a.cl0_clean-flapCl*flapNorm)/a.cl_alpha_per_rad,-.35,.35);
    const tailAlpha=Math.atan2(-hw.y,-hw.z)+h.incidence_deg*RAD-downwash-flapWake;
    const tailQ=.5*RHO*tailSpeed**2*(this.damage.parts.has('tail')?.25:1);
    const hAR=h.span_m**2/h.area_m2;
    const tail=tailPolar(tailAlpha,-s.pitch*.82,this.tailSlope,1.1,hAR),tailCl=tail.cl;
    this.load.set(0,-hw.z, hw.y).normalize().multiplyScalar(tailQ*h.area_m2*tailCl);
    // chord / sweep / area determine tail profile & induced drag; no empirical polar supplied.
    this.load.addScaledVector(hw,-tailQ*h.area_m2*(.009+(h.root_chord_m+h.tip_chord_m)*.04+tailCl**2/(Math.PI*hAR*.79)+tail.drag)/Math.max(.1,tailSpeed));
    this.addForce(this.load,this.tailAC);
    const fw=this.flow(this.finAC,this.tmp);
    fw.z-=finJet;
    // A clockwise slipstream sweeps to the right above the shaft and meets the
    // fin from its left. Fades with speed as the propeller adds less velocity.
    const {spiral_wash_ratio:spiral=0,swirl_survival:survival}=p.propulsion_advanced;
    if(survival&&washQ>0)fw.x+=Math.sign(this.power.rotorMomentum)*finJet/Math.max(.01,tailJet)*
      swirlSpeed(this.power.airTorque??0,this.thrustN,ahead,this.motor.diameter/2,survival);
    else if(spiral&&washQ>0)fw.x+=spiral*tailJet*Math.sign(this.power.rotorMomentum);
    const finSpeed=Math.hypot(fw.x,fw.z);
    const beta=Math.atan2(fw.x,-fw.z);
    const finQ=.5*RHO*finSpeed**2*(this.damage.parts.has('tail')?.25:1);
    const finAR=2*fin.height_m**2/fin.area_m2,finPolar=tailPolar(-beta,-s.yaw*.78,this.finSlope,1.2,finAR),finCl=finPolar.cl;
    this.load.set(-fw.z,0,fw.x).normalize().multiplyScalar(finQ*fin.area_m2*finCl);
    this.load.addScaledVector(fw,-finQ*fin.area_m2*(.01+(fin.root_chord_m+fin.tip_chord_m)*.04+finCl**2/(Math.PI*finAR*.78)+finPolar.drag)/Math.max(.1,finSpeed));
    this.addForce(this.load,this.finAC);
    // Fuselage crossflow gives side force for knife-edge and yaw drag.
    const fuselageFlow=this.flow(this.fuselageAC,this.tmp),fuselageQ=.5*RHO*fuselageFlow.lengthSq();
    const sideAngle=Math.atan2(fuselageFlow.x,Math.hypot(fuselageFlow.y,fuselageFlow.z));
    this.load.set(-fuselageQ*b.fuselage_side_area_m2*clamp(b.fuselage_side_cl_alpha*sideAngle,-1.15,1.15),0,0);
    this.load.addScaledVector(fuselageFlow,-fuselageQ*b.fuselage_side_area_m2*.24*Math.sin(sideAngle)**2/Math.max(.1,fuselageFlow.length()));
    this.addForce(this.load,this.fuselageAC);
    this.torque.x+=q*g.wing_area_m2*g.mac_m*a.cm_flap_pitch_up*flap;
    this.addForce(this.load.copy(this.thrustDirection).multiplyScalar(this.thrustN-this.power.ramDragN),this.thrustArm);
    const pa=p.propulsion_advanced,spin=this.power.rotorMomentum;
    this.torque.z-=this.power.reactionTorque;
    this.torque.y-=pa.p_factor_gain*this.thrustN*(this.motor.diameter/2)*Math.sin(this.alpha)*Math.sign(spin);
    this.torque.x-=pa.gyro_precession_gain*spin*this.angularVelocity.y;
    this.torque.y+=pa.gyro_precession_gain*spin*this.angularVelocity.x;
  }
  // One collision impulse at a body-frame point, with Coulomb friction. It can
  // only remove energy: restitution is small and the push out of an overlap is
  // capped. `cap` bounds the impulse. `limit` is what a leg can carry: beyond it
  // the leg snaps, and the faster the blow, the shorter the time it pushes back.
  collide(arm,normal,{restitution=0,friction=0,limit=Infinity,cap=Infinity,push=0}={}){
    const at=()=>this.slip.crossVectors(this.angularVelocity,arm).add(this.localVelocity);
    const closing=-at().dot(normal),invMass=inverseEffectiveMass(this.massKg,this.inertia,arm,normal);
    const wanted=Math.max(0,Math.max(0,closing)*(1+restitution)+(closing>-push?Math.min(push,push+closing):0))/invMass;
    const impulse=Math.min(cap,wanted>limit?.5*limit*limit/wanted:wanted);
    if(impulse>0){
      this.applyImpulse(normal,arm,impulse);
      const slip=at().addScaledVector(normal,-this.slip.dot(normal)),speed=slip.length();
      if(friction&&speed>1e-5){
        const along=this.along.copy(slip).divideScalar(-speed);
        this.applyImpulse(along,arm,Math.min(friction*impulse,speed/inverseEffectiveMass(this.massKg,this.inertia,arm,along)));
      }
    }
    return {closing:Math.max(0,closing),impulse,energy:.5*Math.max(0,closing)**2/invMass,broke:wanted>limit};
  }
  // Strength of a leg against a push in this body direction: strongest along
  // the strut, weakest when dragged backwards or sideways.
  legLimit(wheel,normal){
    const g=this.gear,up=clamp(normal.y,0,1)**2;
    return lerp(g.gear_side_break_impulse_ns,g.gear_break_impulse_ns,up)*(wheel.steers?.75:1)*(wheel.toe&&this.time-wheel.bentAt>.3?.75:1);
  }
  worldPoint(arm){return arm.clone().applyQuaternion(this.quaternion).add(this.position);}
  hitWheel(wheel,arm,normal,cause,options){
    const limit=this.legLimit(wheel,normal),hit=this.collide(arm,normal,{...options,limit});
    if(hit.broke)this.loseWheel(wheel,arm,cause,hit.closing,hit.impulse);
    else if(hit.impulse>limit*.62&&!wheel.toe)this.bendWheel(wheel,arm,cause,hit.closing);
    return hit;
  }
  bendWheel(wheel,arm,cause,speed){
    wheel.bentAt=this.time;wheel.toe=(wheel.arm.x<0?-1:1)*7*RAD;
    this.damage.bent.add(wheel.name);this.damage.note(cause,speed);
    this.emit({type:'break',part:'bent',level:2,time:this.time,impulse:2,surface:'asphalt',point:this.worldPoint(arm),speed});
  }
  loseWheel(wheel,arm,cause,speed,impulse){
    wheel.lost=true;wheelState(wheel);this.damage.bent.delete(wheel.name);
    if(this.damage.add('wheel'+this.wheels.indexOf(wheel),cause,speed))
      this.emit({type:'break',part:'gear',level:2,time:this.time,impulse,surface:'asphalt',point:this.worldPoint(arm),speed});
  }
  breakProp(arm,cause,speed){
    if(this.damage.add('prop',cause,speed))
      this.emit({type:'break',part:'prop',level:1,time:this.time,impulse:3,surface:'asphalt',point:this.worldPoint(arm),speed});
  }
  // Grade a blow to the airframe by the energy that the struck part absorbs.
  hurt(part,arm,cause,hit){
    if(part.startsWith('stub'))part='body';
    const g=this.gear,own=hit.energy/this.massKg;
    if(own<.04)return;
    // One blow lands on several skin points within a few steps: add them up.
    const blow=this.damage.blows[part]??={energy:0,time:0},energy=blow.energy*Math.exp((blow.time-this.time)/.12)+own;
    blow.energy=energy;blow.time=this.time;
    if(energy>g.airframe_damage_j_per_kg*.25)this.damage.energy+=own;
    if(energy>=g.airframe_total_j_per_kg||this.damage.energy>=g.airframe_total_j_per_kg){
      this.damage.note(cause,hit.closing);this.damage.destroyed=true;
      this.crash(cause==='obstacle'||cause==='windsock'?'obstacle':'airframe',part,hit.closing,hit.impulse);return;
    }
    if(energy<g.airframe_damage_j_per_kg)return;
    if(!this.damage.add(part,cause,hit.closing))return;
    if(part==='left'||part==='right')for(const s of this.strips)if(s.t>.55&&s.side===(part==='left'?-1:1))s.lost=true;
    // The propeller sits in front of everything the nose can touch.
    if(part==='nose'&&!this.motor.isEDF)this.breakProp(arm,cause,hit.closing);
    this.emit({type:'break',part,level:3,time:this.time,impulse:hit.impulse,surface:'asphalt',point:this.worldPoint(arm),speed:hit.closing});
  }
  // Parts that lie somewhere else by now cannot hold the aircraft up.
  // The stub of a leg only matters once its wheel has gone.
  cameOff(part){
    if(!part)return false;
    if(part.startsWith('stub'))return !this.damage.parts.has('wheel'+part[4]);
    return part!=='body'&&part!=='canopy'&&this.damage.parts.has(part);
  }
  wheelArm(wheel,target){
    target.copy(wheel.arm);target.y+=(1-this.gearExtension)*Math.max(.12,Math.abs(wheel.arm.y));
    return target;
  }
  kerbs(dt){
    const query=this.surfaceQuery;
    if(!query?.kerbs?.length||query.nearKerb&&!query.nearKerb(this.position,this.reach+this.velocity.length()*dt))return;
    const centre=new Vector3(),from=new Vector3(),arm=new Vector3(),normal=new Vector3();
    const touch=(item,centreArm,radius)=>{
      centre.copy(centreArm).applyQuaternion(this.quaternion).add(this.position);
      from.crossVectors(this.angularVelocity,centreArm).applyQuaternion(this.quaternion).add(this.velocity).multiplyScalar(-dt).add(centre);
      const contact=query.kerbContact(centre,from,radius);
      if(!contact)return null;
      normal.copy(contact.normal).applyQuaternion(this.inverse);
      arm.copy(contact.point).sub(this.position).applyQuaternion(this.inverse);
      return contact;
    };
    const tell=(item,hit)=>{
      if(hit.closing<.35||this.time-item.struck<.15)return;
      item.struck=this.time;
      this.emit({type:'kerb',time:this.time,part:item.name??item.part,impulse:hit.impulse,sink:hit.closing,surface:'asphalt',point:this.worldPoint(arm),speed:this.airspeed});
    };
    const push=depth=>Math.min(.5,depth*10);
    for(const point of this.airframePoints){
      if(this.cameOff(point.part))continue;
      const contact=touch(point,point.arm,point.part==='prop'?.004:.008);
      if(!contact)continue;
      if(point.part==='prop'){
        const hit=this.collide(arm,normal,{cap:.25});
        if(this.rpm>100||hit.closing>1.5)this.breakProp(arm,'kerb',hit.closing);
        continue;
      }
      const hit=this.collide(arm,normal,{restitution:.08,friction:.4,push:push(contact.depth)});
      this.grounded=true;tell(point,hit);this.surface={surface:'concrete',normal:contact.normal,height:contact.point.y,hit:true};
      this.hurt(point.part,arm,'kerb',hit);
      if(this.crashed)return;
    }
    if(this.gearExtension<=.001)return;
    const hub=new Vector3();
    for(const wheel of this.wheels){
      if(wheel.lost)continue;
      this.wheelArm(wheel,hub);hub.y+=wheel.radius;
      const contact=touch(wheel,hub,wheel.radius);
      if(!contact)continue;
      this.grounded=true;
      tell(wheel,this.hitWheel(wheel,arm,normal,'kerb',{restitution:.12,friction:.3,push:push(contact.depth)}));
    }
  }
  contact(dt){
    const gear=this.gear,extension=this.gearExtension;
    const worldPoint=new Vector3(),localPointVelocity=new Vector3(),localNormal=new Vector3(),
      arm=new Vector3(),forward=new Vector3(),side=new Vector3(),lever=new Vector3(),travel=new Vector3(),push=new Vector3();
    const assess=(contact,localArm)=>{
      worldPoint.copy(localArm).applyQuaternion(this.quaternion).add(this.position);
      const surface=this.sample(worldPoint.x,worldPoint.z,contact);
      const normal=surface.normal??UP;
      localNormal.copy(normal).applyQuaternion(this.inverse);
      const gap=(worldPoint.y-(surface.height??0))*normal.y;
      localPointVelocity.crossVectors(this.angularVelocity,localArm).add(this.localVelocity);
      const sink=-localPointVelocity.dot(localNormal);
      const invMass=inverseEffectiveMass(this.massKg,this.inertia,localArm,localNormal,lever);
      return {surface,gap,sink,invMass,impulse:Math.max(0,sink)/invMass};
    };
    // Speed along the ground and whether this point has just met a new patch.
    const newPatch=item=>{
      travel.copy(localPointVelocity).addScaledVector(localNormal,-localPointVelocity.dot(localNormal));
      const id=patch(worldPoint.x,worldPoint.z),fresh=id!==item.patch;
      item.patch=id;
      return fresh&&travel.length()>.6?patchRoughness(id):0;
    };
    for(const wheel of this.wheels){
      // Retracted wheel has no collider; extend along local strut travel.
      if(extension<=.001||wheel.lost){wheelState(wheel);continue;}
      this.wheelArm(wheel,arm);
      const contact=assess(wheel,arm);
      const {surface,gap,sink,impulse}=contact;
      if(gap<0&&(!surface.hit||surface.surface==='water'||surface.surface==='obstacle')){
        this.surface=surface;return this.crash(!surface.hit?'boundary':surface.surface,'gear',sink,impulse);
      }
      const ground=grounds[surface.surface]??grounds.grass;
      if(gap<0&&ground.bump){
        const level=newPatch(wheel);
        if(level){
          const {up,back}=climb(wheel.radius,ground.bump*level*level);
          push.copy(localNormal).multiplyScalar(up).addScaledVector(travel.normalize(),-back).normalize();
          this.hitWheel(wheel,arm,push,'rough');
          if(wheel.lost)continue;
          Object.assign(contact,assess(wheel,arm));
        }
      }
      const support=this.massKg*G/this.wheels.length;
      const limit=this.legLimit(wheel,localNormal);
      const response=solveWheel(gear,wheel,contact,dt,support);
      if(sink>0&&response.load>=limit*6){
        // Far beyond anything a leg can soften: the whole aircraft goes in.
        this.damage.note('hard',sink);this.surface=surface;
        return this.crash('impact','gear',sink,response.load);
      }
      if(sink>0&&response.load>=limit){
        // The leg gives way and passes the rest of the blow to the airframe.
        this.surface=surface;
        this.applyImpulse(localNormal,arm,.5*limit*limit/response.load);
        this.loseWheel(wheel,arm,'hard',sink,response.load);
        continue;
      }
      if(sink>0&&response.load>limit*.72&&!wheel.toe)this.bendWheel(wheel,arm,'hard',sink);
      if(response.pulse){
        // r×J/inertia changes body rates, not angles, at the actual wheel.
        this.applyImpulse(localNormal,arm,response.pulse);
        this.emit({type:'bounce',time:this.time,part:wheel.name,impulse:response.pulse,sink,surface:response.kind,
          bottomOut:response.bottom,point:worldPoint.clone(),speed:this.airspeed});
      }else if(response.first&&sink>.22)this.emit({type:'touchdown',time:this.time,part:wheel.name,impulse,
        sink,surface:response.kind,point:worldPoint.clone(),speed:this.airspeed});
      const reaction=response.reaction;
      if(reaction<=0&&!response.pulse)continue;this.grounded=true;
      // Right rudder turns a nose wheel right but swings a tail wheel left.
      const steer=(wheel.steers?Math.sign(wheel.arm.z)*gear.nose_or_tail_steering_max_deg*RAD*this.servos.yaw:0)+wheel.toe;
      steeringVectors(steer,localNormal,forward,side);
      localPointVelocity.crossVectors(this.angularVelocity,arm).add(this.localVelocity);
      // Main wheel brakes share one friction circle with the side load.
      const braking=wheel.steers||!this.brake?0:this.brake*gear.brake_friction*(surfaceKind(surface.surface)==='grass'?.55:1);
      const tire=gear.tire,along=localPointVelocity.dot(forward),across=localPointVelocity.dot(side);
      const grain=tire&&surfaceKind(surface.surface)==='asphalt'?pavementGrain(worldPoint.x,worldPoint.z)*tire.grain:0;
      const rolling=rollingCoefficient(gear,surface.surface)*(1+grain)+braking+(wheel.toe?.06:0);
      const grip=!tire?.72:wheel.steers?tire.tail_side_friction:tire.main_side_friction;
      const sideGrip=braking?Math.sqrt(Math.max(.04,1-(braking/Math.max(grip,gear.brake_friction))**2))*grip:grip;
      const sliding=tire?tireSideForce(along,across,wheel.steers?tire.tail_slip_deg:tire.main_slip_deg):Math.tanh(4*across);
      const fade=holdFade(Math.hypot(along,across));let roll,slide;
      // Ground covered since the last step, in body axes like forward and side.
      travel.set(worldPoint.x-wheel.footX,0,worldPoint.z-wheel.footZ).applyQuaternion(this.inverse);
      if(!Number.isFinite(wheel.footX))travel.set(0,0,0);
      wheel.footX=worldPoint.x;wheel.footZ=worldPoint.z;
      [roll,wheel.holdAlong]=holdWheel(Math.tanh(6*along),wheel.holdAlong,travel.dot(forward),fade);
      [slide,wheel.holdAcross]=holdWheel(sliding,wheel.holdAcross,travel.dot(side),fade);
      this.load.copy(localNormal).multiplyScalar(reaction)
        .addScaledVector(forward,-rolling*reaction*roll)
        .addScaledVector(side,-sideGrip*reaction*slide);
      this.addForce(this.load,arm);
    }
    for(const point of this.airframePoints){
      if(this.cameOff(point.part)||this.clear(point))continue;
      const {surface,gap,sink,impulse}=assess(point,point.arm);
      if(gap>=0){point.touching=false;continue;}
      this.surface=surface;
      if(!surface.hit||surface.surface==='water'||surface.surface==='obstacle')
        return this.crash(!surface.hit?'boundary':surface.surface,point.part,sink,impulse);
      const ground=grounds[surface.surface]??grounds.grass;
      if(point.part==='prop'){
        if(this.rpm>100||localPointVelocity.length()>1.5)this.breakProp(point.arm,'ground',Math.max(0,sink));
        continue;
      }
      // Impulses instead of a stiff spring: a light wing tip on a spring and
      // damper gained energy every step and threw the aircraft back up.
      const snag=ground.snag?newPatch(point)*ground.snag:0;
      const hit=this.collide(point.arm,localNormal,{restitution:sink>1?.1:0,friction:ground.friction,push:Math.min(.5,-gap*8)});
      if(hit.closing>.5&&!point.touching)this.emit({type:'touchdown',time:this.time,part:point.part,impulse:hit.impulse,
        sink:hit.closing,surface:surfaceKind(surface.surface),point:worldPoint.clone(),speed:this.airspeed});
      point.touching=true;this.grounded=true;
      this.hurt(point.part,point.arm,ground.snag?'rough':'ground',hit);
      if(this.crashed)return;
      if(snag&&point.part!=='canopy'){
        // Clumps and furrows stop part of the forward speed at this point.
        const speed=travel.length();push.copy(travel).divideScalar(-speed);
        const caught=this.collide(point.arm,push,{cap:snag*speed/inverseEffectiveMass(this.massKg,this.inertia,point.arm,push)});
        this.hurt(point.part,point.arm,'rough',{...caught,closing:snag*speed,energy:caught.energy*snag*snag});
        if(this.crashed)return;
      }
    }
  }
  // A rigid pole, and a light cloth that gives way but has to be dragged along.
  windsockContact(dt){
    const query=this.surfaceQuery;
    if(!query?.nearWindsock?.(this.position,this.reach))return;
    const cloth=query.clothShape(),start=new Vector3(),end=new Vector3(),vel=new Vector3(),arm=new Vector3(),normal=new Vector3(),
      axis=new Vector3(),near=new Vector3(),middle=new Vector3();
    let inside=0;
    for(const point of [...this.airframePoints,...(this.gearExtension>.1?this.wheels:[])]){
      if(point.lost||this.cameOff(point.part))continue;
      if(point.part)arm.copy(point.arm);else this.wheelArm(point,arm);
      start.copy(arm).applyQuaternion(this.quaternion).add(this.position);
      if(cloth.some((a,i)=>{
        const b=cloth[i+1];if(!b)return false;
        axis.copy(b.at).sub(a.at);
        const t=clamp(near.copy(start).sub(a.at).dot(axis)/axis.lengthSq(),0,1);
        return near.addScaledVector(axis,-t).length()<lerp(a.radius,b.radius,t)+.02;
      })){inside++;middle.add(arm);}
      vel.crossVectors(this.angularVelocity,arm).add(this.localVelocity).applyQuaternion(this.quaternion);
      end.copy(start).addScaledVector(vel,dt);
      const hit=query.poleContact(start,end);
      if(!hit)continue;
      const closing=-vel.dot(hit.normal);
      if(closing<=0&&hit.depth<.01)continue;
      normal.copy(hit.normal).applyQuaternion(this.inverse);
      const tell=impulse=>{
        if(closing<.5||this.time-this.poleAt<.2)return;
        this.poleAt=this.time;
        this.emit({type:'pole',time:this.time,part:point.part??point.name,impulse,sink:closing,surface:'asphalt',point:hit.point.clone(),speed:this.airspeed,velocity:vel.clone()});
      };
      if(point.part==='prop'){
        if(this.rpm>100||closing>1.5){tell(1);this.breakProp(arm,'windsock',Math.max(0,closing));}
        continue;
      }
      this.surface={normal:hit.normal,surface:'obstacle'};
      const options={restitution:.1,friction:.4,push:Math.min(.5,hit.depth*8)};
      if(!point.part){tell(this.hitWheel(point,arm,normal,'windsock',options).impulse);continue;}
      const result=this.collide(arm,normal,options);tell(result.impulse);
      this.hurt(point.part,arm,'windsock',result);
      if(this.crashed)return;
    }
    if(!inside)return;
    // The cloth (about 0.35 kg, an estimate) is carried along over 0.8 m.
    arm.copy(middle).divideScalar(inside);
    vel.crossVectors(this.angularVelocity,arm).add(this.localVelocity);
    const speed=vel.length();if(speed<.2)return;
    if(this.time-this.clothAt>.4)this.emit({type:'cloth',time:this.time,part:'body',impulse:speed*.15,sink:speed*.1,surface:'grass',
      point:this.worldPoint(arm),speed:this.airspeed,velocity:vel.clone().applyQuaternion(this.quaternion)});
    this.clothAt=this.time;
    const along=vel.divideScalar(-speed),most=speed/inverseEffectiveMass(this.massKg,this.inertia,arm,along);
    this.applyImpulse(along,arm,Math.min(.5*most,.35*speed*speed/.8*dt));
  }
  obstacleContact(dt){
    const query=this.surfaceQuery;
    if(!query?.sweepObstacle)return;
    const start=new Vector3(),end=new Vector3(),normal=new Vector3(),vel=new Vector3(),arm=new Vector3();
    // One look for the whole aircraft; usually there is nothing within reach.
    const around=query.obstacles?.(this.position,end.copy(this.position).addScaledVector(this.velocity,dt),this.reach+this.angularVelocity.length()*this.reach*dt+.05);
    if(around&&!around.size)return;
    for(const point of [...this.airframePoints,...(this.gearExtension>.1?this.wheels:[])]){
      if(point.lost||this.cameOff(point.part))continue;
      if(point.part)arm.copy(point.arm);else this.wheelArm(point,arm);
      start.copy(arm).applyQuaternion(this.quaternion).add(this.position);
      vel.crossVectors(this.angularVelocity,arm).add(this.localVelocity).applyQuaternion(this.quaternion);
      end.copy(start).addScaledVector(vel,dt);
      const hit=query.sweepObstacle(start,end,.018,around);
      if(!hit||vel.dot(hit.normal)>=0)continue;
      normal.copy(hit.normal).applyQuaternion(this.inverse);
      this.surface={normal:hit.normal,surface:'obstacle'};
      if(point.part==='prop'){this.breakProp(arm,'obstacle',-vel.dot(hit.normal));continue;}
      const options={restitution:.1,friction:.4};
      if(!point.part){this.hitWheel(point,arm,normal,'obstacle',options);continue;}
      const result=this.collide(arm,normal,options);
      this.emit({type:'touchdown',time:this.time,part:point.part,impulse:result.impulse,sink:result.closing,surface:'grass',point:hit.point.clone(),speed:this.airspeed});
      this.hurt(point.part,arm,'obstacle',result);
      if(this.crashed)return;
    }
  }
  integrate(dt){
    const w=this.angularVelocity,i=this.inertia,t=this.torque;
    this.velocity.addScaledVector(this.load.copy(this.force).applyQuaternion(this.quaternion),dt/this.massKg);
    this.velocity.y-=G*dt;this.position.addScaledVector(this.velocity,dt);
    const dx=(t.x+(i.y-i.z)*w.y*w.z)/i.x,dy=(t.y+(i.z-i.x)*w.z*w.x)/i.y,dz=(t.z+(i.x-i.y)*w.x*w.y)/i.z;
    w.set(w.x+dt*dx,w.y+dt*dy,w.z+dt*dz);
    const rate=w.length();
    if(rate>1e-9)this.quaternion.multiply(this.rotationStep.setFromAxisAngle(this.axis.copy(w).divideScalar(rate),rate*dt)).normalize();
  }
  crash(reason,part='body',sink=0,impulse=0){
    if(this.crashed)return;
    if(['impact','airframe','obstacle'].includes(reason)){
      this.impact={part,normal:(this.surface?.normal??UP).clone(),sink:Math.max(0,sink),impulse,
        velocity:this.velocity.clone(),spin:this.angularVelocity.clone().applyQuaternion(this.quaternion)};
      this.emit({type:'damage',time:this.time,part,impulse});
    }
    if(['impact','airframe','obstacle'].includes(reason))this.damage.destroyed=true;
    this.crashed=true;this.crashReason=reason;this.rpm=0;this.grounded=false;
    this.velocity.set(0,0,0);this.angularVelocity.set(0,0,0);
  }
}
