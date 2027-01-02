import * as THREE from 'three';
import {rng} from './SagotRiLayout.js';

// Houses, factory halls and tanks as one merged mesh per material. Positions,
// footprints and heights come from the survey. Openings, roof types and colours
// are estimates until site photographs arrive.
const V=THREE.Vector3;
const folder=new URL('../../assets/buildings/',import.meta.url);

// Walls are measured in metres. Site photographs are references for remaking
// these materials; they are not pasted onto the walls.
export function surfaces(load=typeof document!=='undefined'){
  const set={};
  for(const name of ['plaster','tile','cladding','concrete'])
    set[name]=new THREE.MeshStandardMaterial({name:'Building '+name,vertexColors:true,roughness:.85});
  set.trim=new THREE.MeshStandardMaterial({name:'Building trim',vertexColors:true,roughness:.6});
  set.glass=new THREE.MeshStandardMaterial({name:'Building glass',vertexColors:true,roughness:.07,metalness:.35,envMapIntensity:2.2});
  // Frames and panes lie a few centimetres in front of the wall. Keep that order
  // where the depth buffer can no longer tell them apart.
  for(const [name,units] of [['trim',-3],['glass',-6]])
    Object.assign(set[name],{polygonOffset:true,polygonOffsetFactor:units/6,polygonOffsetUnits:units});
  if(load)fetch(new URL('materials.json',folder)).then(r=>r.json()).then(list=>{
    const loader=new THREE.TextureLoader();
    for(const [name,spec] of Object.entries(list)){
      const material=set[name];if(!material)continue;
      material.roughness=spec.roughness??material.roughness;
      // Lift grey pictures back to the brightness of the paint they carry.
      material.color.setScalar(spec.gain??1);
      for(const slot of ['map','normalMap'])if(spec[slot])loader.load(new URL(spec[slot],folder).href,map=>{
        map.wrapS=map.wrapT=THREE.RepeatWrapping;map.repeat.setScalar(1/(spec.metres??4));map.anisotropy=8;
        if(slot==='map'){
          map.colorSpace=THREE.SRGBColorSpace;
          // A coloured picture brings its own paint.
          if(spec.tint===false)material.vertexColors=false;
        }
        material[slot]=map;material.needsUpdate=true;
      });
    }
  }).catch(error=>console.warn('Building pictures unavailable',error));
  return set;
}

