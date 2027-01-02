// A rudder key is all or nothing, while a tail wheel on a fast roll-out wants
// small, constantly changing corrections. So on the ground a held key asks for
// a turn rate, and the rudder works to reach it. Nothing happens while no key
// is used: an aircraft left alone still swings. USB sticks never come here.
const RATE=40*Math.PI/180,GAIN=1.7,LINGER=.4;
export class KeyRudder{
  constructor(){this.left=0;}
  reset(){this.left=0;}
  update(cmd,flight,dt){
    if(!flight.gear?.tire||flight.crashed||flight.agl>flight.gearHeight+.25||flight.velocity.length()<1){this.left=0;return cmd;}
    const key=Math.max(-1,Math.min(1,cmd.yaw*2));
    this.left=Math.abs(key)>.05?LINGER:Math.max(0,this.left-dt);
    if(!this.left)return cmd;
    const rate=-flight.angularVelocity.y;
    return {...cmd,yaw:Math.max(-1,Math.min(1,GAIN*(key*RATE-rate)))};
  }
}
