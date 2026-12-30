import * as THREE from 'three';
import {world,local,rng} from './SagotRiLayout.js';
import {SAGOT_AIRFIELD} from './SagotRiAirfield.js';
import {vegetationUniforms} from './SagotRiVegetation.js';
import {land,standDensity} from './SurveyAtlas.js';

// The reviewed ground-level camera. Distances are in local runway metres.
// Only the fringe and the two reed beds in front of the lineup are planted.
const origin=SAGOT_AIRFIELD.lineup.u-.23;
const edge=SAGOT_AIRFIELD.runway.asphaltWidthM/2+SAGOT_AIRFIELD.runway.shoulderWidthM;
const inside=(u,d)=>d>=edge && d<119 && u>=origin-.69*(5.56+d) && u<=origin+1.09*(5.56+d);
export function replaceCard([x,,z]){
  const [u,v]=local(x,z);
  return inside(u,-v);
}

const circle=2*Math.PI;
const {sin,cos,pow}=Math;

// A clump shares one vertex buffer across all instances. Flowering culms have
// hollow-looking triangular stalks, bowed lanceolate leaves and branching panicles.
// No opacity masks. Heights, colours and species mixture are visual estimates.
export function reedGeometry(type,seed){
  const rand=rng(seed),pos=[],color=[],silk=[],index=[];
  const bloom=type==='plume',short=type==='sedge',far=type==='marsh';
  const vertex=(x,y,z,c,f=0)=>{
    pos.push(x,y,z);
    color.push(c,c*(1.04-.11*y),c*(.79+.29*y));
    silk.push(f);
    return silk.length-1;
  };
  const count=short?10:far?7:bloom?3:4;
  for(let j=0;j<count;j++){
    const a=j*2.4+rand(),r=rand()*.21,x=cos(a)*r,z=sin(a)*r;
    const h=(bloom ? .83:.54)+(bloom ? .17:.46)*rand();
    const lean=(.04+.31*rand())*(bloom ? .78:1);
    // Match the two straight internodes exactly at every leaf attachment.
    const bend=t=>t<.54 ? .54*t : 1.54*t-.54;
    const X=t=>x+lean*cos(a)*bend(t),Z=t=>z+lean*sin(a)*bend(t);
    const light=.64+.59*rand();
    if(!short&&!far){
      const base=silk.length;
      for(const t of [0,.54,1]){
        for(let k=0;k<3;k++){
          const b=a+k*circle/3,w=(.008-.004*t);
          vertex(X(t)+w*cos(b),h*t,Z(t)+w*sin(b),light*(.19+1.22*t),.18*t);
        }
      }
      for(let k=0;k<6;k++){
        const i=base+k,l=i+(k%3===2?-2:1);
        index.push(i,l,i+3,l,l+3,i+3);
      }
    }
    const leaves=short||far?1:bloom?5:4;
    for(let l=0;l<leaves;l++){
      const b=a+3.01*l+rand()*.67,dx=cos(b),dz=sin(b);
      const t0=leaves===1?0:.06+.68*l/leaves;
      const w=(short ? .03:far ? .019:.018)*(.63+.66*rand());
      const out=(short ? .47:far ? .19:.29)*(.6+rand());
      const rise=leaves===1?h:(.19+.19*rand())*(1.-.54*t0);
      const fall=(short ? .24:far ? .07:.19)*rand();
      const base=silk.length,steps=far?2:short?3:4;
      for(let k=0;k<=steps;k++){
        const t=k/steps,s=out*pow(t,1.65),y=h*t0+rise*(1.65*t-.65*t*t)-fall*t*t*t;
        const u=X(t0)+dx*s,v=Z(t0)+dz*s;
        const radius=w*(1-t)*(.69+1.47*t);
        const c=light*(.13+.94*Math.min(1,y*1.36)+.28*t);
        if(k===steps){vertex(u,y,v,c);break;}
        const twist=b+.8*t;
        const ex=sin(twist)*radius,ez=cos(twist)*radius;
        vertex(u-ex,y-radius*.23,v+ez,c*.83);
        vertex(u+ex,y+radius*.23,v-ez,c*1.1);
        const i=base+2*k;
        index.push(i,i+1,i+2);
        if(k<steps-1)index.push(i+2,i+1,i+3);
      }
    }
    if(!bloom)continue;
    // Seed sprays attach directly to a continuous curved axis.
    const angle=a+.3,dx=cos(angle),dz=sin(angle);
    const head=t=>[X(1)+dx*(.052*t+.061*t*t),h+.27*t-.069*t*t,Z(1)+dz*(.052*t+.061*t*t)];
    const spine=silk.length;
    for(let k=0;k<=17;k++){
      const [sx,sy,sz]=head(k/17),w=.0055-.003*k/17;
      vertex(sx-dz*w,sy,sz+dx*w,.84,.86);
      vertex(sx+dz*w,sy,sz-dx*w,.84,.86);
      const i=spine+2*k;
      if(k<17)index.push(i,i+1,i+2,i+1,i+2,i+3);
    }
    for(let k=0;k<17;k++){
      const t=k/17,b=2.4*k+a,spread=(.012+.041*(1-t))*(.53+rand()*.67);
      const [sx,sy,sz]=head(t),[ex,ey,ez]=head(t+.18+rand()*.1);
      const w=(.006+.009*rand())*(1.-.55*t),lum=.69+.37*rand();
      const i=vertex(sx,sy,sz,lum*.7,.74);
      vertex((sx+ex)/2+cos(b)*spread*.6-w*sin(b),sy+.024,(sz+ez)/2+sin(b)*spread*.6+w*cos(b),lum,.94);
      vertex((sx+ex)/2+cos(b)*spread*.6+w*sin(b),sy+.027,(sz+ez)/2+sin(b)*spread*.6-w*cos(b),lum,.94);
      vertex(ex+cos(b)*spread,ey,ez+sin(b)*spread,lum*1.3,1);
      index.push(i,i+1,i+2,i+2,i+1,i+3);
    }
  }
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  g.setAttribute('color',new THREE.Float32BufferAttribute(color,3));
  g.setAttribute('silk',new THREE.Float32BufferAttribute(silk,1));
  g.setIndex(index);g.computeVertexNormals();
  g.userData.stems=count;
  return g;
}

