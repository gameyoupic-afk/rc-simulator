import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {solarPosition} from '../src/environment/SolarPosition.js';
import {DynamicEnvironment} from '../src/environment/DynamicEnvironment.js';

const field={latitude:37.151573,longitude:126.742989};
// Geometric positions from PyEphem (VSOP87), without refraction.
const reference=[['2027-01-02T05:00Z',26.796,201.492],['2027-01-02T06:40Z',16.052,223.390],['2026-12-21T23:30Z',6.991,126.563],
  ['2027-03-20T08:30Z',13.860,258.965],['2027-06-21T09:30Z',14.797,288.419],['2027-06-20T21:00Z',7.468,66.178],
  ['2027-09-23T03:00Z',52.427,169.469],['2027-11-03T07:00Z',16.002,236.263]];
test('the sun stands where an astronomical almanac puts it',()=>{
  for(const [when,altitude,azimuth] of reference){
    const p=solarPosition(Date.parse(when),field.latitude,field.longitude);
    assert(Math.abs(p.azimuth-azimuth)<.03,[when,p.azimuth]);
    // Refraction lifts a low sun by up to 0.13 degrees at these heights.
    assert(p.altitude-altitude>-.02&&p.altitude-altitude<.15,[when,p.altitude]);
  }
});
test('the scene light uses Korean wall time, with east at +X and north at -Z',()=>{
  const sun=new THREE.DirectionalLight(),env=new DynamicEnvironment({...field,sunLight:sun,hemisphereLight:new THREE.HemisphereLight()});
  const {solarAzimuthDeg}=env.update(new Date(Date.UTC(2027,0,2,15,40)));
  assert(Math.abs(solarAzimuthDeg-223.39)<.05);
  assert(sun.position.x<0&&sun.position.z>0);
  const azimuth=(Math.atan2(sun.position.x,-sun.position.z)*180/Math.PI+360)%360;
  assert(Math.abs(azimuth-solarAzimuthDeg)<1e-6);
  env.update(new Date(Date.UTC(2027,0,2,9)));assert(sun.position.x>0);
});
