import * as THREE from 'three';

// One thin, plain line around the parked aircraft. Kept quiet on purpose: the
// user found ticks, moving arcs and accent colours too game-like.
// The same circle for every aircraft, 1.5 m across, as a measure of their size.
const RADIUS=.75/.94;
export class ShowStage {
  constructor(scene){
    this.material=new THREE.ShaderMaterial({
      transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2,
      uniforms:{grow:{value:1}},
      vertexShader:`
        varying vec2 p;
        void main(){p=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}
      `,
      fragmentShader:`
        varying vec2 p;
        uniform float grow;
        float band(float r,float at,float half_){float w=fwidth(r);return 1.-smoothstep(half_,half_+w*1.5,abs(r-at));}
        void main(){
          float r=length(p)/max(grow,.01);
          gl_FragColor=vec4(vec3(.82),band(r,.94,.0035)*.5*grow);
          #include <colorspace_fragment>
        }
      `
    });
    this.mesh=new THREE.Mesh(new THREE.PlaneGeometry(2,2),this.material);
    this.mesh.name='Showroom ring';
    this.mesh.rotation.x=-Math.PI/2;
    this.mesh.raycast=()=>{};
    this.mesh.visible=false;
    scene.add(this.mesh);
  }
  place(x,y,z){
    this.mesh.position.set(x,y+.006,z);
    this.mesh.scale.setScalar(RADIUS);
  }
  update(visible,grow){
    this.mesh.visible=visible;
    this.material.uniforms.grow.value=grow;
  }
}
