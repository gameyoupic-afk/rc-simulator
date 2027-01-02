import * as THREE from 'three';
import {KeyRudder} from './input/KeyRudder.js';
import {WarmUp} from './core/WarmUp.js';
import {AdaptiveResolution,integratedGpu} from './core/AdaptiveResolution.js';
import { createRunway, SAGOT_AIRFIELD } from './airfields/SagotRiAirfield.js';
import { world } from './airfields/SagotRiLayout.js';
import { createSagotRiEnvironment, updateSagotVegetationWind, SAGOT_MAP_CALIBRATION } from './airfields/SagotRiEnvironment.js';
import { SAGOT_ZONE_DATA } from './airfields/SagotRiZoneData.js';
import { AirfieldSurfaceQuery } from './airfields/AirfieldSurfaceQuery.js';
import {scaleMarkers} from './airfields/ScaleMarkers.js';
import {roadObstacles} from './airfields/RoadObstacles.js';
import { DynamicEnvironment } from './environment/DynamicEnvironment.js';
import { Landscape, addRelief } from './environment/Landscape.js';
import { FLIGHT_STEP } from './core/PhysicsClock.js';
import { PoseTrack } from './core/PoseTrack.js';
import {FarMesh} from './aircraft/FarMesh.js';
import {AutoQuality,LEVELS} from './core/Quality.js';
import {plantDetail} from './airfields/PlantLod.js';
import { Breakup } from './aircraft/Breakup.js';
import { AircraftShadow } from './aircraft/AircraftShadow.js';
import {loadAircraftCatalog,instantiateAircraft} from './aircraft/Registry.js';
import {releaseAircraft} from './aircraft/Release.js';
import {AircraftPicker,keyFigures} from './AircraftPicker.js';
import {FlightEffects,BinocularView} from './aircraft/FlightEffects.js';
import {ServoBench} from './core/ServoBench.js';
import {PartCamera} from './core/PartCamera.js';
import {FlightTimer} from './core/FlightTimer.js';
import {TimerVoice} from './audio/TimerVoice.js';
import {confirmed,restoreEnvironment} from './SettingsReset.js';
import {RatePanel,RateSettings} from './input/RateSettings.js';
import {SurfaceMonitor} from './SurfaceMonitor.js';
import {AircraftSwitches} from './input/AircraftSwitches.js';
import { Transmitter } from './input/Transmitter.js';
import { Views } from './Views.js';
import { Hud } from './Hud.js';
import { PropAudio } from './PropAudio.js';
import {FlightRecorder} from './replay/FlightRecording.js';
import {ReplayView} from './replay/ReplayView.js';

import {LoadingScreen,finalStage} from './LoadingScreen.js?picture-v1';
import {Showroom} from './Showroom.js';
import {ShowStage} from './ShowStage.js?scale';
import {WindControl} from './environment/WindControl.js';
import {WindField} from './environment/WindField.js';
import {Spectator} from './spectator/Spectator.js';
import {Multiplayer} from './net/Multiplayer.js';
import {cloud} from './cloud/config.js?pilot-id-v1';

const el=id=>document.getElementById(id);
const loading=new LoadingScreen(el('load')),stage=(value,label)=>loading.stage(value,label);
let account;
if(/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(cloud.url)&&cloud.publishableKey.startsWith('sb_publishable_')&&cloud.pilotId){
  stage(8,'비행 설정 불러오는 중');
  try{account=await (await import('./cloud/Account.js?login-v1')).mountAccount(cloud);}
  catch{console.warn('클라우드 연결 실패 · 게스트 모드');}
}
stage(15,'그래픽 준비 중');
const scene=new THREE.Scene();
const camera=new THREE.PerspectiveCamera(42,innerWidth/innerHeight,.25,14000);
const canvas=document.createElement('canvas');
if(!canvas.getContext('webgl2',{antialias:true,powerPreference:'high-performance'})){
  loading.fail('WebGL 2가 필요합니다. 브라우저의 그래픽 가속 설정을 확인해 주세요.');
  throw Error('WebGL 2 unavailable');
}
const renderer=new THREE.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance',
  // Writing depth from the fragment shader would switch off early rejection of
  // hidden leaves and grass, so views set their own near plane instead.
  logarithmicDepthBuffer:false});
renderer.shadowMap.type=THREE.PCFSoftShadowMap;
// Landscape draws the sun maps itself, before the picture.
renderer.shadowMap.autoUpdate=false;
renderer.toneMapping=THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure=.92;
el('viewport').appendChild(renderer.domElement);

