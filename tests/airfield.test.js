import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Scene } from 'three';
import { createRunway, SAGOT_AIRFIELD } from '../src/airfields/SagotRiAirfield.js';
import { createSagotRiEnvironment } from '../src/airfields/SagotRiEnvironment.js';
import { AirfieldSurfaceQuery } from '../src/airfields/AirfieldSurfaceQuery.js';
import { axis, world, zone, bridge, local } from '../src/airfields/SagotRiLayout.js';

const scene = new Scene();
const field = createSagotRiEnvironment(scene);
const runway = createRunway(scene);
const query = new AirfieldSurfaceQuery(scene);
const sample = (p, h=250) => query.sample(...world(...p),h);
const below = t => sample(axis(t),0.5).surface;

test('runway asphalt is unobstructed from threshold to threshold',()=>{
  for(let u=-170;u<=170;u+=2) {
    for(const v of [-6.95,0,6.95]) assert.equal(sample([u,v]).surface,'runway');
  }
  assert.equal(sample([0,15]).surface,'water');
  assert.equal(sample([0,-15]).surface,'grass');
});

test('Namyang bridge grade, skew and modelled water crossing',()=>{
  const group = field.getObjectByName('Namyang river bridge (approximate placement)');
  assert.ok(Math.abs(133-group.rotation.y*180/Math.PI-88.2)<1e-7);
  assert.equal(bridge.overallLengthM,325);
  for(const t of [-119,0,119]) assert.equal(sample(axis(t)).surface,'bridge');
  for(const t of [-135,135]) {
    const ramp=sample(axis(t));
    assert.equal(ramp.surface,'road');
    assert.ok(ramp.height>0.065 && ramp.height<bridge.deckTopM);
    assert.ok(ramp.normal.y>0.96 && ramp.normal.y<1);
  }
  assert.equal(below(-36.01),'wetland');
  for(let t=-35.99;t<114;t+=0.5) assert.equal(below(t),'water');
  assert.equal(below(113.99),'water');
  assert.equal(below(114.01),'wetland');
});

test('water, island, sandbars, roads and hill samples',()=>{
  for(const id of [5,6,8,11,12,20,27,36]) assert.equal(sample(zone(id)).surface,'water');
  for(const p of [[126,32],[173,46],zone(9)]) assert.equal(sample(p).surface,'ground');
  assert.ok(Math.abs(sample(zone(17)).height-50)<1);
  assert.equal(sample([400,180]).surface,'road');
});

test('crossroad spans both sides of the formation and kerbs stay outside asphalt',()=>{
  for(const side of [-1,1]) {
    assert.equal(sample([-191.75,side*41]).surface,'road');
    assert.equal(sample([0,side*7.08]).surface,'concrete');
    assert.equal(sample([0,side*8]).surface,'rough');
  }
  assert.ok(Math.abs(sample([0,0]).height-0.135)<1e-6);
});

test('windsock mouth stays at the pole while the tip extends downwind',()=>{
  const sock=runway.userData.windsock;
  const points=sock.getObjectByName('Windsock cloth').geometry.attributes.position;
  sock.userData.update(0,{speedMps:0});
  const slack=points.getZ(0);
  const fixed=points.getZ(points.count-1);
  sock.userData.update(3,{speedMps:7});
  assert.ok(points.getZ(0)>slack+0.7);
  assert.equal(points.getZ(points.count-1),fixed);
});

test('marked lineup faces right from the wetland shoulder with windsock 5 m to the right opposite the pilot',()=>{
  const {u,v,pilotV,windsockV}=SAGOT_AIRFIELD.lineup;
  const mast=runway.userData.windsock.getWorldPosition(runway.position.clone());
  const [along,across]=local(mast.x,mast.z);
  assert.ok(Math.abs(along-u-5)<1e-6 && Math.abs(across-windsockV)<1e-6);
  assert.ok(pilotV>v && v>0 && windsockV<0);
  assert.equal(sample([u,pilotV]).surface,'rough');
  assert.equal(sample([u,windsockV]).surface,'rough');
  assert.equal(sample([u+5,windsockV]).surface,'obstacle');
  for(let offset=0;offset<=120;offset+=2) {
    for(const wing of [-.61,.61]) assert.equal(sample([u+offset,v+wing]).surface,'runway');
  }
});

test('windsock follows the downwind vector with inertia across north and freezes on pause',()=>{
  const mast=runway.userData.windsock;
  const angle=()=>mast.rotation.y+runway.rotation.y;
  mast.userData.update(0,{directionDeg:350,speedMps:3});
  const start=angle();
  const wind={directionDeg:10,speedMps:3};
  mast.userData.update(.02,wind,.02);
  assert.ok(angle()<start&&angle()>start-.35);
  const paused=angle();
  mast.userData.update(.02,wind,0);
  assert.equal(angle(),paused);
  for(let i=2;i<=100;i++)mast.userData.update(i*.02,wind,.02);
  assert.ok(Math.abs(Math.sin(angle())+Math.sin(Math.PI/18))<1e-5);
});
