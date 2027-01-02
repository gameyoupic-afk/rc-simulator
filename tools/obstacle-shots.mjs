// Browser check: aircraft against the tank trucks and the container on the road.
//   CHROME_PATH=... node tools/obstacle-shots.mjs <survey|classic> <aircraft id> <output folder> [case]
import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';
import {resolve} from 'node:path';
import {mkdir} from 'node:fs/promises';
const [terrain='survey',id='angel-f3a',out='captures',only]=process.argv.slice(2);await mkdir(out,{recursive:true});
const browser=await chromium.launch({...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:'chrome'}),
  args:['--disable-background-timer-throttling','--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
try{
  const page=await browser.newPage({reducedMotion:'reduce',viewport:{width:960,height:540}}),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('http://127.0.0.1:8173/**',async route=>{
    const path=new URL(route.request().url()).pathname.slice(1)||'index.html';
    if(!/^[A-Za-z0-9_.\/-]+$/.test(path)||path.includes('..'))return route.abort();
    try{await route.fulfill({path:resolve(path)});}catch{await route.fulfill({status:404});}
  });
  await page.addInitScript(()=>{const P=WebGL2RenderingContext.prototype,link=P.linkProgram;window.linked=0;P.linkProgram=function(p){window.linked++;return link.call(this,p);};});
  await page.goto('http://127.0.0.1:8173/?terrain='+terrain+'&aircraft='+id,{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>window.sagotAirfield?.aircraft.userData.loaded&&document.querySelector('#load').hidden,null,{timeout:120000});
  await page.evaluate(()=>{const s=document.querySelector('#quality');s.value='Low';s.dispatchEvent(new Event('change'));});
  await page.waitForTimeout(3000);await page.click('#launch',{timeout:60000});await page.waitForTimeout(2500);
  // Into the front of the middle truck, its tank from the side, and a slow roll into the bumper.
  for(const [name,speed,du,v,y,turn,box] of [['front',18,-7.6,0,1.9,0],['tank',16,1.5,-6.6,2.2,1],['roll',3,-6.6,0,null,0],['container',15,-4.5,0,1.4,0,1],['container-roll',3,-2.9,0,null,0,1]].filter(c=>!only||c[0]===only)){
    const before=await page.evaluate(async([speed,du,v,y,turn,box])=>{
      document.querySelector('#reset').click();
      const {world}=await import('/src/airfields/SagotRiLayout.js'),{truckPlaces,containerPlace}=await import('/src/airfields/RoadObstacles.js');
      const {flight:f,views}=sagotAirfield,p=f.position,V=p.constructor,rest=p.y,[x,z]=box?world(containerPlace.u+du,containerPlace.v+v):world(truckPlaces[1].u+du,v),[a,b]=turn?world(0,1):world(1,0);
      p.set(x,y??rest,z);const way=new V(a,0,b);
      if(y===null){const q=f.quaternion.clone().setFromUnitVectors(new V(0,0,-1).applyQuaternion(f.quaternion).setY(0).normalize(),way);f.quaternion.premultiply(q);}
      else f.quaternion.setFromUnitVectors(new V(0,0,-1),way);
      f.velocity.copy(way).multiplyScalar(speed);
      window.pace={most:0,total:0,steps:0};window.struck=false;
      if(!f.timed){const step=f.step;f.timed=true;f.step=function(...a){const t=performance.now();step.apply(this,a);const d=performance.now()-t;pace.most=Math.max(pace.most,d);pace.total+=d;pace.steps++;if(this.damage.cause==='obstacle')struck=true;};}
      views.set(2);return linked;
    },[speed,du,v,y,turn,box]);
    await page.waitForFunction(()=>struck,null,{timeout:60000});await page.waitForTimeout(1200);
    await page.screenshot({path:`${out}/obstacle-${terrain}-${id}-${name}.png`,timeout:90000});
    const r=await page.evaluate(()=>({text:sagotAirfield.flight.damage.describe(),cause:sagotAirfield.flight.damage.causeText,linked,step:(pace.total/pace.steps).toFixed(3),most:pace.most.toFixed(1)}));
    console.log(terrain,id,name,speed,r.text||'무손상',r.cause,'| new shaders',r.linked-before,'| physics step',r.step,'ms, most',r.most);
    assert.equal(r.linked,before);
  }
  assert.deepEqual(errors,[]);console.log('OK');
}finally{await browser.close();}
