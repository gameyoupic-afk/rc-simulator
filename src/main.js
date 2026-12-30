import * as THREE from 'three';
import {AdaptiveResolution} from './core/AdaptiveResolution.js';
import { createRunway, SAGOT_AIRFIELD } from './airfields/SagotRiAirfield.js';
import { world } from './airfields/SagotRiLayout.js';
import { createSagotRiEnvironment, updateSagotVegetationWind, SAGOT_MAP_CALIBRATION } from './airfields/SagotRiEnvironment.js';
import { SAGOT_ZONE_DATA } from './airfields/SagotRiZoneData.js';
import { AirfieldSurfaceQuery } from './airfields/AirfieldSurfaceQuery.js';
import { DynamicEnvironment } from './environment/DynamicEnvironment.js';
import { Landscape, addRelief } from './environment/Landscape.js';
import { FlightDynamics, FLIGHT_STEP } from './core/FlightDynamics.js';
import { Breakup } from './aircraft/Breakup.js';
import { createAngel } from './aircraft/Angel.js';
import { Transmitter } from './input/Transmitter.js';
import { Views } from './Views.js';
import { Hud } from './Hud.js';
import { PropAudio } from './PropAudio.js';

import {Showroom} from './Showroom.js';
import {WindControl} from './environment/WindControl.js';

const el=id=>document.getElementById(id);
function stage(value,label){
  el('ready').value=value;
  el('percent').textContent=value+'%';
  el('stage').textContent=label;
}
stage(15,'그래픽 준비 중');
const scene=new THREE.Scene();
const camera=new THREE.PerspectiveCamera(42,innerWidth/innerHeight,.05,14000);
const canvas=document.createElement('canvas');
if(!canvas.getContext('webgl2',{antialias:true,powerPreference:'high-performance'})){
  el('load').textContent='WebGL 2가 필요합니다. 브라우저의 그래픽 가속 설정을 확인해 주세요.';
  throw Error('WebGL 2 unavailable');
}
const renderer=new THREE.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance',logarithmicDepthBuffer:true});
renderer.shadowMap.type=THREE.PCFSoftShadowMap;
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
stage(30,'사곶리 지형 구성 중');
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
  location.assign(next);
};
const root=survey?.root??createSagotRiEnvironment(scene);
const runwayGroup=createRunway(scene,!!survey);
if(survey){
  const slab=runwayGroup.getObjectByName('Runway asphalt and painted lines');
  import('./airfields/RunwayScan.js').then(({loadRunwayScan})=>loadRunwayScan(slab.material,lineup.u))
    .catch(error=>console.warn('Runway textures unavailable',error));
}
const sock=runwayGroup.userData.windsock;
const surfaceQuery=new AirfieldSurfaceQuery(scene);
const landscape=new Landscape(scene,root,renderer,sun);
let reliefReady=false;
stage(60,'원거리 지형과 기체 불러오는 중');
addRelief(scene,survey?root.userData.material:root.getObjectByName('800m radius base terrain').material,survey?.grid).catch(e=>console.warn('원거리 지형 로딩 실패',e)).finally(()=>{reliefReady=true;});

const breakup=new Breakup(scene,surfaceQuery);
const aircraft=createAngel();
scene.add(aircraft);
const flight=new FlightDynamics(surfaceQuery);
// Sub-centimetre contact darkening is below the directional shadow texel size.
const footprint=new THREE.Mesh(new THREE.PlaneGeometry(1.5,1.7),new THREE.ShaderMaterial({
  uniforms:{strength:{value:0}},transparent:true,depthWrite:false,
  vertexShader:`
    varying vec2 plane;
    #include <common>
    #include <logdepthbuf_pars_vertex>
    void main(){
      plane=(uv-.5)*vec2(1.5,1.7);
      gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      #include <logdepthbuf_vertex>
    }`,
  fragmentShader:`
    uniform float strength;
    varying vec2 plane;
    #include <logdepthbuf_pars_fragment>
    void main(){
      #include <logdepthbuf_fragment>
      vec2 gear=(vec2(abs(plane.x),plane.y)-vec2(.137,.127))*vec2(38.,21.);
      vec2 tail=(plane-vec2(0.,-.644))*vec2(66.,40.);
      vec2 fuselage=plane*vec2(5.4,2.8);
      float shadow=.8*exp(-dot(gear,gear))+.58*exp(-dot(tail,tail))+.25*exp(-dot(fuselage,fuselage));
      gl_FragColor=vec4(.015,.019,.028,strength*shadow);
    }`
}));
footprint.rotation.order='YXZ';
footprint.rotation.x=-Math.PI/2;
scene.add(footprint);
const tx=new Transmitter(el('tx'));
const views=new Views(camera,renderer.domElement,flight);
if(survey)views.station.y-=.13;
const [rx,rz]=world(1,0);
const audio=new PropAudio(views.station,{x:rx,z:rz});
const stats={fps:0};
window.airfieldSurfaceQuery=surfaceQuery;
window.sagotAirfield={survey,scene,camera,breakup,runwayGroup,surfaceQuery,mapCalibration:survey?.calibration??SAGOT_MAP_CALIBRATION,zones:survey?.zoneData??SAGOT_ZONE_DATA,flight,aircraft,views,stats,audio};

