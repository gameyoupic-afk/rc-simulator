import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {Object3D} from 'three';
import {AircraftLights,brightness,glowSize} from '../src/aircraft/AircraftLights.js';
import {ConfiguredPowertrain} from '../src/physics/ConfiguredPowertrain.js';

const config=JSON.parse(fs.readFileSync(new URL('../data/aircrafts/fms_f4u_corsair_1400mm.json',import.meta.url)));
test('Corsair lamps: red left, green right, white ahead; they go dark with a lost wing or an empty pack',()=>{
  const {lights}=config.model_asset,rig=new AircraftLights(new Object3D(),lights),parts=new Set();
  const nav=side=>lights.find(l=>l.kind==='navigation'&&Math.sign(l.xyz[0])===side).color;
  assert(nav(-1).startsWith('#ff')&&nav(1).startsWith('#1aff'));
  const lit=battery=>{rig.update({battery,damage:{parts}});return rig.lamps.map(l=>l.sprite.visible);};
  assert(lit(1).every(Boolean));parts.add('left');
  assert.deepEqual(lit(1),lights.map(l=>l.part!=='left'));assert(!lit(0).some(Boolean));
  assert.equal(brightness('landing',1),1);assert.equal(brightness('landing',-.2),0);
  assert.equal(brightness('navigation',0),1);assert.equal(brightness('navigation',-1),0);
  assert(glowSize(.034,100)>glowSize(.034,5));
});
test('Corsair pack gives full power until it is nearly used and never falls far below the ESC cut-off',()=>{
  const m=new ConfiguredPowertrain(config),p=config.aircraft_physics.propulsion;let late,low=99;
  for(let i=0;i<240*170;i++){const s=m.update(1,0,1/240);if(s.capacityUsed<.8)late=s.currentA;low=Math.min(low,s.voltageV);}
  assert(late>45,'current at 80% used '+late);assert(low>p.battery_cutoff_v-.3,'lowest '+low);
});
