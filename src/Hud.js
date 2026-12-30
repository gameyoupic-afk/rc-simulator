import { RadioMonitor } from './radio/RadioMonitor.js';
const el=id=>document.getElementById(id);
const icons={
  pause:'M8 5v14M16 5v14',play:'M6 4l13 8-13 8z',
  reset:'M4 4v6h6 M4.3 10A8 8 0 1 1 6 17',
  sound:'M3 9h4l5-4v14l-5-4H3z M16 10l5 5m0-5-5 5',
  on:'M3 9h4l5-4v14l-5-4H3z M16 8q4 4 0 8M19 5q6 7 0 14',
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
    const modes=el('stick-mode');
    tx.onLayoutChange=()=>{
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
    const pause=()=>{
      this.paused=!this.paused;
      icon('pause',this.paused?'play':'pause');
      el('pause').setAttribute('aria-label',this.paused?'계속':'일시정지');
      this.clearInput();
    };
    el('pause').onclick=pause;
    el('reset').onclick=()=>{if(this.paused)pause();reset();this.clearInput();};
    const sound=el('sound');
    const key='sagot-audio-v1';
    try{
      const stored=JSON.parse(localStorage.getItem(key));
      if(typeof stored?.enabled==='boolean')audio.enabled=stored.enabled;
      for(const id of ['engine','nature']){
        if(Number.isFinite(stored?.[id]))audio[id]=Math.min(1,Math.max(0,stored[id]));
      }
    }catch{}
    function reflect(){
      icon('sound',audio.enabled?'on':'sound');
      sound.setAttribute('aria-pressed',String(audio.enabled));
      sound.title=audio.enabled?'소리 끄기 (M)':'소리 켜기 (M)';
      el('audio-enable').checked=audio.enabled;
      const {enabled,engine,nature}=audio;
      try{localStorage.setItem(key,JSON.stringify({enabled,engine,nature}));}catch{}
    }
    reflect();
    sound.onclick=el('audio-enable').onchange=()=>{
      audio.enabled=!audio.enabled;
      if(audio.enabled)audio.start();
      else audio.mute();
      reflect();
    };
    for(const id of ['engine','nature']){
      const slider=el('audio-'+id);
      slider.value=Math.round(audio[id]*100);
      slider.oninput=()=>{
        el(id+'-level').textContent=slider.value+'%';
        audio[id]=Number(slider.value)/100;
        reflect();
      };
      slider.oninput();
    }
    // Start only from browser-recognised gestures. Gamepad axes alone cannot unlock audio.
    const unlock=e=>{
      if(e.target.closest?.('#sound')||e.code==='KeyM'||e.repeat)return;
      if(!audio.ctx||audio.ctx.state==='suspended'||audio.ctx.state==='interrupted')audio.start();
    };
    for(const event of ['pointerdown','pointerup','keydown'])window.addEventListener(event,unlock);
    document.addEventListener('visibilitychange',()=>{if(document.hidden)audio.mute();});
    el('quality').onchange=()=>quality(el('quality').value);
    el('metrics').onchange=()=>el('perf').hidden=!el('metrics').checked;
    for(const id of ['help','setup']) el(id).onclick=()=>{
      el('title').textContent=id==='help'?'조작법':'비행 설정';
      el('guide').hidden=id!=='help';
      el('options').hidden=id!=='setup';
      this.panel.showModal();
    };
    el('close').onclick=()=>this.panel.close();
    this.panel.onclose=()=>this.clearInput();
    this.panel.onclick=e=>{
      const rect=this.panel.getBoundingClientRect();
      if(e.target!==this.panel)return;
      if(e.clientX<rect.left||e.clientX>rect.right||e.clientY<rect.top||e.clientY>rect.bottom)this.panel.close();
    };
    window.addEventListener('keydown',e=>{
      if(e.repeat||e.ctrlKey||e.metaKey||e.altKey||this.panel.open)return;
      if(e.code==='KeyT'){this.radio.toggle();return;}
      const action={KeyP:'pause',Space:'reset',KeyF:'metrics',KeyH:'help',KeyM:'sound'}[e.code];
      if(action){e.preventDefault();el(action).click();}
      if(/^Digit[1-4]$/.test(e.code))buttons[+e.code.at(-1)-1].click();
    });
    document.addEventListener('visibilitychange',()=>{
      if(document.hidden&&!this.paused&&!this.panel.open)pause();
    });
    this.touchControls();
  }
  get stopped(){return this.paused||this.panel.open;}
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
  show(f,cmd,heading,wind,time,stats){
    const txt=(id,v)=>{el(id).textContent=v;};
    txt('speed',Math.round(f.airspeed*3.6));
    txt('height',(f.position.y-f.gearHeight-.135).toFixed(1).replace('-0.0','0.0'));
    txt('heading',String(Math.round(heading)%360).padStart(3,'0'));
    txt('rpm',Math.round(f.crashed?0:f.rpm).toLocaleString()+' RPM');
    const amount=Math.round(cmd.throttle*100)+'%';
    txt('thr','출력 '+amount);
    el('bar').firstChild.style.width=amount;
    txt('battery','4S　'+Math.round(f.battery*100)+'%');
    txt('clock',time);
    txt('wind',Math.max(0,wind.speedMps+wind.gustMps).toFixed(1));
    txt('windDir',compass[Math.round(wind.directionDeg/45)%8]+' '+Math.round(wind.directionDeg)+'°');
    el('windIcon').style.transform='rotate('+(wind.directionDeg+90)+'deg)';
    txt('perf',stats.fps+' FPS · '+stats.calls+' calls · '+stats.pixels+' · '+this.tx.label);
    const touch=!el('sticks').hidden;
    const retry=touch?'↻ 재시작':'Space 재시작';
    const landed=f.grounded&&f.time<f.landedUntil;
    const msg=f.crashed?(reasons[f.crashReason]??'비행 종료')+'　·　'+retry:
      this.paused?(touch?'일시정지':'일시정지　·　P 계속'):
      landed?'착륙 완료':
      this.tx.device&&!this.tx.armed?this.tx.label:Math.hypot(f.position.x,f.position.z)>690?'훈련 구역 경계 접근':'';
    el('message').classList.toggle('result',f.crashed||landed);
    el('message').hidden=!msg;
    txt('message',msg);
    el('assist').hidden=cmd.throttle>.05||!f.grounded||!!this.tx.device;
  }
}
