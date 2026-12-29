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
- Raised runway formation, asphalt, double yellow center marking, white edge markings, and south-west approach crossing road.
- Broad river channel, wet banks, small drainage ditch, levee/arterial roads and a simplified bridge.
- Wetland and reed beds for zones 1–4 and 6–8.
- Low willow/shrub clusters for zones 5–9.
- North-west hill and a first-pass forest canopy for zone 17.
- Approximate rice fields, bare soil, reclaimed plots, open grassland and fish ponds.
- Simplified residential clusters, factory footprint/tanks and caravan rows.

## Data provenance

| Element | Basis | Status |
|---|---|---|
| Runway length, asphalt width, heading, center coordinate | Survey report / orthophoto measurement | Survey-derived |
| 800 m radius and broad land-use positions | User-selected scope and annotated orthophoto | Defined scope / photo interpretation |
| Zone centers | Digitized from the supplied annotated aerial image | Approximate map anchors |
| Zone extents and building footprints | Survey report's image interpretation | Approximate |
| Reeds, small trees, forest density and building heights | Survey report estimates and visual simplification | Provisional |
| River shape, small ditch alignment, road/bridge placement | Annotated orthophoto and survey report | Approximate |
| Elevation, water depth, bridge height, detailed relief | Not available as surveyed elevation data | Provisional placeholders |

The aerial map is an annotated image. Pixel anchors were digitized from its visible zone markers and calibrated approximately around the runway center. They are suitable for a first spatial blockout, not a substitute for a georeferenced orthophoto or GIS vector layers.

## Elevation work added in the next pass

- Zone 17 is now a smooth provisional hill relief using the report's approximately 700 × 600 m footprint and 50 m relative peak; the interpolation shape is not measured.
- Forest instances are placed on that provisional relief rather than at plain-level height.
- A reusable numeric height-grid importer is available at `src/airfields/HeightmapTerrain.js` for a later validated DEM.
- DEM source selection, coordinate-system requirements and import status are documented in `docs/airfields/Sagot-ri-terrain-elevation.md`.

## Known limitations before calling the airfield complete

1. No DEM/DSM raster is integrated yet. The reclaimed plain and hill relief remain approximations; only the hill footprint and approximate relative height come from the survey report.
2. River banks, bridge deck and road curves are first-pass traces, not surveyed vector geometry.
3. The 37 zones are not all individually polygon-traced; several land-use regions are represented by simplified patches.
4. Vegetation is instanced procedural geometry. Reeds and trees do not yet react to wind.
5. The old aerial image predates the current site condition. Zone 29's construction area and temporary objects must not be treated as current permanent structures.
6. Collision meshes, ground contact, ditch banks and water boundaries are not yet tuned for aircraft ground handling.
7. Seasonal appearance and weather are not part of this airfield geometry pass; the existing dynamic solar/wind prototype remains separate.

## Next airfield tasks

- Replace approximate anchors with georeferenced polygons and a clean orthophoto/terrain source.
- Improve the runway surface and shoulders from the supplied close-up photographs.
- Add accurate river/bridge cross-section, levees, culverts and drainage structures.
- Add collision layers for runway, rough ground, reeds, shrubs, trees, buildings and water.
- Add a default pilot station viewpoint on the south-east shoulder and a windsock only as a clearly optional facility.
- Profile GPU load and use level-of-detail / density controls for the 800 m environment.
