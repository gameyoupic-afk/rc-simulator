import {preferences} from '../cloud/Preferences.js';
import {MAX_WIND_MPS,MAX_GUST_MPS} from './WindField.js';
export const bearings=['북','북동','동','남동','남','남서','서','북서'];
export function components(from,speed,heading){
  const offset=(from-heading)*Math.PI/180;
  return {head:speed*Math.cos(offset),right:speed*Math.sin(offset)};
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

const el=id=>document.getElementById(id);
export class WindControl {
  constructor(heading){
    this.heading=this.from=heading;
    this.cycle=new GustCycle();
    const speed=el('wind-speed');
    speed.max=MAX_WIND_MPS;
    this.pattern='gust';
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
    this.buttons=bearings.map((name,i)=>{
      const button=document.createElement('button');
      button.textContent=name;
      button.title=name+'풍 '+i*45+'°';
      button.onclick=()=>this.set(i*45);
      el('wind-panel').querySelector('.directions').append(button);
      return button;
    });
    this.patterns=document.querySelectorAll('[data-pattern]');
    for(const button of this.patterns)button.onclick=()=>{
      this.pattern=button.dataset.pattern;
      if(!+speed.value)speed.value=2.2;
      this.cycle.reset();
      this.set(this.from);
    };
    speed.oninput=()=>this.set(this.from);
    el('headwind').onclick=()=>this.set(heading);
    el('calm').onclick=()=>{speed.value=0;this.set(this.from);};
    this.set(this.from);
  }

  set(from){
    this.from=from;
    const speed=this.speed=+el('wind-speed').value;
    const {pattern}=this;
    for(const button of this.patterns)button.setAttribute('aria-pressed',!!speed&&pattern===button.dataset.pattern);
    this.buttons.forEach((b,i)=>b.setAttribute('aria-pressed',from===i*45));
    el('headwind').setAttribute('aria-pressed',from===this.heading);
    el('calm').setAttribute('aria-pressed',!speed);
    el('mps').textContent=speed.toFixed(1)+' m/s';
    const {head,right}=components(from,speed,this.heading);
    const parts=[String(from).padStart(3,'0')+'°'];
    if(Math.abs(head)>=.05)parts.push((head>0?'맞바람 ':'뒷바람 ')+Math.abs(head).toFixed(1));
    if(Math.abs(right)>=.05)parts.push((right>0?'우측풍 ':'좌측풍 ')+Math.abs(right).toFixed(1));
    el('components').textContent=speed?parts.join('　·　')+' m/s'+(pattern==='random'?' + 무작위 돌풍':pattern==='gust'?' (기본풍)':''):'무풍　·　풍속을 올리면 선택한 풍향이 적용됩니다';
    try{preferences.setItem('sagot.wind',JSON.stringify({from,speed,pattern}));}catch{}
  }

  apply(wind,dt=0){
    if(dt)this.cycle.advance(dt);
    return this.cycle.apply(wind,this.from,this.speed,this.pattern);
  }
}
