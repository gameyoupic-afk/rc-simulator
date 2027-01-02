import * as THREE from 'three';

const folder=new URL('../../assets/spectator/',import.meta.url);
export const HOLD=['coffee','oden','none'];
const clamp=THREE.MathUtils.clamp,mix=THREE.MathUtils.lerp,wrap=a=>Math.atan2(Math.sin(a),Math.cos(a));
// The pictures the user chose, cut out by tools/spectator-hand/cut.py. All lengths are
// shares of the screen height. size: height of the picture, x: from the middle to the
// right as a share of the width, top: its upper edge from the middle, turn in radians.
// The lower edge of the sleeve always has to stay below the screen.
export const ITEMS={
  coffee:{pictures:['coffee'],shape:500/675,steam:[.42,.82],spread:.05,
    rest:{size:.63,x:.235,top:.12,turn:-.07},mouth:{size:1.12,x:.06,top:-.06,turn:.1}},
  oden:{pictures:['oden-0','oden-1','oden-2'],shape:530/887,steam:[.34,.84],spread:.05,
    rest:{size:.74,x:.25,top:.2,turn:0},mouth:{size:1.25,x:.1,top:.02,turn:-.12}}
};
export function place(item,up,aspect){
  const {rest,mouth}=ITEMS[item],narrow=clamp(aspect/1.25,.62,1),at=key=>mix(rest[key],mouth[key],up);
  const size=at('size')*narrow,top=-.5+(at('top')+.5)*narrow;
  const turn=at('turn'),tilt=Math.abs(turn)+.05,slack=.04;
  // Low enough that neither corner of the sleeve comes up when the hand moves.
  const y=Math.min(top-size/2,-.5-slack+size/2*(Math.cos(tilt)-ITEMS[item].shape*Math.sin(tilt)));
  return {size,x:at('x')*aspect,y,turn};
}
// Daylight leaves the photograph as it is; dusk and night take light and colour away.
export function daylight(sun,sky,out){
  const s=sun.intensity*.24,k=sky.intensity*.3;
  out.setRGB(sun.color.r*s+sky.color.r*k,sun.color.g*s+sky.color.g*k,sun.color.b*s+sky.color.b*k);
  const level=Math.max(out.r,out.g,out.b,1e-4);
  return out.multiplyScalar(Math.min(1,.05+level)/level);
}
const handVertex=`varying vec2 at;void main(){at=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`;
const handFragment=`uniform sampler2D picture;uniform vec3 light;uniform vec2 side;varying vec2 at;
void main(){vec4 c=texture2D(picture,at);if(c.a<.004)discard;
  gl_FragColor=vec4(c.rgb*light*(1.+dot(at-.5,side)),c.a);
  #include <colorspace_fragment>
}`;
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
const DEPTH=.5,FOV=38,SCREEN=2*DEPTH*Math.tan(FOV*Math.PI/360);
export class SpectatorHand {
  constructor(renderer){
    this.renderer=renderer;this.scene=new THREE.Scene();this.camera=new THREE.PerspectiveCamera(FOV,1,.02,3);
    this.held='coffee';this.lag=new THREE.Vector2();this.time=0;this.sip=null;this.change=1;this.bites=0;
    this.light=new THREE.Color();this.at=new THREE.Vector3();this.flow=new THREE.Vector3();this.sunSide=new THREE.Vector3();this.inverse=new THREE.Quaternion();
  }
  async load(){
    if(this.loading)return this.loading;
    const loader=new THREE.TextureLoader(),names=Object.values(ITEMS).flatMap(item=>item.pictures);
    this.loading=Promise.all(names.map(name=>loader.loadAsync(new URL(name+'.webp',folder).href))).then(list=>{
      this.pictures=new Map(list.map((t,i)=>{t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=4;this.renderer.initTexture(t);return [names[i],t];}));
      this.uniforms={picture:{value:list[0]},light:{value:new THREE.Color()},side:{value:new THREE.Vector2()}};
      this.hand=new THREE.Mesh(new THREE.PlaneGeometry(1,1),new THREE.ShaderMaterial({uniforms:this.uniforms,vertexShader:handVertex,fragmentShader:handFragment,transparent:true,depthWrite:false,depthTest:false,toneMapped:false}));
      this.steam=new Steam();this.scene.add(this.hand,this.steam.mesh);this.ready=true;
    }).catch(error=>{this.loading=null;console.warn('관전자 손 그림 로딩 실패',error);});
    return this.loading;
  }
  hold(name){this.next=name===this.held?null:name;this.sip=null;}
  // One sip or bite; false while nothing is held or the last is not finished.
  taste(){
    if(!this.ready||!ITEMS[this.held]||this.sip!==null||this.next)return false;
    this.sip=0;return true;
  }
  // view: the main camera. turned: how far the gaze moved this frame, [yaw, pitch].
  update(dt,view,turned,{sun,sky,wind,zoom}){
    if(!this.ready)return;
    this.time+=dt;
    // The old thing goes down, the new one comes up.
    this.change=clamp(this.change+(this.next?-1:1)*dt*3.2,0,1);
    if(this.next&&!this.change){this.held=this.next;this.next=null;this.bites=0;}
    if(this.sip!==null){
      const before=this.sip;this.sip+=dt/2.6;
      if(before<.5&&this.sip>=.5)this.bites++;
      if(this.sip>=1)this.sip=null;
    }
    const item=ITEMS[this.held];this.shown=!!item;
    if(!item)return;
    const s=this.sip??0,up=THREE.MathUtils.smoothstep(s,.04,.4)*(1-THREE.MathUtils.smoothstep(s,.62,.97));
    // A hand follows the head with a little delay, and breathes.
    const keep=Math.exp(-dt*7);
    this.lag.x=clamp((this.lag.x+wrap(turned[0]))*keep,-.16,.16);this.lag.y=clamp((this.lag.y+turned[1])*keep,-.1,.12);
    const breath=Math.sin(this.time*1.5),drift=Math.sin(this.time*.63+1),low=(1-THREE.MathUtils.smoothstep(this.change,0,1))*.8+zoom*.07;
    const p=place(this.held,up,view.aspect),{hand,uniforms}=this;
    hand.scale.set(p.size*item.shape*SCREEN,p.size*SCREEN,1);
    hand.position.set((p.x+.004*drift+this.lag.x*.45)*SCREEN,(p.y+.005*breath-this.lag.y*.3-low)*SCREEN,-DEPTH);
    hand.rotation.z=p.turn-this.lag.x*.25+.006*drift;
    hand.updateMatrix();
    this.camera.aspect=view.aspect;this.camera.updateProjectionMatrix();
    uniforms.picture.value=this.pictures.get(item.pictures[this.bites%item.pictures.length]);
    daylight(sun,sky,this.light);
    uniforms.light.value.copy(this.light).multiplyScalar(this.renderer.toneMappingExposure/.92);
    // Sun and wind are known in the world; the hand lives in the view.
    this.inverse.copy(view.quaternion).invert();
    this.sunSide.subVectors(sun.position,sun.target.position).normalize().applyQuaternion(this.inverse);
    uniforms.side.value.set(this.sunSide.x,this.sunSide.y).multiplyScalar(.3*Math.min(1,sun.intensity/2));
    this.flow.copy(wind).applyQuaternion(this.inverse);
    this.at.set(item.steam[0]-.5,item.steam[1]-.5,0).applyMatrix4(hand.matrix);this.at.z+=.01;
    this.steam.update(dt,this.at,item.spread*SCREEN*p.size*2,this.flow,this.light);
  }
  render(){
    if(!this.ready||!this.shown)return;
    const r=this.renderer,auto=r.autoClear,shadows=r.shadowMap.autoUpdate;
    r.autoClear=false;r.shadowMap.autoUpdate=false;
    try{r.clearDepth();r.render(this.scene,this.camera);}finally{r.autoClear=auto;r.shadowMap.autoUpdate=shadows;}
  }
}
