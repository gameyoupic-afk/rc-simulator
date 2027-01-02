import * as THREE from 'three';

// One linear RGBA tile packs height, aggregate, patchiness and hairline cracks.
// Per-surface scale and rotation vary independently of the paint in metre space.
function makePavementTile() {
  let seed=14773;
  const random=()=>{
    seed=(Math.imul(1664525,seed)+1013904223)>>>0;
    return seed/4294967296;
  };
  const side=512, rgba=new Uint8Array(side*side*4);
  const noise=Float32Array.from({length:side*side},random);
  const wrap=(x,y)=>((y & (side-1))*side+(x & (side-1)));
  function filtered(x,y,size) {
    const a=x-x%size, b=y-y%size;
    const tx=(x-a)/size, ty=(y-b)/size;
    const sx=tx*tx*(3-2*tx), sy=ty*ty*(3-2*ty);
    const low=noise[wrap(a,b)]*(1-sx)+noise[wrap(a+size,b)]*sx;
    const high=noise[wrap(a,b+size)]*(1-sx)+noise[wrap(a+size,b+size)]*sx;
    return low*(1-sy)+high*sy;
  }
  for(let y=0;y<side;y++) for(let x=0;x<side;x++) {
    const i=wrap(x,y);
    rgba[4*i]=255*noise[i];
    rgba[4*i+1]=255*(0.67*filtered(x,y,4)+0.33*filtered(x,y,2));
    rgba[4*i+2]=255*(0.48*filtered(x,y,64)+0.35*filtered(x,y,32)+0.17*filtered(x,y,16));
  }
  // Wrap each stroke across tile boundaries, including the shorter branches.
  function crack(x,y,angle,count,strength) {
    for(let i=0;i<count;i++) {
      const p=4*wrap(Math.floor(x),Math.floor(y))+3;
      rgba[p]=Math.max(rgba[p],strength*Math.min(1,i/14,(count-i)/24));
      x+=Math.cos(angle)+(random()-0.5)*0.83;
      y+=Math.sin(angle)+(random()-0.5)*0.83;
      angle+=(random()-0.5)*0.36;
      if(strength>130 && random()<0.015) crack(x,y,angle+1.05,32+random()*62,105);
    }
  }
  for(let i=0;i<6;i++) crack(random()*side,random()*side,random()*6.28,110+random()*240,205);
  const tile=new THREE.DataTexture(rgba,side,side);
  tile.wrapS=tile.wrapT=THREE.RepeatWrapping;
  tile.generateMipmaps=true;
  tile.minFilter=THREE.LinearMipmapLinearFilter;
  tile.magFilter=THREE.LinearFilter;
  tile.anisotropy=4;
  tile.needsUpdate=true;
  return tile;
}

const helpers=`
varying vec3 vPaving;
float paintBand(float distanceM, float halfWidthM, float pixelM) {
  float feather = max(0.0001, 0.5 * pixelM);
  return (1.0 - smoothstep(halfWidthM-feather, halfWidthM+feather, abs(distanceM)))
       * min(1.0, 2.0*halfWidthM/max(pixelM,0.0001));
}
`;

