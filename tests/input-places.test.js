import test from 'node:test';
import assert from 'node:assert/strict';
import {PlaceLearner,guessSticks,inputName,validPlaces} from '../src/input/InputPlaces.js';
import {Preferences} from '../src/cloud/Preferences.js';
import {AircraftSwitches} from '../src/input/AircraftSwitches.js';

const pad=()=>({axes:[0,0,0,1,-1,0],buttons:Array.from({length:24},()=>({pressed:false}))});
const skipTo=(learner,id)=>{while(learner.target!==id)learner.next();};

test('sticks register one dominant axis and ignore diagonals',()=>{
  const p=pad(),l=new PlaceLearner({},[0,1,2,3]);
  l.sample(p,0);
  p.axes[0]=.8;p.axes[1]=.8;
  l.sample(p,40);
  assert.equal(l.sample(p,2000),null);
  p.axes[1]=0;p.axes[0]=1;
  l.sample(p,2040);
  assert.equal(l.sample(p,2900),'LX');
  assert.deepEqual(l.result,{'axis:0':'LX'});
  assert.equal(l.target,'LY');
});

test('a switch driving two inputs is learned once, and its return is not the next switch',()=>{
  const p=pad(),l=new PlaceLearner({'button:7':'SA'},[0,1,2,3]);
  skipTo(l,'SA');
  l.sample(p,0);
  p.axes[0]=1; // a bumped stick is not a switch
  p.buttons[1].pressed=true;l.sample(p,40);
  p.axes[4]=1;l.sample(p,400);
  assert.equal(l.sample(p,900),null);
  assert.equal(l.sample(p,1300),'SA');
  assert.deepEqual(l.result,{'button:1':'SA','axis:4':'SA'});
  l.sample(p,1340);
  p.buttons[1].pressed=false;p.axes[4]=-1;
  l.sample(p,1400);
  assert.equal(l.sample(p,4000),null);
  p.buttons[2].pressed=true;l.sample(p,4040);
  p.buttons[2].pressed=false;
  assert.equal(l.sample(p,5000),'SB'); // momentary
});

test('unregistered sticks follow the layout in use for either mode',()=>{
  const axis={roll:2,pitch:1,yaw:0,throttle:3};
  const expected={'axis:0':'LX','axis:1':'LY','axis:2':'RX','axis:3':'RY'};
  assert.deepEqual(guessSticks({axis,mode:1}),expected);
  assert.deepEqual(guessSticks({axis:{...axis,pitch:3,throttle:1},mode:2}),expected);
  assert.equal(inputName('button:1'),'버튼 2');
});

test('places are saved with account settings and damaged ones are rejected',()=>{
  const store=new Preferences(),key='sagot.tx.places.v1.TX16S';
  store.connect({version:1,values:{[key]:{'button:1':'SA'}}});
  assert.deepEqual(store.snapshot().values[key],{'button:1':'SA'});
  for(const bad of [null,[],{'button:x':'SA'},{'button:1':'<b>'}])assert.ok(!validPlaces(bad));
});

test('switch assignments return per device and a latched switch is not a press',()=>{
  const values=new Map();
  globalThis.localStorage={getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,v)};
  const device=(id,down)=>({id,axes:[0,0,0,0,-1],buttons:[{pressed:false},{pressed:down}]});
  const make=pad=>{
    const s=new AircraftSwitches({currentPad:()=>pad,settings:{axis:{roll:2,pitch:1,yaw:0,throttle:3}}},()=>true,new EventTarget());
    s.reset({default_tx_profile:{},aircraft_physics:{ground_and_damage:{retractable:true},control_dynamics:{max_throw_deg:{flap_landing:30}}}});
    return s;
  };
  const first=make(device('A',false));
  first.read({});
  Object.assign(first.mapping,{gear:'button:1',flap:'axis:4',rate:'axis:2'});
  first.save();
  const pad=device('A',true),again=make(pad);
  assert.equal(again.read({}).gearDown,true); // already on at start
  assert.deepEqual(again.mapping,{gear:'button:1',flap:'axis:4',gyro:'',rate:'',brake:''}); // axis 3 is a stick
  pad.buttons[1].pressed=false;again.read({});
  pad.buttons[1].pressed=true;
  assert.equal(again.read({}).gearDown,false);
  const other=make(device('B',false));other.read({});
  assert.equal(other.mapping.gear,'');
  const store=new Preferences();
  store.connect(null,{length:1,key:()=>'sagot.tx.switches.v1.A',getItem:k=>values.get(k)});
  assert.equal(Object.keys(store.snapshot().values).length,1);
  delete globalThis.localStorage;
});
