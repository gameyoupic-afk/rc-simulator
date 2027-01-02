import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {finalStage} from '../src/LoadingScreen.js';
const file=path=>new URL('../'+path,import.meta.url);

test('the loading pictures are there and small',()=>{
  for(const name of ['scene','steam']){
    const bytes=fs.readFileSync(file('assets/loading/'+name+'.webp'));
    assert.equal(bytes.toString('latin1',8,12),'WEBP');
    assert(bytes.length<400000,name+': the loading screen must not slow loading down');
  }
  assert(fs.readFileSync(file('index.html'),'utf8').includes('./assets/loading/scene.webp'));
});
test('the last stretch follows the download and stays below done',()=>{
  assert.equal(finalStage(),60);
  assert.equal(finalStage(NaN),60);
  assert(finalStage(.5)>finalStage(.2));
  assert.equal(finalStage(1,true),98);
});
