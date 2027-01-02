import * as THREE from 'three';
import {local,rng} from './SagotRiLayout.js';
import {SAGOT_AIRFIELD} from './SagotRiAirfield.js';
import {PlantLod} from './PlantLod.js';
import {vegetationUniforms} from './SagotRiVegetation.js';

// Preserve the seed order of the approved 44-degree sector when adding trees.
export function inFrontStand([x,,z,w]){
  const [u,v]=local(x,z);
  const forward=5.56-v,lateral=u-SAGOT_AIRFIELD.lineup.u+.23;
  return forward>0 && lateral>-.69*forward-w*.55 && lateral<1.09*forward+w*.55;
}

// Height of the first large fork, overall spread, lobe aspect, taper,
// branch tier count and naturally occurring lean. Shapes are artistic estimates.
const habits=[
  [.19,1.03,1.02,.54,14,.075], // rounded broadleaf
  [.29,1.19,.85,.46,13,.15], // spreading
  [.23,.81,1.27,.63,12,.08], // narrow
  [.17,.91,.68,.94,18,.04], // tiered evergreen
  [.12,1.02,1.06,.61,15,.11], // low, multi-stem
  // Wetland willow and bramble: leafy from the ground up, without a bare trunk.
  [.045,.86,1.22,.42,17,.05],
  [.03,.74,1.45,.58,15,.09]
];
const V=THREE.Vector3,TAU=Math.PI*2;
const {sin,cos,sqrt}=Math;

// A small bough, not the silhouette of a whole tree. Overlapping leaflets
// carry local light and gaps through the mip chain. Data is linear.
export function leafSpray(seed=401){
  const n=256,rgba=new Uint8Array(n*n*4),r=rng(seed);
  for(let i=0;i<rgba.length;i+=4)rgba.fill(113,i,i+3);
  for(let j=0;j<67;j++){
    const a=j*2.4,rad=sqrt(r()),cx=128+98*rad*cos(a),cy=122+92*rad*sin(a);
    const size=12+17*r(),base=(.45+.36*cy/n+.32*r())*(1.04-.18*rad);
    for(let k=0;k<49;k++){
      const b=TAU*r(),s=sqrt(r());
      const x=cx+size*s*cos(b),y=cy+size*.81*s*sin(b);
      const value=base*(.44+.64*r()+.46*s*sin(b));
      const length=1.7+r()*3.1,width=.85+r()*1.68;
      const q=b+.51*r(),c=cos(q),d=sin(q);
      for(let iy=Math.max(0,Math.floor(y-length));iy<=Math.min(n-1,y+length);iy++)
        for(let ix=Math.max(0,Math.floor(x-length));ix<=Math.min(n-1,x+length);ix++){
          const dx=ix-x,dy=iy-y;
          if(((dx*c+dy*d)/length)**2+((dy*c-dx*d)/width)**2>1)continue;
          const i=(iy*n+ix)*4,t=Math.min(255,value*260);
          rgba[i]=t;rgba[i+1]=t;rgba[i+2]=t*.93;rgba[i+3]=255;
        }
    }
  }
  const map=new THREE.DataTexture(rgba,n,n);
  map.anisotropy=4;map.generateMipmaps=true;map.minFilter=THREE.LinearMipmapLinearFilter;
  map.magFilter=THREE.LinearFilter;map.needsUpdate=true;
  return map;
}

