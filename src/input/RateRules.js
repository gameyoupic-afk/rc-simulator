import {timerLimits} from '../core/FlightTimer.js';
// Checked before anything stored or downloaded is used.
export const rateAxes={roll:'aileron',pitch:'elevator',yaw:'rudder'};
export const limits={expo:[0,100],low:[10,100],high:[10,100]};
export const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));

export function validRates(r){
  return !!r&&typeof r==='object'&&Object.entries(limits).every(([group,[lo,hi]])=>Object.keys(rateAxes)
    .every(k=>Number.isFinite(r[group]?.[k])&&r[group][k]>=lo&&r[group][k]<=hi))&&validFlap(r.flap)&&(r.motorBrake===undefined||typeof r.motorBrake==='boolean')&&
    (r.timer===undefined||Number.isFinite(r.timer)&&r.timer>=timerLimits.min&&r.timer<=timerLimits.max);
}
// Flap angles in degrees and seconds for one stage, optional.
const validFlap=f=>f===undefined||!!f&&[f.mid,f.full,f.seconds].every(Number.isFinite)&&
  f.mid>=0&&f.mid<=f.full&&f.full<=90&&f.seconds>0&&f.seconds<=10;
export const validRateStore=s=>!!s&&typeof s==='object'&&!Array.isArray(s)&&Object.keys(s).length<=20&&
  Object.entries(s).every(([id,r])=>id.length<=80&&validRates(r));
