import {reliefBed} from '../airfields/SurveyRiver.js';
import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { createHeightmapTerrain } from '../airfields/HeightmapTerrain.js';
import { rng } from '../airfields/SagotRiLayout.js';
import {SunCascade} from './SunCascade.js';
import {groundDetail,loadGroundDetail} from './GroundDetail.js';
import {rootShade,dryThatch,vergeFloor} from './VergeFloor.js';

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

export async function addRelief(scene,ground,surveyGrid) {
  let grid=surveyGrid;
  if(!grid){
    const response=await fetch(new URL('../../assets/terrain/sagot-glo30.bin',import.meta.url));
    if(!response.ok) throw Error('GLO-30 '+response.status);
    grid=new DataView(await response.arrayBuffer());
  }
  const size=321, middle=160;
  if(grid.byteLength!==size*size*2) throw Error('Invalid GLO-30 tile');
  const color=new THREE.Color(),wood=new THREE.Color(0x304630);
  const reference=grid.getInt16((middle*size+middle)*2,true)/10;
  // Three nested square rings share border vertices by interpolation. Keep
  // 30 m detail near the airfield and reduce sampling beyond 1.2 and 2.4 km.
  const relief=new THREE.Group();
  relief.name='Copernicus GLO-30 • visual background';
  scene.add(relief);
  const material=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.95,name:'grass'});
  material.onBeforeCompile=ground.onBeforeCompile;
  material.customProgramCacheKey=ground.customProgramCacheKey;
  const sample=(x,z)=>grid.getInt16(((middle+z)*size+middle+x)*2,true)/10;
  const reliefSample=(x,z)=>surveyGrid?reference+reliefBed(x*30,z*30,sample(x,z)-reference):sample(x,z);
  for(const stride of (surveyGrid?[2,4]:[1,2,4])){
    const values=[],colors=[],spacing=stride*30;
    for(let j=-40;j<=40;j++)for(let i=-40;i<=40;i++){
      const x=i*stride,z=j*stride;
      const distance=Math.hypot(x,z)*30;
      const hole=stride===1?distance<745:Math.max(Math.abs(i),Math.abs(j))<20;
      let h=reliefSample(x,z);
      if(stride<4){
        if(Math.abs(i)===40 && j%2)h=(reliefSample(x,z-stride)+reliefSample(x,z+stride))/2;
        if(Math.abs(j)===40 && i%2)h=(reliefSample(x-stride,z)+reliefSample(x+stride,z))/2;
      }
      const mix=THREE.MathUtils.smoothstep(distance,820,1100);
      values.push(hole?null:THREE.MathUtils.lerp(-.27,h-reference,mix));
      color.setHex(h<.1?0x526e72:0x7d844b).lerp(wood,THREE.MathUtils.smoothstep(h,4,29)).lerp(ground.color,1-mix);
      if(surveyGrid&&h<1.3)color.setHex(0x56603c);
      colors.push(color.r,color.g,color.b);
    }
    const mesh=createHeightmapTerrain(relief,{
      width:81,height:81,originX:-40*spacing,originZ:40*spacing,
      spacingX:spacing,spacingZ:spacing,values
    },{material,surface:null});
    if(stride>1){
      // Discard the two corner triangles whose three rim samples survive
      // nodata masking but whose area is already in the finer ring.
      const index=mesh.geometry.index.array, keep=[];
      const inside=k=>Math.max(Math.abs(k%81-40),Math.abs(Math.floor(k/81)-40))<=20;
      for(let k=0;k<index.length;k+=3) {
        const a=index[k],b=index[k+1],c=index[k+2];
        if(!inside(a)||!inside(b)||!inside(c))keep.push(a,b,c);
      }
      mesh.geometry.setIndex(keep);
    }
    mesh.geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
    mesh.name='DSM '+spacing+' m';
  }
}