const hemisphere=new THREE.HemisphereLight(0xe8f3ff,0x867760);
const sun=new THREE.DirectionalLight();
scene.add(hemisphere,sun);
const {lineup,runway}=SAGOT_AIRFIELD;
const [startX,startZ]=world(lineup.u,lineup.v);
const environment=new DynamicEnvironment({...SAGOT_AIRFIELD.origin,sunLight:sun,hemisphereLight:hemisphere,scene});
el('runway-heading').textContent=String(runway.headingDeg).padStart(3,'0')+'°';
const windControl=new WindControl(runway.headingDeg);
stage(30,'Bluesky RC 비행장 준비 중');
await loading.paint();
let survey=null;
const useClassic=new URLSearchParams(location.search).get('terrain')==='classic';
if(!useClassic){
  try{
    const {surveyField}=await import('./airfields/SurveyField.js?runway-reeds');
    survey=await surveyField(scene,new URLSearchParams(location.search).get('trees')!=='original');
  }catch(e){console.warn('정밀 지형 로딩 실패',e);}
}
el('terrain').value=survey?'survey':'classic';
const mapLabel=el('terrain').selectedOptions[0].textContent;
el('map-link').textContent=(!survey&&!useClassic?'정밀 지도 로딩 실패 · ':'')+mapLabel+'　›';
el('terrain').onchange=()=>{
  const next=new URL(location.href);
  next.searchParams.set('terrain',el('terrain').value);
  account?.keep();
  location.assign(next);
};
const root=survey?.root??createSagotRiEnvironment(scene);
const warmUp=new WarmUp(renderer,scene,camera);
// By daylight, whatever the hour: the propeller disc has a shadow shader of its own.
const daylight=new THREE.Vector3(.3,.9,.1).normalize();
const drawAllShadows=()=>{landscape.drawShadows();aircraftShadow.update(renderer,aircraft,daylight,false);};
const runwayGroup=createRunway(scene,!!survey);
if(survey){
  const slab=runwayGroup.getObjectByName('Runway asphalt and painted lines');
  const cross=runwayGroup.getObjectByName('South-west crossroad');
  import('./airfields/RunwayScan.js').then(({loadRunwayScan})=>Promise.all([slab,cross].map(part=>loadRunwayScan(part.material))))
    .catch(error=>console.warn('Runway textures unavailable',error)).finally(()=>warmUp.request());
}
const sock=runwayGroup.userData.windsock;
const obstacles=roadObstacles(runwayGroup);
const surfaceQuery=new AirfieldSurfaceQuery(scene);
scaleMarkers(scene,surfaceQuery);
const mastWindField=new WindField(surfaceQuery),mastPoint=new THREE.Vector3(),mastFlow=new THREE.Vector3();
sock.getWorldPosition(mastPoint);mastPoint.y+=4.82;
const mastWind={speedMps:0,directionDeg:0,gustMps:0};
function updateMastWind(wind,time,dt){
  mastWindField.update(wind,time,mastPoint);
  mastWindField.at(mastPoint,mastFlow);
  mastWind.speedMps=Math.hypot(mastFlow.x,mastFlow.z);
  mastWind.directionDeg=(Math.atan2(-mastFlow.x,mastFlow.z)*180/Math.PI+360)%360;
  sock.userData.advance(time,mastWind,dt);
}
const landscape=new Landscape(scene,root,renderer,sun);
let reliefReady=false;
stage(60,'원거리 지형과 기체 불러오는 중');
await loading.paint();
const obstaclesReady=obstacles.userData.load().then(complete=>{if(!complete)surfaceQuery.refresh();});
Promise.all([obstaclesReady,addRelief(scene,survey?root.userData.material:root.getObjectByName('800m radius base terrain').material,survey?.grid).catch(e=>console.warn('원거리 지형 로딩 실패',e))]).finally(()=>{reliefReady=true;warmUp.request();});
// Thousands of fixed objects need no new matrix every frame.
root.traverse(o=>{o.updateMatrix();o.matrixAutoUpdate=false;});

const breakup=new Breakup(scene,surfaceQuery);
const catalog=await loadAircraftCatalog();
if(!catalog.some(e=>e.ready))throw Error('No valid aircraft configuration');
const picker=new AircraftPicker(el('aircraft-picker'),catalog,id=>chooseAircraft(id));
const requested=new URLSearchParams(location.search).get('aircraft');
let entry=catalog.find(e=>e.aircraft_id===requested&&e.ready)??catalog.find(e=>e.ready);
picker.select(entry.aircraft_id);
let {aircraft,flight,audioType}=instantiateAircraft(entry,surfaceQuery);
scene.add(aircraft);
const wireDamage=()=>{aircraft.userData.damageRig.shed=(part,meshes)=>breakup.shed(aircraft,flight,part,meshes);};
wireDamage();
const effects=new FlightEffects(scene);
const farMesh=new FarMesh();
const binocular=new BinocularView(renderer,scene,el('binocular'));
const aircraftShadow=new AircraftShadow(root,runwayGroup);
const tx=new Transmitter(el('tx'));
// What the current frame shows: live flight data with the pose sampled at the
// frame's timestamp. Physics, scoring and collision keep using `flight`.
const track=new PoseTrack();
const present=source=>Object.create(source,{
  position:{value:source.position.clone()},quaternion:{value:source.quaternion.clone()}});
