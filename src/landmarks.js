import { dexter47Styles } from './dexter47.js';

// Hand-tuned overrides for landmark buildings, keyed by their OSM name. They are merged into the
// per-building style (`b.s`) at load time, after tools/building-rules.mjs has run, so they can be
// iterated on without rebuilding public/data/campus.json.
//
// Extra style keys understood by buildings.js:
//   passages: [{ a:[x,z], b:[x,z], w, h }]  ground-level breezeways: the footprint is split along the
//             strip a->b (width w); the strip keeps only the floors above h (a "bridge" with a soffit),
//             so it can be walked through. Lines are infinite, so a strip cuts the whole footprint.
//   bands:    [{ y, h, out, mat }]  projecting horizontal slabs around the perimeter (balcony
//             parapets, heavy fascias) at height y above grade, h tall, `out` metres proud of the wall
//   fins:     spacing of vertical fins (existing); finDepth / finW / finMat refine them
//   arcadeAll: apply the colonnade (s.arcade) to every edge, not only the ones facing a path

const UU_ALLEY = { a: [209.9, 48.4], b: [224.5, 66.5], w: 5.6, h: 4.4 };   // OSM way 1431383646, tunnel=building_passage

export const LANDMARK_STYLES = [
  ...dexter47Styles,
  {
    // Julian A. McPhee University Union (1971, Esherick): salmon brick between heavy exposed concrete:
    // a deep shadowed colonnade at plaza level, a solid concrete balcony band, sunshade ledge and roof
    // fascia, and on the plaza (south) end a two-storey glazed bay under a concrete roof volume, a taller
    // brick tower carrying the clock, and an outside stair up to the balcony.
    // The Alley runs under the SW wing.
    re: /Julian A\. McPhee University Union/,
    s: {
      wall: 'brick_terracotta', pal: 0, panel: 0, stone: 0, belt: 0, trim: 0, lites: 0, coping: 0, brickBase: 0,
      win: 'grid', winW: 1.5, winH: 2.1, winSpacing: 3.6, floorH: 4.6, recess: 0.4, parapet: 0.2, frame: 'dark',
      arcade: { d: 4.2, h: 4.4, sp: 7.2, w: 0.8, mat: 'concrete_board' }, arcadeAll: 1, fins: 0,
      bands: [
        { y: 4.4, h: 1.25, out: 1.5, mat: 'concrete_board' },
        { y: 5.65, h: 0.09, out: 1.59, mat: 'concrete_light' },
        { y: 8.2, h: 0.18, out: 0.5, mat: 'concrete_board' },
        { y: 0, top: 1, h: 1.0, out: 0.6, mat: 'concrete_board' },
      ],
      boxes: [
        // glazed bay and the concrete volume above it
        { c: [242.77, 86.56], w: 13, d: 0.9, ang: 0.448, y0: 5.6, h: 9.45, mat: 'vg_glass', spacing: 1.3, winH: 1.7, floorH: 1.9, coping: 1, copingMat: 'concrete_board', roofMat: 'roof_flat' },
        // Carry the head of the bay back to the roof volume. The projected
        // mullions follow the ten panes across the plaza-facing glass.
        { c: [243.16, 85.75], w: 13.4, d: 3.5, ang: 0.448, y0: 9.42, h: 9.91, mat: 'concrete_board', win: 'none', coping: 0 },
        ...Array.from({ length: 11 }, (_, i) => {
          const t = (i - 5) * 1.3, ang = 0.448;
          const c = [242.77 + t * Math.cos(ang) - 0.49 * Math.sin(ang), 86.56 + t * Math.sin(ang) + 0.49 * Math.cos(ang)];
          return { c, w: 0.09, d: 0.19, ang, y0: 5.67, h: 9.4, mat: 'metal_dark', win: 'none', coping: 0 };
        }),
        { c: [245.81, 82.53], w: 13, d: 7, ang: 0.448, y0: 9.5, h: 12.9, mat: 'concrete_board', win: 'none', coping: 0 },
        // brick tower at the south-east corner, the concrete clock box on it, and the stair landing
        { c: [253.19, 88.63], w: 6, d: 6, ang: 0.448, y0: -2, h: 12.4, mat: 'brick_terracotta', win: 'grid', winW: 0.7, winH: 1.5, spacing: 3, floorH: 4.6, copingMat: 'concrete_board' },
        { c: [250.01, 91.09], w: 2.4, d: 1.4, ang: 0.448, y0: 7, h: 9.5, mat: 'concrete_board', win: 'none', coping: 0 },
        { c: [247.73, 91.22], w: 2.2, d: 2.3, ang: 0.448, y0: -2, h: 4.6, mat: 'concrete_board', win: 'none', coping: 0 },
      ],
      clocks: [{ c: [249.7, 91.74], y: 8.25, r: 0.95, n: [-0.433, 0.901] }],
      stairs: [{ a: [237.78, 86.54], b: [246.79, 90.87], w: 1.8, rise: 4.6 }],
      passages: [UU_ALLEY],
    },
  },
  {
    // University Store / El Corral (same complex, bldg 65): the taller concrete block on the plaza
    re: /Cal Poly University Store/,
    s: {
      wall: 'concrete_board', pal: 0, panel: 0, stone: 0, belt: 0, trim: 0, lites: 0, coping: 0, brickBase: 0,
      win: 'ribbon', winSpacing: 3.3, floorH: 4.6, recess: 0.45, parapet: 0.2,
      arcade: { d: 3.2, h: 4.4, sp: 7.2, w: 1.0 },
      fins: 3.3, finDepth: 0.9, finW: 0.4, finFrom: 4.4,
      bands: [{ y: 4.4, h: 1.25, out: 1.2 }, { y: 0, top: 1, h: 1.7, out: 0.6 }],
      passages: [UU_ALLEY],
    },
  },
];

