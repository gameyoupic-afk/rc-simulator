// Graphics levels, lightest first. `ratio` and `megapixels` cap the picture
// (a ratio alone would cost four times as much on a fine display), `map` is the
// shadow map of the landscape, `plants` the share of reeds drawn and `range` how
// far detailed plants reach.
export const LEVELS={
  Lowest:{label:'최저',ratio:.7,megapixels:.55,map:0,plants:.22,range:.35},
  Low:{label:'낮음',ratio:.8,megapixels:1,map:0,plants:.38,range:.5},
  Medium:{label:'보통',ratio:1,megapixels:1.6,map:1024,plants:.65,range:.75},
  High:{label:'높음',ratio:1.5,megapixels:2.3,map:2048,plants:1,range:1},
  VeryHigh:{label:'매우 높음',ratio:1.75,megapixels:4.2,map:3072,plants:1,range:1.15},
  Ultra:{label:'최고',ratio:2,megapixels:8.3,map:4096,plants:1,range:1.3}
};
export const levelNames=Object.keys(LEVELS);

// First guess from the name of the graphics chip; flying corrects it. The order
// matters, for example "Radeon RX 6800M" is not an integrated "Radeon 680M".
const guesses=[
  [/SwiftShader|llvmpipe|Basic Render|software/i,'Lowest'],
  [/RTX\D*(3080|3090|40[89]0|50[789]0|4070 Ti)|RX\D*(6[89]\d0|7[89]\d0|90[67]0)|Apple M\d (Max|Ultra)/i,'Ultra'],
  [/RTX\D*(2080|30[67]0|40[67]0|5060|[A]?[45]000)|RX\D*(6[67]\d0|7[67]\d0)|Arc\D*[AB][57]\d0|Apple M\d Pro|Apple M[3-9]/i,'VeryHigh'],
  [/RTX|GTX\D*(1070|1080|1660)|RX\D*(5[67]\d0|6[45]\d0|Vega (56|64))|Arc\D*[AB]3\d0|Apple M[12]/i,'High'],
  [/GTX|GeForce|RX\D*\d{3,4}|Radeon\D*[678]\d0M|Radeon\D*8060S|Iris\D*Xe|Arc|Adreno\D*[78]\d\d|Apple|Quadro/i,'Medium'],
  [/UHD|Iris|Radeon|Adreno\D*6\d\d|Mali-G[67]\d\d?|Immortalis|Xclipse/i,'Low'],
  [/Intel|Mali|Adreno|PowerVR/i,'Lowest']
];
export const guessLevel=gpu=>guesses.find(([name])=>name.test(gpu))?.[1]??'Medium';

// Chooses a level from the frame rate of real flying. It goes down when a
// smaller picture was not enough, and up only after a long smooth stretch. A
// level that proved too slow is not tried again for some days.
const RETRY=3*864e5,KEY='sagot.auto.v1';
export class AutoQuality {
  constructor(gpu,storage=null,now=()=>Date.now()){
    Object.assign(this,{gpu,storage,now});
    this.restart(true);
  }
  restart(remembered=false){
    this.level=levelNames.indexOf(guessLevel(this.gpu));this.ceiling=levelNames.length-1;this.failed=0;
    if(remembered)try{
      const s=JSON.parse(this.storage?.getItem(KEY));
      if(s?.gpu===this.gpu&&levelNames[s.level]){
        this.level=s.level;
        if(levelNames[s.ceiling]&&this.now()-s.failed<RETRY){this.ceiling=Math.max(s.level,s.ceiling);this.failed=s.failed;}
      }
    }catch{ /* Start from the guess. */ }
    this.calm();
  }
  calm(){this.slow=this.fast=0;this.wish=0;}
  get name(){return levelNames[this.level];}
  // share: the drawn size relative to the full size of this level.
  sample(fps,seconds,share){
    this.slow=fps<45&&(share<=.8||fps<24)?this.slow+seconds:0;
    this.fast=fps>=57&&share>.99?this.fast+seconds:fps<50?0:this.fast;
    if(this.slow>=6&&this.level>0)this.wish=-1;
    else if(this.fast>=45&&this.level<this.ceiling)this.wish=1;
    else if(this.wish<0&&fps>=50)this.wish=0;
  }
  // Switching the landscape shadows on or off rebuilds every shader, and a
  // richer level loads more. Those wait for the ground unless flying is hopeless.
  // Returns the new level name, or null.
  settle(flying,fps){
    if(!this.wish)return null;
    const next=this.level+this.wish;
    if(flying&&(this.wish>0||fps>=24&&!LEVELS[this.name].map!==!LEVELS[levelNames[next]].map))return null;
    if(this.wish<0){this.ceiling=next;this.failed=this.now();}
    this.level=next;this.calm();
    try{this.storage?.setItem(KEY,JSON.stringify({gpu:this.gpu,level:this.level,ceiling:this.ceiling,failed:this.failed}));}
    catch{ /* Private windows may refuse storage. */ }
    return this.name;
  }
}
