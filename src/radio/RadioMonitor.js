import {preferences} from '../cloud/Preferences.js';
import { tx16s } from './Tx16s.js';
import { t18sz } from './T18sz.js';

// The SVG keeps the sticks usable during loading and on graphics failure.
// Profiles are visual only. USB channel mapping belongs to Transmitter.
export const radioModels = new Map([['tx16s-mkii', tx16s],['t18sz', t18sz]]);

export function sticks({yaw=0,roll=0,pitch=0,throttle=0},mode) {
  const power=1-2*throttle;
  return mode===1 ? [yaw,pitch,roll,power] : [yaw,power,roll,pitch];
}

function stick([x,y],side){
  return `<g transform="translate(${x} ${y})">
    <line data-shaft="${side}" stroke="#020407" stroke-width="19" stroke-linecap="round"/>
    <line data-stem="${side}" stroke="#bdc6d1" stroke-width="10" stroke-linecap="round"/>
    <g data-cap="${side}">
      <circle r="18" cy="3" fill="#000" opacity=".55"/>
      <circle r="16.5" fill="#13181f" stroke="#080a0d" stroke-width="2"/>
      <circle r="14" stroke="#ceff61" stroke-width="5" fill="#242d38"/>
      <circle r="9" fill="url(#tx-steel)" stroke="#fff" stroke-width="1"/>
      <circle r="5" fill="#333c44"/><circle r="2.4" fill="#fff"/>
    </g>
  </g>`;
}

