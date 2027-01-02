import { Box3, Group, Mesh, Quaternion, Vector3 } from 'three';
import { cut, directions, discard, restPose, sortTriangles, toBody } from './MeshPieces.js';
import { regionOf } from './DamageRig.js';

const step = 1 / 120;
const up = new Vector3(0,1,0);
const point = new Vector3(), arm = new Vector3(), axis = new Vector3();
const turn = new Quaternion();

// Approximate ANGEL seams in metres in the registered body frame.
// Each triangle goes to exactly one piece. Include both stationary prop blades.
function section(x,y,z) {
  if (z < -0.223) return 'nose';
  if (z > 0.39) return 'tail';
  if (y < -0.067 && z < -0.025) return x < 0 ? 'leftGear' : 'rightGear';
  if (Math.abs(x) > 0.079 && z > -0.125) return x < 0 ? 'left' : 'right';
  return 'body';
}

// Cut once, before the flight. Share the original attributes and materials,
// leaving the intact aircraft, its controls and its LOD hierarchy untouched.
// Each section is cut again along the parts that can break off by themselves,
// so that a wreck leaves out whatever had already gone.
function split(aircraft) {
  const near=aircraft.levels[0].object, config=aircraft.userData.config, flight=aircraft.userData.damageRig?.flight;
  const sectionFor=(x,y,z)=>{
    if(!config)return section(x,y,z);
    const p=config.aircraft_physics,g=p.geometry,cg=p.local_offsets_threejs.cg_offset_xyz;
    if(z<-g.length_m*.32-cg[2])return 'nose';
    if(z>g.length_m*.31-cg[2])return 'tail';
    if(y<-cg[1]+.06&&Math.abs(x)>.08)return x<0?'leftGear':'rightGear';
    if(Math.abs(x)>g.wingspan_m*.12)return x<0?'left':'right';
    return 'body';
  };
  const region=flight?regionOf(flight):()=>'', cuts=[], undo=restPose(aircraft);
  near.traverse(mesh => {
    if (!mesh.isMesh || mesh.userData.propCoverage || !mesh.geometry.attributes.position) return;
    const faces=sortTriangles(mesh.geometry,toBody(aircraft,mesh),(x,y,z)=>sectionFor(x,y,z)+'|'+region(x,y,z));
    for (const [name,list] of faces) {
      const [id,part]=name.split('|');
      cuts.push({ id, part, mesh, piece:cut(mesh.geometry,list) });
    }
  });
  undo();
  return cuts;
}
const skin=(piece,material)=>{
  const mesh=new Mesh(piece,material);
  mesh.castShadow=mesh.receiveShadow=true;
  return mesh;
};
function shown(mesh,near) {
  for (let o=mesh; o && o!==near; o=o.parent) if (!o.visible) return false;
  return true;
}
// The pieces in the pose of the impact, without the parts that are gone.
function assemble(cuts,aircraft) {
  const parts=new Map(), near=aircraft.levels[0].object, gone=aircraft.userData.damageRig?.gone;
  aircraft.updateWorldMatrix(true,true);
  for (const { id,part,mesh,piece } of cuts) {
    if (gone?.has(part) || mesh.material.transparent || !shown(mesh,near)) continue;
    if (!parts.has(id)) parts.set(id,{ node:new Group(), bounds:new Box3(), samples:[] });
    const target=parts.get(id), part3=skin(piece,mesh.material), matrix=toBody(aircraft,mesh);
    part3.applyMatrix4(matrix);
    target.node.add(part3);
    for (const s of piece.userData.samples) {
      const v=s.clone().applyMatrix4(matrix);
      target.bounds.expandByPoint(v);target.samples.push(v);
    }
  }
  return parts;
}

function fragment(parts, aircraft, impact, severity) {
  const node=new Group(), bounds=new Box3(), samples=[];
  for (const part of parts) bounds.union(part.bounds);
  const center=bounds.getCenter(new Vector3());
  for (const part of parts) {
    part.node.position.copy(center).negate();
    node.add(part.node);
    for (const v of outermost(part.samples)) samples.push(v.clone().sub(center));
  }
  node.quaternion.copy(aircraft.quaternion);
  node.position.copy(center).applyQuaternion(node.quaternion).add(aircraft.position);
  const spread=center.clone().applyQuaternion(node.quaternion).projectOnPlane(impact.normal);
  const velocity=impact.velocity.clone().projectOnPlane(impact.normal).multiplyScalar(0.29).clampLength(0,6);
  const spin=impact.spin.clone().multiplyScalar(.38).clampLength(0,7);
  const side=Math.sign(center.x);
  velocity.addScaledVector(spread,1.8+severity*2.5)
    .addScaledVector(impact.normal,.35+severity*(1.1+Math.abs(center.z)));
  spin.add(point.set(-center.z*14,side*2,side*6+1.5)
    .applyQuaternion(node.quaternion).multiplyScalar(.5+severity));
  return { node, velocity, spin, samples, age:0, last:new Vector3(Infinity,0,Infinity),
    inertia:Math.max(.002,bounds.getSize(point).lengthSq()/12) };
}

