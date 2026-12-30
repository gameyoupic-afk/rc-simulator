import * as THREE from 'three';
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

const el=id=>document.getElementById(id);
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
const environment=new DynamicEnvironment({...SAGOT_AIRFIELD.origin,sunLight:sun,hemisphereLight:hemisphere,scene,
  windFromDeg:runway.headingDeg+8});
el('runway-heading').textContent=String(runway.headingDeg).padStart(3,'0')+'°';
let survey=null;
if(new URLSearchParams(location.search).get('terrain')==='survey'){
  try{
    const {surveyField}=await import('./airfields/SurveyField.js');
    survey=await surveyField(scene);
  }catch(e){console.warn('정밀 지형 로딩 실패',e);}
}
el('terrain').value=survey?'survey':'classic';
el('terrain').onchange=()=>{
  const next=new URL(location.href);
  if(el('terrain').value==='survey')next.searchParams.set('terrain','survey');
  else next.searchParams.delete('terrain');
  location.assign(next);
};
const root=survey?.root??createSagotRiEnvironment(scene);
const runwayGroup=createRunway(scene,!!survey);
const sock=runwayGroup.userData.windsock;
const surfaceQuery=new AirfieldSurfaceQuery(scene);
const landscape=new Landscape(scene,root,renderer,sun);
addRelief(scene,survey?root.userData.material:root.getObjectByName('800m radius base terrain').material,survey?.grid).catch(e=>console.warn('원거리 지형 로딩 실패',e));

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
let density,maxDensity,minDensity,qualityName;
function resize(){
  camera.aspect=innerWidth/innerHeight;
  renderer.setPixelRatio(density);
  renderer.setSize(innerWidth,innerHeight);
  stats.pixels=renderer.domElement.width+'×'+renderer.domElement.height;
}
function quality(name){
  qualityName=name;
  const [ratio,mapSize,vegetation]={Ultra:[2,4096,1],High:[1.5,2048,1],Medium:[1,1024,.65],Low:[.8,0,.38]}[name];
  density=maxDensity=Math.min(devicePixelRatio,ratio);
  minDensity=maxDensity*.7;
  renderer.shadowMap.enabled=sun.castShadow=!!mapSize;
  sun.shadow.map?.dispose();
  sun.shadow.map=null;
  sun.shadow.mapSize.set(mapSize,mapSize);
  root.traverse(o=>{
    if(o.material?.name==='reeds'&&o.isInstancedMesh) o.count=Math.ceil(o.instanceMatrix.count*vegetation);
  });
  resize();
}
quality('High');
addEventListener('resize',resize);
const hud=new Hud({views,tx,audio,reset,quality});
const forward=new THREE.Vector3();
const modes={clear:[-.095,3700],cloudy:[.13,2550],mist:[.04,950]};
const now=new Date();
const flyRadius=SAGOT_AIRFIELD.site.radiusM;
const clock=new Date();
function frame(ms){
  const realDt=(ms-(previous??ms))/1000;
  const dt=Math.min(.1,realDt);
  previous=ms;
  const active=!hud.stopped&&!flight.crashed;
  if(active) progress+=dt;
  const hours=el('time').value;
  // DynamicEnvironment expects wall time at the Korean standard meridian.
  clock.setTime(hours==='live'?Date.now()+9*3600000:now.getTime()+9*3600000);
  if(hours!=='live')clock.setUTCHours(+hours,0,0,progress*1000);
  const wind=environment.update(clock);
  const scale=+el('breeze').value;
  wind.speedMps*=scale;
  wind.gustMps*=scale;
  const [cloud,visibility]=modes[el('weather').value];
  if(!el('adaptive').checked&&density!==maxDensity){density=maxDensity;resize();}
  if(active){
    cmd=tx.read(dt);
    accumulator+=dt;
    while(accumulator>=FLIGHT_STEP){
      flight.step(FLIGHT_STEP,cmd,wind);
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
  aircraft.visible=views.mode!==3;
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
  views.update(hud.stopped&&breakup.active?0:dt,breakup);
  sock.rotation.y=THREE.MathUtils.degToRad(-wind.directionDeg)-runwayGroup.rotation.y;
  sock.userData.update?.(progress,wind);
  updateSagotVegetationWind(progress,wind);
  landscape.shadowRadius=views.mode===4?460:views.mode===1?24:10;
  landscape.update(camera,views.mode===4?views.orbit.target:flight.position,wind,hud.stopped?0:dt,cloud,visibility);
  audio.update(flight,wind,clock.getUTCHours(),hud.stopped||document.hidden);
  renderer.render(scene,camera);
  frames++;elapsed+=realDt;
  if(elapsed>=1){
    stats.fps=Math.round(frames/elapsed);
    frames=elapsed=0;
    if(el('adaptive').checked&&progress>3){
      const next=THREE.MathUtils.clamp(density+(stats.fps<48?-.1:stats.fps>58 ? .035 : 0),minDensity,maxDensity);
      if(Math.abs(next-density)>.001){density=next;resize();}
    }
  }
  if(frames%4===0 || el('load').hidden===false){
    forward.set(0,0,-1).applyQuaternion(flight.quaternion);
    const heading=(THREE.MathUtils.radToDeg(Math.atan2(forward.x,-forward.z))+360)%360;
    Object.assign(stats,{quality:qualityName,calls:renderer.info.render.calls,triangles:renderer.info.render.triangles,
      textures:renderer.info.memory.textures,altitude:flight.position.y,airspeed:flight.airspeed,grounded:flight.grounded,
      throttle:cmd.throttle,crashed:flight.crashReason,heading,mode:views.mode});
    hud.show(flight,cmd,heading,wind,clock.toISOString().slice(11,16)+' KST',stats);
    el('load').hidden=true;
  }
}
renderer.setAnimationLoop(frame);
