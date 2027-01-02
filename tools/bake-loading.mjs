// Collects what the loading screen's pictures are made of. The pictures
// themselves are path-traced from it by tools/bake-oden (Python).
//
// After adding an aircraft to the manifest or changing a model:
//   python3.13 -m venv /tmp/blender && /tmp/blender/bin/pip install bpy==5.3.1 pillow
//   CHROME_PATH=/path/to/chromium node tools/bake-loading.mjs <aircraft_id>
//   for s in evening morning day; do /tmp/blender/bin/python tools/bake-oden/render.py captures/oden $s <aircraft_id> 64; done
//   /tmp/blender/bin/python tools/bake-oden/compose.py captures/oden <aircraft_id>
// node writes the parked aircraft to captures/oden. Add a new aircraft_id to the
// list in the script under #load in index.html as well.
// After changing the scenery, or a scene in tools/bake-oden/scenes.json, run it
// with "scenes" (or the name of one) for views of the airfield, render the jobs
// shadow,k0,k1,k2,k3,k4,k5,k6,k7,k8,k9,k10 and every aircraft for each scene, then
// run compose.py without an aircraft.
import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';
import {resolve} from 'node:path';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
const only=process.argv.slice(2),origin='http://127.0.0.1:8173/',folder='captures/oden/';
const {aircrafts}=JSON.parse(await readFile('data/aircrafts/manifest.json','utf8'));
const scenes=JSON.parse(await readFile('tools/bake-oden/scenes.json','utf8'));
for(const id of only)assert(id==='scenes'||scenes[id]||aircrafts.some(e=>e.aircraft_id===id),'Unknown aircraft '+id);
// Parked: wheels down, propeller still, controls centred, origin at the CG.
const html=`<!doctype html><script type="importmap">{"imports":{"three":"./vendor/three/build/three.module.min.js","three/addons/":"./vendor/three/examples/jsm/","exporters/":"./node_modules/three/examples/jsm/exporters/"}}</script>
<script type="module">
import {GLTFExporter} from 'exporters/GLTFExporter.js';
import {createAngel} from './src/aircraft/Angel.js';
import {createConfiguredModel} from './src/aircraft/ConfiguredModel.js';
window.bake=async entry=>{
  entry.config=await (await fetch(entry.config_path)).json();entry.modelUrl=new URL(entry.model_path,location.href).href;
  const aircraft=entry.visual_rig==='angel'?createAngel():createConfiguredModel(entry);
  while(!aircraft.userData.loaded){if(aircraft.userData.failed)throw Error('Model failed '+entry.model_path);await new Promise(r=>setTimeout(r,50));}
  const p=entry.config.aircraft_physics;
  aircraft.userData.update(0,0,null,{p,gearExtension:1,power:{phase:.5},servos:{roll:0,pitch:0,yaw:0,flap:0}});
  aircraft.traverse(o=>{o.userData={};});
  const glb=await new GLTFExporter().parseAsync(aircraft.children[0],{binary:true,onlyVisible:true});
  const bytes=new Uint8Array(glb);let text='';
  for(let i=0;i<bytes.length;i+=32768)text+=String.fromCharCode(...bytes.subarray(i,i+32768));
  const o=p.local_offsets_threejs;
  return {glb:btoa(text),wheels:Object.values(o.gear_contact_xyz).map(w=>w.map((x,i)=>x-o.cg_offset_xyz[i]))};
};
</script>`;
const browser=await chromium.launch({...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH,
  args:['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']}:{channel:'chrome'})});
async function open(body,options){
  const page=await browser.newPage(options);
  page.on('pageerror',e=>console.log(e.stack));
  page.on('console',m=>{if(m.type()==='error')console.log(m.text().slice(0,600));});
  await page.route(origin+'**',async route=>{
    const path=new URL(route.request().url()).pathname.slice(1);
    if(!path&&body)return route.fulfill({contentType:'text/html',body});
    if(!/^[A-Za-z0-9_.\/-]*$/.test(path)||path.includes('..'))return route.abort();
    try{await route.fulfill({path:resolve(path||'index.html')});}catch{await route.fulfill({status:404});}
  });
  return page;
}
try{
  const wanted=aircrafts.filter(e=>!only.length||only.includes(e.aircraft_id));
  if(wanted.length){
    const page=await open(html);
    await page.goto(origin);await page.waitForFunction(()=>window.bake);
    await mkdir(folder,{recursive:true});
    for(const entry of wanted){
      const {glb,wheels}=await page.evaluate(e=>window.bake(e),entry);
      await writeFile(folder+entry.aircraft_id+'.glb',Buffer.from(glb,'base64'));
      await writeFile(folder+entry.aircraft_id+'.json',JSON.stringify(wheels));
      console.log(folder+entry.aircraft_id+'.glb');
    }
  }
  if(only.some(id=>id==='scenes'||scenes[id])){
    const page=await open(null,{viewport:{width:1920,height:1080}});
    // Frames are drawn on request only, which keeps software rendering quick.
    await page.addInitScript(()=>{
      const queue=new Map();let id=0;
      window.requestAnimationFrame=f=>{queue.set(++id,f);return id;};window.cancelAnimationFrame=i=>queue.delete(i);
      window.drawFrame=()=>{const calls=[...queue.values()];queue.clear();for(const f of calls)f(performance.now());};
      const get=HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext=function(type,o){return get.call(this,type,type==='webgl2'?{...o,preserveDrawingBuffer:true}:o);};
    });
    await page.goto(origin+'?terrain=survey',{waitUntil:'domcontentloaded'});
    await page.waitForFunction(()=>window.sagotAirfield?.aircraft.userData.loaded,null,{timeout:100000,polling:200});
    await page.waitForTimeout(2000);
    await page.evaluate(()=>{
      const pick=(id,value)=>{const e=document.getElementById(id);e.value=value;e.dispatchEvent(new Event('change'));};
      if(document.querySelector('#adaptive').checked)document.querySelector('#adaptive').click();
      pick('quality','High');drawFrame();
      document.querySelector('#launch').click();document.querySelector('#pause').click();
      drawFrame();sagotAirfield.views.set(4);
    });
    // Same lens and tilt as the camera in bake-oden/render.py, 55 cm up.
    for(const [scene,{at,heading,time}] of Object.entries(scenes)){
      if(!only.includes('scenes')&&!only.includes(scene))continue;
      await mkdir(folder+scene,{recursive:true});
      for(const [name,turn,pitch,fov] of [['bg',0,-14,46],['f0',0,0,90],['f1',90,0,90],['f2',180,0,90],['f3',270,0,90],['fu',0,90,90]]){
        const url=await page.evaluate(async([u,v,heading,pitch,fov,time])=>{
          document.querySelector('#time').value=time;
          const {world}=await import('./src/airfields/SagotRiLayout.js'),{views,camera,aircraft}=sagotAirfield,[x,z]=world(u,v),R=Math.PI/180;
          aircraft.traverse(o=>o.layers.disableAll());
          const update=views.update;
          views.update=()=>{
            update.call(views,1);camera.fov=fov;camera.position.set(x,.26+.55,z);camera.rotation.set(pitch*R,-heading*R,0,'YXZ');
            camera.updateProjectionMatrix();camera.updateMatrixWorld();
          };
          drawFrame();drawFrame();views.update=update;
          return document.querySelector('#viewport canvas').toDataURL('image/png');
        },[...at,heading+turn,pitch,fov,time]);
        await writeFile(folder+scene+'/'+name+'.png',Buffer.from(url.split(',')[1],'base64'));
      }
      console.log(folder+scene);
    }
  }
}finally{await browser.close();}
