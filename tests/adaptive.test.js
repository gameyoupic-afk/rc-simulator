import test from 'node:test';
import assert from 'node:assert/strict';
import {AdaptiveResolution} from '../src/core/AdaptiveResolution.js';

test('a one-second dip is ignored and continuous drops are spaced apart',()=>{
  const auto=new AdaptiveResolution();
  let density=1;
  const samples=[34,48,47,47,32,32,32,31,31,31,30,30,30];
  assert.deepEqual(samples.map(fps=>Math.round(100*(density=auto.sample(fps,1,density,1)))),
    [100,100,100,90,90,90,80,80,80,70,70,70,70]);
});
test('five stable seconds above 58 FPS before recovery, with manual reset and cap',()=>{
  const auto=new AdaptiveResolution();
  for(const fps of [60,60,60,60,58,60,60,60,60])assert.equal(auto.sample(fps,1,.99,1),.99);
  auto.reset();
  for(let i=0;i<4;i++)assert.equal(auto.sample(60,1,.99,1),.99);
  assert.equal(auto.sample(60,1,.99,1),1);
});
