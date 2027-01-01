import {Quaternion,Vector3} from 'three';

const RAD=Math.PI/180,smooth=x=>x*x*(3-2*x),clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
// Solved hinge angles in radians, trailing edge down (rudder: to the right) as
// positive. Roll, pitch and yaw are positive for right wing down, nose up and
// nose right. They already contain expo, rates, servo speed and gyro.
export function surfaceAngles(angles,differential=1){
  const roll=angles.roll??0,side=s=>-s*roll*(s*roll<0?1/differential:1);
  return {aileronLeft:side(-1),aileronRight:side(1),elevator:-(angles.pitch??0),rudder:angles.yaw??0,flap:angles.flap??0};
}
// Replays and older callers only carry normalised servo positions.
export function solvedAngles(flight){
  const t=flight.p.control_dynamics.max_throw_deg,s=flight.servos;
  return {roll:s.roll*t.aileron*RAD,pitch:s.pitch*t.elevator*RAD,yaw:s.yaw*t.rudder*RAD,flap:(s.flap??0)*t.flap_landing*RAD};
}

// Moves the nodes made by tools/rig-aircraft.mjs. Visual only.
export class ControlSurfaces {
  constructor(model){
    this.surfaces=[];this.legs=[];this.turn=new Quaternion();
    model.traverse(node=>{
      const {control,gear,axis,side}=node.userData;
      const rest={node,position:node.position.clone(),quaternion:node.quaternion.clone()};
      if(control||gear)node.userData.rest={position:rest.position,quaternion:rest.quaternion};
      if(control)this.surfaces.push({...rest,axis:new Vector3(...axis),key:control==='aileron'?(side<0?'aileronLeft':'aileronRight'):control});
      if(gear)this.legs.push({...rest,...gear,axis:new Vector3(...gear.axis)});
    });
  }
  update(flight){
    this.angles=surfaceAngles(solvedAngles(flight),flight.p.control_dynamics.aileron_differential_ratio);
    for(const s of this.surfaces)s.node.quaternion.copy(s.quaternion).multiply(this.turn.setFromAxisAngle(s.axis,this.angles[s.key]));
    const up=smooth(1-clamp(flight.gearExtension??1,0,1));
    for(const leg of this.legs){
      leg.node.quaternion.copy(leg.quaternion).multiply(this.turn.setFromAxisAngle(leg.axis,leg.angle*up));
      leg.node.position.copy(leg.position);leg.node.position.y+=leg.lift*up;
      leg.node.visible=!leg.hide||up<.998;
    }
  }
}