// ---- William and Linda Frost Center (ZGF, 2023): an "Italian hill town" of buff-brick tower blocks
// with sparse slot windows, stitched together by glazed modules screened by pale vertical fins and
// floor-edge bands. A two-storey breezeway runs N-S through the waist of the plan, linking North Poly
// View Drive to the courtyard behind. (Massing estimated from photos: the 2018 LiDAR predates it.)
const FROST_GLASS = {
  wall: 'metal_silver_glass', win: 'curtain', winW: 1.5, winH: 2.6, winSpacing: 1.6, floorH: 4.4, pal: 0, panel: 0, lites: 0, trim: 0,
  recess: 0.1, parapet: 0.5, coping: 1, forceH: 18.2, flatForce: 'roof_flat_new', noUnits: 1,
  fins: 1.6, finMat: 'coping', finDepth: 0.55, finW: 0.07, finFrom: 4.55,
  // Let the pale floor edges shade the glass and close the top of the fin screen.
  bands: [4.4, 8.8, 13.2, 17.9].flatMap(y => [
    { y, h: 0.3, out: 0.6, mat: 'coping' },
    { y: y - 0.09, h: 0.09, out: 0.46, mat: 'metal_dark' },
  ]),
};
const FROST_BRICK = (h) => ({
  wall: 'brick_buff', win: 'grid', winW: 0.9, winH: 2.9, winSpacing: 5.4, floorH: 4.4, pal: 0, panel: 0, lites: 0, trim: 0,
  recess: 0.32, parapet: 0.35, coping: 1, forceH: h, fins: 0, bands: null, frame: 'dark', flatForce: 'roof_flat_new', noUnits: 1,
});
const FROST_WAIST = { a: [70, -100], b: [70, -180], w: 6.5, h: 8.6 };

