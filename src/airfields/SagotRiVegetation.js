import * as THREE from 'three';
import { zone, world, local, hillHeight, rng, onRoad, wetlands, channel, bridge } from './SagotRiLayout.js';

const time = {value:0}, gust = {value:new THREE.Vector2()};
export const vegetationUniforms={vegetationTime:time,vegetationWind:gust};
export function updateSagotVegetationWind(seconds,wind={}) {
  time.value=seconds;
  const d=(wind.directionDeg ?? 235)*Math.PI/180;
  const speed=THREE.MathUtils.clamp((wind.speedMps ?? 2.5)+(wind.gustMps ?? 0),0,10);
  gust.value.set(-Math.sin(d),Math.cos(d)).multiplyScalar(speed*0.017);
}

// Seeded cutouts with a shaded crown, twig gaps, tapering leaves and seed heads.
// The same deterministic texture works in WebGL and in headless geometry checks.
function mask(tree,dense) {
  const n=256, data=new Uint8Array(n*n*4), rand=rng(tree ? 339 : 558);
  // Keep colour at transparent texels to avoid dark outlines on filtered leaves.
  for(let i=0;i<data.length;i+=4) {
    data[i]=data[i+1]=tree?148:163;
    data[i+2]=tree?121:144;
  }
  function dab(x,y,r,value,brown=false) {
    for(let j=Math.max(0,Math.floor(y-r));j<=Math.min(255,y+r);j++)
      for(let i=Math.max(0,Math.floor(x-r));i<=Math.min(255,x+r);i++) {
        if((i-x)**2+(j-y)**2>r*r) continue;
        const o=(j*256+i)*4;
        data[o]=value;
        data[o+1]=value*(brown ? 0.69 : 0.98);
        data[o+2]=value*(brown ? 0.56 : 0.87);
        data[o+3]=255;
      }
  }
  if(tree&&dense){
    // Branched crown with irregular clumps. Keep fine gaps on the sunlit rim.
    for(let i=0;i<166;i++)dab(128+3*Math.sin(i*.04),i,4.1-i*.021,123,true);
    const clumps=[];
    for(let i=0;i<84;i++){
      const angle=rand()*Math.PI*2,r=Math.sqrt(rand());
      const x=128+Math.cos(angle)*r*(78+rand()*20);
      const y=143+Math.sin(angle)*r*85;
      const size=13+rand()*17;
      const branch=32+rand()*32;
      for(let k=0;k<92;k++){
        const t=k/92;
        dab(128+(x-128)*t,branch+(y-branch)*t*t,1.9-1.6*t,93,true);
      }
      clumps.push([x,y,size,.44+rand()*.4+y*.001]);
    }
    for(const [x,y,r,v] of clumps){
      for(let i=0;i<75;i++){
        const t=rand()*Math.PI*2,l=Math.sqrt(rand()),px=x+Math.cos(t)*r*l,py=y+Math.sin(t)*r*l*.79;
        const shade=(102+51*l+85*Math.sin(t)*l+rand()*51)*v;
        for(let k=0;k<11;k++)dab(px+rand()*11-5,py+rand()*9-5,.62+rand()*2,shade*(.81+.43*rand()));
      }
    }
  }else if(tree) {
    for(let i=0;i<150;i++) dab(128,i,4.8-i*0.024,130,true);
    for(let k=0;k<91;k++) {
      const a=rand()*Math.PI*2, r=Math.sqrt(rand());
      const x=128+Math.cos(a)*r*97, y=151+Math.sin(a)*r*87;
      const tone=75+105*(y/255)+rand()*55;
      for(let i=0;i<90;i++) dab(128+(x-128)*i/90,42+(y-42)*i/90,1.8-i/75,110,true);
      for(let i=0;i<100;i++) {
        const t=rand()*Math.PI*2, d=Math.sqrt(rand());
        dab(x+Math.cos(t)*d*23,y+Math.sin(t)*d*16,0.5+rand()*2.2,tone+rand()*45);
      }
    }
  } else {
    for(let j=0;j<54;j++) {
      const x=28+rand()*200, h=75+rand()*163, dx=(rand()-0.5)*91;
      const tone=148+rand()*96;
      for(let i=0;i<h;i++) {
        const t=i/h;
        dab(x+dx*t*t,i,2.1-t*1.5,tone*(0.48+0.52*t));
      }
      if(j%4===0) for(let i=0;i<17;i++)
        dab(x+dx+2*dx*i/h,h+i,1+Math.sin(i/17*Math.PI)*2.6,234,true);
    }
  }
  const texture=new THREE.DataTexture(data,n,n);
  texture.generateMipmaps=true;
  texture.minFilter=THREE.LinearMipmapLinearFilter;
  texture.magFilter=THREE.LinearFilter;
  texture.needsUpdate=true;
  return texture;
}

