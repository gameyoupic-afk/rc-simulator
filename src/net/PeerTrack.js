import {Quaternion,Vector3} from 'three';
import {FROZEN,ON_GROUND,WRECKED} from './Protocol.js';

// Poses arrive 20 times a second and a tenth of a second late. Carry the newest
// one forward to the present with its own speed, turn rate and acceleration.
// What the next one corrects is not jumped to but let go of gradually.
const REACH=.35,EASE=.09,LOST=1,STEPS=4,G=9.81;
const turn=new Quaternion(),half=new Quaternion(),axis=new Vector3(),speed=new Vector3(),push=new Vector3();
export class PeerTrack {
  constructor(){
    this.last=null;
    // Force per kilogram in the body frame, from the change of speed.
    this.force=new Vector3();this.pulled=false;
    this.shift=new Vector3();this.twist=new Quaternion();
    this.position=new Vector3();this.quaternion=new Quaternion();
    this.goal={p:new Vector3(),q:new Quaternion()};
  }
  predict(now,{p,q}=this.goal){
    const s=this.last,still=s.flags&(FROZEN|WRECKED);
    const t=still?0:Math.max(0,Math.min(REACH,(now-s.time)/1000)),w=Math.hypot(...s.w);
    p.fromArray(s.p);q.fromArray(s.q);
    if(!t)return;
    if(w>1e-4)turn.setFromAxisAngle(axis.fromArray(s.w).divideScalar(w),w*t/STEPS);else turn.identity();
    // Lift and thrust turn with the aircraft; only gravity keeps its direction.
    const dt=t/STEPS;speed.fromArray(s.v);
    for(let i=0;i<STEPS;i++){
      push.copy(this.force).applyQuaternion(q);if(this.pulled)push.y-=G;
      p.addScaledVector(speed,dt).addScaledVector(push,dt*dt/2);speed.addScaledVector(push,dt);
      q.multiply(turn);
    }
  }
  push(state,now){
    const before=this.last;
    if(before&&state.time<=before.time)return;
    const fresh=!before||state.time-before.time>2000||Math.hypot(...state.p.map((x,i)=>x-before.p[i]))>60;
    this.force.set(0,0,0);this.pulled=false;
    if(!fresh&&!(state.flags&ON_GROUND)){
      const dt=(state.time-before.time)/1000,w=Math.hypot(...state.w);
      this.force.fromArray(state.v).sub(axis.fromArray(before.v)).divideScalar(Math.max(.03,dt)).clampLength(0,200);
      this.force.y+=G;this.pulled=true;
      // That was the average since the last pose: halfway back in the turn.
      half.fromArray(state.q);
      if(w>1e-4)half.multiply(turn.setFromAxisAngle(axis.fromArray(state.w).divideScalar(w),-w*dt/2));
      this.force.applyQuaternion(half.invert());
    }
    this.last=state;
    if(fresh){this.shift.set(0,0,0);this.twist.identity();return;}
    // Error between the last picture and the corrected path at that same moment.
    this.predict(this.drawn??now);
    this.shift.subVectors(this.position,this.goal.p);
    this.twist.copy(this.quaternion).multiply(turn.copy(this.goal.q).invert());
  }
  // dt in seconds since the last picture.
  sample(now,dt){
    if(!this.last)return false;
    const keep=Math.exp(-dt/EASE);
    this.shift.multiplyScalar(keep);this.twist.slerp(turn.identity(),1-keep);
    this.drawn=now;this.predict(now);
    this.position.addVectors(this.goal.p,this.shift);
    this.quaternion.multiplyQuaternions(this.twist,this.goal.q).normalize();
    return true;
  }
  silent(now){return !this.last||now-this.last.time>LOST*1000+(this.last.flags&(FROZEN|WRECKED|ON_GROUND)?2500:0);}
}
