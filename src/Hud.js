import {preferences} from './cloud/Preferences.js';
import {FlightDeck} from './FlightDeck.js';
import { RadioMonitor } from './radio/RadioMonitor.js';
import {InputLocator} from './radio/InputLocator.js';
const el=id=>document.getElementById(id);
const icons={
  pause:'M8 5v14M16 5v14',play:'M6 4l13 8-13 8z',
  reset:'M4 4v6h6 M4.3 10A8 8 0 1 1 6 17',
  sound:'M3 9h4l5-4v14l-5-4H3z M16 10l5 5m0-5-5 5',
  on:'M3 9h4l5-4v14l-5-4H3z M16 8q4 4 0 8M19 5q6 7 0 14',
  replay:'M3 5v5h5 M3.6 10A9 9 0 1 1 3 13 M10 8.5l5 3.5-5 3.5z',
  help:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M9.5 9a2.5 2.5 0 1 1 4 2l-1.5 1.5V14m0 3h.01',
  setup:'M4 6h8m4 0h4M4 12h3m4 0h9M4 18h10m4 0h2M12 4v4h4V4zM7 10v4h4v-4zM14 16v4h4v-4z'
};
function icon(id,key=id){
  el(id).innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="'+icons[key]+'"/></svg>';
}
const reasons={boundary:'훈련 구역 이탈',impact:'추락 · 착륙장치 파손',water:'수면 접촉',airframe:'추락 · 기체 파손',obstacle:'장애물 충돌'};
const compass=['북','북동','동','남동','남','남서','서','북서'];