export function reedSurface(){
  const mat=new THREE.MeshLambertMaterial({name:'Sagot reed fringe',vertexColors:true,side:THREE.DoubleSide});
  mat.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,vegetationUniforms);
    shader.vertexShader=`
      uniform float vegetationTime;
      uniform vec2 vegetationWind;
      attribute float silk;
    `+shader.vertexShader.replace('#include <color_vertex>',`
      #include <color_vertex>
      vColor.rgb=mix(vColor.rgb,vec3(.61,.49,.32)*color.r,silk);
      // The leaf canopy occludes light in the lower part of each colony.
      vColor.rgb*=.64+.40*smoothstep(.04,.68,position.y);
    `).replace('#include <begin_vertex>',`
      #include <begin_vertex>
      vec2 root=instanceMatrix[3].xz;
      vec2 flow=vegetationWind;
      float phase=dot(root,flow/max(.01,length(flow)));
      float pulse=.93+.36*sin(vegetationTime*2.6-phase*.81)
                     +.14*sin(vegetationTime*5.1+dot(root,vec2(1.6,.86))+position.x*3.);
      float h=length(instanceMatrix[1].xyz);
      float flex=position.y*position.y*h*pulse;
      vec2 axis=instanceMatrix[0].xz, sideAxis=instanceMatrix[2].xz;
      transformed.xz+=flex*vec2(dot(flow,axis)/dot(axis,axis),dot(flow,sideAxis)/dot(sideAxis,sideAxis));
      transformed.y-=.46*position.y*dot(flow,flow)*flex/h;
    `);
    // Average the slender leaf normals towards the sky for diffuse transmission.
    shader.fragmentShader=shader.fragmentShader.replace('#include <normal_fragment_begin>',`
      #include <normal_fragment_begin>
      normal=normalize(normal*.32+mat3(viewMatrix)*vec3(0.,1.,0.));
    `);
  };
  return mat;
}