// ---- Warren J. Baker Center for Science and Mathematics (ZGF, 2013): orange brick with wide punched
// windows in dark frames and a charcoal metal parapet band, plus a five-storey glazed "lantern"
// screened by horizontal silver sunshades at the entrance facing the lawn.
const BAKER = {
  wall: 'brick_terracotta', panel: 0, stone: 0, belt: 0, lites: 0, trim: 0, coping: 0, frame: 'dark',
  win: 'grid', winW: 2.5, winH: 1.9, winSpacing: 3.4, recess: 0.28, atrium: null,
  bands: [{ y: 0, top: 1, h: 1.5, out: 0.18, mat: 'metal_dark' }],
  unitMat: 'metal_dark', tierWall: 'metal_dark', tierBlank: 0,
  boxes: [
    // thin entrance canopy projecting from the foot of the lantern toward the lawn
    { c: [89.4, -49.6], w: 20, d: 7.5, y0: 4.25, h: 4.6, ang: -0.237, mat: 'metal_dark', win: 'none', coping: 0, roofMat: 'roof_metal_silver' },
    // Two slender steel supports just inboard of the outer canopy corners.
    ...[[81.84, -44.68], [98.36, -48.68]].map(c => ({
      c, w: 0.24, d: 0.24, y0: -0.6, h: 4.25, ang: -0.237, mat: 'rail', win: 'none', coping: 0,
    })),
    { c: [88.35, -54.1], w: 17, d: 6, h: 22.5, ang: -0.237, louvers: 1.05, louverFrom: 4.6, louverFaces: [1, 2, 3], spacing: 1.7, winH: 3.0, floorH: 4.3 },
  ],
};

LANDMARK_STYLES.push(
  {
    re: /William and Linda Frost Center/,
    s: {
      atrium: null, noLidar: 1,
      passages: [FROST_WAIST],
      splits: [{ a: [31, -200], b: [31, -50] }, { a: [89, -200], b: [89, -50] }, { a: [-50, -128], b: [200, -128] }, { a: [-50, -150], b: [200, -150] }],
      cells: (x, z, lift) => {
        if (lift) return FROST_GLASS;
        if (x < 31) return z < -128 ? FROST_GLASS : FROST_BRICK(22.5);
        if (x < 67) return z < -128 ? FROST_BRICK(21) : FROST_GLASS;
        if (x < 89) return z < -150 ? FROST_GLASS : FROST_BRICK(23.5);
        return z < -150 ? FROST_BRICK(20) : z < -128 ? FROST_BRICK(21.5) : FROST_GLASS;
      },
    },
  },
  { re: /Warren J\. Baker Center/, s: BAKER },
);

// The PAC shells use the plaza level as their baseline. Keep one full-height lobby bay
// below the first lip, independent of the survey's average across all three shells.
LANDMARK_STYLES.push({
  re: /^Christopher Cohan Performing Arts Center$/,
  s: { noLidar: 1, floorH: 4, parapet: 0, trim: 0, belt: 0, recess: 0.08, noUnits: 1 },
});

// ---- ASI Recreation Center: the 2012 expansion's street corner is a two-storey glass fitness pavilion
// with a rounded corner and thick red rainscreen bands, cantilevered over round white columns; the
// silver barrel-vaulted gyms behind are measured by LiDAR and left to the generic vault builder.
const REC_PAVILION = {
  wall: 'metal_silver_glass', win: 'curtain', winW: 1.7, winH: 2.4, winSpacing: 1.8, floorH: 4.6, accent: null, pal: 0,
  forceH: 14.6, noLidar: 1, noUnits: 1, vaultWall: null, parapet: 0.3, recess: 0.08,
  arcade: { d: 3.6, h: 5.0, sp: 8.5, w: 1.0, round: 1 }, arcadeAll: 1,
  // The photo shows a much deeper apron at the cantilever than at the roof,
  // with thin aluminum rails crossing the curved glazing between them.
  bands: [
    { y: 5, h: 1.15, out: 0.17, mat: 'panel_red' },
    ...[6.16, 7.12, 9.2, 9.85, 11.73, 13.77].map(y => ({ y, h: 0.08, out: 0.12, mat: 'metal_silver' })),
    { top: 1, h: 1.08, out: 0.17, mat: 'panel_red' },
  ],
  fillet: 14,
};
LANDMARK_STYLES.push({
  re: /^Recreation Center$/,
  s: {
    vaultRoof: 'roof_silver_clean',
    splits: [{ a: [168.7, 319.2], b: [208.3, 296.6] }],
    cells: (x, z) => {
      // the block on the SE side of the cut line (toward the street corner)
      const side = (208.3 - 168.7) * (z - 319.2) - (296.6 - 319.2) * (x - 168.7);
      return side > 0 ? REC_PAVILION : null;
    },
  },
});