export function crownGeometry(habit,level){
  const detail=level===0,distant=level===2;
  const [fork,spread,aspect,taper,tiers,lean]=habits[habit];
  const random=rng(4841+habit*487),fine=rng(113+habit);
  const pos=[],normal=[],uv=[],shade=[],idx=[];
  function vert(p,n,u,v,c){
    pos.push(p.x,p.y,p.z);normal.push(n.x,n.y,n.z);uv.push(u,v);shade.push(c);
  }
  function limb(a,b,ra,rb,sides){
    const axis=b.clone().sub(a).normalize();
    const right=axis.clone().cross(new V(.02,.04,1)).normalize();
    const up=right.clone().cross(axis);
    const base=shade.length;
    for(let i=0;i<sides;i++){
      const q=TAU*i/sides,n=right.clone().multiplyScalar(cos(q)).addScaledVector(up,sin(q));
      vert(a.clone().addScaledVector(n,ra),n,-1,0,.54+.28*a.y);
      vert(b.clone().addScaledVector(n,rb),n,-1,1,.54+.28*b.y);
      const x=base+2*i,y=base+2*((i+1)%sides);
      idx.push(x,x+1,y,y,x+1,y+1);
    }
  }
  // Orient each patch to its branch, with rounded normals and baked inner shade.
  function fan(center,width,height,angle,pitch,lum){
    const right=new V(cos(angle),0,sin(angle));
    const up=new V(-sin(angle)*sin(pitch),cos(pitch),cos(angle)*sin(pitch));
    const start=shade.length;
    for(const [u,v] of [[0,0],[1,0],[1,1],[0,1]]){
      const x=u-.5,y=v-.5;
      const p=center.clone().addScaledVector(right,width*x).addScaledVector(up,height*y);
      const n=new V(center.x,.3+center.y*.32,center.z)
        .addScaledVector(right,x*.69).addScaledVector(up,y*.7).normalize();
      vert(p,n,u,v,lum*(.74+v*.51));
    }
    idx.push(start,start+1,start+2,start,start+2,start+3);
  }
  const knee=new V(-lean*.22,fork,lean*.15),leader=new V(lean,.89,-lean*.4);
  if(detail){
    const foot=new V(0,.068,0),lower=knee.clone().multiplyScalar(.65);
    lower.x-=.007;lower.z+=.005;
    limb(new V(0,-.045,0),foot,.046,.022,8);
    limb(foot,lower,.022,.018,7);
    limb(lower,knee,.018,.015,7);
    for(let j=0;j<5;j++){
      const q=j*2.4;
      limb(new V(0,.09,0),new V(.07*cos(q),-.025,.07*sin(q)),.012,.004,4);
    }
  }else limb(new V(0,-.06,0),knee,.024,.015,distant?3:4);
  limb(knee,leader,.015,.003,detail?5:3);
  for(let i=0;i<tiers;i++){
    const t=(i+.35)/tiers,angle=2.4*i+random()*.66;
    const d=spread*(.17+.14*random())*(1-taper*t**1.85);
    const h=fork+.083+(.82-fork)*t+(random()-.5)*.093;
    const w=spread*(.37+.148*random())*(1-.34*t*t);
    const l=w*aspect*(.81+.28*random());
    const origin=knee.clone().lerp(leader,t*.85);
    const tip=new V(cos(angle)*d+t*lean,h,sin(angle)*d-t*lean*.4);
    const mid=origin.clone().lerp(tip,.51);
    mid.y+=.019*sin(i*2.38);
    mid.x+=.027*sin(angle);mid.z-=.027*cos(angle);
    if(detail){
      limb(origin,mid,.009,.005,4);limb(mid,tip,.005,.0018,3);
    }else if(!distant)limb(origin,tip,.006,.0018,3);
    // Seen from hundreds of metres, fewer and slightly larger boughs fill the
    // same crown. Twigs there are far below one pixel.
    if(distant&&i%4===3)continue;
    const lum=(.52+.84*t+.17*random())*(habit===3 ? .84:1);
    const yaw=angle+1.57;
    const scale=detail ? .79:distant ? 1.1:1;
    fan(tip,w*scale,l*scale,yaw,.12+.49*random(),lum);
    fan(tip,w*.93*scale,l*.94*scale,yaw+1.3,-.21-.41*random(),lum*.91);
    if(!distant)fan(tip,w*.85*scale,w*.87*scale,yaw+.41,1.02+.19*sin(angle),lum*.95);
    if(detail){
      for(let j=0;j<7;j++){
        const q=2.4*j+angle,twig=tip.clone().add(new V(cos(q)*w*.30,(fine()-.55)*l*.64,sin(q)*w*.30));
        limb(tip,twig,.002,.0005,3);
        fan(twig,w*.49,l*.5,q+1.4,.18+.81*fine(),lum*(.77+.64*fine()));
        fan(twig,w*.42,l*.44,q,-.47,lum);
      }
    }
  }
  const g=new THREE.BufferGeometry();
  for(const [name,arr,size] of [['position',pos,3],['normal',normal,3],['uv',uv,2],['shade',shade,1]])
    g.setAttribute(name,new THREE.Float32BufferAttribute(arr,size));
  g.setIndex(idx);g.computeBoundingSphere();
  return g;
}

