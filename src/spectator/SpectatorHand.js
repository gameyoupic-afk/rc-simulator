import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {CUP,cup,skewer,knit,wool,sleeve} from './Treats.js';

const url=new URL('../../assets/spectator/hands.glb',import.meta.url).href;
export const HOLD=['coffee','oden','none'];
const clamp=THREE.MathUtils.clamp,wrap=a=>Math.atan2(Math.sin(a),Math.cos(a));
// Where the cup or stick rests in the view, and where it goes for a sip or bite:
// metres right, up and away, then turns in radians.
const poses={
  coffee:{rest:[.135,-.118,-.47,.16,-.5,.02],mouth:[.03,-.125,-.2,.75,-.3,.12]},
  oden:{rest:[.165,-.165,-.5,.1,-.55,.2],mouth:[.04,-.2,-.24,-.12,-.35,.5]}
};
const puffVertex=`attribute vec4 puff;uniform vec2 zoom;varying vec2 at;varying float fade;
void main(){at=position.xy;fade=puff.w;vec4 p=modelViewMatrix*vec4(puff.xyz,1.);p.xy+=position.xy*zoom.x;gl_Position=projectionMatrix*p;}`;
const puffFragment=`uniform vec3 tint;uniform float time;varying vec2 at;varying float fade;
float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
  vec4 h=fract(sin(vec4(dot(i,vec2(12.99,78.23)),dot(i+vec2(1,0),vec2(12.99,78.23)),dot(i+vec2(0,1),vec2(12.99,78.23)),dot(i+1.,vec2(12.99,78.23))))*43758.5);
  return mix(mix(h.x,h.y,f.x),mix(h.z,h.w,f.x),f.y);}
void main(){float r=length(at)*2.;if(r>1.)discard;
  float wisp=n(at*5.+vec2(0.,-time*.7)+fade*9.)*.65+n(at*11.+vec2(time*.3,-time*1.1))*.35;
  gl_FragColor=vec4(tint,(1.-r)*(1.-r)*smoothstep(.25,.85,wisp)*fade);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
class Steam {
  constructor(count=14){
    this.parts=Array.from({length:count},(_,i)=>({age:i/count,life:1.5+.5*(i%3),x:0,z:0}));
    const g=new THREE.InstancedBufferGeometry();
    g.setAttribute('position',new THREE.Float32BufferAttribute([-.5,-.5,0,.5,-.5,0,.5,.5,0,-.5,.5,0],3));g.setIndex([0,1,2,0,2,3]);
    this.puff=new THREE.InstancedBufferAttribute(new Float32Array(count*4),4);this.puff.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('puff',this.puff);g.instanceCount=count;
    this.uniforms={tint:{value:new THREE.Color()},time:{value:0},zoom:{value:new THREE.Vector2(.07,0)}};
    this.mesh=new THREE.Mesh(g,new THREE.ShaderMaterial({uniforms:this.uniforms,vertexShader:puffVertex,fragmentShader:puffFragment,transparent:true,depthWrite:false}));
    this.mesh.frustumCulled=false;this.mesh.renderOrder=5;
  }
  // at: where it rises, in the hand scene. wind: metres a second in the same frame.
  update(dt,at,spread,wind,light){
    this.uniforms.time.value+=dt;this.uniforms.tint.value.copy(light);
    this.parts.forEach((p,i)=>{
      p.age+=dt/p.life;
      if(p.age>=1||p.from===undefined){if(p.from!==undefined)p.age%=1;p.from=(i*2.4)%6.28;p.x=p.z=0;}
      // Right above the drink the cup shelters it; higher up the wind takes it along.
      const pull=Math.min(.22,.05*Math.hypot(wind.x,wind.z))*p.age/Math.max(.1,Math.hypot(wind.x,wind.z));
      p.x+=wind.x*pull*dt;p.z+=wind.z*pull*dt;
      const r=spread*.55*(1-.5*p.age);
      this.puff.setXYZW(i,at.x+r*Math.cos(p.from)+p.x*3,at.y+.006+.125*p.age,at.z+r*Math.sin(p.from)+p.z*3,.42*Math.sin(Math.PI*Math.min(1,p.age*1.02))**1.3);
    });
    this.puff.needsUpdate=true;
  }
}

// What the spectator holds. It is drawn over the finished picture with a lens of its
// own, so that zooming in on an aircraft does not enlarge the hand.
export class SpectatorHand {
  constructor(renderer){
    this.renderer=renderer;this.scene=new THREE.Scene();this.camera=new THREE.PerspectiveCamera(38,1,.02,3);
    this.sun=new THREE.DirectionalLight();this.sky=new THREE.HemisphereLight();
    this.body=new THREE.Group();this.scene.add(this.sun,this.sun.target,this.sky,this.body);
    this.held='coffee';this.raise=0;this.lag=new THREE.Vector2();this.time=0;this.sip=null;this.change=1;this.bites=0;
    this.light=new THREE.Color();this.at=new THREE.Vector3();this.turn=new THREE.Euler();
  }
  async load(){
    if(this.loading)return this.loading;
    this.loading=new GLTFLoader().loadAsync(url).then(gltf=>{
      const glove=wool(knit());this.items={};
      for(const [name,hand,thing] of [['coffee','hand_cup',cup()],['oden','hand_stick',skewer()]]){
        const mesh=gltf.scene.getObjectByName(hand),group=new THREE.Group();
        mesh.material=glove;
        const arm=sleeve(new THREE.Vector3(name==='coffee'?.062:.034,name==='coffee'?.007:.007,.088));
        arm.rotation.set(.5,.12,0);
        group.add(mesh,thing,arm);group.visible=false;this.items[name]={group,thing};this.body.add(group);
      }
      this.steam=new Steam();this.body.add(this.steam.mesh);
      this.ready=true;
    }).catch(error=>{this.loading=null;console.warn('관전자 손 모델 로딩 실패',error);});
    return this.loading;
  }
  hold(name){if(name===this.held)return;this.next=name;this.sip=null;}
  // One sip or bite; false while nothing is held or the last is not finished.
  taste(){
    if(!this.items?.[this.held]||this.sip!==null||this.next)return false;
    this.sip=0;return true;
  }
  swallow(){
    const {thing}=this.items[this.held];
    this.bites++;
    if(this.held==='oden'){const {cake,cakes}=thing.userData;cake.geometry=cakes[this.bites%cakes.length];}
    else{const left=1-.28*(this.bites%4),{level,source}=thing.userData;level.position.y=source.y=CUP.surface-.05*(1-left);level.scale.setScalar(1-.27*(1-left));}
  }
  // view: the main camera. turned: how far the gaze moved this frame, [yaw, pitch].
  update(dt,view,turned,{sun,sky,scene,wind,zoom}){
    if(!this.ready)return;
    this.time+=dt;
    // The old thing goes down, the new one comes up.
    this.change=clamp(this.change+(this.next?-1:1)*dt*3.2,0,1);
    if(this.next&&!this.change){this.held=this.next;this.next=null;this.bites=0;
      if(this.held==='oden'){const {cake,cakes}=this.items.oden.thing.userData;cake.geometry=cakes[0];}}
    if(this.sip!==null){
      const before=this.sip;this.sip+=dt/2.6;
      if(before<.5&&this.sip>=.5)this.swallow();
      if(this.sip>=1)this.sip=null;
    }
    for(const [name,{group}] of Object.entries(this.items))group.visible=name===this.held;
    const item=this.items[this.held];this.shown=!!item;this.steam.mesh.visible=this.shown;
    if(!item)return;
    const s=this.sip??0,up=THREE.MathUtils.smoothstep(s,.04,.4)*(1-THREE.MathUtils.smoothstep(s,.62,.97));
    const {rest,mouth}=poses[this.held],mix=i=>THREE.MathUtils.lerp(rest[i],mouth[i],up);
    // A hand follows the head with a little delay, and breathes.
    const keep=Math.exp(-dt*7);
    this.lag.x=clamp((this.lag.x+wrap(turned[0]))*keep,-.16,.16);this.lag.y=clamp((this.lag.y+turned[1])*keep,-.12,.12);
    const breath=Math.sin(this.time*1.5),drift=Math.sin(this.time*.63+1),low=(1-THREE.MathUtils.smoothstep(this.change,0,1))*.3+zoom*.035;
    const narrow=clamp(view.aspect/1.6,.42,1);
    item.group.position.set(mix(0)*narrow+.0016*drift+this.lag.x*.16,mix(1)+.0022*breath-this.lag.y*.13-low,mix(2));
    this.turn.set(mix(3)+.006*breath+this.lag.y*.25,mix(4)+.008*drift,mix(5)-this.lag.x*.35,'YXZ');
    item.group.quaternion.setFromEuler(this.turn);
    this.camera.aspect=view.aspect;this.camera.updateProjectionMatrix();
    // Keep directions of the world, so that sun, sky and wind need no conversion.
    this.camera.position.set(0,0,0);this.camera.quaternion.copy(view.quaternion);this.body.quaternion.copy(view.quaternion);
    this.sun.color.copy(sun.color);this.sun.intensity=sun.intensity;this.sun.position.subVectors(sun.position,sun.target.position).normalize();
    this.sky.color.copy(sky.color);this.sky.groundColor.copy(sky.groundColor);this.sky.intensity=sky.intensity;
    this.scene.environment=scene.environment;this.scene.environmentIntensity=scene.environmentIntensity;
    // Steam lives in the view frame as well; bring the wind there.
    const source=item.thing.userData;item.group.updateMatrix();
    this.at.copy(source.source).applyMatrix4(item.group.matrix);
    this.flow??=new THREE.Vector3();this.inverse??=new THREE.Quaternion();
    this.flow.copy(wind).applyQuaternion(this.inverse.copy(view.quaternion).invert());
    const glow=Math.min(1,(sky.intensity*.32+sun.intensity*.14));
    this.steam.update(dt,this.at,source.spread,this.flow,this.light.setRGB(1,1,1).multiplyScalar(.12+.88*glow));
  }
  render(){
    if(!this.ready||!this.shown)return;
    const r=this.renderer,auto=r.autoClear,shadows=r.shadowMap.autoUpdate;
    r.autoClear=false;r.shadowMap.autoUpdate=false;
    try{r.clearDepth();r.render(this.scene,this.camera);}finally{r.autoClear=auto;r.shadowMap.autoUpdate=shadows;}
  }
}
