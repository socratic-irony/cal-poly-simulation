// Dexter Lawn photo and the 2017 entrance close-up in reference/photos.
// Local +v points out onto the lawn. The two south gables run across the
// long axis inferred by the automatic roof fitter. Heights follow the LiDAR.
const ang = Math.atan2(-6.3, 27.5);
const ux = Math.cos(ang), uz = Math.sin(ang);
const point = (u, v) => [-209.35 + u * ux - v * uz, -13.75 + u * uz + v * ux];
const wing = (u, v, hw, hd, eave, pitch) => ({
  rect: [...point(u, v), hw, hd, ang], eave, pitch,
});
const boxes = [];
function block(u, v, w, d, y0, h, mat, win = 'none') {
  boxes.push({ c: point(u, v), w, d, ang, y0, h, mat, win, coping: 0, spacing: 1.15, floorH: 2.6 });
}

// Buff masonry surround with a deep shadow at the head, transom and landing.
block(0, 0.9, 6.4, 2, -1, 1.62, 'concrete_board');
block(0, 0.11, 5.3, 0.24, 1.62, 6.85, 'dark_glass', 'curtain');
for (const side of [-1, 1]) {
  block(side * 2.88, 0.61, 0.62, 1.25, 1.62, 6.85, 'vg_limestone');
  block(side * 1.18, 0.26, 0.08, 0.1, 1.62, 4.1, 'metal_silver');
}
block(0, 0.61, 6.38, 1.25, 6.85, 7.54, 'vg_limestone');
block(0, 0.26, 5.2, 0.1, 4.1, 4.19, 'metal_silver');

// The east reading room has a single tall, tripartite window and a chimney.
const east = 32.95;
block(east, 12.86, 6.1, 0.44, 3.9, 8.1, 'vg_limestone');
block(east, 13.1, 5.58, 0.14, 4.16, 7.84, 'dark_glass', 'curtain');
for (const offset of [-0.93, 0.93]) block(east + offset, 13.2, 0.19, 0.16, 4.1, 7.9, 'vg_limestone');
for (let i = 1; i < 6; i++) block(east, 13.2, 5.6, 0.14, 4.16 + i * 0.61, 4.23 + i * 0.61, 'metal_bronze');
block(east - 3, 1, 1.45, 2.1, 9, 14.8, 'vg_limestone');

export const dexter47Styles = [
  {
    re: /^Walter F\. Dexter Building$/,
    s: {
      pal: 1, belt: 0, trim: 0, winSpacing: 4, winW: 1.5, winH: 2.3, recess: 0.34,
      noLidar: true, roof: 'flat', h: 9.5, floors: 2, floorH: 4.65, parapet: 0,
      roofWings: [
        wing(0, -14.2, 14.1, 14.2, 9.5, 0.335),
        wing(east, -2, 6.65, 14.7, 9.5, 0.38),
        wing(-19.5, -10, 5.1, 11.4, 9.5, 0.38),
        wing(20, -6, 6.2, 8.65, 9.5, 0.36),
      ],
      boxes,
      stairs: [{ a: point(0, 4.95), b: point(0, 1.88), w: 5.25, rise: 1.62, mat: 'brick_brown' }],
      fixedEntry: {
        sign: { x: -209.35, z: -13.75, ux: -ux, uz: -uz, nx: -uz, nz: ux, out: 1.24, y: 6.92, name: 'Dexter Building (34)' },
        door: point(0, 5),
      },
    },
  },
  {
    // Building 47, Faculty Offices North. Preserve the stepped height of all
    // three measured bars and give the narrow courts a continuous shade line.
    re: /^Faculty Offices North$/,
    s: {
      noUnits: true, // The roof fitter classified entire upper-floor bays as rooftop equipment.
      pal: 1, belt: 0, trim: 0, lites: 0, frame: 'dark', floorH: 3.35,
      winSpacing: 2.85, winW: 1.76, winH: 1.55, recess: 0.33,
      bands: [
        { y: 2.68, h: 0.16, out: 0.62, mat: 'concrete_cream' },
        { top: 1, h: 0.22, out: 0.22, mat: 'metal_bronze' },
      ],
      plinth: 1, plinthMat: 'concrete_board',
      entryCanopy: { w: 4.4, d: 1.9, y: 2.83 },
    },
  },
];
