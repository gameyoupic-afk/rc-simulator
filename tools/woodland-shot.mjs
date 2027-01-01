// Repeatable photo 1 comparison. The browser context is private to this tool.
import {chromium} from 'playwright-core';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';

const [label,variant='study']=process.argv.slice(2);
assert(/^[a-z0-9-]+$/.test(label||'') && ['published','study'].includes(variant));
const folder='captures/'+label;
await mkdir('captures',{recursive:true});
await mkdir(folder);
const browser=await chromium.launch({channel:'chrome',args:['--enable-gpu']});
try {
  const page=await browser.newPage({reducedMotion:'reduce',viewport:{width:1920,height:904}});
  const errors=[];
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
  page.on('pageerror',e=>errors.push(e.message));
  const origin='http://127.0.0.1:8173/';
  await page.route(origin+'**',async route=>{
    const file=new URL(route.request().url()).pathname.slice(1)||'index.html';
    if(!/^[A-Za-z0-9_.\/-]+$/.test(file)||file.includes('..'))return route.abort();
    try{await route.fulfill({path:resolve(file)});}catch{await route.fulfill({status:404});}
  });
  // Pin the solar date only. Never emulate performance.now or animation frames.
  await page.addInitScript(()=>{
    const NativeDate=Date;
    window.Date=class extends NativeDate {
      constructor(...args){super(...(args.length?args:['2026-12-30T05:00:00Z']));}
    };
    localStorage.setItem('sagot.wind',JSON.stringify({speed:2.6,from:47,pattern:'steady'}));
  });
  await page.goto(origin+(variant==='published'?'?trees=original':''));
  await page.waitForFunction(()=>window.sagotAirfield?.survey && sagotAirfield.aircraft.userData.loaded &&
    sagotAirfield.scene.getObjectByName('Copernicus GLO-30 • visual background') && sagotAirfield.radio.view);
  await page.evaluate(()=>document.getElementById('adaptive').checked=false);
  await page.click('[data-camera="2"]');
  await page.click('#launch');
  await page.waitForFunction(()=>sagotAirfield.flight.time>2 && sagotAirfield.views.mode===2);
  const pose=await page.evaluate(()=>{
    const {camera:c,stats,views}=sagotAirfield;
    return {position:c.position.toArray(),rotation:c.quaternion.toArray(),fov:c.fov,aspect:c.aspect,
      mode:views.mode,pixels:stats.pixels,quality:stats.quality};
  });
  const reference={position:[-42.8159836162,.6354212129,47.5304312691],
    rotation:[-.00238508738,.3144209255,.00078998937,.9492803426],fov:44};
  for(const key of ['position','rotation'])assert(pose[key].every((v,i)=>Math.abs(v-reference[key][i])<.00001));
  assert(Math.abs(pose.fov-reference.fov)<.00001 && pose.pixels==='1920×904' && pose.quality==='High');
  assert.equal(await page.evaluate(()=>sagotAirfield.runwayGroup.getObjectByName('Runway asphalt and painted lines').material.userData.scanReady===true),true);
  const plants=await page.evaluate(()=>sagotAirfield.survey.root.userData.reedTrial??null);
  assert(plants.stems>0);
  const trees=await page.evaluate(()=>sagotAirfield.survey.root.userData.woodland);
  assert.equal(!!trees,variant==='study');
  const metrics=await page.evaluate(()=>new Promise(done=>{
    const times=[];
    function measure(t){
      times.push(t);
      if(t-times[0]<5000)return requestAnimationFrame(measure);
      const intervals=times.slice(1).map((v,i)=>v-times[i]).sort((a,b)=>a-b);
      const {calls,triangles,textures,wind}=sagotAirfield.stats;
      done({fps:intervals.length*1000/(t-times[0]),frames:intervals.length,
        p95:intervals[Math.ceil(intervals.length*.95)-1],calls,triangles,textures,wind,
        heapMB:performance.memory?.usedJSHeapSize/1048576});
    }
    requestAnimationFrame(measure);
  }));
  await page.screenshot({path:folder+'/play.png'});
  await page.addStyleTag({content:'body > :not(#viewport){opacity:0!important}'});
  await page.screenshot({path:folder+'/scene.png'});
  // Compare the same 1920-pixel strip without resizing fine blades.
  const strip=name=>page.screenshot({path:folder+'/'+name+'.png',clip:{x:0,y:230,width:1920,height:235}});
  await strip('strip');
  // Inspect the same leading trunk at a second distance, only in this test.
  const close=await page.evaluate(()=>{
    const {survey,views,camera}=sagotAirfield;
    const eye=camera.position.clone(),dir=eye.clone(),p=eye.clone();
    const boxes=[];
    survey.root.traverse(o=>{
      if(o.name==='Forest canopy'||o.name.startsWith('Crown '))boxes.push(...(o.userData.collisionBoxes??[]));
    });
    let best=Infinity,target;
    for(const [x,z,w,d,y] of boxes){
      p.set(x,y-4,z);
      const distance=p.distanceTo(eye),ndc=p.clone().project(camera);
      if(ndc.z>=1||ndc.x<-.69||ndc.x>-.25||distance>=best)continue;
      best=distance;target=p.clone();
    }
    dir.subVectors(eye,target).normalize();
    const station=target.clone().addScaledVector(dir,34);
    views.update=()=>{
      camera.position.copy(station);camera.lookAt(target);camera.updateProjectionMatrix();
    };
    return {distance:best,target:target.toArray(),trees:boxes.length};
  });
  console.log(close);
  await page.waitForTimeout(550);
  await page.screenshot({path:folder+'/close.png'});
  await writeFile(folder+'/shot.json',JSON.stringify({variant,pose,metrics,trees,errors},null,2));
  console.log(metrics,trees,errors);
  assert.deepEqual(errors,[]);
}finally{await browser.close()}
