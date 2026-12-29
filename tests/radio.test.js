import test from 'node:test';
import assert from 'node:assert/strict';
import { sticks } from '../src/radio/RadioMonitor.js';
import { Transmitter } from '../src/input/Transmitter.js';

test('Mode 1 and 2 swap the vertical axes and retain positive-down elevator travel',()=>{
  const value={throttle:.875,pitch:.5,roll:1,yaw:-1};
  assert.deepEqual(sticks(value,2),[-1,-.75,1,.5]);
  assert.deepEqual(sticks(value,1),[-1,.5,1,-.75]);
  assert.deepEqual(sticks({throttle:0},2),[0,1,0,0]);
  assert.deepEqual(sticks({throttle:1},1),[0,0,0,-1]);
});

test('USB caps follow calibrated travel before expo, trim, rate and arming',()=>{
  const pad={id:'Virtual Monitor Test',index:0,axes:[.5,-1,.25,-.5]};
  const tx=new Transmitter(null,new EventTarget(),()=>[pad]);
  tx.selectDevice(pad);
  tx.setMode(2);
  tx.settings.rate=50;
  tx.settings.trim.roll=10;
  tx.settings.reverse.yaw=true;
  tx.settings.calibration[2]={min:-.75,center:0,max:.5};
  const cmd=tx.read(1/60);
  assert.deepEqual(sticks(tx.stickInput,2),[-.5,-1,.5,-.5]);
  assert.equal(cmd.throttle,0);
  assert.ok(cmd.roll<.5);
  pad.axes[1]=1;
  tx.read(1/60);
  pad.axes[1]=-.5;
  assert.equal(tx.read(1/60).throttle,.75);
  assert.equal(tx.stickInput.throttle,.75);
  tx.reset();
  assert.deepEqual(sticks(tx.stickInput,2),[0,1,0,0]);
  tx.dispose();
});

test('changing mode exchanges vertical channels, cuts output and keeps a custom horizontal mapping',()=>{
  const pad={id:'Virtual TX16S',index:0,axes:[0,.5,.25,1]};
  const tx=new Transmitter(null,new EventTarget(),()=>[pad]);
  tx.selectDevice(pad);
  tx.setMode(2);
  tx.settings.axis.roll=0;
  tx.settings.axis.yaw=2;
  tx.setMode(1);
  assert.equal(tx.armed,false);
  assert.deepEqual(tx.settings.axis,{yaw:2,throttle:3,pitch:1,roll:0});
  assert.equal(tx.read(.01).throttle,0);
  pad.axes[3]=-1;
  assert.equal(tx.read(.01).throttle,1);
  assert.deepEqual(sticks(tx.stickInput,1),[.25,.5,0,-1]);
  tx.setMode(2);
  assert.equal(tx.armed,false);
  assert.equal(tx.read(.01).throttle,0);
  assert.deepEqual(tx.settings.axis,{yaw:2,throttle:1,pitch:3,roll:0});
  tx.dispose();
});
