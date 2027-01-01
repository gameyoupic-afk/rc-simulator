# Airfield surface query

Construct a query after assembling the static scene. Call `refresh()` after
adding, moving or replacing a tagged mesh or its parent.

```js
import { AirfieldSurfaceQuery } from './airfields/AirfieldSurfaceQuery.js';

const query = new AirfieldSurfaceQuery(scene);
const hit = query.sample(worldX, worldZ, 250, 600);
if (hit.hit) console.log(hit.surface, hit.height, hit.normal, hit.object.name);
```

The query finds the highest participating surface within a downward interval.
`startHeight` and `maxDepth` are in metres. The defaults are 250 and 600.
A miss returns `hit: false`, `surface: 'unknown'`, and null height and point.
`isWater(x,z,startHeight)` checks the top hit. To inspect the water below the
Namyang deck centre, use a start height of 0.5 m relative to the scene datum.

| Class | Examples |
|---|---|
| runway | Asphalt, including all procedural paint |
| rough | Runway shoulders |
| concrete | Concrete edging and embankment |
| road | Crossing road, arterial asphalt, village roads and bridge ramps |
| bridge | Deck and wearing surface |
| grass | Base terrain and zone 17 hill |
| ground | Soil, fields, sandbars and pond island |
| wetland | Wet banks and marsh margins |
| water | Main river, ditches, ponds and tanks |
| obstacle | Guardrails, bridge supports, windsock pole, structures and trees |

Meshes opt in through `userData.airfieldSurface`. Static world bounds and
coarse collision envelopes are indexed in 24 m cells. A ray tests candidate
meshes and returns a world-space normal. Instanced structures and vegetation
can supply `userData.collisionBoxes`, arrays of local [x,z,width,depth,top].
Each approximates a solid obstacle with a horizontal top and ignores moving
leaves, individual windows and open spaces below tree crowns.

The flight model handles contact response. A downward query cannot resolve
swept wing collisions, lateral impacts, buoyancy or motion through openings
below the highest surface. An aircraft beneath a bridge needs a start height
below the deck. Default top-down samples treat the bridge as the ground.

Meshes with `userData.kerb` are raised edging blocks. `sample` reports their top,
while `sampleGround` leaves them out. `kerbContact(centre, previousCentre, radius)`
tests a sphere against the blocks in the runway frame and returns the face normal,
overlap and contact point, so wheels, propellers and airframes meet a wall instead
of a sudden step in ground height.
