import test from 'node:test';
import assert from 'node:assert/strict';
import {PlaceLearner,guessSticks,inputName,validPlaces} from '../src/input/InputPlaces.js';
import {Preferences} from '../src/cloud/Preferences.js';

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
