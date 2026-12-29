# Sagot-ri airfield: first terrain build

This is the first procedural 3D airfield pass for the surveyed RC flying site near Sagot-ri, Seosin-myeon, Hwaseong.

## Coordinate reference

- Local origin: runway center, 37.151573 N, 126.742989 E.
- World axes: X east, Y up, Z south (north is negative Z in Three.js).
- Detailed terrain footprint: 800 m radius.
- Runway: 341.5 m long, 14 m asphalt width, heading 047° / 227°.
- Formation: approximately 20 m overall including the two 3 m shoulders.
- Runway centerline is oriented to the surveyed true-north heading.

## Layers implemented

- Base reclaimed-land surface clipped to an 800 m radius.
- Raised runway formation, asphalt, double yellow center marking, broken white lane dividers (3 m paint / 5.4 m gap), white edge markings, and south-west approach crossing road.
- Broad river channel, wet banks, small drainage ditch offset about 15 m south-east of the runway, parallel road traces offset to the measured sides of the runway, and a simplified bridge.
- Medium-height riverbank tree clusters for zones 10, 13 and 14.
- Zone 1 exposed soil, zones 2–3 grass, zone 4 narrow shrub strip; zones 5–9 water/wetland features with two sandbars and a central island represented as separate surface patches.
- Sparse low willow/shrub clusters distributed around the wetland margins in zones 5–9.
- North-west hill and a first-pass forest canopy for zone 17.
- Approximate rice fields, bare soil, reclaimed plots, open grassland and fish ponds.
- Simplified residential clusters, factory footprint/tanks and caravan rows.

## Data provenance

| Element | Basis | Status |
|---|---|---|
| Runway length, asphalt width, heading, center coordinate | Survey report / orthophoto measurement | Survey-derived |
| 800 m radius and broad land-use positions | User-selected scope and annotated orthophoto | Defined scope / photo interpretation |
| Zone centers | Digitized from the supplied annotated aerial image | Approximate map anchors |
| Zone scale | Survey report: 1 pixel = 0.75 m | Applied in scene conversion |
| Zone extents and building footprints | Survey report's image interpretation | Approximate |
| Reeds, small trees, forest density and building heights | Survey report estimates and visual simplification | Provisional |
| River shape, small ditch alignment, road/bridge placement | Annotated orthophoto and survey report | Approximate |
| Elevation, water depth, bridge height, detailed relief | Not available as surveyed elevation data | Provisional placeholders |

The survey report states that the numbered zone map uses 1 pixel = 0.75 m. The scene conversion now uses that stated scale (previously it incorrectly used 1.377 m/pixel). Pixel anchors were digitized around the runway-center map origin. They remain approximate and are not a substitute for a georeferenced orthophoto or GIS vector layers.

## Elevation work added in the next pass

- Zone 17 is now a smooth provisional hill relief using the report's approximately 700 × 600 m footprint and 50 m relative peak; the interpolation shape is not measured.
- Forest instances are placed on that provisional relief rather than at plain-level height.
- A reusable numeric height-grid importer is available at `src/airfields/HeightmapTerrain.js` for a later validated DEM.
- DEM source selection, coordinate-system requirements and import status are documented in `docs/airfields/Sagot-ri-terrain-elevation.md`.

## Known limitations before calling the airfield complete

1. No DEM/DSM raster is integrated yet. The reclaimed plain and hill relief remain approximations; only the hill footprint and approximate relative height come from the survey report.
2. The bridge now records the report's approximately 325 m overall length, 240 m deck, 150 m water span and 9.5–10 m width (modelled at 9.75 m). The existing aerial-image centre remains an approximate placement; river banks, bridge endpoints and channel cross-sections still need georeferenced verification. No pier spacing was inferred.
3. The 37 zone centres and report metadata are recorded in `src/airfields/SagotRiZoneData.js`; most boundaries are not individually polygon-traced and remain simplified patches.
4. Vegetation is instanced procedural geometry. Reeds and trees do not yet react to wind.
5. The old aerial image predates the current site condition. Zone 29's construction area and temporary objects must not be treated as current permanent structures.
6. Collision meshes, ground contact, ditch banks and water boundaries are not yet tuned for aircraft ground handling.
7. Seasonal appearance and weather are not part of this airfield geometry pass; the existing dynamic solar/wind prototype remains separate.

## Next airfield tasks

- Replace approximate anchors with georeferenced polygons and a clean orthophoto/terrain source.
- Verify the 175–186 m parallel-road offsets and bridge centreline against the original GIS/orthophoto before final approval.
- Improve the runway surface and shoulders from the supplied close-up photographs.
- Add accurate river/bridge cross-section, levees, culverts and drainage structures.
- Add collision layers for runway, rough ground, reeds, shrubs, trees, buildings and water.
- Add a default pilot station viewpoint on the south-east shoulder and a windsock only as a clearly optional facility.
- Profile GPU load and use level-of-detail / density controls for the 800 m environment.
