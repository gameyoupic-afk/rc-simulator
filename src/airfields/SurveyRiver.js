import {datum} from './SurveyData.js';
import {extent,waterLevels} from './SurveyAtlas.js';

// Visual background only. Start at the two sampled crossings of the 3072 px
// survey mask. Subsequent centre lines and widths approximate the low areas
// in the 30 m DSM. They do not define any contact surface or survey point.
export const reaches=[
  {east:true,sections:[
    [extent,-496,-266],[1440,-581,-378],[1740,-653,-487],
    [2110,-780,-619],[2460,-835,-707],[2960,-998,-858],
    [3720,-1210,-1062],[4800,-1540,-1400]
  ]},
  {east:false,sections:[
    [extent,-767,-522.5],[1320,-851,-559],[1460,-994,-437],
    [1710,-1190,-349],[2040,-1412,-463],[2310,-1698,-716],
    [2820,-2330,-1179],[3430,-2935,-1770],[4800,-4200,-3005]
  ]}
];
const level=datum+waterLevels[1];

export function limits(sections,distance){
  let i=1;
  while(i<sections.length-1&&sections[i][0]<distance)i++;
  const [s,l,r]=sections[i-1],[t,a,b]=sections[i];
  const u=(distance-s)/(t-s);
  const wiggle=Math.min(1,(distance-extent)/160);
  return [
    l+(a-l)*u+wiggle*(6*Math.sin(distance*.042)+11*Math.sin(distance*.011)),
    r+(b-r)*u+wiggle*(4*Math.cos(distance*.053)-9*Math.cos(distance*.018))
  ];
}

// Use the same rim samples as the inner mesh. Allow for 60/120 m DSM
// triangles and interpolate odd vertices across resolution changes.
export function reliefBed(x,z,h){
  if(x<extent&&z<extent)return h;
  const east=x>=extent;
  const d=east?x:z,p=east?z:x;
  const [l,r]=limits(reaches[east?0:1].sections,d);
  const outside=Math.max(l-p,p-r);
  if(outside>180)return h;
  const t=Math.min(1,Math.max(0,(outside-42)/115));
  const floor=level-.58;
  return floor+(h-floor)*t*t*(3-2*t);
}

// Append to the existing water batch. The mask UV points to open river
// water, while reflections and wind normals still use actual world space.
export function appendReaches(verts,uv,faces){
  for(const {east,sections} of reaches){
    const start=verts.length/3;
    for(let d=extent;d<=4800;d+=20){
      const [l,r]=limits(sections,d);
      for(const p of [l,r]){
        verts.push(east?d:p,level,east?p:d);
        uv.push(.5+181/(2*extent),.5+271/(2*extent));
      }
      const k=verts.length/3-4;
      if(k<start)continue;
      if(east)faces.push(k,k+1,k+2,k+1,k+3,k+2);
      else faces.push(k,k+2,k+1,k+1,k+2,k+3);
    }
  }
}