const clouds = survey => `
  // Suppress the white horizon flare in low-elevation views.
  float blue=smoothstep(-.015,.32,direction.y);
  vec3 clearSky=mix(vec3(.64,.77,.91),vec3(.046,.215,.51),sqrt(blue));
  retColor=mix(retColor*vec3(.39,.52,.72),clearSky,.71*smoothstep(.05,.34,vSunDirection.y));
  vec2 uvCloud = direction.xz / max(direction.y + 0.045,0.045) * ${survey?'0.010':'0.024'} + drift * 0.000025;
  vec2 p = uvCloud;
  float cloud=0.;
  float weight=0.52;
  for(int i=0;i<6;i++){
    cloud += texture2D(grain,p).r * weight;
    p=mat2(1.68,1.22,-1.22,1.68)*p;
    weight*=0.5;
  }
  float a=smoothstep(.43,.73,cloud+cover${survey?'+.22*(texture2D(grain,uvCloud*.22).r-.45)':''})*smoothstep(.015,.19,direction.y);
  vec3 lightCloud=mix(vec3(${survey?'0.38,0.46,0.55':'0.55,0.64,0.75'}),vec3(2.4,2.39,2.3),smoothstep(.49,.74,cloud));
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
  float bound=max(abs(q.x),abs(q.y));
  diffuseColor.rgb *= 1.-texture2D(groundShade,q/1536.+.5).r*(1.-smoothstep(738.,767.,bound));
  #ifdef SURVEY_SOIL
    float pasture=clamp((diffuseColor.g-diffuseColor.b)*10.,0.,1.);
    float patches=texture2D(grain,q/1550.+broad.rg*.0017).g;
    diffuseColor.rgb*=mix(vec3(.86,.87,.88),vec3(.68,.76,.73)+.36*(patches-.5),pasture);
    diffuseColor.rgb+=vec3(.024,.016,.008)*(patches-.55);
    // Match the gravel and the damp green fringes of the approved runway.
    vec2 uvStrip=mat2(.731354,.681998,-.681998,.731354)*q;
    float vergeD=abs(uvStrip.y)-10.;
    float endFade=1.-smoothstep(171.,176.,abs(uvStrip.x));
    float dusty=endFade*(1.-smoothstep(.03,1.78,vergeD+1.2*(mid.r-.5)+.35*(detail.g-.5)));
    float strip=endFade*(1.-smoothstep(12.,22.,vergeD));
    vec3 earth=mix(vec3(.073,.079,.027),vec3(.18,.133,.074),dusty);
    diffuseColor.rgb=mix(diffuseColor.rgb,earth*(.41+.85*mid.b+.36*detail.b),
      max(dusty,strip*(.16+.42*patches)));
    ${groundDetail.color}
    ${vergeFloor}
  #endif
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
  #ifdef SURVEY_CHANNEL
    vec3 river=mix(vec3(.065,.101,.049),vec3(.135,.186,.11),texture2D(grain,vField.xz/8500.).g);
    float swell=texture2D(grain,vField.xz/1900.+drift*.00014).r;
    river*=.87+.23*swell;
    diffuseColor.rgb=mix(river,vec3(.29,.40,.49),fresnel);
    // Dense reed beds still cover the water when individual blades become
    // subpixel. Match the openings and height classes in SurveyField.
    vec2 label=texture2D(alphaMap,vAlphaMapUv).rb*255.;
    if(label.g<=105.){
      float edge=smoothstep(4.,96.,label.g+(swell-.5)*17.);
      vec3 shallows=mix(vec3(.055,.077,.027),vec3(.108,.096,.052),swell);
      diffuseColor.rgb=mix(diffuseColor.rgb,shallows,edge*(.85-.21*fresnel));
      roughnessFactor+=edge*.21;
    }
    if(abs(label.r-96.)<2. && label.g>110.){
      float low=step(185.,label.g);
      float density=clamp((label.g-120.-70.*low)/60.,0.,1.);
      float detail=texture2D(grain,vField.xz/518.).r;
      float cover=smoothstep(.12,.66,density);
      vec3 tips=mix(vec3(.33,.24,.078),vec3(.17,.182,.054),low);
      tips*=.55+.5*detail+.33*density;
      float blend=cover*smoothstep(25.,115.,distance(cameraPosition,vField));
      diffuseColor.rgb=mix(diffuseColor.rgb,tips,blend);
      roughnessFactor=mix(roughnessFactor,.96,blend);
    }
  #else
    diffuseColor.rgb=mix(vec3(.043,.125,.112),vec3(.34,.50,.64),fresnel);
  #endif
`;