export function plants(tree,dense=false) {
  const m=new THREE.MeshLambertMaterial({
    name:tree?'canopy':'reeds',map:mask(tree,dense),side:THREE.DoubleSide,
    alphaTest:tree ? 0.42 : 0.31, forceSinglePass:true
  });
  m.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,vegetationUniforms);
    shader.vertexShader='uniform float vegetationTime; uniform vec2 vegetationWind;\n'+shader.vertexShader;
    shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      vec2 phase = instanceMatrix[3].xz;
      float sway = sin(vegetationTime * 2.2 + dot(phase,vec2(0.52,0.18)))
                 + 0.32 * sin(vegetationTime * 4.7 + phase.y);
      vec3 windVector = vec3(vegetationWind.x, 0., vegetationWind.y);
      // Project the world-space wind onto the two scaled instance axes.
      transformed.xz += vec2(dot(windVector, normalize(instanceMatrix[0].xyz)),
                             dot(windVector, normalize(instanceMatrix[2].xyz)))
                      * sway * position.y * position.y * ${tree?'0.21':'1.0'};
    `);
    // Diffuse foliage scatters light on both faces of a crossed card.
    shader.fragmentShader=shader.fragmentShader.replace('#include <normal_fragment_begin>',`
      #include <normal_fragment_begin>
      normal = normalize(normal * 0.3 + mat3(viewMatrix) * vec3(0.,1.,0.));
    `);
  };
  m.customProgramCacheKey=()=>tree ? 'sagot-trees-1' : 'sagot-reeds-2';
  const pos=[],uv=[],idx=[];
  const count=tree ? 3 : 2;
  for(let i=0;i<count;i++){
    const t=i*Math.PI/count,x=Math.sin(t)*0.5,z=Math.cos(t)*0.5,j=i*4;
    pos.push(-x,0,-z,x,0,z,x,1,z,-x,1,-z);
    uv.push(0,0,1,0,1,1,0,1);
    idx.push(j,j+1,j+2,j,j+2,j+3);
  }
  if(dense){
    // Inclined crown layers retain coverage as the camera passes overhead.
    for(const [rise,size,tilt] of [[.62,.90,.16],[.79,.68,-.14]]){
      const j=pos.length/3;
      for(const [a,b] of [[-1,-1],[1,-1],[1,1],[-1,1]]){
        pos.push(a*size*.5,rise+a*tilt,b*size*.5);
        uv.push(.5+a*.5,.55+b*.45);
      }
      idx.push(j,j+2,j+1,j,j+3,j+2);
    }
  }
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return [g,m];
}

const river=[...channel.map(([u,a])=>[u,a]),...channel.map(([u,,b])=>[u,b]).reverse()];
const pools=[river,...wetlands.map(([,ring])=>ring)];
function submerged(x,z) {
  return pools.some(points=>{
    let inside=false;
    for(let i=0,j=points.length-1;i<points.length;j=i++) {
      const [a,b]=points[i],[c,d]=points[j];
      if((b>z)!==(d>z) && x<(c-a)*(z-b)/(d-b)+a) inside=!inside;
    }
    return inside;
  });
}

export function plantVegetation(parent) {
  const rand=rng(54109), dummy=new THREE.Object3D(), color=new THREE.Color();
  const trees=plants(true), grasses=plants(false);
  const forest=[], banks=[], reeds=[], fringe=[];
  const [hx,hz]=world(...zone(17));
  for(let i=0;i<3600;i++) {
    const x=hx+(rand()-0.5)*700,z=hz+(rand()-0.5)*600;
    const [u,v]=local(x,z), height=hillHeight(x,z);
    if(height<0.7+rand()*3 || onRoad(u,v)) continue;
    const avoid=[18,19,31,33].some(id=>{
      const [a,b]=world(...zone(id));
      return Math.abs(a-x)<60 && Math.abs(b-z)<45;
    });
    if(avoid) continue;
    const h=8+rand()*8;
    forest.push([x,height-1.05,z,h*(0.65+rand()*0.49),h,rand()<0.4?0x797e45:0x43592e]);
  }
  for(const [id,w,d,n] of [[10,80,60,110],[13,80,60,90],[14,50,50,45],[4,140,25,100],
     [5,75,35,22],[6,140,52,46],[8,156,56,44],[9,125,90,51]]) {
    const [a,b]=zone(id);
    for(let i=0;i<n;i++) {
      const u=a+(rand()-0.5)*w,v=b+(rand()-0.5)*d;
      if(onRoad(u,v) || submerged(u,v) || Math.abs(v)<20) continue;
      const [x,z]=world(u,v),h=(id>=10 ? 3 : 0.9)+rand()*2;
      banks.push([x,-0.17,z,h*(0.75+rand()*0.5),h,rand()<0.45?0x7d823f:0x4d6131]);
    }
  }
  for(let i=0;i<8200;i++) {
    const u=rand()*400-175,v=18+rand()*71;
    if(onRoad(u,v)||submerged(u,v)) continue;
    const [x,z]=world(u,v),h=0.52+rand()*1.22;
    reeds.push([x,-0.18,z,1.2+rand()*2,h,rand()<0.5?0xc0aa66:0x9fa152]);
  }
  for(let i=0;i<6100;i++) {
    const u=rand()*366-194,v=(10.52+rand()**2*3.25)*(rand()<0.5?1:-1);
    if(Math.abs(u+191.75)<6 || Math.abs(u-bridge.center[0])<9) continue;
    const [x,z]=world(u,v);
    fringe.push([x,-0.17,z,0.42+rand()*0.66,0.24+rand()**2*0.51,rand()<0.5?0xb1a25f:0x939d4c]);
  }
  function batch([g,m],items,label,solid) {
    const mesh=new THREE.InstancedMesh(g,m,items.length);
    mesh.name=label;
    const colliders=[];
    items.forEach(([x,y,z,w,h,tint],i)=>{
      dummy.position.set(x,y,z);
      dummy.rotation.y=rand()*Math.PI;
      dummy.scale.set(w,h,w);
      dummy.updateMatrix();
      mesh.setMatrixAt(i,dummy.matrix);
      mesh.setColorAt(i,color.setHex(tint).multiplyScalar(0.64+rand()*0.58));
      if(solid) colliders.push([x,z,w*0.53,w*0.53,y+h*0.9]);
    });
    if(solid) mesh.userData.collisionBoxes=colliders;
    mesh.receiveShadow=true;
    mesh.castShadow=solid;
    parent.add(mesh);
  }
  batch(trees,forest,'Zone 17 forest',true);
  batch(trees,banks,'Riverbank trees',true);
  batch(grasses,reeds,'Reed beds',false);
  batch(grasses,fringe,'Runway verge',false);
}
