// Sample completed, active seconds only. The caller must apply the result
// before the next draw, since a WebGL drawing buffer resize clears its pixels.
// Every resize also reallocates the buffers, which can be felt as a hitch. So go
// straight to the size that should fit, and rarely come back up.
const FLOOR=.55,STEP=.05;
export class AdaptiveResolution {
  constructor(){this.ceiling=Infinity;this.reset();}
  // A pause forgets the running measurement, but not what was too much.
  reset(){
    this.slow=0;
    this.fast=0;
    this.cooldown=0;
  }
  // A new quality level starts over.
  restart(){this.reset();this.ceiling=Infinity;}
  sample(fps,seconds,current,max){
    this.cooldown=Math.max(0,this.cooldown-seconds);
    this.slow=fps<48?this.slow+seconds:0;
    this.fast=fps>58?this.fast+seconds:0;
    if(this.cooldown>0)return current;
    const floor=max*FLOOR,snap=x=>Math.round(x/max/STEP)*STEP*max;
    let next=current;
    if(this.slow>=2){
      next=Math.max(floor,Math.min(current-STEP*max,snap(current*Math.sqrt(fps/60))));
      // This size was too slow. Never climb back to it.
      if(next<current)this.ceiling=Math.min(this.ceiling,current-STEP*max);
    }else if(this.fast>=20)next=Math.max(current,Math.min(max,this.ceiling,snap(current)+2*STEP*max));
    if(Math.abs(current-next)<.001)return current;
    this.reset();
    this.cooldown=3;
    return next;
  }
}

// Names as browsers report them, for example "ANGLE (AMD, AMD Radeon 780M
// Graphics (0x000015BF) Direct3D11 vs_5_0 ps_5_0, D3D11)".
export const integratedGpu=name=>/Radeon(\(TM\)| )*(Graphics|Vega \d+|RX Vega \d+|\d{3}M)\b|Intel.*(HD|UHD|Iris|Graphics)(?!.*Arc\(TM\) [AB]\d)|Mali|Adreno/i.test(name);
