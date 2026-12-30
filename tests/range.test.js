import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {addReedRange,vergeRow} from '../src/airfields/SurveyRange.js';
import {addWoodland} from '../src/airfields/SurveyWoodland.js';
import {world,local} from '../src/airfields/SagotRiLayout.js';
import {replaceCard} from '../src/airfields/SurveyReeds.js';
import {vegetationUniforms} from '../src/airfields/SagotRiVegetation.js';
import {land} from '../src/airfields/SurveyAtlas.js';

function row(u,v){
  const [x,z]=world(u,v);
  return [x,0,z,2,1,0x668844,.55,1];
}
test('range expansion preserves reviewed sector and clears both runway shoulders',()=>{
  const group=new THREE.Group();
  const terrain={kind:(x,z)=>local(x,z)[1]<-50?land.reed:0,ground:(x,z)=>x*.01,water:()=>0};
  addReedRange(group,terrain,[row(81,-80),row(61,225),row(-63,-42),row(0,3)]);
  assert.equal(group.userData.reedRange.beds,1);
  assert.equal(group.userData.reedRange.banks,1);
  assert(group.userData.reedRange.edge>2000);
  assert(!vergeRow(row(0,9))&&vergeRow(row(0,-12)));
  const m=new THREE.Matrix4(),point=new THREE.Vector3();
  let sides=0;
  group.updateMatrixWorld(true);
  for(const lod of group.children){
    let last=Infinity;
    for(const mesh of lod.children){
      assert(mesh.matrixWorld.equals(new THREE.Matrix4()));
      assert.equal(mesh.instanceMatrix,lod.children[0].instanceMatrix);
      assert(mesh.geometry.index.count<last);last=mesh.geometry.index.count;
      assert(mesh.geometry.attributes.normal.array.every(Number.isFinite));
      assert(!mesh.material.map);
    }
    const first=lod.children[0];
    const shader={uniforms:{},vertexShader:'',fragmentShader:''};
    first.material.onBeforeCompile(shader);
    assert.equal(shader.uniforms.vegetationWind,vegetationUniforms.vegetationWind);
    for(let i=0;i<first.count;i++){
      first.getMatrixAt(i,m);point.setFromMatrixPosition(m);
      const [x,y,z]=point.toArray(),[,v]=local(x,z);
      assert(!replaceCard([x,y,z]));
      assert(Math.abs(v)>10);
      if(Math.abs(v)<24)sides|=v<0?1:2;
      assert(Math.abs(y-(terrain.ground(x,z)-.022))<1e-5);
    }
  }
  assert.equal(sides,3);
});
test('outer trees and scrub keep one collision box each',()=>{
  const group=new THREE.Group();
  addWoodland(group,[row(-390,-140)],[row(200,300),row(-205,119)]);
  const boxes=[];group.traverse(o=>boxes.push(...o.userData.collisionBoxes??[]));
  assert.equal(boxes.length,3);
  assert.equal(group.userData.woodland.shrubs,2);
});
