import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { createHeightmapTerrain } from '../airfields/HeightmapTerrain.js';
import { rng } from '../airfields/SagotRiLayout.js';

// Tileable noise shared by the sky, fields and water. Mips filter distant ripples.
function noiseMap() {
  const n=256, bytes=new Uint8Array(n*n*4), random=rng(373);
  for(let i=0;i<bytes.length;i++) bytes[i]=random()*256;
  const t=new THREE.DataTexture(bytes,n,n);
  t.wrapS=t.wrapT=THREE.RepeatWrapping;
  t.generateMipmaps=true;
  t.minFilter=THREE.LinearMipmapLinearFilter;
  t.magFilter=THREE.LinearFilter;
  t.needsUpdate=true;
  return t;
}

// Bake a metre-scale falloff beneath known trunks and structures, including
// slopes. A single red channel avoids extra draw calls and floating decals.
function groundOcclusion(root) {
  const size=1536, pixels=new Uint8Array(size*size);
  root.traverse(o=>{
    for(const [x,z,w,d] of o.userData.collisionBoxes??[]) {
      const cx=x+size/2,cy=z+size/2,rx=Math.max(2,w*1.32),ry=Math.max(2,d*1.32);
      for(let j=Math.max(0,Math.floor(cy-ry));j<=Math.min(size-1,cy+ry);j++)
        for(let i=Math.max(0,Math.floor(cx-rx));i<=Math.min(size-1,cx+rx);i++){
          const f=Math.max(0,1-((i-cx)/rx)**2-((j-cy)/ry)**2);
          const k=j*size+i;
          pixels[k]=Math.min(204,pixels[k]+f*f*163);
        }
    }
  });
  const t=new THREE.DataTexture(pixels,size,size,THREE.RedFormat);
  t.minFilter=t.magFilter=THREE.LinearFilter;
  t.needsUpdate=true;
  return t;
}

export async function addRelief(scene,ground) {
  const response=await fetch(new URL('../../assets/terrain/sagot-glo30.bin',import.meta.url));
  if(!response.ok) throw Error('GLO-30 '+response.status);
  const grid=new DataView(await response.arrayBuffer());
  const size=321, middle=160;
  if(grid.byteLength!==size*size*2) throw Error('Invalid GLO-30 tile');
  const values=[], colors=[], color=new THREE.Color(),wood=new THREE.Color(0x304630);
  const reference=grid.getInt16((middle*size+middle)*2,true)/10;
  for(let i=0;i<size*size;i++) {
    const distance=Math.hypot(i%size-middle,Math.floor(i/size)-middle)*30;
    const h=grid.getInt16(i*2,true)/10;
    // Fade from the playable plain to DSM. Keep roads and ground queries independent.
    const mix=THREE.MathUtils.smoothstep(distance,820,1100);
    values.push(distance<745?null:THREE.MathUtils.lerp(-0.27,h-reference,mix));
    color.setHex(h<0.1?0x526e72:0x7d844b).lerp(wood,THREE.MathUtils.smoothstep(h,4,29)).lerp(ground.color,1-mix);
    colors.push(color.r,color.g,color.b);
  }
  const mesh=createHeightmapTerrain(scene,{width:size,height:size,originX:-4800,originZ:4800,spacingX:30,spacingZ:30,values},
    {material:new THREE.MeshStandardMaterial({vertexColors:true,roughness:.95,name:"grass"}),surface:null});
  mesh.geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  mesh.material.onBeforeCompile=ground.onBeforeCompile;
  mesh.material.customProgramCacheKey=ground.customProgramCacheKey;
  mesh.receiveShadow=true;
  mesh.name='Copernicus GLO-30 • visual background';
}

const clouds = `
  // Suppress the white horizon flare in low-elevation views.
  float blue=smoothstep(-.015,.32,direction.y);
  vec3 clearSky=mix(vec3(.64,.77,.91),vec3(.046,.215,.51),sqrt(blue));
  retColor=mix(retColor*vec3(.39,.52,.72),clearSky,.71*smoothstep(.05,.34,vSunDirection.y));
  vec2 uvCloud = direction.xz / max(direction.y + 0.045,0.045) * 0.024 + drift * 0.000025;
  vec2 p = uvCloud;
  float cloud=0.;
  float weight=0.52;
  for(int i=0;i<6;i++){
    cloud += texture2D(grain,p).r * weight;
    p=mat2(1.68,1.22,-1.22,1.68)*p;
    weight*=0.5;
  }
  float a=smoothstep(.43,.73,cloud+cover)*smoothstep(.015,.19,direction.y);
  vec3 lightCloud=mix(vec3(0.55,0.64,0.75),vec3(2.4,2.39,2.3),smoothstep(.49,.74,cloud));
  lightCloud*=mix(vec3(1.0,0.51,0.23),vec3(1.),smoothstep(.015,.36,vSunDirection.y));
  retColor=mix(retColor,lightCloud,a);
  retColor=mix(vec3(.54,.65,.73),retColor,smoothstep(-.04,.13,direction.y));
  retColor=mix(vec3(.003,.007,.021),retColor,smoothstep(-.12,.14,vSunDirection.y));
`;

