import test from 'node:test';
import assert from 'node:assert/strict';
import {flatten,roadField,OUTSIDE} from '../src/airfields/RoadField.js';

const at=(map,x,z)=>{
  const {data,n,cell}=map.userData,i=Math.round(x/cell+n/2-.5),j=Math.round(z/cell+n/2-.5);
  return [...data.slice((j*n+i)*4,(j*n+i)*4+4)];
};
test('traced lanes flatten to their end points, one run per move',()=>{
  const runs=flatten('M0 0L10 0 20 5M1 1Q5 9 30 1C40 0 50 9 60 7');
  assert.equal(runs.length,2);
  assert.deepEqual(runs[0],[[0,0],[10,0],[20,5]]);
  assert.deepEqual(runs[1].at(-1),[60,7]);
  assert(runs[1].length>6&&runs[1].every(p=>p.every(Number.isFinite)));
});
test('distances across a road are even, signed and hidden under later parcels',()=>{
  const roads=[{points:[[-90,0],[90,0]],half:5,paved:true},{points:[[0,-90],[0,90]],half:4,paved:true},{points:[[-90,40],[90,40]],half:3,paved:false}];
  const map=roadField(roads,100,x=>x>60,400);
  for(const z of [-3.25,-.75,1.25,4.75]){
    const [r,g,b]=at(map,-40,z);
    assert(Math.abs(r-z)<1e-5&&Math.abs(g-(5-Math.abs(z)))<1e-5&&b===1,[r,g,z]);
  }
  assert.equal(at(map,.25,.25)[2],0,'no paint inside the junction');
  assert.equal(at(map,-40,20)[1],OUTSIDE);
  assert.equal(at(map,70,.25)[1],OUTSIDE);
  assert(at(map,-40,40.25)[3]>.9&&at(map,-40,46)[3]<0);
});
