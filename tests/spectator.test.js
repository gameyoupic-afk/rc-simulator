import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Gaze,WIDE,CLOSEST,LOW,HIGH} from '../src/spectator/Gaze.js';
import {fishCake,sheetPath,ODEN} from '../src/spectator/Treats.js';
import {SimField} from '../src/net/SimField.js';

const none={roll:0,pitch:0,yaw:0},run=(g,stick,seconds,zoom=0,target=null)=>{for(let i=0;i<seconds*60;i++)g.update(1/60,{...none,...stick},zoom,target);return g;};
// Right of the gaze in world axes, looking along (sin yaw, cos yaw): yaw gets smaller.
test('the sticks turn the head the way they are pushed',()=>{
  for(const stick of [{roll:1},{yaw:1}]){const g=run(new Gaze(),stick,.5);assert(g.yaw<-.3,'to the right '+g.yaw);}
  assert(run(new Gaze(),{roll:-1},.5).yaw>.3);
  // Forward on the stick, or arrow up, is a negative pitch command.
  assert(run(new Gaze(),{pitch:-1},.5).pitch>.3);assert(run(new Gaze(),{pitch:1},.5).pitch<-.2);
  assert.equal(run(new Gaze(),{pitch:-1},9).pitch,HIGH);assert.equal(run(new Gaze(),{pitch:1},9).pitch,LOW);
});
test('a centred stick with a little play leaves the gaze alone',()=>{
  const g=run(new Gaze(),{roll:.03,pitch:-.03},5);assert(Math.abs(g.yaw)<1e-6&&Math.abs(g.pitch-.05)<1e-6);assert(!g.moved);
});
test('the throttle zooms, and a close view turns more slowly',()=>{
  const wide=run(new Gaze(),{},2),close=run(new Gaze(),{},2,1);
  assert(Math.abs(wide.fov-WIDE)<.5);
  assert(Math.abs(Math.tan(WIDE*Math.PI/360)/Math.tan(close.fov*Math.PI/360)-CLOSEST)<.2);
  run(wide,{roll:1},.4);run(close,{roll:1},.4,1);assert(Math.abs(close.yaw)<.4*Math.abs(wide.yaw));
});
test('following keeps the aircraft in view until the stick is moved',()=>{
  const g=new Gaze();let t=0;
  for(let i=0;i<240;i++){t+=1/60;g.update(1/60,none,0,{yaw:.6*t,pitch:.3,distance:60});}
  assert(Math.abs(g.yaw-.6*t)<.02,'off by '+(g.yaw-.6*t));assert(Math.abs(.3-g.pitch)*180/Math.PI<g.fov/2);
  g.update(1/60,{...none,roll:.8},0,{yaw:.6*t,pitch:.3,distance:60});assert(g.moved);
});
test('bites take the fish cake off the top',()=>{
  const top=n=>{const g=fishCake(n);g.computeBoundingBox();assert(!g.attributes.position.array.some(Number.isNaN));return g.boundingBox.max.y;};
  const heights=[6,4.4,2.8,1.3].map(top);for(let i=1;i<4;i++)assert(heights[i]<heights[i-1]-.015);
  assert(Math.abs(sheetPath(0)[1]-ODEN.from)<1e-9);
});
test('a spectator has no seat among the pilots',()=>{
  const field=new SimField({catalog:[{ready:true,aircraft_id:'a'}],onChange(){},onState(){}});
  field.watch=true;field.open();assert.equal(field.slot,-1);assert.equal(field.roster.size,5);assert(!field.roster.has(0));field.close();
  field.watch=false;field.open();assert.equal(field.slot,0);assert.equal(field.roster.size,6);field.close();
});
test('both hands come with the relaxed shape that the knit follows',()=>{
  const file=readFileSync(new URL('../assets/spectator/hands.glb',import.meta.url)),json=JSON.parse(file.subarray(20,20+file.readUInt32LE(12)));
  assert.deepEqual(json.nodes.map(n=>n.name),['hand_cup','hand_stick']);
  for(const m of json.meshes)assert('_REST' in m.primitives[0].attributes);
  assert(file.length<700000);
});
