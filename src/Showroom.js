import * as THREE from 'three';
import {world} from './airfields/SagotRiLayout.js';

// Read the renderer’s depth in metres. Keep near fragments sharp
// and reject foreground taps when filtering the background across the wings.
function lensMaterial(){
  return new THREE.ShaderMaterial({
    glslVersion:THREE.GLSL3,depthTest:false,depthWrite:false,
    uniforms:{frame:{value:null},depthMap:{value:null},focus:{value:0},range:{value:new THREE.Vector2()}},
    vertexShader:`
      out vec2 point;
      void main(){point=uv;gl_Position=vec4(position.xy,0.,1.);}
    `,
    fragmentShader:`
      in vec2 point;
      out vec4 pixel;
      uniform sampler2D frame, depthMap;
      uniform float focus;
      uniform vec2 range;
      float coc(vec2 p){
        float z=range.x*range.y/(range.y-texture(depthMap,p).r*(range.y-range.x));
        return smoothstep(.68,2.5,z-focus);
      }
      void main(){
        vec3 sum=texture(frame,point).rgb;
        float blur=coc(point), weight=1.;
        if(blur>.01){
          vec2 size=vec2(textureSize(frame,0));
          vec2 scale=blur*min(8.,.006*size.y)/size;
          vec2 dir=vec2(1.,0.);
          for(int i=0;i<20;i++){
            dir=mat2(-.737369,.67549,-.67549,-.737369)*dir;
            vec2 q=point+dir*scale*sqrt((float(i)+.5)/20.);
            float w=smoothstep(.0,.25,coc(q));
            sum+=w*texture(frame,q).rgb;
            weight+=w;
          }
        }
        pixel=vec4(sum/weight,1.);
        #define gl_FragColor pixel
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `
  });
}

// Seconds for one full turn of the parked aircraft, and the pause after a drag.
export const TURN_SECONDS=40;
// Every aircraft up to this size (span or length, metres) is seen from the same
// distance, so the real difference in size shows. Larger ones step back just
// far enough to fit.
export const SAME_DISTANCE_M=1.45;
const RESUME_SECONDS=2.5,ENTER_SECONDS=1.1;

export class Showroom {
  constructor(renderer,pad){
    this.camera=new THREE.PerspectiveCamera(30,1,.15,14000);
    this.renderer=renderer;
    this.size=new THREE.Vector2();
    this.pitch=.095;
    this.yaw=.78;
    // Free width between the side panels, as fractions of the window.
    this.slot={center:.6,width:.46};
    this.span=1.22;
    this.still=matchMedia('(prefers-reduced-motion: reduce)');
    this.rest=0;this.rate=1;this.entry=1;this.slow=0;
    const turn=(x,y)=>{
      this.rest=RESUME_SECONDS;this.rate=0;
      this.yaw-=x*.008;
      this.pitch=THREE.MathUtils.clamp(this.pitch+y*.006,.035,1.48);
    };
    pad.onpointerdown=e=>{pad.setPointerCapture(this.pointer=e.pointerId);this.rest=RESUME_SECONDS;this.rate=0;};
    this.held=()=>this.pointer!==undefined&&pad.hasPointerCapture(this.pointer);
    pad.onpointermove=e=>{if(pad.hasPointerCapture(e.pointerId))turn(e.movementX,e.movementY);};
    pad.onkeydown=e=>{
      if(e.key.startsWith('Arrow'))turn((e.key==='ArrowRight')*14-(e.key==='ArrowLeft')*14,
        (e.key==='ArrowUp')*14-(e.key==='ArrowDown')*14);
    };
    const gl=renderer.getContext();
    this.samples=gl.getExtension('EXT_color_buffer_float')&&
      gl.getInternalformatParameter(gl.RENDERBUFFER,gl.RGBA16F,gl.SAMPLES).find(n=>n>=2&&n<=4);
  }

  // Play the short arrival of a newly chosen aircraft.
  enter(){this.entry=this.still.matches?1:0;}
  get moving(){return !this.still.matches;}
  // Advance by real time, so the turn takes equally long at any frame rate.
  advance(dt){
    if(this.still.matches){this.entry=1;return;}
    // Blurring the background is the expensive part. Drop it if this device
    // cannot keep the turn smooth.
    if(dt>0&&dt<.5){
      this.slow=dt>.034?this.slow+dt:Math.max(0,this.slow-2*dt);
      if(this.slow>3)this.struggling=true;
    }
    dt=Math.min(dt,.1);
    this.entry=Math.min(1,this.entry+dt/ENTER_SECONDS);
    if(this.held())this.rest=RESUME_SECONDS;
    else if((this.rest-=dt)<=0){
      this.rest=0;
      this.rate=Math.min(1,this.rate+dt/1.5);
      this.yaw=(this.yaw+dt*this.rate*2*Math.PI/TURN_SECONDS)%(2*Math.PI);
    }
  }
  get arrival(){return 1-(1-this.entry)**3;}

  frame(center){
    const {camera,yaw,pitch}=this;
    const w=innerWidth,h=innerHeight;
    const portrait=matchMedia('(max-aspect-ratio: 1/1)').matches;
    const distance=(1.22-.22*this.arrival)*1.06*Math.max(1,this.span/SAME_DISTANCE_M)*Math.max(.49,(portrait ? .79:.74/this.slot.width)*h/w,portrait ? .96:0)/Math.tan(Math.PI/12);
    const [x,z]=world(Math.sin(yaw),Math.cos(yaw));
    camera.position.set(x*Math.cos(pitch),Math.sin(pitch),z*Math.cos(pitch)).multiplyScalar(distance).add(center);
    camera.setViewOffset(w,h,portrait?0:(.5-this.slot.center)*w,portrait ? .28*h:0,w,h);
    camera.lookAt(center);
    this.distance=distance;
    return camera;
  }

  release(){
    this.target?.dispose();
    this.target=null;
    if(this.quad){
      this.quad.geometry.dispose();
      this.quad.material.dispose();
      this.quad=null;
    }
  }

  render(scene,enabled){
    const {renderer,camera}=this;
    if(!enabled||!this.samples||this.struggling){
      this.release();
      renderer.render(scene,camera);
      return;
    }
    const {x:w,y:h}=renderer.getDrawingBufferSize(this.size);
    if(!this.target){
      this.target=new THREE.WebGLRenderTarget(w,h,{
        type:THREE.HalfFloatType,samples:this.samples,depthTexture:new THREE.DepthTexture(w,h)
      });
      this.quad=new THREE.Mesh(new THREE.PlaneGeometry(2,2),lensMaterial());
      this.quad.frustumCulled=false;
      this.screen=new THREE.OrthographicCamera(-1,1,1,-1,0,1);
    }
    this.target.setSize(w,h);
    const uniforms=this.quad.material.uniforms;
    uniforms.frame.value=this.target.texture;
    uniforms.depthMap.value=this.target.depthTexture;
    uniforms.focus.value=this.distance;
    uniforms.range.value.set(camera.near,camera.far);
    renderer.setRenderTarget(this.target);
    renderer.render(scene,camera);
    renderer.setRenderTarget(null);
    renderer.render(this.quad,this.screen);
  }
}
