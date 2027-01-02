import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';
import {resolve} from 'node:path';
import {mkdir} from 'node:fs/promises';
const [tag='local',url='http://127.0.0.1:8173/']=process.argv.slice(2);
const browser=await chromium.launch({...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:'chrome'}),args:['--enable-gpu','--disable-background-timer-throttling',...(process.env.CHROME_PATH?['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader']:[])]});
try {
  const page=await browser.newPage({reducedMotion:'reduce',viewport:{width:1920,height:1080}});
  const errors=[];
  page.on('pageerror',e=>{errors.push(e.message);console.log(e.stack);});
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text());if(['error','warning'].includes(m.type()))console.log(m.type(),m.text().slice(0,2000))});
  page.on('response',r=>{if(!r.ok())console.log(r.status(),r.url())});

  if(url.startsWith('http://127.0.0.1:8173/'))await page.route('http://127.0.0.1:8173/**',async route=>{
    const path=new URL(route.request().url()).pathname.slice(1)||'index.html';

    if(!/^[A-Za-z0-9_.\\/-]+$/.test(path)||path.includes('..'))return route.abort();
    try{await route.fulfill({path:resolve(path)});}catch{await route.fulfill({status:404});}
  });
  await page.goto(url,{timeout:25000});
  await page.waitForSelector('canvas',{timeout:8000});
  await page.waitForFunction(()=>window.sagotAirfield?.aircraft.userData.loaded&&window.sagotAirfield.scene.getObjectByName('Copernicus GLO-30 • visual background'),null,{timeout:18000});
  await page.waitForTimeout(1300);
  await mkdir('captures',{recursive:true});
  // The arrow points where the wind goes: down is a north wind, left an east wind.
  const dialPoint=async(x,y)=>{const {width}=await page.locator('#wind-compass').boundingBox();return {x:width*(.5+x),y:width*(.5+y)};};
  const shot=async name=>page.screenshot({path:'captures/'+tag+name+'.jpg',quality:92});
  assert.equal(await page.locator('#stick-mode input:checked').inputValue(),'1');
  await page.waitForSelector('#radio canvas[aria-label*="MODE 1"]',{state:'attached',timeout:14000});
  const verifyRadio=async(mode,throttle)=>{
    await page.waitForFunction(({mode,throttle})=>{
      const radio=window.sagotAirfield.radio.view;
      if(!radio||radio.canvas.hidden||!radio.canvas.getAttribute('aria-label')?.includes('MODE '+mode+' / THR '+throttle+'%'))return false;
      const left=radio.root.getObjectByName('gimbal_L').rotation.x;
      const right=radio.root.getObjectByName('gimbal_R').rotation.x;
      const [power,pitch]=mode===1?[right,left]:[left,right];
      return Math.abs(pitch)<.001&&Math.abs(power-(1-throttle/50)*Math.PI/6)<.001;
    },{mode,throttle},{timeout:4000});
  };
  await verifyRadio(1,0);
  await page.waitForSelector('#launch');
  const classic=new URL(url).searchParams.get('terrain')==='classic';
  assert.equal(await page.locator('#terrain').inputValue(),classic?'classic':'survey');
  const mapName=await page.locator('#terrain option:checked').textContent();
  assert.equal((await page.locator('#map-link').textContent()).trim(),mapName+'　›');
  assert.equal(await page.evaluate(()=>!!window.sagotAirfield.survey),!classic);
  await shot('-home');
  assert.equal(await page.evaluate(()=>window.sagotAirfield.flight.time),0);
  assert(await page.evaluate(()=>[...document.querySelectorAll('[data-pick]')].every(s=>s.offsetWidth>50)));
  await page.click('#launch');
  await page.waitForFunction(()=>!window.sagotAirfield.stats.previewBlur&&window.sagotAirfield.flight.time>0);
  // Without brakes the wind rolls the aircraft back a few millimetres a second.
  const checkLineup=async()=>assert(await page.evaluate(async()=>{
    const {flight,views,runwayGroup}=window.sagotAirfield;
    const {local}=await import('./src/airfields/SagotRiLayout.js');
    const {SAGOT_AIRFIELD:{lineup}}=await import('./src/airfields/SagotRiAirfield.js');
    const [u,v]=local(flight.position.x,flight.position.z);
    const nose=flight.position.clone().set(0,0,-1).applyQuaternion(flight.quaternion);
    const right=flight.position.clone().sub(views.station).cross(views.up).normalize();
    const mast=runwayGroup.userData.windsock.getWorldPosition(nose.clone());
    return Math.abs(u-lineup.u)<.1&&Math.abs(v-lineup.v)<.01&&nose.dot(right)>.99&&
      Math.abs(mast.clone().sub(flight.position).dot(right)-5)<.1&&
      local(mast.x,mast.z)[1]<0&&document.querySelector('#heading').textContent==='047';
  }));
  await checkLineup();
  if(!classic){
    await page.waitForFunction(()=>sagotAirfield.survey?.root.userData.reedTrial?.stems>0 &&
      sagotAirfield.runwayGroup.getObjectByName('Runway asphalt and painted lines').material.userData.scanReady,
      null,{timeout:30000});
    console.log('Front reeds',await page.evaluate(()=>sagotAirfield.survey.root.userData.reedTrial));
    const result=await page.evaluate(async()=>{
      const {survey,surfaceQuery:q,zones}=window.sagotAirfield;
      if(zones.length!==39||document.getElementById('terrain').value!=='survey')throw Error('Wrong survey map');
      if(!survey)throw Error('Survey failed to load');
      if(!zones.every((zone,i)=>zone.id===i+1&&zone.heights.length&&zone.note))throw Error('Missing site data');
      const counts={};
      survey.root.traverse(o=>{
        if(o.isInstancedMesh)counts[o.name]=(counts[o.name]||0)+o.count;
      });
      const {woodland,reedRange}=survey.root.userData;
      if(woodland||reedRange){
        let trees=0,shrubs=0,reeds=0;
        survey.root.traverse(o=>{
          if(!o.isLOD)return;
          const n=o.levels[0].object.count;
          if(o.name==='Woodland boughs')trees+=n;
          if(o.name==='Wetland scrub')shrubs+=n;
          if(o.name==='Reed colony')reeds+=n;
        });
        if(!trees||!shrubs||!reeds||trees!==woodland.trees||shrubs!==woodland.shrubs||
          reeds!==reedRange.banks+reedRange.beds+reedRange.edge+reedRange.understory||
          counts['Forest canopy']||counts['Marsh reeds'])throw Error('Inconsistent vegetation levels');
      }else if(!counts['Marsh reeds']||!counts['Forest canopy'])throw Error('Missing vegetation');
      const {world}=await import('./src/airfields/SagotRiLayout.js');
      const {lineup}= (await import('./src/airfields/SagotRiAirfield.js')).SAGOT_AIRFIELD;
      const aligned={1:[-170,0],2:[170,0],9:[lineup.u,lineup.pilotV],10:[lineup.u+5,lineup.windsockV+.15]};
      const terrain=survey.root.userData.sampleTerrain;
      const mismatch=[];
      survey.controls.forEach(([x,z,h],id)=>{
        if(aligned[id])[x,z]=world(...aligned[id]);
        const s=id<=2||id===9||id===10?q.sample(x,z):
          id===5?q.sample(x,z,4):terrain(x,z);
        if(!Number.isFinite(s.height)||Math.abs(s.height-.135-h)>.16)mismatch.push([id,h,s.height]);
        if([3,6,11,12,13,14,15,16,17,18,19,34].includes(id)&&s.surface!=='water')mismatch.push([id,s.surface]);
      });
      for(let u=-170;u<=170;u+=2)for(const v of [-6.95,0,6.95]){
        if(q.sample(...world(u,v)).surface!=='runway')mismatch.push([u,v]);
      }
      return {points:survey.controls.length,underBridge:q.sample(97,370,0).surface,
        paddy:terrain(-454,77).surface,mismatch};
    });
    console.log('Survey checks',result);
    assert.equal(result.points,49);assert.equal(result.underBridge,'water');
    assert.notEqual(result.paddy,'water');assert.deepEqual(result.mismatch,[]);
  }
  await page.evaluate(async()=>{
    const {aircraft}=window.sagotAirfield;
    const {PerspectiveCamera}=await import('three');
    const cam=new PerspectiveCamera();
    for(const distance of [45,65,150,350,800,50]){
      cam.position.copy(aircraft.position);cam.position.z+=distance;
      cam.updateMatrixWorld();aircraft.update(cam);
      if(aircraft.getCurrentLevel()!==0)throw Error('ANGEL changed geometry at '+distance+' m');
    }
  });
  await shot('');
  console.log(await page.evaluate(()=>{
    const gl=document.querySelector('canvas').getContext('webgl2');
    return [gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL),navigator.userAgent,document.body.innerText.slice(0,250)];
  }));
  async function bench(){
    console.log(await page.evaluate(async()=>{
      const times=[];
      const start=performance.now();
      while(performance.now()-start<3200) times.push(await new Promise(requestAnimationFrame));
      const intervals=times.slice(1).map((v,i)=>v-times[i]).sort((a,b)=>a-b);
      return {fps:1000*(times.length-1)/(times.at(-1)-times[0]),p95:intervals[Math.floor(intervals.length*.95)],heapMB:performance.memory.usedJSHeapSize/1048576,stats:window.sagotAirfield?.stats};
    }));
  }
  await bench();
  if(tag!=='quick'){
    for(const [key,name] of [['Digit1','-pilot'],['Digit3','-fpv'],['Digit4','-free'],['Digit2','-chase']]){
      await page.keyboard.press(key);await page.waitForTimeout(500);await shot(name);
    }
    await page.keyboard.down('w');await page.waitForTimeout(3300);await page.keyboard.up('w');
    await page.keyboard.down('ArrowDown');await page.waitForTimeout(350);await page.keyboard.up('ArrowDown');
    await page.waitForTimeout(650);await verifyRadio(1,100);await shot('-flight');await bench();
    assert(await page.evaluate(()=>!window.sagotAirfield.flight.grounded&&window.sagotAirfield.flight.position.y>2&&!window.sagotAirfield.flight.crashed));
    console.log('pilot audio',await page.evaluate(()=>{
      const {audio,flight}=window.sagotAirfield;
      const distance=audio.station.distanceTo(flight.position);
      if(distance<30||audio.motor.gain.value<=0||audio.motor.gain.value>.38)throw Error('flight sound level');
      return {distance,gain:audio.motor.gain.value,pan:audio.stereo.pan.value,cutoff:audio.filter.frequency.value};
    }));
    await page.keyboard.press('p');
    await page.waitForFunction(()=>window.sagotAirfield.audio.master.gain.value<.001);
    assert.equal(await page.locator('#pause').getAttribute('aria-label'),'계속');
    await shot('-paused');
    await page.keyboard.press('Space');await page.waitForTimeout(200);
    console.log('reset',await page.evaluate(()=>window.sagotAirfield.stats));
    assert(await page.evaluate(()=>window.sagotAirfield.flight.grounded&&window.sagotAirfield.stats.throttle===0));
    await checkLineup();
    // Reproduce two approaches against the real runway and loaded ANGEL mesh.
    const descend=sink=>page.evaluate(sink=>{
      const f=window.sagotAirfield.flight;
      f.position.y+=.34;
      f.grounded=false;
      f.velocity.set(0,-sink,-11).applyQuaternion(f.quaternion);
    },sink);
    await descend(.65);
    await page.waitForFunction(()=>window.sagotAirfield.flight.landedUntil>0,null,{timeout:3500});
    assert(await page.evaluate(()=>!window.sagotAirfield.breakup.active&&window.sagotAirfield.aircraft.visible));
    await page.waitForTimeout(100);
    await shot('-landing');
    await page.keyboard.press('Space');
    await descend(8.5);
    await page.waitForFunction(()=>window.sagotAirfield.breakup.active,null,{timeout:3500});
    await page.waitForTimeout(140);
    await page.keyboard.press('p');
    const elapsed=await page.evaluate(()=>window.sagotAirfield.breakup.elapsed);
    await shot('-impact');
    assert.equal(await page.evaluate(()=>window.sagotAirfield.breakup.elapsed),elapsed);
    assert(await page.evaluate(()=>{
      const {breakup,flight,aircraft}=window.sagotAirfield;
      return !aircraft.visible&&flight.crashReason==='impact'&&breakup.pieces.length===7;
    }));
    await page.keyboard.press('p');
    await page.waitForFunction(()=>window.sagotAirfield.breakup.elapsed>2.95,null,{timeout:6000});
    await shot('-wreck');
    await page.keyboard.press('Space');
    await page.waitForTimeout(200);
    assert(await page.evaluate(()=>{
      const {breakup,flight,aircraft}=window.sagotAirfield;
      return !breakup.active&&!breakup.root.children.length&&aircraft.visible&&flight.grounded&&!flight.crashed&&flight.battery===1;
    }));
    await page.keyboard.press('t');
    assert(await page.locator('#radio').isHidden());
    await page.keyboard.press('t');
    assert(await page.locator('#radio').isVisible());
    // Unlock from a user gesture, then check that the listener stays with the pilot.
    await page.waitForFunction(()=>window.sagotAirfield.audio.ctx?.state==='running');
    assert.equal(await page.locator('#sound').getAttribute('aria-pressed'),'true');
    await page.keyboard.press('m');
    await page.waitForSelector('#sound[aria-pressed=false]');
    await page.click('#sound');
    await page.waitForSelector('#sound[aria-pressed=true]');
    await page.click('#setup');
    await page.click('[data-tab="mix"]');
    await page.fill('#audio-nature','22');
    await page.fill('#audio-engine','72');
    assert(await page.evaluate(()=>{
      const {audio,views}=window.sagotAirfield;
      const stored=JSON.parse(localStorage.getItem('sagot-audio-v1'));
      return audio.station===views.station&&stored.nature===.22&&stored.engine===.72;
    }));
    await page.fill('#audio-nature','35');
    await page.fill('#audio-engine','80');
    for(const mode of [2,1]){
      await page.click('[data-tab="controls"]');
      await page.click('#stick-mode input[value="'+mode+'"]');
      await verifyRadio(mode,0);
      await page.keyboard.press('Escape');
      await verifyRadio(mode,0);
      await page.click('#setup');
    }
    for(const value of ['Low','Medium','Ultra','High']){
      await page.selectOption('#quality',value);
      await page.waitForTimeout(260);
    }
    await page.selectOption('#time','22');
    await page.selectOption('#weather','cloudy');
    await page.waitForTimeout(350);
    await shot('-settings');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(220);
    await shot('-night');
    await page.setViewportSize({width:390,height:844});
    await page.waitForTimeout(320);
    await shot('-mobile');
    await page.click('#help');
    assert(await page.locator('#guide').isVisible());
    await page.click('#close');
    await page.click('#setup');
    await page.selectOption('#time','14');
    await page.selectOption('#weather','clear');
    await page.click('#back-home');
    await page.waitForSelector('#launch');
    await page.click('[data-camera="1"]');
    await page.selectOption('#wind-pattern','calm');
    await page.selectOption('#wind-pattern','random');
    await page.fill('#wind-speed','3.5');
    await page.click('#wind-compass',{position:await dialPoint(0,.35)});
    await page.waitForTimeout(380);
    await shot('-wind-mobile');
    await page.setViewportSize({width:1920,height:1080});
    await page.waitForTimeout(300);
    await shot('-wind-home');
    await page.click('#launch');
    await page.waitForFunction(()=>window.sagotAirfield.stats.wind.burst,null,{timeout:8500});
    await page.waitForTimeout(135);
    await shot('-gust');
    const values=await page.evaluate(()=>{
      const wind=window.sagotAirfield.stats.wind;
      const icon=document.querySelector('#windIcon').style.transform;
      return {wind,icon,display:+document.querySelector('#wind').textContent,
        mode:window.sagotAirfield.views.mode,elapsed:window.sagotAirfield.flight.time};
    });
    console.log('Random wind',values);
    assert.equal(values.mode,1);
    assert.equal(values.wind.pattern,'random');
    assert.equal(values.wind.speedMps,3.5);
    assert.equal(values.display,+(values.wind.speedMps+values.wind.gustMps).toFixed(1));
    assert(Math.abs(parseFloat(values.icon.slice(7))-180-values.wind.directionDeg)<.01);
    await page.keyboard.press('Escape');
    const stopped=await page.evaluate(()=>window.sagotAirfield.stats.wind);
    await page.waitForTimeout(250);
    assert.deepEqual(await page.evaluate(()=>window.sagotAirfield.stats.wind),stopped);
    await page.selectOption('#wind-pattern','steady');
    await page.click('#wind-compass',{position:await dialPoint(-.35,0)});
    await page.click('#continue');
    await page.waitForTimeout(1050);
    assert(await page.evaluate(()=>{
      const {runwayGroup,stats}=window.sagotAirfield;
      const angle=runwayGroup.rotation.y+runwayGroup.userData.windsock.rotation.y;
      return Math.sin(angle)<-.999 && stats.wind.directionDeg===90 && stats.wind.gustMps===0;
    }));
    await page.click('#setup');
    await page.selectOption('#wind-pattern','calm');
    await page.click('#continue');
    await page.waitForFunction(()=>document.querySelector('#windDir').textContent==='무풍');
    assert.equal(await page.locator('#wind').textContent(),'0.0');
  }
  assert.deepEqual(errors,[]);
}finally{await browser.close()}
