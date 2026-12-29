import * as THREE from 'three';

// Surveyed runway geometry. Coordinate convention: Three.js X=east, Y=up, Z=south.
// The local +Z runway axis is rotated to the surveyed 047-degree heading.
export const SAGOT_AIRFIELD = Object.freeze({
  id: 'sagot-ri-rc-airfield',
  name: 'Sagot-ri RC Airfield',
  origin: { latitude: 37.151573, longitude: 126.742989 },
  runway: { lengthM: 341.5, asphaltWidthM: 14, shoulderWidthM: 3, headingDeg: 47, surface: 'asphalt' },
  site: { radiusM: 800, approximateElevationM: 3 }
});

const asphaltMaterial = new THREE.MeshStandardMaterial({ color: 0x35393a, roughness: 0.94 });
const shoulderMaterial = new THREE.MeshStandardMaterial({ color: 0x77766b, roughness: 1 });
const yellowMaterial = new THREE.MeshStandardMaterial({ color: 0xe0bd36, roughness: 0.82 });
const whiteMaterial = new THREE.MeshStandardMaterial({ color: 0xe7e6dc, roughness: 0.82 });

export function createRunway(scene) {
  const { lengthM, asphaltWidthM, shoulderWidthM, headingDeg } = SAGOT_AIRFIELD.runway;
  const group = new THREE.Group();
  group.name = 'Sagot-ri surveyed runway and shoulders';
  group.rotation.y = THREE.MathUtils.degToRad(180 - headingDeg);

  // Asphalt is exactly 14m wide; the approximately 3m shoulders on either side
  // bring the visible raised road formation to roughly 20m overall.
  const formationWidth = asphaltWidthM + shoulderWidthM * 2;
  const shoulders = new THREE.Mesh(
    new THREE.BoxGeometry(formationWidth, 0.16, lengthM + 42),
    shoulderMaterial
  );
  shoulders.position.set(0, -0.015, -21);
  shoulders.userData.airfieldSurface = 'rough';
  shoulders.receiveShadow = true;
  group.add(shoulders);

  const asphalt = new THREE.Mesh(
    new THREE.BoxGeometry(asphaltWidthM, 0.12, lengthM),
    asphaltMaterial
  );
  asphalt.position.y = 0.075;
  asphalt.userData.airfieldSurface = 'runway';
  asphalt.receiveShadow = true;
  group.add(asphalt);

  // Double yellow center marking visible in the supplied field photographs.
  for (const x of [-0.13, 0.13]) {
    const line = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.018, lengthM - 2), yellowMaterial);
    line.position.set(x, 0.145, 0);
    group.add(line);
  }

  // Broken white lane dividers: 3m painted segments with 5.4m gaps.
  const dashLength = 3, dashGap = 5.4;
  for (const x of [-3.5, 3.5]) {
    for (let z = -lengthM / 2 + dashLength / 2; z <= lengthM / 2 - dashLength / 2; z += dashLength + dashGap) {
      const dash = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.018, dashLength), whiteMaterial);
      dash.position.set(x, 0.145, z);
      group.add(dash);
    }
  }
  // Solid white edge lines, visible in the field photographs.
  for (const x of [-asphaltWidthM / 2 + 0.18, asphaltWidthM / 2 - 0.18]) {
    const edge = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.018, lengthM - 1), whiteMaterial);
    edge.position.set(x, 0.145, 0);
    group.add(edge);
  }

  // The south-west approach road crosses the runway near its end.
  const crossRoad = new THREE.Mesh(
    new THREE.BoxGeometry(92, 0.13, 9),
    asphaltMaterial
  );
  crossRoad.position.set(0, 0.08, -(lengthM / 2 + 21));
  crossRoad.rotation.y = THREE.MathUtils.degToRad(88.2);
  crossRoad.receiveShadow = true;
  group.add(crossRoad);

  // A simple transverse stop bar at the south-west threshold; no unverified
  // taxiway or runway-number markings are added.
  const stopBar = new THREE.Mesh(new THREE.BoxGeometry(asphaltWidthM, 0.018, 0.22), whiteMaterial);
  stopBar.position.set(0, 0.15, -lengthM / 2 + 1.5);
  group.add(stopBar);


  // The red windsock is visible in the supplied site photographs. Its support
  // position is approximate; the sock will be linked to the live wind vector later.
  const windsock = new THREE.Group();
  windsock.name = 'observed red windsock (approximate position)';
  windsock.userData.isWindsock = true;
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.06, 5.2, 8), whiteMaterial);
  pole.position.y = 2.6;
  windsock.add(pole);
  const red = new THREE.MeshStandardMaterial({ color: 0xc83b32, roughness: 0.85, side: THREE.DoubleSide });
  const sock = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.055, 1.65, 10, 1, true), red);
  sock.rotation.x = Math.PI / 2;
  sock.position.set(0, 4.7, 0.8);
  windsock.add(sock);
  windsock.position.set(-9.5, 0, 22);
  group.add(windsock);
  group.userData.windsock = windsock;

  group.traverse(o => { if (o.isMesh) o.receiveShadow = true; });
  scene.add(group);
  return group;
}
