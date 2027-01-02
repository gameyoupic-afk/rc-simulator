// What the frame of an impact costs: script time, new shaders, uploaded data.
//   CHROME_PATH=... node tools/crash-hitch.mjs <aircraft id> [survey|classic] [quality]
import {chromium} from 'playwright-core';
import {resolve} from 'node:path';
const [id='angel-f3a',terrain='classic',quality='Medium']=process.argv.slice(2);
const browser=await chromium.launch({...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:'chrome'}),
  args:['--disable-background-timer-throttling','--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
try{
  const page=await browser.newPage({reducedMotion:'reduce',viewport:{width:640,height:360}}),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('http://127.0.0.1:8173/**',async route=>{
    const path=new URL(route.request().url()).pathname.slice(1)||'index.html';
    if(!/^[A-Za-z0-9_.\/-]+$/.test(path)||path.includes('..'))return route.abort();
    try{await route.fulfill({path:resolve(path)});}catch{await route.fulfill({status:404});}
  });
  await page.addInitScript(()=>{
    const P=WebGL2RenderingContext.prototype,now={programs:[],bytes:0,parts:{}};window.hitch={frames:[],now};
    const source=P.shaderSource;P.shaderSource=function(s,t){s.text=t;return source.call(this,s,t);};
    const attach=P.attachShader;P.attachShader=function(p,s){(p.text??=[]).push(s.text);return attach.call(this,p,s);};
    const link=P.linkProgram;P.linkProgram=function(p){now.programs.push((p.text[1].match(/#define (SHADER_\w+ \S+)/g)??[]).join(' '));return link.call(this,p);};
    const data=P.bufferData;P.bufferData=function(t,d,...r){now.bytes+=d?.byteLength??0;return data.call(this,t,d,...r);};
    hitch.time=(object,key,label=key)=>{const f=object[key];object[key]=function(...a){const t=performance.now();try{return f.apply(this,a);}finally{now.parts[label]=(now.parts[label]??0)+performance.now()-t;}};};
    const raf=requestAnimationFrame;window.requestAnimationFrame=f=>raf(ms=>{
      now.programs=[];now.bytes=0;now.parts={};const t=performance.now();f(ms);
      if(hitch.on)hitch.frames.push({ms:performance.now()-t,programs:now.programs,kb:Math.round(now.bytes/1024),parts:now.parts,time:sagotAirfield.flight.time,mask:sagotAirfield.flight.damage?.mask,crashed:sagotAirfield.flight.crashed});
    });
  });
  // Fly alone: a check must not join the pilots on the real field.
  await page.route('**/src/net/config.js*',route=>route.fulfill({contentType:'text/javascript',body:"export const field={url:''};"}));
  await page.goto('http://127.0.0.1:8173/?terrain='+terrain+'&aircraft='+id,{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>window.sagotAirfield?.aircraft.userData.loaded&&document.querySelector('#load').hidden,null,{timeout:120000});
  await page.evaluate(q=>{const s=document.querySelector('#quality');s.value=q;s.dispatchEvent(new Event('change'));
    const a=document.querySelector('#adaptive');if(a.checked)a.click();},quality);
  await page.waitForTimeout(4000);await page.click('#launch',{timeout:60000});await page.waitForTimeout(4000);
  await page.evaluate(()=>{const s=sagotAirfield,rig=s.aircraft.userData.damageRig;
    for(const k of ['start','shed'])hitch.time(s.breakup,k);for(const k of ['bind','update'])hitch.time(rig,k,'rig.'+k);
    hitch.time(s.flight,'step','physics');for(const k of ['impact','contact'])hitch.time(s.audio,k,'audio.'+k);});
  for(const [speed,angle] of [[9,30],[18,35],[22,0],[9,30],[22,0]]){
    await page.evaluate(([speed,angle])=>{
      document.querySelector('#reset').click();const f=sagotAirfield.flight,half=-angle*Math.PI/360;
      f.quaternion.premultiply(f.quaternion.clone().set(0,Math.sin(half),0,Math.cos(half)));
      f.velocity.set(0,0,-speed).applyQuaternion(f.quaternion);f.velocity.y=0;
      // Straight ahead means a dive into the ground from 12 m.
      if(!angle){f.position.y+=12;f.velocity.multiplyScalar(.6);f.velocity.y=-speed*.8;}
      hitch.frames=[];hitch.on=true;
    },[speed,angle]);
    await page.waitForFunction(()=>{const f=sagotAirfield.flight;hitch.still=f.time===hitch.last?(hitch.still??0)+1:0;hitch.last=f.time; // time stops in the water
      return f.crashed&&(sagotAirfield.breakup.elapsed>.6||hitch.still>20)||f.time>3.5;},null,{timeout:120000});
    const frames=await page.evaluate(()=>{hitch.on=false;return hitch.frames;});
    const usual=frames.map(f=>f.ms).sort((a,b)=>a-b)[frames.length>>1];let mask=0,crashed=false;
    console.log(`${id} ${speed}@${angle}: ${frames.length} frames, usual ${usual.toFixed(1)} ms, physics ${(frames.reduce((a,f)=>a+(f.parts.physics??0),0)/(frames.at(-1).time-frames[0].time)/240).toFixed(3)} ms per step of 4.17`);
    for(const f of frames){const hit=f.mask!==mask||f.crashed!==crashed;mask=f.mask;crashed=f.crashed;
      if(hit||f.programs.length)console.log('  ',f.ms.toFixed(1)+' ms','shaders',f.programs.length,f.programs.join(' | '),'upload',f.kb+' KB',JSON.stringify(f.parts,(k,v)=>typeof v==='number'?+v.toFixed(1):v));}
  }
  if(errors.length)console.log('ERRORS',errors);
}finally{await browser.close();}
