// Keys and assignable Web Gamepad buttons. Rising edges avoid toggle repeats.
// Axis-switch inputs can be assigned in UI as well (3-position flap/gyro).
export class AircraftSwitches {
  constructor(tx,enabled,target=window){
    this.tx=tx;this.enabled=enabled;
    this.config=null;this.mapping={gear:'',flap:'',gyro:'',rate:''};this.previous={};
    target.addEventListener('keydown',e=>{
      if(e.repeat||e.ctrlKey||e.altKey||e.metaKey||!this.enabled()||
        e.target?.closest?.('input,select,textarea'))return;
      const key={KeyG:'gear',KeyL:'flap',KeyY:'gyro',KeyR:'rate',F1:'debug'}[e.code];
      if(key){e.preventDefault();this.toggle(key);}
    });
  }
  reset(config){
    this.config=config;this.gearDown=true;this.flap=0;this.gyro=config?.default_tx_profile.gyro_default_mode??0;
    this.highRate=false;this.debug=false;this.previous={};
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
    const pad=this.tx.currentPad();
    if(pad)for(const [key,map] of Object.entries(this.mapping)){
      if(!map)continue;
      const [kind,id]=map.split(':'),index=Number(id);
      if(kind==='button'){
        const pressed=!!pad.buttons[index]?.pressed;
        if(pressed&&!this.previous[key])this.toggle(key);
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
    return {...cmd,gearDown:this.gearDown,flap:this.flap,gyro:this.gyro,highRate:this.highRate};
  }
  mount(root){
    for(const key of ['gear','flap','gyro','rate']){
      const select=root.querySelector('[data-aircraft-switch="'+key+'"]');
      select.onchange=()=>{this.mapping[key]=select.value;this.previous[key]=false;};
    }
    this.refresh(root);
  }
  refresh(root){
    const pad=this.tx.currentPad();
    for(const key of Object.keys(this.mapping)){
      const select=root.querySelector('[data-aircraft-switch="'+key+'"]');
      const options=[['','미지정']];
      if(pad){
        for(let i=0;i<pad.buttons.length;i++)options.push(['button:'+i,'버튼 '+(i+1)]);
        for(let i=0;i<pad.axes.length;i++)if(!Object.values(this.tx.settings.axis).includes(i))
          options.push(['axis:'+i,'축 / 스위치 '+(i+1)]);
      }
      const signature=options.map(x=>x[0]).join(',');
      if(select.dataset.signature===signature)continue;
      select.replaceChildren(...options.map(([value,name])=>new Option(name,value)));
      select.dataset.signature=signature;
      if(options.some(x=>x[0]===this.mapping[key]))select.value=this.mapping[key];
      else this.mapping[key]='';
    }
  }
}
