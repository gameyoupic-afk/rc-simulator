import {preferences} from '../cloud/Preferences.js';
import {clamp,limits,rateAxes,validRates,validRateStore} from './RateRules.js';

// Expo and dual rates of each aircraft, exactly as the flight controls use them.
// Stored as percent per axis; the aircraft file supplies the defaults.
export const ratesKey='sagot.rates.v1';
export function defaultRates(config){
  const t=config.default_tx_profile,percent=from=>Object.fromEntries(Object.entries(rateAxes).map(([k,name])=>[k,Math.round(from[name]*1000)/10]));
  return {expo:percent(t.expo),low:percent(t.dual_rate_low),high:percent(t.dual_rate_high)};
}
// Share of full throw that a stick position asks for.
export function shape(x,expo,rate){x=clamp(x,-1,1);return (x*(1-expo/100)+x**3*expo/100)*rate/100;}

export class RateSettings {
  constructor(config){
    this.config=config;this.defaults=defaultRates(config);
    let saved;try{saved=JSON.parse(preferences.getItem(ratesKey))?.[config.aircraft_id];}catch{ /* defaults */ }
    this.values=validRates(saved)?structuredClone(saved):structuredClone(this.defaults);
  }
  get changed(){return JSON.stringify(this.values)!==JSON.stringify(this.defaults);}
  set(group,axis,value){
    const [lo,hi]=limits[group];
    if(Number.isFinite(value))this.values[group][axis]=clamp(Math.round(value*10)/10,lo,hi);
    this.save();return this.values[group][axis];
  }
  restore(){this.values=structuredClone(this.defaults);this.save();}
  save(){
    let all={};try{all=JSON.parse(preferences.getItem(ratesKey))??{};}catch{ /* start again */ }
    if(!validRateStore(all))all={};
    if(this.changed)all[this.config.aircraft_id]=this.values;else delete all[this.config.aircraft_id];
    try{preferences.setItem(ratesKey,JSON.stringify(all));}catch{ /* session only */ }
  }
  output(axis,stick,high){return shape(stick,this.values.expo[axis],this.values[high?'high':'low'][axis]);}
  apply(controls){applyRates(controls,this.changed?this.values:null,this.config);}
}
// Unchanged settings keep the aircraft file's own numbers to the last digit.
export function applyRates(controls,values,config){
  if(!values){controls.tx=config.default_tx_profile;return;}
  const fraction=group=>Object.fromEntries(Object.entries(rateAxes).map(([k,name])=>[name,values[group][k]/100]));
  controls.tx={...config.default_tx_profile,expo:fraction('expo'),dual_rate_low:fraction('low'),dual_rate_high:fraction('high')};
}

const rows=[['roll','에일러론'],['pitch','엘리베이터'],['yaw','러더']];
export class RatePanel {
  constructor(root,onChange){
    this.root=root;this.onChange=onChange;
    root.innerHTML='<legend>엑스포 · 타각</legend><div class="rate-grid"><span>채널</span><span>엑스포 %</span><span>타각 LOW %</span><span>타각 HIGH %</span><span>지금 각도</span>'+
      rows.map(([k,name])=>'<b>'+name+'</b>'+['expo','low','high'].map(g=>'<input type="number" step="1" min="'+limits[g][0]+'" max="100" data-rate-field="'+g+'.'+k+'" aria-label="'+name+' '+{expo:'엑스포',low:'LOW 타각',high:'HIGH 타각'}[g]+' %">').join('')+
        '<output data-rate-angle="'+k+'">0.0°</output>').join('')+
      '</div><div class="rate-foot"><small id="rate-note"></small><button type="button" id="rate-defaults">기체 기본값</button></div>';
    for(const input of root.querySelectorAll('input'))input.onchange=()=>{
      const [group,axis]=input.dataset.rateField.split('.');
      input.value=this.rates.set(group,axis,input.value===''?NaN:Number(input.value));this.onChange();
    };
    root.querySelector('button').onclick=()=>{this.rates.restore();this.show(this.rates);this.onChange();};
  }
  show(rates){
    this.rates=rates;
    for(const input of this.root.querySelectorAll('input')){const [group,axis]=input.dataset.rateField.split('.');input.value=rates.values[group][axis];}
    this.high=null;
  }
  update(flight,angles,high){
    const write=(node,text)=>{if(node.textContent!==text)node.textContent=text;};
    for(const [k] of rows){
      const max=flight.p.control_dynamics.max_throw_deg[rateAxes[k]]*this.rates.values[high?'high':'low'][k]/100;
      write(this.root.querySelector('[data-rate-angle='+k+']'),Math.abs(angles[k]*180/Math.PI).toFixed(1)+'° / '+max.toFixed(1)+'°');
    }
    if(this.high!==high){this.high=high;write(this.root.querySelector('#rate-note'),'현재 '+(high?'HIGH':'LOW')+' 레이트 (R 키로 전환). 엑스포가 클수록 가운데에서 타각이 작아지고, 끝까지 밀면 같습니다.');}
  }
}
