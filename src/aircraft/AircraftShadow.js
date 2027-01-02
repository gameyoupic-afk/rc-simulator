import * as THREE from 'three';

// Mesh-space minima of the three tyres on the registered ANGEL scan, in metres.
// The visual tail-down rotation is applied by the aircraft's matrixWorld.
const tyres=[
  new THREE.Vector3(-.13678,-.16998,-.14163),
  new THREE.Vector3( .13657,-.17000,-.14304),
  new THREE.Vector3(-.00014,-.10273, .63741)
];
const edge=.94;
const sizes={Lowest:128,Low:128,Medium:256,High:512,VeryHigh:768,Ultra:1024};

// Light-space XY covers only the aircraft. Z is signed distance from its
// origin, positive away from the sun. Keep distant receivers beyond the
// caster camera's far plane instead of clipping their shadow at altitude.
const sampling=`
  uniform highp sampler2DShadow airDepth;
  uniform sampler2D airCoverage;
  uniform float airSun, airTexel;
  varying vec3 vAircraftLight;
  float aircraftOcclusion(){
    vec3 p=vAircraftLight;
    float footprint=max(length(dFdx(p.xy)),length(dFdy(p.xy)));
    if(airSun<=0. || max(abs(p.x-.5),abs(p.y-.5))>=.5 || p.z<-.94 || p.z>60.)return 0.;
    // Approximate the sun's angular radius. Mipmapped area coverage prevents
    // narrow wings and the propeller from strobing at long viewing distances.
    float diameter=max(footprint,.0093*max(p.z,0.)/1.88);
    float lod=log2(max(1.,diameter/airTexel));
    // R includes translucent propeller coverage. G is the opaque airframe.
    vec2 coverage=textureLod(airCoverage,p.xy,lod).rg;
    float shade=coverage.r;
    if(p.z<1.){
      // Compare against the front surface for nearby objects and self-shadow.
      float bias=airTexel*1.88*.35;
      float depth=.5+.5*(p.z-bias);
      float blocked=1.-textureLod(airDepth,vec3(p.xy,depth),0.);
      blocked=max(blocked,coverage.r-coverage.g);
      shade=mix(blocked,shade,smoothstep(.78,1.,p.z));
    }
    return airSun*shade*(1.-smoothstep(32.,60.,p.z));
  }
`;

// Ambient contact is independent of direct sunlight. Evaluate on the asphalt
// itself, so it cannot float over the runway edge or fight the surface depth.
const contact=`
  uniform vec3 airTyres[3], airCentre;
  uniform vec2 airForward;
  uniform float airContact;
  varying vec3 vApron;
  vec2 axial(vec2 d){
    return vec2(dot(d,vec2(-airForward.y,airForward.x)),dot(d,airForward));
  }
  float tyreAO(vec3 tyre,vec2 scale){
    float gap=max(0.,tyre.y-vApron.y);
    vec2 d=axial(vApron.xz-tyre.xz)/(scale+gap*.55);
    return exp(-dot(d,d))*(1.-smoothstep(.001,.055,gap));
  }
  float contactAO(){
    vec3 d=vApron-airCentre;
    if(airContact==0. || dot(d,d)>1.)return 1.;
    vec2 body=axial(d.xz)/vec2(.18,.36);
    float belly=.24*exp(-dot(body,body))*(1.-smoothstep(.16,.46,-d.y));
    float main=tyreAO(airTyres[0],vec2(.019,.028))+tyreAO(airTyres[1],vec2(.019,.028));
    float tail=tyreAO(airTyres[2],vec2(.010,.015));
    return 1.-min(.91,belly+.77*main+.64*tail);
  }
`;

export class AircraftShadow {
  constructor(field,runway){
    this.camera=new THREE.OrthographicCamera(-edge,edge,edge,-edge,.25,2.25);
    this.mask=new THREE.Scene();
    this.mask.background=new THREE.Color(0);
    // Write the far skin of the closed scan to avoid self-shadow stripes at
    // grazing angles. The prop disc contributes opacity without writing depth.
    this.white=new THREE.MeshBasicMaterial({side:THREE.BackSide,toneMapped:false});
    this.receivers=new WeakSet();
    this.uniforms={
      airProjection:{value:new THREE.Matrix4()},airSun:{value:0},
      airDepth:{value:null},airCoverage:{value:null},airTexel:{value:0},
      airCentre:{value:new THREE.Vector3()},airForward:{value:new THREE.Vector2()},
      airTyres:{value:tyres.map(p=>p.clone())},airContact:{value:0}
    };
    for(const group of [field,runway])group.traverse(o=>{
      if(o.receiveShadow&&o.isMesh)this.receive(o.material);
    });
  }

