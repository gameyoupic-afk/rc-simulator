// Graded crash damage. Every threshold is an estimate for 1-2 kg foam and
// balsa models; none has been measured on a real airframe.
//  1 propeller   blades gone, no useful thrust, airframe still rolls
//  2 gear        a leg is bent or torn off, the aircraft slides on
//  3 airframe    wing tip, nose, tail or belly broken
//  4 destroyed   handed to Breakup
export const LEVELS=['','프로펠러 파손','랜딩기어 파손','기체 파손','대파'];
const partNames={prop:'프로펠러',bent:'랜딩기어 휨',gear:'랜딩기어',left:'왼쪽 날개',right:'오른쪽 날개',nose:'기수',tail:'꼬리',body:'동체 하부',canopy:'캐노피'};
const causes={kerb:'보도블럭 충돌',ground:'지면 충돌',rough:'활주로 밖 거친 지면',obstacle:'장애물 충돌',windsock:'윈드삭 기둥 충돌',hard:'과격한 착륙'};
export const airframeParts=['left','right','nose','tail','body','canopy'];
// Order is part of the flight recording format: append only.
const bits=['prop','wheel0','wheel1','wheel2',...airframeParts];

export class DamageState {
  constructor(){this.reset();}
  reset(){
    this.parts=new Set();this.bent=new Set();this.energy=0;this.blows={};this.destroyed=false;
    this.cause='';this.speed=0;
  }
  get prop(){return this.parts.has('prop');}
  get gear(){return [0,1,2].some(i=>this.parts.has('wheel'+i));}
  get wing(){return this.parts.has('left')||this.parts.has('right');}
  get airframe(){return airframeParts.some(part=>this.parts.has(part));}
  get level(){return this.destroyed?4:this.airframe?3:this.gear||this.bent.size?2:this.prop?1:0;}
  get mask(){return bits.reduce((sum,name,i)=>sum|(this.parts.has(name)?1<<i:0),0);}
  // The hardest single blow is the one worth telling the pilot about.
  note(cause,speed){if(!this.cause||speed>this.speed){this.cause=cause;this.speed=speed;}}
  add(part,cause,speed){
    this.note(cause,speed);
    if(this.parts.has(part))return false;
    this.parts.add(part);return true;
  }
  load(mask){this.parts.clear();bits.forEach((name,i)=>{if(mask&1<<i)this.parts.add(name);});return this;}
  describe(){
    if(!this.level)return '';
    const list=[...new Set([...this.parts].map(p=>p.startsWith('wheel')?'gear':p))].map(p=>partNames[p]);
    if(this.level===2&&!this.gear)return '2단계 · '+partNames.bent+(this.prop?', '+LEVELS[1]:'');
    const title=LEVELS[this.level];
    return this.level+'단계 · '+title+(list.length>1||this.level===3?' ('+list.join(', ')+')':'');
  }
  get causeText(){return this.cause?causes[this.cause]+(this.speed>=.5?' '+this.speed.toFixed(1)+' m/s':''):'';}
}

// Unpaved ground is not a flat plane. Each 0.4 m patch hides one bump whose
// height depends only on its position, so a recorded flight replays exactly.
// bump: largest obstacle a wheel meets; snag: share of the speed that a
// sliding airframe loses against a clump; friction: sliding coefficient.
const paved={bump:0,snag:0,friction:.42};
export const grounds={
  runway:paved,asphalt:paved,bridge:paved,road:paved,concrete:paved,
  rough:{bump:.005,snag:.12,friction:.62},
  grass:{bump:.034,snag:.9,friction:.85},
  ground:{bump:.030,snag:.75,friction:.8},
  wetland:{bump:.045,snag:1,friction:.95}
};
const PATCH=.4;
export const patch=(x,z)=>Math.floor(x/PATCH)*73856093^Math.floor(z/PATCH)*19349663;
export function patchRoughness(id){
  let h=Math.imul(id^id>>>15,0x2c1b3c6d);h=Math.imul(h^h>>>12,0x297a2d39);
  return ((h^h>>>15)>>>0)/4294967296;
}
// Direction in which a rigid tyre of radius r is pushed by a step of height b.
export function climb(radius,bump){
  const up=Math.max(0,1-bump/radius);
  return {up,back:Math.sqrt(1-up*up)};
}
