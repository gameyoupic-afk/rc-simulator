import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {aircraftConfig} from '../tools/aircraft-config.mjs';
import {resolveConfig} from '../src/aircraft/AircraftConfig.js';
import {ConfiguredFlight} from '../src/core/ConfiguredFlight.js';
import {FLIGHT_STEP as dt} from '../src/core/PhysicsClock.js';
import {RateSettings,ratesKey} from '../src/input/RateSettings.js';
import {Transmitter} from '../src/input/Transmitter.js';
import {AircraftSwitches} from '../src/input/AircraftSwitches.js';

const raw=n=>JSON.parse(fs.readFileSync(new URL('../data/aircrafts/'+n,import.meta.url)));
const voodoo=aircraftConfig('fms_voodoo_1100mm'),dago=aircraftConfig('fms_dago_red_1100mm');
test('Dago Red uses the Voodoo\'s own numbers; only name and picture data are its own',async()=>{
  for(const key of ['aircraft_physics','default_tx_profile','performance_reference','coordinate_system'])assert.deepEqual(dago[key],voodoo[key]);
  assert.equal(raw('fms_dago_red_1100mm.json').aircraft_physics,undefined);
  assert.deepEqual(await resolveConfig(raw('fms_dago_red_1100mm.json'),async file=>raw(file)),dago);
  assert.equal(dago.based_on_id,voodoo.aircraft_id);assert.equal(voodoo.based_on_id,undefined);
});
test('take-off and a rolling pull-up come out the same to the last digit',()=>{
  const fly=c=>{const f=new ConfiguredFlight(c),path=[];
    for(let i=0;i<9/dt;i++){const t=i*dt;f.step(dt,{throttle:1,gyro:0,yaw:t<2?.3:0,pitch:t>2.5?.3:0,roll:t>7?.3:0,flap:t<4?1:0});
    if(i%60===0)path.push(...f.position,...f.quaternion,...f.velocity);}
    return path;};
  const a=fly(voodoo);assert.deepEqual(fly(dago),a);assert(a.some((y,i)=>i%10===1&&y>3),'airborne');
});
test('its transmitter settings start from the Voodoo\'s and then stand alone',t=>{
  const values=new Map(),old=globalThis.localStorage;t.after(()=>{globalThis.localStorage=old;});
  globalThis.localStorage={getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,v)};
  const v=new RateSettings(voodoo);v.set('expo','roll',55);
  const d=new RateSettings(dago);assert.equal(d.values.expo.roll,55);
  d.set('expo','roll',30);d.restore();
  assert.equal(new RateSettings(dago).values.expo.roll,d.defaults.expo.roll);
  assert.equal(new RateSettings(voodoo).values.expo.roll,55);assert(values.get(ratesKey).includes(dago.aircraft_id));
  const pad={index:0,id:'A',connected:true,axes:[0,0,0,0,0,0],buttons:Array.from({length:8},()=>({pressed:false,value:0}))};
  const tx=new Transmitter(null,new EventTarget(),()=>[pad]),s=new AircraftSwitches(tx,()=>true,new EventTarget());
  const on=c=>{tx.useAircraft(c.aircraft_id,c.based_on_id);s.load(pad);};
  on(voodoo);tx.selectDevice(pad);s.load(pad);tx.settings.trim.roll=4;tx.save();s.assign('gear','axis:5');
  on(dago);assert.deepEqual([tx.settings.trim.roll,s.mapping.gear],[4,'axis:5']);
  tx.settings.trim.roll=-2;tx.save();s.assign('gear','button:3');
  on(voodoo);assert.deepEqual([tx.settings.trim.roll,s.mapping.gear],[4,'axis:5']);
  on(dago);assert.deepEqual([tx.settings.trim.roll,s.mapping.gear],[-2,'button:3']);
});
