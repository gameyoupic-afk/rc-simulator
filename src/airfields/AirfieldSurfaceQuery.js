import * as THREE from 'three';

/**
 * Queries the visible ground surface beneath a point.
 * This is a first collision/ground-contact layer, not a complete rigid-body solver.
 * Surfaces opt in by setting mesh.userData.airfieldSurface.
 */
export class AirfieldSurfaceQuery {
  constructor(scene) {
    this.scene = scene;
    this.raycaster = new THREE.Raycaster();
    this.down = new THREE.Vector3(0, -1, 0);
    this.surfaces = [];
    this.refresh();
  }

  refresh() {
    this.surfaces.length = 0;
    this.scene.updateMatrixWorld(true);
    this.scene.traverse((object) => {
      if (object.isMesh && object.userData.airfieldSurface) this.surfaces.push(object);
    });
  }

  sample(x, z, startHeight = 250, maxDepth = 600) {
    this.raycaster.set(new THREE.Vector3(x, startHeight, z), this.down);
    this.raycaster.far = maxDepth;
    const hits = this.raycaster.intersectObjects(this.surfaces, false);
    if (!hits.length) return { hit: false, surface: 'unknown', height: null, point: null };

    const hit = hits[0];
    return {
      hit: true,
      surface: hit.object.userData.airfieldSurface,
      height: hit.point.y,
      point: hit.point.clone(),
      normal: hit.face
        ? hit.face.normal.clone().transformDirection(hit.object.matrixWorld)
        : new THREE.Vector3(0, 1, 0),
      object: hit.object
    };
  }

  isWater(x, z, startHeight = 250) {
    const sample = this.sample(x, z, startHeight);
    return sample.hit && sample.surface === 'water';
  }
}
