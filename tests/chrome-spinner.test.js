import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {BufferAttribute,BufferGeometry} from 'three';
import {bladeRoots,chromeMaterial,spinnerRadius,turnedSpinner} from '../src/aircraft/ChromeSpinner.js';
import {readMesh} from '../tools/seal-voodoo.mjs';
import {aircraftConfig} from '../tools/aircraft-config.mjs';

const part=(bytes,name)=>{
  const mesh=readMesh(bytes,readMesh(bytes).json.nodes.findIndex(n=>n.name===name)),g=new BufferGeometry();
  g.setAttribute('position',new BufferAttribute(mesh.position,3));
  g.setAttribute('normal',new BufferAttribute(mesh.normal??new Float32Array(mesh.position.length),3));
  return g.setIndex(Array.from(mesh.index));
};
for(const file of ['fms_voodoo_1100mm','fms_dago_red_1100mm'])test(file+': the turned chrome spinner follows the scan and has no dents',()=>{
  const config=aircraftConfig('data/aircrafts/'+file+'.json'),m=config.model_asset,{hub_xyz:hub,chrome_profile_m:profile}=m.visual_propeller;
  const bytes=fs.readFileSync(new URL('../assets/models/'+m.file,import.meta.url)),scan=part(bytes,'Spinner'),blades=part(bytes,'Propeller');
  const radius=spinnerRadius(profile),p=scan.attributes.position,off=[];
  for(let i=0;i<p.count;i++){
    const x=p.getX(i)-hub[0],y=p.getY(i)-hub[1],z=p.getZ(i);
    // Away from the four blades and the hollow back.
    if(Math.abs(Math.abs(x)-Math.abs(y))>.022&&z<-.436)off.push(Math.abs(Math.hypot(x,y)-radius(z)));
  }
  off.sort((a,b)=>a-b);assert(off.length>50&&off[off.length>>1]<.0015,'median '+off[off.length>>1]);
  const turned=turnedSpinner(profile,hub),{position:q,normal:n}=turned.attributes;
  assert(turned.index.count<6000);
  for(let i=0;i<q.count;i++){
    const x=q.getX(i)-hub[0],y=q.getY(i)-hub[1],r=Math.hypot(x,y);
    assert(r<.037);if(r>.004)assert((x*n.getX(i)+y*n.getY(i))/r>0);
    assert(n.getZ(i)<.05);
  }
  const count=blades.index.count,roots=bladeRoots(scan,blades,profile,hub,config.aircraft_physics.propulsion.prop_blades);
  assert(roots.attributes.position.count>100&&blades.index.count>count*.7&&blades.index.count<count);
});
test('a copied chrome material keeps its reflections',()=>{
  const copy=chromeMaterial().clone(),shader={fragmentShader:'#include <envmap_physical_pars_fragment>'};
  copy.onBeforeCompile(shader);
  assert.match(shader.fragmentShader,/trees/);assert.equal(copy.customProgramCacheKey(),'chrome');
});