let live=present(flight);
const views=new Views(camera,renderer.domElement,live);
views.station.y=(surfaceQuery.sample(views.station.x,views.station.z).height??0)+1.65;
const [rx,rz]=world(1,0);
const audio=new PropAudio(views.station,{x:rx,z:rz},audioType);
audio.setAircraft(audioType,flight);
const voice=new TimerVoice(audio),flightTimer=new FlightTimer(el('flight-timer'),voice);
const switches=new AircraftSwitches(tx,()=>!!flight.config&&!!hud&&(!hud.stopped||hud.deck.home));
for(const button of document.querySelectorAll('[data-aircraft-action]'))
  button.onclick=()=>switches.toggle(button.dataset.aircraftAction);
tx.aircraftProfile=!!flight.config;
el('aircraft-switch-map').hidden=!flight.config;
function aircraftLabels(){
  el('aircraft-title').textContent=entry.short_name??entry.display_name;
  el('aircraft-full').textContent=entry.display_name===entry.short_name?'':entry.display_name;
  el('hud-aircraft').textContent=entry.short_name??entry.display_name;
  el('poster-aircraft').textContent=entry.display_name;
  el('aircraft-category').textContent=entry.visual_rig==='angel'?'SKYWING　 /　 48″':entry.category.replaceAll('_',' ')+'　 /　 '+entry.config.sku;
  el('aircraft-details').replaceChildren(...keyFigures(entry).map(([name,value,unit])=>{
    const cell=document.createElement('div'),label=document.createElement('dt'),figure=document.createElement('dd'),small=document.createElement('small');
    label.textContent=name;small.textContent=unit;figure.append(value,small);cell.append(label,figure);
    return cell;
  }));
  el('briefing').style.setProperty('--accent',entry.accent_color??'#92d5ff');
  // Restart the arrival of the name plate.
  const plate=document.querySelector('.plane-note');
  plate.classList.remove('arrive');void plate.offsetWidth;plate.classList.add('arrive');
}
aircraftLabels();
// Expo and rates of the selected aircraft act on flight, servo check and meters.
let rates=new RateSettings(entry.config),bench=new ServoBench(flight);
const applyRateChange=()=>{
  rates.apply(flight.controls);
  if(!recorder.moved&&recorder.current)recorder.current.header.rates=rates.changed?structuredClone(rates.values):undefined;
};
const ratePanel=new RatePanel(el('rates'),applyRateChange);
tx.shape=(axis,stick)=>rates.output(axis,stick,(switches.trial??switches).highRate);
function useRates(){
  tx.useAircraft(entry.aircraft_id,entry.config.based_on_id);
  el('tx-aircraft').textContent=entry.display_name+' 전용 설정입니다. 다른 기체에는 영향을 주지 않습니다.';
  rates=new RateSettings(entry.config);rates.apply(flight.controls);ratePanel.show(rates);bench=new ServoBench(flight);}
useRates();
const surfaceSetup=new SurfaceMonitor(el('surface-setup'));
const servoCamera=new THREE.PerspectiveCamera(31,16/9,.05,14000),servoCanvas=el('servo-view'),servoInk=servoCanvas.getContext('2d');
const partCamera=new PartCamera(servoCamera),calmMotion=matchMedia('(prefers-reduced-motion:reduce)');
// Draws the aircraft, or the part in use, into the transmitter tab. Uses a corner of the
// main canvas, which the normal frame then paints over.
function drawServoView(){
  const r=renderer,w=Math.min(innerWidth,560),h=Math.round(w*9/16),visible=aircraft.visible,auto=r.shadowMap.autoUpdate,wreck=breakup.root.visible;
  if(h>innerHeight)return;
  partCamera.aim(aircraft);
  aircraft.visible=true;breakup.root.visible=false;r.shadowMap.autoUpdate=false;r.setViewport(0,0,w,h);r.setScissor(0,0,w,h);r.setScissorTest(true);
  try{
    r.render(scene,servoCamera);
    const scale=canvas.width/innerWidth;
    servoInk.drawImage(canvas,0,canvas.height-h*scale,w*scale,h*scale,0,0,servoCanvas.width,servoCanvas.height);
  }finally{r.setScissorTest(false);r.setViewport(0,0,innerWidth,innerHeight);r.shadowMap.autoUpdate=auto;aircraft.visible=visible;breakup.root.visible=wreck;}
}
const stats={fps:0};
window.airfieldSurfaceQuery=surfaceQuery;
window.sagotAirfield={survey,scene,camera,breakup,runwayGroup,surfaceQuery,mapCalibration:survey?.calibration??SAGOT_MAP_CALIBRATION,zones:survey?.zoneData??SAGOT_ZONE_DATA,flight,aircraft,views,stats,audio};

