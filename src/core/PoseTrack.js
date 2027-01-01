import {Quaternion,Vector3} from 'three';

// Wall-clock history of completed physics steps. Frames and the 240 Hz timer
// are not synchronised: drawing the newest state makes the aircraft advance by
// an uneven number of steps per frame. Sampling the history at the frame's own
// timestamp keeps the drawn motion proportional to the displayed time.
export class PoseTrack {
  constructor(size=128){
    this.ring=Array.from({length:size},()=>({time:0,position:new Vector3(),quaternion:new Quaternion()}));
    this.clear();
  }
  clear(){this.count=0;this.head=-1;}
  record(time,{position,quaternion}){
    this.head=(this.head+1)%this.ring.length;
    this.count=Math.min(this.count+1,this.ring.length);
    const entry=this.ring[this.head];
    entry.time=time;entry.position.copy(position);entry.quaternion.copy(quaternion);
  }
  // Returns false when there is no history (paused, reset, crashed).
  sample(time,position,quaternion){
    if(!this.count)return false;
    const at=k=>this.ring[(this.head-k+this.ring.length)%this.ring.length];
    let newer=at(0);
    for(let k=0;k<this.count;k++){
      const entry=at(k);
      if(entry.time<=time){
        const span=newer.time-entry.time,t=span>0?Math.min(1,(time-entry.time)/span):0;
        position.lerpVectors(entry.position,newer.position,t);
        quaternion.slerpQuaternions(entry.quaternion,newer.quaternion,t);
        return true;
      }
      newer=entry;
    }
    position.copy(newer.position);quaternion.copy(newer.quaternion);
    return true;
  }
}
