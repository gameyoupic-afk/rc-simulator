import * as THREE from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {world,local,rng} from './SagotRiLayout.js';
import {land,standDensity} from './SurveyAtlas.js';
import {SAGOT_AIRFIELD} from './SagotRiAirfield.js';
import {reedGeometry,reedSurface,replaceCard} from './SurveyReeds.js';
import {PlantLod} from './PlantLod.js';
import {shadePlant} from './PlantLighting.js';

// Use the surveyed roots and bank clusters, then fill the patchy dry margins.
// The original photo sector is already populated by addReeds. Each entry here
// is an upright clump with a stable root, shared by all three distance levels.
const {lengthM,asphaltWidthM,shoulderWidthM}=SAGOT_AIRFIELD.runway;
const lip=asphaltWidthM/2+shoulderWidthM;
const palette=[0x505934,0x626b39,0x798046,0x8c8451,0x9a875c,0xb29c69];

export function vergeRow([x,,z]){
  const [u,v]=local(x,z);
  return Math.abs(u)<lengthM/2 && Math.abs(v)>=lip && Math.abs(v)<17.5;
}

// Twisted, tapering leaves in several azimuths, not camera-facing sprites.
// The far level retains the same crown volume with wider, fewer leaves.
export function blades(level){
  const count=[49,23,9][level],n=[3,2,1][level];
  const p=[],c=[],indices=[],rand=rng(891);
  for(let i=0;i<count;i++){
    const a=i*2.4+rand()*.55,dx=Math.cos(a),dz=Math.sin(a);
    const h=.39+.61*rand(),r=.29*rand(),lean=.065+.20*rand();
    for(let j=0;j<=n;j++){
      const t=j/n,s=r+lean*t*t,w=[.011,.021,.047][level]*(1-t*t);
      const b=a+.73*t,x=s*dx,z=s*dz,y=h*(1.44*t-.44*t*t);
      const k=p.length/3,l=.18+t*(.69+.49*rand());
      p.push(x-w*Math.sin(b),y,z+w*Math.cos(b));c.push(l,1.04*l,.86*l);
      if(j===n)continue;
      p.push(x+w*Math.sin(b),y+.012,z-w*Math.cos(b));c.push(l*.83,l*.89,l*.73);
      indices.push(k,k+1,k+2);
      if(j+1<n)indices.push(k+1,k+3,k+2);
    }
  }
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(p,3));
  g.setAttribute('color',new THREE.Float32BufferAttribute(c,3));
  g.setAttribute('silk',new THREE.Float32BufferAttribute(new Float32Array(p.length/3),1));
  g.setIndex(indices);g.computeVertexNormals();
  return g;
}