const flyRadius=SAGOT_AIRFIELD.site.radiusM;
const recorder=new FlightRecorder(),keyRudder=new KeyRudder();
let wasCalm=false,shadowTurn=0;
let multi=null,start=[startX,startZ];
let accumulator=0,cmd={throttle:0},previous,physicsPrevious=performance.now(),frames=0,elapsed=0,progress=0;
let benchStand=null;
function reset(){
  windControl.cycle.reset();
  breakup.reset();
  effects.reset();
  switches.reset(flight.config);
  audio.reset();
  flightTimer.reset();
  tx.reset();
  cmd={throttle:0};
  accumulator=0;physicsPrevious=performance.now();
  start=multi?.stand??start;
  const ground=surfaceQuery.sample(...start);
  flight.reset(new THREE.Vector3(start[0],ground.height,start[1]),runway.headingDeg);
  track.clear();
  bench.sync();
  benchStand={position:flight.position.clone(),quaternion:flight.quaternion.clone()};
  live.position.copy(flight.position);live.quaternion.copy(flight.quaternion);
  views.set(views.mode);
  recorder.begin({aircraftId:entry.aircraft_id,aircraftName:entry.display_name,terrain:el('terrain').value,boundaryM:flyRadius,
    stickMode:tx.settings.mode,...(rates.changed?{rates:structuredClone(rates.values)}:{}),startHeight:flight.startHeight,
    start:{x:start[0],y:ground.height,z:start[1],headingDeg:runway.headingDeg}},flight);
}
reset();
const resolution=new AdaptiveResolution();
let sampling=false,struggle=0,meshFor=null;
let density,maxDensity,ratioLimit,pixelLimit,qualityName,resizePending=true;
// A share of the full size, so that a changed window keeps the adapted quality.
const gpuInfo=renderer.getContext().getExtension('WEBGL_debug_renderer_info');
const gpuName=gpuInfo?String(renderer.getContext().getParameter(gpuInfo.UNMASKED_RENDERER_WEBGL)):'';
// Graphics built into the processor share its memory: start them smaller
// instead of letting the first minutes stutter until the size has adapted.
const sharedGpu=integratedGpu(gpuName);
stats.gpu=/(Radeon|GeForce|Intel|Apple|Iris|SwiftShader)[^,]*?(?= Direct3D|,|\(0x|$)/.exec(gpuName)?.[0].trim()??'';
function fitWindow(){
  const share=density/maxDensity||1;
  maxDensity=Math.min(devicePixelRatio,ratioLimit,Math.sqrt(pixelLimit/Math.max(1,innerWidth*innerHeight)));
  density=maxDensity*share;
}
function applySize(){
  resizePending=false;
  fitWindow();
  camera.aspect=innerWidth/innerHeight;
  camera.updateProjectionMatrix();
  renderer.setDrawingBufferSize(innerWidth,innerHeight,density);
  placeShowroom();
  stats.pixels=renderer.domElement.width+'×'+renderer.domElement.height;
}
// Centre the parked aircraft in the gap between the two panels.
function placeShowroom(){
  if(el('briefing').hidden)return;
  const left=document.querySelector('.brief-left').getBoundingClientRect().right/innerWidth,
    right=el('aircraft-picker').getBoundingClientRect().left/innerWidth;
  if(right<=left)return;
  showroom.slot={center:(left+right)/2,width:right-left};
  el('briefing').style.setProperty('--plane-x',100*(left+right)/2+'%');
}
const auto=new AutoQuality(gpuName,globalThis.localStorage);
let automatic=false;
function quality(choice,picked=false){
  automatic=choice==='Auto';
  if(automatic&&picked)auto.restart();
  auto.calm();
  useLevel(automatic?auto.name:choice);
}
function useLevel(name){
  if(name===qualityName)return;
  qualityName=name;
  const {ratio,map:mapSize,plants:vegetation,megapixels,range}=LEVELS[name];
  const modest=sharedGpu&&name!=='Ultra';
  ratioLimit=ratio;pixelLimit=megapixels*(modest?.7:1)*1e6;density=maxDensity=0;
  resolution.restart();plantDetail.range=range*(modest?.75:1);struggle=0;
  warmUp.request();
  elapsed=frames=0;
  renderer.shadowMap.enabled=sun.castShadow=!!mapSize;
  sun.shadow.map?.dispose();
  sun.shadow.map=null;
  sun.shadow.mapSize.set(mapSize,mapSize);
  aircraftShadow.quality(name);
  landscape.cascade.quality(name);
  root.traverse(o=>{
    if(o.userData.fineVerge)o.userData.enabled=!!mapSize;
    if(o.material?.name==='reeds'&&o.isInstancedMesh) o.count=Math.ceil(o.instanceMatrix.count*vegetation);
  });
  resizePending=true;
}
quality('Auto');
addEventListener('resize',()=>{resizePending=true;});
const hud=new Hud({views,tx,audio,reset,quality});
window.sagotAirfield.radio=hud.radio;window.sagotAirfield.timer=flightTimer;
// Gear or flap tried out on the preparation screen must not start the flight.
hud.onLaunch=()=>{switches.gearDown=true;switches.flap=0;switches.reverse=false;};
const deck=hud.deck;
const replay=hud.replay=new ReplayView({scene,recorder,getFlight:()=>flight,getEntry:()=>entry,getTerrain:()=>el('terrain').value,
  prepare(){
    deck.close();
    if(spectator.on)el('main-menu').click();
    if(deck.home)el('launch').click();
  },
  onEnter(shown){
    // A wreck on screen belongs to the live flight; it plays again on return.
    breakup.reset();effects.reset();audio.reset();
    views.flight=shown;views.set(views.mode);
  },
  onExit(){
    effects.reset();audio.reset();
    views.flight=live;views.set(views.mode);
    physicsPrevious=performance.now();accumulator=0;
    // Never hand back a flying aircraft without a pause first.
    if(!flight.crashed&&!flight.grounded)el('pause').click();
  }
});
window.sagotAirfield.replay=replay;window.sagotAirfield.recorder=recorder;
window.sagotAirfield.catalog=catalog;
window.sagotAirfield.switches=switches;hud.locator.use(switches,{get rates(){return rates;},apply:applyRateChange});
el('timer-test').onclick=async event=>{
  const button=event.currentTarget;
  audio.start();
  if(audio.enabled){await voice.load();voice.say('m3');return;}
  button.textContent='소리가 꺼져 있습니다';setTimeout(()=>{button.textContent='음성 듣기';},1800);
};
confirmed(el('reset-environment'),'한 번 더 누르면 초기화',()=>restoreEnvironment(windControl));
confirmed(el('reset-radio'),'한 번 더 누르면 모두 지움',()=>{
  tx.restoreChannels();
  rates.setMotorBrake(false);rates.setTimer(0);rates.restore();if(rates.values.flap)rates.restoreFlap();
  applyRateChange();ratePanel.show(rates);
  hud.locator.forget();
});
function chooseAircraft(id){
  const next=catalog.find(e=>e.aircraft_id===id&&e.ready);
  if(!next||next===entry||!deck.home)return;
  const retired=aircraft;
  farMesh.release();breakup.release();aircraft.userData.damageRig.release();
  scene.remove(aircraft);entry=next;picker.select(id);
  ({aircraft,flight,audioType}=instantiateAircraft(entry,surfaceQuery));
  scene.add(aircraft);wireDamage();
  track.clear();views.flight=live=present(flight);tx.aircraftProfile=!!flight.config;
  audio.setAircraft(audioType,flight);
  el('aircraft-switch-map').hidden=!flight.config;
  Object.assign(window.sagotAirfield,{flight,aircraft});
  multi.choose(id);
  aircraftLabels();useRates();reset();deck.log.reset();lastPreview='';
  const url=new URL(location.href);url.searchParams.set('aircraft',entry.aircraft_id);
  history.replaceState(null,'',url);
  present3d();
  releaseAircraft(retired);
}

multi=new Multiplayer({scene,renderer,camera,catalog,surface:surfaceQuery,map:el('terrain').value,wind:windControl,home:()=>deck.home,
  identity:async()=>({token:await (await import('./cloud/Pilot.js').catch(()=>null))?.pilot.token()}),
  // Everyone has a place of their own. Never move an aircraft that is flying.
  onSeat(){if(deck.home){reset();present3d();lastPreview='';}}});
multi.choose(entry.aircraft_id);
window.sagotAirfield.multi=multi;
const spectator=new Spectator({renderer,camera,canvas:renderer.domElement,tx,multi,station:views.station,panelOpen:()=>hud.panel.open,home:()=>el('main-menu').click()});
window.sagotAirfield.spectator=spectator;
// The engine heard while watching belongs to somebody else's aircraft.
const silent=Object.create(flight,{rpm:{value:0}});
let heard=null;
spectator.onEnter=()=>{deck.watch();views.set(1);heard=null;audio.reset();resizePending=true;};
spectator.onLeave=()=>{views.set(views.mode);audio.setAircraft(audioType,flight);};
deck.onHome=()=>spectator.leave();
// Settings of another pilot, taken over without loading the airfield again.
function useSettings(){
  windControl.load();
  hud.load();
  switches.store=null;
  useRates();applyRateChange();
  lastPreview='';
}
account?.start(useSettings);
const showroom=new Showroom(renderer,el('orbit-pad'));
const stageRing=new ShowStage(scene);
function present3d(){
  const g=entry.config.aircraft_physics.geometry;
  showroom.span=Math.max(g.wingspan_m,g.length_m);
  stageRing.place(start[0],surfaceQuery.sample(...start).height,start[1]);
  showroom.enter();
}
present3d();
if(!showroom.samples){
  el('dof').disabled=true;
  el('lens-note').textContent='현재 그래픽 환경에서는 배경 흐림을 지원하지 않습니다.';
}
const started=performance.now();
let lastPreview='',lastPreviewTime=0,showroomTime;
const forward=new THREE.Vector3();
const modes={clear:[-.095,3700],cloudy:[.13,2550],mist:[.04,950]};
let benchTime=0,benching=false,multiTime;
const clock=new Date();
function frame(ms){
  multi.update(Math.min(.1,Math.max(0,(ms-(multiTime??ms))/1000)),{show:!deck.home&&!replay.active,
    mine:spectator.on||views.mode===3||flight.crashed?null:live.position,
    idle:hud.stopped||flight.crashed||flight.grounded&&flight.velocity.lengthSq()<.01});
  multiTime=ms;
  // Bring physics up to this frame so its timestamp lies inside the history.
  if(accumulator+(performance.now()-physicsPrevious)/1000>=FLIGHT_STEP)physicsTick();
  if(!track.sample(ms/1000-FLIGHT_STEP,live.position,live.quaternion)){
    live.position.copy(flight.position);live.quaternion.copy(flight.quaternion);
  }
  // On the preparation screen and in the transmitter tab the sticks and switches
  // move the parked aircraft; the flight itself stays untouched.
  const setup=el('panel').classList.contains('tx-open')&&hud.panel.open,wasBenching=benching;
  // A wreck has to be on screen first; its pieces are cut from the last pose.
  const wrecked=flight.crashed;
  benching=!replay.active&&(deck.home||setup)&&(!wrecked||!flight.impact||breakup.active);
  if(benching){
    if(!wasBenching)bench.sync();
    const benchDt=wasBenching?Math.min(.1,Math.max(0,(ms-benchTime)/1000)):0;
    let sticks={};
    if(setup)sticks=tx.previewCommand??{};
    else if(!hud.panel.open&&!el('cloud-dialog').open)sticks=tx.read(benchDt);
    bench.update(deck.home?switches.read(sticks):switches.preview(sticks),benchDt);
    if(setup){
      const focus=partCamera.choose(ms,hud.locator.moving,sticks,hud.locator.row);
      partCamera.advance(benchDt,calmMotion.matches);
      surfaceSetup.mark(focus);
      if(el('servo-part').textContent!==partCamera.label)el('servo-part').textContent=partCamera.label;
    }
  }
  if(!benching||deck.home)switches.trial=null;
  benchTime=ms;
  // ANGEL can still fly with its stand-in shape when the model cannot be loaded.
  const watching=spectator.on;
  const ready=aircraft.userData.loaded||entry.visual_rig==='angel'&&aircraft.userData.failed;
  el('launch').disabled=!ready;
  el('aircraft-load-status').textContent=aircraft.userData.failed&&!ready?'모델 로딩 실패 · 다른 기체를 선택해 주세요.':ready?'':'기체 모델 로딩 중…';
  el('edf-telemetry').hidden=deck.home||watching||!flight.config;
  const adaptive=el('adaptive').checked;
  if(!adaptive&&density!==maxDensity){density=maxDensity;resizePending=true;}
  if(deck.home&&el('load').hidden&&!resizePending){
    const gap=ms-(showroomTime??ms);
    // High refresh displays gain nothing from drawing a slow turn more often.
    if(gap>0&&gap<12&&!deck.snapshot)return;
    showroomTime=ms;
    // Hold still behind the settings screen and until the model has arrived.
    if(!hud.panel.open&&!el('cloud-dialog').open&&ready)showroom.advance(gap/1000);
    // No flight dynamics in the hangar. Redraw immediately for input and
    // camera moves, but avoid running the full-screen pass on idle frames.
    const key=[showroom.yaw,showroom.entry,showroom.pitch,stats.pixels,qualityName,entry.aircraft_id,aircraft.userData.loaded,aircraft.userData.failed,reliefReady,
      ...['brightness','time','weather','wind-speed'].map(id=>el(id).value),multi.together,el('dof').checked,
      windControl.from,windControl.pattern,hud.panel.open,setup,bench.signature,partCamera.signature].join('/');
    if(!deck.snapshot&&key===lastPreview&&ms-lastPreviewTime<240)return;
    lastPreviewTime=ms;
    lastPreview=key;
  }else{lastPreview='';showroomTime=undefined;}
  const realDt=(ms-(previous??ms))/1000;
  // Never feed time spent in the preparation menu to the flight integrator.
  const dt=Math.min(.1,stats.home&&!deck.home?0:realDt);
  if(stats.home!==deck.home){elapsed=frames=0;}
  stats.home=deck.home;
  previous=ms;
  const active=!hud.stopped&&!flight.crashed;
  // Replay draws a stand-in with the recorded pose; the live solver is stopped.
  const replaying=replay.active,replayDt=replaying?replay.advance(dt):0;
  const shown=replaying?replay.flight:benching?bench.pose(live,wrecked&&benchStand):live;
  const sceneTime=replaying?replay.time:windControl.cycle.time;
  if(replay.jumped){replay.jumped=false;effects.reset();audio.reset();if(views.mode===1)views.set(1);}
  replay.refresh();

  const eligible=(active&&progress>3||watching&&!hud.panel.open&&spectator.time>3)&&!deck.home&&(adaptive||automatic)&&!document.hidden&&realDt<.5;
  if(eligible!==sampling){
    sampling=eligible;
    resolution.reset();struggle=0;
    elapsed=frames=0;
  }
  frames++;elapsed+=realDt;
  if(elapsed>=1){
    stats.fps=Math.round(frames/elapsed);
    if(eligible){
      if(automatic)auto.sample(frames/elapsed,elapsed,adaptive?density/maxDensity:Math.min(.8,frames/elapsed/57));
      const next=adaptive?resolution.sample(frames/elapsed,elapsed,density,maxDensity):density;
      if(next!==density){density=next;resizePending=true;struggle=0;}
      // Smaller pictures were not enough: bring the plant detail closer in.
      else struggle=stats.fps<45?struggle+1:0;
      if(struggle>=5&&plantDetail.range>.4){plantDetail.range*=.7;struggle=0;}
    }
    frames=elapsed=0;
  }
  if(automatic){
    const level=auto.settle(!deck.home,stats.fps);
    if(level)useLevel(level);
  }
  // Flush all size changes before the camera and drawing passes of this frame.
  if(resizePending)applySize();
  const hours=multi.env?.hour??el('time').value;
  // DynamicEnvironment expects wall time at the Korean standard meridian.
  // The date is always today's, so the sun follows the season by itself.
  clock.setTime(Date.now()+9*3600000);
  if(hours!=='live')clock.setUTCHours(+hours,0,0,progress*1000);
  const wind=windControl.apply(environment.update(clock));
  // Keep the aircraft recognisable while choosing one at night.
  if(deck.home)hemisphere.intensity=Math.max(hemisphere.intensity,1.1);
  if(replaying)Object.assign(wind,replay.wind,{burst:false});
  const [cloud,visibility]=modes[multi.env?.weather??el('weather').value];
  if(flight.crashed)cmd={throttle:0};
  const shownCmd=replaying?replay.command:cmd;
  hud.radio.update(shownCmd,replaying?replay.recording.header.stickMode:0);
  aircraft.position.copy(shown.position);
  aircraft.quaternion.copy(shown.quaternion);
  // Render the actual solved rigid-body pose (no additional visual pitch/sag).
  aircraft.visible=!watching&&(deck.home||views.mode!==3);
  aircraft.userData.gearExtension=shown.gearExtension;
  aircraft.userData.update?.(replaying?replayDt:active?dt:0,shown.rpm,shown.servos,shown);
  if(flight.impact&&!replaying){
    if(!breakup.active){breakup.start(aircraft,flight.impact);audio.impact(flight);effects.impact(flight);}
    breakup.update(hud.stopped?0:dt);
    aircraft.visible=false;
  }
  if(!hud.stopped)breakup.updateLoose(dt);
  if(watching){
    // Nobody steps the physics here, so the gusts need a clock of their own.
    windControl.apply(physicsWind,dt);updateMastWind(wind,windControl.cycle.time,dt);
    spectator.update(dt,{sun,sky:hemisphere,scene,wind:mastFlow});
  }else if(!deck.home)views.update(hud.stopped&&breakup.active?0:dt,breakup);
  audio.listen(camera,watching?5:deck.home?1:views.mode,dt);
  if(!replaying)for(const event of flight.drainFeedback())if(event.type!=='damage'){
    if(event.type==='cloth')sock.userData.windsockBody.hitCloth(event.velocity);
    if(event.type==='pole')sock.userData.windsockBody.hitPole(event.velocity,event.impulse);
    audio.contact(event);effects.contact(event);}
  if(!watching)effects.update(shown,replaying?Math.max(0,replayDt):hud.stopped?0:dt,switches.debug&&!replaying,camera,!deck.home);
  if(deck.home||replaying)updateMastWind(wind,sceneTime,Math.max(0,replayDt));
  sock.userData.update(sceneTime,mastWind,0);
  updateSagotVegetationWind(sceneTime,wind);
  if(!deck.home)hud.showWind(wind);
  stageRing.update(deck.home&&ready,showroom.arrival);
  const lens=deck.home?showroom.frame(shown.position):camera;
  const free=!deck.home&&views.mode===4;
  const nearGround=1-THREE.MathUtils.smoothstep(shown.position.y,1,12);
  // The field-wide shadow map covers everything beyond this moving window.
  const orbitSpan=free?THREE.MathUtils.clamp(lens.position.distanceTo(views.orbit.target)*.85,18,60):0;
  // Once the aircraft is well clear of the ground, the pilot's own foreground
  // is the only place where moving grass needs fresh shadows. Refresh it every
  // third frame. The aircraft's shadow has its own map and never waits.
  const aloft=watching||!deck.home&&views.mode===1&&shown.position.y-views.station.y>10;
  landscape.shadowRadius=deck.home?9:free?orbitSpan:views.mode===1?24:10+12*nearGround;
  // Nothing but the grass moves on the preparation screen either.
  const calm=aloft||deck.home&&el('load').hidden;
  landscape.shadowLive=!calm||calm!==wasCalm||++shadowTurn%3===0;
  wasCalm=calm;
  landscape.update(lens,free?views.orbit.target:aloft?views.station:shown.position,wind,hud.panel.open?0:dt,cloud,visibility);
  if(aircraft.userData.loaded&&meshFor!==aircraft){meshFor=aircraft;partCamera.measure(aircraft);aircraft.userData.damageRig.prepare();breakup.prepare(aircraft);farMesh.collect(aircraft);warmUp.request();}
  // Size of a screen pixel at the aircraft, in metres.
  const pixel=lens.position.distanceTo(shown.position)*2*Math.tan(THREE.MathUtils.degToRad(lens.fov/2))/renderer.domElement.height;
  // The light mesh is that of the whole aircraft.
  if(!deck.home&&!watching&&!setup&&pixel>.014&&!aircraft.userData.damageRig.mask)farMesh.begin();
  aircraftShadow.update(renderer,aircraft,landscape.direction,breakup.active||watching);
  if(watching&&heard!==spectator.heard){
    heard=spectator.heard;
    audio.setAircraft(heard?.audioType??audioType,heard?.flight??flight);
  }
  audio.update(watching?heard?.flight??silent:shown,wind,clock.getUTCHours(),hud.panel.open||document.hidden||replaying&&!replay.playing);
  const timed=flight.config?rates.values.timer??0:0;
  if(timed)voice.load();
  flightTimer.update(timed,flight.motor,{running:active&&!deck.home,hidden:deck.home||replaying},el('radio'));
  renderer.toneMappingExposure=.92*Number(el('brightness').value)/100;
  if(setup&&aircraft.userData.loaded)drawServoView();
  if(setup){surfaceSetup.update(shown);ratePanel.update(shown,shown.controlAngles,(switches.trial??switches).highRate);}
  if(deck.home){el('binocular').hidden=true;showroom.render(scene,LEVELS[qualityName].map&&el('dof').checked);}
  else {
    if(showroom.target)showroom.release();
    multi.label(innerWidth,innerHeight);
    renderer.render(scene,camera);
    farMesh.end();
    if(watching){spectator.render();el('binocular').hidden=true;}
    else binocular.render(views,shown,!hud.panel.open);
  }
  farMesh.end();
  if(deck.home&&el('load').hidden)warmUp.run(drawAllShadows);
  deck.capture(canvas);
  stats.previewBlur=!!showroom.target;
  stats.wind=wind;
  if(!el('load').hidden){
    const loaded=aircraft.userData.loaded||aircraft.userData.failed;
    // Distant terrain may still pop in later. The aircraft may not: on a slow
    // line keep the loading screen up instead of showing its rough stand-in.
    const waited=ms-started;
    if(loaded&&(reliefReady||waited>9000))warmUp.run(drawAllShadows);
    if(loaded&&(reliefReady||waited>9000)&&(warmUp.ready||waited>40000)||waited>45000){
      binocular.collect(views.station);
      stage(100,'준비 완료');
      loading.finish();
      multi.start();
      el('briefing').hidden=false;
      resizePending=true;
      account?.welcome();
    }else stage(finalStage(loaded?1:aircraft.userData.progress,reliefReady),loaded?'원거리 지형 준비 중':entry.display_name+' 불러오는 중');
  }
  if(frames%4===0 || el('load').hidden===false){
    forward.set(0,0,-1).applyQuaternion(shown.quaternion);
    const heading=(THREE.MathUtils.radToDeg(Math.atan2(forward.x,-forward.z))+360)%360;
    Object.assign(stats,{quality:qualityName,qualityLabel:(automatic?'자동 · ':'')+LEVELS[qualityName].label,calls:renderer.info.render.calls,triangles:renderer.info.render.triangles,
      textures:renderer.info.memory.textures,altitude:shown.position.y,airspeed:shown.airspeed,grounded:shown.grounded,
      throttle:shownCmd.throttle,crashed:shown.crashReason,heading,mode:views.mode});
    stats.unlimited=!replaying&&!!flight.config&&!rates.values.timer;
    hud.show(shown,shownCmd,heading,wind,clock.toISOString().slice(11,16)+' KST',stats);
    if(flight.config)hud.showAircraft(shown,replaying?replay.command:switches,stats.unlimited);
  }
}
// Independent fixed-clock simulation scheduler; rAF only presents the latest
// state. Same main thread as the terrain raycaster (not a Web Worker). Bound
// catch-up after browser stalls or background suspension.
const physicsWind={};
function physicsTick(){
  const now=performance.now(),delta=Math.min(.25,(now-physicsPrevious)/1000);
  physicsPrevious=now;
  multi.report(now,flight,{home:deck.home,stopped:hud.stopped||document.hidden});
  if(hud.stopped||flight.crashed||document.hidden){accumulator=0;track.clear();return;}
  accumulator+=Math.max(0,delta);
  let steps=0;
  // Sample continuous axes/sticks once per timer dispatch, not once per render.
  cmd=switches.read(tx.read(delta));
  if(!tx.device&&!tx.touch)cmd=keyRudder.update(cmd,flight,delta);
  while(accumulator+1e-10>=FLIGHT_STEP&&steps<60){
    windControl.apply(physicsWind,FLIGHT_STEP);
    updateMastWind(physicsWind,windControl.cycle.time,FLIGHT_STEP);
    accumulator-=FLIGHT_STEP;
    const time=now/1000-accumulator;
    if(!track.count)track.record(time-FLIGHT_STEP,flight);
    const exact=recorder.input(cmd,physicsWind);
    flight.step(FLIGHT_STEP,exact.command,exact.wind);
    track.record(time,flight);
    deck.log.update(flight,FLIGHT_STEP);
    if(!flight.crashed&&Math.hypot(flight.position.x,flight.position.z)>flyRadius)flight.crash('boundary');
    recorder.after(flight);
    progress+=FLIGHT_STEP;steps++;
  }
  if(flight.crashed){cmd={throttle:0};track.clear();}
}
setInterval(physicsTick,1000*FLIGHT_STEP);
renderer.setAnimationLoop(frame);
