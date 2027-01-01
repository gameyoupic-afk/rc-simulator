// Virtual TX16S: selected inputs light up on the radio picture, places are
// learned by moving controls. CHROME_PATH=/path/to/chromium node tools/check-locator.mjs [url]
import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';
import {resolve} from 'node:path';
import {mkdir} from 'node:fs/promises';
const url=process.argv[2]??'http://127.0.0.1:8173/';
const browser=await chromium.launch({...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:'chrome'}),
  args:['--enable-gpu',...(process.env.CHROME_PATH?['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']:[])]});
try{
  const page=await browser.newPage({reducedMotion:'reduce',viewport:{width:1500,height:800},deviceScaleFactor:1});
  page.setDefaultTimeout(90000);
  const errors=[];
  page.on('pageerror',e=>errors.push(e.stack));
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
  if(url.startsWith('http://127.0.0.1:8173/'))await page.route('http://127.0.0.1:8173/**',async route=>{
    const path=new URL(route.request().url()).pathname.slice(1)||'index.html';
    if(!/^[A-Za-z0-9_.\/-]+$/.test(path)||path.includes('..'))return route.abort();
    try{await route.fulfill({path:resolve(path)});}catch{await route.fulfill({status:404});}
  });
  await page.addInitScript(()=>{
    window.testPad={id:'TX16S · Virtual USB',connected:true,index:0,axes:[0,0,0,1,-1,-1,0,0],
      buttons:Array.from({length:24},()=>({pressed:false,value:0}))};
    Object.defineProperty(navigator,'getGamepads',{configurable:true,value:()=>[testPad]});
  });
  const open=async()=>{
    await page.goto(url,{waitUntil:'domcontentloaded'});
    await page.waitForFunction(()=>window.sagotAirfield?.aircraft.userData.loaded&&document.querySelector('#load').hidden);
    await page.evaluate(()=>{const s=document.querySelector('#quality');s.value='Low';s.dispatchEvent(new Event('change'));});
    // Only the settings panel matters here; skip drawing the airfield.
    await page.evaluate(()=>{sagotAirfield.scene.visible=false;});
    await page.click('#mode-link');
    await page.waitForSelector('#tx-model #radio canvas');
    await page.selectOption('[data-source]','0');
    await page.waitForSelector('#tx-locate:not([hidden])');
    await page.waitForFunction(()=>document.querySelector('[data-aircraft-switch=gear]').options.length>20);
  };
  const place=()=>page.evaluate(()=>{const m=document.querySelector('.tx-marker');return m.hidden?null:m.dataset.place;});
  const text=()=>page.innerText('#tx-locate p');
  const button=(i,on)=>page.evaluate(([i,on])=>{testPad.buttons[i]={pressed:on,value:+on};},[i,on]);
  const axis=(i,v)=>page.evaluate(([i,v])=>{testPad.axes[i]=v;},[i,v]);
  const reach=id=>page.waitForFunction(id=>document.querySelector('.tx-marker').dataset.place===id,id);
  await mkdir('captures',{recursive:true});
  const shot=async name=>{
    await page.addStyleTag({content:'.tx-marker{animation:none!important}'});
    await page.screenshot({path:'captures/locator-'+name+'.png'});
  };
  await open();
  await page.focus('[data-axis=roll]');
  assert.equal(await place(),'RX');
  assert.match(await text(),/축 3 · 오른쪽 스틱 좌우 \(추정/);
  await shot('stick');
  await page.selectOption('[data-aircraft-switch=gear]','button:1');
  await page.focus('[data-aircraft-switch=gear]');
  assert.equal(await place(),null);
  assert.match(await text(),/버튼 2의 위치가 아직.*CH10/);

  await page.click('[data-learn]');
  const spin=async(i,rest)=>{await axis(i,-1);await page.waitForTimeout(120);await axis(i,1);await page.waitForTimeout(120);await axis(i,rest);};
  await page.waitForTimeout(150);
  for(const [i,rest,next] of [[0,0,'LY'],[1,0,'RX'],[2,0,'RY']]){await spin(i,rest);await reach(next);await page.waitForTimeout(150);}
  await axis(3,-1);await reach('SA');await axis(3,1);
  await page.waitForTimeout(150);
  await button(1,true);await reach('SB');await button(1,false); // returned after the step
  await page.waitForTimeout(1200);
  assert.equal(await place(),'SB');
  await axis(4,1);await reach('SC');
  await shot('learn');
  for(const next of ['SD','SE','SF','SG','SH']){await page.click('[data-skip]');await reach(next);await shot('at-'+next);}
  await page.waitForTimeout(150);
  await button(5,true);await page.waitForTimeout(300);await button(5,false);await reach('S1');
  for(const next of ['S2','LS','RS','6P']){await page.click('[data-skip]');await reach(next);await shot('at-'+next);}
  await page.click('[data-skip]');
  await page.waitForSelector('[data-skip]',{state:'hidden'});

  await page.waitForFunction(()=>[...document.querySelector('[data-aircraft-switch=gear]').options].some(o=>o.text==='버튼 2 · SA 스위치'));
  await page.focus('[data-aircraft-switch=gear]');
  assert.equal(await place(),'SA');
  assert.equal(await text(),'버튼 2 · SA 스위치');
  assert.equal(await page.inputValue('[data-aircraft-switch=gear]'),'button:1');
  await page.evaluate(()=>{const o=document.querySelector('#options');o.scrollTop=o.scrollHeight;});
  const clipped=await page.evaluate(()=>document.querySelector('#options').getBoundingClientRect().top-document.querySelector('#tx-model').getBoundingClientRect().top);
  assert.ok(clipped<1,'radio picture scrolled off by '+clipped);
  await shot('button2');
  // Move a switch to assign it, without knowing its number.
  await page.locator('[data-aircraft-switch=flap]+.tx-detect').click();
  await axis(4,-1);
  await page.waitForFunction(()=>document.querySelector('[data-aircraft-switch=flap]').value==='axis:4');
  assert.equal(await place(),'SB');
  assert.equal(await page.evaluate(()=>sagotAirfield.switches.mapping.flap),'axis:4');
  await page.click('[data-tab=environment]');
  await page.click('[data-tab=controls]');
  await page.waitForTimeout(500); // new resting state
  await button(5,true);
  await page.waitForFunction(()=>/움직임 감지: 버튼 6 · SH/.test(document.querySelector('#tx-locate p').textContent));
  await page.setViewportSize({width:390,height:844});
  await page.waitForTimeout(300);
  assert.ok(await page.evaluate(()=>{const o=document.querySelector('#options');return o.scrollWidth<=o.clientWidth+1;}));
  await shot('mobile');
  await page.setViewportSize({width:1500,height:800});
  await open(); // places and switch assignments survive a reload
  await page.waitForFunction(()=>document.querySelector('[data-aircraft-switch=gear]').value==='button:1');
  assert.equal(await page.inputValue('[data-aircraft-switch=flap]'),'axis:4');
  assert.deepEqual(await page.evaluate(()=>[sagotAirfield.switches.mapping.gear,sagotAirfield.switches.mapping.flap]),['button:1','axis:4']);
  await page.selectOption('[data-axis=yaw]','1');
  await page.waitForFunction(()=>document.querySelector('.tx-marker').dataset.place==='LY'&&!document.querySelector('.tx-marker').hidden);
  await page.click('#close');
  assert.equal(await place(),null);
  assert.deepEqual(errors,[]);
  console.log('locator passed');
}finally{await browser.close();}
