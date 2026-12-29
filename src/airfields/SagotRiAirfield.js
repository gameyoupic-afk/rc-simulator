import * as THREE from 'three';

// Verified survey values for the Sagot-ri RC airfield.
// Local frame: X=east, Y=up, Z=south. Runway axis is 047°/227°.
export const SAGOT_AIRFIELD = Object.freeze({
  id: "sagot-ri-rc-airfield",
  name: "Sagot-ri RC Airfield",
  origin: { latitude: 37.151573, longitude: 126.742989 },
  runway: { lengthM: 341.5, widthM: 14, headingDeg: 47, surface: "asphalt" }
});

export function createRunway(scene) {
  const { lengthM, widthM, headingDeg } = SAGOT_AIRFIELD.runway;
  const group = new THREE.Group();
  group.name = "Sagot-ri surveyed runway";
  group.rotation.y = THREE.MathUtils.degToRad(180 - headingDeg);

  const asphalt = new THREE.Mesh(
    new THREE.BoxGeometry(widthM, 0.12, lengthM),
    new THREE.MeshStandardMaterial({ color: 0x34383a, roughness: 0.94 })
  );
  asphalt.position.y = 0.02;
  asphalt.receiveShadow = true;
  group.add(asphalt);

  const centerPaint = new THREE.MeshStandardMaterial({ color: 0xe2bd35, roughness: 0.8 });
  for (const x of [-0.13, 0.13]) {
    const centerLine = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.015, lengthM - 18), centerPaint);
    centerLine.position.set(x, 0.09, 0);
    group.add(centerLine);
  }

  const edgeMaterial = new THREE.MeshStandardMaterial({ color: 0xe8e8df, roughness: 0.8 });
  for (const x of [-widthM / 2 + 0.45, widthM / 2 - 0.45]) {
    const edge = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.015, lengthM - 2), edgeMaterial);
    edge.position.set(x, 0.095, 0);
    group.add(edge);
  }

  // Other threshold / taxi markings are intentionally omitted until exact site references are digitized.

  group.traverse((o) => { if (o.isMesh) o.receiveShadow = true; });
  scene.add(group);
  return group;
}
