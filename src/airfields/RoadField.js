import * as THREE from 'three';

// The survey atlas has 78 cm pixels, far too coarse for a road edge or a painted
// line. This map stores distances instead. They change evenly across a road, so
// the shader can draw edges, lines and wheel tracks from them at any range, with
// one lookup and without a single extra triangle.
//  R  metres to the right of the centre line of the nearest paved road
//  G  metres inside its edge, negative outside
//  B  strength of the paint: none where two paved roads meet
//  A  the same as G for gravel tracks, as a share of the half width
export const OUTSIDE=-4;

// Flattens the M, L, Q and C commands used by the traced lanes.
export function flatten(d,step=6){
  const runs=[];let run,x=0,y=0;
  for(const [,command,rest] of d.matchAll(/([MLQC])([^MLQC]*)/g)){
    const v=rest.match(/-?\d+(?:\.\d+)?/g).map(Number),size={M:2,L:2,Q:4,C:6}[command];
    for(let i=0;i<v.length;i+=size){
      const p=v.slice(i,i+size);
      if(command==='M'&&i===0)runs.push(run=[p]);
      else if(size===2)run.push(p);
      else{
        const n=Math.max(2,Math.ceil(Math.hypot(p.at(-2)-x,p.at(-1)-y)*1.2/step));
        for(let k=1;k<=n;k++){
          const t=k/n,s=1-t;
          run.push([0,1].map(a=>size===4?s*s*[x,y][a]+2*s*t*p[a]+t*t*p[2+a]:
            s*s*s*[x,y][a]+3*s*s*t*p[a]+3*s*t*t*p[2+a]+t*t*t*p[4+a]));
        }
      }
      [x,y]=p.slice(-2);
    }
  }
  return runs;
}

// roads: [{points:[[x,z],…] in metres, half, paved}]. `covered` tells whether a
// later drawn parcel or water hides the road at a place.
export function roadField(roads,extent,covered=()=>false,n=1536){
  const cell=2*extent/n,data=new Float32Array(n*n*4),owner=new Int16Array(n*n).fill(-1);
  for(let i=0;i<data.length;i+=4){data[i]=12;data[i+1]=OUTSIDE;data[i+2]=1;data[i+3]=-1;}
  roads.forEach(({points,half,paved},id)=>{
    const reach=half-OUTSIDE;
    for(let s=1;s<points.length;s++){
      const [ax,az]=points[s-1],[bx,bz]=points[s],dx=bx-ax,dz=bz-az,length=Math.hypot(dx,dz);
      if(!length)continue;
      const range=(a,b)=>[Math.max(0,Math.ceil((Math.min(a,b)-reach+extent)/cell-.5)),Math.min(n-1,Math.floor((Math.max(a,b)+reach+extent)/cell-.5))];
      const [i0,i1]=range(ax,bx),[j0,j1]=range(az,bz);
      for(let j=j0;j<=j1;j++)for(let i=i0;i<=i1;i++){
        const x=(i+.5)*cell-extent-ax,z=(j+.5)*cell-extent-az;
        const t=Math.min(1,Math.max(0,(x*dx+z*dz)/length**2)),distance=Math.hypot(x-t*dx,z-t*dz);
        if(distance>reach)continue;
        const k=j*n+i,inside=half-distance;
        if(!paved){data[k*4+3]=Math.max(data[k*4+3],inside/half);continue;}
        if(owner[k]>=0&&owner[k]!==id&&inside>-1.5&&data[k*4+1]>-1.5)data[k*4+2]=0;
        if(inside<=data[k*4+1])continue;
        owner[k]=id;
        data[k*4]=distance*(dx*z-dz*x<0?-1:1);data[k*4+1]=inside;
      }
    }
  });
  const half=new Uint16Array(data.length);
  for(let j=0;j<n;j++)for(let i=0;i<n;i++){
    const k=(j*n+i)*4,x=(i+.5)*cell-extent,z=(j+.5)*cell-extent;
    if(data[k+1]>OUTSIDE&&covered(x,z,true))data[k+1]=OUTSIDE;
    if(data[k+3]>-1&&covered(x,z,false))data[k+3]=-1;
    for(let c=0;c<4;c++)half[k+c]=THREE.DataUtils.toHalfFloat(data[k+c]);
  }
  const map=new THREE.DataTexture(half,n,n,THREE.RGBAFormat,THREE.HalfFloatType);
  map.minFilter=map.magFilter=THREE.LinearFilter;map.needsUpdate=true;
  map.userData={data,n,cell};
  return map;
}

