// Renders the thumbnails of the aircraft picker from the game's own models.
// Run after adding an aircraft to the manifest or changing a model:
// CHROME_PATH=/path/to/chromium node tools/bake-thumbnails.mjs [aircraft_id ...]
import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';
import {resolve,dirname} from 'node:path';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
const only=process.argv.slice(2),origin='http://127.0.0.1:8173/';
const {aircrafts}=JSON.parse(await readFile('data/aircrafts/manifest.json','utf8'));
for(const id of only)assert(aircrafts.some(e=>e.aircraft_id===id),'Unknown aircraft '+id);
const html=`<!doctype html><script type="importmap">{"imports":{"three":"./vendor/three/build/three.module.min.js","three/addons/":"./vendor/three/examples/jsm/"}}</script>
<script type="module">
import * as THREE from 'three';
import {createAngel} from './src/aircraft/Angel.js';
import {resolveConfig} from './src/aircraft/AircraftConfig.js';
import {createConfiguredModel} from './src/aircraft/ConfiguredModel.js';
const W=480,H=270,renderer=new THREE.WebGLRenderer({alpha:true,antialias:true,preserveDrawingBuffer:true});
renderer.setPixelRatio(2);renderer.setSize(W,H);
renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.05;
renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;
// A neutral studio: bright ceiling, mid walls, dim floor.
const studio=new THREE.Scene(),face=c=>new THREE.MeshBasicMaterial({color:new THREE.Color().setScalar(c),side:THREE.BackSide});
studio.add(new THREE.Mesh(new THREE.BoxGeometry(10,10,10),[.75,.75,2.2,.3,.8,.9].map(face)));
const environment=new THREE.PMREMGenerator(renderer).fromScene(studio,.05).texture;
// Polished metal only looks like metal with something to mirror: sky, horizon, ground.
const outdoors=new THREE.Scene(),dome=new THREE.SphereGeometry(10,48,64),tint=new Float32Array(dome.attributes.position.count*3);
for(let i=0;i<tint.length/3;i++){
  const y=dome.attributes.position.getY(i)/10,c=new THREE.Color();
  if(y<0)c.setScalar(.34-.26*Math.min(1,-y*1.4));else c.setRGB(.95,1,1.05).lerp(new THREE.Color(.07,.2,.5),Math.min(1,y*1.5)**.7);
  c.toArray(tint,i*3);
}
dome.setAttribute('color',new THREE.BufferAttribute(tint,3));
outdoors.add(new THREE.Mesh(dome,new THREE.MeshBasicMaterial({vertexColors:true,side:THREE.BackSide})));
const mirrored=new THREE.PMREMGenerator(renderer).fromScene(outdoors).texture;
window.bake=async entry=>{
  const json=async path=>(await fetch(path)).json();entry.config=await resolveConfig(await json(entry.config_path),file=>json('data/aircrafts/'+file));entry.modelUrl=new URL(entry.model_path,location.href).href;
  const aircraft=entry.visual_rig==='angel'?createAngel():createConfiguredModel(entry);
  while(!aircraft.userData.loaded){if(aircraft.userData.failed)throw Error('Model failed '+entry.model_path);await new Promise(r=>setTimeout(r,50));}
  aircraft.traverse(o=>{if(o.material?.name==='Chrome')o.material.envMap=mirrored;});
  const scene=new THREE.Scene();scene.environment=environment;scene.environmentIntensity=.55;scene.add(aircraft);
  const sun=new THREE.DirectionalLight(0xfff4e4,2.6);sun.position.set(-1.5,4,-2.2);sun.castShadow=true;
  sun.shadow.mapSize.set(2048,2048);sun.shadow.bias=-.0004;sun.shadow.normalBias=.004;scene.add(sun);
  aircraft.updateMatrixWorld(true);
  // Same angle for every aircraft, framed on its actual outline.
  const camera=new THREE.PerspectiveCamera(20,W/H,.05,100),box=new THREE.Box3(),points=[];
  aircraft.traverse(o=>{
    if(!o.isMesh||o.userData.propCoverage||!o.visible)return;
    const p=o.geometry.attributes.position,index=o.geometry.index;
    for(let i=0,n=index?index.count:p.count;i<n;i+=7){const v=new THREE.Vector3().fromBufferAttribute(p,index?index.getX(i):i).applyMatrix4(o.matrixWorld);points.push(v);box.expandByPoint(v);}
  });
  const center=box.getCenter(new THREE.Vector3()),size=box.getSize(new THREE.Vector3()).length();
  Object.assign(sun.shadow.camera,{left:-size/2,right:size/2,top:size/2,bottom:-size/2,far:12});sun.shadow.camera.updateProjectionMatrix();
  // Keep the real size relation up to 1.7 m, without shrinking small ones too far.
  const g=entry.config.aircraft_physics.geometry,fill=Math.min(1,Math.max(.6,Math.max(g.wingspan_m,g.length_m)/1.7));
  let distance=size*3;
  for(let pass=0;pass<6;pass++){
    camera.position.set(-.62,.42,-1).normalize().multiplyScalar(distance).add(center);camera.lookAt(center);camera.updateMatrixWorld();
    const f=new THREE.Box2();for(const v of points){const q=v.clone().project(camera);f.expandByPoint(new THREE.Vector2(q.x,q.y));}
    const mid=f.getCenter(new THREE.Vector2()),s=f.getSize(new THREE.Vector2()),half=Math.tan(Math.PI/18)*distance;
    center.addScaledVector(new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld,0),mid.x*half*W/H)
      .addScaledVector(new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld,1),mid.y*half);
    distance*=Math.max(s.x,s.y)/(1.86*fill);
  }
  camera.position.set(-.62,.42,-1).normalize().multiplyScalar(distance).add(center);camera.lookAt(center);
  renderer.render(scene,camera);
  const small=document.createElement('canvas');small.width=W;small.height=H;
  const ink=small.getContext('2d');ink.imageSmoothingQuality='high';ink.drawImage(renderer.domElement,0,0,W,H);
  return small.toDataURL('image/webp',.88);
};
</script>`;
const browser=await chromium.launch({...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH,
  args:['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']}:{channel:'chrome'})});
try{
  const page=await browser.newPage();
  page.on('pageerror',e=>console.log(e.stack));
  page.on('console',m=>{if(m.type()==='error')console.log(m.text().slice(0,600));});
  await page.route(origin+'**',async route=>{
    const path=new URL(route.request().url()).pathname.slice(1);
    if(!path)return route.fulfill({contentType:'text/html',body:html});
    if(!/^[A-Za-z0-9_.\/-]+$/.test(path)||path.includes('..'))return route.abort();
    try{await route.fulfill({path:resolve(path)});}catch{await route.fulfill({status:404});}
  });
  await page.goto(origin);
  await page.waitForFunction(()=>window.bake);
  for(const entry of aircrafts){
    if(only.length&&!only.includes(entry.aircraft_id))continue;
    assert(entry.thumbnail_path?.endsWith('.webp'),entry.aircraft_id+': thumbnail_path missing in manifest');
    const url=await page.evaluate(e=>window.bake(e),entry),bytes=Buffer.from(url.split(',')[1],'base64');
    await mkdir(dirname(entry.thumbnail_path),{recursive:true});
    await writeFile(entry.thumbnail_path,bytes);
    console.log(entry.thumbnail_path,Math.round(bytes.length/1024)+' KB');
  }
}finally{await browser.close();}
