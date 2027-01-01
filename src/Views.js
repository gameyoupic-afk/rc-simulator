import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { SAGOT_AIRFIELD } from './airfields/SagotRiAirfield.js';
import { world } from './airfields/SagotRiLayout.js';

const clamp=THREE.MathUtils.clamp;
export class Views {
  constructor(camera,canvas,flight) {
    this.camera=camera;
    this.flight=flight;
    this.orbit=new OrbitControls(camera,canvas);
    this.orbit.minDistance=.8;
    this.orbit.maxDistance=2100;
    this.orbit.maxPolarAngle=Math.PI*.496;
    this.orbit.enableDamping=true;
    this.tmp=new THREE.Vector3();
    this.offset=new THREE.Vector3();
    this.up=new THREE.Vector3(0,1,0);
    const {u,pilotV}=SAGOT_AIRFIELD.lineup;
    const [x,z]=world(u,pilotV);
    this.station=new THREE.Vector3(x,1.68+.065,z);
    this.set(2);
    canvas.addEventListener('wheel',e=>{
      if(this.mode!==2)return;
      e.preventDefault();
      this.zoom=clamp(this.zoom*Math.exp(e.deltaY*.001),.64,6);
    },{passive:false});
    canvas.addEventListener('pointerdown',e=>{
      if(this.mode!==2)return;
      canvas.setPointerCapture(e.pointerId);
      this.drag=e.pointerId;
    });
    canvas.addEventListener('lostpointercapture',()=>this.drag=null);
    canvas.addEventListener('pointermove',e=>{
      if(e.pointerId!==this.drag||this.mode!==2)return;
      this.pan-=e.movementX*.006;
      this.elevation=clamp(this.elevation+e.movementY*.005,.05,1.45);
    });
  }
  set(mode) {
    this.mode=mode;
    this.camera.up.copy(this.up);
    this.drag=null;
    this.orbit.enabled=mode===4;
    this.angle=1.46;
    this.elevation=.158;
    this.zoom=1;
    this.pan=0;
    if(mode===4){
      this.orbit.reset();
      this.camera.position.set(350,440,420);
      this.orbit.target.set(0,0,0);
      this.orbit.update();
    }
    this.update(1);
  }
  update(dt,breakup) {
    const {camera:c,flight:f,tmp,offset}=this;
    const wreck=breakup?.active;
    const p=wreck?breakup.focus:f.position;
    let fov=42;
    if(this.mode===1) {
      c.position.copy(this.station);
      // Include the opposite windsock above the model during the lineup.
      const distance=c.position.distanceTo(p);
      const close=1-THREE.MathUtils.smoothstep(distance,5,12);
      const elevation=Math.atan2(p.y-this.station.y,Math.hypot(p.x-this.station.x,p.z-this.station.z));
      c.lookAt(tmp.copy(p).addScaledVector(this.up,close*.92));
      fov=clamp(245/Math.sqrt(distance+5),7,38+close*5);
      if(f.config&&elevation>.14){
        // Frame the pilot's local horizon whenever geometry permits it; PIP keeps
        // orientation discernible at distance even when the main view is widened.
        const aim=Math.sin(elevation*.45)*distance;
        c.lookAt(tmp.copy(p).setY(this.station.y+aim));
        fov=Math.min(112,Math.max(fov,elevation*180/Math.PI*1.24+8));
      }
    }else if(wreck && (this.mode===2 || this.mode===3)){
      // Keep the fragments in frame, including after losing the FPV camera.
      const v=f.impact.velocity;
      const yaw=Math.atan2(-v.x,-v.z)-.56+this.pan;
      const distance=Math.max(2.1,1.95*breakup.radius+1.2)*this.zoom;
      offset.setFromSphericalCoords(distance,1.06,yaw);
      c.up.copy(this.up);
      c.position.lerp(tmp.copy(p).add(offset),1-Math.exp(-dt*10));
      c.position.y=Math.max(p.y+.34,c.position.y);
      c.lookAt(p);
      fov=49;
    }else if(this.mode===2){
      // Use the motion vector through rolls to keep the horizon steady.
      const speed=f.velocity.length();
      const blend=THREE.MathUtils.smoothstep(speed,0,12);
      if(speed>4) tmp.copy(f.velocity).normalize();
      else tmp.set(0,0,-1).applyQuaternion(f.quaternion);
      const yaw=Math.atan2(-tmp.x,-tmp.z)+this.angle*(1-blend)+this.pan;
      const tilt=clamp(this.elevation-Math.asin(clamp(tmp.y,-1,1))*.65,-.85,1.51);
      const distance=(2.1+blend*2.42)*this.zoom;
      offset.setFromSphericalCoords(distance,Math.PI/2-tilt,yaw);
      offset.y=Math.max(.14-p.y+.16,offset.y);
      if(dt>=1 || !this.lastOffset)this.lastOffset=offset.clone();
      else this.lastOffset.lerp(offset,1-Math.exp(-dt*8));
      c.position.copy(p).add(this.lastOffset);
      c.position.y=Math.max(.29,c.position.y);
      c.lookAt(tmp.copy(p).addScaledVector(this.up,.32-blend*.065));
      fov=44+blend*5;
    }else if(this.mode===3){
      c.position.set(0,.115,-.12).applyQuaternion(f.quaternion).add(p);
      c.quaternion.copy(f.quaternion);
      fov=78;
    }else {
      this.orbit.update();
      fov=48;
    }
    // Leave room for the camera toolbar on short landscape screens.
    if(!wreck && (this.mode===1||this.mode===2) && c.aspect>=1 && this.orbit.domElement.clientHeight<=500){
      fov+=8*(1-THREE.MathUtils.smoothstep(p.distanceTo(this.station),5,12));
    }
    if(c.aspect<1 && this.mode!==3) fov=Math.min(95,fov/c.aspect);
    c.near=this.mode===4?clamp(c.position.y*.004,.07,3):.045;
    c.fov=dt>=1?fov:THREE.MathUtils.damp(c.fov,fov,7,dt);
    c.updateProjectionMatrix();
  }
}