export function addReedRange(root,terrain,reeds){
  const random=rng(90451),cells=new Map(),color=new THREE.Color(),pose=new THREE.Object3D();
  const mat=reedSurface(),stats={beds:0,banks:0,edge:0,plumes:0,cells:0,understory:0};
  const lowLeaves=blades(0);
  const models=[...['foliage','plume'].map((type,i)=>
    mergeGeometries([reedGeometry(type,735-i*201),lowLeaves])),blades(1),blades(2)];
  // Seed heads carry the silhouette of a stand, so they stay at middle distance.
  const plumes=mergeGeometries([reedGeometry('plume',534,true),models[2]]);
  function plant(x,z,h,w,shade,flower,zone,young=false){
    const size=zone==='banks'?96:48;
    const key=[size,Math.floor(x/size),Math.floor(z/size)].join('/');
    if(!cells.has(key))cells.set(key,[[],[],[]]);
    cells.get(key)[young?2:+flower].push([x,terrain.ground(x,z)-.022,z,h,w,shade,random()*6.283,.74+.42*random()]);
    stats[young?'understory':zone]++;
    if(flower)stats.plumes++;
  }
  for(const row of reeds){
    if(replaceCard(row))continue;
    const [x,,z,w,h]=row;
    const [u,v]=local(x,z);
    if(Math.abs(u)<lengthM/2&&Math.abs(v)<lip+.5)continue;
    const id=terrain.kind(x,z),bed=id===land.reed||id===land.lowReed;
    const moisture=standDensity(x,z),fine=standDensity(x*3,z*3);
    const shade=palette[Math.floor(random()*2.7+2*(1-moisture)+fine)];
    const height=h*(.58+.29*moisture+.17*fine+.09*random());
    const width=Math.min(3.35,w*(bed?.7:.76));
    plant(x,z,height,width,shade,random()<.045+.1*fine,bed?'beds':'banks');
  }

  // Broken colonies along both shoulders. Do not project them over wet ground,
  // intersections or roads. Heights here are estimates from the two photographs.
  for(const sign of [-1,1]){
    for(let k=0;k<101;k++){
      const u0=(random()-.5)*(lengthM-4),d=lip+3.6+random()*11;
      const r=.58+random()*1.93,peak=(sign<0?.68:.45)+.74*random();
      for(let i=0;i<36*r;i++){
        const a=random()*6.283,t=Math.sqrt(random());
        const u=u0+Math.cos(a)*r*t*1.3,v=sign*(d+.71*r*t*Math.sin(a));
        const [x,z]=world(u,v);
        if(replaceCard([x,0,z])||terrain.kind(x,z)!==0||terrain.water(x,z))continue;
        const h=peak*(1.07-.57*t*t)*(.71+.48*random());
        plant(x,z,h,.54+.55*h,palette[Math.floor(.4+random()*3+t)],random()<.16,'edge');
      }
    }
  }
  // Shorter shoots break up the bare, circular footprints of the main clumps.
  // Stop at the surveyed waterline and leave the open gaps between colonies.
  for(const [x,,z,,h] of reeds){
    if(terrain.kind(x,z)!==land.bank)continue;
    const count=Math.floor(1+standDensity(x*.79,z*.79)*6);
    for(let i=0;i<count;i++){
      const a=random()*6.283,d=.54+2.18*random();
      const u=x+d*Math.cos(a),v=z+d*Math.sin(a);
      if(terrain.kind(u,v)!==land.bank||terrain.water(u,v)||replaceCard([u,0,v]))continue;
      const [along,across]=local(u,v);
      if(Math.abs(along)<lengthM/2+3&&Math.abs(across)<lip+1)continue;
      plant(u,v,h*(.22+.54*random()),1.23+1.08*random(),palette[Math.floor(random()*4)],false,'banks',true);
    }
  }
  for(let i=0;i<16600;i++){
    const u=(random()-.5)*lengthM,v=(i%2?1:-1)*(lip+.4+random()*6.5);
    const [x,z]=world(u,v);
    if(replaceCard([x,0,z])||terrain.kind(x,z)!==0||terrain.water(x,z))continue;
    const h=(.14+.27*random())*(.66+.61*standDensity(x,z));
    plant(x,z,h,h*1.47,palette[Math.floor(random()*4)],false,'edge',true);
  }
  stats.cells=cells.size;
  for(const groups of cells.values())for(const [id,rows] of groups.entries()){
    if(!rows.length)continue;
    const lod=new PlantLod(id===2?9:20);
    lod.name='Reed colony';
    const geometry=id===2?[models[2],models[3]]:[models[id],id?plumes:models[2],models[3]];
    const meshes=geometry.map(g=>new THREE.InstancedMesh(g,mat,rows.length));
    const base=meshes[0];
    rows.forEach(([x,y,z,h,w,tint,yaw,brightness],i)=>{
      pose.position.set(x,y,z);pose.scale.set(w,h,w);pose.rotation.y=yaw;pose.updateMatrix();
      base.setMatrixAt(i,pose.matrix);base.setColorAt(i,color.setHex(tint).multiplyScalar(brightness));
    });
    base.computeBoundingSphere();lod.position.copy(base.boundingSphere.center);
    for(const [level,mesh] of meshes.entries()){
      mesh.instanceMatrix=base.instanceMatrix;mesh.instanceColor=base.instanceColor;
      mesh.position.copy(lod.position).negate();
      mesh.name='Wetland stems';shadePlant(mesh);
      mesh.computeBoundingSphere();mesh.boundingSphere.radius+=1.5;
      lod.addLevel(mesh,[0,20,130][level],level?.13:0);
    }
    root.add(lod);
  }
  root.userData.reedRange=stats;
}
