// Field time: milliseconds since the field opened, the same on every computer.
// The answer with the shortest way there and back has the smallest error.
export class FieldClock {
  constructor(local=()=>performance.now()){this.local=local;this.reset();}
  reset(){this.offset=0;this.best=Infinity;this.rtt=0;}
  answer(sent,server){
    const now=this.local(),trip=Math.max(0,now-sent);this.rtt=trip;
    // Forget an old best slowly, or a changed route would never be noticed.
    this.best=Math.min(this.best*1.05+.2,Infinity);
    if(trip<=this.best){this.best=trip;this.offset=server+trip/2-now;}
  }
  get now(){return this.local()+this.offset;}
}