export class Builder {
  constructor(){this.parts={};this.color=new THREE.Color();}
  frame(x,y,z,angle){
    const c=Math.cos(angle),s=Math.sin(angle);
    this.place=(u,v,t)=>new V(x+u*c-t*s,y+v,z+t*c+u*s);
  }
  // Four corners in order around the face, outside anticlockwise. Shade values
  // belong to the lower and upper pair: a cheap contact and eaves shadow.
  quad(material,corners,hex,low=1,high=1,uv,normals){
    const part=this.parts[material]??={pos:[],normal:[],uv:[],color:[],index:[]};
    const k=part.pos.length/3,p=corners.map(q=>this.place(...q));
    const w=p[0].distanceTo(p[1]),h=p[0].distanceTo(p[3]);
    const offset=(Math.abs(p[0].x*7.3+p[0].z*3.1))%4;
    // Flat by default. Three corners suffice for gables, whose tops coincide.
    const flat=p[1].clone().sub(p[0]).cross(p[2].clone().sub(p[0])).normalize();
    uv??=[[offset,0],[offset+w,0],[offset+w,h],[offset,h]];
    p.forEach((q,i)=>{
      const n=normals?normals[i]:flat;
      part.pos.push(q.x,q.y,q.z);part.normal.push(n.x,n.y,n.z);part.uv.push(...uv[i]);
      const c=this.color.setHex(hex),l=i<2?low:high;part.color.push(c.r*l,c.g*l,c.b*l);
    });
    part.index.push(k,k+1,k+2,k,k+2,k+3);
  }
  box(material,u,v,t,w,h,d,hex,skip=''){
    const a=u-w/2,b=u+w/2,l=v-h/2,m=v+h/2,f=t+d/2,r=t-d/2;
    this.quad(material,[[a,l,f],[b,l,f],[b,m,f],[a,m,f]],hex);
    this.quad(material,[[b,l,r],[a,l,r],[a,m,r],[b,m,r]],hex);
    this.quad(material,[[b,l,f],[b,l,r],[b,m,r],[b,m,f]],hex);
    this.quad(material,[[a,l,r],[a,l,f],[a,m,f],[a,m,r]],hex);
    this.quad(material,[[a,m,f],[b,m,f],[b,m,r],[a,m,r]],hex);
    if(!skip.includes('under'))this.quad(material,[[a,l,r],[b,l,r],[b,l,f],[a,l,f]],hex);
  }
  // Wall along one side, split where ground dirt ends and eaves shade begins.
  wall(material,side,half,width,from,to,hex,eaves=.72){
    const at=(u,v)=>side===0?[u,v,half]:side===1?[half,v,-u]:side===2?[-u,v,-half]:[-half,v,u];
    const a=-width/2,b=width/2,dirt=Math.min(to,from+.7),shade=Math.max(dirt,to-.55);
    for(const [l,h,s,e] of [[from,dirt,.66,1],[dirt,shade,1,1],[shade,to,1,eaves]])
      if(h-l>.01)this.quad(material,[at(a,l),at(b,l),at(b,h),at(a,h)],hex,s,e);
    return at;
  }
  // Recessed-looking opening: frame proud of the wall, glazing behind its edge.
  opening(side,half,u,v,w,h,{frame=0xe9ebe8,glass=0x3a4a50,bars=1,door=0}={}){
    const at=(a,b,out)=>side===0?[a,b,half+out]:side===1?[half+out,b,-a]:side===2?[-a,b,-half-out]:[-half-out,b,a];
    const face=(m,a,b,c,d,out,hex,low=1,high=1)=>this.quad(m,[at(a,b,out),at(c,b,out),at(c,d,out),at(a,d,out)],hex,low,high);
    const l=u-w/2,r=u+w/2,lo=v-h/2,hi=v+h/2,t=.07;
    face('trim',l-t,lo-t,r+t,hi+t,.03,frame);
    if(door){face('trim',l,lo,r,hi,.05,door,.8,.9);return;}
    for(let i=0;i<=bars;i++){
      const a=l+(w+t)*i/(bars+1),b=a+(w-t*bars)/(bars+1);
      face('glass',a,lo,b,hi,.045,glass,.75,1.15);
    }
    face('concrete',l-.12,lo-t-.08,r+.12,lo-t,.09,0xb5b0a4,.9,.9);
  }
  gable(material,side,half,depth,y,top,hex){
    const s=side===1?1:-1;
    const part=[[half*s,y,depth/2*s],[half*s,y,-depth/2*s],[half*s,top,0],[half*s,top,0]];
    this.quad(material,part,hex,.95,.8,[[0,y],[depth,y],[depth/2,top],[depth/2,top]]);
  }
  pitched(material,w,d,y,top,hex,over=.45,verge=.35){
    const slope=(top-y)/(d/2),drop=over*slope,a=-w/2-verge,b=w/2+verge,T=.14;
    for(const s of [1,-1]){
      const e=(d/2+over)*s,l=y-drop;
      this.quad(material,[[a*s,l+T,e],[b*s,l+T,e],[b*s,top+T,0],[a*s,top+T,0]],hex,.92,1.04);
      this.quad('trim',[[b*s,l,e],[a*s,l,e],[a*s,top,0],[b*s,top,0]],0x8f8b80,.55,.6);
      this.quad('trim',[[a*s,l-.06,e],[b*s,l-.06,e],[b*s,l+T,e],[a*s,l+T,e]],0xd8d6cd,.9,.9);
      for(const g of [a,b]){
        const face=[[g,l-.05,e],[g,top-.05,0],[g,top+T,0],[g,l+T,e]];
        this.quad('trim',(g>0)===(s>0)?face:face.reverse(),0xd8d6cd,.9,.9);
      }
    }
    this.box('trim',0,top+T,0,w+2*verge,.12,.32,hex,'under');
  }
  drum(x,y,z,radius,height,{hex=0xeeeee6,n=40}={}){
    this.frame(x,y,z,0);
    const ring=(i,r)=>[r*Math.sin(2*Math.PI*i/n),r*Math.cos(2*Math.PI*i/n)];
    const courses=[0,.6,height*.33,height*.66,height];
    for(let i=0;i<n;i++){
      const [a,b]=ring(i,radius),[c,d]=ring(i+1,radius);
      const out=[new V(a,0,b).normalize(),new V(c,0,d).normalize()];
      courses.slice(1).forEach((top,j)=>{
        const l=courses[j],arc=2*Math.PI*radius/n,uv=[[i*arc,l],[(i+1)*arc,l],[(i+1)*arc,top],[i*arc,top]];
        this.quad('plaster',[[a,l,b],[c,l,d],[c,top,d],[a,top,b]],hex,j?1:.66,j===3?.94:1,uv,[out[0],out[1],out[1],out[0]]);
      });
      // Shallow cone roof, curb ring and handrail.
      const [e,f]=ring(i,.01),[g,h]=ring(i+1,.01);
      this.quad('plaster',[[a,height,b],[c,height,d],[g,height+radius*.10,h],[e,height+radius*.10,f]],0xc3c5bf,1,1.05);
      for(const level of [height*.33,height*.66,height-.1]){
        const [o,p]=ring(i,radius+.07),[q,s]=ring(i+1,radius+.07);
        this.quad('trim',[[o,level,p],[q,level,s],[q,level+.11,s],[o,level+.11,p]],0x9ba29f);
      }
      for(const level of [.55,1.05]){
        const [o,p]=ring(i,radius-.1),[q,s]=ring(i+1,radius-.1),y=height+level;
        this.quad('trim',[[o,y,p],[q,y,s],[q,y+.06,s],[o,y+.06,p]],0xd9b84c);
        this.quad('trim',[[q,y,s],[o,y,p],[o,y+.06,p],[q,y+.06,s]],0xd9b84c);
      }
      if(i%4===0)this.box('trim',ring(i,radius-.1)[0],height+.55,ring(i,radius-.1)[1],.06,1.1,.06,0xd9b84c,'under');
    }
    for(const s of [-.25,.25])this.box('trim',s,height/2+.5,radius+.22,.05,height+1,.05,0x8b9290);
    for(let v=.5;v<height;v+=.6)this.box('trim',0,v,radius+.22,.5,.04,.04,0x8b9290);
  }
  meshes(materials=surfaces()){
    return Object.entries(this.parts).map(([name,part])=>{
      const g=new THREE.BufferGeometry();
      g.setAttribute('position',new THREE.Float32BufferAttribute(part.pos,3));
      g.setAttribute('uv',new THREE.Float32BufferAttribute(part.uv,2));
      g.setAttribute('color',new THREE.Float32BufferAttribute(part.color,3));
      g.setAttribute('normal',new THREE.Float32BufferAttribute(part.normal,3));
      g.setIndex(part.index);
      const mesh=new THREE.Mesh(g,materials[name]);
      mesh.name='Buildings / '+name;mesh.receiveShadow=true;
      mesh.castShadow=name!=='glass';
      return mesh;
    });
  }
}

