import assert from 'node:assert/strict';
import test from 'node:test';
import {readFile} from 'node:fs/promises';
import { profiles, aircraftVoice, sourceAtPilot, SoundPath } from '../src/audio/Acoustics.js';
import { windMix, gustMix } from '../src/audio/FieldAmbience.js';
import {aircraftConfig} from '../tools/aircraft-config.mjs';

test('wind starts quietly at 4 m/s and stays attenuated in a strong gust',()=>{
  for(const speed of [-1,0,2.2,3.99]) assert.equal(windMix(speed),0);
  assert(windMix(4)>0&&windMix(4)<windMix(6));
  assert(windMix(6)<windMix(9));
  assert.equal(windMix(19),.4);
});

test('a gust is heard only while it blows, and louder when stronger',()=>{
  const mix=(speedMps,gustMps)=>gustMix({speedMps,gustMps});
  assert.equal(mix(10,0),0);
  assert.equal(mix(9,-2),0);
  assert.equal(mix(2.2,1.1),0); // below the audible 4 m/s
  assert(mix(8,2)>0&&mix(8,2)<mix(8,4));
  assert.equal(mix(10,5),1);
});

test('prop mix trims both harmonics and wash without retuning the EDF',()=>{
  assert.equal(profiles.prop.mix,.45);
  assert.equal(profiles.edf.mix,1);
});

const origin={x:0,y:0,z:0},right={x:1,z:0};
const sample=(x,vx=0,throttle=1,type='prop',crashed=false)=>sourceAtPilot({
  position:{...origin,x},velocity:{...origin,x:vx},rpm:profiles[type].rated*throttle,
  power:{throttle},crashed
},origin,right,profiles[type]);

test('pilot hears an approaching aircraft higher, then lower after the pass',()=>{
  for(const type of ['prop','edf']){
    const left=sample(-50,35,1,type),right=sample(50,35,1,type);
    assert(left.hz>profiles[type].rated/60&&right.hz<profiles[type].rated/60);
    assert(left.pan<0&&right.pan>0);
    assert.equal(left.gain,right.gain);
    assert.equal(sample(0,0,0,type).gain,0);
    assert.equal(sample(10,0,1,type,true).gain,0);
  }
});

test('range darkens and attenuates the motor independently from power',()=>{
  const near=sample(5),far=sample(200),low=sample(5,0,.25);
  assert(far.gain<near.gain*.1&&far.cutoff<near.cutoff*.4);
  assert.equal(far.hz,near.hz);
  assert(low.hz<near.hz&&low.gain<near.gain&&low.wash<near.wash);
  assert.equal(near.hz*2,10000/30);
  assert.equal(sample(5,0,1,'edf').hz*12,7200);
});

test('wavefronts at 343 m arrive a second later, interpolate and clear on restart',()=>{
  const path=new SoundPath();
  assert.equal(path.receive(0,sample(343)),null);
  assert.equal(path.receive(.1,sample(343,0,0)),null);
  assert.equal(path.receive(1,sample(343)).gain,sample(343).gain);
  assert(Math.abs(path.receive(1.05,sample(343)).gain/sample(343).gain-.5)<.00001);
  path.reset();
  assert.equal(path.receive(2,sample(5)),null);
  for(let i=1;i<2000;i++)path.receive(2+i/60,sample(5));
  assert(path.frames.length<=2);
});

const plane=(type,diameter,span,blades)=>aircraftVoice(type,{aircraft_physics:{geometry:{wingspan_m:span},
  propulsion:type==='edf'?{fan_diameter_m:diameter,fan_blades:blades}:{prop_diameter_m:diameter,prop_blades:blades}}},10000);
// Share of tone level at or above the blade rate's second harmonic, and below the blade rate.
const upper=(v,blades)=>v.tones.filter(([k])=>k>=2*blades).reduce((s,[,a])=>s+a,0)/v.tones.reduce((s,[,a])=>s+a,0);
const growl=(v,blades)=>v.tones.filter(([k])=>k<blades).reduce((s,[,a])=>s+a,0);

test('size moves propeller and duct timbre steadily from sharp to heavy',()=>{
  for(const [type,blades,sizes] of [['prop',4,[[.13,.6],[.2,.9],[.267,1.07],[.3556,1.4],[.56,2.2],[.7,2.8]]],
    ['edf',12,[[.05,.7],[.064,.9],[.07,1.05],[.09,1.4],[.12,1.9]]]]){
    const voices=sizes.map(([d,span])=>plane(type,d,span,blades));
    voices.slice(1).forEach((large,i)=>{
      const small=voices[i];
      assert(large.center<small.center&&large.bright<small.bright&&large.air<small.air&&large.bodyHz<small.bodyHz);
      assert(upper(large,blades)<upper(small,blades)&&growl(large,blades)>growl(small,blades));
      assert(large.body>=small.body&&large.mix>small.mix);
    });
    for(const v of voices)for(const [k,level] of v.tones)assert(Number.isInteger(k)&&level>0&&level<.6);
  }
});

test('every catalogued aircraft gets its voice from its own data, at true pitch',async()=>{
  const read=async path=>JSON.parse(await readFile(new URL('../'+path,import.meta.url)));
  const voice={};
  for(const entry of (await read('data/aircrafts/manifest.json')).aircrafts){
    const config=aircraftConfig(entry.config_path),p=config.aircraft_physics.propulsion,fan=p.type==='EDF';
    const v=voice[entry.aircraft_id]=aircraftVoice(fan?'edf':'prop',config,9000);
    assert(Number.isFinite(v.weight)&&Object.values(v).flat(2).every(Number.isFinite),entry.aircraft_id);
    assert(v.tones.some(([k])=>k===(fan?p.fan_blades:p.prop_blades)));
    assert.equal(v.rated,9000);
  }
  const small=voice.fms_p51_voodoo_1100mm_4s,large=voice.fms_f4u_corsair_1400mm;
  assert(small.weight<-.3&&Math.abs(voice['angel-f3a'].weight)<.01&&large.weight>.3);
  assert(small.center>1.6*large.center);
});
