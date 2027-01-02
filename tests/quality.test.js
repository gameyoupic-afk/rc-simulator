import test from 'node:test';
import assert from 'node:assert/strict';
import {AutoQuality,guessLevel,levelNames} from '../src/core/Quality.js';

const store=()=>{const m=new Map();return {getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v)};};
const fly=(auto,fps,share,seconds)=>{for(let i=0;i<seconds;i++)auto.sample(fps,1,share);};
test('the first level follows the graphics chip',()=>{
  const d3d=s=>'ANGLE (X, '+s+' (0x000015BF) Direct3D11 vs_5_0 ps_5_0, D3D11)';
  for(const [gpu,level] of [['NVIDIA GeForce RTX 4090','Ultra'],['NVIDIA GeForce RTX 3060 Laptop GPU','VeryHigh'],
    ['NVIDIA GeForce RTX 3050','High'],['NVIDIA GeForce RTX 2060','High'],['NVIDIA GeForce GTX 1060 6GB','Medium'],['AMD Radeon RX 6800M','Ultra'],
    ['AMD Radeon RX 580','Medium'],['AMD Radeon 780M Graphics','Medium'],['AMD Radeon(TM) Graphics','Low'],['Intel(R) Iris(R) Xe Graphics','Medium'],
    ['Intel(R) UHD Graphics 620','Low'],['Intel(R) HD Graphics 4000','Lowest'],['Microsoft Basic Render Driver','Lowest']])
    assert.equal(guessLevel(d3d(gpu)),level,gpu);
  assert.equal(guessLevel('Mali-G52'),'Lowest');
  assert.equal(guessLevel(''),'Medium');
});
test('a slow flight lowers the level, and it is not tried again for some days',()=>{
  let time=1e12;const storage=store(),gpu='Radeon 780M',auto=new AutoQuality(gpu,storage,()=>time);
  fly(auto,35,1,20);assert.equal(auto.settle(false,35),null,'first the picture shrinks');
  fly(auto,35,.7,6);
  assert.equal(auto.settle(true,35),null,'shadows do not change in the air');
  assert.equal(auto.settle(false,35),'Low');
  fly(auto,60,1,90);assert.equal(auto.settle(false,60),null);
  assert.equal(new AutoQuality(gpu,storage,()=>time).name,'Low');
  time+=4*864e5;
  const later=new AutoQuality(gpu,storage,()=>time);fly(later,60,1,50);
  assert.equal(later.settle(false,60),'Medium');
  assert.equal(new AutoQuality('GeForce RTX 4090',storage,()=>time).name,'Ultra','another chip starts afresh');
  later.restart();assert.equal(later.name,'Medium');
});
test('a smooth flight raises the level on the ground only; a hopeless one drops at once',()=>{
  const auto=new AutoQuality('Radeon 780M');
  fly(auto,60,1,50);assert.equal(auto.settle(true,60),null);assert.equal(auto.settle(false,60),'High');
  fly(auto,15,1,6);assert.equal(auto.settle(true,15),'Medium');
  fly(auto,15,1,6);assert.equal(auto.settle(true,15),'Low');
  fly(auto,15,1,6);assert.equal(auto.settle(true,15),'Lowest');
  fly(auto,15,1,60);assert.equal(auto.settle(true,15),null);
  assert.equal(levelNames[0],'Lowest');
});
