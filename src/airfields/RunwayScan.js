import * as THREE from 'three';

// Rob Tuytel / Poly Haven, Asphalt 02, CC0. Three metres per repeat.
// Keep the original pavement alive until all channels are available.
let scan;
// One download shared by the runway, the roads and the bridge. Null if incomplete.
export function pavementScan(){
  return scan??=(async()=>{
    if(typeof document==='undefined')return null;
    const loader=new THREE.TextureLoader();
    const loaded=await Promise.allSettled(['diff','nor_gl','rough'].map(channel=>
      loader.loadAsync(new URL('../../assets/terrain/asphalt_02_'+channel+'_2k.jpg', import.meta.url).href)));
    if(loaded.some(entry=>entry.status==='rejected')){
      for(const entry of loaded)entry.value?.dispose();
      console.warn('Asphalt scan incomplete. Keeping procedural pavement.');
      return null;
    }
    const maps=loaded.map(entry=>entry.value);
    maps[0].colorSpace=THREE.SRGBColorSpace;
    for(const map of maps){
      map.wrapS=map.wrapT=THREE.RepeatWrapping;
      map.anisotropy=4;
      map.needsUpdate=true;
    }
    return maps;
  })();
}

export async function loadRunwayScan(material) {
  const maps=await pavementScan();
  if(!maps)return;
  const compile=material.onBeforeCompile;
  const key=material.customProgramCacheKey();
  material.customProgramCacheKey=()=>key+'-photo-2';
  material.onBeforeCompile=shader=>{
    compile(shader);
    Object.assign(shader.uniforms,{
      scanColor:{value:maps[0]},scanNormal:{value:maps[1]},scanRough:{value:maps[2]}
    });
    shader.vertexShader='varying vec3 scanT;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      scanT=normalize(normalMatrix*vec3(1.,0.,0.));
    `);
    shader.fragmentShader=`
      uniform sampler2D scanColor, scanNormal, scanRough;
      varying vec3 scanT;
    `+shader.fragmentShader
      .replace('#include <color_fragment>',surface+'\n#include <color_fragment>')
      .replace('#include <metalnessmap_fragment>',`
        roughnessFactor=mix(roughnessFactor,clamp(.32+.70*scannedRough-.09*wear-.06*paint,.58,1.),scanWeight);
        #include <metalnessmap_fragment>
      `)
      .replace('#include <normal_fragment_maps>',`
        // The scan replaces the procedural bumps, so those need no lookups.
        vec3 scanN=normal;
        vec3 mappedN=scanN*aggregateN.z+.62*(scanT*aggregateN.x+cross(scanN,scanT)*aggregateN.y);
        normal=normalize(mix(normal,normalize(mappedN),scanWeight));
      `);
  };
  material.userData.scanReady=true;
  material.needsUpdate=true;
}

const surface=`
  #ifndef SAGOT_RUNWAY
    float white=0.;
    #ifdef SAGOT_CROSSROAD
      white=rim;
    #endif
  #endif
  float scanWeight=vPaving.y;
  // Alternate two projections to break up the scan's long seam. Rotate
  // tangent-space normals back into the same local frame before blending.
  vec2 uv=vec2(-p.y,-p.x)/3.+vec2(.54,.1);
  vec2 other=mat2(.8,.6,-.6,.8)*vec2(p.x,-p.y)/3.4+vec2(.18,.4);
  float blend=.13+.70*smoothstep(.35,.68,stain.b+.45*(weather.b-.5));
  vec3 na=texture2D(scanNormal,uv).xyz*2.-1.;
  vec3 nb=texture2D(scanNormal,other).xyz*2.-1.;
  vec3 aggregateN=mix(vec3(-na.y,na.x,na.z),vec3(mat2(.8,-.6,.6,.8)*nb.xy,nb.z),blend);
  float scannedRough=texture2D(scanRough,uv).r;
  vec3 aggregate=mix(texture2D(scanColor,uv).rgb,texture2D(scanColor,other).rgb,blend);
  // Sun-bleached binder, softer wheel tracks and faded pigment.
  float gravel=dot(aggregate,vec3(.24,.67,.09));
  vec3 bed=mix(vec3(gravel),aggregate,.45)*vec3(1.66,1.42,1.16);
  bed+=vec3(.041,.034,.026);
  bed*=.86*clamp(.99+.84*toneVariation-1.28*wear,.51,1.35);
  float flake=smoothstep(.14,.53,.55*grit.g+.25*stain.b+.2*weather.g);
  vec3 roadPaint=mix(vec3(.76,.405,.085),vec3(.78,.72,.6),white);
  bed=mix(bed,roadPaint*(.82+.27*stone+.21*toneVariation),paint*(.35+.65*flake)*.86);
  bed*=1.-stain.a*(.52+.33*weather.b);
  diffuseColor.rgb=mix(diffuseColor.rgb,bed,scanWeight);
`;
