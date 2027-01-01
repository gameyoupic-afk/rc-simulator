// Browser check of flight recording and replay with a real key-flown take-off.
// CHROME_PATH=/path/to/chromium node tools/replay-smoke.mjs
import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';
import {resolve} from 'node:path';
import {mkdir} from 'node:fs/promises';
const url='http://127.0.0.1:8173/?terrain=classic';
const browser=await chromium.launch({...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:'chrome'}),
  args:['--enable-gpu',...(process.env.CHROME_PATH?['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']:[])]});
try{
  const page=await browser.newPage({reducedMotion:'reduce',viewport:{width:1280,height:720},deviceScaleFactor:1});
  page.setDefaultTimeout(90000);
  const errors=[];
  page.on('pageerror',e=>{errors.push(e.message);console.log(e.stack);});
  page.on('console',m=>{if(m.type()==='error'){errors.push(m.text());console.log(m.text().slice(0,800));}});
  await page.route('http://127.0.0.1:8173/**',async route=>{
    const path=new URL(route.request().url()).pathname.slice(1)||'index.html';
    if(!/^[A-Za-z0-9_.\/-]+$/.test(path)||path.includes('..'))return route.abort();
    try{await route.fulfill({path:resolve(path)});}catch{await route.fulfill({status:404});}
  });
  const shot=name=>page.screenshot({path:'captures/replay-'+name+'.jpg',timeout:90000});
  await mkdir('captures',{recursive:true});
  await page.goto(url,{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>window.sagotAirfield?.aircraft.userData.loaded);
  await page.evaluate(()=>{const s=document.querySelector('#quality');s.value='Low';s.dispatchEvent(new Event('change'));});
  await page.waitForFunction(()=>document.querySelector('#load').hidden);
  assert(await page.isDisabled('#replay-latest'));
  await page.click('#launch');
  assert(await page.isDisabled('#replay-open'));
  await page.keyboard.down('KeyW');
  await page.waitForFunction(()=>sagotAirfield.flight.airspeed>13||sagotAirfield.flight.crashed);
    await page.keyboard.down('ArrowDown');
  await page.waitForFunction(()=>sagotAirfield.flight.position.y>8||sagotAirfield.flight.crashed);
  await page.keyboard.up('ArrowDown');await page.keyboard.up('KeyW');
  await page.evaluate(()=>{window.pose=()=>{const f=sagotAirfield.flight;return [f.time,...f.position.toArray(),...f.quaternion.toArray()];};});
  await page.keyboard.press('KeyV');
  const live=await page.evaluate("pose()");
  await page.waitForFunction(()=>sagotAirfield.replay.active&&sagotAirfield.replay.time>1);
  const info=await page.evaluate(()=>({duration:sagotAirfield.replay.recording.duration,crash:sagotAirfield.flight.crashReason}));
  console.log('RECORDED',info,live.slice(0,4));assert(info.duration>1);
  await shot('playing');
  // Seek to the middle: the aircraft on screen is the recorded one.
  const seek=await page.evaluate(async()=>{
    const r=sagotAirfield.replay;if(r.playing)r.toggle();r.seek(r.recording.duration*.6);
    await new Promise(f=>requestAnimationFrame(()=>requestAnimationFrame(f)));
    return {shown:sagotAirfield.aircraft.position.distanceTo(r.flight.position),
      moved:r.flight.position.distanceTo(sagotAirfield.flight.position),time:r.time,still:r.playing};
  });
  console.log('SEEK',seek);assert(seek.shown<1e-6&&seek.moved>.5&&!seek.still);
  await page.keyboard.press('ArrowLeft');
  assert(Math.abs(await page.evaluate(()=>sagotAirfield.replay.time)-Math.max(0,seek.time-1))<1e-6);
  for(const key of ['KeyG','Space','Space','Period'])await page.keyboard.press(key);
  await page.click('[data-rate="0.25"]');
  await page.keyboard.press('Digit3');await page.waitForTimeout(500);await shot('chase');
  assert.deepEqual(await page.evaluate("pose()"),live,'live flight must not move during replay');
  await page.keyboard.press('Escape');
  assert(!await page.evaluate(()=>sagotAirfield.replay.active));
  if(!info.crash)assert(await page.evaluate(()=>document.querySelector('#panel').open),'an airborne flight returns paused');
  else await page.click('#setup');
  assert.deepEqual(await page.evaluate("pose()"),live);
  await page.click('[data-tab="records"]');await shot('records');
  const [download]=await Promise.all([page.waitForEvent('download'),page.click('#replay-save')]);
  const path=resolve('captures','flight.brcflight');await download.saveAs(path);
  console.log('SAVED',download.suggestedFilename());
  await page.setInputFiles('#replay-file',{name:'bad.brcflight',mimeType:'application/octet-stream',buffer:Buffer.from('not a flight')});
  await page.waitForFunction(()=>document.querySelector('#replay-note').textContent);
  console.log('BAD FILE',await page.textContent('#replay-note'));
  await page.setInputFiles('#replay-file',path);
  await page.waitForFunction(()=>sagotAirfield.replay.active);
  assert.equal(await page.evaluate(()=>sagotAirfield.replay.recording.duration),info.duration);
  await page.setViewportSize({width:390,height:844});await page.waitForTimeout(800);await shot('mobile');
  await page.setViewportSize({width:1280,height:720});
  await page.keyboard.press('KeyV');
  if(process.env.FLIGHT_FILE){
    if(!await page.evaluate(()=>document.querySelector('#panel').open))await page.click('#setup');
    await page.setInputFiles('#replay-file',process.env.FLIGHT_FILE);
    await page.waitForFunction(()=>sagotAirfield.replay.active);
    await page.evaluate(()=>{const r=sagotAirfield.replay;r.toggle();r.seek(r.recording.duration*.65);});
    await page.keyboard.press('Digit1');await page.waitForTimeout(800);await shot('sample');
  }
  assert.deepEqual(errors,[]);console.log('OK');
}finally{await browser.close();}
