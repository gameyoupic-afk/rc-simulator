// Chooses the T18SZ, connects its switches through a virtual WSC-1 (eight axes,
// no buttons) and checks that the choice and the TX16S names survive.
// CHROME_PATH=/path/to/chromium node tools/check-radio-choice.mjs [url]
import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';
import {resolve} from 'node:path';
import {mkdir} from 'node:fs/promises';
const url=process.argv[2]??'http://127.0.0.1:8173/';
const browser=await chromium.launch({...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:'chrome'}),
  args:['--enable-gpu',...(process.env.CHROME_PATH?['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']:[])]});
try{
  const page=await browser.newPage({reducedMotion:'reduce',viewport:{width:1500,height:900},deviceScaleFactor:1});
  page.setDefaultTimeout(90000);
  const errors=[];
  page.on('pageerror',e=>errors.push(e.stack));
  page.on('console',m=>{if(m.type()==='error'||/로딩 실패/.test(m.text()))errors.push(m.text());});
  if(url.startsWith('http://127.0.0.1:8173/'))await page.route('http://127.0.0.1:8173/**',async route=>{
    const path=new URL(route.request().url()).pathname.slice(1)||'index.html';
    if(!/^[A-Za-z0-9_.\/-]+$/.test(path)||path.includes('..'))return route.abort();
    try{await route.fulfill({path:resolve(path)});}catch{await route.fulfill({status:404});}
  });
  await page.addInitScript(()=>{
    window.testPad={id:'WSC-1 · Virtual USB',connected:true,index:0,axes:[0,0,0,1,-1,-1,-1,-1],buttons:[]};
    Object.defineProperty(navigator,'getGamepads',{configurable:true,value:()=>[testPad]});
    // Names an earlier radio left on the same adapter.
    if(!localStorage.getItem('sagot.tx.places.v1.'+testPad.id))localStorage.setItem('sagot.tx.places.v1.'+testPad.id,'{"axis:7":"S1"}');
  });
  const open=async()=>{
    await page.goto(url,{waitUntil:'domcontentloaded'});
    await page.waitForFunction(()=>window.sagotAirfield?.aircraft.userData.loaded&&document.querySelector('#load').hidden);
    await page.evaluate(()=>{const s=document.querySelector('#quality');s.value='Low';s.dispatchEvent(new Event('change'));sagotAirfield.scene.visible=false;});
    await page.click('#mode-link');
    await page.waitForSelector('#tx-model #radio canvas');
  };
  const axis=(i,v)=>page.evaluate(([i,v])=>{testPad.axes[i]=v;},[i,v]);
  const says=p=>page.waitForFunction(p=>new RegExp(p).test(document.querySelector('#tx-locate p').textContent),p);
  const sel=key=>'[data-aircraft-switch='+key+']';
  await mkdir('captures',{recursive:true});
  const shot=async name=>{await page.addStyleTag({content:'.tx-marker,.tx-marker:before{animation:none!important}'});await page.screenshot({path:'captures/choice-'+name+'.png'});};
  await open();
  assert.equal(await page.inputValue('#radio-model'),'tx16s-mkii');
  await shot('tx16s');
  await page.selectOption('#radio-model','t18sz');
  await page.waitForFunction(()=>document.querySelector('#radio canvas')?.height>document.querySelector('#radio canvas')?.width*1.3);
  assert.equal(await page.locator('#radio canvas').count(),1);
  assert.match(await page.innerText('#radio-note'),/WSC-1/);
  await page.selectOption('[data-source]','0');
  assert.doesNotMatch(await page.innerText('#radio-note'),/WSC-1/);
  assert.ok(await page.locator(sel('gear')+' [value="place:LD"]').count());
  assert.equal(await page.locator(sel('gear')+' [value="place:S1"]').count(),0);
  await page.focus(sel('flap'));
  await shot('numbers');
  let i=4;
  for(const [key,id] of [['gear','SC'],['flap','SD'],['gyro','SE'],['rate','SF']]){
    await page.selectOption(sel(key),'place:'+id);
    await says(id+'를 한 번 움직이세요');
    await page.waitForTimeout(400); // the resting position is read first
    await axis(i,id==='SF'?1:0);
    await says(id+' ·').catch(async e=>{console.log(await page.innerText('#tx-locate p'),await page.evaluate(()=>JSON.stringify([testPad.axes,sagotAirfield.switches.mapping])));throw e;});
    if(id!=='SF'){await axis(i,.99);await page.waitForFunction(id=>document.querySelector('.tx-tag').textContent===id+' 아래',id);}
    await shot(id);
    await axis(i,-1);
    await page.waitForFunction(id=>document.querySelector('.tx-tag').textContent===id+' 위',id);
    if(id==='SD')await shot('SD-up');
    if(i<7)i++;
  }
  await page.evaluate(()=>{testPad.axes[0]=.9;testPad.axes[1]=-.8;testPad.axes[2]=-.9;testPad.axes[3]=-.6;});
  await page.waitForTimeout(400);
  await shot('sticks');
  const mapping=await page.evaluate(()=>sagotAirfield.switches.mapping);
  // The choice is there on the next visit, with the same switches.
  await open();
  assert.equal(await page.inputValue('#radio-model'),'t18sz');
  assert.deepEqual(await page.evaluate(()=>sagotAirfield.switches.mapping),mapping);
  await page.selectOption('#radio-model','tx16s-mkii');
  await page.waitForFunction(()=>document.querySelector('#radio canvas')?.height<document.querySelector('#radio canvas')?.width*1.3);
  assert.equal(await page.locator(sel('gear')).inputValue(),'place:SC');
  await page.selectOption('#radio-model','t18sz');
  // In flight.
  await page.click('#close');
  await page.evaluate(()=>{sagotAirfield.scene.visible=true;testPad.axes=[0,0,0,1,-1,-1,-1,-1];});
  await page.click('#launch');
  await page.waitForSelector('#hud #radio canvas');
  await page.waitForTimeout(3000);
  await shot('flight');
  assert.deepEqual(errors,[]);
  console.log('radio choice, switches, sticks, reload and HUD passed');
}finally{await browser.close();}
