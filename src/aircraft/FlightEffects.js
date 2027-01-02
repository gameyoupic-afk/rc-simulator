import * as THREE from 'three';
const N=75;
// One shape for all grains; each has its own size and fading material.
const shape=new THREE.SphereGeometry(1,5,4);
const grainOf=(radius,options)=>{const mesh=new THREE.Mesh(shape,new THREE.MeshBasicMaterial({transparent:true,depthWrite:false,...options}));mesh.scale.setScalar(radius);return mesh;};
function ribbon(color){
  const geometry=new THREE.BufferGeometry(),pos=new Float32Array(N*2*3),indices=[];
  for(let i=0;i<N-1;i++)indices.push(i*2,i*2+1,i*2+2,i*2+1,i*2+3,i*2+2);
  geometry.setAttribute('position',new THREE.BufferAttribute(pos,3).setUsage(THREE.DynamicDrawUsage));
  geometry.setIndex(indices);geometry.setDrawRange(0,0);
  const mesh=new THREE.Mesh(geometry,new THREE.MeshBasicMaterial({color,transparent:true,opacity:.31,depthWrite:false,side:THREE.DoubleSide}));
  mesh.frustumCulled=false;return {mesh,points:[]};
}
export class FlightEffects{
  constructor(scene){
    this.root=new THREE.Group();scene.add(this.root);
    this.ribbons=[ribbon(0xe2efff),ribbon(0xe2efff)];
    for(const r of this.ribbons)this.root.add(r.mesh);
    this.arrows=new THREE.Group();this.root.add(this.arrows);
    this.stallOverlay=new THREE.Group();this.root.add(this.stallOverlay);
    this.ensureStrips(12);
    const geo=new THREE.ConeGeometry(.13,.65,16,12,true);geo.rotateX(Math.PI/2);geo.translate(0,0,.325);
    this.heat=new THREE.Mesh(geo,new THREE.ShaderMaterial({
      transparent:true,depthWrite:false,side:THREE.DoubleSide,
      uniforms:{time:{value:0},power:{value:0}},
      vertexShader:`varying vec2 p; uniform float time; void main(){p=uv; vec3 q=position;
        q.x+=sin(q.z*38.-time*14.+q.y*27.)*.018*clamp(q.z/.5,0.,1.);
        q.y+=cos(q.z*31.-time*17.)*.012; gl_Position=projectionMatrix*modelViewMatrix*vec4(q,1.);}`,
      fragmentShader:`varying vec2 p; uniform float time,power; void main(){
        float a=sin(p.x*48.+p.y*32.-time*16.)*.5+.5;
        gl_FragColor=vec4(vec3(.66,.76,.82),a*.10*sin(p.y*3.14159)*power);}`
    }));
    this.root.add(this.heat);
    // Dust and sparks come and go. One hidden grain keeps their shader compiled.
    const grain=new THREE.Mesh(shape,new THREE.MeshBasicMaterial({transparent:true,opacity:.5,depthWrite:false}));
    grain.visible=false;this.root.add(grain);
    this.heat.frustumCulled=false;
    this.particles=new THREE.Group();this.root.add(this.particles);
    this.reset();
  }
  ensureStrips(count){
    while(this.stallOverlay.children.length<count){
      const geo=new THREE.BufferGeometry();
      geo.setAttribute('position',new THREE.BufferAttribute(new Float32Array(12),3).setUsage(THREE.DynamicDrawUsage));
      geo.setIndex([0,1,2,1,3,2]);
      const mesh=new THREE.Mesh(geo,new THREE.MeshBasicMaterial({color:0xff3136,transparent:true,opacity:.51,side:THREE.DoubleSide,depthWrite:false}));
      mesh.frustumCulled=false;this.stallOverlay.add(mesh);
    }
    while(this.arrows.children.length<count)this.arrows.add(new THREE.ArrowHelper(new THREE.Vector3(0,1,0),new THREE.Vector3(),.1,0x68defb,.06,.035));
  }
  reset(){
    for(const r of this.ribbons){r.points=[];r.mesh.geometry.setDrawRange(0,0);}
    for(const item of this.particles.children){item.material.dispose();}
    this.particles.clear();this.particleData=[];this.stallOverlay.visible=this.arrows.visible=this.heat.visible=false;this.impactAge=0;
  }
  impact(flight){
    const p=flight.position.clone(),vel=flight.impact.velocity;
    for(let i=0;i<54;i++){
      const smoke=i>=34,radius=smoke?.045:.012,mesh=grainOf(radius,{color:smoke?0x484b50:0xffbc47,opacity:smoke?.44:1});
      mesh.position.copy(p).add(new THREE.Vector3((Math.random()-.5)*.25,0,(Math.random()-.5)*.25));
      this.particles.add(mesh);
      this.particleData.push({mesh,radius,smoke,velocity:vel.clone().multiplyScalar(.1).add(new THREE.Vector3((Math.random()-.5)*6,Math.random()*3,(Math.random()-.5)*6)),age:0,life:smoke?2.1+Math.random():.45+Math.random()*.6});
    }
  }
  contact(event){
    if(!event.point||this.particleData.length>140)return;
    const snap=event.type==='break',grass=event.surface==='grass'||snap;
    const count=snap?6+event.level*5:Math.min(10,Math.ceil(event.impulse*2));
    for(let i=0;i<count;i++){
      const radius=grass?.022:.008,mesh=grainOf(radius,{color:snap?0xd8d2c4:grass?0xa7977a:0xffcc82,opacity:.65});
      mesh.position.copy(event.point);this.particles.add(mesh);
      this.particleData.push({mesh,radius,smoke:grass,velocity:new THREE.Vector3((Math.random()-.5)*2,Math.random()*1.4,(Math.random()-.5)*2),age:0,life:grass?.55:.24});
    }
  }
  update(f,dt,debug,camera,show){
    const configured=!!f.config,valid=show&&configured&&!f.crashed;
    if(valid)this.ensureStrips(f.strips.length);
    this.arrows.visible=this.stallOverlay.visible=valid&&debug;
    if(this.arrows.visible){
      for(let i=0;i<this.arrows.children.length;i++){
        const arrow=this.arrows.children[i],strip=f.strips[i];
        arrow.visible=!!strip;
        if(!strip){this.stallOverlay.children[i].visible=false;continue;}
        arrow.position.copy(strip.arm).applyQuaternion(f.quaternion).add(f.position);
        const lift=strip.lift.clone().applyQuaternion(f.quaternion);
        const length=Math.max(.035,Math.min(.85,lift.length()*.055));
        arrow.setDirection(lift.lengthSq()>1e-8?lift.normalize():new THREE.Vector3(0,1,0));
        arrow.setLength(length,Math.min(.08,length*.35),Math.min(.045,length*.22));
        arrow.setColor(strip.stalled?0xff333b:0x6adfff);
        const panel=this.stallOverlay.children[i];panel.visible=strip.stalled;
        if(strip.stalled){
          const vertices=panel.geometry.attributes.position;
          const spanWidth=f.geometry.wingspanM/f.strips.length;
          for(let n=0;n<4;n++){
            const spot=strip.arm.clone().addScaledVector(strip.span,(n%2-.5)*spanWidth)
              .addScaledVector(strip.fwd,n<2?strip.chord*.24:-strip.chord*.71)
              .addScaledVector(strip.up,.045).applyQuaternion(f.quaternion).add(f.position);
            vertices.setXYZ(n,spot.x,spot.y,spot.z);
          }
          vertices.needsUpdate=true;
        }
      }
    }
    this.heat.visible=valid&&f.motor.isEDF&&f.power.throttle>.2&&f.thrustN>0;
    if(this.heat.visible){
      this.heat.position.copy(f.thrustArm).applyQuaternion(f.quaternion).add(f.position);
      this.heat.quaternion.copy(f.quaternion);
      this.heat.scale.setScalar(.6+f.power.throttle*.4);this.heat.material.uniforms.power.value=f.power.throttle;
      this.heat.material.uniforms.time.value=f.time;
    }
    const vortex=valid&&f.airspeed>20&&Math.abs(f.gForce)>2.5;
    for(let j=0;j<2;j++){
      const r=this.ribbons[j],points=r.points;
      for(const point of points)point.age+=dt;
      if(vortex&&dt>0){
        const strip=j===0?f.strips[Math.floor(f.strips.length/2)-1]:f.strips.at(-1);
        if(strip){
          const tip=strip.arm.clone();tip.x=strip.side*f.geometry.wingspanM*.5;
          points.unshift({p:tip.applyQuaternion(f.quaternion).add(f.position),age:0});
        }
      }
      while(points.length>=N||points.at(-1)?.age>1.0)points.pop();
      r.mesh.visible=show&&points.length>1;
      const a=r.mesh.geometry.attributes.position;
      for(let i=0;i<points.length;i++){
        const point=points[i],tangent=points[Math.min(i+1,points.length-1)].p.clone().sub(points[Math.max(0,i-1)].p);
        const side=tangent.cross(camera.position.clone().sub(point.p)).normalize().multiplyScalar(.012*(1-point.age));
        const l=point.p.clone().sub(side),rr=point.p.clone().add(side);
        a.setXYZ(i*2,l.x,l.y,l.z);a.setXYZ(i*2+1,rr.x,rr.y,rr.z);
      }
      a.needsUpdate=true;r.mesh.geometry.setDrawRange(0,Math.max(0,points.length-1)*6);
    }
    for(const p of this.particleData){
      p.age+=dt;p.mesh.visible=p.age<p.life;
      if(!p.mesh.visible){this.particles.remove(p.mesh);p.mesh.material.dispose();continue;}
      p.velocity.y+=(p.smoke?.6:-9.81)*dt;p.velocity.multiplyScalar(Math.exp(-dt*(p.smoke?2:.6)));
      p.mesh.position.addScaledVector(p.velocity,dt);
      if(p.smoke)p.mesh.scale.setScalar(p.radius*(1+p.age*3));
      else p.mesh.material.color.setRGB(1,.2+.6*(1-p.age/p.life),.1);
      p.mesh.material.opacity=(p.smoke?.44:1)*(1-p.age/p.life);
    }
    this.particleData=this.particleData.filter(p=>p.age<p.life);
  }
}