const walls=[0xe6ddc9,0xd9c7a6,0xf0ece2,0xcfd3cd,0xc98f6a,0xe2d3bd],roofs=[0x3f5f86,0x9a4632,0x59605f,0x6d4a3a,0x3c6e62,0x84402f];
export function house(b,{x,y,z,w,d,h,angle,sink,seed}){
  const r=rng(Math.floor(seed)),pick=list=>list[Math.floor(r()*list.length)];
  b.frame(x,y,z,angle);
  const flat=h>4.6&&r()<.3,wall=pick(walls),storeys=h>6.2?2:1;
  const eaves=flat?h-.55:h-Math.min(d*.21,h*.22);
  const plinth=.42;
  for(let side=0;side<4;side++){
    const half=(side%2?w:d)/2,width=side%2?d:w;
    b.wall('concrete',side,half+.04,width+.08,-sink,plinth,0xa9a69c,1);
    b.wall('plaster',side,half,width,plinth,eaves,wall,flat?.92:.66);
  }
  if(flat){
    // Concrete slab house: parapet, green waterproof paint, water tank.
    b.box('concrete',0,eaves+.1,0,w+.7,.22,d+.7,0xd3cfc4);
    for(const s of [-1,1]){
      b.box('concrete',0,h-.17,s*(d/2+.1),w+.3,.66,.14,wall,'under');
      b.box('concrete',s*(w/2+.1),h-.17,0,.14,.66,d+.3,wall,'under');
    }
    b.quad('concrete',[[-w/2,eaves+.23,d/2],[w/2,eaves+.23,d/2],[w/2,eaves+.23,-d/2],[-w/2,eaves+.23,-d/2]],0x4d8062);
    b.box('concrete',-w*.26,eaves+.75,-d*.2,2.6,1.1,2.3,wall,'under');
    b.box('trim',w*.25,eaves+.9,-d*.22,1.3,1.2,1.3,r()<.5?0xe2b53c:0x3b78b4,'under');
  }else{
    for(const side of [1,3])b.gable('plaster',side,w/2,d,eaves,h,wall);
    b.pitched('tile',w,d,eaves,h,pick(roofs));
    if(r()<.5)b.box('concrete',w*.3,h+.1,-d*.16,.55,1.1,.55,0xa4684d,'under');
  }
  const level=(eaves-plinth)/storeys,front=r()<.5?0:2,doorAt=(r()-.5)*w*.3;
  for(let s=0;s<storeys;s++){
    const v=plinth+level*(s+.54),tall=Math.min(1.45,level*.52);
    for(const side of [0,2]){
      const count=Math.max(2,Math.round(w/4.3));
      for(let i=0;i<count;i++){
        const u=w*((i+.5)/count-.5);
        if(s===0&&side===front&&Math.abs(u-doorAt)<1.7)continue;
        // Living rooms face the yard with wide sliding windows.
        const wide=side===front?2.3:1.35;
        b.opening(side,d/2,u,v,Math.min(wide,w/count-.7),side===front?tall:tall*.75,{bars:1,glass:r()<.25?0x69767a:0x34444a});
      }
    }
    for(const side of [1,3])if(r()<.75)b.opening(side,w/2,(r()-.5)*d*.35,v,1.25,tall*.72,{bars:1});
  }
  const s=front===0?1:-1;
  b.opening(front,d/2,doorAt,plinth+1.02,1.1,2.02,{door:pick([0x5a3c2b,0x6e7476,0x36493f])});
  b.box('concrete',doorAt*s,plinth/2-.06,s*(d/2+.65),2.1,plinth+.1,1.3,0xaaa59a,'under');
  b.box('trim',doorAt*s,plinth+2.42,s*(d/2+.6),2.3,.12,1.3,0x8b8f8c);
  // Outdoor unit and gas bottle by the back wall.
  b.box('trim',-s*w*.28,.45,-s*(d/2+.35),.85,.7,.34,0xdedfda);
  for(const u of [-w/2+.1,w/2-.1])b.box('trim',u,eaves/2,s*(d/2+.07),.09,eaves,.09,0xd4d5cf,'under');
}

