import {preferences} from '../cloud/Preferences.js';
import {MAX_WIND_MPS,MAX_GUST_MPS} from './WindField.js';
export const bearings=['북','북동','동','남동','남','남서','서','북서'];
export function components(from,speed,heading){
  const offset=(from-heading)*Math.PI/180;
  return {head:speed*Math.cos(offset),right:speed*Math.sin(offset)};
}

// Nearest of eight bearings. The one beside the runway heading becomes a true headwind.
export function snapWind(from,heading){
  const bearing=(Math.round(from/45)*45%360+360)%360;
  return Math.round(heading/45)*45%360===bearing?heading:bearing;
}
// Pointer offset from the dial centre, y down and north up, is where the wind goes.
export function windFrom(x,y,heading){
  return snapWind(Math.atan2(x,-y)*180/Math.PI+180,heading);
}

// The selected speed is a baseline. Pulses rotate through the shortest arc
// towards a random bearing, with a quick onset and a longer recovery.
// Durations and amplitudes are training estimates, not weather observations.
export class GustCycle {
  constructor(random=Math.random){
    this.random=random;
    this.reset();
  }
  reset(){
    this.time=0;
    this.next=1.5+this.random()*3;
    this.end=0;
  }
  advance(dt){
    this.time+=dt;
    if(this.time<this.next)return;
    this.turn=this.random()*360-180;
    this.strength=.55+.85*this.random();
    this.start=this.next;
    this.rise=.14+this.random()*.25;
    this.end=this.start+this.rise+.45+this.random()*.95;
    this.next=this.end+1.2+this.random()*6;
  }
  apply(wind,from,speed,pattern){
    wind.directionDeg=from;
    wind.speedMps=speed;
    wind.pattern=pattern;
    wind.burst=false;
    wind.gustMps=0;
    if(!speed)return wind;
    if(pattern==='gust'){
      wind.gustMps=(.8*Math.sin(this.time*.19)+.35*Math.sin(this.time*.47+1.7))*Math.min(speed/2.2,2);
    }else if(pattern==='random'&&this.time<this.end){
      const t=this.time-this.start;
      const u=t<this.rise?t/this.rise:(this.end-this.time)/(this.end-this.start-this.rise);
      const amount=u*u*(3-2*u);
      wind.directionDeg=(from+this.turn*amount+360)%360;
      wind.gustMps=Math.min(7,speed*this.strength)*amount;
      wind.burst=amount>.03;
    }
    wind.gustMps=Math.min(wind.gustMps,MAX_GUST_MPS-speed);
    return wind;
  }
}

// Same numbers on every computer that starts from the same seed.
export function seeded(seed){
  return ()=>{seed=seed+0x6d2b79f5|0;let t=Math.imul(seed^seed>>>15,1|seed);t=t+Math.imul(t^t>>>7,61|t)^t;return ((t^t>>>14)>>>0)/4294967296;};
}
// Gusts of a shared field: they follow from its seed and its clock alone, so a
// pilot who arrives an hour later meets the same ones.
export class SharedGusts extends GustCycle {
  constructor(seed){super(seeded(seed));}
  seek(time){
    if(time<this.time-1)return;
    const goal=Math.max(time,this.time);
    while(this.next<=goal){this.time=this.next;this.advance(0);}
    this.time=goal;
  }
}
const BLEND=4;

const el=id=>document.getElementById(id);
export class WindControl {
  constructor(heading){
    this.heading=this.from=heading;
    this.cycle=new GustCycle();
    const speed=el('wind-speed');
    speed.max=MAX_WIND_MPS;
    this.read();
    const kind=this.kind=el('wind-pattern');
    kind.onchange=()=>{
      if(kind.value==='calm')speed.value=0;
      else{
        this.pattern=kind.value;
        if(!+speed.value)speed.value=2.2;
        this.cycle.reset();
      }
      this.set(this.from);
    };
    speed.oninput=()=>this.set(this.from);
    this.dial();
    this.set(this.from);
  }

  // Saved wind, or the starting wind without one.
  read(){
    const speed=el('wind-speed'),{heading}=this;
    speed.value=speed.defaultValue;this.pattern='gust';this.from=heading;
    try{
      const saved=JSON.parse(preferences.getItem('sagot.wind'));
      if(saved&&Number.isFinite(saved.speed)&&saved.speed>=0&&
        (saved.from===heading||bearings.some((_,i)=>i*45===saved.from))){
        // Saves from before the limit could hold up to 12 m/s.
        speed.value=Math.min(saved.speed,MAX_WIND_MPS);
        if(['steady','gust','random'].includes(saved.pattern))this.pattern=saved.pattern;
        this.from=saved.from;
      }
    }catch{}
  }
  load(){this.read();this.cycle.reset();this.set(this.from);}

