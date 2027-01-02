import {magnify,losFrame} from '../Views.js';
import {GazeTracker} from '../core/GazeTracker.js';

const clamp=(v,a,b)=>Math.max(a,Math.min(b,v)),wrap=a=>Math.atan2(Math.sin(a),Math.cos(a));
export const WIDE=50,CLOSEST=7,LOW=-.9,HIGH=1.5;
// The head of a standing spectator. Keys and sticks set how fast it turns, slower
// the closer the view, and the throttle opens the zoom.
export class Gaze {
  constructor(){this.yawTrack=new GazeTracker(7);this.pitchTrack=new GazeTracker(7);this.look(0,.05);this.zoom=0;this.fov=WIDE;}
  look(yaw,pitch){this.yaw=wrap(yaw);this.pitch=clamp(pitch,LOW,HIGH);this.rate=[0,0];this.seen=null;}
  get lens(){return magnify(WIDE,CLOSEST**this.zoom);}
  // stick: {roll,pitch,yaw} from -1 to 1. Forward looks up, as with a head.
  // target: {yaw,pitch,distance} of the aircraft being followed, or null.
  update(dt,stick,zoom,target=null){
    const before=[this.yaw,this.pitch],still=.04;
    const side=clamp(Math.abs(stick.roll)>Math.abs(stick.yaw)?stick.roll:stick.yaw,-1,1),lift=clamp(-stick.pitch,-1,1);
    this.moved=Math.max(Math.abs(side),Math.abs(lift))>still;
    this.zoom+=(clamp(zoom,0,1)-this.zoom)*(1-Math.exp(-dt*9));
    let fov=this.lens;
    if(target&&!this.moved){
      const frame=losFrame(target.distance,target.pitch,1+2.5*this.zoom);fov=frame.fov;
      if(!this.seen){this.yawTrack.snap(this.yaw);this.pitchTrack.snap(this.pitch);this.seen=target;}
      this.yaw=this.yawTrack.update(target.yaw,dt);this.pitch=clamp(this.pitchTrack.update(frame.pitch,dt),LOW,HIGH);this.rate=[0,0];
    }else{
      this.seen=null;
      // Fine near the middle, quick at the end; a still hand stops the head softly.
      const speed=1.9*Math.sqrt(this.fov/WIDE)*(this.fov/WIDE)**.25,curve=v=>Math.abs(v)<still?0:v*(.45+.55*Math.abs(v)),ease=1-Math.exp(-dt*9);
      this.rate[0]+=(-curve(side)*speed-this.rate[0])*ease;this.rate[1]+=(curve(lift)*speed*.75-this.rate[1])*ease;
      this.yaw=wrap(this.yaw+this.rate[0]*dt);this.pitch=clamp(this.pitch+this.rate[1]*dt,LOW,HIGH);
    }
    this.fov+=(fov-this.fov)*(1-Math.exp(-dt*7));
    return [wrap(this.yaw-before[0]),this.pitch-before[1]];
  }
  drag(dx,dy,height){const k=this.fov*Math.PI/180/height;this.yaw=wrap(this.yaw+dx*k);this.pitch=clamp(this.pitch+dy*k,LOW,HIGH);this.rate=[0,0];this.seen=null;}
}
