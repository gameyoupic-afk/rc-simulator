# Airfield modules

| Module | Responsibility |
|---|---|
| `SagotRiAirfield.js` | Site definition, surveyed runway and crossing road, concrete edging and windsock |
| `SagotRiPavement.js` | Procedural aggregate, height variation, paint, tire wear, shoulder gravel and cracks |
| `SagotRiLayout.js` | Image calibration, original zone anchors, metric transforms, river, road and bridge controls |
| `SagotRiZoneData.js` | 37 zone classifications, report estimates, confidence notes and anchors |
| `SagotRiEnvironment.js` | Terrain, water, fields, structures, bridge and roads |
| `SagotRiVegetation.js` | Seeded cutout textures, instanced foliage, wind uniforms and vegetation envelopes |
| `HeightmapTerrain.js` | Mesh construction from a prepared metric elevation grid |
| `AirfieldSurfaceQuery.js` | Indexed vertical surface queries and coarse static obstacles |

The origin is the runway centre. Local units are metres. World X increases east,
Y up and Z south. In the runway group +Z points along 047° and +X points
north-west. In layout coordinates `world(u,v)` maps along-runway distance and
south-east offset into world [x,z]. Use `fromMap(x,y)` for source image pixels.

Call `createSagotRiEnvironment(scene)` and `createRunway(scene)` before
constructing `new AirfieldSurfaceQuery(scene)`. Call `refresh()` when static
surfaces change. Use `updateSagotVegetationWind(seconds,wind)` once per frame.
The windsock points along its own +Z. Rotate the windsock into the downwind
direction relative to the runway and call `windsock.userData.update(seconds,wind)`
for cloth deformation.

Run `node --test tests/airfield.test.js` from the repository root. Keep
reported dimensions distinct from provisional geometry. See the
[site notes](../../docs/airfields/Sagot-ri-airfield-first-build.md) and
[contact API](../../docs/airfields/surface-query.md) for the current assumptions.
