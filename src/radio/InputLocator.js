import {preferences} from '../cloud/Preferences.js';
import {places,stickPlaces,validPlaces,inputName,guessSticks,readInputs,movedInputs,PlaceLearner} from '../input/InputPlaces.js';

// Centre, width and height as a share of the TX16S render's width, except y,
// which is a share of its height. Read off assets/radio/tx16s_web.glb as framed
// by Tx16sModel.js. Shoulder levers follow the manual: SF and SH stand behind.
const spots={
  LX:[23.8,41.6,25,13],LY:[23.8,41.6,13,25],RX:[76.4,41.6,25,13],RY:[76.4,41.6,13,25],
  SA:[16.3,22.6,9,10],SB:[23.5,20.5,9,11],SC:[76.5,20.5,9,11],SD:[83.8,22.6,9,10],
  SE:[4.6,16.3,5,8,-24],SF:[5.6,12.3,5.5,12,-24],SG:[95.3,16.6,5,8,24],SH:[94.5,12.3,5.5,12,24],
  S1:[39.5,18.6,9,9],S2:[60.3,18.6,9,9],LS:[3.4,24.6,6,8],RS:[96.6,24.6,6,8],'6P':[50.2,26.7,34,6]
};
const storagePrefix='sagot.tx.places.v1.';
const liveTime=3000;