  receive(material){
    if(!material || this.receivers.has(material) ||
        !(material.isMeshStandardMaterial||material.isMeshLambertMaterial||material.isMeshPhongMaterial))return;
    this.receivers.add(material);
    const apron=!!material.defines?.SAGOT_RUNWAY;
    const compile=material.onBeforeCompile, key=material.customProgramCacheKey();
    material.customProgramCacheKey=()=>key+'-angel-shadow'+(apron?'-contact':'');
    material.onBeforeCompile=(shader,renderer)=>{
      compile.call(material,shader,renderer);
      Object.assign(shader.uniforms,this.uniforms);
      shader.vertexShader=`
        uniform mat4 airProjection;
        varying vec3 vAircraftLight;
        ${apron?'varying vec3 vApron;':''}
      `+shader.vertexShader.replace('#include <project_vertex>',`
        #include <project_vertex>
        vec3 airWorld=cameraPosition+transpose(mat3(viewMatrix))*mvPosition.xyz;
        vAircraftLight=(airProjection*vec4(airWorld,1.)).xyz;
        vAircraftLight.xy=vAircraftLight.xy*.5+.5;
        ${apron?'vApron=airWorld;':''}
      `);
      shader.fragmentShader=sampling+(apron?contact:'')+shader.fragmentShader.replace('#include <lights_fragment_end>',`
        #include <lights_fragment_end>
        float sunshine=1.-aircraftOcclusion();
        reflectedLight.directDiffuse*=sunshine;
        reflectedLight.directSpecular*=sunshine;
        ${apron?'reflectedLight.indirectDiffuse*=contactAO();':''}
      `);
    };
    material.needsUpdate=true;
  }

  quality(name){
    const size=sizes[name];
    if(this.target?.width===size)return;
    this.target?.dispose();
    const depth=new THREE.DepthTexture(size,size);
    depth.compareFunction=THREE.LessEqualCompare;
    depth.minFilter=depth.magFilter=THREE.LinearFilter;
    this.target=new THREE.WebGLRenderTarget(size,size,{
      depthTexture:depth,generateMipmaps:true,minFilter:THREE.LinearMipmapLinearFilter
    });
    this.blank=true;
    this.uniforms.airTexel.value=1/size;
    this.uniforms.airDepth.value=depth;
    this.uniforms.airCoverage.value=this.target.texture;
  }

  // Share the scan's animated vertex data. Do not move the visible model
  // between scenes, or duplicate its shadow in the coarse landscape map.
  bind(model){
    this.model=model;
    this.mask.clear();
    model.traverse(source=>{
      if(!source.isMesh||!(source.castShadow||source.userData.airShadowCaster||source.userData.propCoverage))return;
      source.userData.airShadowCaster=source.castShadow||source.userData.airShadowCaster;
      source.castShadow=false;
      if(source.receiveShadow)this.receive(source.material);
      const material=source.userData.propCoverage?new THREE.MeshBasicMaterial({
        color:0xff0000,alphaMap:source.material.alphaMap,side:THREE.DoubleSide,
        transparent:true,depthWrite:false,toneMapped:false,forceSinglePass:true
      }):this.white;
      const proxy=new THREE.Mesh(source.geometry,material);
      proxy.matrixAutoUpdate=false;
      proxy.morphTargetInfluences=source.morphTargetInfluences;
      proxy.userData.source=source;
      this.mask.add(proxy);
    });
  }

  update(renderer,aircraft,sunDirection,broken){
    const u=this.uniforms;
    u.airSun.value=0;
    u.airContact.value=0;
    if(this.blank){
      // Every receiver samples this map, even at night when nothing is drawn
      // into it. Until the GPU has created it, those draws fail altogether.
      const bound=renderer.getRenderTarget();
      renderer.setRenderTarget(this.target);renderer.clear();renderer.setRenderTarget(bound);
      this.blank=false;
    }
    if(broken)return;
    const model=aircraft.levels[0].object;
    if(model!==this.model||this.loaded!==aircraft.userData.loaded){this.loaded=aircraft.userData.loaded;this.bind(model);}
    aircraft.updateMatrixWorld(true);
    u.airCentre.value.copy(aircraft.position);
    const m=aircraft.matrixWorld.elements;
    u.airForward.value.set(-m[8],-m[10]).normalize();
    u.airContact.value=aircraft.userData.loaded && (aircraft.userData.gearExtension??1)>.9?1:0;
    (aircraft.userData.tyres??tyres).forEach((p,i)=>u.airTyres.value[i].copy(p).applyMatrix4(aircraft.matrixWorld));
    u.airSun.value=THREE.MathUtils.smoothstep(sunDirection.y,.005,.085);
    if(!u.airSun.value)return;
    for(const proxy of this.mask.children){
      const source=proxy.userData.source;
      proxy.geometry=source.geometry;
      proxy.visible=source.visible&&source.parent.visible;
      if(source.userData.propCoverage)proxy.material.opacity=source.material.opacity;
      proxy.matrix.copy(source.matrixWorld);
    }
    const cam=this.camera;
    cam.position.copy(aircraft.position).addScaledVector(sunDirection,1.25);
    cam.lookAt(aircraft.position);
    cam.updateMatrixWorld();
    u.airProjection.value.multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse);
    const previous=renderer.getRenderTarget();
    renderer.setRenderTarget(this.target);
    try{renderer.render(this.mask,cam);}
    finally{renderer.setRenderTarget(previous);}
  }
}
