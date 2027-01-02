import {preferences} from '../cloud/Preferences.js';
import {validPlaces,inputName,guessSticks,readInputs,movedInputs,functions,threeStages,usualStages} from '../input/InputPlaces.js';
import {flapLimits} from '../input/RateSettings.js';

const storagePrefix='sagot.tx.places.v1.';
const keyboard={gear:'G',flap:'L',gyro:'Y',rate:'R',brake:'B',reverse:'N'};
// The stages of each function, chosen for the positions of its switch.
const actions={gear:['기어 내림','반응 없음','기어 올림'],flap:['플랩 올림','플랩 1단','플랩 2단'],rate:['LOW','반응 없음','HIGH'],brake:['풀림','절반','최대'],reverse:['꺼짐','반응 없음','역추진 100%']};
const gather=200,liveTime=6000,helpTime=7000;

// Assigns functions to switches by the name printed on the radio. USB does not
// carry names, so a switch is moved once when it is first chosen.
export class InputLocator {
  constructor(radio,tx,root,switchMap){
    this.radio=radio;this.tx=tx;
    this.map={};this.guess={};this.note='';
    // Functions whose new switch still has to be moved once, in the order chosen.
    this.waiting=new Map();
    this.marker=document.createElement('div');
    this.marker.className='tx-marker';this.marker.hidden=true;
    this.spots=document.createElement('div');
    this.spots.className='tx-spots';this.spots.hidden=true;
    // Upright name beside a marker that may be tilted.
    this.nameTag=document.createElement('div');this.nameTag.className='tx-tag';this.nameTag.hidden=true;
    this.showModel();
    radio.onModelChange=()=>{this.showModel();this.waiting.clear();this.clear();this.names();this.tx.renderSettings();this.render();};
    root.innerHTML='<p role="status"></p><label hidden>실물과 다르면 이름 고치기 <select aria-label="방금 움직인 스위치의 이름"></select></label>';
    this.root=root;
    this.status=root.querySelector('p');
    // The switch that moved last, and its name for correction.
    this.namer=root.querySelector('label');
    this.namer.lastElementChild.onchange=e=>this.rename(this.last,e.target.value);
    // Switches and sticks on one side, the aircraft that answers them beside.
    const check=document.createElement('div'),left=document.createElement('div');
    check.className='tx-check';
    tx.panel.querySelector('[data-guide]').after(check);
    left.append(switchMap,document.getElementById('rate-section'),tx.panel.querySelector('.meter-header'),tx.panel.querySelector('.meters'));
    check.append(left,document.querySelector('.servo-check'));
    this.rows=Object.entries(functions).map(([key,name])=>{
      const row=document.createElement('div');
      row.className='switch-row';row.dataset.switch=key;
      row.innerHTML=`<button type="button" data-look title="기체에서 ${name} 보기">${name}</button><select data-aircraft-switch="${key}" aria-label="${name} 스위치"></select>
        <button type="button" data-cancel-link hidden>취소</button>
        <button type="button" data-more aria-expanded="false">세부 설정</button><small>키보드 ${keyboard[key]}</small>
        <div class="switch-more" hidden></div>`;
      row.querySelector('[data-look]').onclick=e=>e.currentTarget.focus();
      const select=row.querySelector('select'),more=row.querySelector('[data-more]');
      select.onchange=()=>this.choose(key,select.value.startsWith('place:')?select.value.slice(6):null);
      row.querySelector('[data-cancel-link]').onclick=()=>this.cancel(key);
      more.onclick=()=>{this.open=this.open===key?null:key;this.render();};
      switchMap.querySelector('#switch-rows').append(row);
      return {key,name,row,select,more,details:row.querySelector('.switch-more')};
    });
    const panel=root.closest('#controls');
    const pick=e=>{
      const row=e.target.closest('.switch-row')?.dataset.switch??null;
      if(!row&&!e.target.dataset.axis)return;
      if(row!==this.row)this.note='';
      this.live=null;this.row=row;
      this.selected=row?null:'axis:'+e.target.value;
      this.render();
    };
    panel.addEventListener('focusin',pick);
    panel.addEventListener('change',e=>{
      pick(e);
      // Changing an axis rebuilds the channel rows; keep focus on the same one.
      const {axis}=e.target.dataset;
      if(axis&&!e.target.isConnected)panel.querySelector('[data-axis="'+axis+'"]')?.focus({preventScroll:true});
    });
    panel.addEventListener('focusout',e=>{
      // The numbers on the picture belong to the row in use.
      if(this.spots.contains(e.relatedTarget)||e.relatedTarget?.closest?.('.switch-row'))return;
      if(this.row||this.selected){this.row=this.selected=null;this.render();}
    });
    this.spots.addEventListener('pointerdown',e=>e.preventDefault());
    tx.placeName=input=>this.controls.get(this.map[input])?.name??'';
    tx.onSample=pad=>this.sample(pad);
    this.render();
  }
  // The controls of the chosen radio and their numbers on its picture.
  showModel(){
    const {controls}=this.radio.model;
    this.controls=new Map(controls.map(c=>[c.id,c]));
    this.switchList=controls.filter(c=>!c.stick);
    this.spots.replaceChildren();
    for(const {id,at,dot} of this.switchList){
      const spot=document.createElement('button');
      spot.type='button';spot.dataset.spot=id;spot.textContent=id;
      spot.title=this.title(id);
      spot.setAttribute('aria-label',spot.title);
      const [x,y]=dot??at;
      Object.assign(spot.style,{left:x+'%',top:y+'%'});
      spot.onclick=()=>this.choose(this.row,id);
      this.spots.append(spot);
    }
    this.marker.hidden=this.nameTag.hidden=true;
    delete this.marker.dataset.place;delete this.marker.dataset.tag;
    this.radio.host.append(this.marker,this.spots,this.nameTag);
  }
  // Names given to the inputs of this device. Those that only another radio
  // model has are kept aside, not lost.
  names(){
    this.map={};this.otherNames={};
    try{
      const saved=JSON.parse(preferences.getItem(storagePrefix+this.device));
      if(validPlaces(saved))for(const [input,id] of Object.entries(saved))(this.controls.has(id)?this.map:this.otherNames)[input]=id;
    }catch{ /* Switches can be connected again. */ }
  }
  // `setup` gives the expo, rate and flap settings of the selected aircraft.
  use(switches,setup){this.switches=switches;this.setup=setup;this.render();}
  title(id){const {name,kind}=this.controls.get(id);return name+(kind?' · '+kind:'');}
  place(node,id){
    const [x,y,w,h,turn=0]=this.controls.get(id).at;
    Object.assign(node.style,{left:x+'%',top:y+'%',width:w+'%',aspectRatio:w+'/'+h,rotate:turn+'deg'});
  }
  connect(pad){
    const id=pad?.id??null;
    if(id===this.device)return;
    this.device=id;
    this.waiting.clear();this.clear();
    this.map={};this.guess={};
    if(pad){
      this.guess=guessSticks(this.tx.settings);
      this.names();
      this.tx.renderSettings();
    }
  }
  sample(pad){
    const before=this.device;
    this.connect(pad);
    // The flight may have loaded the set of another aircraft already.
    if(pad)this.switches?.load(pad);
    const loaded=this.store!==this.switches?.store;
    this.store=this.switches?.store;
    if(loaded&&this.device===before){this.waiting.clear();this.clear();}
    if(loaded||this.device!==before)this.render();
    this.radio.levers=pad?this.levers(pad):{};
    this.showPositions(pad);
    if(!pad)return;
    if(this.tx.sweep){
      if(this.linking)this.pause();
      this.baseline=null;
      return;
    }
    if(this.waiting.size&&!this.linking){this.resume();this.render();}
    const now=performance.now(),state=readInputs(pad);
    this.baseline??=state;
    const sticks=Object.values(this.tx.settings.axis);
    const moved=movedInputs(this.baseline,state).filter(({key})=>!sticks.some(i=>key==='axis:'+i));
    if(this.linking){this.detect(moved,state,now);return;}
    if(moved.length){
      this.baseline=state;
      this.live={key:moved[0].key,until:now+liveTime};this.last=moved[0].key;
      this.render();
    }else if(this.live&&now>this.live.until){this.live=null;this.render();}
  }
  // Positions of the connected switches, -1 up, 0 middle, 1 down.
  levers(pad){
    const found={};
    for(const [input,id] of Object.entries(this.map)){
      const [kind,n]=input.split(':'),raw=kind==='axis'?pad.axes[n]:pad.buttons[n]?.pressed?1:-1;
      if(Number.isFinite(raw)&&(kind==='axis'||!(id in found)))found[id]=raw<-.45?-1:raw>.45?1:0;
    }
    const lit=this.marker.dataset.place;
    if(!this.marker.hidden&&lit in found&&!this.controls.get(lit).stick)this.tag(lit,found[lit]);
    return found;
  }
  // What each switch does right now, beside its row.
  showPositions(pad){
    for(const {key,row,name} of this.rows){
      const input=this.switches?.mapping[key],mode=this.switches?.modes[key],hint=row.querySelector(':scope>small');
      let text='키보드 '+keyboard[key];
      if(this.waiting.has(key))text=this.linking?.key===key?'지금 움직이세요':'다음 차례';
      else if(pad&&input&&mode?.latched){
        const [kind,n]=input.split(':'),raw=kind==='axis'?pad.axes[n]:pad.buttons[n]?.pressed?1:-1;
        const at=raw<-.45?0:raw>.45?2:1;
        text=this.endNames(this.map[input])[at]+' · '+this.choices(key)[mode.stages[at]].replace(name+' ','');
      }
      if(hint.textContent!==text)hint.textContent=text;
      hint.title='키보드 '+keyboard[key];
    }
  }
  endNames(id){
    const kind=this.controls.get(id)?.kind;
    return kind==='누름'?['뗌','','누름']:kind?['위','중간','아래']:['한쪽 끝','중간','반대쪽 끝'];
  }
  // Corrects the name of a switch. If another one had that name the two trade,
  // and the functions stay with the names chosen for them.
  rename(input,id){
    const from=this.map[input],{linking}=this;
    if(!input||!id||id===from||!this.controls.has(id))return;
    const mine=from?this.inputsOf(from):[input],others=this.inputsOf(id);
    for(const i of others)if(from)this.map[i]=from;else delete this.map[i];
    for(const i of mine)this.map[i]=id;
    this.saveNames();
    const moved=[];
    if(others.length){
      this.switches.exchange(mine,others);
      for(const w of this.waiting.values())if(mine.includes(w.old.input))w.old.input=others[0];else if(others.includes(w.old.input))w.old.input=mine[0];
    }else if(linking?.id===id&&from){
      // The switch asked for was known under a wrong name: what used it now
      // waits for the real one.
      const owner=Object.keys(functions).find(k=>mine.includes(this.switches.mapping[k]));
      if(owner)moved.push([owner,from]);
    }
    this.clear();
    for(const [key,name] of moved)this.waiting.set(key,{id:name,old:this.switches.release(key)});
    for(const [key,w] of [...this.waiting])if(this.inputsOf(w.id).length)this.assign(key,w.id,this.inputsOf(w.id));
    const now=Object.keys(functions).filter(k=>[id,from].includes(this.map[this.switches.mapping[k]])).map(k=>functions[k]+' → '+this.map[this.switches.mapping[k]]);
    this.note=(others.length&&from?`${from}와 ${id}의 이름을 맞바꿨습니다.`:`이 스위치를 ${id}로 바꿨습니다.`)+(now.length?' '+now.join(', ')+'.':'');
    this.last=input;
    this.resume();
    this.tx.renderSettings();this.render();
  }
  saveNames(){
    try{preferences.setItem(storagePrefix+this.device,JSON.stringify({...this.otherNames,...this.map}));}catch{ /* Session only. */ }
  }
  tag(id,at){
    const {name}=this.controls.get(id),text=name+(at===undefined?'':' '+this.endNames(id)[at+1]);
    if(this.marker.dataset.tag===text)return;
    this.marker.dataset.tag=this.nameTag.textContent=text;
    const [x,y]=this.controls.get(id).at;
    Object.assign(this.nameTag.style,{left:x+'%',top:y+'%'});
  }
  // The function to look at on the aircraft: the switch that moved, or the row in use.
  get moving(){const key=this.live?.key;return key?Object.keys(functions).find(k=>this.switches?.mapping[k]===key)??null:null;}
  inputsOf(id){return Object.keys(this.map).filter(input=>this.map[input]===id);}
  // A switch picked by name. Known ones work at once.
  choose(key,id){
    if(!key||!this.device||this.tx.sweep)return;
    this.clear();this.row=key;
    if(!id){this.waiting.delete(key);this.switches.assign(key,'');this.resume();this.render();return;}
    const owner=this.taken(id,key);
    if(owner){
      this.note=`${this.controls.get(id).name}는 이미 ${functions[owner]}에 쓰고 있습니다. ${functions[owner]}를 먼저 다른 스위치로 바꾸세요.`;
      this.resume();this.render();return;
    }
    const sticks=Object.values(this.tx.settings.axis),inputs=this.inputsOf(id).filter(i=>!sticks.some(n=>i==='axis:'+n));
    if(inputs.length)this.assign(key,id,inputs);
    else this.link(key,id);
  }
  // Waits for the named switch to be moved once.
  link(key,id){
    if(!id){this.note='먼저 목록에서 스위치 이름을 고르세요.';this.render();return;}
    this.clear();this.row=key;
    // The old switch is free at once, so another function can take it.
    const old=this.waiting.get(key)?.old??this.switches.release(key);
    this.waiting.delete(key);this.waiting.set(key,{id,old});
    this.resume();
    this.render();
  }
  // Asks for the next switch that still has to be moved.
  resume(){
    const [next]=this.waiting;
    if(!next||this.linking)return;
    const [key,{id}]=next;
    this.linking={key,id,since:performance.now()};
    if(this.note)this.note+=` ${functions[key]}에 쓸 ${this.controls.get(id).name}도 한 번 움직이세요.`;
  }
  taken(id,key){
    return this.switches?.ownerOf(id,key,this.map)??[...this.waiting].find(([k,w])=>k!==key&&w.id===id)?.[0];
  }
  // No switches for this aircraft. The names on the radio stay connected.
  forget(){
    this.waiting.clear();this.clear();
    this.switches.clear();
    this.render();
  }
  detect(moved,state,now){
    const {linking}=this;
    if(!moved.length&&!linking.seen){
      if(!linking.helped&&now-linking.since>helpTime){linking.helped=true;this.render();}
      return;
    }
    // Wait a moment: one switch may reach USB as an axis and as a button.
    linking.seen??=new Set();linking.until??=now+gather;
    for(const {key} of moved)linking.seen.add(key);
    if(now<linking.until)return;
    const inputs=[...linking.seen],{key,id}=linking,{mapping}=this.switches;
    this.baseline=state;
    const owner=Object.keys(functions).find(k=>k!==key&&inputs.includes(mapping[k]));
    if(owner){
      Object.assign(linking,{seen:null,until:null,since:now});
      this.note=`방금 움직인 것은 ${functions[owner]}에 쓰는 ${this.controls.get(this.map[mapping[owner]])?.name??''} 스위치로 등록되어 있습니다. ${this.controls.get(id).name}를 움직이세요. 실제로 ${this.controls.get(id).name}였다면 아래에서 이름을 고치세요.`;
      this.last=mapping[owner];
      this.render();
      return;
    }
    for(const old of this.inputsOf(id))delete this.map[old];
    for(const input of inputs)this.map[input]=id;
    this.saveNames();
    this.assign(key,id,inputs);
    this.last=this.switches.mapping[key];
    this.tx.renderSettings();
  }
  assign(key,id,inputs){
    // Only an axis knows the middle of a switch.
    const input=inputs.find(i=>i.startsWith('axis'))??inputs[0];
    const latched=this.latches(id,input);
    const {baseline}=this,same=this.switches.mapping[key]||this.waiting.get(key)?.old.input,
      stages=same===input?this.switches.modes[key].stages:usualStages[key];
    this.waiting.delete(key);this.clear();this.baseline=baseline;this.row=key;
    this.switches.assign(key,input,{latched,stages});
    this.note=`${functions[key]} → ${this.title(id)}. ${this.summary(key)} ${this.advice(key,id,input)}`;
    this.resume();
    this.render();
  }
  // Says so when the switch cannot reach every stage of the function.
  advice(key,id,input){
    const {name,kind}=this.controls.get(id);
    if(kind==='2단'&&threeStages.includes(key))return `2단이라 중간을 쓸 수 없습니다. 3단 스위치(${this.switchList.filter(c=>c.kind==='3단').map(c=>c.id).join(', ')})를 권합니다.`;
    if(kind==='3단'&&input.startsWith('button'))return `다만 ${name}가 켜짐과 꺼짐으로만 들어와 중간을 알 수 없습니다. ${this.radio.model.channelHint(id,'CH5~CH8')}한 뒤 세부 설정에서 "다시 연결"을 누르세요.`;
    return '';
  }
  // A switch that stays put is read by position, a spring or push button by press.
  latches(id,input){
    const control=this.controls.get(id);
    return input.startsWith('axis')||!(control?.presses||control?.kind==='누름');
  }
  choices(key){
    return actions[key]??(this.setup?.rates.config.aircraft_physics.control_dynamics.gyro_system==='FMS_Reflex_V2'?['OFF','OPTIMIZED','STABILIZED']:['OFF','SPORT','SAFE']);
  }
  // Positions this input can report, with their names.
  positions(key){
    const input=this.switches.mapping[key],kind=this.controls.get(this.map[input])?.kind;
    return this.endNames(this.map[input]).map((name,i)=>({name,i})).filter(({i})=>i!==1||input.startsWith('axis')&&kind!=='2단'&&kind!=='누름');
  }
  summary(key){
    const mode=this.switches.modes[key],choices=this.choices(key);
    return mode.latched?this.positions(key).map(({name,i})=>name+' '+choices[mode.stages[i]]).join(', ')+'.':'누를 때마다 다음 단계.';
  }
  // Folded away until asked for; the defaults work without it.
  details(key){
    const {more,details}=this.rows.find(r=>r.key===key),input=this.switches?.mapping[key],mode=this.switches?.modes[key];
    const waits=this.waiting.has(key),open=this.open===key&&!waits,flap=key==='flap'?this.setup?.rates.values.flap:null;
    more.hidden=!input&&!flap||waits;
    more.setAttribute('aria-expanded',String(open&&!more.hidden));
    details.hidden=!open||more.hidden;
    if(details.hidden){details.dataset.signature='';return;}
    const id=this.map[input],limit=flap&&flapLimits(this.setup.rates.config);
    const signature=JSON.stringify([input,id,mode,flap,limit]);
    if(details.dataset.signature===signature)return;
    details.dataset.signature=signature;
    const choices=this.choices(key);
    const positions=mode?.latched?this.positions(key).map(({name,i})=>`<label>${name}<select data-stage="${i}">${choices.map((c,v)=>`<option value="${v}"${mode.stages[i]===v?' selected':''}>${c}</option>`).join('')}</select></label>`).join(''):'';
    details.innerHTML=(input?`${input.startsWith('button')?`<label>동작 방식<select data-latched><option value="1"${mode.latched?' selected':''}>스위치 위치대로</option>
        <option value=""${mode.latched?'':' selected'}>누를 때마다 다음 단계</option></select></label>`:''}${positions}`:'')+
      (flap?`<label>1단 각도 °<input type="number" data-flap="mid" min="0" max="${flap.full}" step="1" value="${flap.mid}"></label>
        <label>2단 각도 °<input type="number" data-flap="full" min="${flap.mid}" max="${limit.max}" step="1" value="${flap.full}"></label>
        <label>한 단 시간 초<input type="number" data-flap="seconds" min="${limit.quickest}" max="${limit.slowest}" step="0.1" value="${flap.seconds}"></label>`:'')+
      `<div>${mode?.latched?'<button type="button" data-flip>방향 반전</button>':''}${id?'<button type="button" data-relink>다시 연결</button>':''}
        <button type="button" data-plain>기본값</button></div>
      ${flap?`<small>이 기체의 플랩은 최대 ${limit.max}°이며, 한 단 움직이는 데 기본 ${limit.seconds}초 걸립니다.</small>`:''}`;
    const tune=change=>{this.switches.tune(key,change);this.render();};
    for(const select of details.querySelectorAll('[data-stage]'))select.onchange=()=>{
      const stages=[...mode.stages];stages[select.dataset.stage]=Number(select.value);tune({stages});
    };
    const on=(name,event,act)=>{const node=details.querySelector('['+name+']');if(node)node[event]=()=>act(node);};
    on('data-latched','onchange',node=>tune({latched:!!node.value}));
    on('data-flip','onclick',()=>tune({stages:[...mode.stages].reverse()}));
    on('data-relink','onclick',()=>this.link(key,id));
    on('data-plain','onclick',()=>{
      if(input)this.switches.tune(key,{stages:usualStages[key],latched:this.latches(id,input)});
      if(flap){this.setup.rates.restoreFlap();this.setup.apply();}
      this.render();
    });
    for(const field of details.querySelectorAll('[data-flap]'))field.onchange=()=>{
      field.value=this.setup.rates.setFlap(field.dataset.flap,field.value===''?NaN:Number(field.value));
      this.setup.apply();this.render();
    };
  }
  label(input){return this.map[input]?this.title(this.map[input]):this.controls.get(this.guess[input])?.name??inputName(input)+' (이름 미지정)';}
  clear(){this.linking=this.selected=this.row=this.live=this.baseline=this.last=null;this.note='';}
  // Stops listening for now; the prompt returns with the settings tab.
  pause(){this.clear();this.render();}
  // Gives the function its former switch back, if nothing else took it.
  cancel(key){
    for(const [k,{old}] of key?[[key,this.waiting.get(key)]].filter(([,w])=>w):[...this.waiting]){
      this.waiting.delete(k);
      if(old.input)this.switches.assign(k,old.input,old.mode);
    }
    this.clear();this.resume();this.render();
  }
  render(){
    const {linking}=this,mapping=this.switches?.mapping??{};
    let place=null,text=this.note||'기능마다 쓸 스위치를 이름으로 고르세요.';
    if(linking){
      place=linking.id;
      if(linking.helped)text=`${this.controls.get(place).name}의 움직임이 들어오지 않습니다. ${this.radio.model.channelHint(place,'CH5~CH8')}하세요.`;
      else if(!this.note)text=`조종기의 ${this.controls.get(place).name}를 한 번 움직이세요. 처음 한 번만 하면 됩니다.`+(this.waiting.size>1?` 다음은 ${[...this.waiting.values()].slice(1).map(w=>w.id).join(', ')}입니다.`:'');
    }else{
      const input=this.live?.key??(this.row?mapping[this.row]:this.selected);
      if(input){
        place=this.map[input]??this.guess[input]??null;
        const used=Object.keys(functions).find(k=>mapping[k]===input);
        if(this.live||!this.note)text=this.label(input)+(used?' → '+functions[used]:this.live?' · 지정된 기능 없음':'');
      }else if(threeStages.includes(this.row)&&!this.note)text=`${functions[this.row]}에는 3단 스위치가 알맞습니다.`;
    }
    this.root.hidden=!this.device;
    if(this.status.textContent!==text)this.status.textContent=text;
    for(const {key,row,select} of this.rows){
      const input=mapping[key],active=this.waiting.has(key),id=active?this.waiting.get(key).id:this.map[input];
      const options=[['',this.device?'지정 안 함':'USB 조종기를 연결하세요']];
      if(input&&!this.map[input])options.push(['input:'+input,inputName(input)+' (이름을 골라 주세요)']);
      for(const {id:p,kind} of this.switchList){
        const owner=this.taken(p,key),fits=threeStages.includes(key)&&kind==='3단';
        options.push(['place:'+p,this.title(p)+(owner?' · '+functions[owner]+'에서 사용 중':fits?' · 권장':''),!!owner]);
      }
      const signature=options.join();
      if(select.dataset.signature!==signature){
        select.replaceChildren(...options.map(([value,label,off])=>{const o=new Option(label,value);o.disabled=!!off;return o;}));
        select.dataset.signature=signature;
      }
      const value=id?'place:'+id:input?'input:'+input:'';
      if(select.value!==value)select.value=value;
      select.disabled=!this.device;
      row.classList.toggle('listening',active);
      row.classList.toggle('moving',!!input&&this.live?.key===input);
      row.querySelector('[data-cancel-link]').hidden=!active;
      this.details(key);
    }
    this.namer.hidden=!this.last;
    if(this.last){
      const select=this.namer.lastElementChild,name=this.map[this.last]??'',signature=this.radio.model.name+!!name;
      if(select.dataset.signature!==signature){
        select.replaceChildren(...name?[]:[new Option('이름 없음','')],...this.switchList.map(c=>new Option(this.title(c.id),c.id)));
        select.dataset.signature=signature;
      }
      if(select.value!==name)select.value=name;
    }
    // Names of the switches on the picture while a row is in use. They make way
    // for a lever that is being moved.
    this.spots.hidden=!this.device||!this.row||!!linking||!!this.live;
    this.radio.host.setAttribute('role',this.spots.hidden?'img':'group');
    for(const spot of this.spots.children){
      const id=spot.dataset.spot;
      spot.disabled=!this.spots.hidden&&!!this.taken(id,this.row);
      spot.classList.toggle('fits',threeStages.includes(this.row)&&this.controls.get(id).kind==='3단');
    }
    this.marker.hidden=!this.device||!place;
    const stick=place&&this.controls.get(place).stick;
    this.radio.lit=this.marker.hidden||stick?null:place;
    this.nameTag.hidden=this.marker.hidden||!!stick;
    if(this.marker.hidden||this.marker.dataset.place===place)return;
    this.marker.dataset.place=place;
    this.marker.dataset.arrow=stick??'';
    this.marker.classList.toggle('lever',!stick);
    if(stick)this.marker.dataset.tag='';else this.tag(place,this.radio.levers?.[place]);
    this.place(this.marker,place);
  }
}
