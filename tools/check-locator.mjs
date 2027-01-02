// Virtual TX16S: switches are chosen by name and connected by moving them once.
// CHROME_PATH=/path/to/chromium node tools/check-locator.mjs [url] [crash]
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
  const load=async()=>{
    await page.goto(url+'?aircraft=fms_p51_voodoo_1100mm_4s',{waitUntil:'domcontentloaded'});
    await page.waitForFunction(()=>window.sagotAirfield?.aircraft.userData.loaded&&document.querySelector('#load').hidden);
    await page.evaluate(()=>{const s=document.querySelector('#quality');s.value='Low';s.dispatchEvent(new Event('change'));});
  };
  const open=async()=>{
    await load();
    // Only the settings panel matters here; skip drawing the airfield.
    await page.evaluate(()=>{sagotAirfield.scene.visible=false;});
    await page.click('#mode-link');
    await page.waitForSelector('#tx-model #radio canvas');
  };
  const place=()=>page.evaluate(()=>{const m=document.querySelector('.tx-marker');return m.hidden?null:m.dataset.place;});
  const says=pattern=>page.waitForFunction(p=>new RegExp(p).test(document.querySelector('#tx-locate p').textContent),pattern);
  const button=(i,on)=>page.evaluate(([i,on])=>{testPad.buttons[i]={pressed:on,value:+on};},[i,on]);
  const axis=(i,v)=>page.evaluate(([i,v])=>{testPad.axes[i]=v;},[i,v]);
  const sel=key=>'[data-aircraft-switch='+key+']',mapping=()=>page.evaluate(()=>sagotAirfield.switches.mapping);
  const option=(key,id)=>page.evaluate(([key,id])=>{const o=document.querySelector('[data-aircraft-switch='+key+'] [value="place:'+id+'"]');return [o.text,o.disabled];},[key,id]);
  await mkdir('captures',{recursive:true});
  const shot=async name=>{
    await page.addStyleTag({content:'.tx-marker{animation:none!important}'});
    await page.screenshot({path:'captures/locator-'+name+'.png'});
  };
  if(process.argv[3]!=='crash'){
    await open();
    await page.selectOption('[data-source]','0');
    await page.waitForFunction(()=>!document.querySelector('[data-aircraft-switch=gear]').disabled);
    await shot('start');
    assert.deepEqual(await option('gear','SF'),['SF · 2단',false]);
    assert.deepEqual(await option('flap','SD'),['SD · 3단 · 권장',false]);
    // The owner's layout: gear on SC, flaps on SD.
    await page.selectOption(sel('gear'),'place:SC');
    await says('SC를 한 번 움직이세요');
    assert.equal(await place(),'SC');
    await shot('connect');
    await axis(4,0);
    await says('기어 → SC · 3단. 위 기어 올림, 중간 반응 없음, 아래 기어 내림');
    // The same switch cannot work the flaps.
    assert.deepEqual(await option('flap','SC'),['SC · 3단 · 기어에서 사용 중',true]);
    await page.selectOption(sel('flap'),'place:SD');
    await says('SD를 한 번 움직이세요');
    await page.waitForTimeout(400);
    await axis(4,1);
    await says('기어에 쓰는 SC 스위치로 등록되어');
    assert.equal((await mapping()).flap,'');
    await axis(5,0);
    await says('플랩 → SD · 3단. 위 플랩 올림, 중간 플랩 1단, 아래 플랩 2단');
    await page.evaluate(()=>document.activeElement.blur());
    // Moving a switch lights it on the radio and brings its part into view.
    const part=(text,tag)=>page.waitForFunction(([t,g])=>document.querySelector('#servo-part').textContent===t&&document.querySelector('.tx-marker').dataset.tag===g,[text,tag]);
    for(const [value,name] of [[1,'아래'],[-1,'위']]){await axis(5,value);await part('플랩','SD '+name);}
    await axis(5,0);await part('플랩','SD 중간');
    await shot('owner');
    await axis(4,-1);await part('기어','SC 위');assert.ok(await page.evaluate(()=>document.querySelector('.tx-spots').hidden));await shot('gear');
    await axis(4,1);await part('기어','SC 아래');
    // Wrong names are put right in one step; the functions keep their names.
    await axis(4,0);await part('기어','SC 중간');
    await page.selectOption('#tx-locate select','SD');
    await says('SC와 SD의 이름을 맞바꿨습니다. 기어 → SC, 플랩 → SD');
    assert.deepEqual([(await mapping()).gear,(await mapping()).flap],['axis:5','axis:4']);
    await shot('renamed');
    await axis(4,1);await part('플랩','SD 아래');
    assert.equal(await page.textContent('[data-switch=flap]>small'),'아래 · 2단');
    await page.selectOption('#tx-locate select','SC');await says('맞바꿨습니다');
    // Connecting SD again with the switch known as SC.
    await page.click('[data-switch=flap] [data-more]');await page.click('[data-switch=flap] [data-relink]');
    await says('SD를 한 번');await page.waitForTimeout(400);await axis(4,-1);await says('실제로 SD였다면');
    await page.selectOption('#tx-locate select','SD');await says('맞바꿨습니다');
    assert.deepEqual([(await mapping()).gear,(await mapping()).flap],['axis:5','axis:4']);
    await page.waitForTimeout(300);await axis(4,0);await part('플랩','SD 중간');
    await page.selectOption('#tx-locate select','SC');await says('맞바꿨습니다');
    await page.click('[data-switch=flap] [data-more]');
    // Two switches chosen before either is moved are asked for in that order.
    await page.selectOption(sel('gyro'),'place:SE');await page.selectOption(sel('brake'),'place:SG');
    await says('SE를 한 번.*다음은 SG');await shot('order');await page.waitForTimeout(400);
    await axis(6,1);await says('SG를 한 번|SG도 한 번');await page.waitForTimeout(400);await axis(7,-1);await says('브레이크 → SG');
    assert.deepEqual([(await mapping()).gyro,(await mapping()).brake],['axis:6','axis:7']);
    await page.click('#reset-radio');await page.click('#reset-radio');
    await page.evaluate(()=>{for(const k of Object.keys(localStorage))if(k.startsWith('sagot.tx.places'))localStorage.setItem(k,JSON.stringify({'axis:4':'SC','axis:5':'SD'}));});
    await axis(6,0);await axis(7,0);await axis(4,1);await axis(5,0);await open();
    await page.waitForFunction(()=>!document.querySelector('[data-aircraft-switch=gear]').disabled);
    await page.selectOption(sel('gear'),'place:SC');await page.selectOption(sel('flap'),'place:SD');await says('플랩 → SD');
    // Gear to another switch: its old one is free at once, also for the flaps,
    // and the gear still gets the new one when that is moved.
    await page.selectOption(sel('gear'),'place:SA');await says('SA를 한 번 움직이세요');
    assert.deepEqual(await option('flap','SC'),['SC · 3단 · 권장',false]);
    await page.selectOption(sel('flap'),'place:SC');
    await says('플랩 → SC.*기어에 쓸 SA도 한 번');
    assert.deepEqual(await option('rate','SA'),['SA · 3단 · 기어에서 사용 중',true]);
    await page.waitForTimeout(400);await axis(6,1);await says('기어 → SA');
    assert.deepEqual([(await mapping()).gear,(await mapping()).flap],['axis:6','axis:4']);
    // Leaving the tab before moving the new switch keeps the old one free.
    await page.selectOption(sel('gear'),'place:SE');await says('SE를 한 번');
    await page.click('[data-tab=mix]');
    assert.equal((await mapping()).gear,'');assert.equal(await place(),null);
    await page.click('[data-tab=controls]');await says('SE를 한 번');
    await page.click('[data-switch=gear] [data-cancel-link]');
    // Giving up returns the former switch.
    await page.selectOption(sel('gear'),'place:SE');await says('SE를 한 번');
    await page.click('[data-switch=gear] [data-cancel-link]');
    assert.equal((await mapping()).gear,'axis:6');
    await page.selectOption(sel('flap'),'place:SD');await page.selectOption(sel('gear'),'place:SC');
    assert.deepEqual([(await mapping()).gear,(await mapping()).flap],['axis:4','axis:5']);
    await page.click('[data-switch=flap] [data-look]');await page.waitForFunction(()=>document.querySelector('#servo-part').textContent==='플랩');
    // A three-position switch on a button has no middle, and says what to do.
    await page.selectOption(sel('gyro'),'place:SB');
    await says('SB를 한 번');await page.waitForTimeout(400);
    await button(3,true);
    await says('CH5~CH8 중 빈 채널의 Source를 SB로');
    await page.selectOption(sel('gyro'),'');
    assert.equal((await mapping()).gyro,'');
    // Known names work at once.
    await page.selectOption(sel('rate'),'place:SB');
    await says('레이트 → SB');
    await page.click('[data-switch=flap] [data-more]');
    await page.fill('[data-flap=full]','30');await page.locator('[data-flap=full]').blur();
    await page.selectOption('[data-stage="1"]','2');
    assert.deepEqual(await page.evaluate(()=>[sagotAirfield.switches.modes.flap.stages,sagotAirfield.flight.controls.tx.flap.full]),[[0,2,2],30]);
    await page.evaluate(()=>{document.querySelector('#options').scrollTop=0;});
    await shot('details');
    await page.click('[data-switch=flap] [data-plain]');
    assert.equal(await page.evaluate(()=>sagotAirfield.flight.controls.tx.flap),undefined);
    await page.click('[data-switch=flap] [data-more]');
    await page.evaluate(()=>{const o=document.querySelector('#options');o.scrollTop=o.scrollHeight;});
    const gone=await page.evaluate(()=>{const o=document.querySelector('#options').getBoundingClientRect(),m=document.querySelector('.tx-stage').getBoundingClientRect();return [o.top-m.top,m.bottom-o.bottom];});
    assert.ok(Math.max(...gone)<1,'radio picture cut off by '+gone);
    await shot('bottom');
    await page.setViewportSize({width:390,height:844});
    await page.waitForTimeout(300);
    assert.ok(await page.evaluate(()=>{const o=document.querySelector('#options');return o.scrollWidth<=o.clientWidth+1;}));
    await page.evaluate(()=>{document.querySelector('#aircraft-switch-map').scrollIntoView();});
    await shot('mobile');
    await page.setViewportSize({width:1500,height:800});
    await open(); // the radio, its names and the assignments survive a reload
    assert.equal(await page.inputValue('[data-source]'),'0');
    await page.waitForFunction(()=>document.querySelector('[data-aircraft-switch=gear]').value==='place:SC');
    assert.deepEqual(await mapping(),{gear:'axis:4',flap:'axis:5',gyro:'',rate:'button:3',brake:'',reverse:''});
    // The environment goes back to its defaults and leaves the radio alone.
    await page.click('[data-tab=environment]');
    await page.evaluate(()=>{for(const [id,v] of [['weather','mist'],['time','8'],['brightness','70'],['wind-speed','7']]){const n=document.getElementById(id);n.value=v;n.dispatchEvent(new Event('input'));n.dispatchEvent(new Event('change'));}});
    await page.click('#reset-environment');await page.click('#reset-environment');
    assert.deepEqual(await page.evaluate(()=>['weather','time','brightness','quality'].map(id=>document.getElementById(id).value)),['clear','14','100','Auto']);
    assert.equal(await page.evaluate(()=>document.getElementById('wind-speed').value===document.getElementById('wind-speed').defaultValue),true);
    assert.equal((await mapping()).gear,'axis:4');
    await page.locator('#reset-environment').scrollIntoViewIfNeeded();await shot('environment');
    await page.evaluate(()=>{const s=document.querySelector('#quality');s.value='Low';s.dispatchEvent(new Event('change'));});
    await page.click('#close');
    assert.equal(await place(),null);
    // Every lever position on the parked aircraft.
    const state=()=>page.evaluate(()=>[sagotAirfield.switches.gearDown,sagotAirfield.switches.flap]);
    for(const [gear,flap,want] of [[1,-1,[true,0]],[0,0,[true,1]],[-1,1,[false,2]],[0,0,[false,1]],[1,-1,[true,0]]]){
      await axis(4,gear);await axis(5,flap);
      await page.waitForFunction(w=>sagotAirfield.switches.gearDown===w[0]&&sagotAirfield.switches.flap===w[1],want);
      assert.deepEqual(await state(),want);
    }
    // Another aircraft has its own set; known names work there at once.
    const choose=async id=>{
      await page.evaluate(id=>document.querySelector('[data-aircraft="'+id+'"]').click(),id);
      await page.waitForFunction(()=>sagotAirfield.aircraft.userData.loaded);
      await page.click('#mode-link');await page.waitForTimeout(400);
    };
    await choose('freewing_vulcan_70mm_edf_6s');
    assert.deepEqual(await mapping(),{gear:'',flap:'',gyro:'',rate:'',brake:'',reverse:''});
    await page.selectOption(sel('flap'),'place:SC');await says('플랩 → SC');
    await page.check('[data-reverse=throttle]');
    await page.evaluate(()=>{document.querySelector('#options').scrollTop=0;});await shot('vulcan');
    await page.click('#close');
    await choose('fms_p51_voodoo_1100mm_4s');
    assert.deepEqual(await mapping(),{gear:'axis:4',flap:'axis:5',gyro:'',rate:'button:3',brake:'',reverse:''});
    assert.equal(await page.isChecked('[data-reverse=throttle]'),false);
    // Reverse needs its switch off once; the throttle brake is off by default.
    await page.selectOption(sel('reverse'),'place:SG');await says('SG를 한 번');await page.waitForTimeout(400);
    await axis(7,1);await says('역추진 → SG · 3단. 위 꺼짐, 중간 꺼짐, 아래 역추진 100%');
    assert.equal(await page.isChecked('#motor-brake'),false);
    await page.check('#motor-brake');
    assert.equal(await page.evaluate(()=>sagotAirfield.flight.controls.tx.motorBrake),true);
    await page.evaluate(()=>{document.querySelector('#options').scrollTop=0;});await shot('reverse');
    await page.locator('#motor-brake').scrollIntoViewIfNeeded();await shot('brake');
    await axis(7,0);await page.waitForTimeout(300);
    await page.click('#close');
    const reversed=on=>page.waitForFunction(on=>sagotAirfield.switches.reverse===on,on);
    await reversed(false);await axis(7,1);await reversed(true);await axis(7,-1);await reversed(false);
    await page.click('#mode-link');
    // The reset clears this aircraft, and it stays cleared.
    await page.click('#reset-radio');
    assert.equal((await mapping()).gear,'axis:4'); // the first press only asks
    await shot('reset');
    await page.click('#reset-radio');
    assert.deepEqual(await mapping(),{gear:'',flap:'',gyro:'',rate:'',brake:'',reverse:''});
    assert.equal(await page.isChecked('#motor-brake'),false);
    await open();
    await page.waitForFunction(()=>!document.querySelector('[data-aircraft-switch=gear]').disabled);
    assert.deepEqual(await mapping(),{gear:'',flap:'',gyro:'',rate:'',brake:'',reverse:''});
    await page.click('#close');await choose('freewing_vulcan_70mm_edf_6s');
    assert.equal((await mapping()).flap,'axis:4');
    assert.equal(await page.isChecked('[data-reverse=throttle]'),true);
  }else{
    // After a crash the aircraft view shows an undamaged aircraft that follows
    // the sticks, and leaves the wreck alone.
    await load();
    await page.click('#launch');
    await page.waitForFunction(()=>sagotAirfield.flight.time>.2);
    await page.evaluate(()=>{const f=sagotAirfield.flight;f.controlAngles.pitch=.29;f.position.y+=12;f.velocity.set(0,-30,-10);f.grounded=false;});
    await page.waitForFunction(()=>sagotAirfield.flight.crashed&&sagotAirfield.breakup.active);
    const mask=await page.evaluate(()=>sagotAirfield.flight.damage.mask);
    await page.click('#setup');await page.click('[data-tab=controls]');
    await page.waitForFunction(()=>/엘리베이터\s*(0\.0|0)°/.test(document.querySelector('#surface-setup').innerText.replace(/\n/g,'')));
    await page.waitForTimeout(6000);
    const shades=await page.evaluate(()=>{const c=document.querySelector('#servo-view'),d=c.getContext('2d').getImageData(0,0,c.width,c.height).data,s=new Set();for(let i=0;i<d.length;i+=400)s.add(d[i]+','+d[i+1]+','+d[i+2]);return s.size;});
    assert.ok(shades>100,'aircraft view is blank: '+shades);
    await page.locator('.servo-check').scrollIntoViewIfNeeded();
    await shot('crash');
    await page.click('#close');
    await page.waitForTimeout(3000);
    assert.deepEqual(await page.evaluate(()=>[sagotAirfield.flight.crashed,sagotAirfield.breakup.active,sagotAirfield.flight.damage.mask,sagotAirfield.aircraft.visible]),[true,true,mask,false]);
  }
  assert.deepEqual(errors,[]);
  console.log('locator passed');
}finally{await browser.close();}
