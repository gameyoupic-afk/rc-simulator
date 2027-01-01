import {BufferGeometry,Matrix4,Mesh,Vector3} from 'three';

// Shows broken parts on the supplied meshes without depending on node names.
// Regions are metres in the body frame around the points that physics uses.
// Triangles of a broken part leave the draw index and can be taken over by a
// loose fragment. Source geometry and textures stay untouched; reset() restores
// the original index.
export function regionOf(flight){
  const p=flight.p,g=p.geometry,semi=g.wingspan_m/2;
  const shown=flight.config.model_asset.visual_propeller;
  const hub=shown?new Vector3(...shown.hub_xyz).sub(flight.cg):flight.thrustArm;
  const radius=flight.motor.isEDF?0:shown?.visual_radius_m??flight.motor.diameter/2;
  const bottom=Math.min(...flight.wheels.map(w=>w.arm.y));
  const belly=flight.airframePoints.find(a=>a.part==='body')?.arm.y??bottom+.1;
  // Cut just behind the spinner, or ahead of a jet's nose leg.
  const noseZ=radius?hub.z+.07:Math.min(...flight.wheels.map(w=>w.arm.z))-.05,tailZ=g.length_m*.36;
  return (x,y,z)=>{
    if(radius&&Math.abs(z-hub.z)<.045&&Math.hypot(x-hub.x,y-hub.y)>radius*.42)return 'prop';
    for(let i=0;i<flight.wheels.length;i++){
      const {arm,radius:r,steers}=flight.wheels[i];
      const reach=steers&&arm.z>0?r*3.2:.085,top=steers&&arm.z>0?arm.y+r*3:Math.max(arm.y+r*2+.005,belly-.012);
      if(y<top&&Math.abs(z-arm.z)<reach&&(steers?Math.abs(x-arm.x)<.05:x*arm.x>0&&Math.abs(x)>.02))return 'wheel'+i;
    }
    if(Math.abs(x)>semi*.55&&z<tailZ)return x<0?'left':'right';
    if(z>tailZ&&(Math.abs(x)>.06||y>hub.y+.05))return 'tail';
    if(z<noseZ)return 'nose';
    return '';
  };
}
// Parts that come off. A cracked belly or canopy stays attached.
const loose=['prop','wheel0','wheel1','wheel2','left','right','nose','tail'];

export class DamageRig {
  constructor(aircraft,flight){
    this.aircraft=aircraft;this.flight=flight;this.skins=null;this.mask=0;this.shed=null;
  }
  bind(){
    this.skins=[];
    // Regions describe the modelled pose: folded gear and deflected surfaces
    // go back to it while the triangles are sorted.
    const posed=[];
    this.aircraft.levels[0].object.traverse(node=>{
      const {rest}=node.userData;if(!rest)return;
      posed.push([node,node.position.clone(),node.quaternion.clone()]);
      node.position.copy(rest.position);node.quaternion.copy(rest.quaternion);
    });
    this.aircraft.updateWorldMatrix(true,true);
    const inverse=this.aircraft.matrixWorld.clone().invert(),region=regionOf(this.flight),a=new Vector3(),b=new Vector3(),c=new Vector3();
    this.aircraft.levels[0].object.traverse(mesh=>{
      if(!mesh.isMesh||mesh.userData.propCoverage||!mesh.geometry.attributes.position)return;
      const {geometry}=mesh,position=geometry.attributes.position,source=geometry.index?.array;
      const matrix=new Matrix4().multiplyMatrices(inverse,mesh.matrixWorld),count=source?.length??position.count,parts=new Map();
      for(let i=0;i<count;i+=3){
        const tri=source?[source[i],source[i+1],source[i+2]]:[i,i+1,i+2];
        a.fromBufferAttribute(position,tri[0]);b.fromBufferAttribute(position,tri[1]);c.fromBufferAttribute(position,tri[2]);
        a.add(b).add(c).divideScalar(3).applyMatrix4(matrix);
        const id=region(a.x,a.y,a.z);
        if(!parts.has(id))parts.set(id,[]);
        parts.get(id).push(...tri);
      }
      if(parts.size>1||!parts.has(''))this.skins.push({mesh,geometry,original:geometry.index,parts});
    });
    for(const [node,position,quaternion] of posed){node.position.copy(position);node.quaternion.copy(quaternion);}
    this.aircraft.updateWorldMatrix(true,true);
  }
  // Meshes of one part as they are posed right now, in the body frame.
  pieces(part){
    this.aircraft.updateWorldMatrix(true,true);
    const inverse=this.aircraft.matrixWorld.clone().invert();
    return this.skins.filter(s=>s.parts.has(part)).map(({mesh,geometry,parts})=>{
      const piece=new BufferGeometry();
      for(const [name,attribute] of Object.entries(geometry.attributes))piece.setAttribute(name,attribute);
      piece.setIndex(parts.get(part));
      const skin=new Mesh(piece,mesh.material.clone());
      skin.material.transparent=false;skin.material.opacity=1;
      skin.applyMatrix4(new Matrix4().multiplyMatrices(inverse,mesh.matrixWorld));
      return skin;
    });
  }
  update(flight,live){
    const damage=flight.damage;
    if(!damage||!this.aircraft.userData.loaded)return;
    const mask=damage.mask;
    if(mask!==this.mask){
      if(!this.skins)this.bind();
      const gone=new Set(loose.filter(part=>damage.parts.has(part)));
      for(const part of gone)if(live&&!this.gone?.has(part)){
        const meshes=this.pieces(part);
        if(meshes.length)this.shed?.(part,meshes);
      }
      for(const {geometry,original,parts} of this.skins){
        if(![...parts.keys()].some(part=>gone.has(part)))geometry.setIndex(original);
        else geometry.setIndex([...parts].filter(([part])=>!gone.has(part)).flatMap(([,faces])=>faces));
      }
      this.gone=gone;this.mask=mask;
    }
    if(damage.parts.has('prop'))this.aircraft.traverse(o=>{if(o.userData.propCoverage)o.visible=false;});
  }
}
