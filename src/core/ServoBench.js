import {Quaternion,Vector3} from 'three';
import {FlightControls} from '../physics/FlightControls.js';

const STILL=new Quaternion(),ZERO=new Vector3(),AXES={roll:'aileron',pitch:'elevator',yaw:'rudder'};
// Servo check without flying: the same expo, rates, mixing and servo speed as in
// flight, in still air and with the gyro off. Never touches the flight itself.
export class ServoBench {
  constructor(flight){this.flight=flight;this.controls=new FlightControls(flight.config);this.sync();}
  sync(){
    const f=this.flight;
    this.controls.reset();Object.assign(this.controls.actual,f.controlAngles);
    this.gearExtension=f.gearExtension;this.servos={...f.servos};
  }
  update(cmd,dt){
    const {gear,controls}=this.flight;this.controls.tx=controls.tx;
    const a=this.controls.update({...cmd,gyro:0},0,STILL,ZERO,dt),t=this.flight.p.control_dynamics.max_throw_deg,rad=Math.PI/180;
    for(const [k,name] of Object.entries(AXES))this.servos[k]=a[k]/(t[name]*rad);
    this.servos.flap=t.flap_landing?a.flap/(t.flap_landing*rad):0;
    if(gear.retractable)this.gearExtension=Math.max(0,Math.min(1,this.gearExtension+(cmd.gearDown===false?-1:1)*dt/gear.retract_time_s));
  }
  // The parked aircraft with the bench's surface and gear positions. After a
  // crash `stand` is where an undamaged one stands in for the wreck.
  pose(source,stand){
    const own=value=>({value,enumerable:true});
    // Before the first physics step the struts carry no load yet, although the
    // airplane already stands at its settled height. Draw them compressed.
    const wheels=source.time>0?source.wheels:source.wheels.map(w=>Object.create(w,{compression:own(w.sag*this.gearExtension)}));
    const whole=stand?{damage:own({mask:0,parts:new Set()}),position:own(stand.position),quaternion:own(stand.quaternion),crashed:own(false),crashReason:own('')}:{};
    return Object.create(source,{...whole,wheels:own(wheels),servos:own(this.servos),gearExtension:own(this.gearExtension),controlAngles:own(this.controls.actual)});
  }
  get signature(){return [...Object.values(this.controls.actual).map(x=>x.toFixed(3)),this.gearExtension.toFixed(2)].join();}
}
