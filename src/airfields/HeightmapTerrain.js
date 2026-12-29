import * as THREE from 'three';

/**
 * Build a render/collision terrain mesh from a row-major height grid.
 * Grid values are elevations in metres relative to the supplied local datum.
 *
 * Expected input:
 * {
 *   width: integer, height: integer,
 *   spacingX: metres, spacingZ: metres,
 *   originX: local east coordinate of grid's north-west corner,
 *   originZ: local north coordinate of grid's north-west corner,
 *   values: number[] // row-major, north to south; null/NaN means no data
 * }
 *
 * This intentionally accepts already-decoded numeric grids. GeoTIFF decoding,
 * CRS conversion and vertical-datum conversion belong in the import pipeline.
 */
export function createHeightmapTerrain(scene, grid, options = {}) {
  const {
    material = new THREE.MeshStandardMaterial({ color: 0x71815a, roughness: 1 }),
    surface = 'terrain',
    verticalScale = 1,
    yOffset = 0
  } = options;
  const { width, height, spacingX, spacingZ, originX, originZ, values } = grid;

  if (!Number.isInteger(width) || !Number.isInteger(height) ||
      width < 2 || height < 2 || !Array.isArray(values) ||
      values.length !== width * height) {
    throw new Error('Invalid height grid dimensions or values array.');
  }

  const positions = new Float32Array(width * height * 3);
  const valid = new Uint8Array(width * height);
  for (let row = 0; row < height; row++) {
    for (let col = 0; col < width; col++) {
      const index = row * width + col;
      const raw = values[index];
      const isValid = Number.isFinite(raw);
      valid[index] = isValid ? 1 : 0;
      positions[index * 3] = originX + col * spacingX;
      positions[index * 3 + 1] = isValid ? yOffset + raw * verticalScale : yOffset;
      positions[index * 3 + 2] = -(originZ - row * spacingZ);
    }
  }

  const indices = [];
  for (let row = 0; row < height - 1; row++) {
    for (let col = 0; col < width - 1; col++) {
      const a = row * width + col;
      const b = a + 1;
      const c = a + width;
      const d = c + 1;
      if (valid[a] && valid[b] && valid[c]) indices.push(a, c, b);
      if (valid[b] && valid[c] && valid[d]) indices.push(b, c, d);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();

  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'Imported DEM heightmap terrain';
  mesh.userData.airfieldSurface = surface;
  mesh.receiveShadow = true;
  mesh.castShadow = false;
  scene.add(mesh);
  return mesh;
}
