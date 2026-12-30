import * as THREE from 'three';
import {world,rng} from './SagotRiLayout.js';
import {SAGOT_AIRFIELD} from './SagotRiAirfield.js';
import {standDensity,land} from './SurveyAtlas.js';
import {plantSurface,shadePlant} from './PlantLighting.js';

// Folded herbs and fallen straw. Separate tips and roots give the silhouette
// a mix of vertical growth, broken edges and long drooping blades.
export function tuft(seed=704){
  const pos=[],colors=[],index=[],random=rng(seed);
  for(let i=0;i<21;i++){
    const a=2.39996*i+random()*.63,dx=Math.cos(a),dz=Math.sin(a);
    const s=i/21,h=.46+.6*random()-.27*s;
    const lean=.085+.6*s+.17*random(),offset=.28*random();
    const width=.007+.014*random(),twist=(random()-.5)*2.8;
    const dry=random()<.14,fall=(.17+.67*random())*s+(dry?.24:0);
    const tint=.69+.52*random(),bend=(random()-.5)*.48;
    const steps=i%3===0?5:4;
    for(let j=0;j<=steps;j++){
      const t=j/steps,r=offset+lean*t*t,curve=bend*t*t,angle=a+t*twist;
      const x=dx*r-dz*curve,z=dz*r+dx*curve;
      const y=h*(1.46*t-.46*t*t-fall*t*t*t);
      const w=width*(1-t)*(.73+1.74*t);
      const l=tint*(.22+1.17*Math.sqrt(t));
      const k=pos.length/3;
      const point=(side,tone)=>{
        pos.push(x-side*w*Math.sin(angle),y-side*.28*w,z+side*w*Math.cos(angle));
        const m=l*tone;
        colors.push(m*(dry?1.52:.92+.15*t),m*(dry?1.04:1.1-.17*t),m*(dry?1.25:.75+.12*t));
      };
      if(j===steps){point(0,1.11);continue;}
      point(-1,.73);point(1,1.06);
      index.push(k,k+1,k+2);
      if(j+1<steps)index.push(k+2,k+1,k+3);
    }
  }
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  g.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  g.setIndex(index);g.computeVertexNormals();
  return g;
}

export function addVerge(root,terrain){
  const {asphaltWidthM,shoulderWidthM,lengthM}=SAGOT_AIRFIELD.runway;
  const edge=asphaltWidthM/2+shoulderWidthM;
  const models=[tuft(),tuft(324),tuft(991)],material=plantSurface(false),random=rng(7012),pose=new THREE.Object3D();
  const palette=[0x6e783a,0x948648,0x687441,0x9e8251,0x596636].map(c=>new THREE.Color(c));
  const groups=new Map();
  // Concentrate fine geometry at the transition from gravel to sandy soil.
  for(let i=0;i<14800;i++){
    const u=(random()-.5)*lengthM;
    const d=random()**2*2.3;
    const v=(random()<.5?-1:1)*(edge-.24+d);
    const [x,z]=world(u,v);
    const cover=standDensity(x*3,z*3);
    if(terrain.water(x,z)||terrain.kind(x,z)>=land.gravel||random()>.28+.81*cover)continue;
    const h=(.085+.26*random())*(.6+.69*cover)*Math.min(1,.47+d*1.1);
    const ground=d<.24?-.065:terrain.ground(x,z);
    const key=Math.floor(u/36)*2+(v>0?1:0);
    if(!groups.has(key))groups.set(key,[]);
    groups.get(key).push([x,ground-.012,z,h,palette[Math.floor(random()*palette.length)],random()*6.28]);
  }
  // Beyond the gravel, wider clumps use true blades even when seen from above.
  for(let i=0;i<28000;i++){
    const u=random()*343-173,v=(random()<.72?-1:1)*(12+random()*40);
    const [x,z]=world(u,v);
    if(terrain.kind(x,z)!==0||terrain.water(x,z))continue;
    const density=standDensity(x*.88,z*.88);
    if(random()>density*.94)continue;
    const h=.13+(.13+.27*density)*random();
    const key=Math.floor(u/36)*2+(v>0?1:0);
    if(!groups.has(key))groups.set(key,[]);
    groups.get(key).push([x,terrain.ground(x,z)-.017,z,h,palette[density>.75?2:random()<.5?0:1],random()*6.28,1.78]);
  }
  // Broken patches of finer shoots between larger tufts along the runway.
  for(let i=0;i<43500;i++){
    const u=(random()-.5)*lengthM,v=(random()<.5?-1:1)*(edge+.04+random()**1.4*5.1);
    const [x,z]=world(u,v);
    if(terrain.water(x,z)||terrain.kind(x,z)!==0)continue;
    const cover=standDensity(x*2.21,z*2.21);
    if(random()>.24+.81*cover)continue;
    const h=(.052+.16*random())*(.56+.77*cover);
    const key=Math.floor(u/18)*2+(v>0?1:0)+100;
    if(!groups.has(key))groups.set(key,[]);
    groups.get(key).push([x,terrain.ground(x,z)-.008,z,h,palette[Math.floor(random()*5)],random()*6.28,1.49]);
  }
  for(const [key,group] of groups){
    const geo=models[Math.abs(key)%models.length];
    const mesh=new THREE.InstancedMesh(geo,material,group.length);
    mesh.name='Gravel edge tufts';
    group.forEach(([x,y,z,h,color,angle,spread=1],i)=>{
      pose.position.set(x,y,z);pose.scale.set(h*spread,h,h*spread);pose.rotation.y=angle;
      pose.updateMatrix();
      mesh.setMatrixAt(i,pose.matrix);mesh.setColorAt(i,color);
    });
    shadePlant(mesh);
    mesh.computeBoundingSphere();
    mesh.boundingSphere.radius+=.1;
    mesh.userData.fineVerge=true;
    mesh.userData.detailRange=key>60?25:65;
    root.add(mesh);
  }
}
