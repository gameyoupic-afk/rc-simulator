// USB reports carry channel values, not switch names. In EdgeTX classic mode
// axes 1-8 are CH1-8 and button n is pressed while CH(n+8) is above zero, so
// the switch behind a button depends on the model mix inside the radio. The
// pilot picks a switch by its printed name and moves it once to connect it.
// https://manual.edgetx.org/color-radios/model-settings/model-setup/usb-joystick
// Names, positions and pictures of the switches belong to each radio model,
// see src/radio/Tx16s.js.
export const functions={gear:'기어',flap:'플랩',gyro:'자이로',rate:'레이트',brake:'브레이크',reverse:'역추진'};
// Functions with three stages, which need a three-position switch.
export const threeStages=['flap','gyro'];
// What the positions up, middle and down do unless changed: 0, 1, 2 are the
// stages of the function. Gear: 0 down, 1 no reaction, 2 up.
export const usualStages={gear:[2,1,0],flap:[0,1,2],gyro:[0,1,2],rate:[0,1,2],brake:[0,1,2],reverse:[0,0,2]};

const inputKey=/^(axis|button):\d{1,2}$/,placeKey=/^[A-Z0-9]{1,6}$/;
export const validPlaces=value=>!!value&&typeof value==='object'&&!Array.isArray(value)&&
  Object.keys(value).length<=96&&Object.entries(value).every(([key,id])=>inputKey.test(key)&&typeof id==='string'&&placeKey.test(id));

// "button:1" steps to the next stage at each press. ",on" follows a switch that
// stays where it is put. ",s210" lists what its three positions do.
const assignment=/^(axis|button):\d{1,2}(,on)?(,s[0-2]{3})?$/;
export function parseAssignment(value){
  const [input,...flags]=value.split(',');
  return {input,latched:flags.includes('on')||input.startsWith('axis'),stages:Array.from(flags.find(f=>f[0]==='s')?.slice(1)??'012',Number)};
}
export const validSwitches=value=>!!value&&typeof value==='object'&&!Array.isArray(value)&&
  Object.entries(value).every(([name,key])=>Object.hasOwn(functions,name)&&typeof key==='string'&&assignment.test(key));

export function inputName(key){
  const [kind,index]=key.split(':');
  return (kind==='axis'?'축 ':'버튼 ')+(Number(index)+1);
}

// Where the four stick axes sit, from the channel layout in use.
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
