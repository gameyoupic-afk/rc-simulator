import {BufferAttribute,BufferGeometry,Line,LineBasicMaterial} from 'three';
import {FlightRecording,replayFlight} from './FlightRecording.js';
import {sticks} from '../radio/RadioMonitor.js';

const el=id=>document.getElementById(id);
const clock=s=>Math.floor(s/60)+':'+(s%60).toFixed(1).padStart(4,'0');
const PATH_STRIDE=3;

// Plays a recording in the normal scene. The live aircraft is only hidden
// behind a stand-in and stays exactly where it was until replay closes.
export class ReplayView {
  constructor({scene,recorder,getFlight,getEntry,getTerrain,onEnter,onExit,prepare}){
    Object.assign(this,{scene,recorder,getFlight,getEntry,getTerrain,onEnter,onExit,prepare});
    this.active=false;this.rate=1;this.command={};this.wind={};
    const line=(color,opacity)=>{
      const mesh=new Line(new BufferGeometry(),new LineBasicMaterial({color,transparent:true,opacity,depthWrite:false}));
      mesh.frustumCulled=false;mesh.visible=false;scene.add(mesh);return mesh;
    };
    this.whole=line(0xdff2ff,.3);this.flown=line(0xffb454,.95);
    this.slider=el('replay-seek');
    this.slider.oninput=()=>this.seek(+this.slider.value);
    el('replay-play').onclick=()=>this.toggle();
    el('replay-close').onclick=()=>this.close();
    el('replay-path').onclick=()=>{this.showPath=!this.showPath;this.reflect();};
    this.showPath=true;
    for(const button of document.querySelectorAll('[data-rate]'))button.onclick=()=>{this.rate=+button.dataset.rate;this.reflect();};
    el('replay-open').onclick=el('replay-latest').onclick=()=>this.openLatest();
    el('replay-save').onclick=()=>this.save();
    el('replay-file').onchange=event=>{
      const [file]=event.target.files;event.target.value='';
      if(file)this.load(file);
    };
    addEventListener('keydown',event=>this.key(event),true);
    document.addEventListener('visibilitychange',()=>{if(document.hidden&&this.active){this.playing=false;this.reflect();}});
  }
  note(text){el('replay-note').textContent=text;}
  refresh(){
    const ready=!!this.recorder.latest;
    for(const id of ['replay-open','replay-latest','replay-save'])el(id).disabled=!ready;
  }
  openLatest(){if(this.recorder.latest)this.open(this.recorder.latest);}
  open(recording){
    if(this.active)return;
    const id=this.getEntry().aircraft_id;
    if(recording.header.aircraftId!==id){
      this.note('이 기록은 '+(recording.header.aircraftName??recording.header.aircraftId)+' 기체로 비행했습니다. 준비 화면에서 그 기체를 선택한 뒤 다시 열어 주세요.');
      return;
    }
    this.note(recording.header.terrain!==this.getTerrain()?'다른 지도에서 기록한 비행이라 지면 높이가 맞지 않을 수 있습니다.':'');
    this.prepare();
    this.recording=recording;this.flight=replayFlight(this.getFlight());
    this.flight.startHeight=recording.header.startHeight??recording.states.data[1];
    this.active=true;this.playing=true;this.time=0;this.jumped=true;
    const points=new BufferAttribute(recording.path(PATH_STRIDE),3);
    for(const mesh of [this.whole,this.flown]){mesh.geometry.dispose();mesh.geometry=new BufferGeometry().setAttribute('position',points);}
    this.slider.max=recording.duration;
    el('hud').classList.add('replaying');el('replay').hidden=false;
    this.read();this.reflect();this.onEnter(this.flight);
    el('replay-play').focus({preventScroll:true});
  }
  close(){
    if(!this.active)return;
    this.active=false;this.whole.visible=this.flown.visible=false;
    el('hud').classList.remove('replaying');el('replay').hidden=true;
    document.activeElement?.blur?.();
    this.onExit();
  }
  toggle(){
    if(!this.playing&&this.time>=this.recording.duration)this.seek(0);
    this.playing=!this.playing;this.reflect();
  }
  seek(time){
    this.time=Math.max(0,Math.min(this.recording.duration,time));this.jumped=true;this.read();this.draw();
  }
  key(event){
    if(event.ctrlKey||event.metaKey||event.altKey||el('panel').open||el('cloud-dialog').open)return;
    if(!this.active){
      if(event.code==='KeyV'&&!event.repeat&&!el('hud').hidden&&!el('hud').classList.contains('watching')&&!event.target.closest?.('input,select,textarea'))this.openLatest();
      return;
    }
    const actions={Space:()=>!event.repeat&&this.toggle(),KeyP:()=>!event.repeat&&this.toggle(),Escape:()=>this.close(),KeyV:()=>this.close(),
      ArrowLeft:()=>this.seek(this.time-1),ArrowRight:()=>this.seek(this.time+1),Comma:()=>this.step(-1),Period:()=>this.step(1),
      KeyH:()=>{},KeyG:()=>{},KeyL:()=>{},KeyY:()=>{},KeyR:()=>{},KeyB:()=>{},F1:()=>{},
      KeyW:()=>{},KeyS:()=>{},KeyA:()=>{},KeyD:()=>{},KeyX:()=>{},ArrowUp:()=>{},ArrowDown:()=>{}};
    const action=actions[event.code];
    // Camera, sound and metric keys keep working; flying keys must not.
    if(action){event.preventDefault();event.stopImmediatePropagation();action();}
  }
  step(direction){this.playing=false;this.seek(this.time+direction/60);this.reflect();}
  read(){
    this.recording.sample(this.time,this.flight);
    const {command}=this.recording.inputAt(Math.max(0,Math.ceil(this.time*240)-1),this.command,this.wind);
    this.flight.controls.mode=command.gyro;this.flight.controls.high=command.highRate;this.flight.brake=command.brake;
  }
  // Returns the scaled time step so propellers and sounds follow the playback speed.
  advance(dt){
    const before=this.time;
    if(this.playing){
      this.time=Math.min(this.recording.duration,this.time+dt*this.rate);
      if(this.time>=this.recording.duration){this.playing=false;this.reflect();}
      this.read();
    }
    this.draw();
    return this.time-before;
  }
  draw(){
    const count=Math.floor(this.time*60/PATH_STRIDE)+1;
    this.whole.visible=this.flown.visible=this.showPath;this.flown.geometry.setDrawRange(0,count);
    this.slider.value=this.time;
    el('replay-time').textContent=clock(this.time)+' / '+clock(this.recording.duration);
    const mode=this.recording.header.stickMode===2?2:1,[lx,ly,rx,ry]=sticks(this.command,mode);
    for(const [id,x,y] of [['replay-left',lx,ly],['replay-right',rx,ry]])
      el(id).style.transform='translate('+(x*100).toFixed(1)+'%,'+(y*100).toFixed(1)+'%)';
  }
  reflect(){
    el('replay-play').textContent=this.playing?'❚❚':'▶';
    el('replay-play').setAttribute('aria-label',this.playing?'멈춤':'재생');
    el('replay-path').setAttribute('aria-pressed',String(this.showPath));
    for(const button of document.querySelectorAll('[data-rate]'))button.setAttribute('aria-pressed',String(+button.dataset.rate===this.rate));
    if(this.active)this.draw();
  }
  save(){
    const recording=this.recorder.latest;if(!recording)return;
    const url=URL.createObjectURL(new Blob([recording.toBuffer()],{type:'application/octet-stream'})),link=document.createElement('a');
    link.href=url;link.download='bluesky-'+recording.header.aircraftId+'-'+(recording.header.date??'').slice(0,19).replace(/\D/g,'')+'.brcflight';
    link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  async load(file){
    try{
      if(file.size>64*1024*1024)throw Error('비행 기록 파일이 너무 큽니다.');
      this.open(FlightRecording.fromBuffer(await file.arrayBuffer()));
    }catch(error){this.note(error.message);}
  }
}