const outermost=points=>directions.map(d=>points.reduce((a,b)=>b.dot(d)>a.dot(d)?b:a));
// A part that came off while the rest of the aircraft is still moving.
function measure(meshes) {
  const node=new Group(), bounds=new Box3(), points=[];
  for (const mesh of meshes) {
    node.add(mesh);
    mesh.castShadow=mesh.receiveShadow=true;
    for (const s of mesh.geometry.userData.samples) {
      const v=s.clone().applyMatrix4(mesh.matrix);
      bounds.expandByPoint(v);points.push(v);
    }
  }
  return { node, bounds, samples:outermost(points) };
}

function advance(piece,query) {
  const { node,velocity,spin,samples,last,inertia }=piece;
  piece.age+=step;
  const p=node.position;
  velocity.y-=9.81*step;
  velocity.multiplyScalar(.996);
  p.addScaledVector(velocity,step);
  const kerb=query.kerbContact?.(p,point.copy(p).addScaledVector(velocity,-step),.03);
  if (kerb) {
    p.addScaledVector(kerb.normal,Math.min(.05,kerb.depth));
    const into=velocity.dot(kerb.normal);
    if (into<0) velocity.addScaledVector(kerb.normal,-1.2*into);
  }
  const pole=query.poleContact?.(point.copy(p).addScaledVector(velocity,-step),p,.1);
  if (pole) {
    p.addScaledVector(pole.normal,Math.min(.05,pole.depth));
    const into=velocity.dot(pole.normal);
    if (into<0) velocity.addScaledVector(pole.normal,-1.2*into);
  }
  const rate=spin.length();
  if (rate>1e-6) node.quaternion.premultiply(turn.setFromAxisAngle(axis.copy(spin).normalize(),rate*step)).normalize();
  if ((last.x-p.x)**2+(last.z-p.z)**2>.04**2) {
    // Ground only. The top of a tree or shrub envelope is not a floor: it used
    // to lift fragments by metres, drop them and lift them again.
    piece.surface=query.sampleGround?.(p.x,p.z) ?? query.sample(p.x,p.z);
    last.copy(p);
    last.y=piece.surface.height ?? 0;
  }
  const surface=piece.surface;
  const normal=surface.normal?.y>.3 ? surface.normal : up;
  if (surface.surface==='water' && p.y<last.y) { node.visible=false; return; }
  const gap=point.subVectors(p,last).dot(normal);
  const localNormal=axis.copy(normal).applyQuaternion(turn.copy(node.quaternion).invert());
  let lowest=Infinity;
  for (const v of samples) {
    const d=v.dot(localNormal);
    if (d<lowest) { lowest=d; arm.copy(v); }
  }
  if (gap+lowest>0) return;
  p.addScaledVector(normal,-gap-lowest);
  arm.applyQuaternion(node.quaternion);
  axis.crossVectors(arm,normal);
  const closing=-velocity.dot(normal)-spin.dot(axis);
  if (closing>0) {
    const impulse=closing*(closing>1?1.24:1)/(1+axis.lengthSq()/inertia);
    velocity.addScaledVector(normal,impulse);
    spin.addScaledVector(axis,impulse/inertia);
  }
  // Sliding and rolling resistance. Dense vegetation stops fragments earlier.
  const tangent=point.copy(velocity).projectOnPlane(normal);
  const drag=surface.surface==='runway' ? 5.8 : 9.5;
  velocity.addScaledVector(tangent,-Math.min(1,drag*step/Math.max(.001,tangent.length())));
  spin.multiplyScalar(.94);
  // Sleep only after sustained ground contact, never in mid-air off a ledge.
  if (piece.age>3 && velocity.lengthSq()<.25) piece.resting=true;
}

