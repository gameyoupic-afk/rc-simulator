// Picks contact points on the real aircraft skin and writes them into the
// aircraft configuration. Run again whenever a model changes:
//   node tools/contact-points.mjs
import fs from 'node:fs';
import {Vector3} from 'three';
import {ConfiguredFlight} from '../src/core/ConfiguredFlight.js';
import {regionOf} from '../src/aircraft/DamageRig.js';
import {aircraftFiles,bodyVertices,thin} from './mesh-points.mjs';

const SPACING=.065; // below the kerb width, so no gap is wide enough to straddle it
for(const name of Object.keys(aircraftFiles)){
  const url=new URL('../data/aircrafts/'+name+'.json',import.meta.url),text=fs.readFileSync(url,'utf8'),config=JSON.parse(text);
  if(config.based_on)continue; // uses the points of the aircraft it is based on
  const f=new ConfiguredFlight(config),region=regionOf(f),cg=f.cg;
  // The wheels stand for legs and gear doors, until a broken leg leaves its stub.
  const isGear=p=>/^Gear_|_Wheel$/.test(p.node),all=bodyVertices(name,config);
  const stub=p=>'stub'+f.wheels.map((w,i)=>[Math.hypot(p.x-w.arm.x,p.z-w.arm.z),i]).sort((a,b)=>a[0]-b[0])[0][1];
  const skin=[false,true].flatMap(gear=>thin(all.filter(p=>isGear(p)===gear),.008).map(p=>({p,part:region(p.x,p.y,p.z)}))
    .filter(s=>!s.part.startsWith('wheel')&&s.part!=='prop').map(s=>gear?{p:s.p,part:stub(s.p)}:s));
  const chosen=[],take=s=>{if(!chosen.includes(s))chosen.push(s);};
  // Extremes of every part first: they decide how it lies on flat ground.
  for(const part of new Set(skin.map(s=>s.part))){
    const own=skin.filter(s=>s.part===part);
    for(let x=-1;x<=1;x++)for(let y=-1;y<=1;y++)for(let z=-1;z<=1;z++)if(x||y||z){
      const d=new Vector3(x,y,z),best=own.reduce((a,b)=>b.p.dot(d)>a.p.dot(d)?b:a);
      if(chosen.every(c=>c.part!==part||c.p.distanceTo(best.p)>.02))take(best);
    }
  }
  const kind=s=>s.part.startsWith('stub')?s.part:'';
  const apart=(a,b)=>kind(a)===kind(b)?a.p.distanceTo(b.p):Infinity;
  const far=s=>Math.min(...chosen.map(c=>apart(c,s)));
  let distance=skin.map(far);
  for(;;){
    let i=0;for(let k=1;k<skin.length;k++)if(distance[k]>distance[i])i=k;
    if(distance[i]<SPACING)break;
    take(skin[i]);distance=distance.map((d,k)=>Math.min(d,apart(skin[i],skin[k])));
  }
  const top=Math.max(...skin.filter(s=>!s.part).map(s=>s.p.y));
  const rows=chosen.map(({p,part})=>JSON.stringify([part||(p.y>top-.03&&Math.abs(p.x)<.06?'canopy':'body'),...[p.x+cg.x,p.y+cg.y,p.z+cg.z].map(v=>+v.toFixed(3))]));
  const field='"airframe_hull": [\n        '+rows.join(',\n        ')+'\n      ],\n      ';
  const clean=text.replace(/"airframe_hull": \[\n[\s\S]*?\n {6}\],\n {6}/,'');
  const next=clean.replace('"cg_offset_xyz"',field+'"cg_offset_xyz"');
  if(next===clean)throw Error('cannot place points in '+name);
  JSON.parse(next);fs.writeFileSync(url,next);console.log(name,rows.length,'points');
}
