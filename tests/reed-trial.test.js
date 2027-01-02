import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {addReeds,reedGeometry,replaceCard} from '../src/airfields/SurveyReeds.js';
import {world} from '../src/airfields/SagotRiLayout.js';
import {vegetationUniforms} from '../src/airfields/SagotRiVegetation.js';
import {land} from '../src/airfields/SurveyAtlas.js';

function row(u,v){
  const [x,z]=world(u,v);
  return [x,0,z];
}
test('only replace reed and fringe cards within the reviewed forward sector',()=>{
  for(const pair of [[-63,-12],[-65,-51],[-20,-82]])assert(replaceCard(row(...pair)));
  for(const pair of [[-63,12],[-63,-7],[-120,-12],[-63,-124],[5,-22]])assert(!replaceCard(row(...pair)));
});
test('reed blades, folded leaves and panicles are indexed geometry with grounded roots',()=>{
  for(const type of ['sedge','marsh','plume','foliage']){
    const geo=reedGeometry(type,893);
    const {position,color,silk,normal}=geo.attributes;
    assert.equal(position.count,color.count);
    assert.equal(position.count,silk.count);
    assert(normal.array.every(Number.isFinite));
    assert(geo.index.array.every(i=>i<position.count));
    assert.equal(geo.index.count%3,0);
    geo.computeBoundingBox();
    assert(geo.boundingBox.min.y<=.001&&geo.boundingBox.max.y>.5);
    if(type==='plume')assert(silk.array.some(v=>v>.9));
    assert.deepEqual(position.array,reedGeometry(type,893).attributes.position.array);
  }
});
test('trial planting uses the original terrain surface and the live wind uniforms',()=>{
  const group=new THREE.Group();
  addReeds(group,{kind:(x,z)=>x<-75?land.reed:0,ground:(x,z)=>x*.001-z*.002});
  assert.equal(group.children.length,4);
  const pose=new THREE.Matrix4(),p=new THREE.Vector3();
  for(const lod of group.children){
    // Both levels place the same plants.
    const mesh=lod.levels[0].object,light=lod.levels[1].object;
    assert(light.instanceMatrix===mesh.instanceMatrix&&light.geometry.index.count<=mesh.geometry.index.count);
    assert(mesh.isInstancedMesh&&!mesh.material.map&&!mesh.material.alphaMap);
    for(let i=0;i<mesh.count;i++){
      mesh.getMatrixAt(i,pose);p.setFromMatrixPosition(pose);
      assert(Math.abs(p.y-(p.x*.001-p.z*.002-.02))<1e-5);
      assert(replaceCard(p.toArray()));
    }
    const shader={uniforms:{},vertexShader:THREE.ShaderLib.lambert.vertexShader,fragmentShader:THREE.ShaderLib.lambert.fragmentShader};
    mesh.material.onBeforeCompile(shader);
    assert.equal(shader.uniforms.vegetationTime,vegetationUniforms.vegetationTime);
    assert.equal(shader.uniforms.vegetationWind,vegetationUniforms.vegetationWind);
    assert.match(shader.vertexShader,/transformed\.xz\+=flex/);
  }
});