// Whether a static box stays under the lowest sight line of the binoculars.
export function belowSight(box,eye,lowest){
  const dx=Math.max(box.min.x-eye.x,0,eye.x-box.max.x),dz=Math.max(box.min.z-eye.z,0,eye.z-box.max.z);
  return lowest>0&&box.max.y+.05<eye.y+Math.hypot(dx,dz)*Math.tan(lowest);
}
// Ground-plan test: does any plant [x,z,radius] reach into the sight line?
export function inSight(plants,eye,dx,dz,spread){
  const l=Math.hypot(dx,dz);if(!l)return true;
  for(let i=0;i<plants.length;i+=3){
    const x=plants[i]-eye.x,z=plants[i+1]-eye.z,r=plants[i+2],along=(x*dx+z*dz)/l;
    if(along>-r&&Math.abs(x*dz-z*dx)/l<=r+Math.max(0,along)*spread)return true;
  }
  return false;
}
const grasses=['reeds','Sagot reed fringe'],NEAR=60;
function footprint(mesh){
  const out=new Float32Array(mesh.count*3),p=new THREE.Matrix4();
  if(!mesh.geometry.boundingSphere)mesh.geometry.computeBoundingSphere();
  const {center,radius}=mesh.geometry.boundingSphere,reach=center.length()+radius;
  for(let i=0;i<mesh.count;i++){
    p.fromArray(mesh.instanceMatrix.array,i*16).premultiply(mesh.matrixWorld);
    out[i*3]=p.elements[12];out[i*3+1]=p.elements[14];out[i*3+2]=reach*p.getMaxScaleOnAxis();
  }
  return out;
}
export class BinocularView {
  constructor(renderer,scene,frame){
    this.renderer=renderer;this.scene=scene;this.frame=frame;
    this.camera=new THREE.PerspectiveCamera(5,1,.05,14000);
    this.viewport=new THREE.Vector4();this.scissor=new THREE.Vector4();this.size=new THREE.Vector2();
  }
  // Plant batches around the pilot surround the camera, so frustum culling
  // keeps them although the narrow view passes over them. Measure them once.
  // Low grass near the field is left out of the inset altogether.
  collect(eye){
    this.plants=[];
    this.scene.traverse(o=>{
      if(!o.isInstancedMesh||o.userData.plantPart||o.parent.isLOD&&o.parent.levels[0].object!==o)return;
      const box=new THREE.Box3().setFromObject(o),near=box.distanceToPoint(eye)<NEAR;
      const grass=near&&grasses.includes(o.material.name);
      this.plants.push({mesh:o.parent.isLOD?o.parent:o,box,grass,plan:near&&!grass?footprint(o):null});
    });
  }
  render(views,flight,show){
    const distance=views.station.distanceTo(flight.position);
    const active=show&&views.mode===1&&distance>(this.frame.hidden?50:47)&&!flight.crashed;
    this.frame.hidden=!active;
    if(!active)return;
    const r=this.renderer,box=this.frame.getBoundingClientRect(),canvas=r.domElement.getBoundingClientRect();
    const size=r.getSize(this.size);
    const sx=size.x/canvas.width,sy=size.y/canvas.height;
    const x=(box.left-canvas.left)*sx,y=(canvas.bottom-box.bottom)*sy,w=box.width*sx,h=box.height*sy;
    this.camera.position.copy(views.station);this.camera.lookAt(flight.position);
    this.camera.aspect=w/h;
    // Aim an approximately 2.4-metre field of view at the aircraft.
    this.camera.fov=THREE.MathUtils.clamp(2*Math.atan(1.2/distance)*180/Math.PI,.23,5);
    this.camera.near=distance*.05;
    this.camera.updateProjectionMatrix();
    const oldTest=r.getScissorTest(),autoShadow=r.shadowMap.autoUpdate;
    // The main pass has just drawn this frame's shadow map; do not redraw it.
    r.shadowMap.autoUpdate=false;
    const eye=views.station,lowest=Math.asin(THREE.MathUtils.clamp((flight.position.y-eye.y)/distance,-1,1))
      -THREE.MathUtils.degToRad(this.camera.fov/2);
    const dx=flight.position.x-eye.x,dz=flight.position.z-eye.z;
    const spread=Math.tan(THREE.MathUtils.degToRad(this.camera.fov/2))*this.camera.aspect*1.2;
    const skipped=[];
    for(const {mesh,box,grass,plan} of this.plants??[])if(grass||belowSight(box,eye,lowest)||plan&&!inSight(plan,eye,dx,dz,spread)){
      if(mesh.visible){skipped.push(mesh);mesh.visible=false;}
    }
    r.getViewport(this.viewport);r.getScissor(this.scissor);
    r.setScissorTest(true);r.setScissor(x,y,w,h);r.setViewport(x,y,w,h);
    try{r.clear();r.render(this.scene,this.camera);}
    finally{for(const mesh of skipped)mesh.visible=true;r.shadowMap.autoUpdate=autoShadow;r.setViewport(this.viewport);r.setScissor(this.scissor);r.setScissorTest(oldTest);}
  }
}