export function factory(b,{x,y,z,w,d,h,angle,sink,seed}){
  const r=rng(Math.floor(seed));
  b.frame(x,y,z,angle);
  const eaves=h-Math.min(d*.21,h*.22),body=0xd9dedd,band=0x2f6291,bay=6;
  for(let side=0;side<4;side++){
    const half=(side%2?w:d)/2,width=side%2?d:w;
    const at=b.wall('concrete',side,half+.05,width+.1,-sink,1.1,0xa7a59d,1);
    b.wall('cladding',side,half,width,1.1,eaves-.9,body,1);
    b.wall('cladding',side,half+.03,width+.06,eaves-.9,eaves,band,.8);
    const count=Math.max(2,Math.round(width/bay)),step=width/count;
    for(let i=0;i<count;i++){
      const u=(i+.5)*step-width/2,door=(side===0&&i%4===1)||(side%2===1&&i===count>>1);
      if(door){
        // Roller shutter with a canopy.
        const wide=Math.min(4.6,step*.8),tall=Math.min(4.8,eaves*.55);
        b.opening(side,half+.05,u,tall/2,wide,tall,{door:0x8d9a9e,frame:0x59656a});
        const c=at(u,tall+.45);
        b.box('trim',c[0],c[1],c[2]+(side===0?.9:side===2?-.9:0),side%2?2:wide+.8,.16,side%2?wide+.8:2,0x4f5c61);
      }else{
        b.opening(side,half,u,2.4,step*.62,1.3,{bars:3,frame:0xbfc6c6});
        if(eaves>7)b.opening(side,half,u,eaves-2.5,step*.86,1.25,{bars:4,frame:0xbfc6c6,glass:0x51646b});
      }
      if(i%2===0){const p=at(i*step-width/2+.2,0);b.box('trim',p[0]*(side%2?1.004:1),eaves/2,p[2]*(side%2?1:1.004),.2,eaves,.2,0xc2c8c7,'under');}
    }
  }
  for(const side of [1,3])b.gable('cladding',side,w/2,d,eaves,h,body);
  b.pitched('cladding',w,d,eaves,h,0xb9c3c6,.35,.25);
  const slope=(h-eaves)/(d/2);
  // Translucent roof lights and ridge ventilators.
  for(let u=-w/2+bay;u<w/2-bay/2;u+=bay*1.5)for(const s of [1,-1]){
    const a=d*.10,c=d*.34,height=t=>h-slope*t+.18;
    b.quad('trim',[[(u-.6)*s,height(c),c*s],[(u+.6)*s,height(c),c*s],[(u+.6)*s,height(a),a*s],[(u-.6)*s,height(a),a*s]].map(p=>p),0xdfe9e6);
  }
  for(let u=-w/2+bay;u<w/2;u+=bay*2)b.box('trim',u+r()*.4,h+.55,0,2.6,.75,1.3,0x8f999b,'under');
}
