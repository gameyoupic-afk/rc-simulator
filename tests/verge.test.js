import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {createRunway,SAGOT_AIRFIELD} from '../src/airfields/SagotRiAirfield.js';
import {local} from '../src/airfields/SagotRiLayout.js';
import {addVerge} from '../src/airfields/SurveyVerge.js';

test('raised survey curb reaches the shoulder while keeping the runway contact plane',()=>{
  const runway=createRunway(new THREE.Scene(),true);
  const curb=runway.getObjectByName('Concrete edging');
  const asphalt=runway.getObjectByName('Runway asphalt and painted lines');
  const shoulder=runway.getObjectByName('Runway shoulders');
  const top=mesh=>mesh.position.y+mesh.geometry.parameters.height*.5;
  assert.ok(Math.abs(top(curb)-.135-SAGOT_AIRFIELD.kerb.heightM)<1e-6);
  assert.ok(Math.abs(top(asphalt)-.135)<1e-6);
  assert.ok(Math.abs(top(shoulder)+.065)<1e-6);
  assert.ok(top(curb)-curb.geometry.parameters.height<=top(shoulder));
});

test('near grass roots stay on dry outside margins and off the pavement',()=>{
  const root=new THREE.Group();
  addVerge(root,{ground:()=>-.105,kind:()=>0,water:x=>x>0});
  const matrix=new THREE.Matrix4(),p=new THREE.Vector3();
  assert.ok(root.children.length);
  let count=0;
  for(const m of root.children){
    assert.ok(m.isInstancedMesh&&m.userData.fineVerge);
    for(let i=0;i<m.count;i++){
      m.getMatrixAt(i,matrix);
      p.setFromMatrixPosition(matrix);
      const [,v]=local(p.x,p.z);
      assert.ok(p.x<=0&&Math.abs(v)>SAGOT_AIRFIELD.runway.asphaltWidthM/2+2.74);
      count++;
    }
  }
  assert.ok(count>1000);
});
