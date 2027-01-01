import { Box3, BufferGeometry, Group, Matrix4, Mesh, Quaternion, Vector3 } from 'three';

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

// Build once on first impact. Share the original attributes and materials,
// leaving the intact aircraft, its controls and its LOD hierarchy untouched.
function split(aircraft) {
  const parts = new Map();
  const near = aircraft.levels[0].object;
  const config=aircraft.userData.config;
  const partFor=(x,y,z)=>{
    if(!config)return section(x,y,z);
    const p=config.aircraft_physics,g=p.geometry,cg=p.local_offsets_threejs.cg_offset_xyz;
    if(z<-g.length_m*.32-cg[2])return 'nose';
    if(z>g.length_m*.31-cg[2])return 'tail';
    if(y<-cg[1]+.06&&Math.abs(x)>.08)return x<0?'leftGear':'rightGear';
    if(Math.abs(x)>g.wingspan_m*.12)return x<0?'left':'right';
    return 'body';
  };
  near.updateWorldMatrix(true,true);
  const inverse = new Matrix4().copy(aircraft.matrixWorld).invert();
  for (const child of near.children) child.traverseVisible(mesh => {
    if (!mesh.isMesh || mesh.material.transparent) return;
    const geometry = mesh.geometry, p = geometry.attributes.position;
    const indices = geometry.index?.array;
    const transform = new Matrix4().multiplyMatrices(inverse,mesh.matrixWorld);
    const vertices = p.clone().applyMatrix4(transform);
    const buckets = new Map();
    const count = indices?.length ?? p.count;
    for (let i=0; i<count; i+=3) {
      const a=indices?.[i] ?? i, b=indices?.[i+1] ?? i+1, c=indices?.[i+2] ?? i+2;
      const id=partFor((vertices.getX(a)+vertices.getX(b)+vertices.getX(c))/3,
        (vertices.getY(a)+vertices.getY(b)+vertices.getY(c))/3,
        (vertices.getZ(a)+vertices.getZ(b)+vertices.getZ(c))/3);
      if (!buckets.has(id)) buckets.set(id,[]);
      buckets.get(id).push(a,b,c);
    }
    for (const [id,faces] of buckets) {
      if (!parts.has(id)) parts.set(id,{ node:new Group(), bounds:new Box3(), samples:[] });
      const part=parts.get(id);
      const piece=new BufferGeometry();
      for (const [name,attr] of Object.entries(geometry.attributes)) piece.setAttribute(name,attr);
      piece.setIndex(faces);
      const skin=new Mesh(piece,mesh.material);
      skin.castShadow=skin.receiveShadow=true;
      skin.applyMatrix4(transform);
      part.node.add(skin);
      // Retain the outermost vertex in each octant and on each principal
      // axis as inexpensive contact points for the tumbling fragment.
      const directions=[];
      for (let x=-1;x<=1;x++) for (let y=-1;y<=1;y++) for (let z=-1;z<=1;z++) {
        if (x||y||z) directions.push({dir:new Vector3(x,y,z),max:-Infinity,v:new Vector3()});
      }
      for (const index of new Set(faces)) {
        point.fromBufferAttribute(vertices,index);
        part.bounds.expandByPoint(point);
        for (const d of directions) {
          const dot=point.dot(d.dir);
          if (dot>d.max) { d.max=dot; d.v.copy(point); }
        }
      }
      for (const d of directions) part.samples.push(d.v);
    }
  });
  return parts;
}

function fragment(parts, aircraft, impact, severity) {
  const node=new Group(), bounds=new Box3(), samples=[];
  for (const part of parts) bounds.union(part.bounds);
  const center=bounds.getCenter(new Vector3());
  for (const part of parts) {
    part.node.position.copy(center).negate();
    node.add(part.node);
    for (const v of part.samples) samples.push(v.clone().sub(center));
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

function advance(piece,query) {
  const { node,velocity,spin,samples,last,inertia }=piece;
  piece.age+=step;
  const p=node.position;
  velocity.y-=9.81*step;
  velocity.multiplyScalar(.996);
  p.addScaledVector(velocity,step);
  const rate=spin.length();
  if (rate>1e-6) node.quaternion.premultiply(turn.setFromAxisAngle(axis.copy(spin).normalize(),rate*step)).normalize();
  if ((last.x-p.x)**2+(last.z-p.z)**2>.04**2) {
    piece.surface=query.sample(p.x,p.z);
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
    scene.add(this.root);
    this.reset();
  }

  reset() {
    this.root.clear();
    this.pieces=[];
    this.elapsed=this.accumulator=this.radius=0;
    this.active=this.settled=false;
  }

  start(aircraft,impact) {
    // A proxy may have been used while the GLB was still downloading.
    if (this.source!==aircraft.levels[0].object.children[0]) {
      this.source=aircraft.levels[0].object.children[0];
      this.parts=split(aircraft);
    }
    const severity=Math.min(1,impact.sink/12+impact.velocity.length()/70);
    const severe=impact.sink>=7 || impact.velocity.length()>=18;
    const attached=[];
    const add=(name,parts)=>{
      const piece=fragment(parts,aircraft,impact,severity);
      piece.node.name=name;
      this.pieces.push(piece);
      this.root.add(piece.node);
    };
    for (const [id,part] of this.parts) {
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
