import * as THREE from 'three';
import {vegetationUniforms} from './SagotRiVegetation.js';

// Position the same vertices in the light and camera passes. Wind is in world
// metres while the plants can be stretched unequally in height and width.
const bend=`
  #include <begin_vertex>
  vec2 root=instanceMatrix[3].xz;
  vec2 flow=vegetationWind;
  float phase=dot(root,flow/max(.01,length(flow)));
  float h=length(instanceMatrix[1].xyz);
  float pulse=.90+.34*sin(vegetationTime*2.6-phase*.81)
    +.17*sin(vegetationTime*5.1+dot(root,vec2(1.6,.86))+position.x*3.);
  float tip=clamp(position.y,0.,1.35);
  vec2 habit=sin(root*vec2(11.34,5.71)+root.yx*2.03);
  transformed.xz+=habit*.078*tip*tip;
  transformed.y*=1.+.105*habit.y*tip;
  float flex=tip*tip*h*pulse;
  vec2 axis=instanceMatrix[0].xz, sideAxis=instanceMatrix[2].xz;
  transformed.xz+=flex*vec2(dot(flow,axis)/dot(axis,axis),dot(flow,sideAxis)/dot(sideAxis,sideAxis));
  transformed.y-=.46*tip*dot(flow,flow)*flex/h;
`;
function windPass(shader){
  Object.assign(shader.uniforms,vegetationUniforms);
  shader.vertexShader='uniform float vegetationTime; uniform vec2 vegetationWind;\n'+
    shader.vertexShader.replace('#include <begin_vertex>',bend);
}
const depth=new THREE.MeshDepthMaterial({depthPacking:THREE.RGBADepthPacking,side:THREE.DoubleSide});
depth.onBeforeCompile=windPass;
depth.customProgramCacheKey=()=> 'sagot-plant-depth';

export function shadePlant(mesh){
  mesh.castShadow=mesh.receiveShadow=true;
  mesh.customDepthMaterial=depth;
  mesh.userData.windShadow=true;
}

export function plantSurface(reed){
  const mat=new THREE.MeshLambertMaterial({
    name:reed?'Sagot reed fringe':'reeds',side:THREE.DoubleSide,vertexColors:true
  });
  mat.customProgramCacheKey=()=>reed?'reed-light':'grass-light';
  mat.onBeforeCompile=shader=>{
    windPass(shader);
    shader.vertexShader=(reed?'attribute float silk;\n':'')+'varying vec3 vFoliage;\n'+
      shader.vertexShader.replace('#include <color_vertex>',`
        #include <color_vertex>
        float flower=${reed?'silk':'0.'};
        vFoliage=vec3(clamp(position.y,0.,1.),flower,0.);
        float straw=.5+.5*sin(dot(instanceMatrix[3].xz,vec2(4.41,8.29)));
        vec3 husk=mix(vec3(.38,.261,.153),vec3(.68,.57,.40),straw);
        vColor.rgb=mix(vColor.rgb,husk*color.r,flower);
        vColor.rgb*=.71+.37*smoothstep(.02,.73,position.y);
      `).replace('#include <project_vertex>',`
        #include <project_vertex>
        // Blades narrower than a pixel take turns in being hit by its samples.
        // Let neighbours converge on the shade of their clump, so that the swap
        // no longer shows as glitter.
        float pixelM=gl_Position.w/projectionMatrix[1][1]/450.;
        vFoliage.z=smoothstep(.003,.016,pixelM);
        #ifdef USE_INSTANCING_COLOR
          float body=clamp(position.y,0.,1.);
          vColor.rgb=mix(vColor.rgb,instanceColor.rgb*mix(vec3(.93,.95,.80),vec3(.95,.80,.56),.8*flower)*(.25+.86*body)*(.71+.37*smoothstep(.02,.73,body)),(.8-.5*flower)*vFoliage.z);
        #endif
      `);
    shader.fragmentShader='varying vec3 vFoliage;\n'+shader.fragmentShader.replace('#include <normal_fragment_begin>',`
      #include <normal_fragment_begin>
      vec3 skyward=mat3(viewMatrix)*vec3(0.,1.,0.);
      // Blades transmit some light from the reverse face. Keep their edges
      // directional, with a softer response for the silk of the panicle.
      float fibre=vFoliage.y;
      normal=normalize(normal*mix(.57,.28,fibre)*(1.-.75*vFoliage.z)+skyward);
    `).replace('#include <lights_fragment_end>',`
      #include <lights_fragment_end>
      #if NUM_DIR_LIGHTS > 0
        float rim=pow(max(0.,dot(normalize(vViewPosition)*-1.,directionalLights[0].direction)),4.);
        reflectedLight.directDiffuse*=1.+vec3(.44,.38,.19)*rim*(.35+vFoliage.x+fibre);
      #endif
    `);
  };
  return mat;
}