const finish=`
  vec2 p = vPaving.xz;
  vec4 grit = texture2D(bumpMap, vBumpMapUv);
  vec3 weather = texture2D(bumpMap, mat2(0.80,0.60,-0.60,0.80) * p * 0.085).rgb;
  vec4 stain = texture2D(bumpMap, p * vec2(0.078,0.059) + 0.032 * weather.gb);
  float stone = (grit.r-0.5)*0.72 + (grit.g-0.5)*0.75 + (grit.b-0.5)*0.20;
  float toneVariation = (weather.b-0.5)*0.32 + (stain.b-0.5)*0.24 + (weather.r-0.5)*0.16;
  float wear = 0.0;
  float paint = 0.0;
  vec2 pixel = fwidth(p);
  diffuseColor.rgb *= max(0.22, 1.0 + stone + toneVariation);
  #ifdef SAGOT_RUNWAY
    float along = p.y + halfLength;
    float side = abs(p.x);
    // Soft longitudinal wheel paths and lighter, dusty edges.
    float drift = 0.09*sin(p.y*0.089) + 0.016*sin(p.y*0.61);
    float track = abs(abs(mod(side+drift,3.5)-1.75)-0.78);
    wear = (1.0-smoothstep(0.04,0.39,track)) * (0.08 + 0.17*weather.b);
    // Provisional short rubber scuffs in touchdown zones, not surveyed paint.
    float touchdown=exp(-pow((abs(p.y)-halfLength*.57)/19.,2.));
    float scuff=(1.-smoothstep(.018,.08,abs(mod(side+drift+.16,.71)-.355)))*
      smoothstep(.28,.82,stain.b)*touchdown;
    wear=max(wear,.3*scuff);
    diffuseColor.rgb *= 1.0-wear;
    diffuseColor.rgb += vec3(0.036,0.027,0.016) * smoothstep(halfWidth-0.48,halfWidth,side) * (0.4+grit.b);

    // Filter all road paint analytically. No separate decals or contact bumps.
    float center = paintBand(side-0.13,0.06,pixel.x) * step(1.0,halfLength-abs(p.y));
    float edge = paintBand(side-(halfWidth-0.18),0.08,pixel.x) * step(0.5,halfLength-abs(p.y));
    float segment = mod(along+2.7,8.4)-4.2;
    float dashes = paintBand(side-3.5,0.065,pixel.x) *
      mix(paintBand(segment,1.5,pixel.y),3.0/8.4,smoothstep(2.0,8.4,pixel.y));
    float stopBar = paintBand(along-1.5,0.11,pixel.y);
    float white = max(edge,max(dashes,stopBar));
    paint = max(white,center) * smoothstep(0.1,0.28,grit.g*0.7+weather.g*0.3);
    vec3 pigment = mix(vec3(0.86,0.56,0.055),vec3(0.83,0.82,0.74),white);
    diffuseColor.rgb=mix(diffuseColor.rgb,pigment*(0.86+0.22*stone+0.20*toneVariation),paint*vPaving.y);
  #endif
  #ifdef SAGOT_CROSSROAD
    // Runs across the runway axis: yellow centre line, white edge lines.
    float mouth=smoothstep(halfWidth+1.5,halfWidth+2.,abs(p.x));
    float middle=paintBand(abs(p.y)-.11,.055,pixel.y),rim=paintBand(abs(p.y)-4.05,.06,pixel.y);
    wear=.13*(1.-smoothstep(.1,.42,abs(abs(abs(p.y)-2.1)-.76)));
    paint=max(middle,rim)*mouth*vPaving.y*smoothstep(.1,.3,grit.g*.7+weather.g*.3);
    diffuseColor.rgb=mix(diffuseColor.rgb*(1.-wear),mix(vec3(.80,.50,.06),vec3(.78,.76,.69),rim),.9*paint);
  #endif
  #ifdef SAGOT_SURVEY
    // Dark deposits collect against the face of the 20 cm raised kerb.
    #ifdef SAGOT_CURB
      float spall = smoothstep(.63,.82,grit.g*.44+stain.g*.56);
      diffuseColor.rgb *= (.69+.3*vPaving.y) * (1.-spall*.26);
    #endif
    #ifdef SAGOT_SHOULDER
      float s=abs(p.x)-halfWidth;
      float damp=1.-smoothstep(.16,.32+.56*stain.b,s);
      float margin=s-(shoulderWidth-.40)+.52*(weather.g-.5)+.84*(stain.b-.5);
      float sand=smoothstep(-.72,.13,margin+.15*grit.g);
      float verge=smoothstep(.05,.59,margin+.36*(grit.g-.5));
      float gritShadow=smoothstep(.61,.88,grit.g)*(.24+.56*weather.b);
      vec3 dust=mix(vec3(.193,.144,.085),vec3(.104,.098,.048),verge);
      diffuseColor.rgb=mix(diffuseColor.rgb,dust*(.88+stone),.87*sand);
      diffuseColor.rgb*=1.-.32*damp-.35*gritShadow;
    #endif
    #ifdef SAGOT_RUNWAY
      float weathering=smoothstep(.54,.88,grit.g*.25+weather.g*.45+stain.b*.3);
      diffuseColor.rgb*=1.-.45*weathering*paint;
    #endif
  #endif
  #ifdef SAGOT_CURB
    float joint = paintBand(mod(p.y+0.5,1.0)-0.5,0.005,pixel.y);
    diffuseColor.rgb *= 1.0-0.57*joint;
  #endif
  #ifdef SAGOT_SHOULDER
    diffuseColor.rgb *= 1.0+0.35*stone;
    diffuseColor.rgb *= 1.0-0.33*exp(-4.5*abs(abs(p.x)-halfWidth-0.16));
  #endif
  diffuseColor.rgb *= 1.0-stain.a*(0.38+weather.b*0.54);
`;

let tile;
export function pavement(kind,color,runway,survey=false) {
  tile ??= makePavementTile();
  const material=new THREE.MeshStandardMaterial({
    name:'Sagot '+kind, color, roughness:0.94, bumpMap:tile,
    bumpScale:kind==='shoulder'?0.32:0.18
  });
  material.defines={...material.defines,['SAGOT_'+kind.toUpperCase()]:1};
  if(survey)material.defines.SAGOT_SURVEY=1;
  material.customProgramCacheKey=()=>'sagot-paving-v3-'+kind+'-'+survey;
  material.onBeforeCompile=shader=>{
    shader.uniforms.halfWidth={value:runway.asphaltWidthM/2};
    shader.uniforms.shoulderWidth={value:runway.shoulderWidthM};
    shader.uniforms.halfLength={value:runway.lengthM/2};
    shader.vertexShader='varying vec3 vPaving;\n'+shader.vertexShader.replace('#include <uv_vertex>',`
      #include <uv_vertex>
      vPaving=vec3(position.x,max(0.,normal.y),position.z);
      #ifdef SAGOT_SHOULDER
        vBumpMapUv=position.xz*0.255;
      #else
        vBumpMapUv=position.xz*0.62;
      #endif
      #ifdef SAGOT_CURB
        // Seen from the side, a top-down pattern smears into vertical streaks.
        if(abs(normal.x)>.7){
          vBumpMapUv=vec2(position.z,position.y)*0.62;
          vPaving.x+=position.y;
        }else if(abs(normal.z)>.7){
          vBumpMapUv=vec2(position.x,position.y)*0.62;
          vPaving.z+=position.y;
        }
      #endif
    `);
    shader.fragmentShader='uniform float halfWidth; uniform float halfLength; uniform float shoulderWidth;\n'+helpers+
      shader.fragmentShader.replace('#include <map_fragment>',finish)
        .replace('#include <roughnessmap_fragment>',`
          float roughnessFactor=clamp(roughness + (grit.g-0.5)*0.19 - 0.28*wear - 0.13*paint,0.55,1.0);
        `);
  };
  return material;
}
