# Airfield surface query

`AirfieldSurfaceQuery` is the first ground-contact interface for the Sagot-ri scene.

```js
import { AirfieldSurfaceQuery } from './airfields/AirfieldSurfaceQuery.js';

const surfaceQuery = new AirfieldSurfaceQuery(scene);
const sample = surfaceQuery.sample(worldX, worldZ, 250);

if (sample.hit) {
  console.log(sample.surface, sample.height, sample.normal);
}
```

## Surface classes

- `runway`: surveyed asphalt runway.
- `rough`: runway shoulder / rough formation.
- `road`: road ribbons.
- `concrete`: concrete embankment or bridge approach.
- `grass`: base grass terrain.
- `ground`: interpreted field / soil patches.
- `wetland`: mapped wetland polygons.
- `water`: river, ditch and pond surfaces.

## Limitations

This is a vertical ray query against tagged render meshes. It does not yet model:
- wheel suspension, tire deformation or braking friction
- aircraft body collision or swept-volume collision
- sloped terrain normals from a surveyed DEM
- river depth, buoyancy or water entry
- moving reeds/trees or surface deformation

When authoritative terrain/GIS geometry is added, the query can be switched to dedicated simplified collision meshes without changing its public `sample()` interface.