// Shows which physical control is behind "button 2" or "axis 5".
export class InputLocator {
  constructor(radio,tx,root,switchMap){
    this.radio=radio;this.tx=tx;this.map={};this.guess={};
    this.marker=document.createElement('div');
    this.marker.className='tx-marker';this.marker.hidden=true;
    radio.host.append(this.marker);
    root.innerHTML=`<p role="status"></p><div class="tx-locate-actions">
      <button type="button" data-skip hidden>건너뛰기</button>
      <button type="button" data-learn>스위치 위치 등록</button></div>`;
    this.root=root;
    this.status=root.querySelector('p');
    this.skip=root.querySelector('[data-skip]');
    this.start=root.querySelector('[data-learn]');
    this.start.onclick=()=>this.learner?this.stop():this.learn();
    this.skip.onclick=()=>{this.learner.next();this.advance();};
    this.rows=[];
    for(const select of switchMap.querySelectorAll('select')){
      const button=document.createElement('button');
      button.type='button';button.className='tx-detect';
      button.onclick=()=>{this.listening=this.listening===select?null:select;this.live=null;this.render();};
      select.after(button);
      this.rows.push({select,button,name:select.parentElement.firstChild.textContent.trim()});
    }
    const key=el=>el.dataset?.axis?'axis:'+el.value:el.dataset?.aircraftSwitch?el.value:null;
    const panel=root.closest('#controls');
    const pick=e=>{
      const value=key(e.target);
      if(value===null)return;
      this.live=null;
      this.selected=value;
      this.render();
    };
    panel.addEventListener('focusin',pick);
    panel.addEventListener('change',e=>{
      pick(e);
      // Changing an axis rebuilds the channel rows; keep focus on the same one.
      const {axis}=e.target.dataset;
      if(axis&&!e.target.isConnected)panel.querySelector('[data-axis="'+axis+'"]')?.focus({preventScroll:true});
    });
    panel.addEventListener('focusout',e=>{if(key(e.target)!==null){this.selected=null;this.render();}});
    tx.placeName=input=>this.map[input]?places.get(this.map[input]).name:'';
    tx.onSample=pad=>this.sample(pad);
    this.render();
  }
  connect(pad){
    const id=pad?.id??null;
    if(id===this.device)return;
    this.device=id;
    this.learner=this.listening=this.live=this.baseline=null;
    this.map={};this.guess={};
    if(pad){
      this.guess=guessSticks(this.tx.settings);
      try{
        const saved=JSON.parse(preferences.getItem(storagePrefix+id));
        if(validPlaces(saved))this.map=saved;
      }catch{ /* Places can be registered again. */ }
      this.tx.renderSettings();
    }
    this.render();
  }
  sample(pad){
    this.connect(pad);
    if(!pad)return;
    if(this.tx.sweep){
      if(this.learner||this.listening)this.cancel();
      this.baseline=null;
      return;
    }
    const now=performance.now();
    if(this.learner){
      if(this.learner.sample(pad,now)){this.save();this.advance();}
      return;
    }
    const state=readInputs(pad);
    this.baseline??=state;
    const sticks=Object.values(this.tx.settings.axis);
    const moved=movedInputs(this.baseline,state).find(({key})=>!sticks.some(i=>key==='axis:'+i));
    if(moved){
      this.baseline=state;
      const row=this.rows.find(r=>r.select===this.listening);
      if(row&&[...row.select.options].some(o=>o.value===moved.key)){
        this.listening=null;
        row.select.value=moved.key;
        row.select.dispatchEvent(new Event('change',{bubbles:true}));
        row.select.focus({preventScroll:true});
      }else if(!row){
        this.live={key:moved.key,until:now+liveTime};
        this.render();
      }
    }else if(this.live&&now>this.live.until){this.live=null;this.render();}
  }
  learn(){
    if(!this.device||this.tx.sweep)return;
    this.listening=this.live=null;
    this.learner=new PlaceLearner(this.map,Object.values(this.tx.settings.axis));
    this.render();
  }
  advance(){
    if(this.learner.target)this.render();
    else this.stop();
  }
  save(){
    this.map={...this.learner.result};
    try{preferences.setItem(storagePrefix+this.device,JSON.stringify(this.map));}catch{ /* Session only. */ }
  }
  stop(){
    this.cancel();
    this.tx.renderSettings();
  }
  cancel(){
    this.learner=this.listening=this.selected=this.live=this.baseline=null;
    this.render();
  }
  describe(key,verb){
    const name=inputName(key),place=this.map[key]??this.guess[key];
    if(!place){
      const [kind,index]=key.split(':');
      const channel=kind==='button'?` EdgeTX 기본 USB 설정이면 조종기의 CH${Number(index)+9}입니다.`:'';
      return [null,`${name}의 위치가 아직 등록되지 않았습니다.${channel}`];
    }
    return [place,`${verb}${name} · ${places.get(place).name}${this.map[key]?'':' (추정, 위치 등록으로 확인)'}`];
  }
  render(){
    const {learner,listening}=this;
    let place=null,text='버튼이나 축을 고르면 조종기 그림에 붉게 표시합니다.';
    if(learner){
      place=learner.target;
      text=`${learner.step+1}/${learner.order.length} · ${places.get(place).act} 반응이 없으면 조종기에서 채널에 배정되지 않은 것이니 건너뛰세요.`;
    }else if(listening)text=`${this.rows.find(r=>r.select===listening).name}에 쓸 스위치를 조종기에서 움직이세요.`;
    else if(this.live)[place,text]=this.describe(this.live.key,'움직임 감지: ');
    else if(this.selected)[place,text]=this.describe(this.selected,'');
    this.root.hidden=!this.device;
    this.status.textContent=text;
    this.start.textContent=learner?'등록 마치기':'스위치 위치 등록';
    this.skip.hidden=!learner;
    for(const {select,button,name} of this.rows){
      button.hidden=!this.device;
      button.disabled=!!learner;
      button.textContent=listening===select?'취소':'감지';
      button.setAttribute('aria-label',name+(listening===select?' 감지 취소':' 스위치를 움직여 지정'));
    }
    this.marker.hidden=!this.device||!place;
    if(this.marker.hidden||this.marker.dataset.place===place)return;
    const [x,y,w,h,turn=0]=spots[place];
    this.marker.dataset.place=place;
    this.marker.dataset.arrow=stickPlaces.includes(place)?(place[1]==='X'?'↔':'↕'):'';
    Object.assign(this.marker.style,{left:x+'%',top:y+'%',width:w+'%',aspectRatio:w+'/'+h,rotate:turn+'deg'});
  }
}
