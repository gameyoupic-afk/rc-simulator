import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {classifyRotation,runBench} from '../tools/bench/maneuvers.js';
import {markdown,rows} from '../tools/bench/report.js';
const read=n=>JSON.parse(fs.readFileSync(new URL('../data/aircrafts/'+n+'.json',import.meta.url)));

test('a spin needs separated flow and settled speed; a faster dive is a spiral',()=>{
  const base={stallDeg:14,speedStart:11,turnDegS:250};
  assert.equal(classifyRotation({...base,alphaDeg:32,speedEnd:11.5}),'spin');
  assert.equal(classifyRotation({...base,alphaDeg:-32,speedEnd:11.5,turnDegS:-250}),'spin');
  assert.equal(classifyRotation({...base,alphaDeg:16,speedEnd:18}),'spiral');
  assert.equal(classifyRotation({...base,alphaDeg:32,speedEnd:20}),'spiral');
  assert.equal(classifyRotation({...base,alphaDeg:32,speedEnd:11,turnDegS:10}),'none');
});
// Pass or fail of the aircraft itself is reported, never asserted: this guards
// the measuring method while the flight model is still being developed.
test('bench is repeatable, leaves the configuration alone and reports every manoeuvre',()=>{
  const config=read('angel_f3a'),copy=structuredClone(config),a=runBench(config),b=runBench(config);
  assert.deepEqual(a,b);assert.deepEqual(config,copy);
  const list=rows(a,config);
  assert.equal(new Set(list.map(r=>r.key)).size,list.length);
  for(const key of ['level','stall','spinLeft','spinRight','snap','hover','tailslide'])assert(list.some(r=>r.key===key),key);
  assert(a.roll.right>0&&a.roll.left>0);
  assert(Math.abs(a.spinLeft.turn+a.spinRight.turn)<Math.abs(a.spinLeft.turn));
  const current=[{id:'x',name:'X',rows:list}],changed=list.map(r=>r.key==='level'?{...r,pass:!r.pass}:r);
  assert.match(markdown(current,current),/같음/);
  assert.match(markdown(current,[{id:'x',rows:changed}]),/→/);
});