export function addReeds(root,terrain){
  const rand=rng(38641),pose=new THREE.Object3D(),mat=reedSurface();
  const batches={sedge:[],foliage:[],plume:[],marsh:[]};
  const greens=[0x444e2d,0x5d673b,0x6b753f,0x7b8049,0x968751,0xa88555,0xb09863];
  // Colonies on the dry lip in front of the wetland. Scatter at the perimeter
  // while keeping gaps down to ground level between dense patches.
  const patches=[[-9.2,16,.9,.77],[-5.25,17,2.1,1.22],[-1.5,23,1.35,.88],
    [2.4,15.5,.7,.75],[6.2,18.2,1.95,1.26],[9.6,19,1.1,.85],[14.25,14.3,1.25,1.05],
    [17,18,1.2,1.12],[22.7,22,2.3,1.57]];
  function plant(type,u,d,h,w,tint){
    const [x,z]=world(u,-d);
    const id=terrain.kind(x,z);
    if(!inside(u,d)||id!==0&&id!==land.reed&&id!==land.lowReed)return;
    const y=terrain.ground(x,z)-.02;
    batches[type].push([x,y,z,h,w,greens[tint],rand()*circle,.67+.55*rand()]);
  }
  function scatter(n,d0,d1,body){
    for(let i=0;i<n;i++){
      const d=d0+(d1-d0)*rand(),u=origin+(rand()*1.78-.69)*(5.56+d);
      const [x,z]=world(u,-d);
      body(u,d,standDensity(x,z),standDensity(x*3.4,z*3.4));
    }
  }
  scatter(2750,edge+.1,19,(u,d,m,j)=>{
    const h=(.15+.29*rand())*(.65+.38*m+.39*j)*Math.min(1,.48+(d-edge)*.4);
    plant('sedge',u,d,h,h*1.12,Math.floor(2.65*rand()+1.85*(1-m)+1.25*j));
  });
  scatter(1210,13,39,(u,d,m,j)=>{
    if(rand()>.06+.49*j+.27*m)return;
    const h=.17+.22*m+.15*rand()+.14*j;
    plant(rand()<.025?'plume':'foliage',u,d,h,.73+h*.46,Math.floor(rand()*4+2.37*(1-j)));
  });
  for(const [du,dist,r,height] of patches){
    for(let i=0;i<r*65;i++){
      const a=rand()*circle,t=Math.sqrt(rand()),u=origin+du+r*cos(a)*t,d=dist+sin(a)*t*r*.68;
      const head=rand()<.24;
      const h=height*(1.07-.56*t*t)*(.79+.35*rand());
      plant(head?'plume':'foliage',u,d,h,h*.97,Math.floor(.18+rand()*2.86+1.32*t));
    }
  }
  scatter(10300,39,118,(u,d,m,j)=>{
    const [x,z]=world(u,-d),id=terrain.kind(x,z);
    if(id!==land.reed&&id!==land.lowReed||rand()>m*.81+.13)return;
    const height=(id===land.reed?2:1)*(.48+.34*m+.16*j+.15*rand());
    plant('marsh',u,d,height,2.4,Math.floor(rand()*3.6+2.5*(1-j)));
    if(d<67&&rand()<.045)plant('plume',u,d,height*.93,1.55,4);
  });
  const stats={stems:0,blades:0,triangles:0,groups:{}};
  for(const [type,rows] of Object.entries(batches)){
    if(!rows.length)continue;
    const geo=reedGeometry(type,563+type.length),mesh=new THREE.InstancedMesh(geo,mat,rows.length);
    mesh.name='Reed trial / '+type;
    rows.forEach(([x,y,z,h,w,color,a,b],i)=>{
      pose.position.set(x,y,z);pose.scale.set(w,h,w);pose.rotation.y=a;
      pose.updateMatrix();mesh.setMatrixAt(i,pose.matrix);
      mesh.setColorAt(i,new THREE.Color(color).multiplyScalar(b));
    });
    mesh.receiveShadow=true;
    mesh.computeBoundingSphere();mesh.boundingSphere.radius+=1.2;
    root.add(mesh);
    stats.groups[type]=rows.length;
    if(type==='sedge'||type==='marsh')stats.blades+=rows.length*geo.userData.stems;
    else stats.stems+=rows.length*geo.userData.stems;
    stats.triangles+=rows.length*geo.index.count/3;
  }
  root.userData.reedTrial=stats;
}