const landscape = `
  vec2 q = vField.xz;
  vec3 broad=texture2D(grain,q/6300.).rgb;
  vec3 mid=texture2D(grain,q/710.).rgb;
  vec3 detail=texture2D(grain,q/48.).rgb;
  float blades=texture2D(grain,q/6.).r;
  diffuseColor.rgb *= .48+.53*broad.g+.24*mid.b+.25*detail.g+.15*blades;
  diffuseColor.rgb += (mid.r+detail.r-1.)*vec3(.033,.012,-.004);
  diffuseColor.rgb *= 1.-texture2D(groundShade,q/1536.+.5).r;
  #ifdef CULTIVATED
    vec2 row=vec2(dot(q,vec2(.73135,-.682)),dot(q,vec2(.682,.73135)));
    float space=abs(fract(row.y*.9+detail.g*.035)-.5);
    float furrow=smoothstep(.32,.49,space)*(1.-smoothstep(.15,1.3,fwidth(row.y)));
    diffuseColor.rgb*=1.-.34*furrow;
  #endif
`;
const ripple = `
  vec2 q = vField.xz * vec2(.006,.021);
  vec2 waves=texture2D(grain,q+drift*.00084).rg+texture2D(grain,q.yx*.31-drift*.00052).gb-1.;
  vec3 worldNormal=normalize(vec3(waves.x*.135,1.,waves.y*.17));
  normal = mat3(viewMatrix)*worldNormal;
  float fresnel=pow(1.-clamp(dot(normalize(cameraPosition-vField),worldNormal),0.,1.),4.);
  diffuseColor.rgb=mix(vec3(.043,.125,.112),vec3(.34,.50,.64),fresnel);
`;

export class Landscape {
  constructor(scene,root,renderer,sun) {
    this.sun=sun;
    this.scene=scene;
    this.renderer=renderer;
    this.shared={groundShade:{value:groundOcclusion(root)},grain:{value:noiseMap()},drift:{value:new THREE.Vector2()},cover:{value:0}};
    const sky=this.sky=new Sky();
    sky.scale.setScalar(10000);
    sky.renderOrder=999;
    const uniforms=sky.material.uniforms;
    Object.assign(uniforms,this.shared);
    uniforms.turbidity.value=5;
    uniforms.rayleigh.value=1.55;
    uniforms.mieCoefficient.value=.005;
    uniforms.mieDirectionalG.value=.8;
    sky.material.fragmentShader='uniform sampler2D grain; uniform vec2 drift; uniform float cover;\n'+
      sky.material.fragmentShader.replace('gl_FragColor = vec4( retColor',clouds+'\ngl_FragColor = vec4( retColor');
    scene.add(sky);
    const seen=new Set();
    root.traverse(o=>{
      const m=o.material;
      if(!m || seen.has(m) || !['grass','soil','forest','wet','rice','fill','field','water','road'].includes(m.name)) return;
      seen.add(m);
      const water=m.name==='water';
      if(m.name==='rice'||m.name==='field')m.defines={CULTIVATED:1};
      if(water) {m.roughness=.19;m.metalness=.22;}
      m.customProgramCacheKey=()=>water?'sagot-water':'sagot-land';
      m.onBeforeCompile=shader=>{
        Object.assign(shader.uniforms,this.shared);
        shader.vertexShader='varying vec3 vField;\n'+shader.vertexShader.replace('#include <begin_vertex>',
          '#include <begin_vertex>\nvField=(modelMatrix*vec4(position,1.)).xyz;');
        const key=water?'#include <normal_fragment_maps>':'#include <color_fragment>';
        shader.fragmentShader='uniform sampler2D grain; uniform sampler2D groundShade; uniform vec2 drift; varying vec3 vField;\n'+
          shader.fragmentShader.replace(key,key+(water?ripple:landscape));
      };
    });
    scene.fog=new THREE.FogExp2(0xcad8e1,.00055);
    scene.add(sun.target);
    sun.shadow.normalBias=.009;
    sun.shadow.bias=-.000005;
    this.direction=new THREE.Vector3();
    this.haze=new THREE.Color(0xcad8e1);
    this.night=new THREE.Color(0x0b1428);
  }

  update(camera,focus,wind,dt,cloud,visibility) {
    const {sun,sky,scene}=this;
    const sunDirection=this.direction.copy(sun.position).normalize();
    sky.material.uniforms.sunPosition.value.copy(sunDirection).multiplyScalar(400000);
    sky.position.copy(camera.position);
    this.shared.cover.value=cloud;
    const dir=wind.directionDeg*Math.PI/180;
    const distance=dt*wind.speedMps;
    this.shared.drift.value.x+=distance*Math.sin(dir);
    this.shared.drift.value.y-=distance*Math.cos(dir);
    const daylight=THREE.MathUtils.smoothstep(sunDirection.y,-.12,.14);
    scene.fog.color.copy(this.night).lerp(this.haze,daylight);
    scene.fog.density=1.65/visibility;
    sun.intensity*=1.4-Math.max(0,cloud);
    const span=this.shadowRadius??32;
    const sc=sun.shadow.camera;
    if(sc.right!==span) {
      Object.assign(sc,{left:-span,right:span,bottom:-span,top:span,near:460,far:940});
      sc.updateProjectionMatrix();
    }
    sun.target.position.copy(focus);
    sun.position.add(focus);
    if(!this.env || Math.abs(this.lastSun-sunDirection.y)>.1 || this.lastCover!==cloud) {
      this.env?.dispose();
      this.lastSun=sunDirection.y;
      this.lastCover=cloud;
      const pmrem=new THREE.PMREMGenerator(this.renderer);
      const skyScene=new THREE.Scene();
      const copy=sky.clone();
      copy.position.setScalar(0);
      skyScene.add(copy);
      this.env=pmrem.fromScene(skyScene,0,.1,20000);
      scene.environment=this.env.texture;
      pmrem.dispose();
    }
    scene.environmentIntensity=daylight*.36;
  }
}
