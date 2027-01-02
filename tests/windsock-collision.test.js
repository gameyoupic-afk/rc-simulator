import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {Scene,Vector3} from 'three';
import {createRunway} from '../src/airfields/SagotRiAirfield.js';
import {AirfieldSurfaceQuery} from '../src/airfields/AirfieldSurfaceQuery.js';
import {ConfiguredFlight} from '../src/core/ConfiguredFlight.js';

import {aircraftConfig} from '../tools/aircraft-config.mjs';

const folder=new URL('../data/aircrafts/',import.meta.url);
const configs=fs.readdirSync(folder).filter(n=>n!=='manifest.json').map(n=>aircraftConfig(n.replace('.json','')));
const fields=[true,false].map(survey=>{
  const scene=new Scene(),mast=createRunway(scene,survey).userData.windsock;
  mast.userData.update(0,{speedMps:6,directionDeg:0});
  return {mast,query:new AirfieldSurfaceQuery(scene),foot:mast.getWorldPosition(new Vector3())};
});
// Level flight towards -Z past a point, `side` metres to the right of it.
function pass({query},config,at,side,speed,height){
  const f=new ConfiguredFlight(config,query).reset(new Vector3(at.x+side,height,at.z+1.6),0);
  f.quaternion.identity();f.velocity.set(0,0,-speed);
  const events=[];for(let i=0;i<3.2/speed*240&&!f.crashed;i++){f.step(1/240,{gyro:0});events.push(...f.drainFeedback());}
  return {f,pole:events.some(e=>e.type==='pole'),cloth:events.some(e=>e.type==='cloth')};
}
test('no part of a wing slips past the windsock pole, and the damage grows with speed',()=>{
  for(const field of fields)for(const config of configs){
    const half=config.aircraft_physics.geometry.wingspan_m/2,seen=new Set();
    for(let k=-9;k<=9;k++){
      const side=k/10*half,r=pass(field,config,field.foot,side,20,2.5);
      assert(r.pole,config.aircraft_id+' side '+side.toFixed(2));assert(r.f.damage.level>=3,config.aircraft_id+' '+side+' '+r.f.damage.level);
      seen.add(pass(field,config,field.foot,side,3,2.5).f.damage.level);
    }
    assert([...seen].some(l=>l<4),'slow '+[...seen]);
    assert(!pass(field,config,field.foot,half+.3,20,2.5).pole);assert(!pass(field,config,field.foot,0,20,6.5).pole);
  }
});
test('the cloth slows an aircraft without breaking it, and swings aside',()=>{
  for(const field of fields){
    const middle=field.query.clothShape()[2].at;
    for(const config of configs){
      // Across the cloth, clear of the pole: fly along X instead.
      const run=q=>{const f=new ConfiguredFlight(config,q).reset(new Vector3(middle.x-2.5,middle.y,middle.z+.35),90);f.quaternion.setFromAxisAngle(new Vector3(0,1,0),-Math.PI/2);f.velocity.set(15,0,0);
        let cloth=null;for(let i=0;i<80;i++){f.step(1/240,{gyro:0});cloth??=f.drainFeedback().find(e=>e.type==='cloth');}return {f,cloth};};
      const hit=run(field.query),free=run(undefined),lost=free.f.velocity.length()-hit.f.velocity.length();
      assert(hit.cloth,config.aircraft_id);assert(lost>.3&&lost<8,config.aircraft_id+' lost '+lost);
      if(!hit.f.events.some(e=>e.type==='pole'))assert.equal(hit.f.damage.level,0,hit.f.damage.describe());
    }
    const before=field.query.clothShape()[3].at;
    field.mast.userData.windsockBody.hitCloth(new Vector3(15,0,0));
    let far=0;for(let i=1;i<300;i++){field.mast.userData.advance(i/60,{speedMps:6,directionDeg:0},1/60);far=Math.max(far,field.query.clothShape()[3].at.distanceTo(before));}
    assert(far>.4,String(far));assert(field.query.clothShape()[3].at.distanceTo(before)<.05);
  }
});
