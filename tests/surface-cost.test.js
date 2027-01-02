import test from 'node:test';
import assert from 'node:assert/strict';
import {BoxGeometry,DoubleSide,Mesh,MeshBasicMaterial,PlaneGeometry,Raycaster,Vector3} from 'three';
import {DropGrid} from '../src/airfields/DropGrid.js';
import {prepareRun} from '../tools/ground-probe.mjs';

test('the drop grid finds the same height and normal as a raycast',()=>{
  const hill=new PlaneGeometry(60,40,30,20);hill.rotateX(-Math.PI/2);
  const p=hill.attributes.position;for(let i=0;i<p.count;i++)p.setY(i,Math.sin(p.getX(i)*.3)*2+Math.cos(p.getZ(i)*.4));
  const shapes=[new Mesh(hill,new MeshBasicMaterial()),new Mesh(new BoxGeometry(8,1,90),new MeshBasicMaterial()),new Mesh(hill.clone().toNonIndexed(),new MeshBasicMaterial({side:DoubleSide}))];
  shapes[0].rotation.y=.4;shapes[1].rotation.set(.05,.8,0);shapes[2].scale.set(1,-1,1);
  const ray=new Raycaster(new Vector3(),new Vector3(0,-1,0),0,600),hit={};let found=0;
  for(const mesh of shapes){
    mesh.updateMatrixWorld(true);const grid=new DropGrid(mesh);
    for(let i=0;i<600;i++){
      const x=((i*37.31)%80)-40,z=((i*23.77)%80)-40;ray.ray.origin.set(x,250,z);
      const slow=ray.intersectObject(mesh)[0],fast=grid.drop(x,z,250,hit);
      assert.equal(!!fast,!!slow,[x,z].join());if(!fast)continue;found++;
      assert(Math.abs(fast.y-slow.point.y)<1e-6);
      assert(fast.normal.distanceTo(slow.face.normal.clone().transformDirection(mesh.matrixWorld))<1e-3||mesh===shapes[2]);
    }
  }
  assert(found>300,String(found));
});
test('contact points near the ground stay far below the time of a physics step',()=>{
  const f=prepareRun('angel_f3a',9,0,.2);for(let i=0;i<480;i++)f.step(1/240,{gyro:0});
  const t=performance.now();for(let i=0;i<480;i++)f.step(1/240,{gyro:0});
  const each=(performance.now()-t)/480;assert(each<1.2,each+' ms');
});
