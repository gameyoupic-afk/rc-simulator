// Isolated Chrome test: official JS client, local game, no outgoing account requests.
import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';
import {resolve} from 'node:path';
import {mkdir} from 'node:fs/promises';
const browser=await chromium.launch({...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:'chrome'}),args:['--enable-gpu',...(process.env.CHROME_PATH?['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader']:[])]});
const origin='http://127.0.0.1:8173/';
const api='https://blueskytest.supabase.co';
const user={id:'00000000-0000-4000-8000-000000000001',email:'pilot@example.test',aud:'authenticated',role:'authenticated',app_metadata:{provider:'email'},user_metadata:{}};
const errors=[];
let down=false,row=null,allowed=false,registration=null,logins=0;
try{
  await mkdir('captures',{recursive:true});
  const page=await browser.newPage({reducedMotion:'reduce',viewport:{width:1366,height:768}});
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',e=>{if(e.type()==='error'&&!/422|ERR_FAILED/.test(e.text()))errors.push(e.text().slice(0,180));});
  await page.route('**/*',async route=>{
    const req=route.request(),url=new URL(req.url());
    if(url.origin===api){
      if(down)return route.abort();
      const opts={headers:{'access-control-allow-origin':'*','access-control-allow-methods':'GET,POST,PATCH,OPTIONS','access-control-allow-headers':'*'}};
      if(req.method()==='OPTIONS')return route.fulfill({...opts,status:204});
      const send=json=>route.fulfill({...opts,json});
      if(url.pathname==='/auth/v1/settings')return send({external:{email:true},disable_signup:false,mailer_autoconfirm:allowed});
      if(url.pathname==='/auth/v1/signup'||url.pathname==='/auth/v1/token'){
        const body=req.postDataJSON();
        if(url.pathname.endsWith('signup')){
          if(registration)return route.fulfill({...opts,status:422,json:{code:'user_already_exists',error_code:'user_already_exists',msg:'Duplicate ID'}});
          registration=body;
          user.email=body.email;
          user.user_metadata=body.data;
        }else{
          assert.equal(body.email,registration.email);
          assert.equal(body.password,registration.password);
          logins++;
        }
        const payload=Buffer.from(JSON.stringify({sub:user.id,exp:Math.floor(Date.now()/1000)+3500})).toString('base64url');
        return send({user,access_token:'e30.'+payload+'.ZmFrZQ',refresh_token:'fixture',expires_in:3600,token_type:'bearer'});
      }
      if(url.pathname==='/auth/v1/user')return send(user);
      if(url.pathname==='/auth/v1/logout')return route.fulfill({...opts,status:204});
      if(url.pathname==='/rest/v1/pilot_settings'){
        if(req.method()==='GET')return send(row?[row]:[]);
        const body=req.postDataJSON();
        if(req.method()==='PATCH'&&url.searchParams.get('revision')!=='eq.'+row.revision)return send([]);
        row={revision:(row?.revision??0)+1,settings:body.settings};
        return send([{revision:row.revision}]);
      }
    }
    if(url.origin==='https://cdn.jsdelivr.net')return route.fulfill({path:resolve('node_modules/@supabase/supabase-js/dist/umd/supabase.js'),headers:{'access-control-allow-origin':'*'}});
    if(!req.url().startsWith(origin))return route.abort();
    if(url.pathname==='/src/cloud/config.js')return route.fulfill({contentType:'text/javascript',body:`export const cloud={url:'${api}',publishableKey:'sb_publishable_test',pilotId:true};`});
    const path=url.pathname.slice(1)||'index.html';
    if(!/^[a-zA-Z0-9_.\/-]+$/.test(path)||path.includes('..'))return route.abort();
    await route.fulfill({path:resolve(path)});
  });
  // The login screen skips automated browsers, which start as guests.
  await page.addInitScript(()=>Object.defineProperty(Navigator.prototype,'webdriver',{get:()=>false}));
  const begun=Date.now();
  const loaded=async()=>{await page.waitForSelector('#load',{state:'hidden',timeout:180000});console.log('loaded',Math.round((Date.now()-begun)/1000)+' s');};
  const shot=key=>page.screenshot({path:'captures/pilot-'+key+'.png'});
  const note=text=>page.waitForFunction(t=>document.querySelector('#cloud-note').textContent.includes(t),text);
  const label=()=>page.textContent('#briefing [data-pilot]');
  const mode=()=>page.evaluate(()=>document.querySelector('#stick-mode input:checked').value);
  const local=()=>page.evaluate(()=>localStorage.getItem('sagot.stickMode'));
  const setMode=async value=>{
    await page.click('#mode-link');
    await page.click('#stick-mode input[value="'+value+'"]');
    await page.click('#close');
  };
  const credentials=async(id='하늘Pilot')=>{
    await page.fill('#cloud-id',id);
    await page.fill('#cloud-password','test-only-pass');
  };
  const closed=()=>page.waitForSelector('#cloud-dialog',{state:'hidden'});
  await page.goto(origin+'?terrain=classic');
  await loaded();
  // A guest: login screen right after loading, settings in this browser.
  await page.waitForSelector('#cloud-login');
  assert.equal(await page.textContent('#cloud-heading'),'로그인');
  await page.waitForTimeout(1500);
  await shot('login');
  await page.evaluate(()=>localStorage.setItem('private-other-app','never copy'));
  await page.click('#cloud-guest');
  await setMode(2);
  assert.equal(await local(),'2');
  // New ID: refused until the server is ready, then saved at once.
  await page.click('#briefing [data-cloud=pilot]');
  await page.click('#cloud-switch');
  await credentials();
  await shot('join');
  await page.click('#cloud-submit');
  await note('준비 중입니다');
  assert.equal(registration,null);
  allowed=true;
  await credentials();
  await page.click('#cloud-submit');
  await closed();
  assert.equal(row.revision,1);
  assert.equal(row.settings.values['sagot.stickMode'],2);
  assert(!JSON.stringify(row.settings).includes('never copy'));
  assert(!JSON.stringify(row.settings).includes(user.email));
  assert(!JSON.stringify(row.settings).includes(registration.password));
  assert.equal(await page.inputValue('#cloud-password'),'');
  assert.equal(await label(),'하늘pilot');
  assert(await page.isDisabled('#briefing [data-cloud=save]'));
  await shot('saved');
  // Changes act at once and wait for the pilot to save them.
  await setMode(1);
  await page.waitForTimeout(2400);
  assert.equal(row.revision,1);
  assert.equal(await mode(),'1');
  assert(await page.isEnabled('#briefing [data-cloud=save]'));
  await shot('unsaved');
  await page.click('#mode-link');
  await page.waitForTimeout(600);
  await shot('panel');
  await page.click('#close');
  // Another map reloads the game without asking and keeps them.
  await page.click('#map-link');
  await Promise.all([page.waitForEvent('load'),page.selectOption('#terrain','survey')]);
  await loaded();
  assert.equal(await page.isVisible('#cloud-dialog'),false);
  assert.equal(await mode(),'1');
  assert(await page.isEnabled('#briefing [data-cloud=save]'));
  // Back to the last save, then a saved change.
  await page.click('#briefing [data-cloud=pilot]');
  await shot('account');
  await page.click('#cloud-revert');
  await page.waitForFunction(()=>document.querySelector('#stick-mode input:checked').value==='2');
  await note('모두 저장되어');
  await page.click('#cloud-close');
  await setMode(1);
  await page.click('#briefing [data-cloud=save]');
  await page.waitForFunction(()=>document.querySelector('#briefing [data-cloud=save]').disabled&&document.querySelector('#briefing [data-cloud=save]').textContent.includes('✓'));
  assert.equal(row.revision,2);
  assert.equal(row.settings.values['sagot.stickMode'],1);
  assert.equal(await local(),'2');
  // Next visit in a new tab, later: logged in by itself, unsaved changes gone.
  await setMode(2);
  page.on('dialog',d=>d.accept());
  await page.evaluate(()=>sessionStorage.clear());
  await page.goto(origin+'?terrain=classic');
  await loaded();
  assert.equal(await page.isVisible('#cloud-dialog'),false);
  assert.equal(await label(),'하늘pilot');
  assert.equal(await mode(),'1');
  assert(await page.isDisabled('#briefing [data-cloud=save]'));
  // Saved elsewhere in the meantime: this window must not overwrite it.
  row={revision:3,settings:{version:1,values:{...row.settings.values,'sagot.wind':{speed:6,from:90,pattern:'steady'}}}};
  await setMode(2);
  await page.click('#briefing [data-cloud=save]');
  await note('먼저 저장했습니다');
  assert.equal(row.revision,3);
  await page.click('#cloud-revert');
  await page.waitForFunction(()=>document.querySelector('#wind-speed').value==='6');
  assert.equal(await mode(),'1');
  // Logout returns to the guest profile of this browser.
  await page.click('#cloud-logout');
  await note('로그아웃했습니다');
  assert.equal(await mode(),'2');
  assert.notEqual(await page.inputValue('#wind-speed'),'6');
  assert.equal(await label(),'로그인');
  assert.equal(await page.evaluate(()=>localStorage.getItem('bluesky-auth-v1')),null);
  await page.setViewportSize({width:390,height:844});
  await page.waitForTimeout(600);
  await shot('mobile-login');
  // A taken ID, then login without loading the airfield again.
  await page.click('#cloud-switch');
  await credentials();
  await page.click('#cloud-submit');
  await note('이미 사용');
  assert.equal(row.revision,3);
  await page.click('#cloud-switch');
  await credentials('하늘PILOT');
  await page.evaluate(()=>{window.sameGame=true;});
  await page.click('#cloud-submit');
  await closed();
  assert.equal(logins,1);
  assert(await page.evaluate(()=>window.sameGame));
  assert.equal(await mode(),'1');
  assert.equal(await page.inputValue('#wind-speed'),'6');
  assert(await page.isDisabled('#briefing [data-cloud=save]'));
  await setMode(2);
  for(const [width,height] of [[320,640],[640,360],[390,844]]){
    await page.setViewportSize({width,height});
    const logo=await page.locator('#briefing h1').boundingBox();
    for(const button of await page.locator('.hangar-tools button:visible').all()){
      const b=await button.boundingBox();
      assert(b.x>=logo.x+logo.width||b.y>=logo.y+logo.height,`logo overlap at ${width}px`);
      assert(b.x>=0&&b.x+b.width<=width,'control outside viewport');
    }
  }
  await shot('mobile-home');
  // Server out of reach at the next start: say so, keep the login, connect later.
  down=true;
  await page.goto(origin+'?terrain=classic');
  await loaded();
  await note('연결하지 못했습니다');
  assert.equal(await label(),'로그인');
  down=false;
  await page.click('#cloud-retry');
  await closed();
  assert.equal(await label(),'하늘pilot');
  assert.equal(await mode(),'1');
  assert.deepEqual(errors,[]);
  console.log('Login after loading, guest, new pilot, save on request, map change, automatic login, conflict, logout and offline start passed');
} catch(error){
  console.log(errors);throw error;
}finally{await browser.close();}
