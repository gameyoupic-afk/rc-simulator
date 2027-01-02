import {preferences} from './cloud/Preferences.js';
import {toDefault} from './SettingsReset.js';
const el=id=>document.getElementById(id);
const all=selector=>document.querySelectorAll(selector);
function read(key){
  try{return JSON.parse(preferences.getItem(key));}catch{return null;}
}
function save(key,value){
  try{preferences.setItem(key,JSON.stringify(value));}catch{}
}

const badges=[
  ['첫 이륙','지면에서 2 m 이상 상승'],
  ['고도 30','활주로 기준 고도 30 m 도달'],
  ['장거리','한 번의 비행에서 500 m 이동'],
  ['착륙','기체 파손 없이 착륙']
];

class Log {
  constructor(){
    this.load();
  }
  load(){
    this.mask=(read('sagot.badges')|0)&15;
    this.reset();
    this.display();
  }
  reset(){this.seconds=this.peak=this.distance=0;}
  update(f,dt){
    if(f.crashed)return;
    let mask=this.mask;
    if(!f.grounded){
      this.seconds+=dt;
      this.distance+=f.velocity.length()*dt;
      this.peak=Math.max(this.peak,f.config?f.position.y-f.startHeight:f.position.y-f.gearHeight-.135);
      if(f.agl>=2)mask|=1;
      if(this.peak>=30)mask|=2;
      if(this.distance>=500)mask|=4;
    }else if(f.time<f.landedUntil)mask|=8;
    if(mask!==this.mask){
      this.mask=mask;
      save('sagot.badges',mask);
    }
  }
  display(){
    const earned=i=>this.mask&(1<<i);
    el('badge-count').textContent=badges.filter((_,i)=>earned(i)).length+' / 4';
    for(const node of all('.badges'))node.innerHTML=badges.map(([name],i)=>
      '<div class="'+(earned(i)?'won':'')+'"><b>'+(earned(i)?'✓':'0'+(i+1))+'</b>'+name+'</div>').join('');
    el('milestones').innerHTML=badges.map(([name,desc],i)=>
      '<div><b>'+name+'</b>'+desc+'<span>'+(earned(i)?'획득':'미획득')+'</span></div>').join('');
    el('airtime').textContent=[this.seconds/60,this.seconds%60].map(v=>String(Math.floor(v)).padStart(2,'0')).join(':');
    el('peak').textContent=this.peak.toFixed(1)+' m';
    el('distance').textContent=Math.round(this.distance)+' m';
    el('compact-log').textContent=['airtime','peak','distance'].map(id=>el(id).parentElement.textContent).join('　·　');
  }
}

