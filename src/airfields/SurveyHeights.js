import {controls,datum} from './SurveyData.js';
import {local} from './SagotRiLayout.js';

const mix=(a,b,t)=>a+(b-a)*t;
function ramp(x){
  const t=Math.min(1,Math.max(0,x));
  return t*t*(3-2*t);
}
// Bilinear samples of the existing Copernicus surface model, including vegetation.
// Elevations relative to runway centre. Suppress canopy bias on wooded slopes.
export function makeHeights(grid){
  const read=(i,j)=>grid.getInt16(2*(321*(160+j)+160+i),true)*.1;
  const base=read(0,0);
  function dsm(x,z){
    const a=x/30,b=z/30,i=Math.floor(a),j=Math.floor(b);
    return mix(mix(read(i,j),read(i+1,j),a-i),mix(read(i,j+1),read(i+1,j+1),a-i),b-j)-base;
  }
  // An interpolated levee crest ties the end junctions into both roads.
  const lines=[
    [[-940,1267],[-464,715],[-15,263],[280,-8],[553,-229],[731,-377],[1150,-560]],
    [[-428,1267],[41,667],[209,477],[413,281],[637,102],[1210,-261]]
  ];
  function crest(x,z,points){
    let best=1e9;
    for(let i=1;i<points.length;i++){
      const [a,b]=points[i-1],dx=points[i][0]-a,dz=points[i][1]-b;
      const t=Math.min(1,Math.max(0,((x-a)*dx+(z-b)*dz)/(dx*dx+dz*dz)));
      best=Math.min(best,(x-a-t*dx)**2+(z-b-t*dz)**2);
    }
    return Math.sqrt(best);
  }
  const anchors=[8,11,12,13,20,21,22,23,24,25,26,27,28,29,30,31,32,33,35,36,37,38,39,40,41,42,43,44,45,46,47];
  const controls2=anchors.map(id=>[...controls[id].slice(0,3),id]);
  controls2.push([-452,-51,17,26]); // upper edge of housing area, position estimated
  function baseHeight(x,z){
    const raw=dsm(x,z);
    const high=ramp((raw-3)/17);
    return mix(Math.max(-1.2,Math.min(2,raw*.43)),raw-8.5,high);
  }
  // Compact radial corrections from surveyed/estimated anchor residuals.
  const adjustments=controls2.map(([x,z,h,id])=>{
    const radius=id===8?112:id===25?103:id===24?132:id===23?108:id===26?42:id===47?112:72;
    return [x,z,h-baseHeight(x,z),radius];
  });
  function height(x,z){
    let y=baseHeight(x,z);
    for(const [a,b,d,r] of adjustments){
      const r2=((x-a)**2+(z-b)**2)/(r*r);
      if(r2<1)y+=d*ramp(1-r2);
    }
    const [u,v]=local(x,z);
    // Keep the registered summit fixed and roll off smoothly on all sides.
    const dist=Math.hypot(x+630,z+325);
    y=mix(93-Math.min(10,dist*dist*.0027),Math.min(y,92.9),ramp(dist/57));
    if(v>115){
      const d=Math.min(crest(x,z,lines[0]),crest(x,z,lines[1]));
      y=mix(y,2,ramp((27-d)/16));
      if(Math.abs(u+190)<9&&v<182)y=mix(y,2*ramp((v-42)/135),ramp((9-Math.abs(u+190))/4));
    }
    if(v>42&&v<=115&&Math.abs(u+190)<10)y=mix(y,2*ramp((v-42)/135),ramp((10-Math.abs(u+190))/5));
    const pad=Math.max(Math.abs(u-590)-103,Math.abs(v+54)-62);
    y=mix(y,controls[47][2],ramp((16-pad)/16));
    const edge=Math.max(Math.abs(v)-10,Math.abs(u+21)-192);
    y=mix(-.24,y,ramp((edge-1)/14));
    return datum+mix(y,dsm(x,z),ramp((Math.max(Math.abs(x),Math.abs(z))-1000)/200));
  }
  return height;
}
