import test from 'node:test';
import assert from 'node:assert/strict';
import {PerspectiveCamera,Quaternion,Vector3} from 'three';
import {LandingZoom,LANDING_ZOOM} from '../src/core/LandingZoom.js';
import {Views,losFrame} from '../src/Views.js';

const state=(o={})=>({time:0,agl:0,gearHeight:0,velocity:new Vector3(),quaternion:new Quaternion(),airspeed:0,
  grounded:false,crashed:false,gearExtension:1,gear:{retractable:true},performanceTargets:{stallCleanMps:7.5},...o});
// Flies height(t) and returns the close-up at every frame.
function fly(zoom,f,seconds,height,speed=13,hz=60){
  const out=[];
  for(let n=0;n<seconds*hz;n++){
    const t=n/hz;f.time+=1/hz;f.agl=Math.max(0,height(t));f.grounded=f.agl===0;
    const v=typeof speed==='function'?speed(t):speed;
    f.velocity.set(v,(Math.max(0,height(t+.01))-f.agl)/.01,0);f.airspeed=v;
    out.push(zoom.update(f,1/hz));
  }
  return out;
}
const approach=t=>25-1.8*t;

test('gear down and close to the ground moves in smoothly and holds through the roll-out',()=>{
  const zoom=new LandingZoom(),f=state();
  const down=fly(zoom,f,13,approach);
  assert(down[4*60]<.01,'still high');
  assert(down.at(-1)>.9,'at touchdown '+down.at(-1));
  for(let i=1;i<down.length;i++){
    assert(down[i]>=down[i-1]-1e-6,'never pumps on a steady approach');
    assert(down[i]-down[i-1]<.02,'no visible step');
  }
  assert(fly(zoom,f,4,()=>0,8).at(-1)>.98,'roll-out');
  assert(fly(zoom,f,5,()=>0,0).at(-1)<.01,'released at rest');
});

test('gear up, takeoff and climb-out keep the normal view',()=>{
  const pass=new LandingZoom(),low=fly(pass,state({gearExtension:0}),10,t=>Math.max(2,25-3*t),25);
  assert(Math.max(...low)<.001,'gear-up low pass');
  const takeoff=fly(new LandingZoom(),state(),14,t=>Math.max(0,(t-4)*2.5),t=>Math.min(14,4*t));
  assert(Math.max(...takeoff)<.08,'takeoff '+Math.max(...takeoff));
});

test('a go-around lets go of the close-up',()=>{
  const zoom=new LandingZoom(),f=state();
  assert(fly(zoom,f,12.5,approach).at(-1)>.8);
  assert(fly(zoom,f,4,t=>2.5+3*t).at(-1)<.1);
});

test('fixed gear: a landing counts, a fast low pass or a hover does not',()=>{
  const fixed=()=>state({gear:{retractable:false}});
  assert(fly(new LandingZoom(),fixed(),13,approach,12).at(-1)>.9);
  assert(Math.max(...fly(new LandingZoom(),fixed(),10,t=>Math.max(2,25-3*t),24))<.01);
  const hover=fixed();hover.quaternion.setFromAxisAngle(new Vector3(1,0,0),Math.PI/2);
  assert(Math.max(...fly(new LandingZoom(),hover,10,t=>Math.max(2,25-3*t),1))<.01);
});

test('same close-up at any frame rate; a restart or replay jump starts over',()=>{
  const end=hz=>fly(new LandingZoom(),state(),11,approach,13,hz).at(-1);
  assert(Math.abs(end(30)-end(144))<.02);
  const zoom=new LandingZoom(),f=state();fly(zoom,f,13,approach);
  f.time=0;f.grounded=true;f.agl=0;f.velocity.set(0,0,0);
  assert.equal(zoom.update(f,1/60),0);
});

test('zooming keeps the horizon line in place and the aircraft in frame',()=>{
  const horizon=(d,e,z)=>{const {fov,pitch}=losFrame(d,e,z);return -Math.tan(pitch)/Math.tan(fov*Math.PI/360);};
  for(const d of [20,40,80])assert(Math.abs(horizon(d,.02,1)-horizon(d,.02,LANDING_ZOOM.pilot))<1e-9);
  const canvas={addEventListener(){},removeEventListener(){},style:{},clientHeight:1080,
    getRootNode:()=>({addEventListener(){},removeEventListener(){}})};
  for(const mode of [1,2]){
    const f=state(),camera=new PerspectiveCamera(42,16/9,.05,14000);f.position=new Vector3();
    const views=new Views(camera,canvas,f);
    const at=t=>f.position.copy(views.station).add(new Vector3(-90+13*t,Math.max(.2,12-1.3*t)-1.7,-22));
    at(0);f.agl=12;views.set(mode);
    for(let n=0;n<600;n++){
      at(n/60);f.time=n/60;f.agl=Math.max(.2,12-1.3*f.time);f.velocity.set(13,-1.3,0);f.airspeed=13;
      views.update(1/60);camera.updateMatrixWorld();
      const s=f.position.clone().project(camera);
      if(n>30)assert(Math.abs(s.x)<.25&&Math.abs(s.y)<.85,'mode '+mode+' '+s.x+' '+s.y);
    }
    const amount=views.landing.amount,fov=camera.fov;assert(amount>.95);
    views.set(mode);assert.equal(views.landing.amount,amount,'switching cameras keeps it');
    assert(Math.abs(camera.fov-fov)<1);
  }
});
