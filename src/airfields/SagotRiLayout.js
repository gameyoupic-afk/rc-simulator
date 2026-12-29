import { SAGOT_AIRFIELD } from './SagotRiAirfield.js';

// Sagot-ri local scene layers. Map anchors are digitized from the supplied annotated
// orthophoto; dimensions come from the 2026-12-29 survey report. Zone extents are
// photo interpretations, not survey-grade polygons.
export const SAGOT_MAP_CALIBRATION = Object.freeze({ originX: 595, originY: 571, metresPerDisplayPixel: 0.75 });

export const SAGOT_ZONE_ANCHORS = Object.freeze({
  1:[518,569],2:[568,516],3:[622,454],4:[466,604],5:[537,678],6:[635,600],7:[663,648],8:[760,461],9:[900,340],10:[779,620],11:[836,710],12:[524,932],13:[490,887],14:[1016,603],15:[447,496],16:[432,434],17:[281,295],18:[276,562],19:[94,635],20:[283,620],21:[205,669],22:[345,663],23:[303,780],24:[434,835],25:[200,899],26:[667,330],27:[588,344],28:[766,142],29:[927,168],30:[1017,257],31:[497,387],32:[497,218],33:[552,34],34:[1045,883],35:[800,1022],36:[1105,635],37:[865,264]
});

const angle = SAGOT_AIRFIELD.runway.headingDeg * Math.PI / 180;
const sin = Math.sin(angle), cos = Math.cos(angle);

// [u, v] are metres along 047° and across toward the south-east respectively.
// Pixel Y and world Z both increase south. The only sign flip occurs in ShapeGeometry.
export const world = (u, v) => [sin*u + cos*v, -cos*u + sin*v];
export const local = (x, z) => [sin*x - cos*z, cos*x + sin*z];
export function fromMap(x, y) {
  const m = SAGOT_MAP_CALIBRATION;
  return local((x - m.originX)*m.metresPerDisplayPixel, (y - m.originY)*m.metresPerDisplayPixel);
}
export const zone = id => fromMap(...SAGOT_ZONE_ANCHORS[id]);

export const bridge = Object.freeze({
  center: fromMap(640, 820),
  overallLengthM: 325, deckLengthM: 240, waterSpanM: 150, widthM: 9.75,
  runwayCrossingAngleDeg: 88.2, positionConfidence: 'approximate',
  source: 'Report dimensions, approximate legacy centre. Modelled grade, piers and bank offsets are provisional.',
  // Allocate the total approach length asymmetrically to meet the shoulder without crossing the asphalt.
  nearRampM: 29.85, nearWaterM: -36, deckTopM: 5.25
});

export const skew = Math.PI/2 - bridge.runwayCrossingAngleDeg * Math.PI/180;
export const axis = t => [bridge.center[0] + t*Math.sin(skew), bridge.center[1] + t*Math.cos(skew)];
const nearBank = axis(bridge.nearWaterM)[1], farBank = axis(bridge.nearWaterM + bridge.waterSpanM)[1];

// Provisional interpolation of the existing river trace, in runway coordinates.
// Tie the section at the bridge to the report-derived *along-deck* crossing distance.
// Columns are [u, near bank, far bank, road centre]. 175–186 m cannot be
// maintained through the reach containing zones 11/12 without submerging the
// road. Follow the dry side of the interpreted banks there pending GIS control.
export const channel = [
  [-314,199,201,180],[-294,180,249,158],[-246,161,267,138],
  [-224,151,273,137],[-166,143,270,118],[-124,nearBank,farBank,103],
  [-82,nearBank,farBank,102],[-46,134,253,111],[-18,142,247,120],
  [38,133,240,111],[62,133,232,106],[114,130,213,105],
  [138,127,185,104],[150,148,151,118]
];
export const arterial = [[-745,180],[-380,180],...channel.map(([u,,,v]) => [u,v]),[202,175],[350,180],[745,180]];
export const roads = [
  [9.5, [[100,714],[268,568],[436,400],[604,254],[772,86]].map(p => fromMap(...p))],
  [9, [[94,635],[180,660],[280,680]].map(p => fromMap(...p)).concat([[-191.75,-46]])],
  [8, [[700,300],[735,260],[770,215],[800,170]].map(p => fromMap(...p))]
];

// The original zone centres are preserved separately. These compact, replaceable
// control rings avoid overlaps of the reported rectangular extents at this scale.
// No surveyed shoreline or water depth is implied.
function shoreline(ring,id) {
  const random=rng(3481+id);
  const curve=[];
  for(let i=0;i<ring.length;i++) {
    const [x,z]=ring[i], [ex,ez]=ring[(i+1)%ring.length];
    const dx=ex-x,dz=ez-z;
    const length=Math.hypot(dx,dz), steps=Math.ceil(length/2.5);
    for(let j=0;j<steps;j++) {
      const t=j/steps;
      const jitter=Math.sin(Math.PI*t)*(0.68*Math.sin(t*8)+random()-0.5)/length;
      curve.push([x+dx*t-dz*jitter,z+dz*t+dx*jitter]);
    }
  }
  return curve;
}
export const wetlands = [
  [5,[[-100,24],[-96,19],[-83,19],[-79,26],[-83,39],[-92,48],[-100,42]]],
  [6,[[-78,21],[-32,19],[12,22],[52,19],[77,24],[79,44],[60,55],[30,48],[12,56],[-51,48],[-73,42]]],
  [8,[[79,25],[98,19],[142,21],[173,18],[196,23],[221,17],[229,41],[189,65],[144,71],[112,59],[91,61]]],
  [9,[[234,15],[253,3],[297,-1],[327,10],[338,32],[317,63],[278,67],[250,55],[232,39]]],
  [20,[[-220,-147],[-175,-145],[-171,-128],[-189,-119],[-221,-123]]]
].map(([id,ring])=>[id,shoreline(ring,id)]);

const [hx,hz] = world(...zone(17));
export function hillHeight(x, z) {
  const [u,v] = local(x,z);
  const r = Math.hypot((x-hx)/350, (z-hz)/300);
  // Taper the approximate hill away from the approach, rice plots and runway.
  const edge = Math.max(0, Math.min(1, (-v-198)/112, Math.max((45-u)/67,(-v-308)/78)));
  return r >= 1 ? 0 : 25*(1 + Math.cos(Math.PI*r))*edge*edge*(3-2*edge);
}

export function rng(seed) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state,1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}


export function onRoad(u,v,margin=2) {
  if(Math.abs(v)<11.5 && u>-216 && u<174) return true;
  if(Math.abs(u+191.75)<6 && Math.abs(v)<48) return true;
  if(Math.abs(u-bridge.center[0]-(v-bridge.center[1])*Math.tan(skew))<7 &&
     v>6 && v<340) return true;
  for(const [w,pts] of corridors) {
    for(let i=1;i<pts.length;i++) {
      const [x,z]=pts[i-1], dx=pts[i][0]-x,dz=pts[i][1]-z;
      const t=Math.max(0,Math.min(1,((u-x)*dx+(v-z)*dz)/(dx*dx+dz*dz)));
      if((u-x-t*dx)**2+(v-z-t*dz)**2<(w/2+margin)**2) return true;
    }
  }
  return false;
}
const corridors=[...roads,[21,arterial]];
