import * as THREE from 'three';

const eye=new THREE.Vector3(),at=new THREE.Vector3(),ahead=new THREE.Vector3(),turn=new THREE.Quaternion();
// How bright a lamp looks from a direction; cos is 1 straight ahead of the aircraft.
export const brightness=(kind,cos)=>kind==='landing'?Math.max(0,cos)**3:THREE.MathUtils.smoothstep(cos,-.5,-.1);
// A lamp far away is a point that the eye still sees: keep a minimum angle.
export const glowSize=(size,distance)=>size*Math.max(1,distance/14);

function glowMap(){
  const n=64,pixels=new Uint8Array(n*n*4);
  for(let i=0;i<n*n;i++){
    const r=Math.hypot(i%n+.5-n/2,Math.floor(i/n)+.5-n/2)/(n/2),v=Math.max(0,1-r);
    // White-hot core, coloured halo that reaches zero at the edge.
    pixels.fill(255,i*4,i*4+3);pixels[i*4+3]=Math.round(255*Math.min(1,v**2.6*.8+Math.max(0,1-r/.3)**.5));
  }
  const map=new THREE.DataTexture(pixels,n,n);map.magFilter=map.minFilter=THREE.LinearFilter;map.needsUpdate=true;return map;
}
// Lamps drawn as glow only. They do not light the ground: a few LEDs are too
// weak for that, and a real light source would cost every lit material.
export class AircraftLights {
  constructor(root,lamps){
    const map=glowMap();
    this.lamps=lamps.map(lamp=>{
      const sprite=new THREE.Sprite(new THREE.SpriteMaterial({map,color:lamp.color,blending:THREE.AdditiveBlending,
        transparent:true,depthWrite:false,toneMapped:false}));
      sprite.name='Lamp '+lamp.kind+' '+lamp.part;sprite.position.fromArray(lamp.xyz);sprite.scale.setScalar(lamp.size_m);
      sprite.onBeforeRender=(renderer,scene,camera)=>{
        eye.setFromMatrixPosition(camera.matrixWorld);at.setFromMatrixPosition(sprite.matrixWorld);eye.sub(at);
        const distance=eye.length();ahead.set(0,0,-1).applyQuaternion(root.getWorldQuaternion(turn));
        sprite.material.opacity=brightness(lamp.kind,eye.dot(ahead)/Math.max(.001,distance));
        sprite.scale.setScalar(glowSize(lamp.size_m,distance));sprite.updateMatrixWorld();
      };
      root.add(sprite);return {sprite,part:lamp.part};
    });
  }
  // The lamps go dark with their wing or the pack.
  update(flight){for(const {sprite,part} of this.lamps)sprite.visible=!flight.damage?.parts.has(part)&&(flight.battery??1)>0;}
}
