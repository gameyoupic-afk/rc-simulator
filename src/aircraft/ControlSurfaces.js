import {Quaternion,Vector3} from 'three';

const RAD=Math.PI/180,UP=new Vector3(0,1,0),DOOR_SHARE=.25,smooth=x=>x*x*(3-2*x),clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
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

// Key presses move a real surface by 4 to 8 degrees, a few pixels at flying
// distance. Draw stick surfaces larger so the pilot can see them answer. Order
// and expo stay readable, large throws level off. Physics and readouts keep the
// solved angle; flaps and steering wheels are drawn at true size.
export const DRAW_GAIN=3.2,DRAW_LIMIT=45*RAD;
export const drawnAngle=a=>DRAW_LIMIT*Math.tanh(DRAW_GAIN*a/DRAW_LIMIT);

// Moves the nodes made by tools/rig-aircraft.mjs. Visual only.
export class ControlSurfaces {
  constructor(model){
    this.surfaces=[];this.legs=[];this.doors=[];this.wheels=[];this.stowed=[];this.turn=new Quaternion();
    model.traverse(node=>{
      const {control,gear,door,steer,stowed,axis,side}=node.userData;
      const rest={node,position:node.position.clone(),quaternion:node.quaternion.clone()};
      if(control||gear||door||steer)node.userData.rest={position:rest.position,quaternion:rest.quaternion};
      if(control)this.surfaces.push({...rest,axis:new Vector3(...axis),key:control==='aileron'?(side<0?'aileronLeft':'aileronRight'):control});
      if(gear)this.legs.push({...rest,...gear,axis:new Vector3(...gear.axis)});
      if(door)this.doors.push({...rest,axis:new Vector3(...door.axis),angle:door.angle,fit:door.fit??1});
      if(stowed)this.stowed.push(node);
      if(steer)this.wheels.push({...rest,turn:steer});
    });
  }
  update(flight){
    this.angles=surfaceAngles(solvedAngles(flight),flight.p.control_dynamics.aileron_differential_ratio);
    for(const s of this.surfaces)s.node.quaternion.copy(s.quaternion).multiply(this.turn.setFromAxisAngle(s.axis,s.key==='flap'?this.angles.flap:drawnAngle(this.angles[s.key])));
    const stroke=1-clamp(flight.gearExtension??1,0,1);
    // Doors wait for the leg: last to close, first to open.
    const up=smooth(this.doors.length?Math.min(1,stroke/(1-DOOR_SHARE)):stroke),shut=smooth(clamp((stroke-1+DOOR_SHARE)/DOOR_SHARE,0,1));
    for(const d of this.doors){
      d.node.quaternion.copy(d.quaternion).multiply(this.turn.setFromAxisAngle(d.axis,d.angle*shut));
      d.node.scale.y=1-(1-d.fit)*shut;
    }
    for(const node of this.stowed)node.visible=up>=.998;
    // Same angle as the ground contact; a retracting nose wheel centres itself.
    const steer=flight.servos.yaw*(flight.p.ground_and_damage?.nose_or_tail_steering_max_deg??0)*RAD*(this.legs.some(l=>l.hide)?1-up:1);
    for(const w of this.wheels)w.node.quaternion.copy(w.quaternion).multiply(this.turn.setFromAxisAngle(UP,steer*w.turn));
    for(const leg of this.legs){
      leg.node.quaternion.copy(leg.quaternion).multiply(this.turn.setFromAxisAngle(leg.axis,leg.angle*up));
      leg.node.position.copy(leg.position);leg.node.position.y+=leg.lift*up;
      leg.node.visible=!leg.hide||up<.998;
    }
  }
}
