import {preferences} from '../cloud/Preferences.js';
import {timerLimits} from '../core/FlightTimer.js';
import {clamp,limits,rateAxes,validRates,validRateStore} from './RateRules.js';

// Expo and dual rates of each aircraft, exactly as the flight controls use them.
// Stored as percent per axis; the aircraft file supplies the defaults.
export const ratesKey='sagot.rates.v1';
// The aircraft file holds the largest flap angle and the time for one stage. A
// transmitter can ask for less angle, never for more, and for another time.
export function flapLimits(config){
  const c=config.aircraft_physics.control_dynamics,{flap_takeoff:mid,flap_landing:max}=c.max_throw_deg;
  return max?{mid,max,seconds:c.flap_stage_s??.5,quickest:.2,slowest:3}:null;
}
export function defaultRates(config){
  const t=config.default_tx_profile,percent=from=>Object.fromEntries(Object.entries(rateAxes).map(([k,name])=>[k,Math.round(from[name]*1000)/10]));
  const limit=flapLimits(config);
  return {expo:percent(t.expo),low:percent(t.dual_rate_low),high:percent(t.dual_rate_high),
    ...(limit?{flap:{mid:limit.mid,full:limit.max,seconds:limit.seconds}}:{})};
}
// Share of full throw that a stick position asks for.
export function shape(x,expo,rate){x=clamp(x,-1,1);return (x*(1-expo/100)+x**3*expo/100)*rate/100;}

export class RateSettings {
  constructor(config){
    this.config=config;this.defaults=defaultRates(config);
    // An aircraft based on another one starts with the settings made for that one.
    let saved;try{const all=JSON.parse(preferences.getItem(ratesKey));saved=all?.[config.aircraft_id]??all?.[config.based_on_id];}catch{ /* defaults */ }
    this.values={...structuredClone(this.defaults),...(validRates(saved)?structuredClone(saved):{})};
  }
  get changed(){return JSON.stringify(this.values)!==JSON.stringify(this.defaults);}
  set(group,axis,value){
    const [lo,hi]=limits[group];
    if(Number.isFinite(value))this.values[group][axis]=clamp(Math.round(value*10)/10,lo,hi);
    this.save();return this.values[group][axis];
  }
  setFlap(field,value){
    const limit=flapLimits(this.config),flap=this.values.flap;
    const [lo,hi]={mid:[0,flap.full],full:[flap.mid,limit.max],seconds:[limit.quickest,limit.slowest]}[field];
    if(Number.isFinite(value))flap[field]=clamp(Math.round(value*10)/10,lo,hi);
    this.save();return flap[field];
  }
  // ESC brake at zero throttle. Off unless chosen, as before.
  setMotorBrake(on){if(on)this.values.motorBrake=true;else delete this.values.motorBrake;this.save();}
  // Flight time in seconds. Without one the battery never empties.
  setTimer(seconds){
    if(seconds)this.values.timer=clamp(Math.round(seconds/30)*30,timerLimits.min,timerLimits.max);else delete this.values.timer;
    this.save();return this.values.timer;
  }
  restoreFlap(){this.values.flap={...this.defaults.flap};this.save();}
  restore(){this.values={...structuredClone(this.defaults),flap:this.values.flap,...(this.values.motorBrake?{motorBrake:true}:{}),...(this.values.timer?{timer:this.values.timer}:{})};this.save();}
  save(){
    let all={};try{all=JSON.parse(preferences.getItem(ratesKey))??{};}catch{ /* start again */ }
    if(!validRateStore(all))all={};
    if(this.changed||all[this.config.based_on_id])all[this.config.aircraft_id]=this.values;else delete all[this.config.aircraft_id];
    try{preferences.setItem(ratesKey,JSON.stringify(all));}catch{ /* session only */ }
  }
  output(axis,stick,high){return shape(stick,this.values.expo[axis],this.values[high?'high':'low'][axis]);}
  apply(controls){applyRates(controls,this.changed?this.values:null,this.config);}
}
// Unchanged settings keep the aircraft file's own numbers to the last digit.
export function applyRates(controls,values,config){
  if(!values){controls.tx=config.default_tx_profile;return;}
  const fraction=group=>Object.fromEntries(Object.entries(rateAxes).map(([k,name])=>[name,values[group][k]/100]));
  const limit=flapLimits(config),flap=limit&&values.flap&&{mid:Math.min(values.flap.mid,limit.max),full:Math.min(values.flap.full,limit.max),
    seconds:Math.max(values.flap.seconds,limit.quickest)};
  const moved=flap&&(flap.mid!==limit.mid||flap.full!==limit.max||flap.seconds!==limit.seconds);
  controls.tx={...config.default_tx_profile,...(moved?{flap}:{}),...(values.motorBrake?{motorBrake:true}:{}),...(values.timer?{timer:values.timer}:{}),expo:fraction('expo'),dual_rate_low:fraction('low'),dual_rate_high:fraction('high')};
}

