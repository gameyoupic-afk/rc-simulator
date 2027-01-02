// Aircraft file as the game sees it, for tools and tests: by name or manifest path.
import fs from 'node:fs';
import {withBase} from '../src/aircraft/AircraftConfig.js';
export function aircraftConfig(name){
  const read=file=>JSON.parse(fs.readFileSync(new URL('../data/aircrafts/'+file,import.meta.url),'utf8'));
  const own=read(name.replace(/^.*\//,'').replace(/(\.json)?$/,'.json'));
  if(!own.based_on)return own;
  const base=read(own.based_on);
  return {...withBase(base,own),based_on_id:base.aircraft_id};
}
