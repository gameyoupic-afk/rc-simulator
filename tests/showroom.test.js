import test from 'node:test';
import assert from 'node:assert/strict';
const query={matches:false};
globalThis.matchMedia=()=>query;
const {Showroom,TURN_SECONDS,SAME_DISTANCE_M}=await import('../src/Showroom.js');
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

test('aircraft are seen from one distance, and a much larger one still fits',()=>{
  query.matches=false;
  for(const [width,height] of [[1920,1080],[1280,720],[844,390]]){
    Object.assign(globalThis,{innerWidth:width,innerHeight:height});
    const at=span=>{const {room}=make();room.span=span;room.frame({x:0,y:0,z:0,isVector3:true});return room;};
    assert.equal(at(1.05).distance,at(1.4).distance);
    for(const span of [SAME_DISTANCE_M,2.4,4]){
      const room=at(span),{camera}=room;
      // Wing seen square on, nose level: both tips stay inside the free slot.
      const visible=2*room.distance*Math.tan(camera.fov*Math.PI/360)*width/height*room.slot.width;
      assert(span<visible,`${span} m in ${visible} m`);
    }
  }
});
