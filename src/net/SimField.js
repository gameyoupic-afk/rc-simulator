import {Matrix4,Quaternion,Vector3} from 'three';
import {packState} from './Protocol.js';
import {FieldClock} from './FieldClock.js';
import {world} from '../airfields/SagotRiLayout.js';

// ?multi=sim: five pilots without a server, for measuring the picture and for
// trying the prediction on a bad line. Same interface as FieldLink.
const DELAY=150,LOST=.02,names=['SkyAce77','구름산책','바람돌이','손님 12','Bluesky_Pilot_16'];
const ahead=.02,up=new Vector3(),fore=new Vector3(),side=new Vector3(),basis=new Matrix4();
function place(k,t,out){
  const v=[18,22,26,16,20][k],r=[38,55,70,30,46][k],phase=t*v/r+k*1.9,loop=k%2?0:Math.max(0,Math.sin(t*.35+k));
  const [x,z]=world(-20+r*1.5*Math.cos(phase),-45-k*9+r*.6*Math.sin(phase));
  return out.set(x,14+k*7+loop*16*Math.sin(t*1.1),z);
}
function attitude(k,t,q){
  const a=place(k,t-ahead,new Vector3()),b=place(k,t,new Vector3()),c=place(k,t+ahead,new Vector3());
  fore.subVectors(c,a).normalize();
  up.copy(a).add(c).addScaledVector(b,-2).divideScalar(ahead*ahead);up.y+=9.81;
  side.crossVectors(fore,up).normalize();up.crossVectors(side,fore);
  const roll=k===3?Math.max(0,Math.sin(t*.5))*6*t%(2*Math.PI):0;
  return q.setFromRotationMatrix(basis.makeBasis(side,up,fore.negate())).multiply(new Quaternion().setFromAxisAngle(new Vector3(0,0,1),roll));
}
export class SimField {
  constructor({catalog,onChange,onState}){
    Object.assign(this,{onChange,onState,clock:new FieldClock(),state:'off',roster:new Map(),crowd:[],watch:false,mine:{craft:'',status:'ready'}});
    this.crafts=catalog.filter(e=>e.ready).map(e=>e.aircraft_id);
  }
  open(){
    if(this.timer)return;
    this.slot=this.watch?-1:0;this.field=1;this.crowd=this.watch?['하늘바람','동네형']:['동네형'];this.env={seed:7,hour:14,weather:'clear',wind:{from:47,speed:2.2,pattern:'gust'}};
    if(!this.watch)this.roster.set(0,{slot:0,name:'하늘바람',...this.mine});
    names.forEach((name,i)=>this.roster.set(i+1,{slot:i+1,name,craft:this.crafts[i%this.crafts.length],status:'flying'}));
    this.timer=setInterval(()=>this.fly(),50);
    this.state='on';this.onChange('on');
  }
  fly(){
    const now=this.clock.now,t=now/1000;
    for(let k=0;k<5;k++){
      if(Math.random()<LOST)continue;
      const position=place(k,t,new Vector3()),velocity=place(k,t+ahead,new Vector3()).sub(place(k,t-ahead,new Vector3())).divideScalar(2*ahead);
      const quaternion=attitude(k,t,new Quaternion()),turn=quaternion.clone().invert().multiply(attitude(k,t+ahead,new Quaternion()));
      if(turn.w<0)turn.set(-turn.x,-turn.y,-turn.z,-turn.w);
      const buffer=packState({position,velocity,quaternion,angularVelocity:new Vector3(turn.x,turn.y,turn.z).multiplyScalar(2/ahead),
        servos:{roll:Math.sin(t),pitch:.3*Math.sin(t*.7),yaw:0,flap:0,throttle:.7},rpm:9000,gearExtension:0,grounded:false},now);
      new DataView(buffer).setUint8(1,k+1);
      setTimeout(()=>this.timer&&this.onState(buffer),DELAY+Math.random()*30);
    }
  }
  set(part){Object.assign(this.mine,part);Object.assign(this.roster.get(0)??{},part);if(this.state==='on')this.onChange('on');}
  send(){}
  close(reason='off'){clearInterval(this.timer);this.timer=null;this.roster.clear();this.crowd=[];this.state=reason;this.onChange(reason);}
}
