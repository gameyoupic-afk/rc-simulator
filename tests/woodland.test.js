import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {addWoodland,crownGeometry,inFrontStand,leafSpray} from '../src/airfields/SurveyWoodland.js';
import {world} from '../src/airfields/SagotRiLayout.js';
import {vegetationUniforms} from '../src/airfields/SagotRiVegetation.js';

test('woodland changes only the frontal viewing sector',()=>{
  function visible(u,v){
    const [x,z]=world(u,v);
    return inFrontStand([x,0,z,12]);
  }
  assert(visible(-64,-250));
  assert(!visible(-64,180));
  assert(!visible(-450,-160));
  assert(!visible(320,-140));
});

test('each crown profile has tapered branch geometry and a cheaper distant mesh',()=>{
  const silhouettes=new Set();
  for(let id=0;id<7;id++){
    let n=Infinity;
    for(const level of [0,1,2]){
      const g=crownGeometry(id,level);
      const {position,normal,uv,shade}=g.attributes;
      for(const a of [position,normal,uv,shade]){
        assert.equal(a.count,position.count);
        assert(a.array.every(Number.isFinite));
      }
      assert(uv.array.some(x=>x<0)&&uv.array.some(x=>x>0));
      assert(g.index.array.every(i=>i<position.count));
      assert(g.index.count<n);n=g.index.count;
      g.computeBoundingBox();
      assert(g.boundingBox.min.y<0&&g.boundingBox.max.y>.88);
      if(!level)silhouettes.add(g.boundingBox.max.toArray().join());
    }
  }
  assert.equal(silhouettes.size,7);
  const map=leafSpray(),pixels=map.image.data;
  let solid=0;
  for(let k=3;k<pixels.length;k+=4)if(pixels[k])solid++;
  assert(solid>5000&&solid<44000);
});

test('one unchanged collision envelope per tree at every level, with shared wind',()=>{
  const root=new THREE.Group(),rows=Array.from({length:160},(_,i)=>
    [-180-i,.77+i/50,-80-i,8+i%6,10+i%5,0x557034,.34,.92]);
  addWoodland(root,rows);
  root.updateMatrixWorld(true);
  const expected=rows.map(([x,y,z,w,h])=>[x,z,w*.49,w*.49,y+h*.89]);
  const boxes=[];
  const camera=new THREE.PerspectiveCamera();
  for(const lod of root.children){
    assert.equal(lod.levels.length,3);
    const first=lod.levels[0].object;
    for(const {object} of lod.levels){
      assert.equal(object.instanceMatrix,first.instanceMatrix);
      assert(object.matrixWorld.equals(new THREE.Matrix4()));
      boxes.push(...(object.userData.collisionBoxes??[]));
    }
    const radius=first.boundingSphere.radius;
    for(const [d,i] of [[0,0],[radius+60,1],[600,2]]){
      camera.position.copy(lod.position);camera.position.x+=d;camera.updateMatrixWorld();
      lod.update(camera);
      assert.equal(lod.getCurrentLevel(),i);
      const shown=lod.children.filter(o=>o.visible);
      if(i){assert.equal(shown.length,1);continue;}
      // Around the camera each tree picks its own detail; none is lost or doubled.
      assert.equal(shown.reduce((n,o)=>n+o.count,0),first.count);
      const p=new THREE.Vector3(),m=new THREE.Matrix4();
      for(const o of shown)for(let k=0;k<o.count;k++){
        o.getMatrixAt(k,m);p.setFromMatrixPosition(m);
        assert.equal(p.distanceTo(camera.position)<55,o.geometry===first.geometry);
      }
    }
  }
  assert.deepEqual(boxes.sort((a,b)=>b[0]-a[0]),expected);
  const shader={uniforms:{},vertexShader:THREE.ShaderLib.lambert.vertexShader,fragmentShader:THREE.ShaderLib.lambert.fragmentShader};
  root.children[0].levels[0].object.material.onBeforeCompile(shader);
  assert.equal(shader.uniforms.vegetationWind,vegetationUniforms.vegetationWind);
  assert.equal(shader.uniforms.vegetationTime,vegetationUniforms.vegetationTime);
});
