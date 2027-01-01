const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a));

// The pilot's gaze on one angle: a critically damped follower that also matches
// the target's angular rate. It has no steady lag on a constant-rate pass and
// gives the same path at any frame rate. Rates above maxRate (an overhead pass
// flipping the azimuth) are treated as a jump and eased in.
export class GazeTracker {
  constructor(response=10,maxRate=5){
    this.response=response;this.maxRate=maxRate;this.snap(0);
  }
  snap(target){this.angle=this.target=target;this.rate=0;return target;}
  update(target,dt){
    if(!(dt>0))return this.angle;
    const k=this.response,moved=wrap(target-this.target);
    const rate=Math.max(-this.maxRate,Math.min(this.maxRate,moved/dt));
    const error=wrap(this.angle-target+rate*dt),relative=this.rate-rate;
    const c=relative+k*error,decay=Math.exp(-k*dt);
    this.angle=wrap(target+(error+c*dt)*decay);
    this.rate=rate+(relative-k*c*dt)*decay;
    this.target=target;
    return this.angle;
  }
}
