// Renders the pictures of the loading screen from the game's own models and airfield.
// Run after adding an aircraft to the manifest or changing a model:
// CHROME_PATH=/path/to/chromium node tools/bake-loading.mjs [aircraft_id ...] [backdrop]
// "backdrop" photographs the evening airfield from beside the runway for the
// oden scene: one view and its surroundings, which the kettle reflects. It
// writes PNG files to captures/oden. Then, with Python and `pip install bpy pillow`:
//   python tools/bake-oden/render.py captures/oden captures/oden/out shadow,k0,k1,k2,k3,k4,k5,k6,k7,k8,k9,k10 72
//   python tools/bake-oden/render.py captures/oden captures/oden/out s0,b0,t0,s1,b1,t1 48   (and so on to 9)
//   python tools/bake-oden/compose.py captures/oden captures/oden/out
// Run all of it again once the scenery changes.
import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';
import {resolve} from 'node:path';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
const only=process.argv.slice(2),origin='http://127.0.0.1:8173/',folder='assets/loading/';
const {aircrafts}=JSON.parse(await readFile('data/aircrafts/manifest.json','utf8'));
for(const id of only)assert(id==='backdrop'||aircrafts.some(e=>e.aircraft_id===id),'Unknown aircraft '+id);
const html=`<!doctype html><script type="importmap">{"imports":{"three":"./vendor/three/build/three.module.min.js","three/addons/":"./vendor/three/examples/jsm/"}}</script>
<script type="module">
import * as THREE from 'three';
import {createAngel} from './src/aircraft/Angel.js';
import {createConfiguredModel} from './src/aircraft/ConfiguredModel.js';
const W=1400,H=840,renderer=new THREE.WebGLRenderer({alpha:true,antialias:true,preserveDrawingBuffer:true});
renderer.setPixelRatio(2);renderer.setSize(W,H);
renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1;
renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;
// Evening sky around the aircraft, in camera axes: the low sun stands behind
// it on the left, as in the backdrop. Blue sky above, dark fields below.
const sky=new THREE.Scene();
sky.add(new THREE.Mesh(new THREE.SphereGeometry(20,48,32),new THREE.ShaderMaterial({side:THREE.BackSide,
  vertexShader:'varying vec3 d;void main(){d=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
  fragmentShader:\`varying vec3 d;void main(){vec3 n=normalize(d);
    float glow=max(0.,dot(n,normalize(vec3(-.62,.16,-.77))));
    vec3 c=n.y>0.?mix(vec3(.95,.85,.75),vec3(.34,.62,1.1),smoothstep(0.,.55,n.y)):mix(vec3(.34,.35,.28),vec3(.11,.14,.09),smoothstep(0.,-.4,n.y));
    c+=vec3(1.,.68,.38)*(pow(glow,6.)*1.6+pow(glow,90.)*14.);
    gl_FragColor=vec4(c,1.);}\`})));
const environment=new THREE.PMREMGenerator(renderer).fromScene(sky,.01).texture;
window.bake=async entry=>{
  entry.config=await (await fetch(entry.config_path)).json();entry.modelUrl=new URL(entry.model_path,location.href).href;
  const aircraft=entry.visual_rig==='angel'?createAngel():createConfiguredModel(entry);
  while(!aircraft.userData.loaded){if(aircraft.userData.failed)throw Error('Model failed '+entry.model_path);await new Promise(r=>setTimeout(r,50));}
  // In a turn: gear up, propeller at speed, stick held against the bank.
  aircraft.userData.update(0,8200,null,{p:entry.config.aircraft_physics,gearExtension:0,power:{phase:.6},
    servos:{roll:-.1,pitch:.12,yaw:.06,flap:0}});
  // Camera stays on its axes. Turn the aircraft in front of it instead.
  const pose=new THREE.Group();pose.add(aircraft);
  const turn=(x,y,z)=>new THREE.Quaternion().setFromEuler(new THREE.Euler(x,y,z,'YXZ'));
  pose.quaternion.copy(turn(.16,2.4,.62));
  const scene=new THREE.Scene();scene.environment=environment;scene.environmentIntensity=.85;scene.add(pose);
  const sun=new THREE.DirectionalLight(0xffc998,3.4);sun.position.set(-3.1,1.9,-1.2);sun.castShadow=true;
  sun.shadow.mapSize.set(4096,4096);sun.shadow.bias=-.0004;sun.shadow.normalBias=.004;scene.add(sun);
  const fill=new THREE.DirectionalLight(0xbfdcff,1.1);fill.position.set(1,3,3);scene.add(fill);
  pose.updateMatrixWorld(true);
  const camera=new THREE.PerspectiveCamera(24,W/H,.05,100),box=new THREE.Box3(),points=[];
  aircraft.traverse(o=>{
    if(!o.isMesh||!o.visible)return;
    const p=o.geometry.attributes.position,index=o.geometry.index;
    for(let i=0,n=index?index.count:p.count;i<n;i+=7){const v=new THREE.Vector3().fromBufferAttribute(p,index?index.getX(i):i).applyMatrix4(o.matrixWorld);points.push(v);box.expandByPoint(v);}
  });
  const center=box.getCenter(new THREE.Vector3()),size=box.getSize(new THREE.Vector3()).length();
  Object.assign(sun.shadow.camera,{left:-size/2,right:size/2,top:size/2,bottom:-size/2,far:12});sun.shadow.camera.updateProjectionMatrix();
  let distance=size*3;
  for(let pass=0;pass<8;pass++){
    camera.position.set(0,0,distance).add(center);camera.updateMatrixWorld();
    const f=new THREE.Box2();for(const v of points){const q=v.clone().project(camera);f.expandByPoint(new THREE.Vector2(q.x,q.y));}
    const mid=f.getCenter(new THREE.Vector2()),s=f.getSize(new THREE.Vector2()),half=Math.tan(Math.PI/15)*distance;
    center.x+=mid.x*half*W/H;center.y+=mid.y*half;
    distance*=Math.max(s.x,s.y)/1.92;
  }
  camera.position.set(0,0,distance).add(center);
  renderer.render(scene,camera);
  const small=document.createElement('canvas');small.width=W;small.height=H;
  const ink=small.getContext('2d');ink.imageSmoothingQuality='high';ink.drawImage(renderer.domElement,0,0,W,H);
  return small.toDataURL('image/webp',.84);
};
</script>`;
async function save(name,url){
  const bytes=Buffer.from(url.split(',')[1],'base64');
  await mkdir(folder,{recursive:true});await writeFile(folder+name+'.webp',bytes);
  console.log(folder+name+'.webp',Math.round(bytes.length/1024)+' KB');
}
const browser=await chromium.launch({...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH,
  args:['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']}:{channel:'chrome'})});
