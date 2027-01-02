import {BufferAttribute,Mesh,Vector3} from 'three';
import {cut,discard,restPose,sortTriangles,toBody} from './MeshPieces.js';

// Shows broken parts on the supplied meshes without depending on node names.
// Regions are metres in the body frame around the points that physics uses.
// The draw index is sorted by part once, before the flight. A broken part is
// blanked out in its own range, so an impact uploads that range and no more.
export function regionOf(flight){
  const p=flight.p,g=p.geometry,semi=g.wingspan_m/2;
  const shown=flight.config.model_asset.visual_propeller;
  const hub=shown?new Vector3(...shown.hub_xyz).sub(flight.cg):flight.thrustArm;
  const radius=flight.motor.isEDF?0:shown?.visual_radius_m??flight.motor.diameter/2;
  const o=p.local_offsets_threejs,belly=o.airframe_contact_xyz?.body?o.airframe_contact_xyz.body[1]-flight.cg.y:-flight.cg.y*.65;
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
  // Everything slow happens here, long before the first impact.
  prepare(){
    if(this.skins||!this.aircraft.userData.loaded)return;
    this.bind();
    for(const skin of this.skins){
      // A turning propeller fades its blades; a broken one is solid.
      skin.material=skin.mesh.material.clone();skin.material.transparent=false;skin.material.opacity=1;
      skin.pieces=new Map();
      for(const part of loose)if(skin.parts.has(part))skin.pieces.set(part,cut(skin.geometry,skin.parts.get(part)));
    }
  }
  bind(){
    this.skins=[];
    // Regions describe the modelled pose: folded gear and deflected surfaces
    // go back to it while the triangles are sorted.
    const undo=restPose(this.aircraft),region=regionOf(this.flight);
    this.aircraft.levels[0].object.traverse(mesh=>{
      const {geometry}=mesh;
      if(!mesh.isMesh||mesh.userData.propCoverage||!geometry.attributes.position)return;
      const parts=sortTriangles(geometry,toBody(this.aircraft,mesh),region);
      if(parts.size<2&&parts.has(''))return;
      const from=new Map(),hidden=new Set();let at=0;
      if(!geometry.index){const Type=parts.values().next().value.constructor;geometry.setIndex(new BufferAttribute(new Type(geometry.attributes.position.count),1));}
      for(const [id,faces] of parts){geometry.index.array.set(faces,at);from.set(id,at);at+=faces.length;}
      geometry.index.needsUpdate=true;
      this.skins.push({mesh,geometry,parts,from,hidden});
    });
    undo();
  }
  // One mesh of every piece, for drawing them once in advance.
  spares(){return (this.skins??[]).flatMap(s=>[...s.pieces.values()].map(piece=>new Mesh(piece,s.material)));}
  // Meshes of one part as they are posed right now, in the body frame.
  pieces(part){
    this.aircraft.updateWorldMatrix(true,true);
    return this.skins.filter(s=>s.pieces.has(part)).map(({mesh,material,pieces})=>{
      const skin=new Mesh(pieces.get(part),material);
      skin.applyMatrix4(toBody(this.aircraft,mesh));
      return skin;
    });
  }
  release(){
    for(const {material,pieces} of this.skins??[]){material?.dispose();for(const piece of pieces?.values()??[])discard(piece);}
    this.skins=null;
  }
  update(flight,live){
    const damage=flight.damage;
    if(!damage||!this.aircraft.userData.loaded)return;
    const mask=damage.mask;
    if(mask!==this.mask){
      this.prepare();
      const gone=new Set(loose.filter(part=>damage.parts.has(part)));
      for(const part of gone)if(live&&!this.gone?.has(part)){
        const meshes=this.pieces(part);
        if(meshes.length)this.shed?.(part,meshes);
      }
      for(const {geometry,parts,from,hidden} of this.skins)for(const [part,faces] of parts){
        if(hidden.has(part)===gone.has(part))continue;
        const {index}=geometry,at=from.get(part);
        if(gone.has(part)){hidden.add(part);index.array.fill(0,at,at+faces.length);}
        else {hidden.delete(part);index.array.set(faces,at);}
        index.addUpdateRange(at,faces.length);index.needsUpdate=true;
      }
      this.gone=gone;this.mask=mask;
    }
    if(damage.parts.has('prop'))this.aircraft.traverse(o=>{if(o.userData.propCoverage)o.visible=false;});
  }
}
