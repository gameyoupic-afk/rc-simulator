// Render every aircraft at the same distance through the production audio graph,
// with virtual sizes beside them, and report how sharp or heavy each one sounds.
// node tools/sound-sizes.mjs [output folder for WAV files] ; ROOT= selects another checkout.
import {chromium} from 'playwright-core';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {aircraftConfig} from './aircraft-config.mjs';

const root=resolve(process.env.ROOT??'.'),out=process.argv[2];
const json=async path=>JSON.parse(await readFile(resolve(root,path)));
const cases=[];
for(const entry of (await json('data/aircrafts/manifest.json')).aircrafts){
  const config=aircraftConfig(entry.config_path),p=config.aircraft_physics.propulsion;
  const fan=p.type==='EDF',kv=Number(p.motor_spec.match(/(\d+)\s*KV/i)?.[1]);
  cases.push({name:entry.aircraft_id,type:fan?'edf':'prop',config,
    rated:fan?kv*p.battery_nominal_voltage_v*.76:p.pitch_speed_m_s/p.prop_pitch_m*60});
}
// Same blade count in each family, tip speed held constant: size is the only difference.
const virtual=(name,type,diameter,blades,span,rated)=>cases.push({name:'virtual '+name,type,rated,config:{aircraft_physics:{
  geometry:{wingspan_m:span},propulsion:{prop_diameter_m:diameter,fan_diameter_m:diameter,prop_blades:blades,fan_blades:blades}}}});
virtual('prop 0.6 m','prop',.152,2,.6,20000);
virtual('prop 2.0 m','prop',.508,2,2,6000);
virtual('EDF 50 mm','edf',.05,12,.7,52000);
virtual('EDF 90 mm','edf',.09,12,1.4,29000);
virtual('EDF 120 mm','edf',.12,12,1.9,21700);

const browser=await chromium.launch({executablePath:process.env.CHROME_PATH,channel:process.env.CHROME_PATH?undefined:'chrome'});
try{
  const page=await browser.newPage(),base='http://127.0.0.1:8173/';
  await page.route(base+'**',route=>{
    const path=new URL(route.request().url()).pathname;
    if(path==='/')return route.fulfill({contentType:'text/html',body:'<!doctype html><script type="importmap">{"imports":{"three":"./vendor/three/build/three.module.min.js"}}</script>'});
    return /^\/(src|vendor)\/[\w./-]+\.js$/.test(path)?route.fulfill({path:resolve(root,path.slice(1))}):route.abort();
  });
  await page.goto(base);
  if(out)await mkdir(out,{recursive:true});
  for(const item of cases){
    const result=await page.evaluate(async({type,config,rated})=>{
      const {PropAudio}=await import('./src/PropAudio.js'),{Vector3}=await import('three');
      const rate=48000,seconds=7,c=new OfflineAudioContext(2,rate*seconds,rate);
      const sound=new PropAudio(new Vector3(),{x:1,z:0},type);
      const flight={config,motor:{blades:config.aircraft_physics.propulsion[type==='edf'?'fan_blades':'prop_blades']},
        power:{throttle:0,ratedRPM:rated},rpm:0,position:new Vector3(0,0,-10),velocity:new Vector3()};
      sound.setAircraft(type,flight);sound.init(c);sound.nature=0;
      // Half throttle from 1 to 3 s, full from 3.5 to 6 s. Aircraft held still.
      for(let i=0;i<seconds*60;i++){
        const t=i/60,u=t<1?.5*t:t<3?.5:t<3.5?.5+(t-3):t<6?1:Math.max(0,7-t);
        flight.power.throttle=u;flight.rpm=rated*Math.sqrt(u);
        sound.update(flight,{speedMps:0,gustMps:0},22,false,t);
      }
      const data=(await c.startRendering()).getChannelData(0);
      let peak=0;for(const v of data)peak=Math.max(peak,Math.abs(v));
      const spectrum=from=>{ // averaged, A-weighted 8192-point power spectrum
        const n=8192,power=new Float64Array(n/2);
        for(let s=Math.round(from*rate);s+n<(from+1.8)*rate;s+=n/2){
          const re=new Float64Array(n),im=new Float64Array(n);
          for(let i=0,j=0;i<n;i++){
            re[j]=data[s+i]*(.5-.5*Math.cos(2*Math.PI*i/n));
            let bit=n>>1;for(;j&bit;bit>>=1)j^=bit;j^=bit;
          }
          for(let len=2;len<=n;len*=2)for(let i=0;i<n;i+=len)for(let k=0;k<len/2;k++){
            const a=-2*Math.PI*k/len,x=Math.cos(a),y=Math.sin(a),q=i+k+len/2,r=re[q]*x-im[q]*y,m=re[q]*y+im[q]*x;
            re[q]=re[i+k]-r;im[q]=im[i+k]-m;re[i+k]+=r;im[i+k]+=m;
          }
          for(let i=1;i<n/2;i++)power[i]+=re[i]**2+im[i]**2;
        }
        let total=0,logs=0,low=0,high=0;
        for(let i=1;i<n/2;i++){
          const f=i*rate/n,f2=f*f,a=1.2589*12194**2*f2*f2/((f2+20.6**2)*Math.sqrt((f2+107.7**2)*(f2+737.9**2))*(f2+12194**2));
          const e=power[i]*a*a;total+=e;logs+=e*Math.log2(f);if(f<400)low+=e;if(f>2000)high+=e;
        }
        return {centre:Math.round(2**(logs/total)),low:Math.round(100*low/total),high:Math.round(100*high/total),dBA:+(10*Math.log10(total)-75).toFixed(1)};
      };
      const pcm=new Int16Array(data.length);for(let i=0;i<pcm.length;i++)pcm[i]=32767*Math.max(-1,Math.min(1,data[i]));
      const bytes=new Uint8Array(pcm.buffer);let raw='';
      for(let i=0;i<bytes.length;i+=16384)raw+=String.fromCharCode(...bytes.subarray(i,i+16384));
      return {weight:sound.profile.weight,peak,half:spectrum(1.1),full:spectrum(3.9),raw:btoa(raw)};
    },item);
    const show=({centre,low,high,dBA})=>`centre ${String(centre).padStart(5)} Hz  <400 ${String(low).padStart(3)}%  >2k ${String(high).padStart(3)}%  ${dBA} dBA`;
    console.log(item.name.padEnd(28),(result.weight??0).toFixed(2).padStart(5),'peak',result.peak.toFixed(2),'| half',show(result.half),'| full',show(result.full));
    if(out){
      const raw=Buffer.from(result.raw,'base64'),h=Buffer.alloc(44);
      h.write('RIFF');h.writeUInt32LE(raw.length+36,4);h.write('WAVEfmt ',8);h.writeUInt32LE(16,16);h.writeUInt16LE(1,20);h.writeUInt16LE(1,22);
      h.writeUInt32LE(48000,24);h.writeUInt32LE(96000,28);h.writeUInt16LE(2,32);h.writeUInt16LE(16,34);h.write('data',36);h.writeUInt32LE(raw.length,40);
      await writeFile(resolve(out,item.name.replaceAll(' ','-')+'.wav'),Buffer.concat([h,raw]));
    }
  }
}finally{await browser.close();}
