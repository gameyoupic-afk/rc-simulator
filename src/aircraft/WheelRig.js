import {Matrix3,Matrix4,Quaternion,Vector3} from 'three';

const UP=new Vector3(0,1,0),MAX_LIFT=.06,EPSILON=.00005;
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));

// Share of the strut travel followed by a point near one wheel. Region values
// are metres around the contact point: X half width, Z half width, height that
// moves as a rigid tyre, height where the fixed airframe begins.
export function wheelWeight(dx,height,dz,[halfX,halfZ,rigid,fixed]){
  if(Math.abs(dx)>halfX||Math.abs(dz)>halfZ||height>=fixed)return 0;
  const t=clamp((fixed-height)/(fixed-rigid),0,1);
  return t*t*(3-2*t);
}
// The physics compresses each strut, but the supplied meshes are merged and
// would push their tyres through the ground by the same distance. Move the
// actual tyre vertices up by the solved compression. Visual only: CG, velocity
// and contact forces are never changed here.
export class WheelRig {
  constructor(aircraft,flight,regions){
    this.aircraft=aircraft;this.flight=flight;
    this.lifts=flight.wheels.map(()=>new Vector3());
    this.applied=flight.wheels.map(()=>new Vector3());
    this.regions=flight.wheels.map(w=>regions[w.steers?'steering':'main']);
    this.tyres=flight.wheels.map(w=>w.arm.clone());
    aircraft.userData.tyres=this.tyres;
    this.skins=null;this.inverse=new Quaternion();this.local=new Vector3();
  }
  bind(){
    this.skins=[];
    this.aircraft.updateMatrixWorld(true);
    const inverse=this.aircraft.matrixWorld.clone().invert(),p=new Vector3(),seen=new Set();
    this.aircraft.levels[0].object.traverse(mesh=>{
      const position=mesh.isMesh&&mesh.geometry.attributes.position;
      if(!position||mesh.userData.propCoverage||seen.has(position))return;
      seen.add(position);
      const toBody=new Matrix4().multiplyMatrices(inverse,mesh.matrixWorld);
      const points=[];
      for(let i=0;i<position.count;i++){
        p.fromBufferAttribute(position,i);
        const rest=p.clone();p.applyMatrix4(toBody);
        this.flight.wheels.forEach(({arm},wheel)=>{
          const weight=wheelWeight(p.x-arm.x,p.y-arm.y,p.z-arm.z,this.regions[wheel]);
          if(weight>0)points.push({i,wheel,weight,rest});
        });
      }
      if(points.length)this.skins.push({position,points,toMesh:new Matrix3().setFromMatrix4(toBody.invert())});
    });
  }
  // Measure the tyres while every gear leg is still in its modelled position.
  prepare(){if(!this.skins&&this.aircraft.userData.loaded)this.bind();}
  update(flight=this.flight){
    if(!this.aircraft.userData.loaded)return;
    this.prepare();
    this.inverse.copy(flight.quaternion).conjugate();
    let moved=false;
    flight.wheels.forEach((w,k)=>{
      const lift=this.lifts[k].copy(w.sought?.surface.normal??UP).applyQuaternion(this.inverse)
        .multiplyScalar(flight.crashed?0:clamp(w.compression,0,MAX_LIFT));
      this.tyres[k].copy(w.arm).add(lift);
      const rest=lift.lengthSq()===0&&this.applied[k].lengthSq()>0;
      if(rest||lift.distanceTo(this.applied[k])>EPSILON)moved=true;
    });
    if(!moved)return;
    this.lifts.forEach((lift,k)=>this.applied[k].copy(lift));
    for(const {position,points,toMesh} of this.skins){
      const offsets=this.applied.map(l=>this.local.copy(l).applyMatrix3(toMesh).clone());
      for(const {i,wheel,weight,rest} of points){
        const o=offsets[wheel];
        position.setXYZ(i,rest.x+o.x*weight,rest.y+o.y*weight,rest.z+o.z*weight);
      }
      position.needsUpdate=true;
    }
  }
}
