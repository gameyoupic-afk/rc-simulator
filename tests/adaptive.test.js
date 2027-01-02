import test from 'node:test';
import assert from 'node:assert/strict';
import {AdaptiveResolution,integratedGpu} from '../src/core/AdaptiveResolution.js';

const fly=(auto,rates,density=1)=>rates.map(fps=>Math.round(100*(density=auto.sample(fps,1,density,1))));
test('a one-second dip is ignored; a slow device reaches its size in one or two steps',()=>{
  assert.deepEqual(fly(new AdaptiveResolution(),[34,48,47,47]),[100,100,100,90]);
  assert.deepEqual(fly(new AdaptiveResolution(),[18,18,18,18,30,30,30,30]),[100,55,55,55,55,55,55,55]);
});
test('recovery waits for twenty stable seconds and never returns to a size that was too slow',()=>{
  const auto=new AdaptiveResolution();
  const down=fly(auto,[40,40]).at(-1)/100;
  assert.equal(down,.8);
  const up=fly(auto,Array(200).fill(60),down),sizes=[...new Set(up)];
  assert.equal(up[18],80);
  assert(sizes.at(-1)>80&&sizes.at(-1)<100,sizes.join());
  auto.restart();
  assert.equal(fly(auto,Array(200).fill(60),.8).at(-1),100);
});
test('processor graphics are told apart from graphics cards',()=>{
  for(const name of ['ANGLE (AMD, AMD Radeon 780M Graphics (0x000015BF) Direct3D11 vs_5_0 ps_5_0, D3D11)','ANGLE (AMD, AMD Radeon(TM) Graphics Direct3D11)',
    'ANGLE (Intel, Intel(R) Iris(R) Xe Graphics Direct3D11)','ANGLE (Intel, Intel(R) UHD Graphics 620 Direct3D11)'])assert(integratedGpu(name),name);
  for(const name of ['ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 Direct3D11)','ANGLE (AMD, AMD Radeon RX 7600 Direct3D11)','ANGLE (AMD, AMD Radeon RX 7900M Direct3D11)',''])assert(!integratedGpu(name),name);
});