export class FlightDeck {
  constructor(hud,reset,markPaused){
    this.log=new Log();
    this.home=true;
    const panel=hud.panel;
    let prefs;
    const store=()=>save('sagot.deck',prefs);
    const take=()=>{
      const saved=read('sagot.deck');
      prefs=saved&&typeof saved==='object'?saved:{};
      // Older versions stored the chase view even when it was never chosen.
      // Move those profiles to the pilot view once; later choices are kept.
      if(!prefs.pilotDefault){prefs.pilotDefault=true;prefs.camera=1;}
      // High used to be preset, so it says nothing about the computer. Other levels
      // were picked by hand and stay.
      if(!prefs.autoDefault){prefs.autoDefault=true;if(prefs.quality==='High')prefs.quality='Auto';}
    };
    take();
    const choose=n=>{
      prefs.camera=n;
      for(const b of all('[data-camera]'))b.setAttribute('aria-pressed',+b.dataset.camera===n);
      store();
    };
    for(const b of all('[data-camera]'))b.onclick=()=>choose(+b.dataset.camera);
    const restoreCamera=()=>choose([1,2,3,4].includes(prefs.camera)?prefs.camera:1),restores=[];
    restoreCamera();
    for(const id of ['time','weather','quality','adaptive','metrics','brightness','dof']){
      const input=el(id),property=input.type==='checkbox'?'checked':'value';
      const pick=document.querySelector('[data-pick="'+id+'"]');
      if(pick){
        pick.innerHTML=input.innerHTML;
        pick.onchange=()=>{input.value=pick.value;input.dispatchEvent(new Event('change'));};
      }
      const sync=()=>{
        prefs[id]=input[property];
        if(pick)pick.value=input.value;
        if(id==='brightness')el('exposure').textContent=input.value+'%';
        store();
      };
      input.addEventListener(id==='brightness'?'input':'change',sync);
      const restore=()=>{
        if(typeof prefs[id]!==typeof input[property]||
            input.options&&![...input.options].some(o=>o.value===prefs[id]))return false;
        input[property]=prefs[id];
        input.onchange?.();
        return true;
      };
      restore();
      sync();
      restores.push(()=>{if(!restore()){toDefault(input);input.onchange?.();}sync();});
    }
    // Takes over the settings of another pilot.
    this.load=()=>{take();restoreCamera();for(const restore of restores)restore();this.log.load();};
    el('map-link').setAttribute('aria-controls','terrain');
    const full=el('fullscreen');
    full.hidden=!document.fullscreenEnabled;
    full.onclick=async()=>{
      try{
        if(document.fullscreenElement)await document.exitFullscreen();
        else await document.documentElement.requestFullscreen();
      }catch{full.hidden=true;}
    };
    for(const b of all('[data-level]'))b.onclick=()=>{
      if(!el('audio-enable').checked)el('audio-enable').click();
      b.dataset.level.split(',').forEach((value,i)=>{
        const input=el(i?'audio-nature':'audio-engine');
        input.value=value;input.oninput();
      });
    };
    const showRadio=active=>{
      panel.classList.toggle('tx-open',active);
      hud.radio.setPreview(active?el('tx-model'):null);
      if(!active){hud.tx.cancelCalibration();hud.locator.pause();}
    };
    const tab=name=>{
      showRadio(name==='controls');
      for(const node of all('[data-page]'))node.hidden=node.id!==name;
      for(const b of all('[data-tab]'))b.setAttribute('aria-pressed',b.dataset.tab===name);
      el('options').scrollTop=0;
    };
    const open=name=>{
      hud.clearInput();
      this.log.display();
      this.snapshot=true;
      el('wind-menu').append(el('wind-panel'));
      el('title').textContent=this.home?'비행 준비':this.watching?'관전 중':'비행 일시정지';
      el('back-home').hidden=this.home;el('new-flight').hidden=this.home||this.watching;
      el('continue').textContent=this.home?'메인메뉴로':this.watching?'계속 구경　→':'비행 계속　→';
      markPaused(!this.home&&!this.watching);
      tab(name);
      panel.showModal();
      el('close').focus({preventScroll:true});
    };
    const close=()=>{
      showRadio(false);
      panel.close();
      el('wind-home').append(el('wind-panel'));
      hud.clearInput();
      markPaused(false);
    };
    this.close=()=>{if(panel.open)close();};
    const startOver=()=>{
      close();
      reset();
      this.log.reset();
    };
    el('main-menu').onclick=el('back-home').onclick=()=>{
      hud.replay?.close();
      this.onHome?.();
      this.watching=false;el('hud').classList.remove('watching');el('watch-bar').hidden=true;
      startOver();
      this.home=true;
      el('hud').hidden=true;
      el('briefing').hidden=false;
    };
    // Past the briefing without an aircraft.
    this.watch=()=>{
      hud.tx.reset();
      this.home=false;this.watching=true;
      el('briefing').hidden=true;
      el('hud').hidden=el('watch-bar').hidden=false;
      el('hud').classList.add('watching');
      document.activeElement?.blur();
    };
    el('launch').onclick=()=>{
      hud.tx.reset();
      hud.onLaunch?.();
      this.home=false;
      el('briefing').hidden=true;
      el('hud').hidden=false;
      document.querySelector('[data-view="'+prefs.camera+'"]').click();
    };
    el('help').onclick=()=>open('guide');
    el('setup').onclick=el('pause').onclick=()=>open('environment');
    el('reset').onclick=el('new-flight').onclick=startOver;
    el('close').onclick=el('continue').onclick=close;
    panel.oncancel=e=>{e.preventDefault();close();};
    for(const b of all('[data-menu]'))b.onclick=()=>open(b.dataset.menu);
    for(const b of all('[data-tab]'))b.onclick=()=>tab(b.dataset.tab);
    window.addEventListener('keydown',e=>{
      if(el('cloud-dialog').open)return;
      if(e.repeat||e.ctrlKey||e.metaKey||e.altKey||!el('load').hidden)return;
      if(panel.open){
        if(e.code==='KeyP'&&!this.home)close();
        if(e.code==='Space'&&!this.home&&!this.watching&&e.target===el('close')){e.preventDefault();startOver();}
        return;
      }
      if(this.home){
        if(e.target.closest?.('input,select,button'))return;
        if(e.code==='Enter')el('launch').click();
        if(e.code==='KeyO')el('watch').click();
        if(e.code==='KeyH')open('guide');
        if(e.code==='Escape')open('environment');
        return;
      }
      if(this.watching&&!['Escape','KeyP','KeyF','KeyH','KeyM'].includes(e.code))return;
      if(e.code==='KeyT'){hud.radio.toggle();return;}
      const action={Escape:'pause',KeyP:'pause',Space:'reset',KeyF:'metrics',KeyH:'help',KeyM:'sound'}[e.code];
      if(action){e.preventDefault();el(action).click();}
      if(/^Digit[1-4]$/.test(e.code))document.querySelector('[data-view="'+e.code.at(-1)+'"]').click();
    });
    document.addEventListener('visibilitychange',()=>{
      if(document.hidden&&!this.home&&!this.watching&&!panel.open&&!hud.replay?.active)open('environment');
    });
  }

  capture(canvas){
    if(!this.snapshot)return;
    this.snapshot=false;
    const photo=document.createElement('canvas');
    photo.width=660;
    photo.height=Math.round(photo.width*canvas.height/canvas.width);
    photo.getContext('2d').drawImage(canvas,0,0,photo.width,photo.height);
    el('still').src=photo.toDataURL('image/jpeg',.9);
  }
}
