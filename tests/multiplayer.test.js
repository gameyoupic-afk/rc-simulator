import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {Quaternion,Vector3} from 'three';
import {COLORS,SEATS,packState,readState,WRECKED,ON_GROUND} from '../src/net/Protocol.js';
import {PeerTrack} from '../src/net/PeerTrack.js';
import {arrange,outline} from '../src/net/Bubbles.js';
import {FieldClock} from '../src/net/FieldClock.js';
import {SharedGusts} from '../src/environment/WindControl.js';
import {levelPilot,prepare} from '../tools/bench/maneuvers.js';
import {FLIGHT_STEP} from '../src/core/PhysicsClock.js';

const json=path=>JSON.parse(readFileSync(new URL('../'+path,import.meta.url)));
const catalog=json('data/aircrafts/manifest.json').aircrafts;
const config=json(catalog.find(e=>e.aircraft_id==='angel-f3a').config_path);

test('a pose survives the trip closely enough to draw',()=>{
  const f=prepare(config,{speed:25});f.grounded=false;f.damage.load(5);f.angularVelocity.set(1.234,-8.5,20);
  const s=readState(packState(f,123456));
  assert.equal(s.time,123456);assert.equal(s.damage,5);
  assert(new Vector3(...s.p).distanceTo(f.position)<.001);
  assert(new Quaternion(...s.q).angleTo(f.quaternion)<.001);
  assert(new Vector3(...s.v).distanceTo(f.velocity)<.01);assert(new Vector3(...s.w).distanceTo(f.angularVelocity)<.002);
  assert.equal(s.flags&WRECKED,0);assert.equal(s.flags&ON_GROUND,0);
});
test('poses from strangers are checked',()=>{
  const good=()=>new DataView(packState(prepare(config,{speed:20}),1));
  assert(readState(good().buffer));
  for(const spoil of [d=>d.setUint8(0,9),d=>d.setUint8(1,SEATS),d=>d.setFloat32(8,NaN,true),d=>d.setFloat32(12,1e9,true),d=>[20,22,24,26].forEach(i=>d.setInt16(i,0,true))]){
    const d=good();spoil(d);assert.equal(readState(d.buffer),null);
  }
  assert.equal(readState(new ArrayBuffer(3)),null);assert.equal(readState('{}'),null);
});

// Flies a manoeuvre here and watches it there: 20 poses a second, late, some lost.
function watch(command,seconds,{late=150,lost=.02}={}){
  const f=prepare(config,{speed:25}),track=new PeerTrack(),post=[],errors=[];let worst=0,before,random=1;
  const dice=()=>{random=random*16807%2147483647;return random/2147483647;};
  const steps=Math.round(seconds/FLIGHT_STEP);
  for(let i=0;i<steps;i++){
    const now=i*FLIGHT_STEP*1000;
    f.step(FLIGHT_STEP,{gearDown:true,highRate:true,gyro:0,throttle:.6,...command(f,now/1000)},{});
    if(i%12===0&&dice()>lost)post.push({at:now+late+dice()*30,state:readState(packState(f,now))});
    while(post.length&&post[0].at<=now)track.push(post.shift().state,now);
    if(i%4||!track.sample(now,4*FLIGHT_STEP))continue;
    if(now>800){
      errors.push(track.position.distanceTo(f.position));
      // Movement on screen compared with the real movement in the same time.
      if(before)worst=Math.max(worst,Math.abs(track.position.distanceTo(before.p)-f.position.distanceTo(before.f)));
    }
    before={p:track.position.clone(),f:f.position.clone()};
  }
  errors.sort((a,b)=>a-b);return {typical:errors[errors.length>>1],most:errors[Math.floor(errors.length*.95)],jump:worst};
}
test('another aircraft is drawn where it really is, without jumps',()=>{
  const level=watch((pilot=>f=>pilot(f))(levelPilot()),5),loop=watch(()=>({pitch:.55,throttle:1}),3);
  const roll=watch((f,t)=>({roll:Math.floor(t)%2?-1:1}),5);
  for(const [name,r,most] of [['level',level,.05],['loop',loop,.45],['roll',roll,.5]]){
    if(process.env.SHOW)console.log(name,r);
    assert(r.most<most,name+' off by '+r.most.toFixed(3)+' m');
    assert(r.jump<.12,name+' jumps '+r.jump.toFixed(3)+' m in one picture');
  }
});
test('a late joiner meets the same gusts',()=>{
  const first=new SharedGusts(99),late=new SharedGusts(99),a={},b={};
  for(let t=0;t<600;t+=FLIGHT_STEP*7)first.seek(t);
  for(let t=600;t<640;t+=.1){
    first.seek(t);late.seek(t);
    for(const kind of ['gust','random'])assert.deepEqual(first.apply(a,47,4,kind),late.apply(b,47,4,kind));
  }
});
test('the field clock trusts the quickest answer',()=>{
  let t=1000;const clock=new FieldClock(()=>t);
  t=1400;clock.answer(1000,50200);t=2040;clock.answer(2000,51020);
  assert.equal(Math.round(clock.now),51040);
  t=3300;clock.answer(3000,52290);assert(Math.abs(clock.now-52300)<1);
});
test('name bubbles never cover each other and stay on screen',()=>{
  const items=[0,3,20,45,790,798].map((x,i)=>({x:x===0?2:x,y:300+i*6,w:90+i*12}));
  arrange(items,800);
  for(const a of items){
    assert(a.left>=0&&a.left+a.w<=800);assert(a.top+24<=a.y,'sits above its aircraft');
    for(const b of items)if(a!==b)assert(a.left+a.w<=b.left||b.left+b.w<=a.left||a.top+24<=b.top||b.top+24<=a.top);
  }
  assert.match(outline(100,-80,-31),/L0 0L/);assert.match(outline(100,-80,-91),/L\S+ -53L/,'short even when moved up');
});
test('every aircraft has a light model and every seat a colour',()=>{
  assert.equal(new Set(COLORS).size,SEATS);
  for(const {aircraft_id:id} of catalog)assert(existsSync(new URL('../assets/peers/'+id+'.glb',import.meta.url)),'run tools/build-peers.mjs for '+id);
});