// ---- Vista Grande Dining Complex (Building 112, RNT Architects, 2020): two-storey contemporary
// California dining pavilion with deep cantilevered cedar-soffit overhanging roofs, wraparound
// shaded ground veranda & glass-railed upper balcony, floor-to-ceiling low-iron glazing, warm
// limestone piers, vertical cedar louver sunshades, crowning clerestory monitor, and rooftop solar PV.
LANDMARK_STYLES.push({
  re: /Vista Grande Dining Complex/i,
  s: { vistaGrande: 1, noLidar: 1, noUnits: 1, kind: 'academic', flatForce: 'roof_flat_new' },
});

// ---- yakʔitʸutʸu residence halls (Valerio Dewalt Train, 2018): 3-5 storey contemporary bars clad in
// crisp California alabaster-white architectural panels over warm sandstone-travertine bases with
// dark-bronze reveals, projecting horizontal sunshade eyebrows, cantilevered cedar-soffit entry
// canopies, rooftop solar PV arrays, and full-height glazed lounge "lanterns" framed in copper or
// bronze with angled laminated coloured glass fins (each hall has its own Chumash-landscape palette).
const YTT = {
  wall: 'ytt_white', pal: 0, panel: 0, modernPanel: 1, stone: 0, belt: 0, trim: 0, lites: 0, frame: 'dark',
  coping: 1, copingMat: 'bronze_dark', copingH: 0.18, copingD: 0.42, plinth: 1, plinthMat: 'vg_limestone',
  win: 'grid', winW: 2.35, winH: 1.58, winSpacing: 3.65, floorH: 3.18, recess: 0.34, parapet: 0.48,
  eyebrows: 1, eyebrowMat: 'bronze_dark', eyebrowOut: 0.56,
  entryCanopy: { w: 6.4, d: 2.5, y: 3.18 },
  roof: 'flat', noUnits: 1, solarRoof: 1, kind: 'dorm', flatForce: 'roof_flat_new',
};
const YTT_HALLS = {
  A: { baseH: 3.30, fins: ['fin_orange', 'fin_amber', 'fin_yellow'], frame: 'frame_copper', at: [[0.14, 1], [0.85, -1]] },
  B: { baseH: 3.30, fins: ['fin_green', 'fin_lime', 'fin_yellow'], frame: 'frame_bronze', at: [[0.14, -1], [0.83, 1]] },
  C: { baseH: 6.42, fins: ['fin_red', 'fin_orange', 'fin_amber'], frame: 'frame_copper', at: [[0.15, 1], [0.85, -1]] },
  D: { baseH: 6.42, fins: ['fin_teal', 'fin_green', 'fin_lime'], frame: 'frame_bronze', at: [[0.14, -1], [0.86, 1]] },
  E: { baseH: 3.30, fins: ['fin_amber', 'fin_yellow', 'fin_lime'], frame: 'frame_copper', at: [[0.18, 1], [0.82, -1]] },
  F: { baseH: 3.30, fins: ['fin_orange', 'fin_red', 'fin_amber'], frame: 'frame_bronze', at: [[0.13, 1], [0.85, -1]] },
  G: { baseH: 6.42, fins: ['fin_green', 'fin_teal', 'fin_yellow'], frame: 'frame_copper', at: [[0.14, -1], [0.85, 1]] },
};
for (const [k, H] of Object.entries(YTT_HALLS)) {
  LANDMARK_STYLES.push({
    re: new RegExp('^172' + k + ' '),
    s: {
      ...YTT,
      baseWall: 'ytt_sand', baseStone: 1,
      baseH: H.baseH,
      lanterns: H.at.map(([u, side]) => ({ u, side, w: 9.2, d: 3.0, fins: H.fins, frame: H.frame })),
    },
  });
}

