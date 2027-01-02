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
  assert(fly(zoom,f,5,()=>0,0).at(-1)>.98,'taxi and the next takeoff keep it');
});

test('a gear-up low pass keeps the normal view',()=>{
  const low=fly(new LandingZoom(),state({gearExtension:0}),10,t=>Math.max(2,25-3*t),25);
  assert(Math.max(...low)<.001);
});

test('takeoff: close before the run, held until lift-off, released once in the climb',()=>{
  for(const climb of [1,2.5,6])for(const gear of [{retractable:true},{retractable:false}]){
    const f=state({grounded:true,gear}),zoom=new LandingZoom();
    assert.equal(zoom.update(f,1/60),zoom.amount);assert(zoom.amount<.01,'eases in, no cut');
    const out=fly(zoom,f,5+20/climb,t=>Math.max(0,(t-5)*climb),t=>Math.min(14,Math.max(0,5*(t-2.5))));
    assert(out[150]>.9,'ready before the throttle opens '+out[150]);
    assert(out[300]>.98,'lift-off');assert(zoom.run<.05);
    for(let i=301;i<out.length;i++)assert(out[i]<=out[i-1]+1e-3,'pumps at climb '+climb+' frame '+i);
    assert(out.at(-1)<.05,'climb-out '+out.at(-1));
  }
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
  assert(zoom.update(f,1/60)<.01);
});

test('the pilot view does not widen during a takeoff run, and a roll-out keeps the landing view',()=>{
  const z=LANDING_ZOOM.pilot;
  for(const d of [13,20,30,45])assert(losFrame(d,0,z,1).fov<=LANDING_ZOOM.run&&losFrame(d,0,z,0).fov>LANDING_ZOOM.run);
  const zoom=new LandingZoom(),f=state({grounded:true});
  fly(zoom,f,4,()=>0,10);assert(zoom.run>.95,'takeoff run');
  const land=new LandingZoom(),g=state();
  fly(land,g,14,approach);fly(land,g,2,()=>0,8);assert(land.run<.01&&land.amount>.95,'roll-out');
  fly(land,g,4,()=>0,0);assert(land.run>.95,'ready for the next takeoff');
});

test('the pilot view never widens on final until the aircraft is close',()=>{
  const far=losFrame(150,.05).fov;
  for(const d of [120,90,60,40,35])assert(losFrame(d,.02,LANDING_ZOOM.pilot,0,1).fov<=far+.5,d+' m');
  // Clearly larger than without the close-up, yet not so tight that a pass is lost.
  const gain=d=>Math.tan(losFrame(d,.02).fov*Math.PI/360)/Math.tan(losFrame(d,.02,LANDING_ZOOM.pilot,0,1).fov*Math.PI/360);
  assert(gain(30)>2&&gain(30)<2.8,'30 m: '+gain(30));assert(gain(60)>2,'60 m: '+gain(60));
});

test('the close-up keeps the horizon line in place and the aircraft in frame',()=>{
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
