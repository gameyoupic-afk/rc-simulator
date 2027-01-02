import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {matches,specText,categoryName,keyFigures} from '../src/AircraftPicker.js';
import {aircraftConfig} from '../tools/aircraft-config.mjs';
const file=path=>new URL('../'+path,import.meta.url);
const entries=JSON.parse(fs.readFileSync(file('data/aircrafts/manifest.json'))).aircrafts;

for(const entry of entries)test(entry.aircraft_id+': has what the thumbnail card shows',()=>{
  const bytes=fs.readFileSync(file(entry.thumbnail_path));
  assert.equal(bytes.toString('latin1',0,4)+bytes.toString('latin1',8,12),'RIFFWEBP');
  assert(bytes.length<60000,'thumbnail should stay small');
  assert(entry.short_name.length<=16);
  const config=aircraftConfig(entry.config_path);
  assert.match(entry.accent_color,/^#[0-9a-f]{6}$/);
  const figures=keyFigures({config});
  assert(figures[2][1]>.5&&figures[2][1]<3,'thrust ratio '+figures[2][1]);
  assert(figures[3][1]>20&&figures[3][1]<200,'wing loading '+figures[3][1]);
  assert.match(specText({config}),/^\d,\d{3} mm · \dS$/);
});
test('search ignores case, spaces and hyphens, and combines with the category',()=>{
  const find=(category,query)=>entries.filter(e=>matches(e,category,query)).map(e=>e.short_name);
  assert.equal(find('','').length,entries.length);
  assert.deepEqual(find('','p51'),['P-51 VOODOO','P-51 DAGO RED']);
  assert.deepEqual(find('','제트'),['VULCAN 70mm']);
  assert.deepEqual(find('F3A','vulcan'),[]);
  assert.equal(categoryName('GIANT_TRAINER'),'GIANT TRAINER');
});
