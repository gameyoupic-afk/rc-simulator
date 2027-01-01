import {preferences} from '../cloud/Preferences.js';
import {validSwitches} from './InputPlaces.js';

const storagePrefix='sagot.tx.switches.v1.';
// Keys and assignable Web Gamepad buttons. Rising edges avoid toggle repeats.
// Axis-switch inputs can be assigned in UI as well (3-position flap/gyro).
export class AircraftSwitches {
  constructor(tx,enabled,target=window){
    this.tx=tx;this.enabled=enabled;
    this.config=null;this.mapping={gear:'',flap:'',gyro:'',rate:'',brake:''};this.brakeKey=false;this.previous={};
    target.addEventListener('keydown',e=>{
      if(e.repeat||e.ctrlKey||e.altKey||e.metaKey||!this.enabled()||
        e.target?.closest?.('input,select,textarea'))return;
      const key={KeyG:'gear',KeyL:'flap',KeyY:'gyro',KeyR:'rate',F1:'debug'}[e.code];
      if(key){e.preventDefault();this.toggle(key);}
      if(e.code==='KeyB'){e.preventDefault();this.brakeKey=true;}
    });
    // Brakes act only while held; never leave them on after losing focus.
    target.addEventListener('keyup',e=>{if(e.code==='KeyB')this.brakeKey=false;});
    target.addEventListener('blur',()=>{this.brakeKey=false;});
  }
  reset(config){
    this.config=config;this.gearDown=true;this.flap=0;this.gyro=config?.default_tx_profile.gyro_default_mode??0;
    this.highRate=false;this.debug=false;this.brakeKey=false;this.previous={};
  }
  // Assignments belong to one USB device and survive a reload.
  load(pad){
    if(!pad?.id||pad.id===this.device)return;
    this.device=pad.id;this.previous={};
    for(const key of Object.keys(this.mapping))this.mapping[key]='';
    try{
      const saved=JSON.parse(preferences.getItem(storagePrefix+pad.id));
      if(!validSwitches(saved))return;
      for(const [key,map] of Object.entries(saved)){
        const [kind,id]=map.split(':'),index=Number(id);
        const usable=kind==='button'?index<pad.buttons.length
          :index<pad.axes.length&&!Object.values(this.tx.settings.axis).includes(index);
        if(usable)this.mapping[key]=map;
      }
    }catch{ /* Switches can be assigned again. */ }
  }
  save(){
    if(!this.device)return;
    const assigned=Object.fromEntries(Object.entries(this.mapping).filter(([,map])=>map));
    try{preferences.setItem(storagePrefix+this.device,JSON.stringify(assigned));}catch{ /* Session only. */ }
  }
  toggle(key){
    if(key==='gear'&&this.config?.aircraft_physics.ground_and_damage.retractable)this.gearDown=!this.gearDown;
    if(key==='flap'&&this.config?.aircraft_physics.control_dynamics.max_throw_deg.flap_landing>0)this.flap=(this.flap+1)%3;
    if(key==='gyro')this.gyro=(this.gyro+1)%3;
    if(key==='rate')this.highRate=!this.highRate;
    if(key==='debug')this.debug=!this.debug;
  }
  read(cmd){
    if(!this.config)return cmd;
    const pad=this.tx.currentPad();let brake=this.brakeKey?1:0;
    this.load(pad);
    if(pad)for(const [key,map] of Object.entries(this.mapping)){
      if(!map)continue;
      const [kind,id]=map.split(':'),index=Number(id);
      if(key==='brake'){
        const value=kind==='button'?(pad.buttons[index]?.value??0):((pad.axes[index]??-1)+1)/2;
        brake=Math.max(brake,Math.min(1,Math.max(0,value)));
        continue;
      }
      if(kind==='button'){
        const pressed=!!pad.buttons[index]?.pressed;
        // The first reading is the resting position, not a press.
        if(pressed&&this.previous[key]===false)this.toggle(key);
        this.previous[key]=pressed;
      }else if(kind==='axis'&&Number.isFinite(pad.axes[index])){
        const value=pad.axes[index];
        if(key==='gear')this.gearDown=value<0;
        if(key==='rate')this.highRate=value>0;
        if(key==='flap'||key==='gyro')this[key]=value<-.45?0:value>.45?2:1;
      }
    }
    if(!this.config.aircraft_physics.ground_and_damage.retractable)this.gearDown=true;
    if(!this.config.aircraft_physics.control_dynamics.max_throw_deg.flap_landing)this.flap=0;
    return this.apply({...cmd,brake});
  }
  // Current switch positions without reading the transmitter.
  apply(cmd){
    return {...cmd,gearDown:this.gearDown,flap:this.flap,gyro:this.gyro,highRate:this.highRate,brake:cmd.brake??0};
  }
  mount(root){
    for(const key of ['gear','flap','gyro','rate','brake']){
      const select=root.querySelector('[data-aircraft-switch="'+key+'"]');
      select.onchange=()=>{this.mapping[key]=select.value;delete this.previous[key];this.save();};
    }
    this.refresh(root);
  }
  refresh(root){
    const pad=this.tx.currentPad();
    this.load(pad);
    for(const key of Object.keys(this.mapping)){
      const select=root.querySelector('[data-aircraft-switch="'+key+'"]');
      const options=[['','미지정']];
      if(pad){
        for(let i=0;i<pad.buttons.length;i++)options.push(['button:'+i,'버튼 '+(i+1)]);
        for(let i=0;i<pad.axes.length;i++)if(!Object.values(this.tx.settings.axis).includes(i))
          options.push(['axis:'+i,'축 / 스위치 '+(i+1)]);
      }
      for(const option of options){
      const place=option[0]&&this.tx.placeName?.(option[0]);
      if(place)option[1]+=' · '+place;
    }
    const signature=options.join();
      if(select.dataset.signature===signature)continue;
      select.replaceChildren(...options.map(([value,name])=>new Option(name,value)));
      select.dataset.signature=signature;
      if(options.some(x=>x[0]===this.mapping[key]))select.value=this.mapping[key];
      else if(pad)this.mapping[key]='';
    }
  }
}
