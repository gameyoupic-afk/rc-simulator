import * as THREE from 'three';
import {rng} from '../airfields/SagotRiLayout.js';

// One periodic tile of cumulus coverage. Broad value noise places the clouds,
// cellular noise gives their outline rounded heads. Storing the sum leaves one
// lookup per sample in the shader instead of one per octave.
export const MEAN=.51,SPREAD=.117;
export function cloudTile(n=512,seed=6417){
  const r=rng(seed),field=new Float32Array(n*n);
  const ease=t=>t*t*(3-2*t);
  function value(cells,weight){
    const v=Float32Array.from({length:cells*cells},()=>r()-.5),k=cells/n;
    for(let y=0;y<n;y++){
      const j=Math.floor(y*k),g=ease(y*k-j),a=j*cells,b=(j+1)%cells*cells;
      for(let x=0;x<n;x++){
        const i=Math.floor(x*k),f=ease(x*k-i),e=(i+1)%cells;
        field[y*n+x]+=weight*((v[a+i]*(1-f)+v[a+e]*f)*(1-g)+(v[b+i]*(1-f)+v[b+e]*f)*g);
      }
    }
  }
  function heads(cells,weight){
    const px=Float32Array.from({length:cells*cells},()=>r()),py=Float32Array.from({length:cells*cells},()=>r()),k=cells/n;
    for(let y=0;y<n;y++)for(let x=0;x<n;x++){
      const u=x*k,v=y*k,i=Math.floor(u),j=Math.floor(v);
      let best=9;
      for(let b=-1;b<=1;b++)for(let a=-1;a<=1;a++){
        const q=(j+b+cells)%cells*cells+(i+a+cells)%cells;
        const dx=i+a+px[q]-u,dy=j+b+py[q]-v,d=dx*dx+dy*dy;
        if(d<best)best=d;
      }
      field[y*n+x]+=weight*(.5-Math.min(1,best));
    }
  }
  value(9,1);value(19,.62);value(41,.3);
  heads(26,.34);heads(61,.17);
  let sum=0,square=0;
  for(const f of field){sum+=f;square+=f*f;}
  const mean=sum/field.length,dev=Math.sqrt(square/field.length-mean*mean);
  const bytes=new Uint8Array(n*n);
  for(let i=0;i<bytes.length;i++)bytes[i]=Math.max(0,Math.min(255,255*(MEAN+(field[i]-mean)/dev*SPREAD)+.5));
  const map=new THREE.DataTexture(bytes,n,n,THREE.RedFormat);
  map.wrapS=map.wrapT=THREE.RepeatWrapping;map.generateMipmaps=true;
  map.minFilter=THREE.LinearMipmapLinearFilter;map.magFilter=THREE.LinearFilter;
  map.needsUpdate=true;
  return map;
}

// Walk upward through a thin slab. The base is flat and broad; the threshold
// rises with height, so the heads are smaller and their flanks become visible.
export const cloudPars=`
  uniform sampler2D cloudTile;
  float cloudAt(vec2 p){return texture2D(cloudTile,p/4.3).r;}
  // x: 0 shaded to 1 sunlit. y: thin rim that scatters light. z: coverage.
  vec3 cloudLayer(vec3 d,vec3 sun,float scale){
    vec2 p=d.xz/max(d.y+.045,.045)*scale+drift*.0025;
    float around=length(d.xz);
    vec2 slant=d.xz/max(around,.001)*min(.34,.9*around/max(d.y+.045,.045));
    float open=cover+.22*(texture2D(grain,p*.0022).r-.45);
    float fringe=(cloudAt(p*6.7+.37)-.51)*.34+(cloudAt(p.yx*23.+.11)-.51)*.13;
    vec2 toSun=sun.xz/max(length(sun.xz),.2)*.13;
    float through=1.,lit=0.;
    for(int i=0;i<5;i++){
      float h=(float(i)+.5)/5.;
      vec2 s=p+slant*h;
      float n=cloudAt(s)+open+fringe*(.45+.9*h);
      float dense=smoothstep(.53+.10*h*h,.70+.10*h*h,n);
      if(dense>.004){
        float ahead=smoothstep(.50,.86,cloudAt(s+toSun)+open+fringe*.4);
        float a=1.-exp(-dense*(.75+.5*h));
        lit+=through*a*(1.-.52*ahead)*(.50+.50*h)*(1.18-.50*dense);
        through*=1.-a;
      }
    }
    float a=1.-through;
    return vec3(lit/max(a,.001),through*a*4.,a);
  }
`;
