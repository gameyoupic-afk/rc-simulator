import {preferences} from '../cloud/Preferences.js';
import {functions,parseAssignment,usualStages,validSwitches} from './InputPlaces.js';

const storagePrefix='sagot.tx.switches.v1.',craftPrefix='sagot.tx.craftswitches.v1.';
// Keys and assignable Web Gamepad buttons. Rising edges avoid toggle repeats.
// Axis-switch inputs can be assigned in UI as well (3-position flap/gyro).
export class AircraftSwitches {
  constructor(tx,enabled,target=window){
    this.tx=tx;this.enabled=enabled;
    this.config=null;this.mapping={gear:'',flap:'',gyro:'',rate:'',brake:'',reverse:''};this.modes={};this.brakeKey=false;this.previous={};
    target.addEventListener('keydown',e=>{
      if(e.repeat||e.ctrlKey||e.altKey||e.metaKey||!this.enabled()||
        e.target?.closest?.('input,select,textarea'))return;
      const key={KeyG:'gear',KeyL:'flap',KeyY:'gyro',KeyR:'rate',KeyN:'reverse',F1:'debug'}[e.code];
      if(key){e.preventDefault();this.toggle(key);}
      if(e.code==='KeyB'){e.preventDefault();this.brakeKey=true;}
    });
    // Brakes act only while held; never leave them on after losing focus.
    target.addEventListener('keyup',e=>{if(e.code==='KeyB')this.brakeKey=false;});
    target.addEventListener('blur',()=>{this.brakeKey=false;});
  }
  reset(config){
    this.config=config;this.gearDown=true;this.flap=0;this.gyro=config?.default_tx_profile.gyro_default_mode??0;
    this.highRate=false;this.reverse=false;this.debug=false;this.brakeKey=false;this.previous={};this.trial=null;
  }
  // Assignments belong to one aircraft on one USB device and survive a reload.
  // Without its own, an aircraft starts from those once shared by all of them.
  load(pad){
    const {aircraft,base}=this.tx,shared=storagePrefix+pad?.id,key=aircraft?craftPrefix+aircraft+'/'+pad?.id:shared;
    if(!pad?.id||key===this.store)return;
    this.store=key;this.previous={};
    for(const key of Object.keys(this.mapping))this.mapping[key]='';
    this.modes={};
    try{
      const saved=JSON.parse(preferences.getItem(key)??(base&&preferences.getItem(craftPrefix+base+'/'+pad.id))??preferences.getItem(shared));
      if(!validSwitches(saved))return;
      for(const key of Object.keys(functions)){
        if(!saved[key])continue;
        const {input,latched,stages}=parseAssignment(saved[key]),[kind,id]=input.split(':'),index=Number(id);
        const usable=kind==='button'?index<pad.buttons.length
          :index<pad.axes.length&&!Object.values(this.tx.settings.axis).includes(index);
        // Older versions allowed one switch on two functions; the first keeps it.
        if(!usable||this.owner(input,key))continue;
        this.mapping[key]=input;this.modes[key]={latched,stages};
      }
    }catch{ /* Switches can be assigned again. */ }
  }
  save(){
    if(!this.store)return;
    const assigned={};
    for(const [key,map] of Object.entries(this.mapping))if(map){
      const {latched,stages}=this.modes[key]??{};
      assigned[key]=map+(latched&&map.startsWith('button')?',on':'')+(stages&&stages.join('')!=='012'?',s'+stages.join(''):'');
    }
    try{preferences.setItem(this.store,JSON.stringify(assigned));}catch{ /* Session only. */ }
  }
  // Another function that already works with this switch, also when the radio
  // sends the same physical switch as two inputs.
  owner(input,except){
    const place=this.tx.placeName?.(input);
    return Object.keys(this.mapping).find(key=>key!==except&&this.mapping[key]&&
      (this.mapping[key]===input||place&&this.tx.placeName(this.mapping[key])===place));
  }
  ownerOf(place,except,names){
    return Object.keys(this.mapping).find(key=>key!==except&&this.mapping[key]&&names[this.mapping[key]]===place);
  }
  // Refuses a switch that is in use and returns the function using it.
  assign(key,input,mode={}){
    const owner=input&&this.owner(input,key);
    if(owner)return owner;
    this.mapping[key]=input;this.modes[key]={latched:input.startsWith('axis'),stages:usualStages[key],...mode};
    delete this.previous[key];
    this.save();
    return null;
  }
  // Sets a switch free while its function waits for another one. Returns what is
  // needed to put it back.
  release(key){
    const old={input:this.mapping[key],mode:this.modes[key]};
    this.mapping[key]='';delete this.previous[key];
    this.save();
    return old;
  }
  // Two switches had each other's name. Whatever was set to one of them moves to
  // the other, for every aircraft on this device, so the chosen names stay.
  exchange(a,b){
    const device=this.tx.currentPad()?.id,best=list=>list.find(i=>i.startsWith('axis'))??list[0];
    if(!device||!a.length||!b.length)return;
    const other=input=>a.includes(input)?best(b):b.includes(input)?best(a):null;
    for(const store of [storagePrefix+device,...preferences.keys(craftPrefix).filter(k=>k.endsWith('/'+device))]){
      try{
        const saved=JSON.parse(preferences.getItem(store));
        if(!validSwitches(saved))continue;
        for(const [key,value] of Object.entries(saved)){
          const {input,latched}=parseAssignment(value),to=other(input);
          if(!to)continue;
          const stages=value.match(/,s[0-2]{3}$/)?.[0]??'';
          saved[key]=to+(latched&&to.startsWith('button')?',on':'')+stages;
        }
        preferences.setItem(store,JSON.stringify(saved));
      }catch{ /* Session only. */ }
    }
    for(const key of Object.keys(this.mapping)){
      const to=other(this.mapping[key]);
      if(to){this.mapping[key]=to;if(to.startsWith('axis'))this.modes[key].latched=true;}
    }
    this.previous={};
  }
  clear(){
    for(const key of Object.keys(this.mapping))this.mapping[key]='';
    this.modes={};this.previous={};
    this.save();
  }
  // Changes how a switch acts without connecting it again.
  tune(key,change){
    Object.assign(this.modes[key],change);
    delete this.previous[key];
    this.save();
  }
  toggle(key){
    if(key==='gear'&&this.config?.aircraft_physics.ground_and_damage.retractable)this.gearDown=!this.gearDown;
    if(key==='flap'&&this.config?.aircraft_physics.control_dynamics.max_throw_deg.flap_landing>0)this.flap=(this.flap+1)%3;
    if(key==='gyro')this.gyro=(this.gyro+1)%3;
    if(key==='rate')this.highRate=!this.highRate;
    if(key==='reverse')this.reverse=!this.reverse;
    if(key==='debug')this.debug=!this.debug;
  }
  read(cmd){
    if(!this.config)return cmd;
    const pad=this.tx.currentPad();let brake=this.brakeKey?1:0;
    this.load(pad);
    if(pad)for(const [key,map] of Object.entries(this.mapping)){
      if(!map)continue;
      const [kind,id]=map.split(':'),index=Number(id),{latched,stages=[0,1,2]}=this.modes[key]??{};
      if(key==='brake'){
        // A dial brakes smoothly through the same three points.
        const value=kind==='button'?2*(pad.buttons[index]?.value??0):(pad.axes[index]??-1)+1;
        const at=Math.min(2,Math.max(0,value)),low=Math.min(1,Math.floor(at));
        brake=Math.max(brake,(stages[low]+(stages[low+1]-stages[low])*(at-low))/2);
        continue;
      }
      if(kind==='button'&&!latched){
        const pressed=!!pad.buttons[index]?.pressed;
        // The first reading is the resting position, not a press.
        if(pressed&&this.previous[key]===false)this.toggle(key);
        this.previous[key]=pressed;
        continue;
      }
      const raw=kind==='button'?(pad.buttons[index]?.pressed?1:-1):pad.axes[index];
      if(!Number.isFinite(raw))continue;
      const stage=stages[raw<-.45?0:raw>.45?2:1];
      if(key==='reverse'){
        // Never starts reversed: the switch has to be off once.
        if(stage===0)this.previous[key]=0;
        if(stage!==1&&this.previous[key]===0)this.reverse=stage===2;
        continue;
      }
      if(key==='gear'||key==='rate'){
        // Stage 1 keeps the last choice. The gear always starts down, wherever
        // its lever stands, and answers once the lever is moved.
        const last=this.previous[key];
        this.previous[key]=stage;
        if(stage===1)continue;
        if(key==='rate')this.highRate=stage===2;
        else if(last!==undefined&&last!==stage)this.gearDown=stage===0;
      }else this[key]=stage;
    }
    if(!this.config.aircraft_physics.ground_and_damage.retractable)this.gearDown=true;
    if(!this.config.aircraft_physics.control_dynamics.max_throw_deg.flap_landing)this.flap=0;
    return this.apply({...cmd,brake});
  }
  // Reads the switches for the settings tab on a copy of their state, so that a
  // paused flight stays as it was. Ends with `trial=null`.
  preview(cmd){
    const take=()=>({gearDown:this.gearDown,flap:this.flap,gyro:this.gyro,highRate:this.highRate,reverse:this.reverse,previous:{...this.previous}});
    const flight=take();
    Object.assign(this,this.trial??flight);
    const result=this.read(cmd);
    this.trial=take();
    Object.assign(this,flight);
    return result;
  }
  // Current switch positions without reading the transmitter.
  apply(cmd){
    return {...cmd,gearDown:this.gearDown,flap:this.flap,gyro:this.gyro,highRate:this.highRate,brake:cmd.brake??0,
      // Like the throttle, held back until the stick has been at the bottom.
      reverse:!!this.reverse&&!(this.tx.device&&this.tx.armed===false)};
  }
}
