// Isolated Chrome test: official JS client, local game, no outgoing account requests.
import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';
import {resolve} from 'node:path';
import {mkdir} from 'node:fs/promises';
const browser=await chromium.launch({channel:'chrome',args:['--enable-gpu']});
const origin='http://127.0.0.1:8173/';
const api='https://blueskytest.supabase.co';
const user={id:'00000000-0000-4000-8000-000000000001',email:'pilot@example.test',aud:'authenticated',role:'authenticated',app_metadata:{provider:'email'},user_metadata:{}};
const errors=[];
let row=null,allowed=false,registration=null,logins=0;
try{
  await mkdir('captures',{recursive:true});
  const page=await browser.newPage({reducedMotion:'reduce',viewport:{width:1366,height:768}});
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',e=>{if(e.type()==='error'&&!e.text().includes('422'))errors.push(e.text().slice(0,180));});
  await page.route('**/*',async route=>{
    const req=route.request(),url=new URL(req.url());
    if(url.origin===api){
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
  const ready=async()=>{await page.waitForSelector('#load',{state:'hidden'});await page.waitForSelector('#briefing [data-cloud=save]');};
  const shot=key=>page.screenshot({path:'captures/pilot-'+key+'.jpg',quality:90});
  const credentials=async(id='하늘Pilot')=>{
    await page.fill('#cloud-id',id);
    await page.fill('#cloud-password','test-only-pass');
  };
  await page.goto(origin);
  await ready();
  await page.evaluate(()=>localStorage.setItem('private-other-app','never copy'));
  await page.click('#mode-link');
  await page.click('#stick-mode input[value="2"]');
  await page.click('#panel [data-cloud=save]');
  await credentials();
  await shot('save');
  await page.click('#cloud-submit');
  await page.waitForFunction(()=>document.querySelector('#cloud-note').textContent.includes('준비 중입니다'));
  assert.equal(registration,null);
  allowed=true;
  await credentials();
  await page.click('#cloud-submit');
  await page.waitForFunction(()=>document.querySelector('#cloud-note').textContent.includes('서버에 저장했습니다'));
  assert.equal(row.revision,1);
  assert.equal(row.settings.values['sagot.stickMode'],2);
  assert(!JSON.stringify(row.settings).includes('never copy'));
  assert(!JSON.stringify(row.settings).includes(user.email));
  assert(!JSON.stringify(row.settings).includes(registration.password));
  assert.equal(await page.inputValue('#cloud-password'),'');
  await page.click('#cloud-close');
  await page.click('#stick-mode input[value="1"]');
  await page.waitForTimeout(2400);
  assert.equal(row.revision,2);
  assert.equal(row.settings.values['sagot.stickMode'],1);
  assert.equal(await page.evaluate(()=>localStorage.getItem('sagot.stickMode')),'2');
  await page.click('#panel [data-cloud=load]');
  await Promise.all([page.waitForEvent('load'),page.click('#cloud-logout')]);
  await ready();
  assert.equal(await page.inputValue('#stick-mode input:checked'),'2');
  await page.setViewportSize({width:390,height:844});
  for(const [width,height] of [[320,640],[640,360],[390,844]]){
    await page.setViewportSize({width,height});
    const logo=await page.locator('#briefing h1').boundingBox();
    for(const button of await page.locator('.hangar-tools button').all()){
      const b=await button.boundingBox();
      assert(b.x>=logo.x+logo.width||b.y>=logo.y+logo.height,`logo overlap at ${width}px`);
      assert(b.x>=0&&b.x+b.width<=width,'control outside viewport');
    }
  }
  await shot('mobile-home');
  await page.click('#briefing [data-cloud=save]');
  await credentials();
  await page.click('#cloud-submit');
  await page.waitForFunction(()=>document.querySelector('#cloud-note').textContent.includes('이미 사용'));
  assert.equal(row.revision,2);
  await page.click('#cloud-switch');
  await credentials('하늘PILOT');
  await shot('mobile-load');
  await Promise.all([page.waitForEvent('load'),page.click('#cloud-submit')]);
  await ready();
  assert.equal(logins,1);
  assert.equal(await page.inputValue('#stick-mode input:checked'),'1');
  await page.click('#mode-link');
  await shot('mobile-settings');
  await page.click('#panel [data-cloud=load]');
  await Promise.all([page.waitForEvent('load'),page.click('#cloud-confirm')]);
  await ready();
  assert.equal(row.revision,2);
  assert.deepEqual(errors,[]);
  console.log('Blocked registration, new pilot, first save, autosave, guest isolation, duplicate ID and restore passed');
} catch(error){
  console.log(errors);throw error;
}finally{await browser.close();}