const storageKey='sagot.radio.display.v1';
export class RadioMonitor {
  constructor(host,settings,tx){
    this.host=host;
    this.hudParent=host.parentElement;
    this.tx=tx;
    this.controls={};
    let saved={};
    try { saved=JSON.parse(preferences.getItem(storageKey))||{}; } catch { /* session preferences */ }
    const fill=(key,control,choices,fallback)=>{
      for(const [value,label] of choices)control.add(new Option(label,value));
      control.value=choices.some(([v])=>v===saved[key])?saved[key]:fallback;
      this.controls[key]=control;
      control.onchange=()=>this.apply();
    };
    // The choice is part of the preferences: kept in this browser for a guest,
    // and with the pilot ID on the server after login.
    fill('model',document.getElementById('radio-model'),Array.from(radioModels,([id,m])=>[id,m.name]),'tx16s-mkii');
    const row=document.createElement('label'),side=document.createElement('select');
    row.textContent='표시 위치 (T)';side.id='radio-side';row.append(side);settings.append(row);
    fill('side',side,[['right','오른쪽'],['left','왼쪽'],['off','숨김']],'right');
    this.lastSide=saved.side==='left'?'left':'right';
    this.apply();
  }
  // Takes over the settings of another pilot.
  load(){
    let saved={};
    try { saved=JSON.parse(preferences.getItem(storageKey))||{}; } catch { /* usual display */ }
    const {model,side}=this.controls,has=(control,value)=>[...control.options].some(o=>o.value===value);
    model.value=has(model,saved.model)?saved.model:'tx16s-mkii';
    side.value=has(side,saved.side)?saved.side:'right';
    this.apply();
  }
  apply(){
    const prefs=Object.fromEntries(Object.entries(this.controls).map(([key,c])=>[key,c.value]));
    prefs.size='small'; // one size only
    try {preferences.setItem(storageKey,JSON.stringify(prefs));} catch { /* storage optional */ }
    this.host.hidden=!this.previewing&&prefs.side==='off';
    this.host.dataset.side=prefs.side;
    this.host.dataset.size=prefs.size;
    this.describe();
    const model=radioModels.get(prefs.model);
    if(model===this.model){
      this.loadModel();
      return;
    }
    this.view?.dispose();
    this.view=null;
    this.loading=null;
    this.model=model;
    this.host.setAttribute('aria-label',model.name+' 스틱 위치');
    this.host.innerHTML=model.faceplate();
    this.host.querySelector('[data-gimbals]').innerHTML=model.centers.map(stick).join('');
    const find=selector=>this.host.querySelector(selector);
    this.gimbals=model.centers.map((_,i)=>({
      cap:find('[data-cap="'+i+'"]'),
      shaft:find('[data-shaft="'+i+'"]'),
      stem:find('[data-stem="'+i+'"]')
    }));
    this.lcd={input:find('[data-input]'),mode:find('[data-mode-label]'),power:find('[data-throttle]'),bar:find('[data-meter]')};
    this.resetDisplay();
    this.onModelChange?.();
    this.loadModel();
  }
  // Whose default the choice is, and how this radio reaches the PC.
  describe(){
    const note=document.getElementById('radio-note'),model=radioModels.get(this.controls.model.value);
    note.textContent=(preferences.values?'고른 조종기는 설정 저장을 누르면 내 아이디의 기본 조종기가 됩니다.':'로그인하면 고른 조종기가 내 아이디의 기본 조종기가 됩니다.')+(model.note&&!this.tx.device?' '+model.note:'');
  }
  resetDisplay(){
    this.previous=[];
    this.source=this.currentMode=this.power=null;
  }
  loadModel(){
    const model=this.model;
    if(this.host.hidden||!model.load3D||this.loading||this.view)return;
    const task=this.loading=model.load3D();
    task.then(view=>{
      if(task!==this.loading){view.dispose();return;}
      this.view=view;
      const svg=this.host.querySelector('svg');
      view.canvas.addEventListener('webglcontextlost',()=>{
        if(this.view!==view)return;
        view.canvas.hidden=true;
        svg.style.display='';
        this.resetDisplay();
      });
      view.canvas.addEventListener('webglcontextrestored',()=>{
        if(this.view!==view)return;
        view.canvas.hidden=false;
        svg.style.display='none';
      });
      this.host.append(view.canvas);
      svg.style.display='none';
    }).catch(error=>console.warn(model.name+' 3D 로딩 실패, 기본 표시 사용',error));
  }
  toggle(){
    const side=this.controls.side;
    if(side.value!=='off'){
      this.lastSide=side.value;
      side.value='off';
    }else side.value=this.lastSide;
    this.apply();
  }
  setPreview(slot){
    if(!!slot===!!this.previewing)return;
    this.previewing=!!slot;
    (slot||this.hudParent).append(this.host);
    this.host.hidden=!slot&&this.controls.side.value==='off';
    this.resetDisplay();
    this.loadModel();
  }
  preview(input,cmd){
    if(!this.previewing)return;
    const mode=this.tx.settings.mode;
    this.draw(sticks(input,mode),this.tx.device?'USB':'KEY',mode,Math.round(cmd.throttle*100));
  }
  update(cmd,replayMode){
    if(this.previewing||this.host.hidden)return;
    if(replayMode){this.draw(sticks(cmd,replayMode),'REPLAY',replayMode,Math.round(cmd.throttle*100));return;}
    const tx=this.tx;
    const usb=tx.device&&!tx.touch;
    const mode=tx.settings.mode;
    const values=sticks(usb?tx.stickInput:cmd,mode);
    const source=tx.touch?'TOUCH':usb?(tx.armed?'USB':'USB HOLD'):'KEY';
    this.draw(values,source,mode,Math.round(cmd.throttle*100));
  }
  draw(values,source,mode,power){
    if(this.view&&!this.view.canvas.hidden){
      this.view.switches?.(this.levers??{},this.lit);
      this.view.update(values,source,mode,power);
      return;
    }
    for(let i=0;i<2;i++){
      const x=Math.round(values[i*2]*this.model.travel*10)/10;
      const y=Math.round(values[i*2+1]*this.model.travel*10)/10;
      if(this.previous[i*2]===x&&this.previous[i*2+1]===y)continue;
      const {cap,shaft,stem}=this.gimbals[i];
      cap.setAttribute('transform','translate('+x+' '+y+')');
      for(const bar of [shaft,stem]){
        bar.setAttribute('x2',x);
        bar.setAttribute('y2',y);
      }
      this.previous[i*2]=x;
      this.previous[i*2+1]=y;
    }

    if(this.source!==source)this.lcd.input.textContent=this.source=source;
    if(this.currentMode!==mode){
      this.currentMode=mode;
      this.lcd.mode.textContent='MODE '+mode;
    }
    if(this.power!==power){
      this.power=power;
      this.lcd.power.textContent=power+'%';
      this.lcd.bar.setAttribute('width',1.8*power);
    }
  }
}