export class Breakup {
  constructor(scene,query) {
    this.root=new Group();
    this.root.name='ANGEL wreckage';
    this.focus=new Vector3();
    this.query=query;
    // Never shown. The warm-up draws it once, which builds the shaders and
    // uploads the pieces before the flight.
    this.stock=new Group();
    this.stock.visible=false;
    scene.add(this.root,this.stock);
    this.reset();
  }

  prepare(aircraft) {
    const source=aircraft.levels[0].object.children[0];
    if (this.source===source) return;
    this.release();
    this.source=source;
    this.cuts=split(aircraft);
    const spares=aircraft.userData.damageRig?.spares()??[];
    for (const mesh of spares) mesh.castShadow=mesh.receiveShadow=true;
    this.stock.add(...this.cuts.map(c=>skin(c.piece,c.mesh.material)),...spares);
  }

  release() {
    for (const { piece } of this.cuts??[]) discard(piece);
    this.stock.clear();
    this.cuts=this.source=null;
  }

  reset() {
    this.root.clear();
    this.pieces=[];
    this.loose=[];
    this.looseTime=0;
    this.elapsed=this.accumulator=this.radius=0;
    this.active=this.settled=false;
  }

  // One part leaves a live aircraft. The camera and the flight stay with it.
  shed(aircraft,flight,part,meshes) {
    const { node,bounds,samples }=measure(meshes), center=bounds.getCenter(new Vector3());
    const holder=new Group();
    node.position.copy(center).negate();
    holder.add(node);
    holder.name='loose '+part;
    holder.quaternion.copy(aircraft.quaternion);
    const offset=center.clone().applyQuaternion(aircraft.quaternion);
    holder.position.copy(offset).add(aircraft.position);
    const spin=flight.angularVelocity.clone().applyQuaternion(aircraft.quaternion);
    const velocity=spin.clone().cross(offset).add(flight.velocity).multiplyScalar(.8);
    if (part==='prop') {
      velocity.addScaledVector(offset.clone().setY(0).normalize(),1.5).y+=1.6;
      spin.set(9,14,5);
    } else {
      velocity.y+=.6;
      spin.add(point.set(center.z*9,center.x*6,-center.x*12).applyQuaternion(aircraft.quaternion));
    }
    this.root.add(holder);
    this.loose.push({ node:holder, velocity, spin:spin.clampLength(0,18), samples:samples.map(v=>v.sub(center)), age:0,
      last:new Vector3(Infinity,0,Infinity), inertia:Math.max(.002,bounds.getSize(new Vector3()).lengthSq()/12) });
  }

  updateLoose(dt) {
    this.looseTime=Math.min(.1,this.looseTime+dt);
    while (this.looseTime>=step) {
      this.looseTime-=step;
      for (const piece of this.loose) if (piece.node.visible && !piece.resting) advance(piece,this.query);
    }
  }

  start(aircraft,impact) {
    // Normally done long ago; a proxy may fly while the GLB still downloads.
    this.prepare(aircraft);
    const parts=assemble(this.cuts,aircraft);
    const severity=Math.min(1,impact.sink/12+impact.velocity.length()/70);
    const severe=impact.sink>=7 || impact.velocity.length()>=18;
    const attached=[];
    const add=(name,parts)=>{
      const piece=fragment(parts,aircraft,impact,severity);
      piece.node.name=name;
      this.pieces.push(piece);
      this.root.add(piece.node);
    };
    for (const [id,part] of parts) {
      const separate=id.endsWith('Gear') || id===impact.part || severe ||
        (id==='nose' && impact.part!=='gear');
      if (id==='body'||!separate) attached.push(part);
      else add(id,[part]);
    }
    if (attached.length) add('body',attached);
    this.focus.copy(aircraft.position);
    this.active=true;
  }

  update(dt) {
    if (!this.active || this.settled || dt<=0) return;
    this.accumulator+=dt;
    while (this.accumulator>=step && !this.settled) {
      this.settled=true;
      for (const piece of this.pieces) {
        if (!piece.node.visible || piece.resting) continue;
        advance(piece,this.query);
        if (!piece.resting) this.settled=false;
      }
      this.elapsed+=step;
      this.accumulator-=step;
    }
    const visible=this.pieces.filter(p=>p.node.visible);
    if (!visible.length) return;
    this.focus.set(0,0,0);
    for (const p of visible) this.focus.add(p.node.position);
    this.focus.divideScalar(visible.length);
    this.radius=Math.max(...visible.map(p=>this.focus.distanceTo(p.node.position)));
  }
}
