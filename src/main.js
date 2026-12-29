import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { createRunway, SAGOT_AIRFIELD } from './airfields/SagotRiAirfield.js';
import { DynamicEnvironment } from './environment/DynamicEnvironment.js';

const host = document.querySelector('#viewport');
const status = document.querySelector('#status');
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x9fb5c3);
scene.fog = new THREE.Fog(0x9fb5c3, 450, 1800);

const camera = new THREE.PerspectiveCamera(48, innerWidth / innerHeight, 0.1, 5000);
camera.position.set(300, 210, 330);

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
sun.shadow.camera.left = -260;
sun.shadow.camera.right = 260;
sun.shadow.camera.top = 260;
sun.shadow.camera.bottom = -260;
scene.add(sun);
const environment = new DynamicEnvironment({ latitude: SAGOT_AIRFIELD.origin.latitude, longitude: SAGOT_AIRFIELD.origin.longitude, sunLight: sun, hemisphereLight: hemisphere, scene });

const terrain = new THREE.Mesh(
  new THREE.PlaneGeometry(1200, 1200),
  new THREE.MeshStandardMaterial({ color: 0x65745a, roughness: 1 })
);
terrain.rotation.x = -Math.PI / 2;
terrain.position.y = -0.08;
terrain.receiveShadow = true;
scene.add(terrain);

const runway = createRunway(scene);
const grid = new THREE.GridHelper(600, 60, 0x65717a, 0x89939a);
grid.position.y = -0.06;
grid.material.transparent = true;
grid.material.opacity = 0.18;
scene.add(grid);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.06;
controls.target.set(0, 0, 0);
controls.maxPolarAngle = Math.PI * 0.49;
controls.update();

const aircraftPath = new URL('../assets/aircraft/ANGEL-F3A-original.glb', import.meta.url);
status.textContent = '사곶리 활주로 지형 준비 완료 · 기체 모델 파일을 확인하고 있습니다…';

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
    status.textContent = `기체 모델 로드 완료 · ${size.x.toFixed(2)} × ${size.y.toFixed(2)} × ${size.z.toFixed(2)} GLB 단위`;
    window.aircraftInspection = { scene: aircraft, bounds: size, center };
  },
  undefined,
  (error) => {
    console.warn('Aircraft model is not yet in the repository.', error);
    status.textContent = '활주로 미리보기입니다 · ANGEL F3A 원본 모델 업로드 대기 중';
  }
);

document.querySelector('#airfield-name').textContent = SAGOT_AIRFIELD.name;
document.querySelector('#runway-data').textContent =
  `활주로 ${SAGOT_AIRFIELD.runway.lengthM}m × ${SAGOT_AIRFIELD.runway.widthM}m · 방향 ${SAGOT_AIRFIELD.runway.headingDeg}° / 227°`;

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

renderer.setAnimationLoop(() => {
  environment.update();
  controls.update();
  renderer.render(scene, camera);
});
