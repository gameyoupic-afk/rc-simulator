// USB reports carry channel values, not switch names. In EdgeTX classic mode
// axes 1-8 are CH1-8 and button n is pressed while CH(n+8) is above zero, so
// the switch behind a button depends on the model mix inside the radio. Each
// place is therefore learned by moving the real control once.
// https://manual.edgetx.org/color-radios/model-settings/model-setup/usb-joystick
export const stickPlaces=['LX','LY','RX','RY'];
export const places=new Map([
  ['LX',{name:'왼쪽 스틱 좌우',act:'왼쪽 스틱을 좌우 끝까지 움직이세요.'}],
  ['LY',{name:'왼쪽 스틱 상하',act:'왼쪽 스틱을 위아래 끝까지 움직이세요.'}],
  ['RX',{name:'오른쪽 스틱 좌우',act:'오른쪽 스틱을 좌우 끝까지 움직이세요.'}],
  ['RY',{name:'오른쪽 스틱 상하',act:'오른쪽 스틱을 위아래 끝까지 움직이세요.'}],
  ...['SA','SB','SC','SD','SE','SF','SG','SH'].map(id=>[id,{name:id+' 스위치',act:id+' 스위치를 끝에서 끝까지 움직이세요.'}]),
  ['S1',{name:'S1 다이얼',act:'S1 다이얼을 끝까지 돌리세요.'}],
  ['S2',{name:'S2 다이얼',act:'S2 다이얼을 끝까지 돌리세요.'}],
  ['LS',{name:'LS 슬라이더',act:'왼쪽 옆 LS 슬라이더를 끝까지 미세요.'}],
  ['RS',{name:'RS 슬라이더',act:'오른쪽 옆 RS 슬라이더를 끝까지 미세요.'}],
  ['6P',{name:'1~6번 버튼',act:'1번 버튼과 6번 버튼을 차례로 누르세요.'}]
]);

const inputKey=/^(axis|button):\d{1,2}$/;
export const validPlaces=value=>!!value&&typeof value==='object'&&!Array.isArray(value)&&
  Object.keys(value).length<=96&&Object.entries(value).every(([key,id])=>inputKey.test(key)&&places.has(id));

const switchNames=['gear','flap','gyro','rate','brake'];
export const validSwitches=value=>!!value&&typeof value==='object'&&!Array.isArray(value)&&
  Object.entries(value).every(([name,key])=>switchNames.includes(name)&&typeof key==='string'&&inputKey.test(key));

export function inputName(key){
  const [kind,index]=key.split(':');
  return (kind==='axis'?'축 ':'버튼 ')+(Number(index)+1);
}

// Best guess before registration: the channel layout already in use.
export function guessSticks({axis,mode}){
  const [left,right]=mode===1?['pitch','throttle']:['throttle','pitch'];
  return {['axis:'+axis.yaw]:'LX',['axis:'+axis[left]]:'LY',['axis:'+axis.roll]:'RX',['axis:'+axis[right]]:'RY'};
}

export const readInputs=pad=>({axes:Array.from(pad.axes),buttons:Array.from(pad.buttons??[],b=>!!b.pressed)});
// Travel of each input since the baseline, largest first. Buttons count as 2.
export function movedInputs(from,now,threshold=.3){
  const moved=[];
  now.axes.forEach((value,i)=>{
    const travel=Math.abs(value-from.axes[i]);
    if(travel>=threshold)moved.push({key:'axis:'+i,travel});
  });
  now.buttons.forEach((down,i)=>{if(down!==!!from.buttons[i])moved.push({key:'button:'+i,travel:2});});
  return moved.sort((a,b)=>b.travel-a.travel);
}

const settle=800;
export class PlaceLearner {
  constructor(saved={},stickAxes=[]){
    this.result={...saved};
    this.stickAxes=new Set(stickAxes.map(i=>'axis:'+i));
    this.order=[...places.keys()];
    this.claimed=new Set();
    this.step=0;
    this.found=new Set();
  }
  get target(){return this.order[this.step];}
  next(){
    this.step++;
    this.found=new Set();
    this.baseline=null;
  }
  // Returns the place just learned, if any. Moving a switch back after its step
  // must not register it again under the next name, hence `claimed`.
  sample(pad,now){
    if(!this.target)return null;
    const state=readInputs(pad);
    this.baseline??=state;
    const stick=stickPlaces.includes(this.target);
    let moved=movedInputs(this.baseline,state,stick?.6:.3).filter(({key})=>!this.claimed.has(key)&&!this.found.has(key));
    if(stick){
      // One axis only, and clearly dominant, so a diagonal push waits.
      const rival=movedInputs(this.baseline,state,0).filter(m=>m.key.startsWith('axis')&&!this.claimed.has(m.key));
      moved=this.found.size||!moved.some(m=>m.key===rival[0]?.key)||rival[0].travel-(rival[1]?.travel??0)<.3?[]:[rival[0]];
    }else moved=moved.filter(({key})=>!this.stickAxes.has(key));
    for(const {key} of moved){this.found.add(key);this.last=now;}
    if(!this.found.size||now-this.last<settle)return null;
    const id=this.target;
    for(const [key,place] of Object.entries(this.result))if(place===id)delete this.result[key];
    for(const key of this.found){
      this.result[key]=id;
      this.claimed.add(key);
      if(stick)this.stickAxes.add(key);
    }
    this.next();
    return id;
  }
}
