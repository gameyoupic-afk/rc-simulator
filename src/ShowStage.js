import * as THREE from 'three';

// Painted light ring under the parked aircraft. One transparent quad without
// lights or extra passes; it only exists on the preparation screen.
export class ShowStage {
  constructor(scene){
    this.material=new THREE.ShaderMaterial({
      transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2,
      uniforms:{tint:{value:new THREE.Color()},grow:{value:1},turn:{value:0}},
      vertexShader:`
        varying vec2 p;
        void main(){p=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}
      `,
      fragmentShader:`
        varying vec2 p;
        uniform vec3 tint;
        uniform float grow,turn;
        float band(float r,float at,float half_){float w=fwidth(r);return 1.-smoothstep(half_,half_+w*1.5,abs(r-at));}
        void main(){
          float r=length(p)/max(grow,.01),a=atan(p.y,p.x)/6.2831853;
          float ring=band(r,.9,.006);
          // Two bright arcs travel with the slow turn of the view.
          float arc=band(r,.94,.014)*smoothstep(.34,.36,abs(fract(a*2.+turn)-.5)*2.);
          float cell=abs(fract(a*72.)-.5)/72.*6.2831853*r,w=fwidth(r);
          float tick=band(r,.84,.018)*(1.-smoothstep(.0025,.0025+w*1.5,cell));
          float pool=exp(-pow((r-.9)*9.,2.))*.22;
          float alpha=(ring*.75+arc*.95+tick*.5+pool)*smoothstep(1.,.97,r);
          gl_FragColor=vec4(tint,min(alpha,1.)*grow);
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
  place(x,y,z,radius,color){
    this.mesh.position.set(x,y+.006,z);
    this.mesh.scale.setScalar(radius);
    this.material.uniforms.tint.value.set(color);
  }
  update(visible,grow,turn){
    this.mesh.visible=visible;
    this.material.uniforms.grow.value=grow;
    this.material.uniforms.turn.value=turn;
  }
}