function leafMaterial(){
  const material=new THREE.MeshLambertMaterial({name:'Sagot woodland',map:leafSpray(),
    alphaTest:.24,side:THREE.DoubleSide,alphaToCoverage:true});
  material.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,vegetationUniforms);
    shader.vertexShader=`
      uniform float vegetationTime;
      uniform vec2 vegetationWind;
      attribute float shade;
      varying float vShade;
      varying vec4 vBranch;
    `+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      vShade=shade;
      vBranch=vec4(position,1.-step(0.,uv.x));
      vec2 base=instanceMatrix[3].xz;
      // Individual crown asymmetry remains coherent through LOD changes.
      vec2 growth=sin(base*.67+base.yx*.22);
      transformed.xz+=growth*.073*position.y*position.y;
      transformed.xz*=1.+growth*.15*smoothstep(.12,.67,position.y);
      float wave=sin(vegetationTime*1.71+dot(base,vec2(.51,.25)))+
                 .25*sin(vegetationTime*3.1+base.y+position.x*4.);
      vec2 x=instanceMatrix[0].xz,z=instanceMatrix[2].xz;
      vec2 breeze=vec2(dot(x,vegetationWind)/dot(x,x),dot(z,vegetationWind)/dot(z,z));
      transformed.xz+=breeze*(.36+.33*wave)*position.y*position.y;
    `);
    shader.fragmentShader='varying float vShade; varying vec4 vBranch;\n'+shader.fragmentShader
      .replace('#include <color_fragment>',`
        #include <color_fragment>
        // Use a constant per-triangle flag. At MSAA edges interpolated UVs
        // can otherwise cross zero and draw a dark hairline outside a leaf.
        if(vBranch.w>.5){
          float ring=dot(vBranch.xz,vec2(312.,529.))+sin(vBranch.y*21.)*1.7;
          float bark=(.75+.31*smoothstep(.035,.2,vBranch.y))*
            (1.+(.29*sin(ring)+.13*sin(2.21*ring))*(1.-smoothstep(.8,3.,fwidth(ring))));
          diffuseColor=vec4(vec3(.087,.068,.046)*bark,1.);
        }
        diffuseColor.rgb*=vShade;
      `).replace('#include <normal_fragment_begin>',`
        #include <normal_fragment_begin>
        if(vBranch.w<.5) normal=normalize(normal*faceDirection+.24*mat3(viewMatrix)*vec3(0.,1.,0.));
      `).replace('#include <lights_fragment_end>',`
        #include <lights_fragment_end>
        #if NUM_DIR_LIGHTS > 0
          if(vBranch.w<.5){
            // Thin leaves pass yellow-green light, most when facing the sun.
            float through=pow(max(0.,dot(-normalize(vViewPosition),directionalLights[0].direction)),3.);
            reflectedLight.directDiffuse*=vec3(1.)+vec3(1.15,1.05,.30)*through;
          }
        #endif
      `);
  };
  return material;
}

export function addWoodland(root,stand,shrubs=[]){
  const mat=leafMaterial(),pose=new THREE.Object3D(),tint=new THREE.Color(),random=rng(23412);
  const models=habits.map((_,i)=>[0,1,2].map(level=>crownGeometry(i,level)));
  const shrubs0=habits.length-2;
  const baseTint=new THREE.Color(0x53623f);
  const cells=new Map(),totals=habits.map(()=>0);
  for(const row of stand){
    const [x,,z]=row;
    const key=Math.floor(x/160)*100+Math.floor(z/160);
    if(!cells.has(key))cells.set(key,habits.map(()=>[]));
    const slope=sin(x*.031+z*.011)*cos(z*.035),v=random();
    const id=v<.27?0:v<.53?1:v<.69?2:v<.78+.08*slope?3:4;
    cells.get(key)[id].push(row);totals[id]++;
  }
  const understory=new Map();
  for(const row of shrubs){
    const [x,,z]=row,key=Math.floor(x/104)*100+Math.floor(z/104);
    if(!understory.has(key))understory.set(key,[[],[]]);
    understory.get(key)[random()<.63?0:1].push(row);
  }
  for(const layer of [cells,understory])for(const groups of layer.values())for(const [profile,rows] of groups.entries()){
    if(!rows.length)continue;
    const low=layer===understory,id=low?shrubs0+profile:profile;
    const [near,mid,far]=models[id].map(geometry=>new THREE.InstancedMesh(geometry,mat,rows.length));
    const boxes=[];
    rows.forEach(([x,y,z,w,h,col,yaw,brightness],i)=>{
      pose.position.set(x,y,z);pose.rotation.set(0,2*yaw,0);pose.scale.set(low?w*.8:w,h*(low?1.12:1),low?w*.8:w);pose.updateMatrix();
      far.setMatrixAt(i,pose.matrix);
      const variation=.91+.13*sin(x*.098+z*.124)+.11*cos(x*.052-z*.083);
      tint.setHex(col).lerp(baseTint,.47).multiplyScalar(variation*(.82+.56*brightness)*(low?1.22:1));
      far.setColorAt(i,tint);
      boxes.push([x,z,w*.49,w*.49,y+h*.89]);
    });
    near.instanceMatrix=mid.instanceMatrix=far.instanceMatrix;
    near.instanceColor=mid.instanceColor=far.instanceColor;
    far.userData.collisionBoxes=boxes;
    const lod=new PlantLod(low?14:55);
    lod.name=low?'Wetland scrub':'Woodland boughs';
    far.computeBoundingSphere();lod.position.copy(far.boundingSphere.center);
    for(const mesh of [near,mid,far]){
      mesh.position.copy(lod.position).negate();
      mesh.name=(low?'Scrub ':'Crown ')+id;mesh.castShadow=mesh.receiveShadow=true;
      mesh.computeBoundingSphere();mesh.boundingSphere.radius+=1;
    }
    lod.addLevel(near,0);lod.addLevel(mid,low?46:190,.13);lod.addLevel(far,low?150:380,.1);root.add(lod);
  }
  root.userData.woodland={trees:stand.length,profiles:totals,cells:cells.size,shrubs:shrubs.length};
}
