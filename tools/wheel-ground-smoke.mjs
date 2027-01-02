// Lowest drawn tyre point against the drawn ground, parked and ready to go.
// CHROME_PATH=/path/to/chromium node tools/wheel-ground-smoke.mjs <survey|classic> [pages-url]
import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';
import {resolve} from 'node:path';
const [terrain='survey',base='http://127.0.0.1:8173/']=process.argv.slice(2),url=new URL(base);url.searchParams.set('terrain',terrain);
const browser=await chromium.launch({...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:'chrome'}),
  args:['--disable-background-timer-throttling',...(process.env.CHROME_PATH?['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']:[])]});
try{
  const page=await browser.newPage({viewport:{width:960,height:540}}),bad=[];page.setDefaultTimeout(90000);
  if(url.hostname==='127.0.0.1')await page.route('http://127.0.0.1:8173/**',async route=>{
    const path=new URL(route.request().url()).pathname.slice(1)||'index.html';
    if(!/^[A-Za-z0-9_.\/-]+$/.test(path)||path.includes('..'))return route.abort();
    try{await route.fulfill({path:resolve(path)});}catch{await route.fulfill({status:404});}
  });
  // Fly alone: a check must not join the pilots on the real field.
  await page.route('**/src/net/config.js*',route=>route.fulfill({contentType:'text/javascript',body:"export const field={url:''};"}));
  await page.goto(url.href,{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>window.sagotAirfield?.aircraft.userData.loaded&&document.querySelector('#load').hidden);
  await page.evaluate(()=>{const s=document.querySelector('#quality');s.value='Low';s.dispatchEvent(new Event('change'));});
  const check=async name=>{
    await page.waitForTimeout(1200);
    const r=await page.evaluate(()=>{
      const {aircraft,flight,surfaceQuery}=sagotAirfield,low=flight.wheels.map(()=>({gap:9}));
      aircraft.updateWorldMatrix(true,true);
      const hubs=flight.wheels.map(w=>w.arm.clone().applyMatrix4(aircraft.matrixWorld)),p=aircraft.position.clone();
      aircraft.levels[0].object.traverse(m=>{
        if(!m.isMesh||m.userData.propCoverage)return;const a=m.geometry.attributes.position;
        for(let i=0;i<a.count;i++){p.fromBufferAttribute(a,i).applyMatrix4(m.matrixWorld);
          hubs.forEach((h,k)=>{if(Math.abs(p.x-h.x)<.05&&Math.abs(p.z-h.z)<.05){const y=p.y;if(y<(low[k].y??9))low[k]={y,x:p.x,z:p.z};}});}
      });
      const pv=aircraft.position.clone();
      return {mm:low.map(l=>+((l.y-surfaceQuery.sample(l.x,l.z).height)*1000).toFixed(1)),compression:flight.wheels.map(w=>+(w.compression*1000).toFixed(1)),
        y:+pv.y.toFixed(4),fy:+flight.position.y.toFixed(4),gear:flight.gearExtension};
    });
    console.log(name,JSON.stringify(r));if(r.mm.some(x=>Math.abs(x)>2))bad.push(name+' '+r.mm);
  };
  for(const id of ['angel-f3a','fms_p51_voodoo_1100mm_4s','fms_p51_dago_red_1100mm_4s','freewing_vulcan_70mm_edf_6s','fms_f4u_corsair_1400mm']){
    await page.evaluate(id=>{if(sagotAirfield.flight.config.aircraft_id!==id)document.querySelector(`[data-aircraft="${id}"]`).click();},id);
    await page.waitForFunction(id=>sagotAirfield.aircraft.userData.loaded&&sagotAirfield.flight.config.aircraft_id===id,id);
    await check(id+' preparation');
    await page.click('#launch');await check(id+' on the runway');
    await page.keyboard.press('Space');await check(id+' restarted');
    await page.click('#main-menu');await check(id+' back in preparation');
  }
  assert.deepEqual(bad,[]);console.log('OK',terrain);
}finally{await browser.close();}
