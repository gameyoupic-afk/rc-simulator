import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {clusterIndex,FarMesh} from '../src/aircraft/FarMesh.js';
import {Views} from '../src/Views.js';
import {surfaces} from '../src/airfields/Buildings.js';

test('the distant aircraft is far lighter, stays closed and hands the full mesh back',()=>{
  const aircraft=new THREE.Group(),mesh=new THREE.Mesh(new THREE.SphereGeometry(.5,160,120));aircraft.add(mesh);
  const full=mesh.geometry,index=clusterIndex(full);
  assert(index.length<full.index.count*.5&&index.length>300);
  assert(index.every(i=>i<full.attributes.position.count));
  const far=new FarMesh();far.collect(aircraft);far.begin();
  assert(mesh.geometry!==full&&mesh.geometry.attributes.position===full.attributes.position);
  far.end();assert.equal(mesh.geometry,full);
  far.begin();far.release();assert.equal(mesh.geometry,full);
});
test('the near plane leaves room for the aircraft and separates a pane from its wall',()=>{
  const near=(mode,camera,aircraft)=>Views.prototype.nearPlane.call(
    {mode,camera:{position:new THREE.Vector3(...camera)},station:new THREE.Vector3(0,1.7,0),orbit:{target:new THREE.Vector3()}},new THREE.Vector3(...aircraft));
  // Smallest depth step of a 24-bit buffer at a distance.
  const step=(d,n)=>d*d/(n*2**24);
  assert(step(500,near(1,[0,1.7,0],[80,20,0]))<.016);
  assert(step(300,near(2,[0,20,4.5],[0,20,0]))<.016);
  for(const d of [2,3,5,10])assert(near(1,[0,1.7,0],[d,1.7,0])<Math.max(.07,d-1));
  for(const d of [1.4,2.5,4.5])assert(near(2,[0,10,d],[0,10,0])<d-.8);
  assert(near(3,[0,.2,0],[0,.1,0])<=.1);
  const set=surfaces(false);
  assert(set.glass.polygonOffsetUnits<set.trim.polygonOffsetUnits&&set.trim.polygonOffsetUnits<0);
});
