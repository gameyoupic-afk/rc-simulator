// Render the production audio graph while real gust cycles blow, and compare the
// gust with the steady wind and with the motor.
// node tools/gust-sound.mjs [output WAV] ; the WAV holds the default mix in flight.
import {chromium} from 'playwright-core';
import {readFile,writeFile} from 'node:fs/promises';

const config=JSON.parse(await readFile('data/aircrafts/manifest.json')).aircrafts[0].config_path;
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH,channel:process.env.CHROME_PATH?undefined:'chrome'});
try{
  const page=await browser.newPage(),base='http://127.0.0.1:8173/';
  await page.route(base+'**',route=>{
    const path=new URL(route.request().url()).pathname;
    if(path==='/')return route.fulfill({contentType:'text/html',body:'<!doctype html><script type="importmap">{"imports":{"three":"./vendor/three/build/three.module.min.js"}}</script>'});
    return /^\/(src|vendor)\/[\w./-]+\.js$/.test(path)?route.fulfill({path:path.slice(1)}):route.abort();
  });
  await page.goto(base);
  const run=item=>page.evaluate(async({config,pattern,speed,throttle,distance,engine=.8,nature=.35})=>{
    const {PropAudio}=await import('./src/PropAudio.js'),{Vector3}=await import('three');
    const {GustCycle}=await import('./src/environment/WindControl.js');
    const rate=48000,seconds=20,c=new OfflineAudioContext(2,rate*seconds,rate);
    let seed=7;const cycle=new GustCycle(()=>(seed=seed*16807%2147483647)/2147483647);
    const sound=new PropAudio(new Vector3(),{x:1,z:0},'prop');
    const rated=config.aircraft_physics.propulsion.pitch_speed_m_s/config.aircraft_physics.propulsion.prop_pitch_m*60;
    const flight={config,motor:{blades:2},power:{throttle,ratedRPM:rated},rpm:rated*Math.sqrt(throttle),
      position:new Vector3(0,0,-distance),velocity:new Vector3()};
    sound.setAircraft('prop',flight);sound.init(c);sound.engine=engine;sound.nature=nature;
    const wind={},gusts=[];let fastest=0;
    // Automation runs while rendering, as in the game, so gain.value is live.
    for(let i=0;i<seconds*60;i++){
      const step=()=>{
        cycle.advance(1/60);cycle.apply(wind,47,speed,pattern);
        gusts.push(wind.gustMps);fastest=Math.max(fastest,wind.speedMps+wind.gustMps);
        sound.update(flight,wind,22,false,c.currentTime);
      };
      if(i)c.suspend(i/60).then(()=>{step();c.resume();});else step();
    }
    const out=await c.startRendering(),L=out.getChannelData(0),R=out.getChannelData(1);
    let peak=0;for(const v of L)peak=Math.max(peak,Math.abs(v));for(const v of R)peak=Math.max(peak,Math.abs(v));
    const level=pick=>{let sum=0,n=0;gusts.forEach((g,i)=>{if(i<90||!pick(g))return;
      for(let s=i*800;s<(i+1)*800;s++){sum+=L[s]**2+R[s]**2;n+=2;}});return n?+(10*Math.log10(sum/n+1e-12)).toFixed(1):null;};
    const pcm=new Int16Array(L.length*2);for(let i=0;i<L.length;i++){pcm[2*i]=32767*Math.max(-1,Math.min(1,L[i]));pcm[2*i+1]=32767*Math.max(-1,Math.min(1,R[i]));}
    const bytes=new Uint8Array(pcm.buffer);let raw='';
    for(let i=0;i<bytes.length;i+=16384)raw+=String.fromCharCode(...bytes.subarray(i,i+16384));
    const top=Math.max(...gusts);
    return {fastest:+fastest.toFixed(1),peak:+peak.toFixed(2),calmDb:level(g=>g<=.05),gustDb:level(g=>g>.6*top&&g>.6),raw:btoa(raw)};
  },item);
  const json=JSON.parse(await readFile(config));
  const flying={config:json,throttle:.5,distance:40};
  for(const [name,item] of Object.entries({
    'random 8, motor off':{pattern:'random',speed:8,throttle:0},
    'random 8, half throttle 40 m':{pattern:'random',speed:8},
    'random 8, full throttle 10 m':{pattern:'random',speed:8,throttle:1,distance:10},
    'random 3, half throttle 40 m':{pattern:'random',speed:3},
    'gust 8, motor off':{pattern:'gust',speed:8,throttle:0},
    'gust 8, half throttle 40 m':{pattern:'gust',speed:8},
    'gust 2.2, motor off':{pattern:'gust',speed:2.2,throttle:0}
  })){
    const {raw,...row}=await run({...flying,...item});
    console.log(name.padEnd(30),row);
    if(process.argv[2]&&name==='random 8, half throttle 40 m'){
      const data=Buffer.from(raw,'base64'),h=Buffer.alloc(44);
      h.write('RIFF');h.writeUInt32LE(data.length+36,4);h.write('WAVEfmt ',8);h.writeUInt32LE(16,16);h.writeUInt16LE(1,20);h.writeUInt16LE(2,22);
      h.writeUInt32LE(48000,24);h.writeUInt32LE(192000,28);h.writeUInt16LE(4,32);h.writeUInt16LE(16,34);h.write('data',36);h.writeUInt32LE(data.length,40);
      await writeFile(process.argv[2],Buffer.concat([h,data]));
    }
  }
}finally{await browser.close();}
