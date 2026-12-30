import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {shadePlant,plantSurface} from '../src/airfields/PlantLighting.js';
import {tuft} from '../src/airfields/SurveyVerge.js';
import {vegetationUniforms} from '../src/airfields/SagotRiVegetation.js';
import {rootShade} from '../src/environment/VergeFloor.js';
import {world} from '../src/airfields/SagotRiLayout.js';

test('grass and waving reed shadows share their deformation, time and wind',()=>{
  for(const reed of [true,false]){
    const mesh=new THREE.InstancedMesh(tuft(),plantSurface(reed),1);
    shadePlant(mesh);
    assert(mesh.castShadow&&mesh.receiveShadow);
    const shaders=[mesh.material,mesh.customDepthMaterial].map(material=>{
      const shader={uniforms:{},vertexShader:'#include <begin_vertex>',fragmentShader:''};
      material.onBeforeCompile(shader);
      assert.equal(shader.uniforms.vegetationWind,vegetationUniforms.vegetationWind);
      assert.equal(shader.uniforms.vegetationTime,vegetationUniforms.vegetationTime);
      assert.match(shader.vertexShader,/transformed\.xz\+=flex/);
      return shader.vertexShader.split('#include <begin_vertex>')[1];
    });
    assert.equal(shaders[0],shaders[1]);
  }
});

test('bent leaves have stable seeds and no invalid triangles or normals',()=>{
  const a=tuft(),b=tuft(324);
  assert.deepEqual(a.attributes.position.array,tuft().attributes.position.array);
  assert.notDeepEqual(a.attributes.position.array,b.attributes.position.array);
  for(const g of [a,b]){
    assert(g.attributes.normal.array.every(Number.isFinite));
    assert(g.index.array.every(i=>i<g.attributes.position.count));
    g.computeBoundingBox();
    assert(g.boundingBox.min.y>=-.01&&g.boundingBox.max.y>.65);
  }
});

test('root occlusion follows runway axes, excludes duplicate LODs and leaves pavement clear',()=>{
  const group=new THREE.Group(),lod=new THREE.LOD();
  const [x,z]=world(-62,-14);
  for(let i=0;i<3;i++){
    const mesh=new THREE.InstancedMesh(tuft(),plantSurface(false),1);
    shadePlant(mesh);
    mesh.setMatrixAt(0,new THREE.Matrix4().makeTranslation(x,0,z));
    lod.addLevel(mesh,40*i);
  }
  group.add(lod);
  const {data,width,height}=rootShade(group).image;
  const sample=(u,v)=>data[Math.floor((v/96+.5)*height)*width+Math.floor((u/384+.5)*width)];
  assert(sample(-62,-14)>100&&sample(-62,-14)<160);
  assert.equal(sample(-62,14),0);
  assert.equal(sample(-62,0),0);
});
