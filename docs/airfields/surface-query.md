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

## 비스듬히 선 장애물

`object.userData.solids`에 `{min:[x,y,z],max:[x,y,z]}`(물체 기준, m)를 넣으면 회전한 상자로 충돌을 판정한다. `collisionBoxes`와 `airfieldSurface='obstacle'`은 세계 축에 맞춘 상자여서 활주로처럼 47° 돌아간 물체에는 실제보다 커진다. 물체는 수직축으로만 회전할 수 있다.

## 길 위의 탱크 트럭과 컨테이너

`src/airfields/RoadObstacles.js`. 사용자 설명(2027-01-02): 공장 쪽 길이 끝나는 곳에 3대가 앞머리를 공장 반대쪽으로 하고 가로로 나란히 서 있다. 차폭 2.5 m, 길이 10.8 m는 모델 비율로 정했다. 차 사이 1.5 m와 길 끝에서 0.6 m는 추정이다. 점검: `tools/obstacle-shots.mjs`.

컨테이너는 사용자가 게임 그림에 찍은 지점(2027-01-02)을 카메라에서 되짚어 u = 139 m로 정했다(오차 약 ±2 m). 공장 쪽을 볼 때 오른쪽 경계석에서 5 cm 띄우고 긴 쪽을 길과 나란히 두었다.
