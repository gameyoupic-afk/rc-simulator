import * as THREE from 'three';

// Rob Tuytel / Poly Haven, Asphalt 02, CC0. Three metres per repeat.
// Keep the original pavement alive until all channels are available.
export async function loadRunwayScan(material,centerU) {
  const loader=new THREE.TextureLoader();
  const channels=['diff','nor_gl','rough'];
  const loaded=await Promise.allSettled(channels.map(channel=>
    loader.loadAsync(new URL('../../assets/terrain/asphalt_02_'+channel+'_2k.jpg', import.meta.url).href)));
  if(loaded.some(entry=>entry.status==='rejected')){
    for(const entry of loaded)entry.value?.dispose();
    console.warn('Asphalt scan incomplete. Keeping procedural pavement.');
    return;
  }
  const maps=loaded.map(entry=>entry.value);
  maps[0].colorSpace=THREE.SRGBColorSpace;
  for(const map of maps){
    map.wrapS=map.wrapT=THREE.RepeatWrapping;
    map.anisotropy=8;
    map.needsUpdate=true;
  }
  material.addEventListener('dispose',()=>maps.forEach(map=>map.dispose()));
  const compile=material.onBeforeCompile;
  const key=material.customProgramCacheKey();
  material.customProgramCacheKey=()=>key+'-photo-1';
  material.onBeforeCompile=shader=>{
    compile(shader);
    Object.assign(shader.uniforms,{
      scanColor:{value:maps[0]},scanNormal:{value:maps[1]},scanRough:{value:maps[2]},
      lineupU:{value:centerU}
    });
    shader.vertexShader='varying vec3 scanT;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      scanT=normalize(normalMatrix*vec3(1.,0.,0.));
    `);
    shader.fragmentShader=`
      uniform sampler2D scanColor, scanNormal, scanRough;
      uniform float lineupU;
      varying vec3 scanT;
    `+shader.fragmentShader
      .replace('#include <color_fragment>',surface+'\n#include <color_fragment>')
      .replace('#include <metalnessmap_fragment>',`
        roughnessFactor=mix(roughnessFactor,clamp(.32+.70*scannedRough-.09*wear-.06*paint,.58,1.),scanWeight);
        #include <metalnessmap_fragment>
      `)
      .replace('#include <normal_fragment_maps>',`
        vec3 scanN=normal;
        #include <normal_fragment_maps>
        vec3 mappedN=scanN*aggregateN.z+.62*(scanT*aggregateN.x+cross(scanN,scanT)*aggregateN.y);
        normal=normalize(mix(normal,normalize(mappedN),scanWeight));
      `);
  };
  material.userData.scanReady=true;
  material.needsUpdate=true;
}

const surface=`
  // Photo 1 ground footprint in runway metres, with soft margins.
  float forwardM=p.x+5.56;
  float rightM=p.y-lineupU+.23;
  float margin=min(forwardM,min(.69*forwardM+rightM,1.09*forwardM-rightM));
  float scanWeight=vPaving.y*smoothstep(-1.1,0.,margin);
  // Alternate two projections to break up the scan's long seam. Rotate
  // tangent-space normals back into the same local frame before blending.
  vec2 uv=vec2(-p.y,-p.x)/3.+vec2(.54,.1);
  vec2 other=mat2(.8,.6,-.6,.8)*vec2(p.x,-p.y)/3.4+vec2(.18,.4);
  float blend=.13+.70*smoothstep(.35,.68,stain.b+.45*(weather.b-.5));
  vec3 na=texture2D(scanNormal,uv).xyz*2.-1.;
  vec3 nb=texture2D(scanNormal,other).xyz*2.-1.;
  vec3 aggregateN=mix(vec3(-na.y,na.x,na.z),vec3(mat2(.8,-.6,.6,.8)*nb.xy,nb.z),blend);
  float scannedRough=mix(texture2D(scanRough,uv).r,texture2D(scanRough,other).r,blend);
  vec3 aggregate=mix(texture2D(scanColor,uv).rgb,texture2D(scanColor,other).rgb,blend);
  // Sun-bleached binder, softer wheel tracks and faded pigment.
  float gravel=dot(aggregate,vec3(.24,.67,.09));
  vec3 bed=mix(vec3(gravel),aggregate,.45)*vec3(1.66,1.42,1.16);
  bed+=vec3(.041,.034,.026);
  bed*=clamp(.99+.84*toneVariation-1.28*wear,.51,1.35);
  float flake=smoothstep(.14,.53,.55*grit.g+.25*stain.b+.2*weather.g);
  vec3 roadPaint=mix(vec3(.76,.405,.085),vec3(.78,.72,.6),white);
  bed=mix(bed,roadPaint*(.82+.27*stone+.21*toneVariation),paint*flake*.39);
  bed*=1.-stain.a*(.52+.33*weather.b);
  diffuseColor.rgb=mix(diffuseColor.rgb,bed,scanWeight);
`;
