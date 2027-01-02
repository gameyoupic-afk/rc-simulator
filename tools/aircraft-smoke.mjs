// Lightweight 3-aircraft browser regression for CPU/SwiftShader devices.
// CHROME_PATH=/path/to/chromium node tools/aircraft-smoke.mjs [survey|classic] [pages-url]
import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';
import {resolve} from 'node:path';
import {mkdir} from 'node:fs/promises';
const [terrain='survey',base='http://127.0.0.1:8173/']=process.argv.slice(2);
const url=new URL(base);url.searchParams.set('terrain',terrain);
const browser=await chromium.launch({...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:'chrome'}),
  args:['--enable-gpu','--disable-background-timer-throttling',...(process.env.CHROME_PATH?['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']:[])]});
try{
  const page=await browser.newPage({reducedMotion:'reduce',viewport:{width:800,height:450},deviceScaleFactor:1});
  const errors=[];
  page.on('pageerror',e=>{errors.push(e.message);console.log(e.stack);});
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text());if(['error','warning'].includes(m.type()))console.log(m.type(),m.text().slice(0,1200));});
  if(url.hostname==='127.0.0.1')await page.route('http://127.0.0.1:8173/**',async route=>{
    const path=new URL(route.request().url()).pathname.slice(1)||'index.html';
    if(!/^[A-Za-z0-9_.\/-]+$/.test(path)||path.includes('..'))return route.abort();
    try{await route.fulfill({path:resolve(path)});}catch{await route.fulfill({status:404});}
  });
  // Fly alone: a check must not join the pilots on the real field.
  await page.route('**/src/net/config.js*',route=>route.fulfill({contentType:'text/javascript',body:"export const field={url:''};"}));
  await page.goto(url.href,{waitUntil:'domcontentloaded',timeout:60000});
  await page.waitForFunction(()=>window.sagotAirfield?.aircraft.userData.loaded,null,{timeout:60000});
  await page.evaluate(()=>{const s=document.querySelector('#quality');s.value='Low';s.dispatchEvent(new Event('change'));});
  await page.waitForFunction(()=>document.querySelector('#load').hidden,null,{timeout:90000});
  assert.equal(await page.evaluate(()=>!!sagotAirfield.survey),terrain==='survey');
  for(const id of ['angel-f3a','fms_p51_voodoo_1100mm_4s','fms_p51_dago_red_1100mm_4s','freewing_vulcan_70mm_edf_6s','fms_f4u_corsair_1400mm']){
    await page.evaluate(id=>{document.querySelector(`[data-aircraft="${id}"]`).click();},id);
    await page.waitForFunction(id=>sagotAirfield.aircraft.userData.loaded&&sagotAirfield.flight.config.aircraft_id===id,id,{timeout:90000});
    const data=await page.evaluate(()=>{
      const {flight,aircraft,catalog}=sagotAirfield;
      return {id:flight.config.aircraft_id,ready:catalog.every(e=>e.ready),strips:flight.strips.length,
        propeller:aircraft.userData.propellerSeparated,loaded:aircraft.userData.loaded,position:flight.position.toArray()};
    });
    assert(data.ready&&data.loaded&&data.strips===12);
    if(id.includes('p51'))assert(data.propeller);
    console.log('AIRCRAFT',data);
  }
  await page.click('#launch',{timeout:60000});
  await page.evaluate(()=>sagotAirfield.views.set(1));
  await page.waitForFunction(()=>sagotAirfield.flight.time>.2,null,{timeout:60000});
  for(const key of ['F1','KeyG','KeyL','KeyY','KeyR'])await page.keyboard.press(key);
  await page.waitForFunction(()=>sagotAirfield.switches.debug&&sagotAirfield.flight.controls.mode===1,null,{timeout:60000});
  console.log('FLIGHT',await page.evaluate(()=>({time:sagotAirfield.flight.time,gear:sagotAirfield.flight.gearExtension,
    strip:sagotAirfield.flight.strips.length,debug:sagotAirfield.switches.debug,fov:sagotAirfield.camera.fov,
    telemetry:document.querySelector('#telemetry-data').innerText})));
  await mkdir('captures',{recursive:true});
  await page.screenshot({path:'captures/aircraft-smoke-'+terrain+'.jpg',timeout:90000});
  await page.keyboard.press('Space');
  const reset=await page.evaluate(()=>({time:sagotAirfield.flight.time,gear:sagotAirfield.flight.gearExtension,crashed:sagotAirfield.flight.crashed}));
  assert(reset.time<1&&!reset.crashed&&reset.gear===1);
  console.log('RESET',reset);assert.deepEqual(errors,[]);
}finally{await browser.close();}
