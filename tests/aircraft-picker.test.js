import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {matches,specText,categoryName} from '../src/AircraftPicker.js';
const file=path=>new URL('../'+path,import.meta.url);
const entries=JSON.parse(fs.readFileSync(file('data/aircrafts/manifest.json'))).aircrafts;

for(const entry of entries)test(entry.aircraft_id+': has what the thumbnail card shows',()=>{
  const bytes=fs.readFileSync(file(entry.thumbnail_path));
  assert.equal(bytes.toString('latin1',0,4)+bytes.toString('latin1',8,12),'RIFFWEBP');
  assert(bytes.length<60000,'thumbnail should stay small');
  assert(entry.short_name.length<=16);
  const config=JSON.parse(fs.readFileSync(file(entry.config_path)));
  assert.match(specText({config}),/^\d,\d{3} mm · \dS$/);
});
test('search ignores case, spaces and hyphens, and combines with the category',()=>{
  const find=(category,query)=>entries.filter(e=>matches(e,category,query)).map(e=>e.short_name);
  assert.equal(find('','').length,entries.length);
  assert.deepEqual(find('','p51'),['P-51 VOODOO']);
  assert.deepEqual(find('','제트'),['VULCAN 70mm']);
  assert.deepEqual(find('F3A','vulcan'),[]);
  assert.equal(categoryName('GIANT_TRAINER'),'GIANT TRAINER');
});
