// Zone attributes transcribed from the supplied Sagot-ri survey report.
// Anchor pixels are approximate digitized centres from the annotated zone map.
// Extents are report dimensions; no exact polygon boundaries are inferred here.
import { SAGOT_ZONE_ANCHORS } from './SagotRiEnvironment.js';

export const SAGOT_ZONE_DATA = Object.freeze([
  { id:1, label:'Exposed soil / dry plot', sizeM:[110,85], source:'photo interpretation', note:'Report corrects this zone: exposed soil, not reed bed.' },
  { id:2, label:'Rough grass with winding dirt track', sizeM:[85,80], source:'photo interpretation' },
  { id:3, label:'Grass field', sizeM:[130,120], source:'photo interpretation' },
  { id:4, label:'Narrow shrub strip', sizeM:[38,145], source:'photo interpretation' },
  { id:5, label:'Water basin with sluice', sizeM:[40,60], source:'photo interpretation' },
  { id:6, label:'Wetland / pond parallel to runway', sizeM:[300,100], source:'photo interpretation', note:'Central standing water.' },
  { id:7, label:'Long grass and reed strip', sizeM:[55,350], source:'photo interpretation' },
  { id:8, label:'Wetland with two sandbars', sizeM:[250,100], source:'photo interpretation', note:'Standing-water portion about 150 × 55 m.' },
  { id:9, label:'Pond with central island', sizeM:[110,75], source:'photo interpretation', note:'Island about 50 × 25 m.' },
  { id:10, label:'Road-side riverbank vegetation', sizeM:[80,60], source:'photo interpretation' },
  { id:11, label:'River north-east of Namyang Bridge', source:'photo interpretation' },
  { id:12, label:'River south-west of Namyang Bridge', source:'photo interpretation' },
  { id:13, label:'Road-side riverbank vegetation', sizeM:[80,60], source:'photo interpretation' },
  { id:14, label:'Far-bank riverbank vegetation', sizeM:[50,50], source:'photo interpretation' },
  { id:15, label:'Paddy fields, 3–4 plots', sizeM:[240,65], source:'photo interpretation' },
  { id:16, label:'Bare soil field', sizeM:[45,50], source:'photo interpretation' },
  { id:17, label:'Wooded hill', sizeM:[700,600], source:'photo interpretation', elevationAbovePlainM:50, elevationRangeM:[30,70], sourceDetail:'Height is estimated, not measured.' },
  { id:18, label:'Residential cluster', sizeM:[190,150], buildingCount:8, source:'photo interpretation' },
  { id:19, label:'Sparse village', buildingCount:[8,10], source:'photo interpretation' },
  { id:20, label:'Flooded paddy or pond', sizeM:[50,30], source:'photo interpretation', note:'May be a pond.' },
  { id:21, label:'Kitchen gardens and greenhouses', source:'photo interpretation' },
  { id:22, label:'Dense grass field', sizeM:[200,150], source:'photo interpretation' },
  { id:23, label:'Reclaimed land plot', sizeM:[95,80], source:'photo interpretation' },
  { id:24, label:'Reclaimed land plot', sizeM:[95,80], source:'photo interpretation' },
  { id:25, label:'Reclaimed land plot', sizeM:[95,80], source:'photo interpretation' },
  { id:26, label:'Large rough reclaimed fill area', sizeM:[250,280], source:'photo interpretation' },
  { id:27, label:'Drainage ditch and grass edge', source:'user description' },
  { id:28, label:'Grass and shrub field', sizeM:[250,220], source:'photo interpretation' },
  { id:29, label:'Factory-side construction area', sizeM:[190,150], source:'photo interpretation', note:'Current status unknown; imagery is historical.' },
  { id:30, label:'Bare soil open lot', sizeM:[200,120], source:'photo interpretation' },
  { id:31, label:'Houses, field and pond', source:'photo interpretation' },
  { id:32, label:'Terraced fields and small ponds', sizeM:[150,120], source:'photo interpretation' },
  { id:33, label:'Caravan campground', sizeM:[250,35], caravanCount:30, source:'photo interpretation' },
  { id:34, label:'Divided reclaimed farmland', sizeM:[130,350], source:'photo interpretation' },
  { id:35, label:'Triangular grass field', sizeM:[400,300], source:'photo interpretation' },
  { id:36, label:'Aquaculture tanks', sizeM:[85,60], tankCount:3, source:'photo interpretation' },
  { id:37, label:'Factory and equipment yard', sizeM:[165,100], source:'photo interpretation' }
].map(zone => Object.freeze({ ...zone, anchorPx: SAGOT_ZONE_ANCHORS[zone.id] ?? null })));
