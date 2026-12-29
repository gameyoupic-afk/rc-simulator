# Airfield data and scene layers

Airfield definitions are separate from Three.js rendering.

## Sagot-ri implementation

- `SagotRiAirfield.js`: surveyed site origin, runway dimensions/heading, asphalt/shoulders, road crossing, visible markings and observed windsock.
- `SagotRiEnvironment.js`: first procedural scene pass for terrain, river/wetlands, roads, fields, vegetation and simplified structures; orthophoto calibration is 0.75 m/pixel per the survey report.
- `SagotRiZoneData.js`: all 37 numbered zones, report dimensions, classifications, provenance and approximate pixel anchors.
- `HeightmapTerrain.js`: reusable terrain mesh builder for a validated local height grid.
- `AirfieldSurfaceQuery.js`: downward ray queries that classify runway, rough ground, road, grass and water surfaces for future wheel contact and collision handling.
- `docs/airfields/Sagot-ri-airfield-first-build.md`: provenance, implemented layers and remaining limitations.

## Coordinate convention

- Local origin is the surveyed runway center.
- X = east, Y = up, Z = south (north is negative Z).
- The runway axis is 047° / 227°.
- The detailed terrain footprint is 800 m radius.

## Surface-query interface

After scene creation, `new AirfieldSurfaceQuery(scene)` collects meshes with `userData.airfieldSurface`. Call `sample(x, z, startHeight)` to retrieve the highest surface directly below a point, including height, normal and material class. `isWater(x, z)` is a convenience check. This is a ground-contact query layer only; it does not yet implement aircraft rigid-body collision, wheel suspension, friction or water dynamics.

## Data discipline

Every airfield should provide:
- local origin and a documented coordinate frame
- runway centerline, width, heading, surface and markings
- terrain elevation samples / mesh source
- water, drainage channels, vegetation, buildings and roads as separate layers
- provenance, capture date and confidence for every interpreted feature

Do not infer missing dimensions from photographs. Mark unknown values and request survey data. The current environment module labels orthophoto-digitized zone anchors and estimated geometry as approximate; it is not a final GIS survey. Zone 1 is classified as exposed soil per the report's image interpretation; zones 5–9 contain ponds/wetlands, while the small trees are represented as sparse margin clusters.
