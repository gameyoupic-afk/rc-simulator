import * as THREE from 'three';
import {plantDetail} from '../airfields/PlantLod.js';

// Sun shadows for the whole field in two parts. The existing map follows the
// aircraft every frame. This second map holds trees, scrub and buildings over
// the surrounding kilometre and is redrawn only after the sun has moved.
const SIZES={Lowest:0,Low:0,Medium:2048,High:3072,VeryHigh:3072,Ultra:4096};
const HALF=540,DISTANCE=1400,MOVED=Math.cos(THREE.MathUtils.degToRad(1));

// A carrier light supplies the map and its matrix through the renderer's own
// shadow plumbing. It emits nothing, and the shader below never shades with it.
const pars=`
#if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS == 2
  float fieldTap(vec2 uv,float z){return step(z,unpackRGBAToDepth(texture2D(directionalShadowMap[1],uv)));}
  float fieldShadow(){
    vec3 p=vDirectionalShadowCoord[1].xyz;
    vec2 rim=abs(p.xy-.5);
    float edge=max(rim.x,rim.y);
    if(edge>=.5||p.z>1.)return 1.;
    vec2 size=directionalLightShadows[1].shadowMapSize;
    p.z+=directionalLightShadows[1].shadowBias;
    vec2 t=p.xy*size-.5,f=fract(t),e=1./size;
    vec2 a=(floor(t)+.5)*e;
    float lit=mix(mix(fieldTap(a,p.z),fieldTap(a+vec2(e.x,0.),p.z),f.x),
      mix(fieldTap(a+vec2(0.,e.y),p.z),fieldTap(a+e,p.z),f.x),f.y);
    return mix(lit,1.,smoothstep(.44,.5,edge));
  }
  // Tent filter over 3 x 3 texels; the stock soft filter reads the map 25 times.
  float nearShadow(vec3 p){
    DirectionalLightShadow s=directionalLightShadows[0];
    vec2 size=s.shadowMapSize,t=p.xy*size,c=floor(t)+.5,f=t-floor(t),e=1./size;
    float z=p.z+s.shadowBias;
    vec3 x=.5*vec3((1.-f.x)*(1.-f.x),1.+2.*f.x-2.*f.x*f.x,f.x*f.x);
    vec3 y=.5*vec3((1.-f.y)*(1.-f.y),1.+2.*f.y-2.*f.y*f.y,f.y*f.y);
    float lit=0.;
    for(int j=0;j<3;j++)for(int i=0;i<3;i++)
      lit+=x[i]*y[j]*step(z,unpackRGBAToDepth(texture2D(directionalShadowMap[0],(c+vec2(float(i-1),float(j-1)))*e)));
    return lit;
  }
  float sunCascade(){
    // Exactly one map is sampled except in the narrow seam between the two.
    vec3 p=vDirectionalShadowCoord[0].xyz;
    float edge=max(abs(p.x-.5),abs(p.y-.5));
    float near=p.z<=1.?1.-smoothstep(.42,.49,edge):0.;
    float lit=1.;
    if(near<1.)lit=fieldShadow();
    if(near>0.){
      lit=mix(lit,nearShadow(p),near);
    }
    return lit;
  }
#endif
`;

export function installCascade(chunks=THREE.ShaderChunk){
  if(chunks.shadowmap_pars_fragment.includes('sunCascade'))return;
  chunks.shadowmap_pars_fragment+=pars;
  const block='#if ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )';
  if(!chunks.lights_fragment_begin.includes(block))throw Error('Unexpected Three.js lighting chunk');
  // Other renderers on the page, such as the 3D transmitter, keep the stock loop.
  chunks.lights_fragment_begin=chunks.lights_fragment_begin.replace(block,`
#if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS == 2 && defined( RE_Direct )
  getDirectionalLightInfo( directionalLights[0], directLight );
  directLight.color *= ( directLight.visible && receiveShadow ) ? sunCascade() : 1.0;
  RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
#endif
#if ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct ) && !( defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS == 2 )`);
}

export class SunCascade {
  constructor(renderer,scene,root){
    installCascade();
    Object.assign(this,{renderer,scene,root,baked:new THREE.Vector3()});
    const light=this.light=new THREE.DirectionalLight(0x000000,0);
    light.name='Field shadow carrier';
    light.shadow.autoUpdate=false;
    light.shadow.bias=-.0004;
    light.shadow.normalBias=.16;
    Object.assign(light.shadow.camera,{left:-HALF,right:HALF,top:HALF,bottom:-HALF,near:300,far:2500});
    scene.add(light,light.target);
    // Distant crowns are detailed enough for 30 cm texels. A viewpoint far above
    // the field selects them and leaves nothing else to draw in this pass.
    this.camera=new THREE.PerspectiveCamera(1,1,.1,1);
    this.camera.position.set(0,6000,0);this.camera.lookAt(0,9000,1);
    this.camera.updateMatrixWorld();
    this.scratch=new THREE.WebGLRenderTarget(1,1);
  }
  quality(name){
    const size=SIZES[name],{light}=this;
    light.visible=light.castShadow=!!size;
    if(light.shadow.mapSize.x!==size||!size){light.shadow.map?.dispose();light.shadow.map=null;}
    if(size)light.shadow.mapSize.set(size,size);
    this.baked.set(0,0,0);
  }
  // Draw the map that follows the aircraft, with light meshes standing in for
  // detailed plants. The main pass then only reads it.
  near(sky){
    const {renderer,scene}=this,target=renderer.getRenderTarget(),auto=renderer.shadowMap.autoUpdate,shown=sky.visible;
    plantDetail.shadow=true;sky.visible=false;
    renderer.shadowMap.autoUpdate=true;
    renderer.setRenderTarget(this.scratch);
    try{renderer.render(scene,this.camera);}
    finally{plantDetail.shadow=false;sky.visible=shown;renderer.setRenderTarget(target);renderer.shadowMap.autoUpdate=auto;}
  }
  // Returns true when the map was redrawn.
  update(direction){
    if(!this.light.visible||direction.y<.02||this.baked.dot(direction)>MOVED)return false;
    const {light,renderer,scene,root}=this;
    this.baked.copy(direction);
    light.position.copy(direction).multiplyScalar(DISTANCE);
    light.updateMatrixWorld();
    // Only permanent scenery belongs in a map that outlives the frame.
    const hidden=[],resting=[];
    for(const o of scene.children)if(o!==root&&!o.isLight&&o.visible){hidden.push(o);o.visible=false;}
    root.traverse(o=>{if(o.userData.windShadow&&o.castShadow){resting.push(o);o.castShadow=false;}});
    const lights=[];
    for(const o of scene.children)if(o.isDirectionalLight&&o!==light){lights.push([o,o.shadow.autoUpdate]);o.shadow.autoUpdate=false;}
    const target=renderer.getRenderTarget(),auto=renderer.shadowMap.autoUpdate;
    light.shadow.needsUpdate=true;
    renderer.shadowMap.autoUpdate=true;
    renderer.setRenderTarget(this.scratch);
    try{renderer.render(scene,this.camera);}
    finally{
      renderer.setRenderTarget(target);
      renderer.shadowMap.autoUpdate=auto;
      for(const o of hidden)o.visible=true;
      for(const o of resting)o.castShadow=true;
      for(const [o,value] of lights)o.shadow.autoUpdate=value;
    }
    return true;
  }
}