let accumulator=0,cmd={throttle:0},previous,frames=0,elapsed=0,progress=0;
function reset(){
  windControl.cycle.reset();
  breakup.reset();
  audio.reset();
  tx.reset();
  cmd={throttle:0};
  accumulator=0;
  const ground=surfaceQuery.sample(startX,startZ);
  flight.reset(new THREE.Vector3(startX,ground.height,startZ),runway.headingDeg);
  views.set(views.mode);
}
reset();
const resolution=new AdaptiveResolution();
let sampling=false;
let density,maxDensity,qualityName,resizePending=true;
function applySize(){
  resizePending=false;
  camera.aspect=innerWidth/innerHeight;
  camera.updateProjectionMatrix();
  renderer.setDrawingBufferSize(innerWidth,innerHeight,density);
  stats.pixels=renderer.domElement.width+'×'+renderer.domElement.height;
}
function quality(name){
  qualityName=name;
  const [ratio,mapSize,vegetation]={Ultra:[2,4096,1],High:[1.5,2048,1],Medium:[1,1024,.65],Low:[.8,0,.38]}[name];
  density=maxDensity=Math.min(devicePixelRatio,ratio);
  resolution.reset();
  elapsed=frames=0;
  renderer.shadowMap.enabled=sun.castShadow=!!mapSize;
  sun.shadow.map?.dispose();
  sun.shadow.map=null;
  sun.shadow.mapSize.set(mapSize,mapSize);
  root.traverse(o=>{
    if(o.userData.fineVerge)o.userData.enabled=name!=='Low';
    if(o.material?.name==='reeds'&&o.isInstancedMesh) o.count=Math.ceil(o.instanceMatrix.count*vegetation);
  });
  resizePending=true;
}
quality('High');
addEventListener('resize',()=>{resizePending=true;});
const hud=new Hud({views,tx,audio,reset,quality});
window.sagotAirfield.radio=hud.radio;
const deck=hud.deck;
const showroom=new Showroom(renderer,el('orbit-pad'));
if(!showroom.samples){
  el('dof').disabled=true;
  el('lens-note').textContent='현재 그래픽 환경에서는 배경 흐림을 지원하지 않습니다.';
}
const started=performance.now();
let lastPreview='',lastPreviewTime=0;
const forward=new THREE.Vector3();
const modes={clear:[-.095,3700],cloudy:[.13,2550],mist:[.04,950]};
const now=new Date();
const flyRadius=SAGOT_AIRFIELD.site.radiusM;
const clock=new Date();
function frame(ms){
  const adaptive=el('adaptive').checked;
  if(!adaptive&&density!==maxDensity){density=maxDensity;resizePending=true;}
  if(deck.home&&el('load').hidden&&!resizePending){
    // No flight dynamics in the hangar. Redraw immediately for input and
    // camera moves, but avoid running the full-screen pass on idle frames.
    const key=[showroom.yaw,showroom.pitch,stats.pixels,qualityName,aircraft.userData.loaded,reliefReady,
      ...['brightness','time','weather','wind-speed'].map(id=>el(id).value),el('dof').checked,
      windControl.from,windControl.pattern,hud.panel.open].join('/');
    if(!deck.snapshot&&key===lastPreview&&ms-lastPreviewTime<240)return;
    lastPreviewTime=ms;
    lastPreview=key;
  }else lastPreview='';
  const realDt=(ms-(previous??ms))/1000;
  // Never feed time spent in the preparation menu to the flight integrator.
  const dt=Math.min(.1,stats.home&&!deck.home?0:realDt);
  if(stats.home!==deck.home){elapsed=frames=0;}
  stats.home=deck.home;
  previous=ms;
  const active=!hud.stopped&&!flight.crashed;
  if(active) progress+=dt;
  const eligible=active&&!deck.home&&adaptive&&progress>3&&!document.hidden&&realDt<.5;
  if(eligible!==sampling){
    sampling=eligible;
    resolution.reset();
    elapsed=frames=0;
  }
  frames++;elapsed+=realDt;
  if(elapsed>=1){
    stats.fps=Math.round(frames/elapsed);
    if(eligible){
      const next=resolution.sample(frames/elapsed,elapsed,density,maxDensity);
      if(next!==density){density=next;resizePending=true;}
    }
    frames=elapsed=0;
  }
  // Flush all size changes before the camera and drawing passes of this frame.
  if(resizePending)applySize();
  const hours=el('time').value;
  // DynamicEnvironment expects wall time at the Korean standard meridian.
  clock.setTime(hours==='live'?Date.now()+9*3600000:now.getTime()+9*3600000);
  if(hours!=='live')clock.setUTCHours(+hours,0,0,progress*1000);
  const wind=windControl.apply(environment.update(clock));
  const [cloud,visibility]=modes[el('weather').value];
  if(active){
    cmd=tx.read(dt);
    accumulator+=dt;
    while(accumulator>=FLIGHT_STEP){
      windControl.apply(wind,FLIGHT_STEP);
      flight.step(FLIGHT_STEP,cmd,wind);
      deck.log.update(flight,FLIGHT_STEP);
      if(!flight.crashed&&Math.hypot(flight.position.x,flight.position.z)>flyRadius)flight.crash('boundary');
      accumulator-=FLIGHT_STEP;
    }
  }
  if(flight.crashed)cmd={throttle:0};
  hud.radio.update(cmd);
  aircraft.position.copy(flight.position);
  aircraft.quaternion.copy(flight.quaternion);
  // Model has a high tailwheel in its scan pose. Settle it about the measured
  // main-wheel line for the ground display. No change to the flight attitude.
  const sag=.086*(1-THREE.MathUtils.smoothstep(flight.agl,.17,.6));
  aircraft.rotateX(sag);
  aircraft.position.y-=sag*.15;
  aircraft.visible=deck.home||views.mode!==3;
  footprint.visible=flight.surface?.surface==='runway'&&flight.agl<.48;
  if(footprint.visible){
    footprint.position.copy(flight.position);
    footprint.position.y=flight.surface.height+.0015;
    forward.set(0,0,-1).applyQuaternion(flight.quaternion);
    footprint.rotation.y=Math.atan2(-forward.x,-forward.z);
    footprint.material.uniforms.strength.value=1-THREE.MathUtils.smoothstep(flight.agl,.17,.48);
  }
  aircraft.userData.update?.(active?dt:0,flight.rpm,flight.servos);
  if(flight.impact){
    if(!breakup.active)breakup.start(aircraft,flight.impact);
    breakup.update(hud.stopped?0:dt);
    aircraft.visible=footprint.visible=false;
  }
  if(!deck.home)views.update(hud.stopped&&breakup.active?0:dt,breakup);
  sock.userData.update(windControl.cycle.time,wind,hud.stopped?0:dt);
  updateSagotVegetationWind(windControl.cycle.time,wind);
  if(!deck.home)hud.showWind(wind);
  const lens=deck.home?showroom.frame(flight.position):camera;
  const free=!deck.home&&views.mode===4;
  const nearGround=1-THREE.MathUtils.smoothstep(flight.position.y,1,12);
  const orbitSpan=free?THREE.MathUtils.clamp(lens.position.distanceTo(views.orbit.target)*.85,18,460):0;
  landscape.shadowRadius=deck.home?9:free?orbitSpan:views.mode===1?24:10+12*nearGround;
  landscape.update(lens,free?views.orbit.target:flight.position,wind,hud.panel.open?0:dt,cloud,visibility);
  audio.update(flight,wind,clock.getUTCHours(),hud.panel.open||document.hidden);
  renderer.toneMappingExposure=.92*Number(el('brightness').value)/100;
  if(deck.home)showroom.render(scene,qualityName!=='Low'&&el('dof').checked);
  else {
    if(showroom.target)showroom.release();
    renderer.render(scene,camera);
  }
  deck.capture(canvas);
  stats.previewBlur=!!showroom.target;
  stats.wind=wind;
  if(!el('load').hidden){
    const loaded=aircraft.userData.loaded||aircraft.userData.failed;
    if((loaded&&reliefReady)||ms-started>9000){
      stage(100,'준비 완료');
      el('load').hidden=true;
      el('briefing').hidden=false;
    }else if(loaded||reliefReady)stage(85,loaded?'원거리 지형 준비 중':'ANGEL F3A 불러오는 중');
  }
  if(frames%4===0 || el('load').hidden===false){
    forward.set(0,0,-1).applyQuaternion(flight.quaternion);
    const heading=(THREE.MathUtils.radToDeg(Math.atan2(forward.x,-forward.z))+360)%360;
    Object.assign(stats,{quality:qualityName,calls:renderer.info.render.calls,triangles:renderer.info.render.triangles,
      textures:renderer.info.memory.textures,altitude:flight.position.y,airspeed:flight.airspeed,grounded:flight.grounded,
      throttle:cmd.throttle,crashed:flight.crashReason,heading,mode:views.mode});
    hud.show(flight,cmd,heading,wind,clock.toISOString().slice(11,16)+' KST',stats);
  }
}
renderer.setAnimationLoop(frame);
