import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';

const url=process.argv[2]??'http://127.0.0.1:8173/';
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH,channel:process.env.CHROME_PATH?undefined:'chrome'});
try{
  const page=await browser.newPage({reducedMotion:'reduce'});
  // Load just the sound engine in an isolated origin. No speakers or microphone.
  await page.route(url,route=>route.fulfill({contentType:'text/html',body:'<!doctype html><title>Mix test</title><script type="importmap">{"imports":{"three":"./vendor/three/build/three.module.min.js"}}</script>'}));
  if(!process.argv[2])await page.route(new RegExp('^'+url+'(src|vendor)/'),route=>{
    const path=new URL(route.request().url()).pathname.slice(1);
    return /^(src|vendor)\/[\w./-]+\.js$/.test(path)?route.fulfill({path}):route.abort();
  });
  await page.goto(url);
  const results=await page.evaluate(async()=>{
    const {PropAudio}=await import('./src/PropAudio.js'),{Vector3}=await import('three');
    const rate=48000;
    const origin=new Vector3();
    const rms=(samples,from,to)=>{
      let sum=0;
      for(let i=from*rate;i<to*rate;i++)sum+=samples[i]**2;
      return Math.sqrt(sum/((to-from)*rate));
    };
    const c=new OfflineAudioContext(2,rate*4,rate);
    const audio=new PropAudio(origin,{x:1,z:0});
    audio.init(c);
    const update=(speedMps,gustMps,rpm=0)=>audio.update({
      position:origin,velocity:origin,power:{throttle:rpm/10000},rpm
    },{speedMps,gustMps},22,false);
    // Exclude birds, then isolate each bus with the actual mix settings.
    update(3.99,0);
    const stops=[.6,1.4,2.1,2.7,3.6].map(t=>c.suspend(t));
    const rendered=c.startRendering();
    await stops[0];update(3,1);await c.resume();
    await stops[1];update(8,1);await c.resume();
    await stops[2];update(5,-1.1);await c.resume();
    await stops[3];update(0,0,10000);await c.resume();
    await stops[4];const propGain=audio.motor.gain.value;await c.resume();
    const samples=(await rendered).getChannelData(0);
    return {below:rms(samples,.1,.5),threshold:rms(samples,1,1.35),
      strong:rms(samples,1.8,2),afterDrop:rms(samples,2.14,2.65),
      prop:rms(samples,3.1,3.5),propGain};
  });
  console.log(results);
  assert.equal(results.below,0);
  assert(results.threshold>0&&results.strong>results.threshold);
  assert.equal(results.afterDrop,0);
  assert(results.prop>0&&Math.abs(results.propGain-.36)<.001);
}finally{await browser.close();}
