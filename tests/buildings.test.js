import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import * as THREE from 'three';
import {Builder,house,factory,surfaces} from '../src/airfields/Buildings.js';

const build=(make,options)=>{const b=new Builder();make(b,{x:0,y:0,z:0,angle:0,sink:.5,seed:11,...options});return b.meshes(surfaces(false));};
test('buildings keep the surveyed footprint and height for collisions',()=>{
  for(let seed=1;seed<40;seed++)for(const [make,w,d,h] of [[house,15,10,5.6],[house,12,8,5],[factory,110,45,13.5]]){
    const box=new THREE.Box3();
    for(const mesh of build(make,{w,d,h,seed})){
      const g=mesh.geometry;
      for(const a of Object.values(g.attributes))assert(a.array.every(Number.isFinite));
      assert(g.index.array.every(i=>i<g.attributes.position.count));
      assert.equal(mesh.castShadow,!mesh.name.endsWith('glass'));
      box.union(new THREE.Box3().setFromObject(mesh));
    }
    assert(box.max.x<w/2+2&&box.min.x>-w/2-2&&box.max.z<d/2+2&&box.min.z>-d/2-2);
    assert(box.max.y<h+1.3&&box.max.y>h-.3&&box.min.y>=-.56,[box.max.y,h]);
  }
});
test('walls and pitched roofs face outwards',()=>{
  for(const mesh of build(factory,{w:40,d:20,h:8})){
    if(!mesh.name.endsWith('cladding'))continue;
    const {position:p,normal:n}=mesh.geometry.attributes;
    for(let i=0;i<p.count;i++)
      assert(p.getX(i)*n.getX(i)+p.getZ(i)*n.getZ(i)+(n.getY(i)>.5?8:0)>-.01);
  }
});
test('every listed picture exists and can be swapped by name',()=>{
  const folder=new URL('../assets/buildings/',import.meta.url),list=JSON.parse(readFileSync(new URL('materials.json',folder)));
  const set=surfaces(false);
  for(const [name,spec] of Object.entries(list)){
    assert(set[name]&&spec.metres>0);
    for(const file of [spec.map,spec.normalMap].filter(Boolean))assert(existsSync(new URL(file,folder)));
  }
});
