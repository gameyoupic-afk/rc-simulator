// Read-only connection check. Intercept all auth mutations, including registration.
import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';
import {resolve} from 'node:path';
import {mkdir} from 'node:fs/promises';
import {cloud} from '../src/cloud/config.js';

const site=process.argv[2]||'http://127.0.0.1:8173/';
const tag=process.argv[2]?'live':'local';
const browser=await chromium.launch({channel:'chrome',args:['--enable-gpu']});
try{
  const page=await browser.newPage({reducedMotion:'reduce',viewport:{width:390,height:844},serviceWorkers:'block'});
  let requests=0,signup=0;
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',async route=>{
    const req=route.request(),url=new URL(req.url());
    if(url.origin===cloud.url){
      requests++;
      const options={headers:{'access-control-allow-origin':'*','access-control-allow-methods':'GET,POST,OPTIONS','access-control-allow-headers':'*'}};
      if(req.method()==='OPTIONS')return route.fulfill({...options,status:204});
      if(req.method()==='GET'&&url.pathname==='/auth/v1/settings')return route.fulfill({...options,json:{external:{email:true},disable_signup:false,mailer_autoconfirm:true}});
      if(req.method()==='POST'&&url.pathname==='/auth/v1/signup'&&req.headers().apikey===cloud.publishableKey){
        signup++;
        return route.fulfill({...options,status:422,json:{error_code:'user_already_exists',code:'user_already_exists',msg:'Duplicate ID'}});
      }
      return route.abort();
    }
    if(req.method()!=='GET')return route.abort();
    if(url.origin==='https://cdn.jsdelivr.net'){requests++;return route.continue();}
    if(!req.url().startsWith(site))return route.abort();
    if(process.argv[2])return route.continue();
    const path=url.pathname.slice(1)||'index.html';
    if(!/^[a-zA-Z0-9_.\/-]+$/.test(path)||path.includes('..'))return route.abort();
    await route.fulfill({path:resolve(path)});
  });
  await page.goto(site);
  await page.waitForSelector('#load',{state:'hidden'});
  await page.click('#briefing [data-cloud=pilot]');
  assert.equal(requests,0,'guest should not contact cloud services');
  await mkdir('captures',{recursive:true});
  await page.screenshot({path:'captures/'+tag+'-pilot-start.jpg',quality:90});
  await page.click('#cloud-switch');
  await page.fill('#cloud-id','모의조종사');
  await page.fill('#cloud-password','fixture-only');
  await page.click('#cloud-submit');
  await page.waitForFunction(()=>document.querySelector('#cloud-note').textContent.includes('이미 사용'),null,{timeout:15000});
  assert.equal(signup,1);
  await page.click('#cloud-switch');
  assert.equal(await page.textContent('#cloud-heading'),'로그인');
  assert(await page.isEditable('#cloud-id'));
  assert.equal(await page.inputValue('#cloud-password'),'');
  await page.click('#cloud-close');
  await page.click('#launch');
  await page.waitForSelector('#hud');
  assert.deepEqual(errors,[]);
  console.log(tag,'guest, login dialog, SDK integrity, intercepted sign-up, load dialog and flight passed');
  const headers={apikey:cloud.publishableKey};
  const auth=await fetch(cloud.url+'/auth/v1/settings',{headers,redirect:'error'});
  assert.equal(auth.status,200);
  const settings=await auth.json();
  assert.equal(settings.external.email,true);
  const res=await fetch(cloud.url+'/rest/v1/pilot_settings?select=revision&limit=0',{headers,redirect:'error'});
  assert([401,403].includes(res.status));
  assert.equal((await res.json()).code,'42501');
  console.log('Live Auth 200, anonymous settings access denied, no user created',{signupDisabled:settings.disable_signup,autoConfirm:settings.mailer_autoconfirm});
}finally{await browser.close();}