  // The arrow follows the pointer and shows where the wind goes, as in flight.
  dial(){
    const dial=this.compass=el('wind-compass');
    dial.querySelector('.ticks').setAttribute('d',bearings.map((_,i)=>{
      const a=i*Math.PI/4,x=Math.sin(a),y=-Math.cos(a);
      return i?'M'+x*41+' '+y*41+'L'+x*46+' '+y*46:'';
    }).join(''));
    el('wind-runway').setAttribute('transform','rotate('+this.heading+')');
    const point=e=>{
      const box=dial.getBoundingClientRect();
      const x=e.clientX-box.x-box.width/2,y=e.clientY-box.y-box.height/2;
      if(Math.hypot(x,y)<box.width*.1)return; // No clear direction at the hub.
      const from=windFrom(x,y,this.heading);
      if(from!==this.from)this.set(from);
    };
    dial.onpointerdown=e=>{
      if(e.button)return;
      dial.setPointerCapture(e.pointerId);
      point(e);
    };
    dial.onpointermove=e=>{if(dial.hasPointerCapture(e.pointerId))point(e);};
    dial.onkeydown=e=>{
      const turn={ArrowRight:1,ArrowUp:1,ArrowLeft:-1,ArrowDown:-1}[e.key];
      if(!turn)return;
      // These keys also fly the preview aircraft.
      e.preventDefault();e.stopPropagation();
      this.set(snapWind(Math.round(this.from/45)*45+turn*45,this.heading));
    };
  }

  set(from){
    this.from=from;
    const speed=this.speed=+el('wind-speed').value;
    const {pattern}=this;
    this.kind.value=speed?pattern:'calm';
    const name=bearings[Math.round(from/45)%8]+'풍 '+String(from).padStart(3,'0')+'°';
    el('wind-arrow').setAttribute('transform','rotate('+(from+180)+')');
    this.compass.classList.toggle('calm',!speed);
    this.compass.setAttribute('aria-valuenow',from);
    this.compass.setAttribute('aria-valuetext',name);
    el('mps').textContent=speed.toFixed(1)+' m/s';
    const {head,right}=components(from,speed,this.heading);
    const parts=[name];
    if(Math.abs(head)>=.05)parts.push((head>0?'맞바람 ':'뒷바람 ')+Math.abs(head).toFixed(1));
    if(Math.abs(right)>=.05)parts.push((right>0?'우측풍 ':'좌측풍 ')+Math.abs(right).toFixed(1));
    el('components').textContent=speed?parts.join(' · '):'바람 없음';
    try{preferences.setItem('sagot.wind',JSON.stringify({from,speed,pattern}));}catch{}
  }

  restore(){
    const speed=el('wind-speed');
    speed.value=speed.defaultValue;this.pattern='gust';this.cycle.reset();
    this.set(this.heading);
  }

  // Wind of a shared field, {from,speed,pattern,seed,time()}, or null for your own.
  // It fades in and out, so nobody is surprised in the middle of a landing.
  share(common){
    if(common)this.common={...common,cycle:this.common?.seed===common.seed?this.common.cycle:new SharedGusts(common.seed)};
    this.sharing=!!common;
  }
  apply(wind,dt=0){
    if(dt){
      this.cycle.advance(dt);
      this.part=Math.max(0,Math.min(1,(this.part??0)+(this.sharing?dt:-dt)/BLEND));
    }
    this.cycle.apply(wind,this.from,this.speed,this.pattern);
    if(!this.part)return wind;
    const {common,part}=this,own={...wind};
    if(dt)common.cycle.seek(common.time());
    common.cycle.apply(wind,common.from,common.speed,common.pattern);
    if(part===1)return wind;
    const turn=((wind.directionDeg-own.directionDeg)%360+540)%360-180;
    wind.directionDeg=(own.directionDeg+turn*part+360)%360;
    wind.speedMps=own.speedMps+(wind.speedMps-own.speedMps)*part;
    wind.gustMps=own.gustMps+(wind.gustMps-own.gustMps)*part;
    return wind;
  }
}
