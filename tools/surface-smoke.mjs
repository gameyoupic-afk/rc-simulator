// Control surface, flap and gear display on the three aircraft, in the real page.
// CHROME_PATH=/path/to/chromium node tools/surface-smoke.mjs <aircraft_id> [pages-url]
import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';
import {resolve} from 'node:path';
import {mkdir} from 'node:fs/promises';
const [id,base='http://127.0.0.1:8173/']=process.argv.slice(2),url=new URL(base);
assert(id,'usage: surface-smoke.mjs <aircraft_id> [pages-url]');
url.searchParams.set('terrain','classic');url.searchParams.set('aircraft',id);
const browser=await chromium.launch({...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:'chrome'}),
  args:['--disable-background-timer-throttling',...(process.env.CHROME_PATH?['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']:[])]});
try{
  const page=await browser.newPage({reducedMotion:'reduce',viewport:{width:1280,height:720},deviceScaleFactor:1}),errors=[];
  page.on('pageerror',e=>{errors.push(e.message);console.log(e.stack);});
  page.on('console',m=>{if(m.type()==='error'){errors.push(m.text());console.log(m.text().slice(0,600));}});
  if(url.hostname==='127.0.0.1')await page.route('http://127.0.0.1:8173/**',async route=>{
    const path=new URL(route.request().url()).pathname.slice(1)||'index.html';
    if(!/^[A-Za-z0-9_.\/-]+$/.test(path)||path.includes('..'))return route.abort();
    try{await route.fulfill({path:resolve(path)});}catch{await route.fulfill({status:404});}
  });
  await mkdir('captures',{recursive:true});
  const shot=name=>page.screenshot({path:'captures/surface-'+id+'-'+name+'.jpg',timeout:90000,quality:90,type:'jpeg'});
  const turn=name=>page.evaluate(n=>{const node=sagotAirfield.aircraft.getObjectByName(n);return node?2*Math.acos(Math.min(1,Math.abs(node.quaternion.w)))*180/Math.PI:null;},name);
  const until=(f,arg)=>page.waitForFunction(f,arg,{timeout:60000});
  // Fly alone: a check must not join the pilots on the real field.
  await page.route('**/src/net/config.js*',route=>route.fulfill({contentType:'text/javascript',body:"export const field={url:''};"}));
  await page.goto(url.href,{waitUntil:'domcontentloaded',timeout:60000});
  await until(()=>window.sagotAirfield?.aircraft.userData.loaded);
  await page.evaluate(()=>{const s=document.querySelector('#quality');s.value='Low';s.dispatchEvent(new Event('change'));});
  await until(()=>document.querySelector('#load').hidden);
  const moved=(name,least)=>until(([n,a])=>2*Math.acos(Math.min(1,Math.abs(sagotAirfield.aircraft.getObjectByName(n).quaternion.w)))*180/Math.PI>a,[name,least]);
  const flaps=id!=='angel-f3a';
  // Preparation screen: keys move the parked aircraft.
  await page.keyboard.down('ArrowRight');await page.keyboard.down('ArrowDown');await page.keyboard.down('KeyD');
  await moved('Aileron_R',3);await moved('Rudder',3);await moved('Elevator_L',2);
  if(flaps){await page.keyboard.press('KeyL');await page.keyboard.press('KeyL');await page.keyboard.press('KeyG');await moved('Flap_L',30);}
  await shot('home');
  for(const k of ['ArrowRight','ArrowDown','KeyD'])await page.keyboard.up(k);
  // Transmitter tab: expo changes the angle of the same key.
  await page.click('#mode-link');
  const held=async expo=>{
    await page.fill('[data-rate-field="expo.roll"]',String(expo));await page.locator('[data-rate-field="expo.roll"]').blur();
    await page.keyboard.down('ArrowRight');await page.waitForTimeout(2500);const a=await turn('Aileron_R');
    if(expo)await shot('setup');
    await page.keyboard.up('ArrowRight');await page.waitForTimeout(300);return a;
  };
  const linear=await held(0),soft=await held(80);console.log('EXPO',{linear,soft});
  assert(soft>.5&&soft<linear*.65);
  await page.click('#rate-defaults');await page.click('#close');
  // Parked on the runway, then the flap and gear indicators.
  await page.click('#launch');await page.click('[data-view="2"]');
  assert(await page.evaluate(()=>sagotAirfield.switches.gearDown));
  await page.keyboard.down('ArrowLeft');await page.keyboard.down('KeyA');await moved('Aileron_L',3);
  if(flaps){await page.keyboard.press('KeyL');await until(()=>parseFloat(document.querySelector('[data-aircraft-action=flap]').textContent.slice(5))>5);}
  await shot('ground');
  console.log('HUD',await page.innerText('#aircraft-switch-toolbar'));
  for(const k of ['ArrowLeft','KeyA'])await page.keyboard.up(k);
  if(flaps){
    // Lift the aircraft by hand: gear travel must follow the switch in the air.
    await page.evaluate(()=>{const f=sagotAirfield.flight;f.position.y+=60;f.velocity.set(18,0,-17);});
    await page.keyboard.press('KeyG');
    await until(()=>/^GEAR \d+%$/.test(document.querySelector('[data-aircraft-action=gear]').textContent));
    await shot('gear-moving');
    await until(()=>document.querySelector('[data-aircraft-action=gear]').textContent==='GEAR UP'||sagotAirfield.flight.crashed);
    assert(!await page.evaluate(()=>sagotAirfield.flight.crashed));await shot('gear-up');
  }
  assert.deepEqual(errors,[]);console.log('PASS',id);
}finally{await browser.close();}
