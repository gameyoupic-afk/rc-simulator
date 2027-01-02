import test from 'node:test';
import assert from 'node:assert/strict';
import {components,GustCycle,windFrom,snapWind} from '../src/environment/WindControl.js';
import {WindField,MAX_WIND_MPS,MAX_GUST_MPS} from '../src/environment/WindField.js';
import {Vector3} from 'three';
import {readSnapshot} from '../src/cloud/Preferences.js';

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

test('steady wind stays within 10 m/s and gusts within 15, altitude and turbulence included',()=>{
  const cycle=new GustCycle(),wind={},air=new Vector3(),position=new Vector3();
  const field=new WindField({sampleWindTerrain:x=>({height:x<0?8:0,normal:new Vector3(.4,.9,0).normalize()})});
  let calm=0,peak=0;
  for(const pattern of ['steady','gust','random'])for(const speed of [2,8,9.5,10])for(let i=0;i<4000;i++){
    cycle.advance(.05);
    cycle.apply(wind,i%8*45,speed,pattern);
    assert.ok(wind.speedMps<=MAX_WIND_MPS&&wind.speedMps+wind.gustMps<=MAX_GUST_MPS+1e-9);
    position.set(i%40-20,i%150,i%33);
    field.update(wind,i*.05,position);
    const felt=field.at(position,air).length();
    if(wind.gustMps<=0){calm=Math.max(calm,felt);assert.ok(felt<=MAX_WIND_MPS+1e-9);}
    peak=Math.max(peak,felt);
    assert.ok(felt<=MAX_GUST_MPS+1e-9);
  }
  assert.ok(calm>9.9&&peak>14.5);
});

test('a profile saved with more than 10 m/s still loads',()=>{
  const wind={speed:11.5,from:90,pattern:'gust'};
  assert.ok(readSnapshot({version:1,values:{'sagot.wind':wind}}).has('sagot.wind'));
});

test('the dial arrow points where the wind goes and snaps to eight bearings',()=>{
  assert.equal(windFrom(0,1,47),0); // arrow down: from the north
  assert.equal(windFrom(-1,0,47),90); // arrow left: from the east
  assert.equal(windFrom(0,-1,47),180);
  assert.equal(windFrom(1,0,47),270);
  assert.equal(windFrom(-1,1,47),47); // along the runway: a true headwind
  assert.equal(windFrom(1,-1,47),225);
  assert.equal(snapWind(-45,47),315);
  assert.equal(snapWind(360,47),0);
});
