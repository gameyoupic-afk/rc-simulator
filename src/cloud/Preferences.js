import {levelNames} from '../core/Quality.js';
import {validPlaces,validSwitches} from '../input/InputPlaces.js';

// Only game settings are eligible for a snapshot. Auth state and unrelated
// storage on the same GitHub Pages origin must never be included.
import {validRateStore} from '../input/RateRules.js';
const txPrefix='sagot.tx.v1.';
const placesPrefix='sagot.tx.places.v1.';
const switchesPrefix='sagot.tx.switches.v1.';
// The same two for one aircraft: prefix + aircraft id + '/' + device.
const craftPrefix='sagot.tx.craft.v1.',craftSwitchesPrefix='sagot.tx.craftswitches.v1.';
const prefixes=[txPrefix,placesPrefix,switchesPrefix,craftPrefix,craftSwitchesPrefix];
const axes=['roll','pitch','yaw','throttle'];
const bounded=(x,min,max)=>Number.isFinite(x)&&x>=min&&x<=max;
const object=x=>x&&typeof x==='object'&&!Array.isArray(x);
const bool=x=>typeof x==='boolean';
const mode=x=>x===1||x===2;
function transmitter(s){
  if(!object(s)||!mode(s.mode)||!bounded(s.rate,10,100)||!bounded(s.expo,0,90)
    ||![s.axis,s.trim,s.reverse,s.calibration].every(object))return false;
  if(new Set(axes.map(k=>s.axis[k])).size!==4)return false;
  if(!axes.every(k=>Number.isInteger(s.axis[k])&&bounded(s.axis[k],0,63)
    &&bounded(s.trim[k],-20,20)&&(s.reverse[k]===undefined||bool(s.reverse[k]))))return false;
  return Object.entries(s.calibration).every(([k,r])=>/^\d{1,2}$/.test(k)&&object(r)
    &&bounded(r.min,-1,1)&&bounded(r.max,-1,1)&&r.max-r.min>.45
    &&Number.isFinite(r.center)&&r.center>r.min&&r.center<r.max);
}
const rules={
  'sagot.stickMode':mode,
  'sagot.rates.v1':validRateStore,
  'sagot.badges':x=>Number.isInteger(x)&&bounded(x,0,15),
  'sagot-audio-v1':s=>object(s)&&bool(s.enabled)&&bounded(s.engine,0,1)&&bounded(s.nature,0,1)&&(s.voice===undefined||bounded(s.voice,0,1)),
  // Older saves reach 12 m/s. Rejecting one would discard the whole profile,
  // so they stay readable and WindControl lowers them to the 10 m/s limit.
  'sagot.wind':s=>object(s)&&bounded(s.speed,0,12)&&[0,45,47,90,135,180,225,270,315].includes(s.from)
    &&['steady','gust','random'].includes(s.pattern),
  'sagot.radio.display.v1':s=>object(s)&&['tx16s-mkii','t18sz'].includes(s.model)&&['right','left','off'].includes(s.side)
    &&['small','medium','large'].includes(s.size),
  'sagot.deck':s=>object(s)&&[1,2,3,4].includes(s.camera)&&['clear','cloudy','mist'].includes(s.weather)
    &&(s.time==='live'||/^(5|6|7|8|9|1\d|20|22)$/.test(s.time))&&['Auto',...levelNames].includes(s.quality)
    &&[s.adaptive,s.dof,s.metrics].every(bool)&&typeof s.brightness==='string'&&bounded(+s.brightness,60,140)
};
function valid(key,value){
  if(Object.hasOwn(rules,key))return rules[key](value);
  if(key.startsWith(placesPrefix))return key.length<=300&&validPlaces(value);
  if(key.startsWith(switchesPrefix))return key.length<=300&&validSwitches(value);
  if(key.startsWith(craftSwitchesPrefix))return key.length<=300&&validSwitches(value);
  return (key.startsWith(txPrefix)||key.startsWith(craftPrefix))&&key.length<=300&&transmitter(value);
}
export function readSnapshot(snapshot){
  if(snapshot?.version!==1||!object(snapshot.values))throw Error('unknown snapshot');
  const values=new Map();
  for(const [key,value] of Object.entries(snapshot.values)){
    if(!valid(key,value))throw Error('invalid setting');
    values.set(key,JSON.stringify(value));
  }
  return values;
}

export class Preferences {
  getItem(key){
    if(this.values)return this.values.get(key)??null;
    return localStorage.getItem(key);
  }
  keys(prefix){
    const all=this.values?[...this.values.keys()]:Array.from({length:localStorage.length},(_,i)=>localStorage.key(i));
    return all.filter(key=>key.startsWith(prefix));
  }
  setItem(key,raw){
    if(!this.values){localStorage.setItem(key,raw);return;}
    if(this.values.get(key)===raw)return;
    this.values.set(key,raw);
    this.onChange?.();
  }
  connect(snapshot,guestStorage){
    if(snapshot){this.values=readSnapshot(snapshot);return;}
    // A new account can explicitly seed its first save from the guest profile.
    this.values=new Map();
    if(!guestStorage)return;
    for(let i=0;i<guestStorage.length;i++){
      const key=guestStorage.key(i);
      if(!Object.hasOwn(rules,key)&&!prefixes.some(p=>key?.startsWith(p)))continue;
      try{
        const raw=guestStorage.getItem(key);
        if(valid(key,JSON.parse(raw)))this.values.set(key,raw);
      }catch{ /* Ignore damaged guest records. */ }
    }
  }
  // Back to the guest profile of this browser.
  disconnect(){this.values=null;this.onChange=null;}
  // Equal for equal settings, whatever order they were stored in.
  fingerprint(){return JSON.stringify([...this.values].sort(([a],[b])=>a<b?-1:1));}
  snapshot(){
    const entries=[];
    for(const [key,raw] of this.values){
      const value=JSON.parse(raw);
      if(!valid(key,value))throw Error('invalid setting');
      entries.push([key,value]);
    }
    return {version:1,values:Object.fromEntries(entries)};
  }
}
export const preferences=new Preferences();
