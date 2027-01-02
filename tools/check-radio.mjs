import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';

const address = process.argv[2] ?? 'http://127.0.0.1:8174/';
const tag = address.startsWith('https:') ? 'public' : 'local';
const browser = await chromium.launch(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH,args:['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader']}:{channel:'chrome',args:['--enable-gpu']});
try {
  const page = await browser.newPage({reducedMotion:'reduce',viewport:{width:1366,height:768}});
  page.setDefaultTimeout(90000);
  const errors = [];
  page.on('pageerror',e => errors.push(e.message));
  page.on('console',m => { if (m.type()==='error') errors.push(m.text()); });
  const shot = key => page.screenshot({path:'captures/'+tag+'-setup-'+key+'.jpg',quality:92});
  const axes = async a => {
    await page.evaluate(values => window.testPad.axes=values,a);
    await page.waitForTimeout(220);
    // Software rendering can take longer than that per frame; let the page read the pad.
    await page.evaluate(()=>new Promise(done=>{let n=3;const tick=()=>--n?requestAnimationFrame(tick):done();requestAnimationFrame(tick);}));
  };
  const open = async () => {
    await page.click('#mode-link');
    await page.waitForSelector('#tx-model #radio canvas');
  };
  await page.goto(address,{timeout:60000});
  await page.waitForFunction(()=>window.sagotAirfield&&document.querySelector('#load').hidden);
  // Software rendering: draw the airfield only for the flight at the end.
  if(process.env.CHROME_PATH)await page.evaluate(()=>{sagotAirfield.scene.visible=false;const s=document.querySelector('#quality');s.value='Low';s.dispatchEvent(new Event('change'));});
  await open();
  assert.equal(await page.isVisible('[data-settings]'),false);
  await page.keyboard.down('ArrowRight');
  await page.waitForFunction(()=>document.querySelector('[data-value=roll]').textContent.match(/^[1-9]/));
  await shot('keyboard');
  await page.keyboard.up('ArrowRight');
  await page.click('#stick-mode input[value="2"]');
  assert.equal(await page.innerText('#tx-left'),'스로틀');
  await page.click('#stick-mode input[value="1"]');
  await page.evaluate(()=>{
    window.testPad={id:'TX16S · Virtual USB',connected:true,index:0,axes:[0,0,0,1],buttons:[]};
    Object.defineProperty(navigator,'getGamepads',{configurable:true,value:()=>[testPad]});
    window.dispatchEvent(new Event('gamepadconnected'));
  });
  await page.selectOption('[data-source]','0');
  await axes([-.48,.36,.82,-.22]);
  await shot('usb');
  await page.click('[data-calibrate]');
  await axes([0,0,0,1]);
  assert.ok(await page.isDisabled('[data-next]'));
  assert.ok(await page.isDisabled('[data-axis=roll]'));
  await axes([-1,-1,-1,-1]);
  await axes([1,1,1,1]);
  await page.click('[data-next]');
  await axes([0,0,0,-1]);
  assert.ok(await page.isDisabled('[data-next]'));
  await axes([0,.05,0,1]);
  await shot('neutral');
  await page.click('[data-next]');
  await axes([-.54,.25,.8,-.2]);
  assert.ok(await page.isDisabled('[data-next]'));
  await shot('review');
  await axes([0,.05,0,1]);
  await page.click('[data-next]');
  assert.match(await page.innerText('#tx [role=status]'),/보정 완료/);
  const saved = () => page.evaluate(()=>localStorage.getItem('sagot.tx.v1.'+testPad.id));
  const profile = await saved();
  assert.equal(JSON.parse(profile).calibration[1].center,.05);
  await page.click('[data-calibrate]');
  await page.click('[data-cancel]');
  assert.equal(await saved(),profile);
  await page.selectOption('[data-axis=roll]','0');
  assert.equal(await page.inputValue('[data-axis=yaw]'),'2');
  await page.check('[data-reverse=roll]');
  for (const [key,val] of [['[data-rate-field="expo.roll"]','30'],['[data-rate-field="low.roll"]','85'],['[data-trim=roll]','3']]) {
    await page.fill(key,val);
    await page.locator(key).blur();
  }
  await axes([-1,0,0,0]);
  assert.equal(await page.innerText('[data-value=roll]'),'85%');
  await page.selectOption('[data-source]','');
  await page.selectOption('[data-source]','0');
  assert.equal(await page.inputValue('[data-trim=roll]'),'3');
  await page.click('[data-defaults]');
  await page.evaluate(()=>document.querySelector('#options').scrollTop=0);
  await page.setViewportSize({width:390,height:844});
  await axes([-.4,.24,.6,-.3]);
  await shot('mobile');
  assert.ok(await page.evaluate(()=>{const o=document.querySelector('#options');return o.scrollWidth<=o.clientWidth+1;}));
  await page.setViewportSize({width:1440,height:960});
  await page.evaluate(()=>{document.querySelector('#radio-options').closest('details').open=true;});
  await page.selectOption('#radio-side','off');
  await page.click('[data-calibrate]');
  await page.click('[data-tab=environment]');
  assert.equal(await page.isVisible('#radio'),false);
  await page.click('[data-tab=controls]');
  assert.ok(await page.isVisible('#tx-model canvas'));
  assert.ok(await page.isVisible('[data-calibrate]'));
  await page.selectOption('#radio-side','right');
  await shot('desktop');
  await page.click('[data-calibrate]');
  await page.evaluate(()=>{testPad.connected=false;});
  await page.waitForSelector('[data-wizard]',{state:'hidden'});
  assert.equal(await page.inputValue('[data-source]'),'');
  await page.click('#close');
  await page.evaluate(()=>{sagotAirfield.scene.visible=true;});
  await page.click('#launch');
  await page.waitForSelector('#hud #radio canvas');
  assert.equal(await page.locator('#radio').evaluate(el=>getComputedStyle(el).opacity),'0.55');
  await page.keyboard.press('t');
  assert.ok(await page.isHidden('#radio'));
  assert.deepEqual(errors,[]);
  console.log(tag,'keyboard, USB, calibration, restore, disconnect, mobile and HUD passed');
} finally {
  await browser.close();
}
