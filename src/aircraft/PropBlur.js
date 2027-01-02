import * as THREE from 'three';

// What the eye sees of a turning propeller: each blade smeared over the arc it
// covers during one drawn frame. Sharp blades drawn once per frame seem to stand
// still whenever they advance by a whole blade spacing (4 blades at 900 rpm and
// 60 Hz, at 450 rpm and 30 Hz), so the limit follows the blades and the frame rate.
const {smoothstep}=THREE.MathUtils;
// Blade spacings passed per frame.
export const bladeSweep=(rpm,blades,frame)=>rpm/60*blades*frame;
// 0 sharp blades only, 1 smeared blades only.
export const bladeBlur=sweep=>smoothstep(sweep,.1,.3);

// Share of the circumference that the blades cover at radius r (0 hub, 1 tip).
function coverage(solid){
  const size=128,pixels=new Uint8Array(size*size*2);
  for(let i=0;i<size*size;i++){
    const r=Math.hypot(i%size+.5-size/2,Math.floor(i/size)+.5-size/2)/(size/2);
    pixels[i*2+1]=Math.round(255*solid(r));
  }
  const map=new THREE.DataTexture(pixels,size,size,THREE.RGFormat);
  map.magFilter=map.minFilter=THREE.LinearFilter;map.needsUpdate=true;
  return map;
}
// Angle of the blade tips around the shaft, modulo the blade spacing. `place`
// writes vertex i in the frame of the disc: shaft +Z, centre 0.
export function bladeAngle(count,place,blades,radius){
  const v=new THREE.Vector3();let c=0,s=0;
  for(let i=0;i<count;i++){
    place(v,i);if(Math.hypot(v.x,v.y)<radius*.7)continue;
    const a=Math.atan2(v.y,v.x)*blades;c+=Math.cos(a);s+=Math.sin(a);
  }
  return Math.atan2(s,c)/blades;
}
export class PropBlur {
  // direction: sign of the rotation about +Z of the disc.
  constructor({radius,blades,color,solid,direction}){
    this.blades=blades;this.frame=1/60;
    this.uniforms={bladeCount:{value:blades},bladeAt:{value:0},bladeSweep:{value:direction}};
    this.direction=direction;
    const material=new THREE.MeshBasicMaterial({color,side:THREE.DoubleSide,transparent:true,opacity:0,depthWrite:false,alphaMap:coverage(solid)});
    material.onBeforeCompile=shader=>{
      Object.assign(shader.uniforms,this.uniforms);
      shader.fragmentShader='uniform float bladeCount,bladeAt,bladeSweep;\n'+shader.fragmentShader.replace('#include <alphamap_fragment>',`
        float duty=texture2D(alphaMap,vAlphaMapUv).g,sweep=max(abs(bladeSweep),.04);
        vec2 arm=vAlphaMapUv-.5;
        // Exact mean over the arc of blades that are "duty" wide, one unit apart.
        float from=(atan(arm.y,arm.x)-bladeAt)*bladeCount/6.2831853*sign(bladeSweep)+.5*duty,to=from+sweep;
        float smear=(floor(to)*duty+min(fract(to),duty)-floor(from)*duty-min(fract(from),duty))/sweep;
        // Beyond about half a spacing the remaining stripes would seem to turn backwards.
        diffuseColor.a*=mix(smear,duty,smoothstep(.35,.85,sweep));`);
    };
    material.customProgramCacheKey=()=>'prop-blur';
    this.mesh=new THREE.Mesh(new THREE.CircleGeometry(radius,64),material);
    this.mesh.name='Propeller motion blur';
    this.mesh.userData.propCoverage=true;this.mesh.visible=false;
  }
  set angle(a){this.uniforms.bladeAt.value=a;}
  // Returns how far the blades have given way to the smear. A paused picture keeps its look.
  update(dt,rpm){
    if(dt>0)this.frame+=(Math.min(dt,.1)-this.frame)*.15;
    const sweep=bladeSweep(rpm,this.blades,this.frame),fade=bladeBlur(sweep);
    this.uniforms.bladeSweep.value=this.direction*Math.max(sweep,1e-3);
    this.mesh.visible=fade>0;this.mesh.material.opacity=fade;
    return fade;
  }
}
