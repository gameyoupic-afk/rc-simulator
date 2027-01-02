// Flight timer in the real page: setting, clock above the transmitter, calls, fading pack.
// CHROME_PATH=/path/to/chromium node tools/timer-smoke.mjs [address]; pictures go to captures/.
import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';
import {resolve} from 'node:path';
import {mkdir} from 'node:fs/promises';
const base=process.argv[2]??'http://127.0.0.1:8173/';
const browser=await chromium.launch({...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:'chrome'}),
  args:['--enable-gpu','--autoplay-policy=no-user-gesture-required',...(process.env.CHROME_PATH?['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']:[])]});
try{
  const page=await browser.newPage({viewport:{width:960,height:540},deviceScaleFactor:1}),errors=[];
  page.setDefaultTimeout(90000);
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(m.type()==='error'||/음성/.test(m.text()))errors.push(m.text());});
  if(base.includes('127.0.0.1'))await page.route(base+'**',async route=>{
    const path=new URL(route.request().url()).pathname.slice(1)||'index.html';
    if(!/^[A-Za-z0-9_.\/-]+$/.test(path)||path.includes('..'))return route.abort();
    try{await route.fulfill({path:resolve(path)});}catch{await route.fulfill({status:404});}
  });
  await mkdir('captures',{recursive:true});
  await page.goto(base);
  await page.waitForFunction(()=>window.sagotAirfield&&document.querySelector('#load').hidden);
  await page.evaluate(()=>{const s=document.querySelector('#quality');s.value='Lowest';s.dispatchEvent(new Event('change'));});
  await page.click('#mode-link');
  assert.equal(await page.isVisible('#timer-length'),false);
  await page.check('#flight-timer-on');
  assert.equal(await page.inputValue('#timer-minutes'),'5');
  await page.fill('#timer-minutes','4');await page.press('#timer-minutes','Tab');
  await page.click('#timer-test');
  await page.waitForFunction(()=>sagotAirfield.timer.voice.last==='m3');
  await page.locator('#timer-section').scrollIntoViewIfNeeded();
  await page.screenshot({path:'captures/timer-setting.png'});
  await page.click('#close');await page.click('#launch');
  await page.waitForSelector('#flight-timer.waiting');
  assert.equal(await page.innerText('#flight-timer b'),'4:00');
  await page.waitForSelector('#radio canvas');
  await page.evaluate(()=>{window.heard=[];const v=sagotAirfield.timer.voice,say=v.say.bind(v);
    v.say=n=>{const done=say(n);heard.push([n,done,sagotAirfield.flight.motor.flown]);return done;};});
  // Keep the aircraft still: only the clock and the pack are under test.
  const jump=s=>page.evaluate(s=>{sagotAirfield.flight.motor.flown=s;sagotAirfield.timer.left=240-s;},s);
  await jump(59.5);await page.waitForFunction(()=>heard.some(h=>h[0]==='m3'));
  await page.waitForTimeout(1200);
  await page.screenshot({path:'captures/timer-flight.png'});
  await jump(229);await page.waitForFunction(()=>heard.some(h=>h[0]==='over'));
  const heard=await page.evaluate(()=>heard);console.log(JSON.stringify(heard));
  assert.deepEqual(heard.map(h=>h[0]),['m3','c10','c9','c8','c7','c6','c5','c4','c3','c2','c1','over']);
  assert(heard.every(h=>h[1]));
  await page.waitForFunction(()=>/^-0:0[2-9]/.test(document.querySelector('#flight-timer b').textContent));
  await page.evaluate(()=>{document.querySelector('#flight-timer b').style.animation='none';});
  await page.screenshot({path:'captures/timer-over.png'});
  await jump(331);
  await page.waitForFunction(()=>sagotAirfield.flight.motor.spent&&document.querySelector('#flight-timer small').textContent==='배터리 소진');
  const box=await page.evaluate(()=>['flight-timer','radio'].map(id=>document.getElementById(id).getBoundingClientRect().toJSON()));
  console.log(box.map(b=>[b.left,b.top,b.right,b.bottom].map(Math.round)));
  assert(box[0].bottom<=box[1].top);
  await page.keyboard.press('Space');
  await page.waitForFunction(()=>document.querySelector('#flight-timer b').textContent==='4:00');
  assert.deepEqual(errors,[]);console.log('TIMER OK');
}finally{await browser.close();}
