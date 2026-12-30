import assert from 'node:assert/strict';
import test from 'node:test';
import { profiles, sourceAtPilot, SoundPath } from '../src/audio/Acoustics.js';

const origin={x:0,y:0,z:0},right={x:1,z:0};
const sample=(x,vx=0,throttle=1,type='prop',crashed=false)=>sourceAtPilot({
  position:{...origin,x},velocity:{...origin,x:vx},rpm:profiles[type].rated*throttle,
  power:{throttle},crashed
},origin,right,profiles[type]);

test('pilot hears an approaching aircraft higher, then lower after the pass',()=>{
  for(const type of ['prop','edf']){
    const left=sample(-50,35,1,type),right=sample(50,35,1,type);
    assert(left.hz>profiles[type].rated/60&&right.hz<profiles[type].rated/60);
    assert(left.pan<0&&right.pan>0);
    assert.equal(left.gain,right.gain);
    assert.equal(sample(0,0,0,type).gain,0);
    assert.equal(sample(10,0,1,type,true).gain,0);
  }
});

test('range darkens and attenuates the motor independently from power',()=>{
  const near=sample(5),far=sample(200),low=sample(5,0,.25);
  assert(far.gain<near.gain*.1&&far.cutoff<near.cutoff*.4);
  assert.equal(far.hz,near.hz);
  assert(low.hz<near.hz&&low.gain<near.gain&&low.wash<near.wash);
  assert.equal(near.hz*2,10000/30);
  assert.equal(sample(5,0,1,'edf').hz*12,7200);
});

test('wavefronts at 343 m arrive a second later, interpolate and clear on restart',()=>{
  const path=new SoundPath();
  assert.equal(path.receive(0,sample(343)),null);
  assert.equal(path.receive(.1,sample(343,0,0)),null);
  assert.equal(path.receive(1,sample(343)).gain,sample(343).gain);
  assert(Math.abs(path.receive(1.05,sample(343)).gain/sample(343).gain-.5)<.00001);
  path.reset();
  assert.equal(path.receive(2,sample(5)),null);
  for(let i=1;i<2000;i++)path.receive(2+i/60,sample(5));
  assert(path.frames.length<=2);
});