// Runs after the ground colour. The aggregate is the scan that the runway uses;
// until it has arrived a neutral pixel keeps the roads plain.
export const roadSurface={
  pars:`uniform sampler2D roadMap, roadScan, roadNormal;
    float roadBand(float d,float halfWidth,float pixel){
      float feather=max(.0001,.5*pixel);
      return (1.-smoothstep(halfWidth-feather,halfWidth+feather,abs(d)))*min(1.,2.*halfWidth/max(pixel,.0001));
    }
  `,
  // Before the turf, which is not looked up under asphalt.
  cover:extent=>`
    vec4 road=texture2D(roadMap,q/${(2*extent).toFixed(1)}+.5);
    vec2 roadUV=mat2(.94,.34,-.34,.94)*q/4.4,roadDX=dFdx(roadUV),roadDY=dFdy(roadUV);
    float roadPixel=max(length(roadDX),length(roadDY))*4.4;
    // Undersampled distances would crawl; the plain atlas takes over out there.
    float roadSeen=1.-smoothstep(2.5,7.,roadPixel);
    float ragged=(detail.g-.5)*.55+(blades-.5)*.5;
    float roadCover=smoothstep(-.04-.5*roadPixel,.06+.5*roadPixel,road.g+.22*ragged)*roadSeen;
  `,
  color:`
    float pavedRoad=0.,gravelRoad=0.;
    if(roadSeen>0.&&(road.g>-2.2||road.a>-.4)){
      vec3 aggregate=textureGrad(roadScan,roadUV,roadDX,roadDY).rgb;
      float stoneTone=dot(aggregate,vec3(.24,.67,.09));
      // Relief finer than a pixel is not looked up.
      vec3 bumps=roadPixel<.12?textureGrad(roadNormal,roadUV,roadDX,roadDY).xyz*2.-1.:vec3(0.);
      float soft=.5*roadPixel;
      // Gravel: two bare wheel tracks, weeds between them and along the sides.
      gravelRoad=smoothstep(-.02-soft*.3,.20+soft*.3,road.a+ragged*.55)*roadSeen;
      float across=1.-road.a;
      float rut=1.-smoothstep(.07,.19,abs(across-.31+.05*(mid.r-.5)));
      float weeds=(1.-smoothstep(.05,.19,across+.25*ragged))*smoothstep(.36,.60,patches*.5+detail.b*.5);
      vec3 gravel=mix(vec3(.25,.205,.135),vec3(.335,.285,.20),rut*.8)*(.42+4.1*stoneTone)*(.82+.36*mid.b);
      gravel=mix(gravel,diffuseColor.rgb*.5+vec3(.045,.055,.014),.72*weeds);
      diffuseColor.rgb=mix(diffuseColor.rgb,gravel,gravelRoad);
      // Dusty verge, then asphalt with a slightly broken edge.
      float vergeDust=smoothstep(-2.1,-.35,road.g+1.3*ragged)*roadSeen;
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.205,.172,.115)*(.45+3.6*stoneTone)*(.8+.4*mid.b),.8*vergeDust);
      pavedRoad=roadCover;
      float lane=abs(road.r),halfRoad=road.g+lane;
      float wheel=1.-smoothstep(.10,.42,abs(abs(lane-halfRoad*.48)-.76));
      // One projection repeats; soften the cracks of the scan so that it does not show.
      float seam=mix(.115,stoneTone,.62);
      vec3 tar=mix(vec3(seam),aggregate*seam/max(stoneTone,.01),.4)*vec3(1.72,1.56,1.35)+vec3(.040,.036,.029);
      tar*=(.90+.22*(mid.g-.5)+.30*(broad.r-.5))*(1.-.15*wheel);
      tar=mix(tar,vec3(.19,.165,.12),.35*(1.-smoothstep(.0,.9,road.g+.6*ragged)));
      float worn=(.58+.42*smoothstep(.30,.62,detail.r*.6+blades*.4))*road.b;
      float edgeLine=roadBand(road.g-.9,.06,roadPixel)*step(4.1,halfRoad);
      tar=mix(tar,vec3(.60,.58,.52),edgeLine*worn*.85);
      tar=mix(tar,vec3(.62,.36,.075),roadBand(lane-.11,.055,roadPixel)*worn*.9);
      diffuseColor.rgb=mix(diffuseColor.rgb,tar,pavedRoad);
      float hard=max(pavedRoad,gravelRoad);
      turfBump=mix(turfBump,vec3(bumps.x,0.,-bumps.y)*(.5+.5*gravelRoad)*(1.-smoothstep(.02,.12,roadPixel)),hard);
    }
  `
};
