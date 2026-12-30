import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {makeHeights} from '../src/airfields/SurveyHeights.js';
import {controls,zones,zoneData,objects,datum,inferred} from '../src/airfields/SurveyData.js';
import {Scene} from 'three';
import {crossing} from '../src/airfields/SurveyStructures.js';
import {AirfieldSurfaceQuery} from '../src/airfields/AirfieldSurfaceQuery.js';

const data=readFileSync(new URL('../assets/terrain/sagot-glo30.bin',import.meta.url));
const elevation=makeHeights(new DataView(data.buffer,data.byteOffset,data.length));

test('review map keeps the 39th summit distinct from the forest and zone 20 dry',()=>{
  assert.equal(controls.length,49);
  assert.equal(zones.length,40);
  assert.equal(zones[20][2],'논');
  assert.deepEqual(zones[39].slice(0,2),[-630,-325]);
  assert.equal(inferred.size,22);
  assert.equal(objects.length,11);
  for(const i of [8,20,21,22,23,24,25,26,27,28,29,30,31,32]){
    const [x,z,h]=controls[i];
    assert(Math.abs(elevation(x,z)-datum-h)<.16,'H'+i);
  }
});

test('bridge deck, arch clearance and river remain distinct surfaces',()=>{
  const scene=new Scene();
  crossing(scene);
  scene.userData.sampleTerrain=()=>({height:datum-2,surface:'water'});
  const query=new AirfieldSurfaceQuery(scene);
  assert.equal(query.sample(97,370).surface,'obstacle');
  const deck=query.sample(97,370,4);
  assert.equal(deck.surface,'bridge');
  assert(Math.abs(deck.height-datum-3)<.001);
  assert.equal(query.sample(97,370,0).surface,'water');
});

test('zone labels retain separate height samples and structure references',()=>{
  assert.equal(zoneData.length,39);
  const used=new Set();
  for(const [i,site] of zoneData.entries()){
    assert.equal(site.id,i+1);
    assert.equal(site.label,zones[site.id][2]);
    assert.ok(site.note&&site.source);
    for(const sample of site.heights){
      assert.equal(sample.inferred,inferred.has(sample.index));
      assert.equal(sample.relativeM,controls[sample.index][2]);
      used.add(sample.index);
    }
    for(const index of site.structures)assert.ok(objects[index]>0);
  }
  // Remaining height points belong to runway, pilot, windsock and levee.
  assert.deepEqual(controls.map((_,i)=>i).filter(i=>!used.has(i)),[0,1,2,9,10,48]);
  assert.equal(zoneData[38].heights[0].relativeM,93);
  assert.equal(zoneData[19].label,'논');
});
