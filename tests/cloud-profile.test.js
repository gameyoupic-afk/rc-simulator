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

const reply=settings=>({from:()=>({select(){return this;},eq(){return this;},insert(v){settings.writes?.push(v.settings);return this;},
  update(v){settings.writes?.push(v.settings);return this;},maybeSingle:()=>Promise.resolve(settings.response)})});

test('nothing is uploaded unless asked, a failed save stays unsaved, a stale writer cannot retry over a conflict',async()=>{
  const store=new Preferences(),states=[],server={writes:[],response:{data:null,error:{message:'offline'}}};
  const profile=new Profile(reply(server),'pilot',store,s=>states.push(s));
  store.connect(null,guest);
  profile.start();
  assert.equal(states.at(-1),'first');
  store.setItem('sagot.stickMode','1');
  assert.equal(server.writes.length,0);
  assert.equal(await profile.save(),false);
  assert.equal(states.at(-1),'error');
  assert(profile.dirty);
  server.response={data:{revision:1}};
  assert.equal(await profile.save(),true);
  assert.equal(states.at(-1),'saved');
  assert(!profile.dirty);
  store.setItem('sagot.stickMode','2');
  assert.equal(states.at(-1),'dirty');
  // Back to the saved value: nothing left to save.
  store.setItem('sagot.stickMode','1');
  assert.equal(states.at(-1),'saved');
  store.setItem('sagot.stickMode','2');
  assert.equal(server.writes.length,2);
  server.response={data:null,error:null};
  assert.equal(await profile.save(),false);
  assert.equal(states.at(-1),'conflict');
  assert.equal(await profile.save(),false);
  assert.equal(server.writes.length,3);
  // Loading the newer save ends the conflict.
  server.response={data:{revision:5,settings:{version:1,values:{'sagot.stickMode':1}}}};
  await profile.load(guest);
  profile.start();
  assert.equal(states.at(-1),'saved');
  assert.equal(store.getItem('sagot.stickMode'),'1');
  profile.close();
});

test('changes made while saving stay unsaved until the next save',async()=>{
  const store=new Preferences(),states=[],server={writes:[],response:{data:{revision:1}}};
  const profile=new Profile(reply(server),'pilot',store,s=>states.push(s));
  store.connect(null,guest);
  profile.start();
  const first=profile.save();
  store.setItem('sagot.stickMode','2');
  assert.equal(await first,true);
  assert.equal(server.writes.length,1);
  assert.equal(server.writes[0].values['sagot.stickMode'],undefined);
  assert.equal(states.at(-1),'dirty');
  profile.close();
});

test('unsaved changes survive a reload by the game, only on top of the same save',async()=>{
  const server={response:{data:{revision:3,settings:{version:1,values:{'sagot.stickMode':1}}}}};
  const open=async(draft,user='pilot')=>{
    const store=new Preferences(),profile=new Profile(reply(server),user,store,()=>{});
    await profile.load(guest,draft);profile.start();
    return {store,profile};
  };
  const {store,profile}=await open();
  assert(!profile.dirty);
  store.setItem('sagot.stickMode','2');
  const draft=JSON.parse(JSON.stringify(profile.draft()));
  const again=await open(draft);
  assert.equal(again.store.getItem('sagot.stickMode'),'2');
  assert(again.profile.dirty);
  assert.equal((await open(draft,'other')).store.getItem('sagot.stickMode'),'1');
  server.response.data.revision=4;
  assert.equal((await open(draft)).store.getItem('sagot.stickMode'),'1');
});

test('values the game rewrites in its current format at start are not unsaved changes',async()=>{
  const store=new Preferences(),states=[];
  const profile=new Profile(reply({response:{data:{revision:1,settings:{version:1,values:{'sagot.wind':{speed:12,from:90,pattern:'gust'}}}}}}),'pilot',store,s=>states.push(s));
  await profile.load(guest);
  store.setItem('sagot.wind','{"from":90,"speed":10,"pattern":"gust"}');
  profile.start();
  assert.deepEqual(states,['saved']);
});
