import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { createRunway, SAGOT_AIRFIELD } from './airfields/SagotRiAirfield.js';
import { createSagotRiEnvironment, updateSagotVegetationWind, SAGOT_MAP_CALIBRATION } from './airfields/SagotRiEnvironment.js';
import { SAGOT_ZONE_DATA } from './airfields/SagotRiZoneData.js';
import { AirfieldSurfaceQuery } from './airfields/AirfieldSurfaceQuery.js';
import { DynamicEnvironment } from './environment/DynamicEnvironment.js';

const host = document.querySelector('#viewport');
const status = document.querySelector('#status');
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x9fb5c3);
scene.fog = new THREE.Fog(0x9fb5c3, 850, 2200);

const camera = new THREE.PerspectiveCamera(48, innerWidth / innerHeight, 0.1, 5000);
camera.position.set(720, 760, 980);

const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
host.appendChild(renderer.domElement);

const hemisphere = new THREE.HemisphereLight(0xe8f3ff, 0x59616a, 1.8);
scene.add(hemisphere);
const sun = new THREE.DirectionalLight(0xfff0d5, 2.5);
sun.position.set(260, 340, 120);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.left = -850;
sun.shadow.camera.right = 850;
sun.shadow.camera.top = 850;
sun.shadow.camera.bottom = -850;
sun.shadow.bias = -0.00015;
scene.add(sun);

const environment = new DynamicEnvironment({
  latitude: SAGOT_AIRFIELD.origin.latitude,
  longitude: SAGOT_AIRFIELD.origin.longitude,
  sunLight: sun,
  hemisphereLight: hemisphere,
  scene
});

// The airfield is assembled from independent terrain, water, road, land-use,
// vegetation and building layers so each can be replaced with measured GIS data.
createSagotRiEnvironment(scene);
const runwayGroup = createRunway(scene);
const surfaceQuery = new AirfieldSurfaceQuery(scene);
window.airfieldSurfaceQuery = surfaceQuery;
window.sagotAirfield = { scene, runwayGroup, surfaceQuery, mapCalibration: SAGOT_MAP_CALIBRATION, zones: SAGOT_ZONE_DATA };

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.055;
controls.target.set(0, 0, 0);
controls.maxPolarAngle = Math.PI * 0.49;
controls.minDistance = 35;
controls.maxDistance = 1900;
controls.update();

const aircraftPath = new URL('../assets/aircraft/ANGEL-F3A-original.glb', import.meta.url);
status.textContent = '사곶리 비행장 지형 레이어 로드 완료 · ANGEL F3A 모델을 확인하고 있습니다…';

new GLTFLoader().load(
  aircraftPath.href,
  (gltf) => {
    const aircraft = gltf.scene;
    aircraft.updateMatrixWorld(true);
    const bounds = new THREE.Box3().setFromObject(aircraft);
    const size = bounds.getSize(new THREE.Vector3());
    const center = bounds.getCenter(new THREE.Vector3());
    aircraft.position.sub(center);
    aircraft.traverse((obj) => {
      if (obj.isMesh) {
        obj.castShadow = true;
        obj.receiveShadow = true;
        if (obj.material) {
          obj.material.side = THREE.DoubleSide;
          obj.material.needsUpdate = true;
        }
      }
    });
    scene.add(aircraft);
    status.textContent = `기체 모델 로드 완료 · GLB 원본 크기 ${size.x.toFixed(2)} × ${size.y.toFixed(2)} × ${size.z.toFixed(2)}`;
    window.aircraftInspection = { scene: aircraft, bounds: size, center };
  },
  undefined,
  (error) => {
    console.warn('Aircraft model is not yet in the repository.', error);
    status.textContent = '사곶리 비행장 환경 프리뷰 · ANGEL F3A 원본 모델 파일 확인 필요';
  }
);

document.querySelector('#airfield-name').textContent = SAGOT_AIRFIELD.name;
document.querySelector('#runway-data').textContent =
  `활주로 ${SAGOT_AIRFIELD.runway.lengthM}m × ${SAGOT_AIRFIELD.runway.asphaltWidthM}m · 방향 047° / 227° · 제작 반경 800m`;

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

renderer.setAnimationLoop(() => {
  const wind = environment.update();
  updateSagotVegetationWind(performance.now() / 1000, wind);
  if (runwayGroup.userData.windsock) {
    runwayGroup.userData.windsock.rotation.y = THREE.MathUtils.degToRad(wind.directionDeg - 133);
  }
  controls.update();
  renderer.render(scene, camera);
});
