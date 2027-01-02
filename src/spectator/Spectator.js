import * as THREE from 'three';
import {Gaze} from './Gaze.js';
import {SpectatorHand,HOLD} from './SpectatorHand.js';
import {SAGOT_AIRFIELD} from '../airfields/SagotRiAirfield.js';
import {world} from '../airfields/SagotRiLayout.js';
import {WRECKED} from '../net/Protocol.js';

const el=id=>document.getElementById(id),key='bluesky.spectator.v1';
// Standing at the flight line with a hot drink instead of a transmitter. Nothing of
// the own aircraft takes part: no physics, no recording, no seat on the field.
export class Spectator {
  constructor({renderer,camera,canvas,tx,multi,station,panelOpen,home}){
    Object.assign(this,{camera,canvas,tx,multi,station,panelOpen,home,on:false,follow:null,wheel:0,time:0});
    this.gaze=new Gaze();this.hand=new SpectatorHand(renderer);this.to=new THREE.Vector3();
    try{const held=localStorage.getItem(key);if(HOLD.includes(held))this.hand.held=held;}catch{}
    el('watch').onclick=()=>this.enter();
    el('watch-follow').onclick=()=>this.next();
    el('watch-taste').onclick=()=>this.hand.taste();
    el('watch-home').onclick=()=>this.home();
    for(const b of document.querySelectorAll('[data-hold]'))b.onclick=()=>this.hold(b.dataset.hold);
    addEventListener('keydown',e=>{
      if(!this.on||this.panelOpen()||e.repeat||e.ctrlKey||e.metaKey||e.altKey||e.target.closest?.('input,select,textarea'))return;
      const action={Space:()=>this.next(),KeyC:()=>this.hold(HOLD[(HOLD.indexOf(this.hand.next??this.hand.held)+1)%HOLD.length]),KeyE:()=>this.hand.taste()}[e.code];
      if(action){e.preventDefault();action();}
    });
    canvas.addEventListener('pointerdown',e=>{if(this.on){canvas.setPointerCapture(e.pointerId);this.drag={id:e.pointerId,x:e.clientX,y:e.clientY};}});
    canvas.addEventListener('pointermove',e=>{
      if(!this.on||this.drag?.id!==e.pointerId)return;
      const dx=e.clientX-this.drag.x,dy=e.clientY-this.drag.y;Object.assign(this.drag,{x:e.clientX,y:e.clientY});
      if(dx||dy){this.release();this.gaze.drag(dx,dy,canvas.clientHeight);this.dragged=[dx,dy];}
    });
    canvas.addEventListener('lostpointercapture',()=>{this.drag=null;});
    canvas.addEventListener('wheel',e=>{if(!this.on)return;e.preventDefault();this.wheel-=e.deltaY*.0006;},{passive:false});
  }
  enter(){
    if(this.on)return;
    this.on=true;this.follow=null;this.wheel=0;this.time=0;this.voice=undefined;this.heard=null;
    this.gaze.zoom=0;this.gaze.fov=50;
    const [x,z]=world(SAGOT_AIRFIELD.lineup.u+26,SAGOT_AIRFIELD.runway.v??0);
    this.gaze.look(Math.atan2(x-this.station.x,z-this.station.z),.075);
    this.hand.load();this.multi.watch(true);this.onEnter();this.show();
    el('watch-help').classList.remove('gone');
  }
  leave(){
    if(!this.on)return;
    this.on=false;this.drag=null;this.multi.watch(false);this.onLeave();
  }
  hold(name){
    this.hand.hold(name);this.show();
    try{localStorage.setItem(key,name);}catch{}
  }
  release(){if(this.follow!==null){this.follow=null;this.show();}}
  // Everyone who can be seen now, in the order of their seats.
  get seen(){return [...this.multi.fleet?.peers.values()??[]].filter(p=>p.shown&&p.track.last).sort((a,b)=>a.slot-b.slot);}
  // To the next aircraft, and after the last one back to a free gaze.
  next(){
    const seen=this.seen,at=seen.findIndex(p=>p.slot===this.follow);
    this.follow=seen[at+1]?.slot??null;this.show();
  }
  show(){
    const held=this.hand.next??this.hand.held;
    for(const b of document.querySelectorAll('[data-hold]'))b.setAttribute('aria-pressed',String(b.dataset.hold===held));
    el('watch-taste').hidden=held==='none';el('watch-taste').firstChild.data=held==='oden'?'한 입 ':'한 모금 ';
    const name=this.follow===null?'':this.multi.link.roster.get(this.follow)?.name??'';
    el('watch-follow').setAttribute('aria-pressed',String(this.follow!==null));
    el('watch-follow').firstChild.data=(this.follow===null?'비행기 따라보기':name+' 님 따라보는 중')+' ';
  }
  aim(peer){
    const {to,station}=this;to.copy(peer.track.position).sub(station);
    return {yaw:Math.atan2(to.x,to.z),pitch:Math.atan2(to.y,Math.hypot(to.x,to.z)),distance:to.length()};
  }
  note(seen){
    const {multi}=this,state=multi.link?.state;
    return !multi.enabled?'비행장 서버에 연결할 수 없어 혼자 구경합니다':state!=='on'?'비행장에 들어가는 중입니다':
      seen.length?'':multi.here?'아직 모두 준비 중입니다. 이륙하면 바로 보입니다':'지금 비행장에 사람이 없습니다. 누가 들어와 이륙하면 바로 보입니다';
  }
  // Moves the gaze and places the camera. lights: what the hand needs from the scene.
  update(dt,lights){
    const {gaze,camera:c,tx}=this,open=this.panelOpen(),seen=this.seen;this.time+=dt;
    const still={roll:0,pitch:0,yaw:0,throttle:tx.throttle},stick=open?still:tx.read(dt);
    const usb=!!tx.device||!!tx.touch,gain=usb?1:1.5;
    for(const axis of ['roll','pitch','yaw'])stick[axis]*=gain;
    if(!open)this.throttle=stick.throttle;
    const base=this.throttle??0;this.wheel=Math.max(-base,Math.min(1-base,this.wheel));
    let peer=seen.find(p=>p.slot===this.follow);
    // A short gap in the line is no reason to look away.
    this.gone=peer?0:(this.gone??0)+dt;
    if(this.follow!==null&&this.gone>1.5)this.release();
    const turned=gaze.update(dt,stick,base+this.wheel,peer?this.aim(peer):null);
    if(gaze.moved){this.release();peer=null;this.multi.touch();this.used=(this.used??0)+dt;}
    if(this.dragged){turned[0]+=this.dragged[0]*.0012;turned[1]+=this.dragged[1]*.0012;this.dragged=null;this.used=(this.used??0)+dt;}
    c.up.set(0,1,0);c.position.copy(this.station);
    c.lookAt(this.to.set(Math.sin(gaze.yaw)*Math.cos(gaze.pitch),Math.sin(gaze.pitch),Math.cos(gaze.yaw)*Math.cos(gaze.pitch)).add(c.position));
    c.near=.3;c.fov=c.aspect<1?Math.min(95,gaze.fov/c.aspect):gaze.fov;c.updateProjectionMatrix();
    this.hand.update(dt,c,turned,{...lights,zoom:gaze.zoom});
    if(this.time>14||this.used>2.5)el('watch-help').classList.add('gone');
    const note=this.note(seen);if(el('watch-note').textContent!==note){el('watch-note').textContent=note;el('watch-note').hidden=!note;}
    // Hear the aircraft being followed, or else the nearest one that runs.
    const near=p=>p.track.position.distanceToSquared(this.station);
    this.heard=peer??seen.filter(p=>p.aircraft&&!(p.track.last.flags&WRECKED)).sort((a,b)=>near(a)-near(b)-(a===this.heard?400:0)+(b===this.heard?400:0))[0]??null;
  }
  render(){if(this.on)this.hand.render();}
}
