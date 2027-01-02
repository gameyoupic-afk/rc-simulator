import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {ODEN,finalStage,odenEaten} from '../src/LoadingScreen.js';
const file=path=>new URL('../'+path,import.meta.url);
const {aircrafts}=JSON.parse(fs.readFileSync(file('data/aircrafts/manifest.json')));

const scenes=Object.keys(JSON.parse(fs.readFileSync(file('tools/bake-oden/scenes.json')))),html=fs.readFileSync(file('index.html'),'utf8');

test('every aircraft stands in every loading scene (see tools/bake-loading.mjs)',()=>{
  const ids=aircrafts.map(e=>e.aircraft_id);
  for(const name of ['steam',...scenes.flatMap(s=>[s,s+'-oden',...ids.map(id=>s+'-'+id)])]){
    const bytes=fs.readFileSync(file('assets/loading/'+name+'.webp'));
    assert.equal(bytes.toString('latin1',8,12),'WEBP');
    assert(bytes.length<260000,name+': the loading screen must not slow loading down');
  }
  const list=name=>html.match(new RegExp(name+"=(\\['[^\\]]+\\])"))[1].replaceAll("'",'"');
  assert.deepEqual(JSON.parse(list('scenes')),scenes);
  assert.deepEqual(JSON.parse(list('aircraft')).sort(),ids.sort(),'list the aircraft in index.html');
  const css=fs.readFileSync(file('src/loading-oden.css'),'utf8');
  for(const s of scenes)assert(css.includes('.scene-'+s+' .load-plane{'));
});
test('the last stretch follows the download and stays below done',()=>{
  assert.equal(finalStage(),60);
  assert.equal(finalStage(NaN),60);
  assert(finalStage(.5)>finalStage(.2));
  assert.equal(finalStage(1,true),98);
});
test('the oden disappears one by one and is gone with the last download',()=>{
  assert.equal(odenEaten(0),0);
  let last=0;
  for(let v=0;v<=100;v++){const n=odenEaten(v);assert(n===last||n===last+1);last=n;}
  assert(odenEaten(finalStage(1,false))<ODEN);
  assert.equal(odenEaten(finalStage(1,true)),ODEN);
  assert.equal(html.match(/<i style="--n:\d"><\/i>/g).length,ODEN);
});
