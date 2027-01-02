import {FieldLink} from './FieldLink.js';
import {SimField} from './SimField.js';
import {Fleet} from './Fleet.js';
import {Bubbles} from './Bubbles.js';
import {COLORS,FROZEN,ON_GROUND,SEATS,WRECKED,packState,readState} from './Protocol.js';
import {field as server} from './config.js';
import {SAGOT_AIRFIELD} from '../airfields/SagotRiAirfield.js';
import {world} from '../airfields/SagotRiLayout.js';

const el=id=>document.getElementById(id),IDLE=300000,IDLE_WATCHING=1800000;
// Places to start from, metres behind and to the left of the usual one.
const stands=[[0,0],[0,-3],[-5,0],[-5,-3],[0,-6],[-5,-6]];
export function standOf(slot){
  const {u,v}=SAGOT_AIRFIELD.lineup,[back,left]=stands[slot]??stands[0];
  return world(u+back,v+left);
}
const key='bluesky.company.v1';
const titles={connecting:'비행장에 들어가는 중',lost:'비행장 서버에 다시 연결하는 중',idle:'오래 조작이 없어 자리를 비웠습니다',
  elsewhere:'다른 창에서 입장했습니다',solo:'혼자 연습 중'};
const doing={ready:'준비 중',flying:'비행 중',paused:'잠시 멈춤'};

// Everything about the other pilots: who is here, their aircraft and names, and
// the wind that all of them share. Without a server the page behaves as before.
export class Multiplayer {
  constructor({scene,renderer,camera,catalog,surface,map,wind,home,identity,onSeat}){
    Object.assign(this,{wind,home,onSeat,camera});
    const query=new URLSearchParams(location.search),sim=query.get('multi')==='sim',local=query.get('multi');
    // ?multi=local talks to `npm run dev` in server/. Only pages served from this computer may.
    const url=local==='local'&&/^(localhost|127\.0\.0\.1)$/.test(location.hostname)?'ws://localhost:8788/':server.url;
    this.enabled=sim||!!url;
    this.options={solo:false,untagged:false};
    try{Object.assign(this.options,JSON.parse(localStorage.getItem(key)));}catch{}
    for(const id of ['company-card','company-settings'])el(id).hidden=!this.enabled;
    this.hidden=new Set();this.spots=new Map();this.aloft=new Map();this.sent=0;this.touched=performance.now();this.slot=0;this.started=false;this.watching=false;
    if(!this.enabled)return;
    this.fleet=new Fleet({scene,renderer,camera,catalog,surface});
    this.bubbles=new Bubbles(el('names'));
    const events={onChange:(state,event)=>this.changed(state,event),onState:buffer=>this.heard(buffer)};
    this.link=sim?new SimField({catalog,...events}):new FieldLink({url,map,identity,...events});
    for(const event of ['pointerdown','pointermove','keydown','wheel'])addEventListener(event,()=>this.touch(),{passive:true});
    addEventListener('bluesky-pilot',()=>{if(['on','connecting'].includes(this.link.state)&&!sim){this.link.close();this.join();}});
    addEventListener('pagehide',()=>this.link.close());
    for(const box of document.querySelectorAll('[data-company]')){
      const name=box.dataset.company;
      box.onchange=()=>{this.options[name]=box.checked;this.save();if(name==='solo')this.options.solo?this.link.close('solo'):this.join();this.names();this.show();};
    }
    addEventListener('keydown',e=>{
      if(e.code!=='KeyI'||e.repeat||e.ctrlKey||e.metaKey||e.altKey||this.home()||e.target.closest?.('input,select,textarea'))return;
      this.options.untagged=!this.options.untagged;this.save();this.names();this.say(this.options.untagged?'네임택 없음':'네임택 표시');
    });
    el('company-invite').onclick=async()=>{
      const url=new URL(location.pathname,location.href);url.searchParams.set('field',this.link.field);
      const note=text=>{el('company-invite').textContent=text;setTimeout(()=>{el('company-invite').textContent='초대 링크 복사';},2500);};
      try{await navigator.clipboard.writeText(url.href);note('복사했습니다');}catch{note(url.href);}
    };
    this.save();this.show();
  }
  save(){
    for(const box of document.querySelectorAll('[data-company]'))box.checked=!!this.options[box.dataset.company];
    try{localStorage.setItem(key,JSON.stringify(this.options));}catch{}
  }
  start(){if(this.enabled&&!this.started){this.started=true;this.join();}}
  // Watching means coming in again without a seat, so that six can still fly.
  watch(on){
    if(!this.enabled||on===this.watching)return;
    // The same pilots will be there again in a moment: keep their aircraft loaded.
    this.moving=true;
    this.watching=on;this.link.close(this.options.solo&&!on?'solo':'off');this.link.watch=on;this.join();
  }
  get crowd(){return this.link?.state==='on'?this.link.crowd.length:0;}
  join(){if(this.started&&(this.watching||!this.options.solo)){this.touch(false);this.link.open();}}
  touch(back=true){this.touched=performance.now();if(back&&this.link?.state==='idle')this.join();}
  get here(){return this.link?.state==='on'?this.link.roster.size:0;}
  get together(){return this.here>(this.watching?0:1);}
  // Sky and wind of the field. Alone, your own settings apply.
  get env(){return this.together?this.link.env:null;}
  get stand(){return standOf(this.link?.state==='on'?this.link.slot:0);}

