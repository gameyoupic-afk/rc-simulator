import * as THREE from 'three';

// Close-range ground. Each tile is a top-down picture of real-scale turf with
// its normals. Only its contrast is used: the survey atlas keeps the colour of
// every parcel. Rebake the tile to match site photographs.
export const TURF_M=2.4;
// Average in linear light, worked out once instead of for every pixel drawn.
function mean(image){
  const n=128,canvas=document.createElement('canvas');canvas.width=canvas.height=n;
  const g=canvas.getContext('2d',{willReadFrequently:true});g.drawImage(image,0,0,n,n);
  const {data}=g.getImageData(0,0,n,n),sum=[0,0,0];
  for(let i=0;i<data.length;i+=4)for(let c=0;c<3;c++){const v=data[i+c]/255;sum[c]+=v<=.04045?v/12.92:((v+.055)/1.055)**2.4;}
  return new THREE.Vector3(...sum.map(v=>Math.max(.004,v/(n*n))));
}
const files={turf:'ground_turf_diff.jpg',turfNormal:'ground_turf_nor.jpg'};

export function loadGroundDetail(){
  const neutral=(r,g,b)=>{
    const t=new THREE.DataTexture(new Uint8Array([r,g,b,255]),1,1);t.needsUpdate=true;return t;
  };
  const uniforms={turf:{value:neutral(128,128,128)},turfNormal:{value:neutral(128,128,255)},turfMean:{value:new THREE.Vector3(1,1,1).multiplyScalar(.2159)}};
  const loader=new THREE.TextureLoader();
  for(const [name,file] of Object.entries(files)){
    loader.load(new URL('../../assets/terrain/'+file,import.meta.url).href,map=>{
      map.wrapS=map.wrapT=THREE.RepeatWrapping;map.anisotropy=8;
      if(name==='turf'){map.colorSpace=THREE.SRGBColorSpace;uniforms.turfMean.value.copy(mean(map.image));}
      uniforms[name].value.dispose();uniforms[name].value=map;
    },undefined,()=>console.warn('Ground texture unavailable',file));
  }
  return uniforms;
}

const size=TURF_M.toFixed(2);
export const groundDetail={
  pars:`
    uniform sampler2D turf, turfNormal;
    vec3 turfBump; float turfNear;
    // Divide by the tile's own average, so any picture is neutral from afar.
    uniform vec3 turfMean;
    vec3 turfRatio(vec2 uv){return texture2D(turf,uv).rgb/turfMean;}
  `,
  color:`
    float turfRange=distance(cameraPosition,vField);
    turfNear=1.-smoothstep(70.,240.,turfRange);
    turfBump=vec3(0.);
    {
      // Two sizes at unrelated angles hide the repeat. The larger one carries
      // the structure seen from a standing eye height at 15 to 100 metres.
      vec2 uvA=q/${size}, uvB=mat2(.83,.557,-.557,.83)*q/${size}/4.3;
      float mixAB=smoothstep(.25,.75,mid.g*.5+detail.r*.5);
      // Mip levels average blades away, so restore contrast to the clumps.
      vec3 fineTurf=turfRatio(uvA),wideTurf=pow(turfRatio(uvB),vec3(1.7));
      vec3 ratio=mix(fineTurf,vec3(1.),smoothstep(16.,60.,turfRange));
      ratio*=mix(vec3(1.),wideTurf,.5+.4*mixAB);
      float cover=.75+.25*pasture;
      // Bare soil and gravel take the relief of the tile but not its greens.
      ratio=mix(vec3(dot(ratio,vec3(.3,.6,.1))),ratio,pasture);
      diffuseColor.rgb*=mix(vec3(1.),clamp(ratio,.12,2.9),cover*turfNear)*vec3(1.17,1.10,1.10);
      // Drier crowns and damp hollows over several metres.
      float dry=smoothstep(.42,.66,texture2D(grain,q/93.).g*.6+texture2D(grain,q/310.).b*.4);
      diffuseColor.rgb*=mix(vec3(1.),mix(vec3(.80,.93,.78),vec3(1.42,1.16,.86),dry),pasture*.75);
      vec3 nA=texture2D(turfNormal,uvA).xyz*2.-1.,nB=texture2D(turfNormal,uvB).xyz*2.-1.;
      nB.xy=mat2(.83,-.557,.557,.83)*nB.xy;
      turfBump=vec3(nA.x,0.,nA.y)*(1.-smoothstep(10.,45.,turfRange))+vec3(nB.x,0.,nB.y)*.7;
      turfBump*=cover*turfNear;
    }
  `,
  normal:`
    #ifdef SURVEY_SOIL
      vec3 turfView=mat3(viewMatrix)*turfBump;
      normal=normalize(normal+(turfView-normal*dot(normal,turfView))*.55);
    #endif
  `
};
