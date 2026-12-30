import test from 'node:test';
import assert from 'node:assert/strict';
import {components,GustCycle} from '../src/environment/WindControl.js';

test('wind components are from the pilot looking down runway 047',()=>{
  assert.deepEqual(components(47,5,47),{head:5,right:0});
  assert.equal(components(137,5,47).right,5);
  assert.equal(components(317,5,47).right,-5);
  assert.equal(components(227,5,47).head,-5);
});

test('random burst wraps north, recovers, and stays frozen while time is stopped',()=>{
  const cycle=new GustCycle(()=>.75);
  const sample=()=>cycle.apply({},350,4,'random');
  const base=sample();
  cycle.advance(cycle.next);
  cycle.advance(cycle.rise);
  const peak=sample();
  assert.ok(Math.abs(peak.directionDeg-80)<1e-6&&peak.burst&&peak.gustMps>2);
  cycle.advance(0);
  assert.deepEqual(sample(),peak);
  cycle.advance(cycle.end-cycle.time+.001);
  assert.deepEqual(sample(),base);
});

test('calm, steady and ordinary gust never rotate toward random pulses',()=>{
  const cycle=new GustCycle(()=>.25);
  cycle.advance(cycle.next);
  cycle.advance(cycle.rise);
  const steady=cycle.apply({},47,4,'steady');
  assert.equal(steady.gustMps,0);
  assert.equal(steady.directionDeg,47);
  const gust=cycle.apply({},47,4,'gust');
  assert.equal(gust.directionDeg,47);
  assert.notEqual(gust.gustMps,0);
  for(const pattern of ['steady','gust','random']){
    const calm=cycle.apply({},47,0,pattern);
    assert.equal(calm.speedMps+calm.gustMps,0);
    assert.equal(calm.burst,false);
  }
});
