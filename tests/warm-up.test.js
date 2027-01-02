import test from 'node:test';
import assert from 'node:assert/strict';
import {WarmUp} from '../src/core/WarmUp.js';

test('warming up waits for shaders and survives a material disposed meanwhile',async()=>{
  let polls=0;const slow={},gone={},props=new Map([[slow,{currentProgram:{isReady:()=>++polls>2}}],[gone,{}]]);
  const warm=new WarmUp({compile:()=>new Set([slow,gone]),properties:{get:m=>props.get(m)}},{},{});
  await warm.compile(2000);
  assert.equal(polls,3);
});
