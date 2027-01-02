// Browser check: aircraft against the windsock pole and through its cloth.
//   CHROME_PATH=... node tools/windsock-shots.mjs <survey|classic> <aircraft id> <output folder>
import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';
import {resolve} from 'node:path';
import {mkdir} from 'node:fs/promises';
const [terrain='survey',id='angel-f3a',out='captures']=process.argv.slice(2);await mkdir(out,{recursive:true});
const browser=await chromium.launch({...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:'chrome'}),
  args:['--disable-background-timer-throttling','--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
try{
  const page=await browser.newPage({reducedMotion:'reduce',viewport:{width:960,height:540}}),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('http://127.0.0.1:8173/**',async route=>{
    const path=new URL(route.request().url()).pathname.slice(1)||'index.html';
    if(!/^[A-Za-z0-9_.\/-]+$/.test(path)||path.includes('..'))return route.abort();
    try{await route.fulfill({path:resolve(path)});}catch{await route.fulfill({status:404});}
  });
  await page.addInitScript(()=>{const P=WebGL2RenderingContext.prototype,link=P.linkProgram;window.linked=0;P.linkProgram=function(p){window.linked++;return link.call(this,p);};});
  await page.goto('http://127.0.0.1:8173/?terrain='+terrain+'&aircraft='+id,{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>window.sagotAirfield?.aircraft.userData.loaded&&document.querySelector('#load').hidden,null,{timeout:120000});
  await page.evaluate(()=>{const s=document.querySelector('#quality');s.value='Low';s.dispatchEvent(new Event('change'));});
  await page.waitForTimeout(3000);await page.click('#launch',{timeout:60000});await page.waitForTimeout(2500);
  for(const [name,speed] of [['pole',7],['pole',18],['cloth',13]]){
    const before=await page.evaluate(([name,speed])=>{
      document.querySelector('#reset').click();
      const {flight:f,surfaceQuery:q,views}=sagotAirfield,w=q.windsock,cloth=q.clothShape(),p=f.position,V=p.constructor;
      // Fly across the wind, so that the cloth and the pole are clear of each other.
      const along=cloth[3].at.clone().sub(cloth[0].at).setY(0).normalize(),across=new V(along.z,0,-along.x);
      const at=name==='pole'?w.foot.clone().setY(w.foot.y+2).addScaledVector(along,-.35):cloth[2].at.clone().addScaledVector(along,.25);
      p.copy(at).addScaledVector(across,-2.5);
      f.quaternion.setFromUnitVectors(new V(0,0,-1),across);f.velocity.copy(across).multiplyScalar(speed);
      window.pace={most:0,total:0,steps:0,types:[]};
      if(!f.timed){const step=f.step,emit=f.emit;f.timed=true;
        f.step=function(...a){const t=performance.now();step.apply(this,a);const d=performance.now()-t;pace.most=Math.max(pace.most,d);pace.total+=d;pace.steps++;};
        f.emit=function(e){pace.types.push(e.type);return emit.call(this,e);};}
      views.set(2);return linked;
    },[name,speed]);
    await page.waitForFunction(name=>pace.types.includes(name),name,{timeout:90000});
    await page.screenshot({path:`${out}/${terrain}-${id}-${name}-${speed}.png`,timeout:90000});
    const r=await page.evaluate(()=>({text:sagotAirfield.flight.damage.describe(),cause:sagotAirfield.flight.damage.causeText,linked,step:(pace.total/pace.steps).toFixed(3),most:pace.most.toFixed(1)}));
    console.log(terrain,id,name,speed,r.text||'무손상',r.cause,'| new shaders',r.linked-before,'| physics step',r.step,'ms, most',r.most);
    assert.equal(r.linked,before);
  }
  assert.deepEqual(errors,[]);console.log('OK');
}finally{await browser.close();}
