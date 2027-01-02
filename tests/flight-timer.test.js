import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {timerText,callBetween,timerLimits} from '../src/core/FlightTimer.js';
import {timerClips} from '../src/audio/TimerVoiceData.js';
import {ConfiguredFlight} from '../src/core/ConfiguredFlight.js';
import {FADE_S,TIMER_RESERVE} from '../src/physics/ConfiguredPowertrain.js';
import {validRates} from '../src/input/RateRules.js';
import {RateSettings} from '../src/input/RateSettings.js';

const names=['angel_f3a','fms_voodoo_1100mm','fms_f4u_corsair_1400mm','freewing_vulcan_70mm'];
const config=n=>JSON.parse(fs.readFileSync(new URL('../data/aircrafts/'+n+'.json',import.meta.url)));
const dt=1/120,run=(motor,seconds,throttle,timerS)=>{let r;for(let i=0;i<Math.round(seconds/dt);i++)r=motor.update(throttle,0,dt,1.225,{timerS});return r;};

test('time reads down to zero and on with a minus',()=>{
  assert.deepEqual([300,299.2,60,9.01,.2,0,-.5,-1,-75.4].map(timerText),['5:00','5:00','1:00','0:10','0:01','-0:00','-0:00','-0:01','-1:15']);
});
test('every minute, the last ten seconds and the end are called once, in time',()=>{
  const calls=[];let last=180;
  for(let left=180;left>-130;left-=1/60){const c=callBetween(last,left);if(c)calls.push([c,left]);last=left;}
  assert.deepEqual(calls.map(c=>c[0]),['m2','m1',...[10,9,8,7,6,5,4,3,2,1].map(n=>'c'+n),'over']);
  const due={m2:120,m1:60,over:0};
  for(const [c,left] of calls)assert.ok(Math.abs((due[c]??+c.slice(1))-left)<.05,c+' '+left);
});
test('a recording exists for every call that the longest timer makes',()=>{
  const ends=Object.values(timerClips).map(([start,length])=>start+length);
  for(let m=1;m<timerLimits.max/60;m++)assert.ok(timerClips['m'+m]);
  for(let n=1;n<=10;n++)assert.ok(timerClips['c'+n][1]<.9,'the next number must not cut it off');
  assert.ok(timerClips.over&&Math.max(...ends)<40);
});
test('without a timer the pack never empties',()=>{
  for(const n of names){
    const m=new ConfiguredFlight(config(n)).motor,early=run(m,3,1,0).thrustN,late=run(m,900,1,0);
    assert.ok(Math.abs(late.thrustN/early-1)<.02,n);assert.equal(late.capacityUsed,0);
  }
});
test('with a timer the thrust holds until the end, then fades to nothing',()=>{
  for(const n of names){
    const m=new ConfiguredFlight(config(n)).motor;
    run(m,20,0,60);assert.equal(m.flown,0,'waits for the first throttle');
    const fresh=run(m,3,1,60).thrustN,end=run(m,56.9,1,60);
    assert.ok(end.thrustN>fresh*.75,n+' at the end '+end.thrustN/fresh);
    assert.ok(Math.abs(1-end.capacityUsed-TIMER_RESERVE)<.01);
    const half=run(m,FADE_S/2,1,60).thrustN/end.thrustN;
    assert.ok(half>.3&&half<.6,n+' half way '+half);
    const off=run(m,FADE_S/2+3,1,60);
    assert.ok(off.thrustN<fresh*.01&&off.currentA<1&&m.spent&&off.capacityUsed===1,n);
    m.reset();assert.ok(!m.spent&&m.flown===0&&run(m,3,1,60).thrustN>fresh*.98);
  }
});
test('the timer is a setting of one aircraft and is checked before use',()=>{
  const c=config('angel_f3a'),rates=new RateSettings(c),controls={};
  rates.apply(controls);assert.equal(controls.tx.timer,undefined);
  rates.setTimer(270);rates.restore();rates.apply(controls);
  assert.equal(controls.tx.timer,270);assert.ok(validRates(rates.values));
  assert.equal(rates.setTimer(99999),timerLimits.max);
  assert.ok(!validRates({...rates.values,timer:5})&&!validRates({...rates.values,timer:'300'}));
  rates.setTimer(0);assert.ok(!rates.changed);
});
