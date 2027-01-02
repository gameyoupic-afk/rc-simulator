import * as THREE from 'three';

// A mirror shows every dent of a scan, so a chrome spinner is turned on the
// lathe from its measured outline. The blade roots keep their scanned shape.
const SIDES=48,RINGS=19;   // below the 2000 triangles where FarMesh steps in
const outline=profile=>new THREE.CatmullRomCurve3(profile.map(([z,r])=>new THREE.Vector3(r,-z,0)),false,'centripetal');

export function spinnerRadius(profile){
  const points=outline(profile).getPoints(200);
  return z=>{
    let i=1;while(i<points.length-1&&points[i].y>-z)i++;
    const a=points[i-1],b=points[i],t=THREE.MathUtils.clamp((-z-a.y)/(b.y-a.y),0,1);
    return a.x+(b.x-a.x)*t;
  };
}
export function turnedSpinner(profile,[x,y]){
  const points=outline(profile).getSpacedPoints(RINGS).reverse().map(p=>new THREE.Vector2(Math.max(0,p.x),p.y));
  const geometry=new THREE.LatheGeometry(points,SIDES);
  // Close the seam exactly; rounding left pinholes along it.
  const last=points.length*SIDES;
  for(const {array} of [geometry.attributes.position,geometry.attributes.normal])array.copyWithin(last*3,0,points.length*3);
  geometry.rotateX(-Math.PI/2).translate(x,y,0);
  return geometry;
}
// The blade roots: what stands out of the turned surface around each blade, and
// the first millimetres of the blades, whose paint was scanned with the silver.
export function bladeRoots(scan,blades,profile,[x,y],count){
  const radius=spinnerRadius(profile),front=profile[0][0]+.03,back=profile.at(-1)[0]-.003;
  const polar=(p,i)=>[Math.hypot(p.getX(i)-x,p.getY(i)-y),Math.atan2(p.getY(i)-y,p.getX(i)-x),p.getZ(i)];
  let c=0,s=0;
  const b=blades.attributes.position;
  for(let i=0;i<b.count;i++){const [r,a]=polar(b,i);if(r>.05){c+=Math.cos(a*count);s+=Math.sin(a*count);}}
  const phase=Math.atan2(s,c);
  const proud=(p,face)=>{
    const at=face.map(k=>polar(p,k));
    return at.some(([r,,z])=>r>radius(z)+.0012)&&at.every(([r,a,z])=>{
      const off=a*count-phase,turn=Math.atan2(Math.sin(off),Math.cos(off))/count;
      return z>front&&z<back&&Math.abs(Math.sin(turn))*r<.0102;
    });
  };
  const position=[],normal=[];
  const split=(geometry,chosen)=>{
    const {position:p,normal:n}=geometry.attributes,index=geometry.index.array,rest=[];
    for(let i=0;i<index.length;i+=3){
      const face=[index[i],index[i+1],index[i+2]];
      if(!chosen(p,face)){rest.push(...face);continue;}
      for(const k of face){position.push(p.getX(k),p.getY(k),p.getZ(k));normal.push(n.getX(k),n.getY(k),n.getZ(k));}
    }
    return rest;
  };
  split(scan,proud);
  blades.setIndex(split(blades,(p,face)=>face.some(k=>polar(p,k)[0]<.041)));
  return new THREE.BufferGeometry().setAttribute('position',new THREE.Float32BufferAttribute(position,3))
    .setAttribute('normal',new THREE.Float32BufferAttribute(normal,3));
}
// Reflects the sky map that the scene already keeps for its own time of day, at
// full strength: other materials dim it, and switch it off at night. Below the
// horizon that map is one flat colour, so the runway with the shade under the
// aircraft, the grass beyond it and a line of trees are drawn here with its brightness.
export function chromeMaterial(){
  const material=new THREE.MeshStandardMaterial({name:'Chrome',color:0xf1f2f4,metalness:1,roughness:.04});
  material.onBeforeCompile=shader=>{
    shader.fragmentShader=shader.fragmentShader.replace('#include <envmap_physical_pars_fragment>',
      THREE.ShaderChunk.envmap_physical_pars_fragment.replace('return envMapColor.rgb * envMapIntensity;',`
        float around=atan(reflectVec.x,reflectVec.z);
        float crown=.075+.018*sin(around*7.)+.012*sin(around*17.+1.3);
        float trees=smoothstep(-.03,-.015,reflectVec.y)*(1.-smoothstep(crown-.012,crown+.012,reflectVec.y));
        float light=dot(textureCubeUV(envMap,vec3(0.,-1.,0.),.3).rgb,vec3(.3,.6,.1));
        vec3 field=light*mix(vec3(.95,1.,.66),vec3(2.5,2.46,2.38)*(1.-.72*smoothstep(-.1,-.95,reflectVec.y)),smoothstep(-.03,-.16,reflectVec.y));
        vec3 seen=mix(field,envMapColor.rgb,smoothstep(-.03,-.015,reflectVec.y));
        // A faint glow keeps the metal readable when the sky is black.
        vec3 dusk=mix(vec3(.05,.05,.052),vec3(.03,.042,.07)*(1.6-reflectVec.y),smoothstep(-.03,-.015,reflectVec.y));
        return mix(seen+dusk,light*vec3(.36,.43,.25)+.008,trees);`));
  };
  material.customProgramCacheKey=()=>'chrome';
  // Fragments of a crash use a copy; three.js does not copy the shader change.
  material.clone=chromeMaterial;
  return material;
}
