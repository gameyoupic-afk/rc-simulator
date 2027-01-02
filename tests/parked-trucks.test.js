import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Scene,Vector3} from 'three';
import {createRunway,SAGOT_AIRFIELD} from '../src/airfields/SagotRiAirfield.js';
import {AirfieldSurfaceQuery} from '../src/airfields/AirfieldSurfaceQuery.js';
import {parkTrucks,truckPlaces,TRUCKS} from '../src/airfields/ParkedTrucks.js';
import {world} from '../src/airfields/SagotRiLayout.js';
import {zones} from '../src/airfields/SurveyData.js';

const FACTORY=new Vector3(zones[37][0],0,zones[37][1]);

const scene=new Scene(),runway=createRunway(scene,true),trucks=parkTrucks(runway),query=new AirfieldSurfaceQuery(scene);
const at=(u,v,y)=>{const [x,z]=world(u,v);return new Vector3(x,y,z);};
const sweep=(a,b)=>query.sweepObstacle(at(...a),at(...b));

test('three trucks stand abreast on the last metres of the factory end, noses away from it',()=>{
  assert.equal(trucks.children.length,3);
  const end=at(SAGOT_AIRFIELD.runway.lengthM/2,0,0),other=at(-SAGOT_AIRFIELD.runway.lengthM/2,0,0);
  assert(end.distanceTo(FACTORY)<other.distanceTo(FACTORY));
  trucks.children.forEach((truck,i)=>{
    const p=truck.getWorldPosition(new Vector3()),{u,v}=truckPlaces[i];
    assert(p.distanceTo(at(u,v,.135))<1e-6);
    const nose=new Vector3(0,0,1).transformDirection(truck.matrixWorld);
    assert(nose.dot(end.clone().sub(other).normalize())<-.9999);
    assert(u+TRUCKS.lengthM/2<SAGOT_AIRFIELD.runway.lengthM/2);
  });
});
test('a truck is solid exactly where it stands, although the runway lies at an angle',()=>{
  const {u}=truckPlaces[1],front=u-5.2;
  const hit=sweep([front-1,0,1.5],[front+1,0,1.5]);
  assert(hit);assert(Math.abs(hit.t-.49)<.011,String(hit.t));
  assert(hit.normal.dot(at(1,0,0).sub(at(0,0,0)))<-.9999);
  // Between two trucks, above them, in front of and behind them the air is free.
  assert.equal(sweep([front-3,2,1.5],[u+8,2,1.5]),null);
  assert.equal(sweep([front-3,0,4.2],[u+8,0,4.2]),null);
  assert.equal(sweep([front-1,-6,1],[front-1,6,1]),null);
  assert(sweep([u,2,2.2],[u,1,2.2]));
  // Seen from above: the tank, the asphalt beside it.
  const over=query.sample(...world(u,0));assert.equal(over.surface,'obstacle');assert(over.height>3);
  assert.equal(query.sample(...world(u,2)).surface,'runway');
  assert.equal(query.sampleGround(...world(u,0)).surface,'runway');
});
test('the model matches its solid parts and stays light',()=>{
  for(const [name,most] of [['tank_truck',40000],['tank_truck_far',8000]]){
    const bytes=readFileSync(new URL('../assets/obstacles/'+name+'.glb',import.meta.url)),json=JSON.parse(bytes.subarray(20,20+bytes.readUInt32LE(12)));
    const {indices,attributes}=json.meshes[0].primitives[0],{min,max}=json.accessors[attributes.POSITION];
    assert(json.accessors[indices].count/3<most);
    assert(Math.abs(max[2]-min[2]-TRUCKS.lengthM)<.1);assert(Math.abs(min[1])<.03&&max[1]<4.05);
  }
});
