import * as THREE from 'three';
import {world,rng} from './SagotRiLayout.js';
import {SAGOT_AIRFIELD} from './SagotRiAirfield.js';
import {standDensity,land} from './SurveyAtlas.js';
import {vegetationUniforms} from './SagotRiVegetation.js';

// One bent, tapered tuft per instance. The tips lean with the same wind
// as the marsh cards. Root and tip shading are baked into the shared mesh.
function tuft(){
  const pos=[],colors=[],index=[],random=rng(704);
  for(let i=0;i<13;i++){
    const a=2.4*i,dx=Math.cos(a),dz=Math.sin(a),h=.38+.62*random();
    const width=.016+random()*.023,lean=.13+.52*random(),offset=random()*.23;
    const vertex=(t,w,light)=>{
      const r=offset+lean*t*t;
      pos.push(dx*r-dz*w,h*t,dz*r+dx*w);
      colors.push(light,light*(1.05-.14*t),light*(.77+.11*t));
    };
    const k=pos.length/3;
    vertex(0,-width,.24);vertex(0,width,.24);
    vertex(.58,-width*.68,.86);vertex(.58,width*.68,.86);
    vertex(1,0,1.46);
    index.push(k,k+1,k+2,k+2,k+1,k+3,k+2,k+3,k+4);
  }
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  g.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  g.setIndex(index);g.computeVertexNormals();
  const material=new THREE.MeshLambertMaterial({name:'reeds',side:THREE.DoubleSide,vertexColors:true});
  material.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,vegetationUniforms);
    shader.vertexShader='uniform float vegetationTime; uniform vec2 vegetationWind;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>',`
        #include <begin_vertex>
        vec2 root=instanceMatrix[3].xz;
        vec3 gust=vec3(vegetationWind.x,0.,vegetationWind.y);
        float sway=.76+.42*sin(3.1*vegetationTime+dot(root,vec2(1.33,.49)));
        transformed.xz+=position.y*position.y*sway*vec2(
          dot(gust,normalize(instanceMatrix[0].xyz)),dot(gust,normalize(instanceMatrix[2].xyz)));
      `);
    shader.fragmentShader=shader.fragmentShader.replace('#include <normal_fragment_begin>',`
      #include <normal_fragment_begin>
      normal=normalize(normal*.35+mat3(viewMatrix)*vec3(0.,1.,0.));`);
  };
  return [g,material];
}

export function addVerge(root,terrain){
  const {asphaltWidthM,shoulderWidthM,lengthM}=SAGOT_AIRFIELD.runway;
  const edge=asphaltWidthM/2+shoulderWidthM;
  const [geo,material]=tuft(),random=rng(7012),pose=new THREE.Object3D();
  const palette=[0x78823a,0xa59b54,0x728240,0xb39755,0x657236].map(c=>new THREE.Color(c));
  const groups=new Map();
  // Concentrate fine geometry at the transition from gravel to sandy soil.
  for(let i=0;i<14800;i++){
    const u=(random()-.5)*lengthM;
    const d=random()**2*2.3;
    const v=(random()<.5?-1:1)*(edge-.24+d);
    const [x,z]=world(u,v);
    const cover=standDensity(x*3,z*3);
    if(terrain.water(x,z)||terrain.kind(x,z)>=land.gravel||random()>.28+.81*cover)continue;
    const h=(.085+.26*random())*(.6+.69*cover)*Math.min(1,.47+d*1.1);
    const ground=d<.24?-.065:terrain.ground(x,z);
    const key=Math.floor(u/36)*2+(v>0?1:0);
    if(!groups.has(key))groups.set(key,[]);
    groups.get(key).push([x,ground-.012,z,h,palette[Math.floor(random()*palette.length)],random()*6.28]);
  }
  // Beyond the gravel, wider clumps use true blades even when seen from above.
  for(let i=0;i<28000;i++){
    const u=random()*343-173,v=(random()<.72?-1:1)*(12+random()*40);
    const [x,z]=world(u,v);
    if(terrain.kind(x,z)!==0||terrain.water(x,z))continue;
    const density=standDensity(x*.88,z*.88);
    if(random()>density*.94)continue;
    const h=.13+(.13+.27*density)*random();
    const key=Math.floor(u/36)*2+(v>0?1:0);
    if(!groups.has(key))groups.set(key,[]);
    groups.get(key).push([x,terrain.ground(x,z)-.017,z,h,palette[density>.75?2:random()<.5?0:1],random()*6.28,1.78]);
  }
  for(const group of groups.values()){
    const mesh=new THREE.InstancedMesh(geo,material,group.length);
    mesh.name='Gravel edge tufts';
    group.forEach(([x,y,z,h,color,angle,spread=1],i)=>{
      pose.position.set(x,y,z);pose.scale.set(h*spread,h,h*spread);pose.rotation.y=angle;
      pose.updateMatrix();
      mesh.setMatrixAt(i,pose.matrix);mesh.setColorAt(i,color);
    });
    mesh.receiveShadow=true;
    mesh.computeBoundingSphere();
    mesh.boundingSphere.radius+=.1;
    mesh.userData.fineVerge=true;
    root.add(mesh);
  }
}