const rows=[['roll','에일러론'],['pitch','엘리베이터'],['yaw','러더']];
export class RatePanel {
  constructor(root,onChange){
    this.root=root;this.onChange=onChange;
    root.innerHTML='<legend>엑스포 · 레이트</legend><div class="rate-grid"><span>채널</span><span>엑스포 %</span><span>LOW %</span><span>HIGH %</span><span>지금 / 최대</span>'+
      rows.map(([k,name])=>'<b>'+name+'</b>'+['expo','low','high'].map(g=>'<input type="number" step="1" min="'+limits[g][0]+'" max="100" data-rate-field="'+g+'.'+k+'" aria-label="'+name+' '+{expo:'엑스포',low:'LOW 레이트',high:'HIGH 레이트'}[g]+' %">').join('')+
        '<output data-rate-angle="'+k+'">0.0°</output>').join('')+
      '</div><div class="rate-foot"><small id="rate-note"></small><button type="button" id="rate-defaults">기본값</button></div>';
    for(const input of root.querySelectorAll('input'))input.onchange=()=>{
      const [group,axis]=input.dataset.rateField.split('.');
      input.value=this.rates.set(group,axis,input.value===''?NaN:Number(input.value));this.onChange();
    };
    this.motorBrake=document.getElementById('motor-brake');
    this.motorBrake.onchange=()=>{this.rates.setMotorBrake(this.motorBrake.checked);this.onChange();};
    this.timer=document.getElementById('flight-timer-on');this.timerBox=document.getElementById('timer-length');
    this.minutes=document.getElementById('timer-minutes');
    this.timer.onchange=this.minutes.onchange=()=>{
      const minutes=this.minutes.value===''?NaN:Number(this.minutes.value);
      this.rates.setTimer(this.timer.checked?(Number.isFinite(minutes)?minutes*60:this.rates.values.timer??timerLimits.first):0);
      this.showTimer();this.onChange();
    };
    root.querySelector('button').onclick=()=>{this.rates.restore();this.show(this.rates);this.onChange();};
  }
  show(rates){
    this.rates=rates;
    for(const input of this.root.querySelectorAll('input')){const [group,axis]=input.dataset.rateField.split('.');input.value=rates.values[group][axis];}
    this.motorBrake.checked=!!rates.values.motorBrake;
    this.minutes.value=timerLimits.first/60;this.showTimer();
    this.high=null;
  }
  showTimer(){
    const length=this.rates.values.timer;
    this.timer.checked=!!length;this.timerBox.hidden=!length;
    if(length)this.minutes.value=length/60;
  }
  update(flight,angles,high){
    const write=(node,text)=>{if(node.textContent!==text)node.textContent=text;};
    for(const [k] of rows){
      const max=flight.p.control_dynamics.max_throw_deg[rateAxes[k]]*this.rates.values[high?'high':'low'][k]/100;
      write(this.root.querySelector('[data-rate-angle='+k+']'),Math.abs(angles[k]*180/Math.PI).toFixed(1)+'° / '+max.toFixed(1)+'°');
    }
    if(this.high!==high){this.high=high;write(this.root.querySelector('#rate-note'),'현재 '+(high?'HIGH':'LOW')+' 레이트 (R 키나 레이트 스위치). 엑스포가 클수록 가운데가 부드러워집니다.');}
  }
}
