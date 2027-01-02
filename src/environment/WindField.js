import {Vector3} from 'three';
const fade=t=>t*t*t*(t*(t*6-15)+10),lerp=(a,b,t)=>a+(b-a)*t;
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
// Seeded 3D gradient Perlin field (12 lattice gradients). No time step state.
const gradients=[[1,1,0],[-1,1,0],[1,-1,0],[-1,-1,0],[1,0,1],[-1,0,1],[1,0,-1],[-1,0,-1],[0,1,1],[0,-1,1],[0,1,-1],[0,-1,-1]];
export function perlin3(x,y,z,seed=31){
  const X=Math.floor(x),Y=Math.floor(y),Z=Math.floor(z);x-=X;y-=Y;z-=Z;
  const u=fade(x),v=fade(y),w=fade(z);
  const dot=(i,j,k)=>{
    let h=(Math.imul(X+i,374761393)^Math.imul(Y+j,668265263)^Math.imul(Z+k,2147483647)^seed)>>>0;
    h=Math.imul(h^(h>>>13),1274126177)>>>0;h^=h>>>16;
    const g=gradients[(h>>>0)%12];return g[0]*(x-i)+g[1]*(y-j)+g[2]*(z-k);
  };
  return lerp(lerp(lerp(dot(0,0,0),dot(1,0,0),u),lerp(dot(0,1,0),dot(1,1,0),u),v),
    lerp(lerp(dot(0,0,1),dot(1,0,1),u),lerp(dot(0,1,1),dot(1,1,1),u),v),w);
}
// Pilot's rule: no flying in a steady wind above 10 m/s, but a gust may briefly
// reach 15. The limits include wind shear, turbulence and slope lift.
export const MAX_WIND_MPS=10;
export const MAX_GUST_MPS=15;
export class WindField {
  constructor(terrain){this.terrain=terrain;this.wind={};this.time=0;this.ground=0;this.slope=0;this.rotor=0;
    this.direction=new Vector3();this.center=new Vector3();this.normal=new Vector3(0,1,0);}
  update(weather={},time=0,center=new Vector3(),surface){
    this.wind=weather;this.time=time;this.center.copy(center);
    const angle=(weather.directionDeg??0)*Math.PI/180;
    this.direction.set(-Math.sin(angle),0,Math.cos(angle));
    this.base=clamp(weather.speedMps??0,0,MAX_WIND_MPS);
    this.speed=clamp(this.base+(weather.gustMps??0),0,MAX_GUST_MPS);
    this.gust=this.speed-this.base;
    // Only a rising gust opens the range above the steady limit.
    this.limit=Math.min(MAX_GUST_MPS,MAX_WIND_MPS+Math.max(0,this.gust));
    this.ground=surface?.height??0;this.normal.copy(surface?.normal??{x:0,y:1,z:0});
    const terrain=this.terrain?.sampleWindTerrain?.(center.x,center.z);
    if(terrain){this.ground=terrain.height;this.normal.copy(terrain.normal??this.normal);}
    this.slope=-(this.normal.x*this.direction.x+this.normal.z*this.direction.z)/Math.max(.35,this.normal.y);
    this.rotor=0;
    // Upwind terrain crest, using only the surface elevation/normal, not obstacle tops.
    // Cache terrain gradient by flight position, not by each individual strip.
    const h=center.y-this.ground;
    if(this.speed>.1&&h<45&&this.terrain?.sampleWindTerrain){
      const up=this.terrain.sampleWindTerrain(center.x-this.direction.x*14,center.z-this.direction.z*14);
      if(up)this.rotor=clamp((up.height-this.ground)/14,0,1);
    }
    return this;
  }
  at(pos,target=new Vector3()){
    if(!this.speed)return target.set(0,0,0);
    const dx=pos.x-this.center.x,dz=pos.z-this.center.z;
    const ground=this.ground-(this.normal.x*dx+this.normal.z*dz)/Math.max(.35,this.normal.y);
    const h=Math.max(0,pos.y-ground);
    // Normalized rough-surface log law: zero at ground, 10 m reference.
    const shear=clamp(Math.log1p(h/.12)/Math.log1p(10/.12),0,1.4);
    target.copy(this.direction).multiplyScalar(clamp(Math.min(this.base*shear,MAX_WIND_MPS)+this.gust*shear,0,this.limit));
    // Advect the field downwind. A broad eddy and a body-scale eddy produce
    // correlated gusts and distinct velocities over left/right wing strips.
    const pattern=this.wind.pattern??'gust',intensity=pattern==='steady'?.025:pattern==='random'?.22:.13;
    const A=this.speed*intensity*shear,adv=this.time*this.speed;
    const x=pos.x-this.direction.x*adv,z=pos.z-this.direction.z*adv,y=pos.y;
    const n=(s,seed)=>perlin3(x/s,y/s+this.time*.14,z/s,seed);
    target.x+=A*(.7*n(9,31)+.34*n(1.4,52));
    target.y+=A*(.62*n(7,73)+.42*n(1.1,99));
    target.z+=A*(.7*n(11,47)+.34*n(1.4,112));
    // Orographic lift is a bounded approximation; descending lee rotor
    // is height-decayed, seeded and independent of aircraft type.
    const wake=Math.exp(-h/15);
    target.y+=this.speed*shear*wake*(clamp(this.slope,-.5,.6)*.8+this.rotor*(n(4,156)*.7-.24));
    return target.clampLength(0,this.limit);
  }
}
