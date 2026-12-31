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
let row=null;
try{
  await mkdir('captures',{recursive:true});
  const page=await browser.newPage({viewport:{width:1366,height:768}});
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',e=>{if(e.type()==='error')errors.push(e.text().slice(0,180));});
  await page.route('**/*',async route=>{
    const req=route.request(),url=new URL(req.url());
    if(url.origin===api){
      const opts={headers:{'access-control-allow-origin':'*','access-control-allow-methods':'GET,POST,PATCH,OPTIONS','access-control-allow-headers':'*'}};
      if(req.method()==='OPTIONS')return route.fulfill({...opts,status:204});
      const send=json=>route.fulfill({...opts,json});
      if(url.pathname==='/auth/v1/otp')return send({});
      if(url.pathname==='/auth/v1/verify'){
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
    if(url.pathname==='/src/cloud/config.js')return route.fulfill({contentType:'text/javascript',body:`export const cloud={url:'${api}',publishableKey:'sb_publishable_test',emailCode:true,google:false};`});
    const path=url.pathname.slice(1)||'index.html';
    if(!/^[a-zA-Z0-9_.\/-]+$/.test(path)||path.includes('..'))return route.abort();
    await route.fulfill({path:resolve(path)});
  });
  const ready=async()=>{await page.waitForSelector('#load',{state:'hidden'});await page.waitForSelector('#cloud-open');};
  await page.goto(origin);
  await ready();
  await page.evaluate(()=>localStorage.setItem('private-other-app','never copy'));
  await page.click('#cloud-open');
  await page.fill('#cloud-email',user.email);
  await page.click('#cloud-submit');
  await page.fill('#cloud-code','123456');
  await Promise.all([page.waitForEvent('load'),page.click('#cloud-submit')]);
  await ready();
  await page.click('#cloud-open');
  assert.equal(await page.innerText('#cloud-user'),user.email);
  assert.equal(row,null);
  await page.screenshot({path:'captures/profile-first.jpg',quality:88});
  await page.click('#cloud-save');
  await page.waitForFunction(()=>document.querySelector('#cloud-open').textContent==='저장됨');
  assert.equal(row.revision,1);
  assert(!JSON.stringify(row.settings).includes('never copy'));
  assert(!JSON.stringify(row.settings).includes(user.email));
  await page.click('#cloud-close');
  await page.click('#mode-link');
  await page.click('#stick-mode input[value="2"]');
  await page.waitForTimeout(2500);
  assert.equal(row.settings.values['sagot.stickMode'],2);
  assert.equal(row.revision,2);
  assert.notEqual(await page.evaluate(()=>localStorage.getItem('sagot.stickMode')),'2');
  await page.reload();await ready();
  assert.equal(await page.inputValue('#stick-mode input:checked'),'2');
  await page.setViewportSize({width:390,height:844});
  await page.click('#cloud-open');
  await page.screenshot({path:'captures/profile-mobile.jpg',quality:86});
  assert.match(await page.innerText('#cloud-note'),/불러왔습니다/);
  await Promise.all([page.waitForEvent('load'),page.click('#cloud-logout')]);
  await ready();
  assert.equal(await page.inputValue('#stick-mode input:checked'),'1');
  assert.deepEqual(errors,[]);
  console.log('Test API: OTP, initial save, debounce, restore, logout and guest isolation passed');
} catch(error){
  console.log(errors);throw error;
}finally{await browser.close();}
