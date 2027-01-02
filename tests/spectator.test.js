import test from 'node:test';
import assert from 'node:assert/strict';
import {Color} from 'three';
import {statSync} from 'node:fs';
import {Gaze,WIDE,CLOSEST,LOW,HIGH} from '../src/spectator/Gaze.js';
import {ITEMS,place,daylight} from '../src/spectator/SpectatorHand.js';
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
test('a spectator has no seat among the pilots',()=>{
  const field=new SimField({catalog:[{ready:true,aircraft_id:'a'}],onChange(){},onState(){}});
  field.watch=true;field.open();assert.equal(field.slot,-1);assert.equal(field.roster.size,5);assert(!field.roster.has(0));field.close();
  field.watch=false;field.open();assert.equal(field.slot,0);assert.equal(field.roster.size,6);field.close();
});
test('the cut end of the sleeve never shows, whatever the window or the movement',()=>{
  for(const item of Object.keys(ITEMS))for(const aspect of [.46,.75,1.33,1.78,2.4])for(let up=0;up<=1;up+=.1){
    const p=place(item,up,aspect),half=p.size*ITEMS[item].shape/2;
    // Lag, breath and tilt at their largest, for both lower corners.
    for(const turn of [p.turn-.046,p.turn+.046])for(const side of [-1,1]){
      const y=p.y+.035-p.size/2*Math.cos(turn)+side*half*Math.sin(turn);
      assert(y<-.5,`${item} ${aspect} ${up.toFixed(1)} ${y.toFixed(3)}`);
    }
  }
});
test('daylight leaves the photograph alone, night darkens it',()=>{
  const light=(sun,sky)=>daylight({color:new Color(1,.97,.9),intensity:sun},{color:new Color(.8,.9,1),intensity:sky},new Color());
  assert(light(4,1).g>.9);assert(Math.max(...light(0,.15).toArray())<.2);
});
test('every picture is there and small',()=>{
  for(const {pictures} of Object.values(ITEMS))for(const name of pictures)assert(statSync(new URL('../assets/spectator/'+name+'.webp',import.meta.url)).size<200000);
});
