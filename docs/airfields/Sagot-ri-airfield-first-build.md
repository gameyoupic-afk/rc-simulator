# Sagot-ri airfield geometry and provenance

## Coordinate reference

The surveyed runway centre is the local origin at 37.151573 N, 126.742989 E.
One world unit is one metre. X increases east, Y up and Z south. The detailed
site has an 800 m radius. The airfield's local +Z points along 047° and local
+X points north-west. In `SagotRiLayout.js`, `world(u, v)` converts distances
along 047° and across toward the south-east to world [x,z]. Thus the south-east
shoulder lies at **negative** runway-group X and **positive** layout v.

The annotated image uses an approximate origin of (595, 571) and the report
scale of 0.75 m/display pixel. Image Y increases south. The 37 original zone
anchors remain available in `SagotRiZoneData.js`. No georeferenced shoreline,
parcel boundary or corrected orthophoto was available for this pass.

## Runway and visual details

- The runway is 341.5 × 14 m on heading 047° / 227°. The formation is about
  20 m wide with nominal 3 m shoulders. The crossing road follows local X at
  the south-west end. Its alignment is approximate.
- The double yellow centreline, dashed white lane lines, edge lines, stop bar
  and red windsock use the previously interpreted field photos. Paint widths,
  wear, 3 m dashes with 5.4 m gaps, kerb section and individual cracks are
  rendering choices. The procedural asphalt has no third-party texture input.
- Model contact heights are +0.135 m for asphalt and +0.065 m for shoulders
  in the scene frame. These are provisional offsets, independent of sea level.
- The pilot marked the start and indicated a rightward departure in a simulator screenshot.
  Interpolation between the bridge approach and the previous pole gives a provisional
  runway-frame start (u, v) of (−63.5, +3.5) m. Start and reset use 047°.
  The pilot stands on the wetland shoulder at v = +8.55 m and the red windsock
  is on the far shoulder at (−58.5, −9.5) m, 5 m to the pilot’s right as requested. These are adjustable estimates
  in SAGOT_AIRFIELD.lineup. The surveyed runway centre and heading stay fixed.
  The narrow end points downwind. Droop and gust response are illustrative.

## Namyang bridge and channel

The report gives an approximate 325 m total length, 240 m deck, 150 m
over water, 9.5–10 m width and an 88.2° intersection angle with the runway.
The model uses 9.75 m width. Its legacy centre at pixel (640, 820) is retained.
Bridge-local +Z points south-east. The centreline, ramps and shoreline share
the same local axis. The rendered pavement and collision query share the grade.

| Model element | Provisional choice |
|---|---|
| Core deck | From −120 to +120 m along the axis, structure top at +5.25 m with a 45 mm wearing layer |
| Land approaches | 29.85 m toward the runway and 55.15 m toward the far bank to meet the shoulder and preserve the deck centre |
| Water below centreline | From −36 to +114 m, chosen to fit the crossing distance and retain the interpreted dry bank |
| Supports | Illustrative piers, caps, girders and abutments with clearance for the road below |
| Arterial | Approximately 180 m south-east in the outer stretches, routed onto dry land through the channel reach |
| Small ditch | 15 m south-east of the runway axis within the reported 10–20 m estimate |

These offsets are a model fit. Neither the endpoint locations nor the pier
spacing have been established by a survey. The report's 175–186 m road offset
would overlap the current channel near the bridge. The affected reach follows
the interpreted dry bank pending a georeferenced alignment. Recheck the road,
bridge elevations, ramp tie-ins and bank cross-sections together.

## Surroundings and open work

- Zones 5, 6, 8, 9 and 20 use provisional shoreline control points. The two
  sandbars in 8 and central island in 9 are separate ground surfaces. Zones
  20, 32 and 34 still have ambiguous uses. The historical zone 29 image does
  not establish contemporary building footprints.
- Zone 17 uses a 700 × 600 m cosine envelope with about 50 m relief, tapered
  away from the airfield, fields and road. Trees follow that provisional surface.
  See [terrain sources](Sagot-ri-terrain-elevation.md) for the elevation workflow.
- Reeds and trees use seeded cutouts and wind-driven vertex displacement.
  Their distribution, plus field edges, roof colours, houses, factory details
  and caravan locations, are schematic. Preserve the survey anchors when
  replacing the approximations with measured geometry.
- [Surface queries](surface-query.md) provide a contact layer with coarse
  collision envelopes. `node --test tests/airfield.test.js` checks geometry
  consistency. It cannot validate the fit to the actual site.
