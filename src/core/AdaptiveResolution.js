// Sample completed, active seconds only. The caller must apply the result
// before the next draw, since a WebGL drawing buffer resize clears its pixels.
export class AdaptiveResolution {
  constructor(){this.reset();}
  reset(){
    this.slow=0;
    this.fast=0;
    this.cooldown=0;
  }
  sample(fps,seconds,current,max){
    this.cooldown=Math.max(0,this.cooldown-seconds);
    this.slow=fps<48?this.slow+seconds:0;
    this.fast=fps>58?this.fast+seconds:0;
    if(this.cooldown>0)return current;
    const next=this.slow>=2?Math.max(max*.7,current-.1):
      this.fast>=5?Math.min(max,current+.035):current;
    if(Math.abs(current-next)<.001)return current;
    this.reset();
    this.cooldown=3;
    return next;
  }
}