async function open(body,options){
  const page=await browser.newPage(options);
  page.on('pageerror',e=>console.log(e.stack));
  page.on('console',m=>{if(m.type()==='error')console.log(m.text().slice(0,600));});
  await page.route(origin+'**',async route=>{
    const path=new URL(route.request().url()).pathname.slice(1);
    if(!path&&body)return route.fulfill({contentType:'text/html',body});
    if(!/^[A-Za-z0-9_.\/-]*$/.test(path)||path.includes('..'))return route.abort();
    try{await route.fulfill({path:resolve(path||'index.html')});}catch{await route.fulfill({status:404});}
  });
  return page;
}
try{
  const wanted=aircrafts.filter(e=>!only.length||only.includes(e.aircraft_id));
  if(wanted.length){
    const page=await open(html);
    await page.goto(origin);await page.waitForFunction(()=>window.bake);
    for(const entry of wanted)await save(entry.aircraft_id,await page.evaluate(e=>window.bake(e),entry));
  }
  if(only.includes('backdrop')){
    const page=await open(null,{viewport:{width:1920,height:1080}});
    // Frames are drawn on request only, which keeps software rendering quick.
    await page.addInitScript(()=>{
      const queue=new Map();let id=0;
      window.requestAnimationFrame=f=>{queue.set(++id,f);return id;};window.cancelAnimationFrame=i=>queue.delete(i);
      window.drawFrame=()=>{const calls=[...queue.values()];queue.clear();for(const f of calls)f(performance.now());};
      const get=HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext=function(type,o){return get.call(this,type,type==='webgl2'?{...o,preserveDrawingBuffer:true}:o);};
    });
    await page.goto(origin+'?terrain=survey',{waitUntil:'domcontentloaded'});
    await page.waitForFunction(()=>window.sagotAirfield?.aircraft.userData.loaded,null,{timeout:100000,polling:200});
    await page.waitForTimeout(2000);
    await page.evaluate(()=>{
      const pick=(id,value)=>{const e=document.getElementById(id);e.value=value;e.dispatchEvent(new Event('change'));};
      if(document.querySelector('#adaptive').checked)document.querySelector('#adaptive').click();
      pick('quality','High');drawFrame();
      document.querySelector('#launch').click();document.querySelector('#pause').click();
      document.querySelector('#time').value='17';document.querySelector('#weather').value='clear';
      drawFrame();sagotAirfield.views.set(4);
    });
    await mkdir('captures/oden/out',{recursive:true});
    // Same position, lens and tilt as the camera in bake-oden/render.py.
    const at=[54,-3.2],look=247;
    for(const [name,turn,pitch,fov] of [['bg',0,-14,46],['f0',0,0,90],['f1',90,0,90],['f2',180,0,90],['f3',270,0,90],['fu',0,90,90]]){
      const url=await page.evaluate(async([u,v,heading,pitch,fov])=>{
        const {world}=await import('./src/airfields/SagotRiLayout.js'),{views,camera,aircraft}=sagotAirfield,[x,z]=world(u,v),R=Math.PI/180;
        aircraft.traverse(o=>o.layers.disableAll());
        const update=views.update;
        views.update=()=>{
          update.call(views,1);camera.fov=fov;camera.position.set(x,.26+.55,z);camera.rotation.set(pitch*R,-heading*R,0,'YXZ');
          camera.updateProjectionMatrix();camera.updateMatrixWorld();
        };
        drawFrame();drawFrame();views.update=update;
        return document.querySelector('#viewport canvas').toDataURL('image/png');
      },[...at,look+turn,pitch,fov]);
      await writeFile('captures/oden/'+name+'.png',Buffer.from(url.split(',')[1],'base64'));
    }
  }
}finally{await browser.close();}