  changed(state,event){
    if(this.moving){if(['off','connecting'].includes(state)){this.show();return;}this.moving=false;}
    const others=[...this.link.roster.values()].filter(p=>p.slot!==this.link.slot),slots=new Set(others.map(p=>p.slot));
    for(const slot of [...this.fleet.peers.keys()])if(!slots.has(slot))this.fleet.remove(slot);
    for(const p of others){
      const peer=this.fleet.add(p.slot,p.craft);
      // Coming back from the preparation screen starts a new track.
      if(p.status==='ready'&&!peer.parked){peer.track.last=null;}
      peer.parked=p.status==='ready'||this.hidden.has(p.name);
    }
    this.names();
    const env=this.env;
    this.wind.share(env?{...env.wind,seed:env.seed,time:()=>this.link.clock.now/1000}:null);
    if(event?.t==='join')this.say(event.p.name+' 님이 들어왔습니다');
    if(event?.t==='left'&&event.p)this.aloft.delete(event.p.slot);
    if(event?.t==='left'&&event.p)this.say(event.p.name+' 님이 나갔습니다');
    if(event?.t==='crowd'&&event.came)this.say(event.came+' 님이 구경하러 왔습니다');
    if(state==='on'&&!event&&!this.watching&&this.slot!==this.link.slot){this.slot=this.link.slot;this.onSeat();}
    this.show();
  }
  names(){
    if(!this.bubbles)return;
    const wanted=new Map();
    // The own aircraft is the one without a name.
    if(this.together&&!this.options.untagged)for(const p of this.link.roster.values())
      if(p.slot!==this.link.slot&&!this.hidden.has(p.name))wanted.set(p.slot,p.name);
    for(const slot of [...this.bubbles.items.keys()])if(!wanted.has(slot))this.bubbles.remove(slot);
    for(const [slot,name] of wanted)this.bubbles.set(slot,name);
  }
  say(text){
    el('company-news').textContent=text;el('company-news').hidden=false;
    clearTimeout(this.news);this.news=setTimeout(()=>{el('company-news').hidden=true;},4000);
  }
  // Only words and lists: runs when somebody comes, goes or changes, never per frame.
  show(){
    const {link}=this,state=this.options.solo&&!this.watching?'solo':link.state,on=state==='on';
    el('company-title').textContent=on?'지금 비행장 ':titles[state]??'비행장 연결 준비 중';
    el('company-count').textContent=on?this.here+'/'+SEATS+'명':'';
    el('company-invite').hidden=!on;
    el('company-chip').hidden=!on&&state!=='lost';
    const crowd=this.crowd?' · 관전 '+this.crowd+'명':'';
    el('company-chip').textContent=this.watching?(on?'비행장 '+this.here+'명'+crowd:'다시 연결하는 중'):
      (this.together?'함께 비행 '+this.here+'명':on?'혼자 비행':'연결 끊김 · 혼자 비행')+crowd;
    el('company-crowd').textContent=on&&this.crowd?'관전 중: '+link.crowd.join(', '):'';
    el('company-list').replaceChildren(...(on?[...link.roster.values()]:[]).sort((a,b)=>(b.slot===link.slot)-(a.slot===link.slot)||a.slot-b.slot).map(p=>{
      const row=document.createElement('li'),dot=document.createElement('i'),name=document.createElement('b'),note=document.createElement('span'),mine=p.slot===link.slot;
      dot.style.background=COLORS[p.slot];name.textContent=p.name;
      const entry=this.fleet.catalog.find(e=>e.aircraft_id===p.craft);
      note.textContent=(mine?'나 · ':'')+(entry?.short_name??'새 기체')+' · '+(doing[p.status]??'');
      row.append(dot,name,note);
      if(!mine){
        const hide=document.createElement('button');hide.type='button';
        const off=this.hidden.has(p.name);hide.textContent=off?'보이기':'숨기기';hide.title='이 사람의 기체와 이름을 내 화면에서 '+(off?'보입니다':'숨깁니다');
        hide.onclick=()=>{off?this.hidden.delete(p.name):this.hidden.add(p.name);this.changed(this.link.state);};
        row.append(hide);
      }
      return row;
    }));
    document.body.classList.toggle('together',this.together);
  }
  heard(buffer){
    const state=readState(buffer),peer=state&&this.fleet.peers.get(state.slot);
    if(peer)peer.track.push(state,this.link.clock.now);
  }
  // From the 240 Hz timer: pass on the own aircraft. Nobody flying, nothing sent.
  report(now,flight,{home,stopped}){
    if(!this.enabled||this.watching||this.link.state!=='on')return;
    this.link.set({status:home?'ready':stopped?'paused':'flying'});
    if(home||!this.together&&!this.crowd)return;
    let listeners=this.crowd>0;
    for(const p of this.link.roster.values())if(p.slot!==this.link.slot&&p.status!=='ready')listeners=true;
    if(!listeners)return;
    // A still aircraft needs no more than a sign of life; what changes goes at once.
    const still=stopped||flight.crashed||flight.grounded&&flight.velocity.lengthSq()<.01&&flight.rpm<50;
    if(still===this.still&&now-this.sent<(still?1000:49))return;
    this.sent=now;this.still=still;
    this.link.send(packState(flight,this.link.clock.now,stopped));
  }
  choose(craft){this.link?.set({craft});}
  // dt in seconds. mine: where the own aircraft is drawn, or null.
  update(dt,{show,mine,idle}){
    if(!this.enabled)return;
    const now=performance.now();
    if(!idle)this.touched=now;
    else if(this.link.state==='on'&&now-this.touched>(this.watching?IDLE_WATCHING:IDLE))this.link.close('idle');
    this.fleet.update(this.link.clock.now,dt,show&&this.together);
    this.spots.clear();
    this.own=mine;
    // Names come up by themselves at takeoff and stay until that flight ends.
    if(show&&this.together)for(const p of this.fleet.peers.values()){
      if(!p.shown){if(p.parked)this.aloft.delete(p.slot);continue;}
      const flags=p.track.last.flags;
      if(this.flew(p.slot,!(flags&ON_GROUND),now))this.spots.set(p.slot,{position:p.track.position,height:p.height,faint:p.silent||!!(flags&(FROZEN|WRECKED))});
    }
  }
  // Half a second in the air counts, a hop over a bump does not.
  flew(slot,air,now){
    const since=this.aloft.get(slot);
    if(since===true)return true;
    if(!air)this.aloft.delete(slot);
    else if(since===undefined)this.aloft.set(slot,now);
    else if(now-since>500)this.aloft.set(slot,true);
    return false;
  }
  // After the camera has moved for this frame.
  label(width,height){if(this.enabled&&(this.spots.size||this.labelled)){this.camera.updateMatrixWorld();this.bubbles.update(this.spots,this.camera,width,height,this.own);this.labelled=this.spots.size>0;}}
}
