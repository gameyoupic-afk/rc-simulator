import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { SAGOT_AIRFIELD } from './airfields/SagotRiAirfield.js';
import { world } from './airfields/SagotRiLayout.js';
import { GazeTracker } from './core/GazeTracker.js';
import { LandingZoom,LANDING_ZOOM } from './core/LandingZoom.js';

const clamp=THREE.MathUtils.clamp;
// At 27.5% of screen height from the bottom, horizon NDC y=-.45.
// Prefer this framing wherever the airplane can also remain visible.
export const magnify=(fov,zoom)=>zoom===1?fov:2*THREE.MathUtils.radToDeg(Math.atan(Math.tan(THREE.MathUtils.degToRad(fov/2))/zoom));
export function losFrame(distance,elevation,zoom=1,run=0,land=0){
  // Zoom before aiming, so that the horizon keeps its place on the screen.
  let fov=magnify(THREE.MathUtils.lerp(50,18,THREE.MathUtils.smoothstep(distance,8,160)),zoom);
  // A takeoff run leads away from the pilot: do not widen while steering it.
  fov=THREE.MathUtils.lerp(fov,Math.min(fov,LANDING_ZOOM.run),run);
  // The normal view widens from 18 to 50 degrees as the aircraft comes in, which
  // swallows a fixed magnification. A landing keeps the long lens instead.
  const framed=clamp(2*THREE.MathUtils.radToDeg(Math.atan(LANDING_ZOOM.span/2/Math.max(distance,1))),LANDING_ZOOM.narrow,LANDING_ZOOM.wide);
  fov=THREE.MathUtils.lerp(fov,Math.min(fov,framed),land);
  const half=THREE.MathUtils.degToRad(fov*.5);
  const horizonAim=Math.atan(.45*Math.tan(half));
  const pitch=clamp(horizonAim,elevation-half*.78,elevation+half*.78);
  // Beside the pilot, look down at the airplane: control checks before takeoff.
  const close=1-THREE.MathUtils.smoothstep(distance,6,13);
  return {fov:THREE.MathUtils.lerp(fov,magnify(34,zoom),close),pitch:THREE.MathUtils.lerp(pitch,elevation+.07,close)};
}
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
    this.station=new THREE.Vector3(x,1.65+.065,z);
    this.gazeYaw=new GazeTracker();
    this.gazePitch=new GazeTracker();
    this.landing=new LandingZoom();
    this.set(1);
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
    // Rear quarter from above, so that the wing and tail surfaces stay in sight.
    this.angle=.72;
    this.elevation=.27;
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
  // Depth is stored in fixed steps that grow with distance squared over the near
  // plane. At 4 cm, walls and windows 300 m away fell into the same step and
  // flickered. Move it out as far as the scene in front of the lens allows.
  nearPlane(p,wreck){
    const c=this.camera,range=c.position.distanceTo(this.mode===4?this.orbit.target:p),height=Math.max(0,c.position.y-this.station.y+1.65);
    if(this.mode===1)return clamp((range-1.6)*.4,.06,1);
    if(this.mode===3)return clamp(height*.45,.05,1);
    if(wreck)return .1;
    if(this.mode===2)return clamp(Math.min((range-1.1)*.45,height*.8),.06,1);
    return clamp(Math.min(range*.2,height*.4),.07,3);
  }
  update(dt,breakup) {
    const {camera:c,flight:f,tmp,offset}=this;
    const wreck=breakup?.active;
    const p=wreck?breakup.focus:f.position;
    let fov=42;
    // Switching cameras (dt=1) keeps the current close-up.
    const landing=this.landing.update(f,dt<1?dt:0);
    if(this.mode===1) {
      c.position.copy(this.station);
      const distance=c.position.distanceTo(p);
      const elevation=Math.atan2(p.y-this.station.y,Math.hypot(p.x-this.station.x,p.z-this.station.z));
      const frame=losFrame(distance,elevation,1+(LANDING_ZOOM.pilot-1)*landing,this.landing.run,this.landing.land);
      fov=frame.fov;
      const yaw=Math.atan2(p.x-this.station.x,p.z-this.station.z);
      const a=dt<1?this.gazeYaw.update(yaw,dt):this.gazeYaw.snap(yaw);
      const e=dt<1?this.gazePitch.update(frame.pitch,dt):this.gazePitch.snap(frame.pitch);
      c.lookAt(tmp.set(Math.sin(a)*Math.cos(e),Math.sin(e),Math.cos(a)*Math.cos(e)).add(c.position));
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
      const tilt=clamp(this.elevation+.2*(1-blend)-Math.asin(clamp(tmp.y,-1,1))*.65,-.85,1.51);
      const distance=(2.1+blend*2.42)*this.zoom;
      offset.setFromSphericalCoords(distance,Math.PI/2-tilt,yaw);
      offset.y=Math.max(.14-p.y+.16,offset.y);
      if(dt>=1 || !this.lastOffset)this.lastOffset=offset.clone();
      else this.lastOffset.lerp(offset,1-Math.exp(-dt*8));
      c.position.copy(p).add(this.lastOffset);
      c.position.y=Math.max(.29,c.position.y);
      c.lookAt(tmp.copy(p).addScaledVector(this.up,.1+blend*.155));
      fov=magnify(44+blend*5,1+(LANDING_ZOOM.chase-1)*landing+(LANDING_ZOOM.chaseLand-LANDING_ZOOM.chase)*this.landing.land);
    }else if(this.mode===3){
      c.position.set(0,.115,-.12).applyQuaternion(f.quaternion).add(p);
      c.quaternion.copy(f.quaternion);
      fov=78;
    }else {
      this.orbit.update();
      fov=48;
    }
    // Leave room for the camera toolbar on short landscape screens.
    if(!wreck && this.mode===2 && c.aspect>=1 && this.orbit.domElement.clientHeight<=500){
      fov+=8*(1-THREE.MathUtils.smoothstep(p.distanceTo(this.station),5,12));
    }
    if(c.aspect<1 && this.mode!==3) fov=Math.min(95,fov/c.aspect);
    c.near=this.nearPlane(p,wreck);
    c.fov=dt>=1?fov:THREE.MathUtils.damp(c.fov,fov,7,dt);
    c.updateProjectionMatrix();
  }
}