export class Hud {
  constructor({views,tx,audio,reset,quality}) {
    this.tx=tx;
    this.radio=new RadioMonitor(el('radio'),el('radio-options'),tx);
    tx.onPreview=(sticks,cmd)=>this.radio.preview(sticks,cmd);
    this.locator=new InputLocator(this.radio,tx,el('tx-locate'),el('aircraft-switch-map'));
    const modes=el('stick-mode');
    tx.onLayoutChange=()=>{
      el('home-mode').textContent='Mode '+tx.settings.mode;
      el('tx-source').textContent=tx.device?'USB':'키보드';
      this.radio.describe();
      el('tx-left').textContent=tx.settings.mode===1?'엘리베이터':'스로틀';
      el('tx-right').textContent=tx.settings.mode===1?'스로틀':'엘리베이터';
      modes.disabled=!!tx.sweep;
      for(const control of modes.querySelectorAll('input'))control.checked=+control.value===tx.settings.mode;
    };
    tx.onLayoutChange();
    modes.onchange=event=>tx.setMode(+event.target.value);
    this.paused=false;
    this.panel=el('panel');
    const buttons=[...document.querySelectorAll('[data-view]')];
    buttons.forEach(b=>b.onclick=()=>{
      views.set(+b.dataset.view);
      buttons.forEach(v=>v.classList.toggle('active',v===b));
    });
    ['pause','reset','sound','help','setup'].forEach(id=>icon(id));
    icon('replay-open','replay');
    const markPaused=value=>{
      this.paused=value;
      icon('pause',this.paused?'play':'pause');
      el('pause').setAttribute('aria-label',this.paused?'계속':'일시정지');
      this.clearInput();
    };
    const sound=el('sound');
    const key='sagot-audio-v1';
    const {enabled,engine,nature,voice}=audio,usual={enabled,engine,nature,voice};
    const readAudio=()=>{
      Object.assign(audio,usual);
      try{
        const stored=JSON.parse(preferences.getItem(key));
        if(typeof stored?.enabled==='boolean')audio.enabled=stored.enabled;
        for(const id of ['engine','nature','voice']){
          if(Number.isFinite(stored?.[id]))audio[id]=Math.min(1,Math.max(0,stored[id]));
        }
      }catch{}
    };
    readAudio();
    function reflect(){
      icon('sound',audio.enabled?'on':'sound');
      sound.setAttribute('aria-pressed',String(audio.enabled));
      sound.title=audio.enabled?'소리 끄기 (M)':'소리 켜기 (M)';
      el('audio-enable').checked=audio.enabled;
      const {enabled,engine,nature,voice}=audio;
      try{preferences.setItem(key,JSON.stringify({enabled,engine,nature,voice}));}catch{}
    }
    reflect();
    sound.onclick=el('audio-enable').onchange=()=>{
      audio.enabled=!audio.enabled;
      if(audio.enabled)audio.start();
      else audio.mute();
      reflect();
    };
    for(const id of ['engine','nature','voice']){
      const slider=el('audio-'+id);
      slider.value=Math.round(audio[id]*100);
      slider.oninput=()=>{
        el(id+'-level').textContent=slider.value+'%';
        audio[id]=Number(slider.value)/100;
        reflect();
      };
      slider.oninput();
    }
    // Takes over the settings of another pilot, as the constructor does at start.
    this.load=()=>{
      const was=audio.enabled;
      readAudio();
      // The sliders store all levels together, so place every one first.
      for(const id of ['engine','nature','voice']){
        el('audio-'+id).value=Math.round(audio[id]*100);
        el(id+'-level').textContent=el('audio-'+id).value+'%';
      }
      reflect();
      if(audio.enabled!==was){if(audio.enabled)audio.start();else audio.mute();}
      tx.reload();
      this.radio.load();
      this.locator.device=undefined;
      this.deck.load();
    };
    // Start only from browser-recognised gestures. Gamepad axes alone cannot unlock audio.
    const unlock=e=>{
      if(e.target.closest?.('#sound')||e.code==='KeyM'||e.repeat)return;
      if(!audio.ctx||audio.ctx.state==='suspended'||audio.ctx.state==='interrupted')audio.start();
    };
    for(const event of ['pointerdown','pointerup','keydown'])window.addEventListener(event,unlock);
    document.addEventListener('visibilitychange',()=>{if(document.hidden)audio.mute();});
    // Restoring a saved choice passes no event; picking automatic measures afresh.
    el('quality').onchange=event=>quality(el('quality').value,!!event);
    el('metrics').onchange=()=>el('perf').hidden=!el('metrics').checked;
    this.deck=new FlightDeck(this,reset,markPaused);
    this.touchControls();
  }
  get stopped(){return this.deck.home||this.deck.watching||this.panel.open||!!this.replay?.active;}
  clearInput(){
    const keep=this.tx.touch?.throttle??this.tx.throttle;
    this.tx.reset();
    if(!this.tx.device)this.tx.throttle=keep;
    for(const i of document.querySelectorAll('#sticks i')) i.style.transform='';
  }
  touchControls(){
    el('sticks').hidden=!matchMedia('(pointer:coarse)').matches;
    for(const stick of document.querySelectorAll('[data-stick]')){
      const left=stick.dataset.stick==='0';
      function draw(x,y){
        stick.firstChild.style.transform='translate('+x*112+'%,'+y*112+'%)';
      }
      const move=e=>{
        if(!stick.hasPointerCapture(e.pointerId))return;
        const box=stick.getBoundingClientRect();
        const axis=n=>Math.min(1,Math.max(-1,(n/box.width-.5)*2.9));
        const x=axis(e.clientX-box.left),y=axis(e.clientY-box.top);
        draw(x,y);
        const touch=this.tx.touch??={throttle:this.tx.throttle};
        touch[left?'yaw':'roll']=x;
        if(left===(this.tx.settings.mode===2))touch.throttle=(1-y)/2;
        else touch.pitch=y;
      };
      stick.onpointerdown=e=>{stick.setPointerCapture(e.pointerId);move(e);};
      stick.onpointermove=move;
      stick.onlostpointercapture=()=>{
        const t=this.tx.touch;
        if(!t)return;
        t[left?'yaw':'roll']=0;
        if(left===(this.tx.settings.mode===2))draw(0,1-2*t.throttle);
        else {t.pitch=0;draw(0,0);}
        if(!t.throttle&&!t.roll&&!t.pitch&&!t.yaw)this.tx.touch=null;
      };
    }
  }
  showWind(wind){
    const speed=Math.max(0,wind.speedMps+wind.gustMps);
    const from=Math.round(wind.directionDeg)%360;
    el('wind').textContent=speed.toFixed(1);
    el('windDir').textContent=speed?compass[Math.round(from/45)%8]+'풍 '+String(from).padStart(3,'0')+'°':'무풍';
    el('windMode').textContent=speed&&wind.pattern==='random'?'똥바람':'';
    el('condition').classList.toggle('burst',wind.burst);
    el('windIcon').style.transform='rotate('+(wind.directionDeg+180)+'deg) scale('+Math.min(1,.63+speed*.054)+')';
    el('windIcon').style.visibility=speed?'visible':'hidden';
  }
  showAircraft(f,switches,unlimited){
    const p=f.power,gear=f.gearExtension,flaps=f.controlAngles?.flap??0;
    const gyro=(f.p.control_dynamics.gyro_system==='FMS_Reflex_V2'?
      ['OFF','OPTIMIZED','STABILIZED']:['OFF','SPORT','SAFE'])[f.controls.mode],mode=f.controls.high?'HIGH':'LOW';
    el('telemetry-data').textContent='AoA '+(f.alpha*180/Math.PI).toFixed(1)+'° · '+f.gForce.toFixed(1)+' G · '+
      p.voltageV.toFixed(2)+' V / '+p.currentA.toFixed(1)+' A · '+(unlimited?'':Math.round(f.battery*100)+'% · ')+'AGL '+Math.max(0,f.agl).toFixed(1)+' m'+(f.brake>0?' · BRAKE '+Math.round(f.brake*100)+'%':'');
    const labels={gear:'GEAR '+(!f.gear.retractable?'FIXED':gear>.999?'DOWN':gear<.001?'UP':Math.round(gear*100)+'%'),
      flap:'FLAP '+(!f.p.control_dynamics.max_throw_deg.flap_landing?'N/A':(flaps*180/Math.PI).toFixed(1)+'°'),gyro:'GYRO '+gyro,rate:'RATE '+mode,reverse:switches.reverse?'REV 100%':'REV OFF',debug:'공력 F1'};
    for(const b of el('aircraft-switch-toolbar').querySelectorAll('button')){
      const key=b.dataset.aircraftAction;
      b.disabled=key==='gear'&&!f.gear.retractable||key==='flap'&&!f.p.control_dynamics.max_throw_deg.flap_landing;
      b.textContent=labels[key];b.setAttribute('aria-pressed',String({gear:switches.gearDown,flap:!!switches.flap,
        gyro:!!switches.gyro,rate:switches.highRate,reverse:switches.reverse,debug:switches.debug}[key]));
    }
    const strips=el('strip-debug');strips.hidden=!switches.debug;
    if(switches.debug){
      if(strips.children.length!==f.strips.length)strips.replaceChildren(...f.strips.map(()=>document.createElement('i')));
      f.strips.forEach((strip,i)=>{const n=strips.children[i];n.classList.toggle('stalled',strip.stalled);
        n.title='스트립 '+(i+1)+' · AoA '+(strip.aoa*180/Math.PI).toFixed(1)+'° · '+strip.lift.length().toFixed(2)+' N';});
    }
  }
  show(f,cmd,heading,wind,time,stats){
    const txt=(id,v)=>{el(id).textContent=v;};
    txt('speed',Math.round(f.airspeed*3.6));
    txt('height',(f.config?f.position.y-f.startHeight:f.position.y-f.gearHeight-.135).toFixed(1).replace('-0.0','0.0'));
    txt('heading',String(Math.round(heading)%360).padStart(3,'0'));
    txt('rpm',Math.round(f.crashed?0:f.rpm).toLocaleString()+' RPM');
    const amount=Math.round((cmd.reverse?1:cmd.throttle??0)*100)+'%';
    txt('thr',(cmd.reverse?'역추진 ':'출력 ')+amount);
    el('bar').firstChild.style.width=amount;
    txt('battery',(f.config?.aircraft_physics.propulsion.battery_cells_s??4)+'S　'+(stats.unlimited?'무제한':Math.round(f.battery*100)+'%'));
    txt('clock',time);
    txt('perf',stats.fps+' FPS · '+stats.calls+' calls · '+stats.pixels+' · '+stats.qualityLabel+(stats.gpu?' · '+stats.gpu:'')+' · '+this.tx.label);
    const touch=!el('sticks').hidden;
    const retry=touch?'↻ 재시작':'Space 재시작';
    const landed=f.grounded&&f.time<f.landedUntil;
    // Grade and cause first: the pilot learns what the last approach did.
    const report=f.damage?.level?f.damage.describe()+(f.damage.causeText?'　·　'+f.damage.causeText:''):'';
    const msg=f.crashed||report&&!this.paused?(f.crashed&&!f.damage?.destroyed?reasons[f.crashReason]??'비행 종료':report)+'　·　'+retry+(touch?'':'　·　V 다시보기'):
      this.paused?(touch?'일시정지':'일시정지　·　P 계속'):
      landed?'착륙 완료':
      this.tx.device&&!this.tx.armed?this.tx.label:Math.hypot(f.position.x,f.position.z)>690?'훈련 구역 경계 접근':'';
    el('message').classList.toggle('result',f.crashed||landed||!!report&&!this.paused);
    el('message').hidden=!msg||!!this.replay?.active;
    txt('message',msg);
    el('assist').hidden=cmd.throttle>.05||!f.grounded||!!this.tx.device;
  }
}
