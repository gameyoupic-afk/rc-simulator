import * as THREE from 'three';
import { world, local, onRoad, zone, hillHeight, bridge, skew, channel, arterial, roads, wetlands, rng } from './SagotRiLayout.js';
import { plantVegetation } from './SagotRiVegetation.js';
export { updateSagotVegetationWind } from './SagotRiVegetation.js';
export { SAGOT_MAP_CALIBRATION, SAGOT_ZONE_ANCHORS } from './SagotRiLayout.js';

const colors = {
  grass:0x868b51, wet:0x68753f, field:0x90904e, soil:0xa08863, fill:0xbfa87c, rice:0x9caa63,
  road:0x555554, concrete:0xa19d91, water:0x587d78, forest:0x425632, white:0xe4e0ce, stripe:0xdeae52
};
const M = Object.fromEntries(Object.entries(colors).map(([name,color]) =>
  [name,new THREE.MeshStandardMaterial({name,color,roughness:name==='water' ? 0.28 : 0.95})]));

// The wearing layer and its paint are separated by centimetres. Bias these
// surfaces toward the viewer to prevent flicker from distant, low viewpoints.
for(const [key,units] of Object.entries({road:-2,white:-4,stripe:-4})) {
  M[key].polygonOffset=true;
  M[key].polygonOffsetUnits=units;
}

function mesh(parent, geometry, key, name, surface) {
  const m = new THREE.Mesh(geometry,M[key]);
  m.name = name;
  m.receiveShadow = true;
  if (surface) m.userData.airfieldSurface = surface;
  parent.add(m);
  return m;
}

function polygon(parent, ring, key, height, name, surface=key) {
  const shape = new THREE.Shape(ring.map(p => {
    const [x,z] = world(...p);
    return new THREE.Vector2(x,-z);
  }));
  const m = mesh(parent,new THREE.ShapeGeometry(shape),key,name,surface);
  m.rotation.x = -Math.PI/2;
  m.position.y = height;
  return m;
}

