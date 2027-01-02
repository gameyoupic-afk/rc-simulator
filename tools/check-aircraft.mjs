import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';
import {resolve} from 'node:path';
import {mkdir} from 'node:fs/promises';
const browser=await chromium.launch({...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:'chrome'}),args:['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-background-timer-throttling']});
const url='http://127.0.0.1:8173/';
try{
  const page=await browser.newPage({reducedMotion:'reduce',viewport:{width:1280,height:800}}),errors=[];
  page.on('pageerror',e=>{errors.push(e.message);console.log(e.stack);});
  page.on('console',m=>{if(m.type()==='error')console.log('console',m.text().slice(0,400));});
  await page.route(url+'**',async route=>{
    const path=new URL(route.request().url()).pathname.slice(1)||'index.html';
    if(path.includes('..'))return route.abort();
    try{await route.fulfill({path:resolve(path)});}catch{return route.fulfill({status:404});}
  });
  await page.goto(url,{timeout:40000});
  await page.waitForSelector('#launch',{timeout:60000});
  await page.waitForFunction(()=>sagotAirfield.aircraft.userData.loaded,{},{timeout:60000});
  // Software renderers need seconds per frame at High, longer than a click may take.
  await page.evaluate(()=>{const q=document.querySelector('#quality');q.value='Low';q.dispatchEvent(new Event('change'));});
  assert.equal(await page.locator('[data-aircraft]').count(),3);
  await mkdir('captures',{recursive:true});
  for(const id of ['freewing_vulcan_70mm_edf_6s','fms_p51_voodoo_1100mm_4s','fms_p51_dago_red_1100mm_4s','fms_f4u_corsair_1400mm']){
    await page.click(`[data-aircraft="${id}"]`);
    await page.waitForFunction(id=>sagotAirfield.flight.config?.aircraft_id===id&&sagotAirfield.aircraft.userData.loaded,id,{timeout:60000});
    assert.equal(await page.evaluate(()=>sagotAirfield.flight.strips.length),12);
    await page.selectOption('#wind-pattern','calm');
    await page.screenshot({path:'captures/'+id+'-home.png'});
    await page.locator('#launch').click();
    await page.waitForFunction(()=>sagotAirfield.flight.time>.05,null,{timeout:60000});
    await page.locator('[data-aircraft-action="debug"]').click();
    await page.locator('[data-aircraft-action="flap"]').click();
    await page.locator('[data-aircraft-action="gyro"]').click();
    await page.locator('[data-aircraft-action="rate"]').click();
    await page.waitForFunction(()=>sagotAirfield.flight.controls.flap===1&&sagotAirfield.flight.controls.high&&sagotAirfield.switches.debug,null,{timeout:20000});
    assert.equal(await page.locator('#strip-debug i').count(),12);
    // Actual keydown/keyup, using the original transmitter.
    await page.locator('body').click({position:{x:600,y:400}});
    await page.keyboard.down('w');await page.waitForTimeout(2200);await page.keyboard.up('w');
    await page.waitForFunction(()=>sagotAirfield.flight.servos.throttle>.65,null,{timeout:20000});
    await page.keyboard.down('ArrowDown');await page.waitForTimeout(950);await page.keyboard.up('ArrowDown');
    console.log(id,await page.evaluate(()=>({airspeed:sagotAirfield.flight.airspeed,altitude:sagotAirfield.flight.agl,crashed:sagotAirfield.flight.crashed})));
    // Deterministic airborne precondition for PIP + retract and view tests.
    await page.evaluate(()=>{const f=sagotAirfield.flight;f.position.copy(sagotAirfield.views.station).add({x:125,y:30,z:-5});f.velocity.set(0,0,-24);f.quaternion.identity();});
    await page.locator('[data-view="1"]').click();
    await page.locator('[data-aircraft-action="gear"]').click();
    await page.waitForFunction(()=>!document.getElementById('binocular').hidden,null,{timeout:20000});
    await page.screenshot({path:'captures/'+id+'-pip.png'});
    await page.locator('[data-view="3"]').click();
    await page.waitForFunction(()=>sagotAirfield.views.mode===3);
    await page.locator('#reset').click();
    await page.waitForFunction(()=>!sagotAirfield.flight.crashed&&sagotAirfield.flight.gearExtension>.99&&sagotAirfield.flight.battery>.99);
    await page.locator('#pause').click();await page.locator('#back-home').click();
    await page.waitForSelector('[data-aircraft]');
  }
  await page.click('[data-aircraft="angel-f3a"]');
  await page.waitForFunction(()=>sagotAirfield.flight.config.aircraft_id==='angel-f3a'&&sagotAirfield.aircraft.userData.loaded,null,{timeout:60000});
  assert.deepEqual(errors,[]);
  console.log('PASS: catalogue, two GLBs, 12-strip HUD, controls, PIP, FPV, reset and ANGEL restoration.');
}finally{await browser.close();}
