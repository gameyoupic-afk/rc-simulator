import test from 'node:test';
import assert from 'node:assert/strict';
import {Preferences,readSnapshot} from '../src/cloud/Preferences.js';
import {Profile} from '../src/cloud/Profile.js';

const device='sagot.tx.v1.Test controller';
const tx={mode:1,rate:90,expo:25,axis:{roll:2,pitch:1,yaw:0,throttle:3},
  reverse:{yaw:true},trim:{roll:0,pitch:0,yaw:0,throttle:0},calibration:{3:{min:-.9,max:1,center:.05}}};
const guest={
  length:3,key:i=>[device,'otherapp.secret','sagot.badges'][i],
  getItem:k=>k===device?JSON.stringify(tx):k==='sagot.badges'?'5':'SECRET'
};
test('only eligible guest settings seed a new player, never merge into another account',()=>{
  const store=new Preferences();
  store.connect(null,guest);
  assert.deepEqual(store.snapshot(),{version:1,values:{[device]:tx,'sagot.badges':5}});
  store.connect({version:1,values:{'sagot.stickMode':2}},guest);
  assert.equal(store.getItem(device),null);
  assert.equal(store.getItem('sagot.stickMode'),'2');
  assert.throws(()=>readSnapshot({version:1,values:{[device]:{...tx,axis:{...tx.axis,throttle:0}}}}));
  assert.throws(()=>readSnapshot({version:1,values:{[device]:{...tx,calibration:{3:{min:1,max:1,center:1}}}}}));
  assert.throws(()=>readSnapshot({version:2,values:{}}));
});

test('no automatic first upload, failed request stays dirty, stale writer cannot retry over a conflict',async()=>{
  const store=new Preferences(),states=[];
  let response={data:null,error:{message:'offline'}},writes=0;
  const table={insert(){writes++;return this;},update(){writes++;return this;},select(){return this;},
    eq(){return this;},maybeSingle(){return Promise.resolve(response);}};
  const profile=new Profile({from:()=>table},'pilot',store,s=>states.push(s));
  store.connect(null,guest);
  profile.start();
  store.setItem('sagot.stickMode','1');
  assert.equal(profile.timer,undefined);
  assert.equal(await profile.save(),false);
  assert.equal(states.at(-1),'error');
  assert.equal(profile.pending,1);
  response={data:{revision:1}};
  assert.equal(await profile.save(),true);
  assert.equal(profile.pending,0);
  store.setItem('sagot.stickMode','2');
  response={data:null,error:null};
  assert.equal(await profile.save(),false);
  assert.equal(states.at(-1),'conflict');
  assert.equal(await profile.save(),false);
  assert.equal(writes,3);
  profile.close();
});

test('changes while saving are flushed with the next revision',async()=>{
  const store=new Preferences(),writes=[];
  const table={insert({settings}){writes.push(settings);return this;},update({settings}){writes.push(settings);return this;},
    select(){return this;},eq(){return this;},maybeSingle(){return Promise.resolve({data:{revision:writes.length}});}};
  const profile=new Profile({from:()=>table},'pilot',store,()=>{});
  store.connect(null,guest);
  profile.start();
  const first=profile.save();
  store.setItem('sagot.stickMode','2');
  assert.equal(await first,true);
  assert.equal(profile.revision,2);
  assert.equal(writes[1].values['sagot.stickMode'],2);
  assert.equal(profile.pending,0);
  profile.close();
});
