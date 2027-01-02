// Render a controlled stereo fly-by through the production Web Audio graph.
import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';

const browser=await chromium.launch({executablePath:process.env.CHROME_PATH,channel:process.env.CHROME_PATH?undefined:'chrome'});
try {
  const page=await browser.newPage({reducedMotion:'reduce'});
  await page.route('http://127.0.0.1:8173/**',route=>{
    const path=new URL(route.request().url()).pathname;
    if(path==='/')return route.fulfill({contentType:'text/html',body:'<!doctype html><script type="importmap">{"imports":{"three":"./vendor/three/build/three.module.min.js"}}</script>'});
    if(!/^\/(src|vendor)\/[\w./-]+\.js$/.test(path))return route.abort();
    return route.fulfill({path:resolve(path.slice(1))});
  });
  await page.goto('http://127.0.0.1:8173/');
  await mkdir('captures',{recursive:true});
  for(const type of ['prop','edf']){
    const {levels,peak,samples}=await page.evaluate(async type=>{
      const {PropAudio}=await import('./src/PropAudio.js'),{Vector3}=await import('three');
      const zero=new Vector3();
      const sound=new PropAudio(zero,{x:1,z:0},type);
      const rate=44100,duration=16;
      const ctx=new OfflineAudioContext(2,rate*duration,rate);
      sound.init(ctx);
      for(let i=0;i<duration*60;i++){
        const t=i/60,speed=type==='prop'?30:45;
        const throttle=Math.max(0,Math.min(1,(t-3.8)/2.2,(14.8-t)/3));
        const f={power:{throttle},rpm:throttle*sound.profile.rated,
          position:{x:speed*(t-9.5),y:5,z:-10},velocity:{...zero,x:speed}};
        sound.update(f,{speedMps:3,gustMps:Math.sin(t)},14,false,t);
      }
      const audio=await ctx.startRendering();
      const levels=[],pcm=new Int16Array(audio.length*2);
      let peak=0;
      for(let ch=0;ch<2;ch++){
        const data=audio.getChannelData(ch);
        const rms=(from,to)=>{
          let sum=0;
          for(let i=from*rate;i<to*rate;i++)sum+=data[i]*data[i];
          return 10*Math.log10(sum/((to-from)*rate));
        };
        levels.push([rms(1,2),rms(2.5,3.6),rms(6,7),rms(9,10),rms(12,13)]);
        for(let i=0;i<data.length;i++){
          peak=Math.max(peak,Math.abs(data[i]));
          const edge=Math.min(1,(data.length-i)/(.2*rate));
          pcm[2*i+ch]=Math.round(32767*edge*data[i]);
        }
      }
      const bytes=new Uint8Array(pcm.buffer);
      let raw='';
      for(let i=0;i<bytes.length;i+=16384)raw+=String.fromCharCode(...bytes.subarray(i,i+16384));
      return {peak,levels,samples:btoa(raw)};
    },type);
    console.log(type,'peak',peak,'dBFS [wind, birds, approach, pass, away]',levels);
    assert(peak>0&&peak<1);
    for(const [wind,birds,approach,pass,away] of levels){
      assert(!Number.isNaN(wind)&&pass>wind+18&&pass>birds+12);
      assert(pass>approach+8&&pass>away+8);
    }
    assert(levels[0][2]>levels[1][2]&&levels[0][4]<levels[1][4]);
    const raw=Buffer.from(samples,'base64'),header=Buffer.alloc(44);
    header.write('RIFF');header.writeUInt32LE(raw.length+36,4);header.write('WAVEfmt ',8);
    header.writeUInt32LE(16,16);header.writeUInt16LE(1,20);header.writeUInt16LE(2,22);
    header.writeUInt32LE(44100,24);header.writeUInt32LE(176400,28);
    header.writeUInt16LE(4,32);header.writeUInt16LE(16,34);
    header.write('data',36);header.writeUInt32LE(raw.length,40);
    await writeFile('captures/'+type+'-pass.wav',Buffer.concat([header,raw]));
  }
}finally{await browser.close()}