// ---- yakʔitʸutʸu Welcome Center & Community Hall (172H) + Scout Coffee: contemporary low-slung
// California glass-and-cedar pavilions along Grand Ave with cantilevered wood-soffit overhanging roofs
LANDMARK_STYLES.push(
  {
    re: /^Welcome Center & Community Hall$/,
    s: {
      wall: 'vg_glass', win: 'curtain', winW: 1.55, winH: 3.1, winSpacing: 1.65, floorH: 4.3, pal: 0, panel: 0,
      recess: 0.08, parapet: 0.25, coping: 0, noUnits: 1, flatForce: 'roof_flat_new', kind: 'academic',
      woodCanopy: { out: 1.9, thick: 0.36, columns: 1 }, woodLouvers: 1, plinth: 1, plinthMat: 'vg_limestone',
    },
  },
  {
    re: /^Scout Coffee$/,
    s: {
      wall: 'vg_glass', win: 'curtain', winW: 1.5, winH: 3.0, winSpacing: 1.6, floorH: 4.0, pal: 0, panel: 0,
      recess: 0.08, parapet: 0.22, coping: 0, noUnits: 1, flatForce: 'roof_flat_new', kind: 'retail',
      woodCanopy: { out: 1.8, thick: 0.34, columns: 1 }, woodLouvers: 1, plinth: 1, plinthMat: 'vg_limestone',
    },
  },
  {
    re: /^Parking Structure 131$/,
    s: {
      wall: 'concrete_cream', pal: 0, panel: 1, coping: 1, copingMat: 'bronze_dark', copingH: 0.28, copingD: 0.55,
      fins: 3.4, finMat: 'bronze_dark', finDepth: 0.32, finW: 0.14,
      bands: [{ y: 0, top: 1, h: 0.9, out: 0.14, mat: 'bronze_dark' }],
      solarRoof: 1, noUnits: 1, flatForce: 'roof_flat_new',
    },
  },
);

// ---- Construction Innovations Center (2008): a pale-blue glass wing with horizontal sunshades under a
// thin floating roof plane, a sand-coloured block with tall strip windows, and a silver metal end, with
// an exposed-steel breezeway at the junction of the glass wing and the rest of the bar.
const CIC_GLASS = {
  wall: 'pac_glass', win: 'curtain', winW: 1.5, winH: 2.6, winSpacing: 1.6, floorH: 4.4, pal: 0, panel: 0, lites: 0, trim: 0,
  recess: 0.08, parapet: 0.3, coping: 0, canopy: 1, canopyLift: 1.8, canopyOut: 3.2, noUnits: 1,
  bands: [2.9, 7.3, 11.7].map((y) => ({ y, h: 0.12, out: 1.1, mat: 'metal_silver' })),
};
const CIC_SAND = {
  wall: 'stucco_sand', pal: 3, panel: 1, lites: 0, trim: 0, belt: 0, frame: 'dark',
  win: 'grid', winW: 1.7, winH: 3.5, winSpacing: 6.2, floorH: 4.4, recess: 0.35, parapet: 0.5, coping: 1,
};
const CIC_METAL = { wall: 'metal_silver', pal: 0, win: 'ribbon', winSpacing: 3.0, floorH: 4.4, recess: 0.2, panel: 0, coping: 1 };
const CIC_A = [-151.5, 141.6], CIC_B = [-145.7, 161.2];
LANDMARK_STYLES.push({
  re: /^Construction Innovations Center$/,
  s: {
    passages: [{ a: CIC_A, b: CIC_B, w: 5.0, h: 4.4 }],
    splits: [{ a: [-118, 160], b: [-113.6, 179.5] }],
    cells: (x, z, lift) => {
      if (lift) return { ...CIC_METAL, wall: 'metal_dark', win: 'ribbon', bands: [{ y: 5.45, h: 0.08, out: 1.3, mat: 'rail' }, { y: 9.85, h: 0.08, out: 1.3, mat: 'rail' }, { y: 4.4, h: 0.25, out: 1.4, mat: 'metal_silver' }, { y: 8.8, h: 0.25, out: 1.4, mat: 'metal_silver' }] };   // steel walkway decks + top rails
      const side = (CIC_B[0] - CIC_A[0]) * (z - CIC_A[1]) - (CIC_B[1] - CIC_A[1]) * (x - CIC_A[0]);
      if (side > 0) return CIC_GLASS;           // west of the junction
      return x < -116 ? CIC_SAND : CIC_METAL;
    },
  },
});

