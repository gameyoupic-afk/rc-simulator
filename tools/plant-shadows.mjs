// Local render regression: isolate plant caster depth while keeping camera,
// time of day, aircraft and all other casters identical within the sample.
import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
const label=process.argv[2];
assert(/^[a-z0-9-]+$/.test(label||''));
const dir='captures/'+label;
await mkdir('captures',{recursive:true});await mkdir(dir);
const browser=await chromium.launch({channel:'chrome',args:['--enable-gpu']});
try{
  const page=await browser.newPage({reducedMotion:'reduce',viewport:{width:1600,height:820}});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
  const origin='http://127.0.0.1:8174/';
  await page.route(origin+'**',async route=>{
    const path=new URL(route.request().url()).pathname.slice(1)||'index.html';
    if(!/^[A-Za-z0-9_.\/-]+$/.test(path)||path.includes('..'))return route.abort();
    try{await route.fulfill({path:resolve(path)});}catch{await route.fulfill({status:404});}
  });
  await page.goto(origin);
  await page.waitForSelector('#launch');
  await page.evaluate(()=>{document.querySelector('#adaptive').checked=false;});
  await page.click('#launch');
  await page.waitForFunction(()=>window.sagotAirfield?.flight.time>1);
  await page.addStyleTag({content:'body > :not(#viewport){opacity:0!important}'});
  const data=await page.evaluate(async()=>{
    const {scene,camera,survey,views}=sagotAirfield;
    const {world}=await import('./src/airfields/SagotRiLayout.js');
    const {updateSagotVegetationWind}=await import('./src/airfields/SagotRiVegetation.js');
    const [x,z]=world(-63,-9),[u,v]=world(-62,-15);
    views.update=()=>{camera.position.set(x,1.9,z);camera.lookAt(u,.3,v);camera.updateProjectionMatrix()};
    const r=await new Promise(resolve=>{
      const saved=scene.onAfterRender;
      scene.onAfterRender=function(renderer){
        scene.onAfterRender=saved;resolve(renderer);
      };
    });
    const light=scene.children.find(c=>c.isDirectionalLight);
    const plants=[];
    survey.root.traverse(o=>{if(o.userData.windShadow&&o.castShadow)plants.push(o)});
    function capture(speed){
      updateSagotVegetationWind(1.6,{directionDeg:47,speedMps:speed});
      r.render(scene,camera);
      const map=light.shadow.map;
      const bytes=new Uint8Array(4*map.width*map.height);
      r.readRenderTargetPixels(map,0,0,map.width,map.height,bytes);
      return new Uint32Array(bytes.buffer);
    }
    const count=(a,b)=>{let n=0;for(let i=0;i<a.length;i++)if(a[i]!==b[i])n++;return n};
    const calm=capture(0),repeat=capture(0),gust=capture(7);
    for(const m of plants)m.castShadow=false;
    const disabled=capture(7);
    for(const m of plants)m.castShadow=true;
    const restored=capture(7);
    return {casters:plants.length,size:light.shadow.map.width,control:count(calm,repeat),
      windChange:count(calm,gust),shadeChange:count(gust,disabled),restoration:count(gust,restored)};
  });
  console.log(data);
  assert(data.casters>0&&data.control===0&&data.restoration===0&&data.windChange>0&&data.shadeChange>0);
  const select=(id,value)=>page.evaluate(([id,value])=>{
    const el=document.getElementById(id);el.value=value;
    for(const event of ['input','change'])el.dispatchEvent(new Event(event,{bubbles:true}));
  },[id,value]);
  for(const hour of ['8','14','17']){
    await select('time',hour);await page.waitForTimeout(570);
    await page.screenshot({path:dir+'/'+hour+'.jpg',quality:96});
  }
  for(const level of ['Low','Medium','High','Ultra','High']){
    await select('quality',level);await page.waitForTimeout(600);
    const info=await page.evaluate(()=>{
      const {scene,survey,stats}=sagotAirfield;
      let n=0;survey.root.traverse(m=>{if(m.userData.windShadow&&m.castShadow)n++});
      return [stats.quality,n,scene.children.find(c=>c.isDirectionalLight).castShadow];
    });
    console.log(info);
    assert(info[0]===level&&!!info[1]===(level!=='Low')&&info[2]===(level!=='Low'));
  }
  await select('time','14');
  await page.evaluate(()=>{
    const {views,camera}=sagotAirfield;
    delete views.update;
    views.set(4);
    views.orbit.target.set(-55,0,33);
    camera.position.set(-52,3,37);
    views.orbit.update();
  });
  await page.waitForTimeout(500);
  const free=await page.evaluate(()=>{
    const {scene,survey}=sagotAirfield;
    return [scene.children.find(c=>c.isDirectionalLight).shadow.camera.right,
      survey.root.getObjectByName('Gravel edge tufts').castShadow];
  });
  assert.deepEqual(free,[18,true]);
  await page.evaluate(()=>sagotAirfield.views.set(4));
  await page.waitForTimeout(400);
  assert.equal(await page.evaluate(()=>sagotAirfield.survey.root.getObjectByName('Gravel edge tufts').castShadow),false);
  await writeFile(dir+'/check.json',JSON.stringify({data,free,errors}));
  assert.deepEqual(errors,[]);
}finally{await browser.close()}