function geometry(vertices, indices) {
  const uv = [];
  for(let i=0;i<vertices.length;i+=3) uv.push(vertices[i],-vertices[i+2]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(vertices,3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv,2));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

// Width in metres. Offset the two edges in the local plane before rotating to world.
function ribbon(parent, points, width, key, y, name, surface, offset=0) {
  const v=[], ids=[];
  points.forEach(([u,w,h=y],i) => {
    const a=points[Math.max(0,i-1)], b=points[Math.min(i+1,points.length-1)];
    const du=b[0]-a[0], dw=b[1]-a[1], length=Math.hypot(du,dw);
    for(const side of [-1,1]) {
      const d=(offset+side*width/2)/length;
      const [x,z]=world(u-dw*d,w+du*d);
      v.push(x,h,z);
    }
    const j=2*i;
    if(i) ids.push(j-2,j-1,j,j,j-1,j+1);
  });
  return mesh(parent,geometry(v,ids),key,name,surface);
}

function terrain(parent) {
  const ground = new THREE.CircleGeometry(800,128);
  const p=ground.attributes.position;
  for(let i=0;i<p.count;i++) ground.attributes.uv.setXY(i,p.getX(i),p.getY(i));
  const base=mesh(parent,ground,'grass','800m radius base terrain','grass');
  base.rotation.x=-Math.PI/2;
  base.position.y=-0.16;
  const [cx,cz] = world(...zone(17));
  const vertices=[], ids=[], n=72;
  for(let j=0;j<=n;j++) for(let i=0;i<=n;i++) {
    const x=cx+(i/n-0.5)*700, z=cz+(j/n-0.5)*600;
    vertices.push(x,hillHeight(x,z)-0.22,z);
    if(i<n && j<n) {
      const a=j*(n+1)+i,b=a+1,c=a+n+1,d=c+1;
      ids.push(a,c,b,b,c,d);
    }
  }
  // Remove subsurface triangles so the contact query can skip the plain entirely.
  const exposed=[];
  for(let i=0;i<ids.length;i+=3) {
    const a=ids[i], b=ids[i+1], c=ids[i+2];
    if(Math.max(vertices[a*3+1],vertices[b*3+1],vertices[c*3+1])>-0.16) exposed.push(a,b,c);
  }
  const hill=geometry(vertices,exposed);
  const bounds=new THREE.Box3(), point=new THREE.Vector3();
  for(const index of exposed) bounds.expandByPoint(point.fromBufferAttribute(hill.attributes.position,index));
  hill.boundingBox=bounds;
  hill.boundingSphere=bounds.getBoundingSphere(new THREE.Sphere());
  mesh(parent,hill,'forest','Zone 17 provisional 50m hill relief','grass');
}

function smoothRoad(points) {
  // Round corners while keeping tangents within the same provisional corridor.
  const result=[points[0]];
  for(let i=1;i<points.length-1;i++) {
    const a=new THREE.Vector2(...points[i-1]), b=new THREE.Vector2(...points[i]);
    const c=new THREE.Vector2(...points[i+1]);
    const reach=Math.min(14,a.distanceTo(b)*0.44,b.distanceTo(c)*0.44);
    const start=a.sub(b).setLength(reach).add(b);
    const end=c.sub(b).setLength(reach).add(b);
    const bend=new THREE.QuadraticBezierCurve(start,b,end);
    for(const p of bend.getPoints(5)) result.push(p.toArray());
  }
  result.push(points[points.length-1]);
  return result;
}

function waterRoads(parent) {
  const near=channel.map(([u,a])=>[u,a]), far=channel.map(([u,,b])=>[u,b]);
  polygon(parent,[...near,...[...far].reverse()],'water',-0.035,'main river channel');
  polygon(parent,[...near,...near.map(([u,v])=>[u,v-19]).reverse()],'wet',-0.06,'north riverbank wetland','wetland');
  polygon(parent,[...far,...far.map(([u,v])=>[u,v+22]).reverse()],'wet',-0.06,'south riverbank wetland','wetland');

  const ditch=[[-176,15],[178,15]];
  ribbon(parent,ditch,3.2,'soil',-0.045,'drainage banks','ground');
  ribbon(parent,ditch,1.5,'water',-0.018,'small drainage ditch 15m south-east of runway','water');
  const mainRoad=smoothRoad(arterial);
  ribbon(parent,mainRoad,21,'concrete',0.015,'parallel south-east arterial embankment road','concrete');
  ribbon(parent,mainRoad,17.5,'road',0.045,'arterial asphalt','road');
  for(const side of [-1,1]) {
    ribbon(parent,mainRoad,0.18,'white',0.055,'edge line',null,side*8.4);
    ribbon(parent,mainRoad,0.12,'stripe',0.055,'centre line',null,side*0.13);
  }
  for(const [width,path] of roads) ribbon(parent,smoothRoad(path),width,'road',0.02,'local road','road');
  createBridge(parent);
}

function createBridge(parent) {
  const group = new THREE.Group();
  group.name = 'Namyang river bridge (approximate placement)';
  group.userData = {...bridge};
  const [x,z]=world(...bridge.center);
  group.position.set(x,0,z);
  const [ex,ez]=world(Math.sin(skew),Math.cos(skew));
  group.rotation.y=Math.atan2(ex,ez);
  parent.add(group);
  const {widthM:w, deckLengthM:length, deckTopM:top, nearRampM, overallLengthM}=bridge;
  function box(width,h,d,u,y,t,key,name,surface) {
    const m=mesh(group,new THREE.BoxGeometry(width,h,d),key,name,surface);
    m.position.set(u,y,t);
    m.castShadow=true;
    return m;
  }
  box(w,0.9,length,0,top-0.45,0,'concrete','bridge deck','bridge');
  box(w-0.48,0.045,length,0,top+0.0225,0,'road','bridge asphalt','bridge');
  box(0.14,0.012,length,0,top+0.052,0,'stripe','bridge centre line');
  for(const sign of [-1,1]) {
    box(0.22,0.82,length,sign*(w/2-0.11),top+0.41,0,'white','guardrail','obstacle');
    box(0.55,0.65,length,sign*3.2,top-1.22,0,'concrete','girder');
    const dx=sign<0 ? nearRampM : overallLengthM-length-nearRampM;
    const end=sign*length/2, outer=end+sign*dx, y=sign<0 ? 0.065 : 0.03;
    // Solid wedge. Top face matches the wearing surface and both girders sit on the abutment.
    const p=[], idx=[];
    for(const [t,h] of [[end,top+0.045],[outer,y]]) {
      for(const u of [-w/2,w/2]) p.push(u,h,t,u,-0.2,t);
    }
    idx.push(0,4,2,2,4,6, 0,1,4,4,1,5, 2,6,3,3,6,7, 0,2,1,1,2,3, 4,5,6,5,7,6);
    if(sign<0) idx.reverse();
    const ramp=mesh(group,geometry(p,idx).toNonIndexed(),'road','bridge land approach','road');
    ramp.geometry.computeVertexNormals();
    const grade=Math.atan((top+0.045-y)/dx)*sign;
    const mid=(end+outer)/2;
    const h=(top+0.045+y)/2;
    const slopeLength=dx/Math.cos(grade);
    for(const edge of [-1,1]) {
      const curb=box(0.22,0.31,slopeLength,edge*(w/2-0.11),h+0.12,mid,'concrete','approach kerb','concrete');
      curb.rotation.x=grade;
    }
    const centre=box(0.14,0.012,slopeLength,0,h+0.008,mid,'stripe','approach centre line');
    centre.rotation.x=grade;
    box(w,top-1.32,1.8,0,(top-1.32)/2-0.23,end-sign*0.9,'concrete','abutment','obstacle');
  }
  // Illustrative supports only. Neither count, section nor spacing is surveyed.
  for(let i=-3;i<=3;i++) {
    const t=i*length/8;
    if(i===-2) continue; // Keep the arterial clear beneath this provisional span.
    box(w-0.5,0.58,1.9,0,top-1.84,t,'concrete','provisional pier cap','obstacle');
    for(const side of [-1,1]) {
      const pillar=mesh(group,new THREE.CylinderGeometry(0.78,0.93,top-1.89,12),'concrete','provisional pier','obstacle');
      pillar.position.set(side*2.8,(top-2.37)/2,t);
      pillar.castShadow=true;
    }
  }
}

function fields(parent) {
  const plots = [
    [1,110,55,'soil'],[2,75,50,'wet'],[3,82,74,'field'],[7,350,35,'wet'],[16,45,50,'soil'],
    [22,102,70,'field'],[23,85,58,'field'],[24,68,80,'field'],[25,95,80,'field'],[26,128,116,'fill'],
    [28,250,142,'wet'],[29,95,98,'fill'],[30,112,68,'soil'],[35,204,116,'wet']
  ];
  for(const [id,width,depth,key] of plots) {
    const [u,v]=zone(id), l=u-width/2, r=u+width/2, a=v-depth/2, b=v+depth/2;
    polygon(parent,[[l,a+4],[r-2,a],[r,b-6],[l+4,b]],key,-0.14+id*0.001,'Zone '+id,'ground');
  }
  for(const [id,cols,rows,w,h] of [[15,4,1,58,63],[32,3,2,48,55],[34,2,5,62,65],[21,3,2,20,16]]) {
    const [u,v]=zone(id);
    for(let i=0;i<cols;i++) for(let j=0;j<rows;j++) {
      const x=u+(i-cols/2)*w, z=v+(j-rows/2)*h;
      polygon(parent,[[x,z],[x+w-2,z+0.5],[x+w-1,z+h-2],[x,z+h-2]],
        (i+j)%3===1?'field':'rice',-0.097+id*0.0005,'Zone '+id+' paddy','ground');
    }
  }
  for(const [id,ring] of wetlands) {
    const [cx,cz]=zone(id);
    const bank=ring.map(([x,z])=>[x+(x-cx)*0.036,z+(z-cz)*0.105]);
    polygon(parent,bank,'wet',-0.072+id*0.0004,'Zone '+id+' margin','wetland');
    polygon(parent,ring,'water',-0.032,'Zone '+id+' water');
  }
  const rand = rng(809);
  for(const [u,v,w,h,key,name] of [[126,32,38,12,'fill','zone 8 sandbar'],[173,46,32,10,'fill','zone 8 sandbar'],[...zone(9),50,25,'field','zone 9 central island']]) {
    const ring=Array.from({length:16},(_,i)=>{
      const t=i*Math.PI/8;
      return [u+Math.cos(t)*w*(0.44+rand()*0.08),v+Math.sin(t)*h*(0.43+rand()*0.1)];
    });
    polygon(parent,ring,key,0.005,name,'ground');
  }
  const [a,b]=zone(27);
  ribbon(parent,[[a-50,b+2],[a,b],[a+63,b+9]],1.25,'water',-0.048,'Zone 27 field ditch','water');
  const [u,v]=zone(36);
  for(let i=-1;i<=1;i++) ribbon(parent,[[u-25,v+18*i],[u+25,v+18*i]],15,'water',-0.04,'Zone 36 tank','water');
}

// Structures, roofing and footprints are schematic. Use a single draw per family
// and record a conservative collision volume instead of raycasting every window.
function buildings(parent) {
  const blocks=[], obstacles=[], gables=[], rand=rng(553);
  function block(x,y,z,w,h,d,color,slope=0) {
    blocks.push({x,y,z,w,h,d,color,slope});
  }
  function house(x,z,w,h,d,factory=false) {
    const base=Math.max(-0.14,hillHeight(x,z)-0.22);
    const roof=factory ? 0x748c96 : [0x665f57,0x626d74,0x965742,0x746f60][Math.floor(rand()*4)];
    const top=base+h;
    block(x,base+h/2-0.5,z,w,h+1,d,factory ? 0xcac7bd : 0xd2c6a9);
    const slope=factory ? 0.075 : 0.35;
    const rise=Math.tan(slope)*d/2;
    const cover=(d/2+0.54)/Math.cos(slope);
    for(const face of [-1,1]) {
      block(x,top+rise/2,z+face*d/4,w+0.8,0.23,cover,roof,face*slope);
    }
    for(const side of [-1,1]) {
      const g=x+side*w/2;
      gables.push(g,top,z-side*d/2,g,top+rise,z,g,top,z+side*d/2);
    }
    block(x,top+rise+0.1,z,w+1,0.17,0.33,roof);
    if(factory) {
      // Structural bays, roof vents and loading doors are illustrative.
      for(let bay=0;bay<12;bay++) {
        const px=x+w*((bay+0.5)/12-0.5);
        for(const face of [-1,1]) {
          const wall=z+face*(d/2+0.12);
          block(px-w/24,base+h*0.5,wall,0.23,h,0.32,0x8e8d83);
          block(px,top-h*0.37,wall,w*0.067,0.2,0.25,0xbac6c4);
          block(px,top-h*0.37,wall,0.18,h*0.24,0.24,0xbac6c4);
          if(bay%3===0) {
            block(px,base+h*0.19,wall,w*0.059,h*0.38,0.15,0x7b868b);
            block(px,base+h*0.4,wall,w*0.073,0.17,2.5,0x5b686e);
          }
        }
        if(bay%2) block(px,top+rise+0.35,z,2.1,0.85,2.3,0x8c9896);
      }
      for(const side of [-1,1]) {
        block(x,top-0.37,z+side*(d/2+0.06),w,0.48,0.22,0x586b71);
        block(x,base+0.42,z+side*(d/2+0.06),w,0.86,0.22,0x666961);
      }
    }
    for(const side of [-1,1]) {
      for(let i=0;i<(factory?12:2);i++) {
        const dx=(i+0.5)/(factory?12:2)-0.5;
        block(x+dx*w,top-h*0.37,z+side*d*0.5,w*(factory?0.065:0.23),h*0.24,0.22,0x394952);
      }
    }
    obstacles.push([x,z,w+0.65,d+0.65,top+rise+0.2]);
  }
  for(const [id,count,h,w,d] of [[18,8,5,190,150],[19,9,4,180,140],[31,5,5,95,80]]) {
    const [cx,cz]=world(...zone(id));
    for(let i=0;i<count;i++) {
      const x=cx+(i%3-1)*w/4, z=cz+(Math.floor(i/3)-(Math.ceil(count/3)-1)/2)*d/4;
      const [u,v]=local(x,z);
      for(const [du,dv] of [[0,0],[0,-15],[0,15],[15,0],[-15,0],[15,-17],[-15,17]]) {
        if(onRoad(u+du,v+dv,5.8)) continue;
        const [px,pz]=world(u+du,v+dv);
        if(obstacles.some(([tx,tz])=>Math.abs(px-tx)<9 && Math.abs(pz-tz)<9)) continue;
        house(px,pz,6+i%2,h,7);
        break;
      }
    }
  }
  const [fx,fz]=world(...zone(37));
  house(fx,fz,110,13,45,true);
  house(fx-15,fz+36,45,7,24,true);
  for(let i=0;i<3;i++) {
    const tank=mesh(parent,new THREE.CylinderGeometry(7.5,7.5,10.2,20),'white','factory tank','obstacle');
    tank.position.set(fx+18+i*18,4.9,fz-33);
    tank.castShadow=true;
  }
  block(fx+34,2,fz-24,70,1.1,3,0x477e91);
  const [cx,cz]=world(...zone(33));
  for(let i=0;i<30;i++) {
    const x=cx+(i%10-4.5)*9,z=cz+(Math.floor(i/10)-1)*11;
    const base=Math.max(-0.14,hillHeight(x,z)-0.22);
    block(x,base+1.15,z,3,3,8,0xe2e0d5);
    block(x,base+1.6,z,3.04,0.62,5,0x37434a);
    obstacles.push([x,z,3,8,base+2.65]);
  }
  house(cx-17,cz-22,22,4,11);
  house(cx+17,cz-22,19,4,9);
  mesh(parent,geometry(gables,Array.from({length:gables.length/3},(_,i)=>i)),'white','Roof gables');
  const batch=new THREE.InstancedMesh(new THREE.BoxGeometry(),new THREE.MeshStandardMaterial(),blocks.length);
  const m=new THREE.Matrix4(), c=new THREE.Color(), scale=new THREE.Vector3();
  blocks.forEach(({x,y,z,w,h,d,color,slope},i)=>{
    batch.setMatrixAt(i,m.makeRotationX(slope).scale(scale.set(w,h,d)).setPosition(x,y,z));
    batch.setColorAt(i,c.setHex(color));
  });
  batch.name='Provisional buildings, caravans and factory';
  batch.userData.collisionBoxes=obstacles;
  batch.castShadow=batch.receiveShadow=true;
  parent.add(batch);
}

export function createSagotRiEnvironment(scene) {
  const root=new THREE.Group();
  root.name='Sagot-ri environment layers';
  scene.add(root);
  terrain(root);
  waterRoads(root);
  fields(root);
  buildings(root);
  plantVegetation(root);
  return root;
}