// ---- Robert E. Kennedy Library (Marquis, 1977; Miller Hull renovation 2025): five storeys of pale
// cast-in-place concrete. Every floor is a deep spandrel band under a ribbon of glass shaded by
// closely spaced concrete fins; the upper floors step back in terraces on the north and east sides and
// around the central courtyard (plate outlines measured from the 2018 LiDAR, in a building-aligned frame).
{
  const FH = 4.45, L = (k) => k * FH;
  const lib = { wall: 'concrete_cream', spacing: 1.5, fins: { d: 0.6, w: 0.22, from: 1.3 }, recess: 0.35 };
  // CalPoly94/95: the transom sits behind the concrete blades, with a projecting sill below.
  const libraryBands = (floor, capHeight = 1) => [
    { y: L(floor) - 0.35, h: 1.65, out: 0.6 },
    { y: L(floor) + 1.30, h: 0.07, out: 0.67, mat: 'coping' },
    { y: L(floor) + FH * 0.72, h: 0.09, out: 0.16, mat: 'frame_bronze' },
    { y: L(floor + 1) - 0.05, h: capHeight, out: 0.5 },
  ];
  const court = [[-22, 6], [16, 6], [16, 26], [-22, 26]];
  LANDMARK_STYLES.push({
    re: /^Robert E\. Kennedy Library$/,
    s: {
      plateFrame: { o: [-215.1, -135.9], ang: -0.2237 }, plateSeed: 0.72, flatMat: 'roof_flat_c',
      plates: [
        // ground floor: glazing set back behind square columns
        { ...lib, poly: 'footprint', holes: 'footprint', y0: 0, y1: L(1), inset: 3.0, win: 'storefront', spacing: 3.75, fins: null, columns: { sp: 7.5, w: 0.8 } },
        { ...lib, poly: [[-44.3, -23.5], [33.2, -23.5], [33.5, -17.4], [31.8, -14.2], [31.9, 3.6], [39.7, 3.9], [39.7, 38.3], [-44.3, 38.6]], holes: 'footprint',
          y0: L(1), y1: L(2), soffit: 1, bands: libraryBands(1) },
        { ...lib, poly: [[-42, -18.5], [30, -18.5], [30, 6], [37.5, 6], [37.5, 38.5], [-42, 38.5]], holes: [[[-18, 10], [14, 10], [14, 26], [-18, 26]]],
          y0: L(2), y1: L(3), bands: libraryBands(2) },
        { ...lib, poly: [[-42, -18.5], [-30, -18.5], [-30, -14], [18, -14], [18, -18.5], [30, -18.5], [30, 6], [34, 6], [34, 38.5], [-42, 38.5]], holes: [court],
          y0: L(3), y1: L(4), bands: libraryBands(3) },
        { ...lib, poly: [[-42, -14], [30, -14], [30, 38.5], [-42, 38.5]], holes: [court], y0: L(4), y1: L(5), bands: libraryBands(4, 1.3) },
        // solid stair towers on the north face
        { wall: 'concrete_cream', win: 'none', poly: [[-28.7, -19.5], [-24, -19.5], [-24, -13.5], [-28.7, -13.5]], y0: L(2), y1: L(5) + 1.3 },
        { wall: 'concrete_cream', win: 'none', poly: [[12.5, -19.5], [18.4, -19.5], [18.4, -13.5], [12.5, -13.5]], y0: L(2), y1: L(5) + 1.3 },
      ],
    },
  });
}

