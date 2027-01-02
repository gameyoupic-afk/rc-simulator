import * as THREE from 'three';
import {makeAtlas,waterLevels,extent,land} from './SurveyAtlas.js';
import {makeHeights} from './SurveyHeights.js';
import {reliefBed,appendReaches} from './SurveyRiver.js';
import {datum} from './SurveyData.js';
import {local} from './SagotRiLayout.js';

export function surfaceMesh(root,grid){
  const atlas=makeAtlas(),raw=makeHeights(grid);
  const step=x=>Math.abs(x)<210?2.5:Math.abs(x)<600?5:10;
  const pos=[0];
  for(let x=0;x<extent;)pos.push(x+=step(x));
  const axes=pos.slice(1).reverse().map(x=>-x).concat(pos);
  const n=axes.length;
  const heights=new Float32Array(n*n),liquid=new Uint8Array(n*n);
  const water=(x,z)=>atlas.wet(x,z);
  const kind=atlas.kind;
  for(let j=0;j<n;j++)for(let i=0;i<n;i++){
    const x=axes[i],z=axes[j],k=j*n+i;
    let h=raw(x,z);
    const tile=kind(x,z);
    if(tile===land.levee)h=datum+2;
    if(tile===land.reed||tile===land.lowReed)h=datum-1;
    const radius=.62*Math.max(step(x),step(z));
    // Sink the bed just beyond each shoreline so the water stays horizontal.
    let w=water(x,z);
    for(let a=-1;a<=1&&!w;a++)for(let b=-1;b<=1&&!w;b++)w=water(x+a*radius,z+b*radius);
    liquid[k]=w;
    if(w&&tile!==land.levee)h=Math.min(h,datum+waterLevels[w]-.16);
    if(Math.abs(x-749)<6&&Math.abs(z-113)<6&&!water(x,z))h=datum-.65;
    if(tile===land.bank&&!w)h=Math.min(h,datum-.53);
    const [u,v]=local(x,z);
    if(Math.abs(v)<11&&u>=-214&&u<=172)h=datum-.24;
    // At the far edge meet the 60 m DSM tiles exactly, including midpoints.
    if(Math.abs(x)===extent||Math.abs(z)===extent){
      const blend=(a,b,c)=>a+(b-a)*c;
      const sx=Math.floor(x/60)*60,sz=Math.floor(z/60)*60;
      const rim=(a,b)=>reliefBed(a,b,raw(a,b)-datum);
      h=blend(blend(rim(sx,sz),rim(sx+60,sz),(x-sx)/60),
        blend(rim(sx,sz+60),rim(sx+60,sz+60),(x-sx)/60),(z-sz)/60);
    }
    heights[k]=h;
  }

  const mat=new THREE.MeshStandardMaterial({name:'grass',map:atlas.texture,roughness:.94});
  const waterMat=new THREE.MeshStandardMaterial({name:'water',alphaMap:atlas.shoreline,alphaTest:.5});
  // Small tiles for frustum culling. Shared samples and centred differences at seams.
  const faces=[],uv=[],verts=[];
  const add=(x,y,z)=>{verts.push(x,y,z);uv.push(.5+x/(2*extent),.5+z/(2*extent));};
  function geo(p,t,idx){
    const g=new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.Float32BufferAttribute(p,3));
    g.setAttribute('uv',new THREE.Float32BufferAttribute(t,2));g.setIndex(idx);
    return g;
  }
  const size=64;
  for(let row=0;row<n-1;row+=size)for(let col=0;col<n-1;col+=size){
    const endX=Math.min(n-1,col+size),endZ=Math.min(n-1,row+size),stride=endX-col+1;
    const p=[],t=[],idx=[],normals=[],up=new THREE.Vector3();
    for(let j=row;j<=endZ;j++)for(let i=col;i<=endX;i++){
      const k=j*n+i,x=axes[i],z=axes[j],a=p.length/3;
      p.push(x,heights[k],z);t.push(.5+x/(2*extent),.5+z/(2*extent));
      const l=Math.max(i-1,0),r=Math.min(i+1,n-1),b=Math.max(j-1,0),f=Math.min(j+1,n-1);
      up.set((heights[j*n+l]-heights[j*n+r])/(axes[r]-axes[l]),1,
        (heights[b*n+i]-heights[f*n+i])/(axes[f]-axes[b])).normalize();
      normals.push(up.x,up.y,up.z);
      if(i===endX||j===endZ)continue;
      idx.push(a,a+stride,a+1,a+1,a+stride,a+stride+1);
      const w=liquid[k]||liquid[k+1]||liquid[k+n]||liquid[k+n+1];
      if(w){
        const h=datum+waterLevels[w],u=verts.length/3;
        add(x,h,z);add(axes[i+1],h,z);add(x,h,axes[j+1]);add(axes[i+1],h,axes[j+1]);
        faces.push(u,u+2,u+1,u+1,u+2,u+3);
      }
    }
    const g=geo(p,t,idx);
    g.setAttribute('normal',new THREE.Float32BufferAttribute(normals,3));
    const tile=new THREE.Mesh(g,mat);
    tile.name='Survey terrain';tile.receiveShadow=true;
    root.add(tile);
  }
  appendReaches(verts,uv,faces);
  const waterGeo=geo(verts,uv,faces);
  waterGeo.computeVertexNormals();
  const river=new THREE.Mesh(waterGeo,waterMat);
  river.name='Survey • river, canals and ponds';river.receiveShadow=true;root.add(river);

  function cell(value){
    let lo=0,hi=n-1;
    while(hi-lo>1){const m=(lo+hi)>>1;if(axes[m]<=value)lo=m;else hi=m;}
    return lo;
  }
  // Exact same two triangles as the renderer, constant work at 180 Hz.
  function ground(x,z,normal){
    const i=cell(x),j=cell(z),k=j*n+i;
    const sx=axes[i+1]-axes[i],sz=axes[j+1]-axes[j];
    const tx=(x-axes[i])/sx,tz=(z-axes[j])/sz;
    const a=heights[k],b=heights[k+1],c=heights[k+n],d=heights[k+n+1];
    if(tx+tz<=1){
      normal?.set((a-b)/sx,1,(a-c)/sz).normalize();
      return a+tx*(b-a)+tz*(c-a);
    }
    normal?.set((c-d)/sx,1,(b-d)/sz).normalize();
    return d+(1-tx)*(c-d)+(1-tz)*(b-d);
  }
  function sample(x,z){
    if(Math.max(Math.abs(x),Math.abs(z))>=extent)return null;
    const normal=new THREE.Vector3(),y=ground(x,z,normal),wet=water(x,z);
    const [u,v]=local(x,z);
    const channel=wet&&!(Math.abs(v)<10&&u>=-213&&u<=171);
    if(channel&&datum+waterLevels[wet]>y)return {surface:'water',height:datum+waterLevels[wet],normal:normal.set(0,1,0)};
    const id=kind(x,z);
    return {surface:id===land.road||id===land.levee?'road':id===land.bank?'wetland':'grass',height:y,normal};
  }
  root.userData.sampleTerrain=sample;
  root.userData.material=mat;
  root.userData.roadMap=atlas.roadMap;
  return {ground,water,kind,sample};
}
