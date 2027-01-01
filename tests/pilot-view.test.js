import test from 'node:test';
import assert from 'node:assert/strict';
import {Box3,PerspectiveCamera,Quaternion,Vector3} from 'three';
import {PoseTrack} from '../src/core/PoseTrack.js';
import {GazeTracker} from '../src/core/GazeTracker.js';
import {FLIGHT_STEP} from '../src/core/PhysicsClock.js';
import {Views} from '../src/Views.js';
import {BinocularView,belowSight,inSight} from '../src/aircraft/FlightEffects.js';

const canvas=()=>({addEventListener(){},removeEventListener(){},setPointerCapture(){},style:{},clientHeight:1080,
  getRootNode:()=>({addEventListener(){},removeEventListener(){}})});
// Small deterministic generator for timer and frame-callback delays.
const noise=seed=>()=>(seed=(seed*16807)%2147483647)/2147483647;

// Level pass along the runway, 60 Hz display, physics dispatched by a timer
// that the browser delays. Returns the aircraft's on-screen x (NDC) per frame.
function pass({speed=28,offset=35,hz=60,seconds=5,sampled=true}){
  const flight={position:new Vector3(),quaternion:new Quaternion(),velocity:new Vector3(speed,0,0)};
  const camera=new PerspectiveCamera(42,16/9,.05,14000),views=new Views(camera,canvas(),flight);
  const start=views.station.clone().add(new Vector3(-speed*seconds/2,12,-offset));
  const pose=t=>({position:start.clone().addScaledVector(new Vector3(speed,0,0),t),quaternion:flight.quaternion});
  const track=new PoseTrack(),random=noise(7),xs=[];
  flight.position.copy(start);views.set(1);track.record(0,pose(0));
  let done=0;
  for(let n=1;n<seconds*hz;n++){
    const ms=n/hz,now=ms+.0005+.003*random();
    // Newest completed step: a late timer leaves the state 0-2 steps behind.
    const lag=sampled?0:2*FLIGHT_STEP*random();
    while((done+1)*FLIGHT_STEP<=now-lag){done++;track.record(done*FLIGHT_STEP,pose(done*FLIGHT_STEP));}
    if(sampled)track.sample(ms-FLIGHT_STEP,flight.position,flight.quaternion);
    else flight.position.copy(pose(done*FLIGHT_STEP).position);
    views.update(1/hz);camera.updateMatrixWorld();
    xs.push(flight.position.clone().project(camera).x);
  }
  return xs;
}
// Frame-to-frame reversal of the on-screen motion, in pixels at 1920 wide.
const shake=xs=>Math.max(...xs.slice(12).map((x,i)=>Math.abs(x-2*xs[i+11]+xs[i+10])*960));

test('the drawn pose advances evenly although physics steps arrive unevenly',()=>{
  const uneven=shake(pass({sampled:false})),even=shake(pass({}));
  assert(uneven>5,'the old presentation visibly shakes: '+uneven);
  assert(even<.5,'sampled presentation: '+even);
  for(const hz of [75,120,144])assert(shake(pass({hz}))<.5);
});

test('a fast low pass stays near the middle of the pilot view',()=>{
  for(const [speed,offset] of [[28,35],[45,35],[45,60]]){
    const xs=pass({speed,offset}).slice(30);
    assert(Math.max(...xs.map(Math.abs))<.12,speed+' m/s at '+offset+' m: '+Math.max(...xs.map(Math.abs)));
  }
});

test('gaze tracking has no lag at constant rate and ignores frame rate',()=>{
  const run=hz=>{
    const gaze=new GazeTracker();
    for(let n=1;n<=2*hz;n++)gaze.update(1.2*n/hz,1/hz);
    return gaze.angle;
  };
  assert(Math.abs(run(60)-2.4)<1e-6);
  assert(Math.abs(run(30)-run(144))<1e-6);
});

test('an overhead pass turns the gaze around without overshoot',()=>{
  const gaze=new GazeTracker();gaze.snap(.02);
  let previous=.02;
  for(let n=0;n<120;n++){
    const angle=gaze.update(3.1,1/60);
    assert(angle>=previous-1e-9&&angle<=3.1+1e-3);previous=angle;
  }
  assert(Math.abs(gaze.angle-3.1)<.001);
  assert.equal(gaze.update(0,0),gaze.angle);
});

test('pose history interpolates, clamps and reports when it is empty',()=>{
  const track=new PoseTrack(4),p=new Vector3(),q=new Quaternion();
  assert.equal(track.sample(0,p,q),false);
  for(let i=0;i<6;i++)track.record(i,{position:new Vector3(i*10,0,0),quaternion:new Quaternion()});
  track.sample(4.25,p,q);assert(Math.abs(p.x-42.5)<1e-9);
  track.sample(0,p,q);assert.equal(p.x,20);
  track.sample(9,p,q);assert.equal(p.x,50);
  track.clear();assert.equal(track.sample(4,p,q),false);
});

test('binoculars skip only plants that stay under the sight line',()=>{
  const eye=new Vector3(0,1.6,0),box=(x0,x1,top)=>new Box3(new Vector3(x0,-1,-5),new Vector3(x1,top,5));
  assert(belowSight(box(-5,5,1.2),eye,.05));
  assert(!belowSight(box(-5,5,1.8),eye,.05),'taller than the eye, around the pilot');
  assert(belowSight(box(10,20,1.9),eye,.05));
  assert(!belowSight(box(10,20,3),eye,.05));
  assert(!belowSight(box(-5,5,1.2),eye,-.01),'aircraft at or below eye level');
});

test('binoculars keep plants that reach into the sight line',()=>{
  const eye=new Vector3(10,1.6,0),spread=.03;
  assert(inSight([40,1,1],eye,50,0,spread));
  assert(!inSight([40,5,1],eye,50,0,spread),'beside the view');
  assert(!inSight([-20,0,1],eye,50,0,spread),'behind the pilot');
  assert(inSight([-20,0,1, 40,1.5,1],eye,50,0,spread));
});

test('the binocular inset opens at 50 m and closes below 47 m',()=>{
  const frame={hidden:true,getBoundingClientRect:()=>({left:0,top:0,bottom:10,width:16,height:10})};
  const renderer={domElement:{getBoundingClientRect:()=>({left:0,bottom:90,width:160,height:90})},shadowMap:{autoUpdate:true},
    getSize:v=>v.set(160,90),getScissorTest:()=>false,getViewport(){},getScissor(){},setScissorTest(){},setScissor(){},
    setViewport(){},clear(){},render(){}};
  const view=new BinocularView(renderer,null,frame),views={mode:1,station:new Vector3()};
  const open=d=>{view.render(views,{position:new Vector3(d,2,0)},true);return !frame.hidden;};
  assert.deepEqual([45,49,51,48,46,49].map(open),[false,false,true,true,false,false]);
});
