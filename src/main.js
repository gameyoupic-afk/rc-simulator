import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const host = document.querySelector('#viewport');
const status = document.querySelector('#status');
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x9eabb5);

const camera = new THREE.PerspectiveCamera(42, innerWidth / innerHeight, 0.01, 100000);
camera.position.set(8, 5, 10);

const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
host.appendChild(renderer.domElement);

scene.add(new THREE.HemisphereLight(0xe8f3ff, 0x59616a, 2.0));
const key = new THREE.DirectionalLight(0xffffff, 3.0);
key.position.set(8, 12, 7);
key.castShadow = true;
key.shadow.mapSize.set(2048, 2048);
scene.add(key);

const ground = new THREE.Mesh(
  new THREE.PlaneGeometry(200, 200),
  new THREE.MeshStandardMaterial({ color: 0x777d78, roughness: 1 })
);
ground.rotation.x = -Math.PI / 2;
ground.position.y = -0.02;
ground.receiveShadow = true;
scene.add(ground);

const grid = new THREE.GridHelper(20, 20, 0x65717a, 0x89939a);
grid.position.y = 0;
scene.add(grid);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.06;

const aircraftPath = new URL('../assets/aircraft/ANGEL-F3A-original.glb', import.meta.url);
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

    const maxDim = Math.max(size.x, size.y, size.z);
    camera.position.set(maxDim * 1.25, maxDim * 0.75, maxDim * 1.45);
    camera.near = Math.max(maxDim / 1000, 0.001);
    camera.far = maxDim * 100;
    camera.updateProjectionMatrix();
    controls.target.set(0, 0, 0);
    controls.update();
    status.textContent = `기체 모델 로드 완료 · 경계 크기 ${size.x.toFixed(2)} × ${size.y.toFixed(2)} × ${size.z.toFixed(2)} (GLB 단위)`;
    window.aircraftInspection = { scene: aircraft, bounds: size, center };
  },
  (event) => {
    if (event.total) status.textContent = `기체 모델 로딩 ${Math.round(event.loaded / event.total * 100)}%`;
  },
  (error) => {
    console.error(error);
    status.textContent = '기체 GLB 파일을 찾을 수 없습니다. assets/aircraft/ 경로에 모델을 추가해 주세요.';
  }
);

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

renderer.setAnimationLoop(() => {
  controls.update();
  renderer.render(scene, camera);
});