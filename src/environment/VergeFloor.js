import * as THREE from 'three';
import {local,rng} from '../airfields/SagotRiLayout.js';

// One-channel occlusion from actual planted roots at 9 cm resolution.
// Coordinates are runway metres. A root is stamped once, not once per LOD.
export function rootShade(group){
  const w=4096,h=1024,scale=w/384,texels=new Uint8Array(w*h);
  group.traverse(mesh=>{
    if(!mesh.userData.windShadow||mesh.parent?.isLOD&&mesh.parent.levels[0].object!==mesh)return;
    const m=mesh.instanceMatrix.array;
    for(let j=0;j<mesh.count*16;j+=16){
      const [u,v]=local(m[j+12],m[j+14]);
      if(Math.abs(u)>185||Math.abs(v)>45)continue;
      const x=w/2+u*scale-.5,y=h/2+v*scale-.5;
      const r=1.2+scale*.46*Math.hypot(m[j],m[j+2]);
      const intensity=Math.min(156,103+m[j+5]*120);
      for(let t=Math.ceil(y-r);t<=y+r;t++)for(let s=Math.ceil(x-r);s<=x+r;s++){
        const f=1-((s-x)**2+(t-y)**2)/(r*r);
        if(f>0){
          const i=t*w+s;
          texels[i]=Math.min(205,texels[i]+intensity*f*f);
        }
      }
    }
  });
  const map=new THREE.DataTexture(texels,w,h,THREE.RedFormat);
  map.generateMipmaps=true;
  map.minFilter=THREE.LinearMipmapLinearFilter;
  map.magFilter=THREE.LinearFilter;
  map.needsUpdate=true;
  return map;
}

// Generate small broken stems and soil granules once. Transparent gaps retain
// terrain colour. Wrapped copies keep the mip chain seamless across repeats.
export function dryThatch(){
  const canvas=document.createElement('canvas'),n=1024;
  canvas.width=canvas.height=n;
  const ctx=canvas.getContext('2d'),r=rng(301);
  const shades=['#473729','#715637','#aa8d57','#c3a872','#72602f','#807642','#61662f'];
  for(let i=0;i<42000;i++){
    const x=r()*n,y=r()*n,l=.6+2.1*r();
    ctx.globalAlpha=.22+.53*r();ctx.fillStyle=shades[Math.floor(r()*shades.length)];
    ctx.fillRect(x,y,l,l*.68);
  }
  for(let i=0;i<9800;i++){
    const x=r()*n,y=r()*n,a=r()*Math.PI*2,dx=Math.cos(a),dy=Math.sin(a);
    const l=3+r()**2*49,w=.44+r()*1.67,k=(r()-.5)*l*.5;
    ctx.globalAlpha=.27+.59*r();ctx.fillStyle=shades[Math.floor(r()*shades.length)];
    for(const u of [x,x>n/2?x-n:x+n])for(const v of [y,y>n/2?y-n:y+n]){
      if(u< -60||v< -60||u>n+60||v>n+60)continue;
      ctx.beginPath();ctx.moveTo(u,v);
      ctx.quadraticCurveTo(u+dx*l*.54-dy*k,v+dy*l*.54+dx*k,u+dx*l,v+dy*l);
      ctx.quadraticCurveTo(u+dx*l*.54-dy*(k+1.6*w),v+dy*l*.54+dx*(k+1.6*w),u-dy*w,v+dx*w);
      ctx.fill();
    }
  }
  const map=new THREE.CanvasTexture(canvas);
  map.wrapS=map.wrapT=THREE.RepeatWrapping;
  map.colorSpace=THREE.SRGBColorSpace;
  map.anisotropy=4;
  return map;
}

export const vergeFloor=`
  vec2 rootsUV=uvStrip/vec2(384.,96.)+.5;
  float occlusion=texture2D(rootShade,rootsUV).r;
  float vergeNear=(1.-smoothstep(32.,44.,abs(uvStrip.y)))*endFade*smoothstep(-.1,.44,vergeD);
  float closeRange=1.-smoothstep(8.,31.,distance(cameraPosition,vField));
  vec4 straw=texture2D(thatch,q/2.92+.046*mid.rg);
  vec4 litter=texture2D(thatch,mat2(.8,.6,-.6,.8)*q/1.29);
  vec3 bed=mix(vec3(.043,.034,.018),vec3(.13,.116,.061),smoothstep(.32,.75,detail.g));
  bed*=.43+1.18*blades;
  bed=mix(bed,litter.rgb,litter.a*.72);
  bed=mix(bed,straw.rgb,straw.a*.85);
  diffuseColor.rgb=mix(diffuseColor.rgb,bed,vergeNear*closeRange*(.53+.33*patches));
  diffuseColor.rgb*=1.-.78*occlusion*vergeNear;
`;
