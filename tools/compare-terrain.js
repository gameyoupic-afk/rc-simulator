import { readFileSync, writeFileSync } from 'node:fs';
import { SAGOT_AIRFIELD } from '../src/airfields/SagotRiAirfield.js';
import { world,zone,axis } from '../src/airfields/SagotRiLayout.js';
import { SAGOT_ZONE_DATA } from '../src/airfields/SagotRiZoneData.js';

// Compare source DSM elevations with photo anchors, before any in-scene fade.
// Horizontal frame and raster registration are the same as tools/crop_dem.py.
const {latitude,longitude}=SAGOT_AIRFIELD.origin;
const angle=latitude*Math.PI/180;
const k=1-0.00669438*Math.sin(angle)**2;
const east=Math.PI/180*6378137*Math.cos(angle)/Math.sqrt(k);
const south=Math.PI/180*6378137*(1-0.00669438)/k**1.5;
const bytes=readFileSync(new URL('../assets/terrain/sagot-glo30.bin',import.meta.url));
const h=(i,j)=>bytes.readInt16LE(2*(321*j+i))/10;
function sample(x,z) {
  const col=x/30+160,row=z/30+160;
  const i=Math.floor(col),j=Math.floor(row),a=col-i,b=row-j;
  return (1-b)*((1-a)*h(i,j)+a*h(i+1,j))+b*((1-a)*h(i,j+1)+a*h(i+1,j+1));
}
const rows=['id,label,approx_x_m,approx_z_m,approx_latitude,approx_longitude,DSM_EGM2008_m,DSM_vs_runway_m'];
function point(id,label,coords) {
  const [x,z]=world(...coords);
  const value=sample(x,z);
  rows.push([id,'"'+label.replaceAll('"','""')+'"',x.toFixed(1),z.toFixed(1),(latitude-z/south).toFixed(6),
    (longitude+x/east).toFixed(6),value.toFixed(1),(value-sample(0,0)).toFixed(1)].join(','));
}
point('origin','Runway reference',[0,0]);
for(const {id,label} of SAGOT_ZONE_DATA)point(id,label,zone(id));
for(const t of [-120,-36,0,114,120])point('deck'+t,'Provisional bridge station',axis(t));
writeFileSync(new URL('../docs/airfields/anchor-dsm.csv',import.meta.url),rows.join('\n')+'\n');