// ---- Bonderson Projects Center (2007): low gold slate-panel blocks around a work yard, tall dark-framed
// glazing, and thin flat roofs floating past the walls on slim steel posts. Outlines from the LiDAR.
{
  const bp = { wall: 'ochre_panel', panel: 1, win: 'grid', winW: 2.6, winH: 2.7, spacing: 4.4, recess: 0.3, seed: 0.75 };
  const upper = [[-31.6, -9.1], [-13.4, -9.2], [-13.4, -14], [23.9, -14.3], [23.9, 5], [-11, 5], [-11, 16.4], [-31.6, 16.4]];
  const roof = (poly, y, out) => ({ wall: 'metal_dark', win: 'none', poly, y0: y, y1: y + 0.28, inset: -out, roof: 'roof_metal_silver', soffit: 1,
    columns: { sp: 6.5, w: 0.16, from: 0, out: out - 0.5, mat: 'rail' } });
  LANDMARK_STYLES.push({
    re: /^Bonderson Projects Center$/,
    s: {
      plateFrame: { o: [-253.4, -202.2], ang: -0.2237 }, plateSeed: 0.75,
      plates: [
        { ...bp, poly: 'footprint', y0: 0, y1: 4.5, winH: 3.0, bands: [{ y: 4.5 - 0.1, h: 0.5, out: 0.12, mat: 'metal_dark' }] },
        { ...bp, poly: upper, y0: 4.5, y1: 8.9, bands: [{ y: 8.9 - 0.25, h: 0.45, out: 0.12, mat: 'metal_dark' }] },
        // glazed corner on the plaza (north-east) end of the north bar
        { wall: 'pac_glass', win: 'curtain', winW: 1.5, winH: 3.2, spacing: 1.6, floorH: 4.4, poly: [[15, -14.6], [24.3, -14.6], [24.3, 5.3], [15, 5.3]], y0: 0, y1: 8.6, recess: 0.1 },
        roof(upper, 9.7, 2.6),
        // lower floating roof over the single-storey south and east wings
        roof([[-11, 5], [22.7, 5], [22.7, 21.2], [-26.8, 21.6], [-26.8, 16.4], [-11, 16.4]], 5.2, 1.8),
      ],
    },
  });
  // the rest of the Engineering Plaza group shares the gold panels and floating sun canopies
  LANDMARK_STYLES.push({ re: /^Advanced Technologies Laboratory$/, s: { wall: 'ochre_panel', panel: 1, stone: 0, pal: 0, frame: 'dark', trim: 0, belt: 0, canopyLift: 1.6, canopyOut: 2.4 } });
  // Building 41 complex (reference/photos/BrownEng.JPG): pale grey concrete block, a long smoked-glass curtain wall
  // and dark grey metal. 41-A Grant M. Brown Engineering takes the dark glass; 41-B Baldwin and Mary Reinhold Aerospace
  // Engineering Laboratories (wind tunnel labs) is modelled as the block-and-dark-metal part of the same complex.
  // Carry the curved glazing through both storeys. The stepped upper LiDAR
  // contour sits back from the surveyed wall and would break the reflection.
  const north = [[-443.7, -216.5], [-434.4, -217.3], [-420.6, -220], [-406.5, -224.3], [-395, -228.8], [-384.3, -233.5]];
  const glazing = [];
  for (let i = 1; i < north.length; i++) {
    const [x, z] = north[i - 1], [ex, ez] = north[i];
    const ang = Math.atan2(ez - z, ex - x);
    const w = Math.hypot(ex - x, ez - z);
    const c = [(x + ex) / 2 - 1.25 * Math.sin(ang), (z + ez) / 2 + 1.25 * Math.cos(ang)];
    glazing.push({ c, w: w + 0.06, ang, d: 3.12, h: 8.65, mat: 'dark_glass', win: 'curtain', floorH: 4.32, coping: 0 });
    // Thin aluminium rails at the transoms and slab line.
    for (const y of [2.38, 4.32, 6.70, 8.65]) {
      glazing.push({ c, w: w + 0.08, ang, d: 3.26, y0: y, h: y + 0.06, mat: 'metal_silver', win: 'none', coping: 0 });
    }
  }
  // Pale end returns face across the path at either end of the glass.
  for (const [x, z, ang] of [[-443.7, -216.5, 1.48], [-384.3, -233.5, 1.095]]) {
    glazing.push({ c: [x + 1.6 * Math.cos(ang), z + 1.6 * Math.sin(ang)], ang, w: 3.96, d: 0.55,
      y0: -0.6, h: 8.81, mat: 'concrete_cream', win: 'none', coping: 0 });
  }
  LANDMARK_STYLES.push({ re: /^Brown Engineering$/, s: { boxes: glazing, wall: 'dark_glass', win: 'curtain', winW: 1.5, winH: 2.4, winSpacing: 1.5, floorH: 3.9, pal: 0, panel: 0, stone: 0,
    trim: 0, belt: 0, lites: 0, parapet: 0.4, coping: 1, bands: [{ y: 0, top: 1, h: 0.6, out: 0.1, mat: 'metal_dark' }] } });
  // Screen the high lab windows along the east wall. Follow the seven
  // window bays between the footprint's north-east and south-east corners.
  const labScreens = [];
  for (let i = 0; i < 7; i++) {
    const t = (i + 0.5) / 7;
    labScreens.push({ c: [-419 + 9.6 * t, -179.7 + 42.3 * t], ang: Math.atan2(42.3, 9.6),
      w: 2.4, d: 0.34, y0: 4.24, h: 5.26, mat: 'metal_dark', win: 'none', coping: 0,
      louverFaces: [0], louvers: 0.26, louverFrom: 0.08 });
  }
  LANDMARK_STYLES.push({ re: /^Reinhold Aerospace/, s: { boxes: labScreens, wall: 'concrete_light', roof: 'flat', stone: 1, panel: 0, pal: 0, frame: 'dark', trim: 0, belt: 0, lites: 0,
    win: 'grid', winW: 1.7, winH: 1.5, winSpacing: 6.5, floorH: 3.9, recess: 0.3, parapet: 0.5, coping: 0,
    bands: [{ y: 0, top: 1, h: 1.5, out: 0.12, mat: 'metal_dark' }] } });
  // Engineering IV (AC Martin, 2007; Aerospace + Mechanical): long bars of silver corrugated metal with ribbon windows
  // over a gold base storey, under tall steel sun canopies
  LANDMARK_STYLES.push({ re: /^Engineering IV$/, s: { wall: 'metal_silver', panel: 0, stone: 0, pal: 0, frame: 'dark', trim: 0, belt: 0, win: 'ribbon', winSpacing: 3.0,
    brickBase: 1, baseMat: 'ochre_panel', tierWall: 'ochre_panel', tierBlank: 0, canopyLift: 2.4, canopyOut: 2.8 } });
}

