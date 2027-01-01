import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {TIPS,finalStage} from '../src/LoadingScreen.js';
const file=path=>new URL('../'+path,import.meta.url);
const {aircrafts}=JSON.parse(fs.readFileSync(file('data/aircrafts/manifest.json')));

test('every aircraft has a small loading picture (node tools/bake-loading.mjs <aircraft_id>)',()=>{
  for(const name of ['backdrop',...aircrafts.map(e=>e.aircraft_id)]){
    const bytes=fs.readFileSync(file('assets/loading/'+name+'.webp'));
    assert.equal(bytes.toString('latin1',8,12),'WEBP');
    assert(bytes.length<130000,name+': the loading screen must not slow loading down');
  }
});
test('the last stretch follows the download and stays below done',()=>{
  assert.equal(finalStage(),60);
  assert.equal(finalStage(NaN),60);
  assert(finalStage(.5)>finalStage(.2));
  assert.equal(finalStage(1,true),98);
});
test('tips fit their box',()=>{for(const [title,text] of TIPS)assert(title.length<=10&&text.length<=90,title);});
