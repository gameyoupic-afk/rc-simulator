# Sagot-ri terrain elevation and DEM workflow

## Elevation facts from the supplied survey report

- Runway-centre reference elevation: approximately 3 m above sea level; estimated range 1–6 m.
- Most of the reclaimed plain is nearly level.
- Zone 17 (north-west wooded hill): approximately 700 × 600 m and about 50 m above the plain; estimated range 30–70 m.
- Raised arterial roads and the far-bank levee: estimated 2–4 m above adjacent ground.
- Runway formation: estimated 0.5–1.5 m above adjacent wet ground.
- Water depths and channel bed levels are unknown estimates, not DEM values.

These values are not a substitute for a surveyed elevation raster. The 3D scene currently uses a smooth cosine hill interpolation with a 50 m peak and 700 × 600 m footprint. The shape between the known footprint and peak is an explicit placeholder, not measured terrain.

## DEM source options

1. **NGII / National Land Information Platform** — use the best available local DEM for the site. Public NGII DEM product information lists IMG format and directs users to select an area in the National Land Information Platform. Higher-resolution 5 m / 1 m products may have separate access or approval requirements. See:
   - https://map.ngii.go.kr/
   - https://www.data.go.kr/data/15059920/fileData.do
2. **Copernicus DEM GLO-30** — global 30 m product where publicly available. Useful for broad surrounding relief, but not detailed enough to resolve runway shoulders, drainage ditches, small levees or a narrow hill profile. See:
   - https://dataspace.copernicus.eu/
   - https://documentation.dataspace.copernicus.eu/APIs/SentinelHub/Data/DEM.html
3. **Copernicus GLO-90 / public global DEM** — fallback for distant background only. Do not use it to infer local runway or ditch geometry.

For this project, the preferred order is NGII local DEM at the finest accessible resolution, then Copernicus GLO-30 for broader context. A 90 m DEM is not suitable for the detailed 800 m playable area.

## Coordinate and vertical-datum requirements

Before importing a raster, record:
- horizontal CRS / EPSG code
- vertical datum and units
- pixel spacing and raster dimensions
- nodata value
- acquisition / production date
- whether the raster is a bare-earth DEM or surface model (DSM)

Transform the raster to a local metric frame with X=east, Y=up, Z=south and origin at 37.151573 N, 126.742989 E. Convert elevations to metres relative to the runway-centre datum; retain the absolute elevation metadata separately.

## Import implementation

`src/airfields/HeightmapTerrain.js` accepts a row-major numeric grid after raster decoding and CRS conversion. It creates a Three.js mesh tagged for `AirfieldSurfaceQuery`. It deliberately does not decode GeoTIFF or guess coordinate systems. The import pipeline must supply validated local coordinates and vertical values.

Example:
```js
createHeightmapTerrain(scene, {
  width, height,
  spacingX: 5, spacingZ: 5,
  originX, originZ,
  values: elevationsMetres
}, { surface: 'terrain', yOffset: 0 });
```

## Current implementation status

- Implemented: 800 m radius scene base.
- Implemented: Zone 17 provisional 50 m hill relief with the reported 700 × 600 m footprint.
- Implemented: forest instances now sit on the provisional hill profile.
- Implemented: reusable height-grid mesh builder for a future validated DEM.
- Background only: Copernicus GLO-30 N37 E126. A 321 × 321 grid with 30 m spacing covers ±4.8 km. The local horizontal approximation uses WGS84 curvature at the origin. Source EGM2008 heights were resampled bilinearly to signed little-endian decimetres, north to south. Centre sample ~2.93 m is a DSM value. The renderer subtracts the central sample and blends the outer terrain from 820 to 1100 m. Source buildings and tree canopies can inflate heights.
- Regenerate with `python tools/crop_dem.py Copernicus_DSM_COG_10_N37_00_E126_00_DEM.tif` using Pillow and NumPy. See [source and attribution](../../ASSET_LICENSES.md).
- Open: NGII bare-earth raster, detailed alignment and replacing the provisional playable hill.
- Not yet verified: local DEM elevation at the runway centre, river bank elevations, road crown profiles and ditch cross-sections.

Do not present the current procedural terrain as survey-accurate until a source raster is imported and checked against known control points.

## Registration checks

Run `node tools/compare-terrain.js` to regenerate [anchor-dsm.csv](anchor-dsm.csv). Coordinates are derived from approximate legacy image centres, displayed with extra decimals to make lookups repeatable. They are not surveyed locations. Heights are sampled before runtime blending. The same source grid renders in three concentric bands with 30/60/120 m spacing.

At zone 17, the source DSM is 13.6 m versus 2.9 m at the runway. The relative 10.7 m conflicts with placing the provisional 50 m summit at the label. A label need not be a summit. Confirm the orthophoto alignment and hill outline before replacing the playable relief. At estimated bridge centre the DSM reads 1.0 m, falling to 0.0 m at the modelled far deck endpoint. The 30 m cells cannot identify piers, water depth or a 9.75 m deck, so these values do not constrain deck height.