// ---- Aero Hangar: the north-east gable gets a hangar-door track and six sliding leaves
// (door side assumed from the apron / parking layout; the vault itself is measured by LiDAR)
{
  // The mapped wall runs slightly oblique to the vault. Seat the door
  // frame beyond both surfaces so the outer leaves stay visible.
  const ang = 2.2944 - Math.PI / 2;
  const ca = Math.cos(ang), sa = Math.sin(ang);
  const box = (off, w, y0, h, d, mat = 'metal_dark') => ({
    c: [-299.41 + sa * 15.25 + ca * off, -543.17 - ca * 15.25 + sa * off],
    w, d, y0, h, ang, mat, win: 'none', coping: 0, roofMat: 'roof_metal_silver',
  });
  const doors = [box(0, 22.5, 6.2, 6.65, 1.25), box(0, 22.5, 0, 0.12, 1.1)];
  const bay = 22 / 6;
  for (let i = 0; i < 6; i++) {
    const x = (i - 2.5) * bay;
    doors.push(box(x, bay - 0.08, 0.1, 6.2, 0.64 + (i % 2) * 0.12, 'metal_silver'));
    doors.push({ ...box(x, 3, 2.82, 3.82, 0.88, 'dark_glass'), win: 'curtain', floorH: 2.35 });
  }
  for (let i = 0; i <= 6; i++) doors.push(box(i * bay - 11, 0.13, 0, 6.2, 0.96));
  LANDMARK_STYLES.push({ re: /^Aero Hang[ae]r$/, s: { boxes: doors } });
}

export function applyLandmarkStyle(b) {
  if (!b.n || b._lmDone) return;
  b._lmDone = true;
  for (const L of LANDMARK_STYLES) if (L.re.test(b.n)) Object.assign(b.s, L.s);
}
