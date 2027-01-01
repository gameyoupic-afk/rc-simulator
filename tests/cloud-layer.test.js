import test from 'node:test';
import assert from 'node:assert/strict';
import {cloudTile,MEAN,SPREAD} from '../src/environment/CloudLayer.js';

test('the cloud tile repeats without a seam and keeps the calibrated coverage',()=>{
  const n=256,{data}=cloudTile(n).image,at=(x,y)=>data[(y%n)*n+x%n];
  const mean=data.reduce((a,b)=>a+b)/data.length;
  const dev=Math.sqrt(data.reduce((a,b)=>a+(b-mean)**2,0)/data.length);
  assert(Math.abs(mean/255-MEAN)<.01&&Math.abs(dev/255-SPREAD)<.01);
  const step=(f)=>{let s=0;for(let i=0;i<n;i++)s+=f(i);return s/n;};
  const inner=step(i=>Math.abs(at(100,i)-at(101,i))),seam=step(i=>Math.abs(at(n-1,i)-at(n,i)));
  const row=step(i=>Math.abs(at(i,n-1)-at(i,n)));
  assert(seam<inner*2.5+2&&row<inner*2.5+2,[inner,seam,row]);
  assert.deepEqual(cloudTile(64).image.data,cloudTile(64).image.data);
});
