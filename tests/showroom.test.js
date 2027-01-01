import test from 'node:test';
import assert from 'node:assert/strict';
const query={matches:false};
globalThis.matchMedia=()=>query;
const {Showroom,TURN_SECONDS}=await import('../src/Showroom.js');
const gl={getExtension:()=>null};
const make=()=>{const pad={setPointerCapture(){pad.on=true;},hasPointerCapture:()=>!!pad.on};return {pad,room:new Showroom({getContext:()=>gl},pad)};};
const run=(room,seconds,fps)=>{for(let i=0;i<Math.round(seconds*fps);i++)room.advance(1/fps);};
const turned=(room,from)=>((room.yaw-from)%(2*Math.PI)+2*Math.PI)%(2*Math.PI);

test('the parked aircraft turns slowly one way, equally fast at any frame rate',()=>{
  assert(TURN_SECONDS>=40);
  for(const fps of [30,60,75]){
    const {room}=make(),from=room.yaw;run(room,10,fps);
    assert(Math.abs(turned(room,from)-2*Math.PI*10/TURN_SECONDS)<.01,String(fps));
  }
});
test('a drag holds the turn and it resumes by itself afterwards',()=>{
  const {room,pad}=make();
  pad.onpointerdown({pointerId:1});pad.onpointermove({pointerId:1,movementX:40,movementY:0});
  const held=room.yaw;run(room,6,60);assert.equal(room.yaw,held);
  pad.on=false;run(room,2,60);assert.equal(room.yaw,held);
  run(room,3,60);assert(turned(room,held)>.1);
});
test('reduced motion keeps the aircraft still',()=>{
  query.matches=true;const {room}=make(),from=room.yaw;run(room,5,60);assert.equal(room.yaw,from);query.matches=false;
});
