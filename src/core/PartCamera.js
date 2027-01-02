import {Box3,Matrix4,Vector3} from 'three';

const FOV=31,parts={
  gear:{find:n=>n.userData.gear,from:[.75,.14,-1],near:.95},
  flap:{find:n=>/^Flap_(Root_|Mid_)?R$/.test(n.name),from:[.25,.62,1],near:1.05},
  roll:{find:n=>n.name==='Aileron_R',from:[.3,.6,1],near:1.15},
  pitch:{find:n=>/^(Elevator_[LR]|Rudder)$/.test(n.name),from:[.7,.6,1],near:.78},
  yaw:{find:n=>n.name==='Rudder',from:[.8,.45,1],near:1.25}
};
parts.brake=parts.gear;
const names={gear:'기어',flap:'플랩',brake:'브레이크',roll:'에일러론',pitch:'엘리베이터',yaw:'러더'};
const overview={at:new Vector3(),eye:new Vector3(.62,.95,1.75)},HOLD=1200,STICK=.25;

// Moves the camera of the transmitter tab to the part that is being operated.
// Works in aircraft axes: +X right, +Y up, +Z back.
export class PartCamera {
  constructor(camera){this.camera=camera;this.at=overview.at.clone();this.eye=overview.eye.clone();this.places={};this.focus=null;}
  // Called with the gear down and the surfaces near neutral.
  measure(aircraft){
    this.places={};aircraft.updateMatrixWorld(true);
    const local=new Matrix4().copy(aircraft.matrixWorld).invert(),step=new Matrix4(),box=new Box3();
    for(const [key,{find,from,near}] of Object.entries(parts)){
      const all=new Box3();
      aircraft.traverse(node=>{
        if(!find(node))return;
        node.traverse(mesh=>{
          if(!mesh.isMesh)return;
          mesh.geometry.boundingBox??mesh.geometry.computeBoundingBox();
          all.union(box.copy(mesh.geometry.boundingBox).applyMatrix4(step.multiplyMatrices(local,mesh.matrixWorld)));
        });
      });
      if(all.isEmpty())continue;
      const at=all.getCenter(new Vector3()),size=all.getSize(new Vector3()).length()/2;
      const eye=new Vector3(...from).normalize().multiplyScalar(size*near/Math.sin(FOV*Math.PI/360)).add(at);
      this.places[key]={at,eye};
    }
  }
  // A switch that moves comes first, then a stick, then the chosen row.
  choose(now,moving,sticks,row){
    const stick=['roll','pitch','yaw'].map(k=>[k,Math.abs(sticks?.[k]??0)]).sort((a,b)=>b[1]-a[1])[0];
    if(stick[1]>STICK){this.stick=stick[0];this.until=now+HOLD;}
    else if(now>(this.until??0))this.stick=null;
    const wanted=moving??this.stick??row;
    this.focus=this.places[wanted]?wanted:null;
    return this.focus;
  }
  get label(){return names[this.focus]??'';}
  advance(dt,jump){
    const {at,eye}=this.places[this.focus]??overview,share=jump?1:1-Math.exp(-7*dt);
    this.at.lerp(at,share);this.eye.lerp(eye,share);
    if(this.eye.distanceToSquared(eye)<1e-6){this.at.copy(at);this.eye.copy(eye);}
  }
  aim(aircraft){
    const {camera}=this;
    camera.position.copy(this.eye).applyQuaternion(aircraft.quaternion).add(aircraft.position);
    camera.up.set(0,1,0).applyQuaternion(aircraft.quaternion);
    camera.lookAt(this.at.clone().applyQuaternion(aircraft.quaternion).add(aircraft.position));
  }
  get signature(){return [...this.eye.toArray(),...this.at.toArray()].map(x=>x.toFixed(3)).join();}
}
