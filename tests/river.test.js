import {test} from 'node:test';
import assert from 'node:assert/strict';
import {appendReaches,reliefBed,reaches,limits} from '../src/airfields/SurveyRiver.js';
import {extent,waterLevels} from '../src/airfields/SurveyAtlas.js';
import {datum} from '../src/airfields/SurveyData.js';

test('distant river triangles face up and stay outside the approved field',()=>{
  const positions=[],uv=[],faces=[];
  appendReaches(positions,uv,faces);
  assert.ok(positions.length>0);
  assert.equal(uv.length,positions.length*2/3);
  for(let i=0;i<positions.length;i+=3){
    const [x,y,z]=positions.slice(i,i+3);
    assert.ok(x>=extent||z>=extent);
    assert.equal(y,datum+waterLevels[1]);
    assert.ok(reliefBed(x,z,10)<y);
  }
  for(let i=0;i<faces.length;i+=3){
    const [a,b,c]=faces.slice(i,i+3).map(k=>k*3);
    const area=(positions[b+2]-positions[a+2])*(positions[c]-positions[a])-
      (positions[b]-positions[a])*(positions[c+2]-positions[a+2]);
    assert.ok(area>0);
  }
});

test('outer river does not lower interior terrain or unrelated distant hills',()=>{
  for(const p of [[-630,-325],[611,563],[97,370],[1300,280],[0,-2100]])assert.equal(reliefBed(...p,16),16);
  for(const reach of reaches){
    for(let d=extent;d<=4800;d+=10){
      const [left,right]=limits(reach.sections,d);
      assert.ok(right-left>80);
    }
  }
});
