import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';
import {resolve} from 'node:path';
import {mkdir} from 'node:fs/promises';
const [tag='local',url='http://127.0.0.1:8173/']=process.argv.slice(2);
const browser=await chromium.launch({channel:'chrome',args:['--enable-gpu','--disable-background-timer-throttling']});
try {
  const page=await browser.newPage({viewport:{width:1920,height:1080}});
  const errors=[];
  page.on('pageerror',e=>{errors.push(e.message);console.log(e.stack);});
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text());if(['error','warning'].includes(m.type()))console.log(m.type(),m.text().slice(0,2000))});
  page.on('response',r=>{if(!r.ok())console.log(r.status(),r.url())});

  if(url.startsWith('http://127.0.0.1:8173/'))await page.route('http://127.0.0.1:8173/**',async route=>{
    const path=new URL(route.request().url()).pathname.slice(1)||'index.html';

    if(!/^[A-Za-z0-9_.\\/-]+$/.test(path)||path.includes('..'))return route.abort();
    try{await route.fulfill({path:resolve(path)});}catch{await route.fulfill({status:404});}
  });
  await page.goto(url,{timeout:25000});
  await page.waitForSelector('canvas',{timeout:8000});
  await page.waitForFunction(()=>window.sagotAirfield?.aircraft.userData.loaded&&window.sagotAirfield.scene.getObjectByName('Copernicus GLO-30 • visual background'),null,{timeout:18000});
  await page.waitForTimeout(1300);
  await mkdir('captures',{recursive:true});
  const shot=async name=>page.screenshot({path:'captures/'+tag+name+'.jpg',quality:92});
  assert.equal(await page.locator('#stick-mode input:checked').inputValue(),'1');
  assert.equal(await page.locator('#radio [data-mode-label]').textContent(),'MODE 1');
  await shot('');
  console.log(await page.evaluate(()=>{
    const gl=document.querySelector('canvas').getContext('webgl2');
    return [gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL),navigator.userAgent,document.body.innerText.slice(0,250)];
  }));
  async function bench(){
    console.log(await page.evaluate(async()=>{
      const times=[];
      const start=performance.now();
      while(performance.now()-start<3200) times.push(await new Promise(requestAnimationFrame));
      const intervals=times.slice(1).map((v,i)=>v-times[i]).sort((a,b)=>a-b);
      return {fps:1000*(times.length-1)/(times.at(-1)-times[0]),p95:intervals[Math.floor(intervals.length*.95)],heapMB:performance.memory.usedJSHeapSize/1048576,stats:window.sagotAirfield?.stats};
    }));
  }
  await bench();
  if(tag!=='quick'){
    for(const [key,name] of [['Digit1','-pilot'],['Digit3','-fpv'],['Digit4','-free'],['Digit2','-chase']]){
      await page.keyboard.press(key);await page.waitForTimeout(500);await shot(name);
    }
    await page.keyboard.down('w');await page.waitForTimeout(3300);await page.keyboard.up('w');
    await page.keyboard.down('ArrowDown');await page.waitForTimeout(350);await page.keyboard.up('ArrowDown');
    await page.waitForTimeout(650);await shot('-flight');await bench();
    assert(await page.evaluate(()=>!window.sagotAirfield.flight.grounded&&window.sagotAirfield.flight.position.y>2&&!window.sagotAirfield.flight.crashed));
    await page.keyboard.press('r');await page.waitForTimeout(200);
    console.log('reset',await page.evaluate(()=>window.sagotAirfield.stats));
    assert(await page.evaluate(()=>window.sagotAirfield.flight.grounded&&window.sagotAirfield.stats.throttle===0));
    await page.keyboard.press('t');
    assert(await page.locator('#radio').isHidden());
    await page.keyboard.press('t');
    assert(await page.locator('#radio').isVisible());
    await page.click('#sound');
    await page.waitForSelector('#sound[aria-pressed=true]');
    await page.click('#setup');
    for(const mode of [2,1]){
      await page.click('#stick-mode input[value="'+mode+'"]');
      await page.waitForFunction(mode=>document.querySelector('#radio [data-mode-label]').textContent==='MODE '+mode,mode);
      await page.keyboard.press('Escape');
      await page.waitForFunction(mode=>document.querySelector('#radio [data-cap="'+(2-mode)+'"]').getAttribute('transform')==='translate(0 39)',mode);
      await page.click('#setup');
    }
    for(const value of ['Low','Medium','Ultra','High']){
      await page.selectOption('#quality',value);
      await page.waitForTimeout(260);
    }
    await page.selectOption('#time','22');
    await page.selectOption('#weather','cloudy');
    await page.waitForTimeout(350);
    await shot('-settings');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(220);
    await shot('-night');
    await page.setViewportSize({width:390,height:844});
    await page.waitForTimeout(320);
    await shot('-mobile');
    await page.click('#help');
    assert(await page.locator('#guide').isVisible());
    await page.click('#close');
  }
  assert.deepEqual(errors,[]);
}finally{await browser.close()}
