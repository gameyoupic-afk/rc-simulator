import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {t18sz} from '../src/radio/T18sz.js';
import {tx16s} from '../src/radio/Tx16s.js';
import {radioModels} from '../src/radio/RadioMonitor.js';
import {readSnapshot,Preferences} from '../src/cloud/Preferences.js';

const kinds=model=>Object.fromEntries(model.controls.filter(c=>c.kind).map(c=>[c.id,c.kind]));
const gltf=name=>{
  const data=readFileSync(new URL('../assets/radio/'+name,import.meta.url));
  return JSON.parse(data.toString('utf8',20,20+data.readUInt32LE(12)));
};

test('T18SZ switches follow page 16 of its manual',()=>{
  assert.deepEqual(kinds(t18sz),{SA:'3단',SB:'3단',SC:'3단',SD:'3단',SE:'3단',SF:'2단',SG:'3단',SH:'누름'});
  assert.deepEqual(t18sz.controls.filter(c=>!c.kind&&!c.stick).map(c=>c.id),['LD','RD','LS','RS']);
});

test('every lever in the GLB is a switch of its radio, and the sticks have pivots',()=>{
  for(const [model,file] of [[t18sz,'t18sz_web.glb'],[tx16s,'tx16s_web.glb']]){
    const {nodes}=gltf(file),names=nodes.map(n=>n.name);
    assert.deepEqual(names.filter(n=>n.startsWith('sw_')).map(n=>n.slice(3)).sort(),Object.keys(kinds(model)));
    assert.ok(names.includes('LCD'));
    for(const side of ['L','R'])assert.deepEqual(nodes.find(n=>n.name==='gimbal_'+side).children,[names.indexOf('stick_'+side)]);
  }
});

test('each pilot ID keeps its own radio, apart from the guest of the same PC',()=>{
  const key='sagot.radio.display.v1',pick=model=>({version:1,values:{[key]:{model,side:'right',size:'small'}}});
  for(const model of radioModels.keys())assert.equal(JSON.parse(readSnapshot(pick(model)).get(key)).model,model);
  assert.throws(()=>readSnapshot(pick('unknown')));
  const one=new Preferences(),two=new Preferences();
  one.connect(pick('tx16s-mkii'));two.connect(pick('t18sz'));
  one.setItem(key,JSON.stringify({model:'t18sz',side:'left',size:'small'}));
  assert.equal(one.snapshot().values[key].model,'t18sz');
  assert.equal(JSON.parse(two.getItem(key)).side,'right');
});