export class Landscape {
  constructor(scene,root,renderer,sun) {
    this.verge=root.children.filter(m=>m.userData.fineVerge);
    this.windCasters=[];
    root.traverse(m=>{if(m.userData.windShadow)this.windCasters.push(m);});
    this.sun=sun;
    this.scene=scene;
    this.renderer=renderer;
    this.shared={groundShade:{value:groundOcclusion(root)},grain:{value:noiseMap()},drift:{value:new THREE.Vector2()},cover:{value:0}};
    if(root.userData.sampleTerrain){
      this.shared.rootShade={value:rootShade(root)};
      this.shared.thatch={value:dryThatch()};
      Object.assign(this.shared,loadGroundDetail());
    }
    const sky=this.sky=new Sky();
    sky.scale.setScalar(10000);
    sky.renderOrder=999;
    const uniforms=sky.material.uniforms;
    Object.assign(uniforms,this.shared);
    uniforms.turbidity.value=5;
    uniforms.rayleigh.value=1.55;
    uniforms.mieCoefficient.value=.005;
    uniforms.mieDirectionalG.value=.8;
    const cloudLayer=clouds(!!root.userData.sampleTerrain);
    sky.material.fragmentShader='uniform sampler2D grain; uniform vec2 drift; uniform float cover;\n'+
      sky.material.fragmentShader.replace('gl_FragColor = vec4( retColor',cloudLayer+'\ngl_FragColor = vec4( retColor');
    scene.add(sky);
    // Original procedural lens glare, angularly gated to sunlight near the view.
    const glarePixels=new Uint8Array(64*64*4);
    for(let y=0;y<64;y++)for(let x=0;x<64;x++){
      const r=Math.hypot((x-31.5)/31.5,(y-31.5)/31.5),i=(y*64+x)*4;
      glarePixels[i]=255;glarePixels[i+1]=228;glarePixels[i+2]=176;
      glarePixels[i+3]=Math.round(255*Math.max(0,1-r)**3);
    }
    const glareMap=new THREE.DataTexture(glarePixels,64,64);glareMap.needsUpdate=true;
    this.glare=new THREE.Sprite(new THREE.SpriteMaterial({map:glareMap,transparent:true,opacity:0,
      depthWrite:false,depthTest:true,blending:THREE.AdditiveBlending,toneMapped:false}));
    this.glare.scale.set(210,210,1);scene.add(this.glare);
    this.viewDirection=new THREE.Vector3();
    const seen=new Set();
    root.traverse(o=>{
      const m=o.material;
      if(!m || seen.has(m) || !['grass','soil','forest','wet','rice','fill','field','water','road'].includes(m.name)) return;
      seen.add(m);
      const water=m.name==='water';
      if(m.name==='rice'||m.name==='field')m.defines={CULTIVATED:1};
      if(!water&&m.map)m.defines={SURVEY_SOIL:1};
      if(water&&m.alphaMap)m.defines={SURVEY_CHANNEL:1};
      if(water) {m.roughness=.19;m.metalness=.22;}
      m.customProgramCacheKey=()=>water?'sagot-water':'sagot-land';
      m.onBeforeCompile=shader=>{
        Object.assign(shader.uniforms,this.shared);
        shader.vertexShader='varying vec3 vField;\n'+shader.vertexShader.replace('#include <begin_vertex>',
          '#include <begin_vertex>\nvField=(modelMatrix*vec4(position,1.)).xyz;');
        const key=water?'#include <normal_fragment_maps>':'#include <color_fragment>';
        shader.fragmentShader='uniform sampler2D grain; uniform sampler2D groundShade; uniform sampler2D rootShade; uniform sampler2D thatch; uniform vec2 drift; varying vec3 vField;\n'+
          (!water&&m.map?groundDetail.pars:'')+
          shader.fragmentShader.replace(key,key+(water?ripple:landscape));
        if(!water)shader.fragmentShader=shader.fragmentShader.replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
          vec2 fieldDetailUV=vField.xz/5.5;
          vec2 fieldGrain=texture2D(grain,fieldDetailUV).rg-.5;
          float detailFade=1.-smoothstep(12.,58.,distance(cameraPosition,vField));
          vec3 bump=mat3(viewMatrix)*vec3(fieldGrain.x,0.,fieldGrain.y);
          normal=normalize(normal+(bump-normal*dot(normal,bump))*.32*detailFade);
          ${groundDetail.normal}
        `);
      };
    });
    scene.fog=new THREE.FogExp2(0xcad8e1,.00055);
    scene.add(sun.target);
    sun.shadow.normalBias=.009;
    sun.shadow.bias=-.000005;
    this.cascade=new SunCascade(renderer,scene,root);
    this.direction=new THREE.Vector3();
    this.right=new THREE.Vector3();this.up=new THREE.Vector3();this.centre=new THREE.Vector3();
    this.haze=new THREE.Color(0xcad8e1);
    this.night=new THREE.Color(0x0b1428);
  }

  update(camera,focus,wind,dt,cloud,visibility) {
    const {sun,sky,scene}=this;
    for(const m of this.verge){
      const distance=m.boundingSphere.distanceToPoint(camera.position);
      m.visible=m.userData.enabled&&distance<(m.userData.detailRange??65);
      const levels=m.userData.levels;
      if(levels)m.geometry=levels[distance>(m.geometry===levels[0]?15:13)?1:0];
    }
    const sunDirection=this.direction.copy(sun.position).normalize();
    sky.material.uniforms.sunPosition.value.copy(sunDirection).multiplyScalar(400000);
    sky.position.copy(camera.position);
    this.glare.position.copy(camera.position).addScaledVector(sunDirection,1400);
    camera.getWorldDirection(this.viewDirection);
    this.glare.material.opacity=.26*THREE.MathUtils.smoothstep(this.viewDirection.dot(sunDirection),.85,.999)*
      THREE.MathUtils.smoothstep(sunDirection.y,0,.12)*(1-Math.max(0,cloud));
    this.glare.visible=this.glare.material.opacity>.002;
    this.shared.cover.value=cloud;
    const dir=wind.directionDeg*Math.PI/180;
    const distance=dt*Math.max(0,wind.speedMps+wind.gustMps);
    this.shared.drift.value.x+=distance*Math.sin(dir);
    this.shared.drift.value.y-=distance*Math.cos(dir);
    const daylight=THREE.MathUtils.smoothstep(sunDirection.y,-.12,.14);
    scene.fog.color.copy(this.night).lerp(this.haze,daylight);
    scene.fog.density=1.65/visibility;
    sun.intensity*=1.4-Math.max(0,cloud);
    const span=this.shadowRadius??32;
    // Avoid rasterising subpixel blades into the overview's kilometre-wide map.
    const fine=sun.castShadow&&span<=33&&sunDirection.y>.015;
    if(fine!==this.fine){
      for(const mesh of this.windCasters)mesh.castShadow=fine;
      this.fine=fine;
    }
    const sc=sun.shadow.camera;
    if(sc.right!==span) {
      Object.assign(sc,{left:-span,right:span,bottom:-span,top:span,near:Math.max(20,700-span*1.45),far:700+span*1.45});
      sc.updateProjectionMatrix();
    }
    // Step the map by whole texels so that still shadows do not shimmer.
    this.cascade.update(sunDirection);
    sun.shadow.autoUpdate=this.shadowLive??true;
    const texel=2*span/Math.max(1,sun.shadow.mapSize.x);
    const right=this.right.set(sunDirection.z,0,-sunDirection.x).normalize(),up=this.up.crossVectors(sunDirection,right);
    const a=focus.dot(right),b=focus.dot(up);
    const centre=this.centre.copy(focus).addScaledVector(right,Math.round(a/texel)*texel-a)
      .addScaledVector(up,Math.round(b/texel)*texel-b);
    sun.target.position.copy(centre);
    sun.position.add(centre);
    if(!this.env || Math.abs(this.lastSun-sunDirection.y)>.1 || this.lastCover!==cloud) {
      this.env?.dispose();
      this.lastSun=sunDirection.y;
      this.lastCover=cloud;
      const pmrem=new THREE.PMREMGenerator(this.renderer);
      const skyScene=new THREE.Scene();
      const copy=sky.clone();
      copy.position.setScalar(0);
      skyScene.add(copy);
      // Lower hemisphere of the HDR procedural environment: reflect ground
      // tint as well as sky; this is not a photographic site HDRI.
      const ground=new THREE.Mesh(new THREE.PlaneGeometry(18000,18000),
        new THREE.MeshBasicMaterial({color:new THREE.Color(0x797659).multiplyScalar(Math.max(.035,daylight*.6))}));
      ground.rotation.x=-Math.PI/2;ground.position.y=-2;skyScene.add(ground);

      this.env=pmrem.fromScene(skyScene,0,.1,20000);
      scene.environment=this.env.texture;
      pmrem.dispose();ground.geometry.dispose();ground.material.dispose();
    }
    scene.environmentIntensity=daylight*.36;
  }
}
