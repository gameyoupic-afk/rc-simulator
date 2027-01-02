// Browser check: kerb on screen, every damage level, loose parts, replay, reset.
//   CHROME_PATH=... node tools/damage-shots.mjs [survey|classic] [output folder] [url] [angel,voodoo,dago,vulcan,corsair]
import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';
import {resolve} from 'node:path';
import {mkdir} from 'node:fs/promises';
const [terrain='survey',out='captures',base='http://127.0.0.1:8173/',only='angel,voodoo,dago,vulcan,corsair']=process.argv.slice(2);
const url=new URL(base);url.searchParams.set('terrain',terrain);await mkdir(out,{recursive:true});
const browser=await chromium.launch({...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:'chrome'}),
  args:['--disable-background-timer-throttling','--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
try{
  const page=await browser.newPage({reducedMotion:'reduce',viewport:{width:960,height:540}}),errors=[];
  page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
  if(url.hostname==='127.0.0.1')await page.route('http://127.0.0.1:8173/**',async route=>{
    const path=new URL(route.request().url()).pathname.slice(1)||'index.html';
    if(!/^[A-Za-z0-9_.\/-]+$/.test(path)||path.includes('..'))return route.abort();
    try{await route.fulfill({path:resolve(path)});}catch{await route.fulfill({status:404});}
  });
  await page.goto(url.href,{waitUntil:'domcontentloaded',timeout:60000});
  await page.waitForFunction(()=>window.sagotAirfield?.aircraft.userData.loaded&&document.querySelector('#load').hidden,null,{timeout:120000});
  await page.evaluate(()=>{const s=document.querySelector('#quality');s.value='Low';s.dispatchEvent(new Event('change'));
    const a=document.querySelector('#adaptive');if(a.checked)a.click();});
  for(const [name,id] of [['angel','angel-f3a'],['voodoo','fms_p51_voodoo_1100mm_4s'],['dago','fms_p51_dago_red_1100mm_4s'],['vulcan','freewing_vulcan_70mm_edf_6s'],['corsair','fms_f4u_corsair_1400mm']].filter(a=>only.split(',').includes(a[0]))){
    await page.evaluate(id=>{document.querySelector(`[data-aircraft="${id}"]`).click();},id);
    await page.waitForFunction(id=>sagotAirfield.aircraft.userData.loaded&&sagotAirfield.flight.config.aircraft_id===id,id,{timeout:90000});
    await page.click('#launch',{timeout:60000});
    await page.evaluate(()=>sagotAirfield.views.set(2));
    for(const [speed,angle] of [[8,30],[14,-35],[18,35]]){
      await page.evaluate(([speed,angle])=>{
        document.querySelector('#reset').click();
        const f=sagotAirfield.flight,half=-angle*Math.PI/360;
        f.quaternion.premultiply(f.quaternion.clone().set(0,Math.sin(half),0,Math.cos(half)));
        f.velocity.set(0,0,-speed).applyQuaternion(f.quaternion);f.velocity.y=0;
      },[speed,angle]);
      await page.waitForFunction(()=>{const f=sagotAirfield.flight;return f.crashed&&(sagotAirfield.breakup.elapsed>1.5)||f.time>4.5;},null,{timeout:120000});
      await page.waitForTimeout(700);
      const state=await page.evaluate(()=>({text:sagotAirfield.flight.damage.describe(),cause:sagotAirfield.flight.damage.causeText,
        message:document.querySelector('#message').textContent,loose:sagotAirfield.breakup.loose.map(p=>p.node.name),crashed:sagotAirfield.flight.crashed}));
      console.log(name,speed+'@'+angle,JSON.stringify(state));
      await page.screenshot({path:out+'/'+terrain+'-'+name+'-'+speed+(angle<0?'-right':'')+'.png',timeout:90000});
    }
    if(name==='angel'){
      await page.evaluate(()=>document.querySelector('#replay-open').click());
      await page.evaluate(()=>{const r=sagotAirfield.replay;r.playing=false;r.seek(r.recording.duration);});await page.waitForTimeout(800);
      assert(await page.evaluate(()=>sagotAirfield.replay.flight.damage.level>0));
      await page.evaluate(()=>{sagotAirfield.replay.seek(0);});await page.waitForTimeout(800);
      assert.equal(await page.evaluate(()=>sagotAirfield.replay.flight.damage.level),0);
      await page.evaluate(()=>document.querySelector('#replay-close').click());
    }
    await page.evaluate(()=>{document.querySelector('#reset').click();});await page.waitForTimeout(600);
    const clean=await page.evaluate(()=>({level:sagotAirfield.flight.damage.level,mask:sagotAirfield.aircraft.userData.damageRig.mask,loose:sagotAirfield.breakup.loose.length}));
    assert.deepEqual(clean,{level:0,mask:0,loose:0});
    await page.evaluate(()=>document.querySelector('#main-menu').click());
  }
  assert.deepEqual(errors,[]);console.log('OK');
}finally{await browser.close();}
