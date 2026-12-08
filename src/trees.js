import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { rng, pointInRing, clamp, loadPBR } from './util.js';
import { SPLAT } from './ground.js';
const TREE_R0 = Number(new URLSearchParams(location.search).get('treer') ?? 95);
const TREE_R1 = Number(new URLSearchParams(location.search).get('treer1') ?? 330);

// ------------------------------------------------------------------ occupancy (where trees must not go)
export function buildOccupancy(data, canvasA) {
  const cell = 2;
  const size = Math.round((2 * SPLAT.half) / cell);
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, size, size);
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(canvasA, 0, 0, size, size);
  const X = (x) => (x - SPLAT.cx + SPLAT.half) / cell;
  const Z = (z) => (z - SPLAT.cz + SPLAT.half) / cell;
  ctx.fillStyle = '#fff'; ctx.strokeStyle = '#fff'; ctx.lineWidth = 3.2 / cell; ctx.lineJoin = 'round';
  for (const b of data.buildings) {
    ctx.beginPath();
    for (let i = 0; i < b.p.length; i += 2) (i === 0 ? ctx.moveTo : ctx.lineTo).call(ctx, X(b.p[i]), Z(b.p[i + 1]));
    ctx.closePath(); ctx.fill(); ctx.stroke();
  }
  // water
  ctx.fillStyle = '#fff';
  for (const a of data.areas) {
    if (a.k !== 'water' && a.k !== 'pool' && a.k !== 'parking' && a.k !== 'plaza') continue;
    ctx.beginPath();
    for (const r of a.rings) { for (let i = 0; i < r.length; i += 2) (i === 0 ? ctx.moveTo : ctx.lineTo).call(ctx, X(r[i]), Z(r[i + 1])); ctx.closePath(); }
    ctx.fill('evenodd');
  }
  const img = ctx.getImageData(0, 0, size, size).data;
  const grid = new Uint8Array(size * size);
  for (let i = 0; i < size * size; i++) grid[i] = img[i * 4] + img[i * 4 + 1] + img[i * 4 + 2] > 110 ? 1 : 0;
  return {
    blocked(x, z) {
      const gx = Math.floor(X(x)), gz = Math.floor(Z(z));
      if (gx < 0 || gz < 0 || gx >= size || gz >= size) return false;
      return grid[gz * size + gx] === 1;
    },
    mark(x, z) { // claim a cell so other trees keep their distance
      const gx = Math.floor(X(x)), gz = Math.floor(Z(z));
      if (gx < 0 || gz < 0 || gx >= size || gz >= size) return;
      grid[gz * size + gx] = 1;
    },
  };
}

// ------------------------------------------------------------------ high-res botanical leaf sprig textures + normal maps
// Generates a 1024x1024 RGBA diffuse texture (with colour-bled alpha edges to eliminate dark mip outlines)
// AND a matching 1024x1024 tangent-space normal map so individual leaves catch crisp sunlit highlights.
function leafTexture(palette, { n = 150, leaf = [10, 22], width = [5, 10], seed = 1, style = 'oak', twigCol = '#4a3d2e', blossom = null } = {}) {
  const S = 1024;
  const c = document.createElement('canvas'); c.width = c.height = S;
  const ctx = c.getContext('2d');
  // normal-map canvas: encodes per-leaf orientation tilt (R=nx, G=ny, B=nz) for crisp sunlit leaf glints
  const nc = document.createElement('canvas'); nc.width = nc.height = S;
  const nctx = nc.getContext('2d');
  nctx.fillStyle = 'rgb(128,128,255)';
  nctx.fillRect(0, 0, S, S);

  const r = rng(seed);
  const SZ = 3.15;
  const COUNT = Math.round(n * 1.9);
  ctx.clearRect(0, 0, S, S);

  // Build organic branching twig skeleton across 6-8 offset sprig lobes so cards read as real leafy boughs
  const lobes = [];
  const nLobes = style === 'euc' ? 8 : style === 'conifer' ? 7 : 6;
  const cx0 = S * 0.5, cy0 = S * 0.56;
  for (let k = 0; k < nLobes; k++) {
    const ang = (k / nLobes) * Math.PI * 2 + (r() - 0.5) * 0.65;
    const dist = S * (0.14 + r() * 0.22);
    const lx = cx0 + Math.cos(ang) * dist, ly = cy0 + Math.sin(ang) * dist - S * 0.04;
    lobes.push({ cx: lx, cy: ly, s: S * (0.075 + 0.055 * r()), e: style === 'euc' ? 1.15 + 0.55 * r() : 0.65 + 0.75 * r(), a: ang });
  }

  // Draw woody twigs connecting centre to each lobe + forked sub-twigs
  ctx.strokeStyle = twigCol;
  ctx.lineCap = 'round';
  for (const L of lobes) {
    ctx.lineWidth = style === 'euc' ? 3.5 : 5.0;
    ctx.beginPath();
    ctx.moveTo(cx0, cy0 + S * 0.10);
    const mx = (cx0 + L.cx) * 0.5 + (r() - 0.5) * 55;
    const my = (cy0 + L.cy) * 0.5 + (r() - 0.5) * 55;
    ctx.quadraticCurveTo(mx, my, L.cx, L.cy);
    ctx.stroke();
    // 2 fine forked twiglets per lobe
    for (let f = 0; f < 2; f++) {
      const fa = L.a + (f ? 0.55 : -0.55) + (r() - 0.5) * 0.3;
      const fl = L.s * (0.8 + r() * 0.5);
      ctx.lineWidth = 2.6;
      ctx.beginPath(); ctx.moveTo(L.cx, L.cy); ctx.lineTo(L.cx + Math.cos(fa) * fl, L.cy + Math.sin(fa) * fl); ctx.stroke();
    }
  }

  const drawLeaf = (g, ng, x, y, l, w, ang, col, veinCol, leafStyle) => {
    g.save(); g.translate(x, y); g.rotate(ang);
    g.fillStyle = col;
    if (leafStyle === 'euc') {
      // curved sickle-shaped drooping eucalyptus leaf
      const curve = l * 0.16;
      g.beginPath();
      g.moveTo(-l * 0.5, 0);
      g.quadraticCurveTo(0, -w * 0.85 - curve, l * 0.5, -curve * 0.4);
      g.quadraticCurveTo(0, w * 0.55 - curve * 0.5, -l * 0.5, 0);
      g.fill();
    } else if (leafStyle === 'conifer') {
      // feathery needle fan (5 slender radiating needles per tuft)
      g.strokeStyle = col; g.lineWidth = Math.max(2.0, w * 0.24); g.lineCap = 'round';
      for (let j = -2; j <= 2; j++) {
        const na = j * 0.24;
        const nl = l * (1.0 - Math.abs(j) * 0.14);
        g.beginPath(); g.moveTo(-l * 0.25, 0); g.lineTo(-l * 0.25 + Math.cos(na) * nl, Math.sin(na) * nl); g.stroke();
      }
    } else if (leafStyle === 'decid') {
      // broader pointed/lobed broadleaf (sycamore/maple feel)
      g.beginPath();
      g.moveTo(-l * 0.48, 0);
      g.bezierCurveTo(-l * 0.18, -w * 0.72, l * 0.22, -w * 0.58, l * 0.52, 0);
      g.bezierCurveTo(l * 0.22, w * 0.58, -l * 0.18, w * 0.72, -l * 0.48, 0);
      g.fill();
      if (l > 22) {
        g.strokeStyle = veinCol; g.lineWidth = 1.4;
        g.beginPath(); g.moveTo(-l * 0.40, 0); g.lineTo(l * 0.38, 0); g.stroke();
      }
    } else {
      // cupped elliptical oak / shrub leaf with subtle pointed tip & midrib
      g.beginPath();
      g.moveTo(-l * 0.48, 0);
      g.bezierCurveTo(-l * 0.22, -w * 0.62, l * 0.24, -w * 0.55, l * 0.50, 0);
      g.bezierCurveTo(l * 0.24, w * 0.55, -l * 0.22, w * 0.62, -l * 0.48, 0);
      g.fill();
      if (l > 20) {
        g.strokeStyle = veinCol; g.lineWidth = 1.2;
        g.beginPath(); g.moveTo(-l * 0.38, 0); g.lineTo(l * 0.36, 0); g.stroke();
      }
    }
    g.restore();

    // Paint subtle per-leaf tilt into normal map (cupped leaf orientation)
    const tilt = 0.42;
    const nx = Math.round(128 + Math.cos(ang) * tilt * 127);
    const ny = Math.round(128 + Math.sin(ang) * tilt * 127);
    ng.save(); ng.translate(x, y); ng.rotate(ang);
    ng.fillStyle = `rgb(${nx},${ny},232)`;
    ng.beginPath(); ng.ellipse(0, 0, l * 0.46, Math.max(2.5, w * 0.45), 0, 0, Math.PI * 2); ng.fill();
    ng.restore();
  };

  for (let pass = 0; pass < 3; pass++) {
    for (let i = 0; i < COUNT; i++) {
      const L = lobes[Math.floor(r() * lobes.length)];
      const g1 = Math.sqrt(-2 * Math.log(Math.max(1e-4, r()))), g2 = r() * Math.PI * 2;
      const gx = g1 * Math.cos(g2), gy = g1 * Math.sin(g2) * L.e, ca = Math.cos(L.a), sa = Math.sin(L.a);
      const x = L.cx + (gx * ca - gy * sa) * L.s, y = L.cy + (gx * sa + gy * ca) * L.s;
      if (x < 26 || y < 26 || x > S - 26 || y > S - 26) continue;
      const d = Math.min(1, g1 / 2.2) * S * 0.48;
      const l = (leaf[0] + r() * (leaf[1] - leaf[0])) * SZ;
      const w = (width[0] + r() * (width[1] - width[0])) * SZ;
      const k = pass === 0 ? r() * 0.38 : pass === 1 ? 0.30 + r() * 0.42 : 0.60 + r() * 0.40;
      const hl = (1 - y / S) * 0.34 * (pass / 2);
      const rim = Math.pow(d / (S * 0.48), 1.45) * 0.30;
      const ci = Math.min(palette.length - 1, Math.floor(clamp(k * (1 - 0.45 * rim) + hl + rim, 0, 0.999) * palette.length));
      const col = palette[ci];
      const veinCol = palette[Math.min(palette.length - 1, ci + 1)];
      const ang = style === 'euc'
        ? Math.PI * 0.5 + (r() - 0.5) * 1.15                           // drooping vertically
        : Math.atan2(y - L.cy, x - L.cx) + (r() - 0.5) * 1.4;          // radiating organically from twig
      drawLeaf(ctx, nctx, x, y, l, w, ang, col, veinCol, style);
    }
  }
  // optional subtle ornamental blossoms on shrubs
  if (blossom) {
    for (let i = 0; i < 42; i++) {
      const L = lobes[Math.floor(r() * lobes.length)];
      const x = L.cx + (r() - 0.5) * L.s * 2.2, y = L.cy + (r() - 0.5) * L.s * 2.2;
      if (x < 30 || y < 30 || x > S - 30 || y > S - 30) continue;
      ctx.fillStyle = blossom[Math.floor(r() * blossom.length)];
      ctx.beginPath(); ctx.arc(x, y, 4 + r() * 4.5, 0, Math.PI * 2); ctx.fill();
    }
  }

  const diffTex = bleedTexture(ctx.getImageData(0, 0, S, S), S);
  const norTex = new THREE.CanvasTexture(nc);
  norTex.colorSpace = THREE.NoColorSpace;
  norTex.wrapS = norTex.wrapT = THREE.RepeatWrapping;
  norTex.anisotropy = 4;
  diffTex.userData.normalMap = norTex;
  return diffTex;
}

// Transparent canvas pixels are black; mipmapping averaged that black into the leaf edges, which the alpha test then
// showed as dark scribbled crown outlines. Fill every transparent texel with the nearby leaf colour (alpha stays 0)
// and upload as a DataTexture so the colour survives (a 2D canvas can't hold colour at alpha 0).
function bleedTexture(img, S) {
  const d = img.data, n = S * S;
  const rA = new Float32Array(n), gA = new Float32Array(n), bA = new Float32Array(n), aA = new Float32Array(n);
  let mr = 0, mg = 0, mb = 0, ma = 0;
  for (let i = 0, q = 0; i < n; i++, q += 4) {
    const a = d[q + 3] * (1 / 255);
    rA[i] = d[q] * a; gA[i] = d[q + 1] * a; bA[i] = d[q + 2] * a; aA[i] = a;
    mr += rA[i]; mg += gA[i]; mb += bA[i]; ma += a;
  }
  const R = S >= 1024 ? 14 : 10, tmp = new Float32Array(n);
  const mask = S - 1;
  for (const A of [rA, gA, bA, aA]) {
    for (let y = 0; y < S; y++) {
      const row = y * S; let sum = 0;
      for (let k = -R; k <= R; k++) sum += A[row + ((k + S) & mask)];
      for (let x = 0; x < S; x++) { tmp[row + x] = sum; sum += A[row + ((x + R + 1) & mask)] - A[row + ((x - R + S) & mask)]; }
    }
    for (let x = 0; x < S; x++) {
      let sum = 0;
      for (let k = -R; k <= R; k++) sum += tmp[((k + S) & mask) * S + x];
      for (let y = 0; y < S; y++) { A[y * S + x] = sum; sum += tmp[((y + R + 1) & mask) * S + x] - tmp[((y - R + S) & mask) * S + x]; }
    }
  }
  const fr = mr / Math.max(ma, 1), fg = mg / Math.max(ma, 1), fb = mb / Math.max(ma, 1);
  const out = new Uint8Array(n * 4);
  for (let y = 0; y < S; y++) {
    const srcRow = y * S, dstRow = (S - 1 - y) * S;
    for (let x = 0; x < S; x++) {
      const i = srcRow + x, q = i * 4, o = (dstRow + x) * 4;
      const a = d[q + 3];
      if (a > 0) { out[o] = d[q]; out[o + 1] = d[q + 1]; out[o + 2] = d[q + 2]; }
      else if (aA[i] > 1e-3) { const inv = 1 / aA[i]; out[o] = rA[i] * inv; out[o + 1] = gA[i] * inv; out[o + 2] = bA[i] * inv; }
      else { out[o] = fr; out[o + 1] = fg; out[o + 2] = fb; }
      out[o + 3] = a;
    }
  }
  const t = new THREE.DataTexture(out, S, S, THREE.RGBAFormat);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

// opaque, blotchy leaf-mass texture for the solid core inside each crown
function coreTexture(palette, seed = 1) {
  const S = 512, c = document.createElement('canvas'); c.width = c.height = S;
  const ctx = c.getContext('2d'); const r = rng(seed);
  ctx.fillStyle = palette[1]; ctx.fillRect(0, 0, S, S);
  for (let i = 0; i < 1600; i++) {
    ctx.fillStyle = palette[Math.floor(r() * palette.length)];
    const x = r() * S, y = r() * S, w = 8 + r() * 16, h = 4 + r() * 9, a = r() * 3.14;
    for (const ox of [-S, 0, S]) for (const oy of [-S, 0, S]) { ctx.save(); ctx.translate(x + ox, y + oy); ctx.rotate(a); ctx.beginPath(); ctx.ellipse(0, 0, w / 2, h / 2, 0, 0, 6.2832); ctx.fill(); ctx.restore(); }
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4;
  return t;
}

// High-res 1024x256 pinnate palm frond with curved rachis, 110+ arching leaflets, sun highlights & edge bleed
function frondTexture(seed = 3) {
  const W = 1024, H = 256;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const ctx = c.getContext('2d'); const r = rng(seed);
  ctx.clearRect(0, 0, W, H);
  // woody pale-olive central rachis tapering toward tip
  for (let x = 0; x < W - 8; x += 12) {
    const t = x / W;
    ctx.strokeStyle = t < 0.25 ? '#6d6e3a' : '#4a6928';
    ctx.lineWidth = Math.max(2.2, 10 * (1 - t * 0.78));
    ctx.beginPath(); ctx.moveTo(x, H * 0.5); ctx.lineTo(x + 14, H * 0.5); ctx.stroke();
  }
  const nLeaflets = 118;
  const greens = ['#33501c', '#3f6222', '#4c7429', '#5a8632', '#6a983b', '#7ba644'];
  for (let i = 0; i < nLeaflets; i++) {
    const u = i / (nLeaflets - 1);
    const x = 32 + u * (W - 52);
    // silhouette envelope: narrow near petiole base, widest around 25-65%, tapering cleanly to tip
    const env = Math.sin(Math.pow(u, 0.72) * Math.PI) * 0.92 + 0.08 * (1 - u);
    for (const s of [-1, 1]) {
      if (r() < 0.05) continue;                                        // natural wind-torn gap
      const len = H * 0.47 * env * (0.82 + r() * 0.24);
      const sweep = 26 + u * 36 + (r() - 0.5) * 14;
      const dryTip = r() < 0.07;
      const col = dryTip ? '#8a8244' : greens[Math.floor(clamp(u * 0.4 + r() * 0.7, 0, 0.999) * greens.length)];
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.moveTo(x - 3, H * 0.5);
      ctx.quadraticCurveTo(x + sweep * 0.45, H * 0.5 + s * len * 0.52, x + sweep, H * 0.5 + s * len);
      ctx.quadraticCurveTo(x + sweep * 0.45 + 6, H * 0.5 + s * len * 0.46, x + 5, H * 0.5);
      ctx.fill();
    }
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

// ------------------------------------------------------------------ species geometry (unit = metres for a nominal tree)
function crownGeometry({ clumps, centerY, rx, ry, rz, size, seed, shell = 0.6, cone = false, height = 1 }) {
  const r = rng(seed);
  const pos = [], nor = [], uv = [], idx = [], colArr = [];
  for (let i = 0; i < clumps; i++) {
    let px, py, pz;
    for (;;) {
      px = r() * 2 - 1; py = r() * 2 - 1; pz = r() * 2 - 1;
      const d = px * px + py * py + pz * pz;
      if (d <= 1 && d > 0.1) { const k = Math.pow(d, 0.5 - shell * 0.5) / Math.sqrt(d); px *= k * 0.0 + 1; break; }
    }
    // push outwards: renormalise radius toward shell
    const len = Math.hypot(px, py, pz) || 1;
    const rad = Math.pow(r(), 1 - shell) * 0.9 + 0.1;
    px = (px / len) * rad; py = (py / len) * rad; pz = (pz / len) * rad;
    let cx, cy, cz, sz;
    if (cone) {
      const t = r();                               // 0 bottom .. 1 top
      const rr = (1 - t) * rx * (0.55 + 0.45 * r());
      const a = r() * Math.PI * 2;
      cx = Math.cos(a) * rr; cz = Math.sin(a) * rr; cy = centerY - ry + t * 2 * ry;
      sz = size * (1 - t * 0.55);
    } else {
      cx = px * rx * 0.86; cy = centerY + py * ry * 0.9; cz = pz * rz * 0.86; sz = size * (0.8 + r() * 0.5);
    }
    // orientation: tangent to the crown surface (normal points outward), with a little jitter
    let nx = cx / Math.max(rx, 0.1) + (r() - 0.5) * 0.7, ny = Math.max(-0.25, Math.min(0.62, (cy - centerY) / Math.max(ry, 0.1) * 0.55 + 0.05 + (r() - 0.5) * 0.5)), nz = cz / Math.max(rz, 0.1) + (r() - 0.5) * 0.7;
    if (cone) { const hl = Math.hypot(cx, cz) || 1; nx = cx / hl + (r() - 0.5) * 0.4; nz = cz / hl + (r() - 0.5) * 0.4; ny = 0.28 + (r() - 0.5) * 0.35; }
    let nl = Math.hypot(nx, ny, nz) || 1; nx /= nl; ny /= nl; nz /= nl;
    // tangent basis
    let ux = ny, uy = -nx, uz = 0; let ul = Math.hypot(ux, uy, uz);
    if (ul < 1e-3) { ux = 0; uy = nz; uz = -ny; ul = Math.hypot(ux, uy, uz); }
    ux /= ul; uy /= ul; uz /= ul;
    const vx = ny * uz - nz * uy, vy = nz * ux - nx * uz, vz = nx * uy - ny * ux;
    const rot = r() * Math.PI * 2, cr = Math.cos(rot), sr = Math.sin(rot);
    const ax = ux * cr + vx * sr, ay = uy * cr + vy * sr, az = uz * cr + vz * sr;
    const bx = -ux * sr + vx * cr, by = -uy * sr + vy * cr, bz = -uz * sr + vz * cr;
    const base = pos.length / 3;
    for (const [su, sv] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const x = cx + (ax * su + bx * sv) * sz * 0.5, y = cy + (ay * su + by * sv) * sz * 0.5, z = cz + (az * su + bz * sv) * sz * 0.5;
      pos.push(x, y, z);
      { const rr = Math.hypot(x / Math.max(rx, 0.1), z / Math.max(rz, 0.1)); const hh = (y - centerY) / Math.max(ry, 0.1);
        const sh = Math.min(1, Math.max(0.58, 0.64 + 0.26 * rr + 0.24 * hh)); colArr.push(sh, sh, sh); }
      // spherical normals around the crown centre → soft, volumetric shading
      let sx = x / Math.max(rx, 0.1), sy = (y - centerY) / Math.max(ry, 0.1), sz2 = z / Math.max(rz, 0.1);
      sy += 0.25; // bias up so tops catch more light
      const l2 = Math.hypot(sx, sy, sz2) || 1; nor.push(sx / l2, sy / l2, sz2 / l2);
      uv.push((su + 1) / 2, (sv + 1) / 2);
    }
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colArr, 3));
  g.setIndex(idx);
  return g;
}

// solid, lumpy leaf mass inside the crown so the canopy never looks see-through
function coreGeometry({ centerY, rx, ry, rz, scale, detail, seed }) {
  const g = new THREE.IcosahedronGeometry(1, detail);
  const r = rng(seed); const pa = g.attributes.position; const uv = g.attributes.uv;
  const ph = [r() * 6, r() * 6, r() * 6];
  for (let i = 0; i < pa.count; i++) {
    let x = pa.getX(i), y = pa.getY(i), z = pa.getZ(i);
    const n = 0.86 + 0.28 * (0.5 + 0.5 * Math.sin(x * 3.1 + ph[0]) * Math.cos(y * 2.7 + ph[1]) * Math.sin(z * 3.3 + ph[2]));
    x *= n; y *= n; z *= n;
    pa.setXYZ(i, x * rx * scale, centerY + y * ry * scale, z * rz * scale);
    uv.setXY(i, uv.getX(i) * 5, uv.getY(i) * 5);
  }
  g.computeVertexNormals();
  return g;
}

// ---- clustered crowns: a crown is the union of several sub-clumps (natural irregular boughs), with branches into each
function crownClusters({ centerY, rx, ry, rz, seed, cone }) {
  const r = rng(seed * 7 + 3);
  if (cone) {
    // layered whorled conifer boughs tapering from broad drooping lower whorls to a pointed leader spire
    const cl = [{ x: 0, y: centerY + ry * 0.78, z: 0, r: Math.min(rx, rz) * 0.34, ry: ry * 0.28 }];
    const tiers = 6;
    for (let ti = 0; ti < tiers; ti++) {
      const lvl = ti / (tiers - 1);                                            // 0 = lowest whorl .. 1 = near apex
      const yy = centerY + (-0.82 + lvl * 1.46) * ry;
      const tierR = (1.0 - lvl * 0.68) * (0.85 + r() * 0.25);
      const count = lvl < 0.5 ? 5 : 4;
      const baseA = ti * 1.15 + r() * 0.6;
      for (let j = 0; j < count; j++) {
        const a = baseA + (j / count) * Math.PI * 2 + (r() - 0.5) * 0.45;
        const d = tierR * (0.42 + r() * 0.28);
        const br = Math.min(rx, rz) * tierR * (0.36 + r() * 0.20);
        cl.push({ x: Math.cos(a) * rx * d, y: yy + (r() - 0.5) * ry * 0.12, z: Math.sin(a) * rz * d, r: br, ry: br * (0.48 + r() * 0.22) });
      }
    }
    return cl;
  }
  // tall crowns (eucalyptus): open, irregular -- sweeping airy sprays scattered up the height with sky gaps
  if (ry > Math.max(rx, rz) * 1.6) {
    const K = 16 + Math.floor(r() * 5);
    const cl = [{ x: 0, y: centerY + ry * 0.36, z: 0, r: Math.min(rx, rz) * 0.40, ry: ry * 0.18 }];
    for (let k = 0; k < K; k++) {
      const a = k * 2.39996 + r() * 0.9, d = 0.24 + r() * 0.65;
      const yy = centerY + (-0.76 + 1.66 * (k + r() * 0.7) / K) * ry * 0.86;
      const taper = 1.0 - 0.32 * Math.max(0, (yy - centerY) / ry);
      cl.push({ x: Math.cos(a) * rx * d * taper, y: yy, z: Math.sin(a) * rz * d * taper, r: Math.min(rx, rz) * (0.34 + r() * 0.32), ry: ry * (0.08 + r() * 0.09) });
    }
    return cl;
  }
  // broad crowns (oaks / sycamores / campus broadleaf): asymmetric sweeping umbrella boughs with natural sky pockets
  const K = 14 + Math.floor(r() * 5), m = Math.min(rx, rz);
  const cl = [{ x: (r() - 0.5) * rx * 0.22, y: centerY + ry * 0.12, z: (r() - 0.5) * rz * 0.22, r: m * 0.54, ry: ry * 0.54 }];
  for (let k = 0; k < K; k++) {
    const a = k * 2.39996 + r() * 0.85;
    const lvl = (k + r()) / K;                                // 0 = low and sweeping ... 1 = upper dome
    const d = (0.82 - 0.48 * lvl) * (0.76 + r() * 0.46);
    const rr = m * (0.25 + 0.25 * r()) * (1.20 - 0.34 * lvl);
    cl.push({ x: Math.cos(a) * rx * d, y: centerY + (-0.44 + 1.28 * lvl) * ry * 0.82, z: Math.sin(a) * rz * d, r: rr, ry: rr * (0.56 + 0.42 * r()) * (ry / m > 0.9 ? 1.22 : 1.0) });
  }
  return cl;
}

function clusteredCrownGeometry({ clumps, centerY, rx, ry, rz, size, seed, cone }) {
  const cl = crownClusters({ centerY, rx, ry, rz, seed, cone });
  const r = rng(seed);
  const tall = !cone && ry > Math.max(rx, rz) * 1.6;
  const pos = [], nor = [], uv = [], idx = [], colArr = [];
  const tot = cl.reduce((s2, c) => s2 + c.r * c.r, 0);
  for (const c of cl) {
    const n = Math.max(3, Math.round(clumps * (c.r * c.r) / tot));
    for (let i = 0; i < n; i++) {
      let dx, dy, dz; do { dx = r() * 2 - 1; dy = r() * 2 - 1; dz = r() * 2 - 1; } while (dx * dx + dy * dy + dz * dz > 1 || dx * dx + dy * dy + dz * dz < 0.05);
      const l = Math.hypot(dx, dy, dz); dx /= l; dy /= l; dz /= l;
      const rad = tall ? 0.35 + 0.78 * r() : cone ? 0.45 + 0.68 * r() : 0.48 + 0.66 * r();
      const cx = c.x + dx * c.r * rad, cy = c.y + dy * c.ry * rad, cz = c.z + dz * c.r * rad;
      let buried = false;
      for (const o of cl) { if (o === c) continue; const q = ((cx - o.x) / o.r) ** 2 + ((cy - o.y) / o.ry) ** 2 + ((cz - o.z) / o.r) ** 2; if (q < 0.52) { buried = true; break; } }
      if (buried && r() < 0.78) continue;
      let nx = dx + (r() - 0.5) * 1.15;
      let ny = tall ? Math.max(-0.22, Math.min(0.36, dy * 0.4 + (r() - 0.5) * 0.4))
             : cone ? Math.max(-0.15, Math.min(0.55, 0.20 + dy * 0.45 + (r() - 0.5) * 0.4))
             : Math.max(-0.28, Math.min(0.72, dy * 0.7 + 0.12 + (r() - 0.5) * 0.7));
      let nz = dz + (r() - 0.5) * 1.15;
      let nl = Math.hypot(nx, ny, nz) || 1; nx /= nl; ny /= nl; nz /= nl;
      let ux = ny, uy = -nx, uz = 0; let ul = Math.hypot(ux, uy, uz);
      if (ul < 1e-3) { ux = 0; uy = nz; uz = -ny; ul = Math.hypot(ux, uy, uz); }
      ux /= ul; uy /= ul; uz /= ul;
      const vx = ny * uz - nz * uy, vy = nz * ux - nx * uz, vz = nx * uy - ny * ux;
      const rot = r() * Math.PI * 2, cr = Math.cos(rot), sr = Math.sin(rot);
      const ax = ux * cr + vx * sr, ay = uy * cr + vy * sr, az = uz * cr + vz * sr;
      const bx = -ux * sr + vx * cr, by = -uy * sr + vy * cr, bz = -uz * sr + vz * cr;
      const sz = size * (0.78 + r() * 0.52) * (0.62 + 0.58 * c.r / Math.max(rx, rz));
      const base = pos.length / 3;
      for (const [su, sv] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        const x = cx + (ax * su + bx * sv) * sz * 0.5, y = cy + (ay * su + by * sv) * sz * 0.5, z = cz + (az * su + bz * sv) * sz * 0.5;
        pos.push(x, y, z);
        const gx = x / Math.max(rx, 0.1), gy = (y - centerY) / Math.max(ry, 0.1) + 0.25, gz = z / Math.max(rz, 0.1);
        const lx = (x - c.x) / c.r, ly = (y - c.y) / c.ry + 0.2, lz = (z - c.z) / c.r;
        let mx = gx * 0.72 + lx * 0.28, my = gy * 0.72 + ly * 0.28, mz = gz * 0.72 + lz * 0.28; const ml = Math.hypot(mx, my, mz) || 1;
        nor.push(mx / ml, my / ml, mz / ml);
        const outer = Math.min(1, Math.hypot(gx, gz)); const sh = Math.min(1, Math.max(0.56, 0.62 + 0.26 * outer + 0.22 * (gy - 0.25) + 0.1 * ly));
        colArr.push(sh, sh, sh);
        uv.push((su + 1) / 2, (sv + 1) / 2);
      }
      idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colArr, 3));
  g.setIndex(idx);
  return g;
}

function clusteredCoreGeometry({ centerY, rx, ry, rz, scale, detail, seed, cone }) {
  if (cone) {
    // narrow tapered interior core for conifers so whorls have deep light-filtering gaps rather than a solid cone
    const g = new THREE.ConeGeometry(Math.max(rx, rz) * scale * 0.65, ry * 1.72, 7, 3);
    g.translate(0, centerY - ry * 0.04, 0);
    return g.toNonIndexed();
  }
  const cl = crownClusters({ centerY, rx, ry, rz, seed: seed - 7, cone });
  const parts = cl.map((c, k) => { const g = coreGeometry({ centerY: c.y, rx: c.r, ry: c.ry, rz: c.r, scale: scale * 0.72, detail: Math.max(1, detail - (k ? 1 : 0)), seed: seed + k }); g.translate(c.x, 0, c.z); g.deleteAttribute('uv'); return g.toNonIndexed(); });
  const merged = mergeGeometries(parts.map((g) => { if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2)); return g; }), false);
  const pa = merged.attributes.position, uv = merged.attributes.uv;
  for (let i = 0; i < pa.count; i++) uv.setXY(i, (pa.getX(i) + pa.getZ(i)) * 0.6, pa.getY(i) * 0.6);
  return merged;
}

// Helper: curved tapered tube segment along a 3-point quadratic Bezier path
function addBranchTube(pos, nor, uv, idx, p0, p1, p2, r0, r1, segs = 4, rad = 5) {
  const up = new THREE.Vector3(0, 1, 0), tmp = new THREE.Vector3(), tan = new THREE.Vector3();
  const uVec = new THREE.Vector3(), vVec = new THREE.Vector3();
  let prev = null, accL = 0, prevPt = null;
  for (let s = 0; s <= segs; s++) {
    const t = s / segs, u = 1 - t;
    const x = u * u * p0[0] + 2 * u * t * p1[0] + t * t * p2[0];
    const y = u * u * p0[1] + 2 * u * t * p1[1] + t * t * p2[1];
    const z = u * u * p0[2] + 2 * u * t * p1[2] + t * t * p2[2];
    if (prevPt) accL += Math.hypot(x - prevPt[0], y - prevPt[1], z - prevPt[2]);
    prevPt = [x, y, z];
    tan.set(2 * u * (p1[0] - p0[0]) + 2 * t * (p2[0] - p1[0]), 2 * u * (p1[1] - p0[1]) + 2 * t * (p2[1] - p1[1]), 2 * u * (p1[2] - p0[2]) + 2 * t * (p2[2] - p1[2])).normalize();
    tmp.copy(Math.abs(tan.y) > 0.92 ? new THREE.Vector3(1, 0, 0) : up);
    uVec.crossVectors(tan, tmp).normalize();
    vVec.crossVectors(tan, uVec).normalize();
    const rr = r0 + (r1 - r0) * t;
    const base = pos.length / 3;
    for (let i = 0; i <= rad; i++) {
      const a = (i / rad) * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
      const nx = uVec.x * ca + vVec.x * sa, ny = uVec.y * ca + vVec.y * sa, nz = uVec.z * ca + vVec.z * sa;
      pos.push(x + nx * rr, y + ny * rr, z + nz * rr);
      nor.push(nx, ny, nz);
      uv.push(i / rad, accL / 2.2);
    }
    if (prev !== null) for (let i = 0; i < rad; i++) { const a0 = prev + i, b0 = base + i; idx.push(a0, b0, a0 + 1, a0 + 1, b0, b0 + 1); }
    prev = base;
  }
}

// Detailed near-LOD trunk with flared buttress roots + curved primary boughs + forked secondary branches
function limbsGeometry({ centerY, rx, ry, rz, seed, trunkH, r0, r1, cone }) {
  const rn = rng(seed * 19 + 11);
  const parts = [trunkGeometry(trunkH, r0, r1, 0.38, seed, 0, true)];
  if (!cone) {
    const cl = crownClusters({ centerY, rx, ry, rz, seed: seed - 7, cone });
    const pos = [], nor = [], uv = [], idx = [];
    const lean = 0.38;
    const targets = cl.slice(1).filter((_, k) => cl.length <= 12 || k % 2 === 0);
    for (const c of targets) {
      const sy = trunkH * (0.64 + 0.30 * rn());
      const sx = Math.sin((sy / trunkH) * Math.PI) * lean, sz = sx * 0.35;
      const ex = c.x * 0.84, ey = c.y - c.ry * 0.16, ez = c.z * 0.84;
      // natural upward-arching bough elbow
      const mx = sx * 0.45 + ex * 0.55 + (rn() - 0.5) * 0.4;
      const my = sy * 0.38 + ey * 0.62 - 0.35;
      const mz = sz * 0.45 + ez * 0.55 + (rn() - 0.5) * 0.4;
      addBranchTube(pos, nor, uv, idx, [sx, sy, sz], [mx, my, mz], [ex, ey, ez], r1 * 0.82, r1 * 0.26, 4, 5);
      // secondary forked sub-branch reaching further into the canopy silhouette
      const fx = ex + (c.x - sx) * 0.35 + (rn() - 0.5) * 1.1;
      const fy = ey + c.ry * (0.25 + rn() * 0.35);
      const fz = ez + (c.z - sz) * 0.35 + (rn() - 0.5) * 1.1;
      const bx0 = (mx + ex) * 0.5, by0 = (my + ey) * 0.5, bz0 = (mz + ez) * 0.5;
      addBranchTube(pos, nor, uv, idx, [bx0, by0, bz0], [(bx0 + fx) * 0.5, (by0 + fy) * 0.5 + 0.2, (bz0 + fz) * 0.5], [fx, fy, fz], r1 * 0.38, r1 * 0.11, 3, 4);
    }
    if (pos.length) {
      const bg = new THREE.BufferGeometry();
      bg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      bg.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
      bg.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      bg.setIndex(idx);
      parts.push(bg);
    }
  }
  const norm = parts.map((g) => { const h = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(h.attributes)) if (!['position', 'normal', 'uv'].includes(k)) h.deleteAttribute(k); if (!h.attributes.uv) h.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(h.attributes.position.count * 2), 2)); return h; });
  return mergeGeometries(norm, false);
}

function trunkGeometry(h, r0, r1, lean = 0, seed = 5, branches = 3, detailed = false, ringed = false) {
  const rn = rng(seed);
  const segs = ringed ? 24 : detailed ? 9 : 6;
  const rad = detailed ? 10 : ringed ? 10 : 7;
  const pos = [], nor = [], uv = [], idx = [];
  const rootPh = rn() * 6.28;
  const ring = (y, t, rr, ox, oz) => {
    const base = pos.length / 3;
    // flared buttress root collar at bottom 16% of trunk
    const flare = Math.pow(Math.max(0, 1 - t / 0.18), 2.2);
    const ringBump = ringed ? (1.0 + 0.032 * Math.sin(t * 145.0)) : 1.0;
    for (let i = 0; i <= rad; i++) {
      const a = (i / rad) * Math.PI * 2;
      const flute = flare > 0.001 ? 1.0 + flare * (0.48 + 0.18 * Math.cos(a * 5 + rootPh)) : 1.0;
      const R = rr * flute * ringBump;
      pos.push(ox + Math.cos(a) * R, y, oz + Math.sin(a) * R);
      const ny = ringed ? 0.15 + 0.22 * Math.cos(t * 145.0) : 0.12 + flare * 0.35;
      const nl = Math.hypot(Math.cos(a), ny, Math.sin(a));
      nor.push(Math.cos(a) / nl, ny / nl, Math.sin(a) / nl);
      uv.push(i / rad, y / 2.6);
    }
    return base;
  };
  let prev = null;
  for (let s = 0; s <= segs; s++) {
    const t = s / segs, y = -0.22 + t * (h + 0.22);
    const bend = Math.sin(t * Math.PI) * lean + (detailed ? Math.sin(t * Math.PI * 2.0 + rootPh) * lean * 0.18 : 0);
    const rr = r0 + (r1 - r0) * Math.pow(t, 0.85);
    const base = ring(y, t, rr, bend, bend * 0.35);
    if (prev !== null) for (let i = 0; i < rad; i++) { const a = prev + i, b = base + i; idx.push(a, b, a + 1, a + 1, b, b + 1); }
    prev = base;
  }
  for (let b = 0; b < branches; b++) {
    const a = rn() * Math.PI * 2, y0 = h * (0.48 + rn() * 0.38), len = h * (0.28 + rn() * 0.22);
    const x0 = Math.sin((y0 / h) * Math.PI) * lean, z0 = x0 * 0.35;
    const tipX = x0 + Math.cos(a) * len, tipY = y0 + len * 0.72, tipZ = z0 + Math.sin(a) * len;
    addBranchTube(pos, nor, uv, idx, [x0, y0, z0], [(x0 + tipX) * 0.5, (y0 + tipY) * 0.5 - 0.15, (z0 + tipZ) * 0.5], [tipX, tipY, tipZ], r1 * 0.9, r1 * 0.32, 3, 4);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

// High-detail 3D palm crown: 24 V-folded arching fronds in 3 natural tiers (upright young, arching mid, drooping lower)
function palmGeometry() {
  const pos = [], nor = [], uv = [], idx = [];
  const r = rng(11);
  const tiers = [
    { n: 6, rise: 0.92, droop: 0.45, len: [3.6, 4.4], y0: 0.35, w: 0.92 },   // inner young upright fronds
    { n: 10, rise: 0.58, droop: 0.95, len: [4.8, 5.8], y0: 0.12, w: 1.08 },  // mid sweeping crown
    { n: 8, rise: 0.20, droop: 1.45, len: [4.4, 5.4], y0: -0.12, w: 1.02 },  // lower mature drooping fronds
  ];
  for (const T of tiers) {
    for (let i = 0; i < T.n; i++) {
      const a = (i / T.n) * Math.PI * 2 + r() * 0.38;
      const len = T.len[0] + r() * (T.len[1] - T.len[0]);
      const droop = T.droop * (0.85 + r() * 0.30);
      const base = pos.length / 3;
      const segs = 6;
      const ca = Math.cos(a), sa = Math.sin(a), px = -sa, pz = ca;
      for (let s = 0; s <= segs; s++) {
        const t = s / segs;
        const out = len * t;
        const y = T.y0 + T.rise * len * Math.sin(t * Math.PI * 0.55) - droop * t * t * len * 0.34;
        const w = T.w * (0.55 + 0.55 * Math.sin(Math.pow(t, 0.7) * Math.PI));
        const cx = ca * out, cz = sa * out;
        // 3 vertices across each frond (left edge, central raised rachis, right edge) -> real 3D V-fold volume!
        const fold = 0.24 * w;
        pos.push(cx - px * w, y - fold, cz - pz * w);
        nor.push(-px * 0.35, 0.93, -pz * 0.35);
        uv.push(t, 0);
        pos.push(cx, y + fold * 0.35, cz);
        nor.push(0, 1, 0);
        uv.push(t, 0.5);
        pos.push(cx + px * w, y - fold, cz + pz * w);
        nor.push(px * 0.35, 0.93, pz * 0.35);
        uv.push(t, 1);
      }
      for (let s = 0; s < segs; s++) {
        const a0 = base + s * 3, b0 = a0 + 3;
        idx.push(a0, a0 + 1, b0, a0 + 1, b0 + 1, b0);
        idx.push(a0 + 1, a0 + 2, b0 + 1, a0 + 2, b0 + 2, b0 + 1);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

export const FOLIAGE = [];
const _sph = new THREE.Sphere(new THREE.Vector3(), 26);
function patchFoliage(mat, { edgeFade = true } = {}) {
  FOLIAGE.push(mat);
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = { value: 0 };
    mat.userData.shader = shader;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime;\nvarying vec3 vFolW; varying float vFolH;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
#ifdef USE_INSTANCING
  vec3 ip = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
#else
  vec3 ip = vec3(0.0);
#endif
  float swayAmt = ${edgeFade ? 'smoothstep(1.0, 12.0, position.y)' : 'smoothstep(0.5, 4.5, length(position.xz))'};
  float sw = sin(uTime * 1.25 + ip.x * 0.31 + ip.z * 0.23 + position.y * 0.45) * 0.065 * swayAmt;
  float fl = sin(uTime * 3.2 + position.x * 1.7 + position.z * 1.9 + ip.x) * 0.018 * swayAmt;
  transformed.x += sw + fl; transformed.z += sw * 0.7 - fl * 0.6;
#ifdef USE_INSTANCING
  vFolW = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;
#else
  vFolW = (modelMatrix * vec4(transformed, 1.0)).xyz;
#endif
  vFolH = position.y;`);
    shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_begin>',
      THREE.ShaderChunk.normal_fragment_begin.replace('gl_FrontFacing ? 1.0 : - 1.0', '1.0'))
      .replace('#include <common>', `#include <common>
varying vec3 vFolW; varying float vFolH;
float folHash(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float folNoise(vec3 x){ vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(folHash(i), folHash(i + vec3(1,0,0)), f.x), mix(folHash(i + vec3(0,1,0)), folHash(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(folHash(i + vec3(0,0,1)), folHash(i + vec3(1,0,1)), f.x), mix(folHash(i + vec3(0,1,1)), folHash(i + vec3(1,1,1)), f.x), f.y), f.z); }`)
      .replace('#include <map_fragment>', `#include <map_fragment>
  { // volumetric canopy colour variation: deep bough hollows vs bright sunlit new-growth shoots
    float n1 = folNoise(vFolW * 0.48), n2 = folNoise(vFolW * 1.55 + 11.0);
    float clump = 0.60 * n1 + 0.40 * n2;
    diffuseColor.rgb *= 0.56 + 0.72 * clump;
    diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.10, 1.06, 0.78), smoothstep(0.56, 0.88, n2) * 0.44);
    diffuseColor.rgb *= ${edgeFade ? '0.78 + 0.22 * smoothstep(1.2, 6.5, vFolH)' : '0.90 + 0.14 * smoothstep(-1.0, 2.0, vFolH)'}; }
  ${edgeFade ? `{ vec3 gN = normalize(cross(dFdx(vViewPosition), dFdy(vViewPosition)));
    float facing = abs(dot(gN, normalize(vViewPosition)));
    diffuseColor.a *= smoothstep(0.14, 0.38, facing); }` : ''}`)
      // shadow-aware sun subsurface translucency: sunlit backlit rims glow warmly yellow-green
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
  #if NUM_DIR_LIGHTS > 0
    float sunLitF = smoothstep(0.015, 0.18, dot(reflectedLight.directDiffuse, vec3(0.3, 0.6, 0.1)));
    vec3 vDirF = normalize(vViewPosition);
    float backF = pow(clamp(dot(vDirF, -directionalLights[0].direction), 0.0, 1.0), 3.0);
    reflectedLight.indirectDiffuse += diffuseColor.rgb * directionalLights[0].color * vec3(0.095, 0.115, 0.062);
    reflectedLight.directDiffuse += diffuseColor.rgb * directionalLights[0].color * vec3(0.28, 0.36, 0.14) * backF * sunLitF;
  #endif`);
  };
  mat.customProgramCacheKey = () => 'foliage-v6-' + (edgeFade ? 'c' : 'p');
}

// ------------------------------------------------------------------ placement
export function buildTrees(data, hf, occ, { density = 1, detected = null, wide = null } = {}) {
  const r = rng(20260811);
  const placed = { oak: [], euc: [], conifer: [], decid: [], palm: [], shrub: [] };
  const campusKind = (x, z) => 'oak';
  const pickSpecies = (rn, ctx) => {
    if (ctx === 'wood') return rn < 0.7 ? 'oak' : rn < 0.82 ? 'euc' : rn < 0.9 ? 'decid' : 'conifer';
    if (ctx === 'hill') return 'oak';
    return rn < 0.38 ? 'oak' : rn < 0.52 ? 'euc' : rn < 0.82 ? 'decid' : rn < 0.95 ? 'conifer' : 'palm';
  };
  const addTree = (x, z, sp, scaleMul = 1) => {
    if (occ.blocked(x, z)) return false;
    const y = hf.at(x, z);
    placed[sp].push([x, y, z, scaleMul * (0.8 + r() * 0.5), r() * Math.PI * 2]);
    occ.mark(x, z);
    return true;
  };

  // 0) tree crowns detected in the USGS aerial photo (real positions + sizes), +/-2000 m
  const COV = 1990;
  const detHash = new Map();
  if (wide && wide.length) detected = (detected || []).concat(wide.filter((t, i) => t[2] > 5 && Math.abs(t[0]) < 4300 && Math.abs(t[1]) < 4300 && (i % 5) < 3));
  if (detected && detected.length) {
    const names = ['oak', 'euc', 'conifer', 'decid'];
    const nomR = { oak: 6.4, euc: 3.7, conifer: 3.0, decid: 4.5 }, nomH = { oak: 10.9, euc: 26, conifer: 14.8, decid: 10 };
    const keep = density < 0.8 ? 0.55 : 1;
    for (const t of detected) {
      const [x, z, th, tr, spi] = t;
      if (r() > keep) continue;
      if (occ.blocked(x, z)) continue;
      const hk = Math.floor(x / 8) + ',' + Math.floor(z / 8); let ha = detHash.get(hk); if (!ha) detHash.set(hk, (ha = [])); ha.push(x, z);
      const y = hf.at(x, z);
      if (th < 3.4 || tr < 1.5) { placed.shrub.push([x, y, z, clamp(tr / 1.2, 0.7, 1.6), r() * 6.28, clamp(th / 1.55, 0.6, 2.2)]); continue; }
      const sp = names[spi] || 'oak';
      const sxz = clamp(tr / nomR[sp], 0.25, 2.2);
      let sy = clamp(th / nomH[sp], 0.25, 2.4);
      sy = clamp(sy, sxz * 0.5, sxz * 2.4);
      placed[sp].push([x, y, z, sxz, r() * 6.28, sy]);
      occ.mark(x, z);
    }
  }
  const nearDet = (x, z, d = 4) => {
    const cx = Math.floor(x / 8), cz = Math.floor(z / 8);
    for (let gx = cx - 1; gx <= cx + 1; gx++) for (let gz = cz - 1; gz <= cz + 1; gz++) { const a = detHash.get(gx + ',' + gz); if (!a) continue; for (let i = 0; i < a.length; i += 2) if (Math.hypot(a[i] - x, a[i + 1] - z) < d) return true; }
    return false;
  };
  const haveDet = detHash.size > 0;
  const inCov = (x, z) => haveDet && Math.abs(x) < COV && Math.abs(z) < COV;

  // 1) mapped trees
  for (const t of data.points.trees) {
    if (haveDet && nearDet(t[0], t[1], 5)) continue;
    const sp = t[2] === 1 ? 'conifer' : t[2] === 2 ? 'euc' : t[2] === 3 ? 'palm' : pickSpecies(r(), 'campus');
    const y = hf.at(t[0], t[1]);
    placed[sp].push([t[0], y, t[1], 0.9 + r() * 0.4, r() * Math.PI * 2]);
    occ.mark(t[0], t[1]);
  }

  // 1b) the PAC plaza plantings: a row of palms along the plaza's east edge and a column of Italian cypress
  //     south of the lawn oval, as in the aerial photos
  for (let k = 0; k < 6; k++) { const x = 431 + k * 5.2, z = 146 + k * 9.4; const y = hf.at(x, z); placed.palm.push([x, y, z, 1.0 + (k % 2) * 0.08, k * 1.7]); occ.mark(x, z); }
  for (let k = 0; k < 7; k++) {
    const a = Math.PI * (0.18 + 0.64 * k / 6), x = 430 + Math.cos(a) * 24, z = 207 + Math.sin(a) * 24; const y = hf.at(x, z);
    placed.conifer.push([x, y, z, 0.36, k * 2.1, 0.62]); occ.mark(x, z);
  }

  // 2) street + path trees
  const budget = { walk: 0, road: 0 };
  for (const rd of data.roads) {
    if (rd.k !== 'walk' && !(rd.k === 'road' && rd.hw !== 'motorway' && rd.hw !== 'trunk')) continue;
    const p = rd.p;
    let carry = r() * 10;
    for (let i = 0; i + 3 < p.length; i += 2) {
      const x0 = p[i], z0 = p[i + 1], x1 = p[i + 2], z1 = p[i + 3];
      const L = Math.hypot(x1 - x0, z1 - z0);
      if (L < 0.5) continue;
      const dx = (x1 - x0) / L, dz = (z1 - z0) / L;
      let s = carry;
      const spacing = rd.k === 'walk' ? 13 : 16;
      while (s < L) {
        const side = r() < 0.5 ? -1 : 1;
        const off = rd.w / 2 + 2.6 + r() * 3.2;
        const x = x0 + dx * s + -dz * off * side, z = z0 + dz * s + dx * off * side;
        if (inCov(x, z) && r() < 0.9) { s += spacing * (0.7 + r() * 0.7); continue; }
        if (r() < (rd.k === 'walk' ? 0.42 : 0.55) * density) addTree(x, z, pickSpecies(r(), 'campus'), 0.9 + r() * 0.3);
        s += spacing * (0.7 + r() * 0.7);
      }
      carry = s - L;
    }
  }

  // 3) areas
  const polyArea = (ring) => { let a = 0; for (let i = 0; i < ring.length; i += 2) { const j = (i + 2) % ring.length; a += ring[i] * ring[j + 1] - ring[j] * ring[i + 1]; } return Math.abs(a / 2); };
  for (const a of data.areas) {
    { const q0 = a.rings[0]; if (haveDet && q0 && inCov(q0[0], q0[1])) continue; }
    let per = 0, ctx = 'campus', scale = 1;
    switch (a.k) {
      case 'lawn': per = 650; break;
      case 'urban': per = a.lu === 'residential' ? 420 : 520; break;
      case 'wood': per = 55; ctx = 'wood'; break;
      case 'scrub': per = 160; ctx = 'wood'; scale = 0.55; break;
      case 'orchard': per = 55; scale = 0.45; break;
      case 'meadow': per = 3500; ctx = 'hill'; break;
      case 'pitch': case 'parking': per = a.k === 'parking' ? 380 : 0; break;
      default: per = 0;
    }
    if (!per) continue;
    const ring = a.rings[0];
    if (!ring || ring.length < 6) continue;
    const area = polyArea(ring);
    let minX = 1e9, maxX = -1e9, minZ = 1e9, maxZ = -1e9;
    for (let i = 0; i < ring.length; i += 2) { minX = Math.min(minX, ring[i]); maxX = Math.max(maxX, ring[i]); minZ = Math.min(minZ, ring[i + 1]); maxZ = Math.max(maxZ, ring[i + 1]); }
    let want = Math.min(900, Math.floor((area / per) * density));
    if (a.k === 'orchard') {
      // orchard rows on a 7 m grid
      const sp = 7;
      for (let x = minX; x < maxX; x += sp) for (let z = minZ; z < maxZ; z += sp) if (pointInRing(x, z, ring) && !occ.blocked(x, z)) addTree(x + (r() - 0.5), z + (r() - 0.5), 'decid', 0.5 + r() * 0.15);
      continue;
    }
    let tries = 0;
    while (want > 0 && tries++ < want * 12) {
      const x = minX + r() * (maxX - minX), z = minZ + r() * (maxZ - minZ);
      if (!pointInRing(x, z, ring)) continue;
      if (a.rings.length > 1 && a.rings.slice(1).some((h) => pointInRing(x, z, h))) continue;
      if (addTree(x, z, pickSpecies(r(), ctx), scale * (0.85 + r() * 0.4))) want--;
    }
  }

  // 3b) foundation plantings: shrubs just outside the walkway apron of most buildings
  for (const b of data.buildings) {
    if (!['academic', 'dorm', 'church', 'retail', 'house'].includes(b.s.kind)) continue;
    const P = b.p, n = P.length / 2;
    for (let i = 0; i < n; i++) {
      const x0 = P[i * 2], z0 = P[i * 2 + 1], x1 = P[((i + 1) % n) * 2], z1 = P[((i + 1) % n) * 2 + 1];
      const L = Math.hypot(x1 - x0, z1 - z0); if (L < 5) continue;
      const nx = (z1 - z0) / L, nz = -(x1 - x0) / L;
      const off = b.s.kind === 'house' ? 1.4 : 2.5;
      for (let t = 1.5 + r() * 2.5; t < L - 1.5; t += 3 + r() * 3.5) {
        if (r() > 0.55 * density) continue;
        const x = x0 + ((x1 - x0) * t) / L + nx * off, z = z0 + ((z1 - z0) * t) / L + nz * off;
        if (occ.blocked(x, z)) continue;
        placed.shrub.push([x, hf.at(x, z), z, 0.7 + r() * 0.8, r() * 6.28]);
      }
    }
  }

  // 4) hillside live-oak savanna outside the campus core
  const sparse = (x, z, k) => {
    const n = Math.sin(x * 0.0071 + 1.3) * Math.cos(z * 0.0093 - 0.4) + Math.sin((x + z) * 0.019) * 0.5 + Math.sin(x * 0.043) * Math.cos(z * 0.037) * 0.35;
    return n > k;
  };
  for (let x = -3200; x < 3200 && !(wide && wide.length); x += 26) {
    for (let z = -3200; z < 3000; z += 26) {
      const jx = x + (r() - 0.5) * 22, jz = z + (r() - 0.5) * 22;
      if (inCov(jx, jz)) continue;
      if (!sparse(jx, jz, 0.55)) continue;
      const n = hf.normalAt(jx, jz, 8);
      if (n.y < 0.80) { if (n.y < 0.6 || r() > 0.35) continue; }
      if (r() > 0.55) continue;
      if (occ.blocked(jx, jz)) continue;
      // keep clear of the mapped campus buildings roughly
      addTree(jx, jz, r() < 0.88 ? 'oak' : 'conifer', 0.7 + r() * 0.5);
    }
  }

  // ---------- LOD instancing: near = dense botanical sprig cards + detailed limbs, mid = medium cards, far = broad canopy
  const group = new THREE.Group(); group.name = 'trees';
  const repeatTex = (t) => { t.wrapS = t.wrapT = THREE.RepeatWrapping; return t; };
  const oakTex = repeatTex(leafTexture(['#1e2912', '#283618', '#34451f', '#435627', '#536830', '#677b39'], { seed: 3, n: 310, leaf: [7.5, 15], width: [4.2, 7.6], style: 'oak', twigCol: '#564738' }));
  const eucTex = repeatTex(leafTexture(['#42513b', '#506247', '#607356', '#738668', '#889a7d'], { seed: 5, n: 260, leaf: [12, 24], width: [3.0, 5.2], style: 'euc', twigCol: '#6d5747' }));
  const conTex = repeatTex(leafTexture(['#1b3022', '#233c2a', '#2d4b34', '#395c40', '#486e4e'], { seed: 7, n: 320, leaf: [8.5, 16], width: [4.0, 6.5], style: 'conifer', twigCol: '#544030' }));
  const decTex = repeatTex(leafTexture(['#2e411d', '#3b5224', '#4a642b', '#5d7934', '#728e40', '#87a14e'], { seed: 9, n: 290, leaf: [8.5, 17], width: [5.0, 9.2], style: 'decid', twigCol: '#5b4c3d' }));
  const shrubTex = repeatTex(leafTexture(['#243419', '#314621', '#40592a', '#536e35', '#6e8645'], { seed: 13, n: 270, leaf: [6.5, 13], width: [4.0, 7.2], style: 'oak', twigCol: '#534334', blossom: ['#e5dec6', '#d8c5a0', '#c7b0d6'] }));
  oakTex.userData.core = coreTexture(['#203215', '#293e1c', '#344c24', '#415b2d'], 2);
  eucTex.userData.core = coreTexture(['#4a5941', '#56674f', '#65775d', '#75876b'], 4);
  conTex.userData.core = coreTexture(['#192b1e', '#203626', '#29432f', '#34523a'], 6);
  decTex.userData.core = coreTexture(['#2c4123', '#364f2a', '#425e33', '#52703f'], 8);
  shrubTex.userData.core = coreTexture(['#26381e', '#314826', '#3d582f', '#4d6b3b'], 12);
  const palmTex = frondTexture();
  // properly exposed bark with strong normal relief + roughnessMap so trunks read as real sunlit wood, not pitch-black silhouettes
  const barkOf = (name, tint = 0xffffff) => {
    const p = loadPBR(name, 8);
    return new THREE.MeshStandardMaterial({
      map: p.map, normalMap: p.normalMap, roughnessMap: p.roughnessMap,
      normalScale: new THREE.Vector2(1.55, 1.55), color: tint, roughness: 0.94, metalness: 0,
      envMapIntensity: 1.0, side: THREE.DoubleSide,
    });
  };

  const leafMatOf = (tex) => {
    const m = new THREE.MeshStandardMaterial({
      map: tex, normalMap: tex.userData.normalMap, normalScale: new THREE.Vector2(0.42, 0.42),
      vertexColors: true, roughness: 0.82, metalness: 0, envMapIntensity: 0.50,
      side: THREE.DoubleSide, alphaTest: 0.30, alphaToCoverage: true,
    });
    patchFoliage(m);
    return m;
  };
  const coreMatOf = (tex, k) => new THREE.MeshStandardMaterial({ map: tex.userData.core, color: new THREE.Color(k, k, k), roughness: 0.98, metalness: 0, envMapIntensity: 0.45 });

  class SpeciesLOD {
    constructor(name, list, def) {
      this.name = name; this.n = list.length; this.def = def;
      const n = this.n;
      this.mats = new Float32Array(n * 16); this.cols = new Float32Array(n * 3); this.pos = new Float32Array(n * 3);
      const m = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), ps = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), col = new THREE.Color();
      list.forEach((t, i) => {
        q.setFromAxisAngle(up, t[4]); const s = t[3];
        const sv = t[5] ?? s;
        sc.set(s * (0.94 + ((i * 37) % 11) / 55), sv * (0.95 + ((i * 53) % 13) / 95), s * (0.94 + ((i * 29) % 7) / 38));
        ps.set(t[0], t[1] - 0.15, t[2]); m.compose(ps, q, sc); m.toArray(this.mats, i * 16);
        this.pos[i * 3] = t[0]; this.pos[i * 3 + 1] = t[1]; this.pos[i * 3 + 2] = t[2];
        const v = 0.76 + (((i * 7919) % 100) / 100) * 0.34;
        col.setRGB(v * (0.93 + ((i * 31) % 12) / 100), v * (0.97 + ((i * 11) % 8) / 100), v * (0.86 + ((i * 17) % 16) / 100));
        this.cols[i * 3] = col.r; this.cols[i * 3 + 1] = col.g; this.cols[i * 3 + 2] = col.b;
      });
      this.tiers = def.tiers.map((tier, ti) => {
        const mk = (geo, mat, name2) => { const im = new THREE.InstancedMesh(geo, mat, n); im.count = 0; im.castShadow = ti < 2 && !(ti === 1 && name2 === 'trunk'); im.receiveShadow = true; im.frustumCulled = false; im.name = `${name}-${name2}-${ti}`; im.setColorAt(0, new THREE.Color(1, 1, 1)); group.add(im); return im; };
        return { crown: mk(tier.crown, def.leafMat, 'crown'), core: mk(tier.core, def.coreMat, 'core'), trunk: tier.trunk ? mk(tier.trunk, def.trunkMat, 'trunk') : null };
      });
    }
    update(cx, cz, R, fr) {
      const counts = [0, 0, 0];
      for (let i = 0; i < this.n; i++) {
        const dx = this.pos[i * 3] - cx, dz = this.pos[i * 3 + 2] - cz, d2 = dx * dx + dz * dz;
        if (fr && d2 > 900) { _sph.center.set(this.pos[i * 3], this.pos[i * 3 + 1] + 8, this.pos[i * 3 + 2]); if (!fr.intersectsSphere(_sph)) continue; }
        const t = d2 < R[0] * R[0] ? 0 : d2 < R[1] * R[1] ? 1 : d2 < R[2] * R[2] ? 2 : -1;
        if (t < 0) continue;
        const k = counts[t]++; const T = this.tiers[t];
        const src = this.mats.subarray(i * 16, i * 16 + 16);
        T.crown.instanceMatrix.array.set(src, k * 16); T.core.instanceMatrix.array.set(src, k * 16);
        if (T.trunk) T.trunk.instanceMatrix.array.set(src, k * 16);
        const ca = T.crown.instanceColor.array, cb = T.core.instanceColor.array;
        ca[k * 3] = cb[k * 3] = this.cols[i * 3]; ca[k * 3 + 1] = cb[k * 3 + 1] = this.cols[i * 3 + 1]; ca[k * 3 + 2] = cb[k * 3 + 2] = this.cols[i * 3 + 2];
      }
      this.tiers.forEach((T, t) => {
        for (const im of [T.crown, T.core, T.trunk]) { if (!im) continue; im.count = counts[t]; im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true; }
      });
    }
  }

  const geoSet = (p, nums, sizes) => nums.map((n, ti) => ({
    crown: ti === 2 ? crownGeometry({ clumps: n, centerY: p.cy, rx: p.rx, ry: p.ry, rz: p.rz, size: sizes[ti], seed: p.seed + ti, shell: p.shell ?? 0.55, cone: p.cone })
                    : clusteredCrownGeometry({ clumps: n, centerY: p.cy, rx: p.rx, ry: p.ry, rz: p.rz, size: sizes[ti], seed: p.seed, cone: p.cone }),
    core: ti === 2 ? coreGeometry({ centerY: p.cy, rx: p.rx, ry: p.ry, rz: p.rz, scale: p.core * 1.15, detail: 1, seed: p.seed + 7 })
                   : clusteredCoreGeometry({ centerY: p.cy, rx: p.rx, ry: p.ry, rz: p.rz, scale: ti === 0 ? p.core * 0.82 : p.core, detail: ti === 0 ? 2 : 1, seed: p.seed + 7, cone: p.cone }),
    trunk: ti === 0 && p.trunk ? (p.limbs ? limbsGeometry({ centerY: p.cy, rx: p.rx, ry: p.ry, rz: p.rz, seed: p.seed + 7, trunkH: p.limbs[0], r0: p.limbs[1], r1: p.limbs[2], cone: p.cone }) : p.trunk) : (ti < 2 && p.trunk ? p.trunk : null),
  }));

  // Larger, fuller crowns & larger foliage sprigs with balanced card counts for high FPS
  const defs = {
    oak: { p: { cy: 7.4, rx: 7.3, ry: 4.3, rz: 7.3, core: 0.56, seed: 21, trunk: trunkGeometry(7.0, 0.48, 0.24, 0.55, 4, 4), limbs: [4.2, 0.52, 0.30] }, nums: [295, 90, 12], sizes: [3.4, 5.1, 10.6], tex: oakTex, bark: barkOf('bark_oak', 0xf2e8da), core: 0.90 },
    euc: { p: { cy: 17.2, rx: 4.9, ry: 9.8, rz: 4.9, core: 0.36, seed: 22, shell: 0.5, trunk: trunkGeometry(15.5, 0.52, 0.22, 0.45, 5, 3), limbs: [11.2, 0.52, 0.26] }, nums: [250, 78, 10], sizes: [3.2, 4.8, 9.6], tex: eucTex, bark: barkOf('bark_euc', 0xf8f1e8), core: 0.94 },
    conifer: { p: { cy: 8.4, rx: 3.5, ry: 7.4, rz: 3.5, core: 0.40, seed: 23, cone: true, trunk: trunkGeometry(11.5, 0.36, 0.14, 0.12, 6, 0, true) }, nums: [235, 72, 10], sizes: [2.9, 4.1, 8.4], tex: conTex, bark: barkOf('bark_pine', 0xe2d2c0), core: 0.92 },
    decid: { p: { cy: 6.8, rx: 5.3, ry: 4.0, rz: 5.3, core: 0.55, seed: 24, trunk: trunkGeometry(6.2, 0.38, 0.20, 0.42, 7, 3), limbs: [4.0, 0.40, 0.23] }, nums: [265, 82, 10], sizes: [3.2, 4.7, 9.6], tex: decTex, bark: barkOf('bark_light', 0xeadfd2), core: 0.90 },
    shrub: { p: { cy: 0.92, rx: 1.55, ry: 1.02, rz: 1.55, core: 0.58, seed: 31, trunk: null }, nums: [34, 12, 5], sizes: [1.75, 2.4, 3.4], tex: shrubTex, bark: null, core: 0.92 },
  };
  // 3 geometric variants (A, B, C) per species for rich, non-repetitive canopy silhouettes
  const variantB = {
    oak: { rx: 6.2, ry: 5.4, rz: 7.5, cy: 6.9, seed: 61 },
    euc: { rx: 3.9, ry: 11.2, rz: 4.6, cy: 18.4, seed: 62 },
    conifer: { rx: 2.9, ry: 8.2, rz: 3.1, cy: 8.9, seed: 63 },
    decid: { rx: 4.4, ry: 5.0, rz: 4.7, cy: 7.4, seed: 64 },
    shrub: { rx: 1.35, ry: 1.15, rz: 1.7, cy: 0.98, seed: 65 },
  };
  const variantC = {
    oak: { rx: 8.0, ry: 3.9, rz: 6.5, cy: 7.0, seed: 91 },
    euc: { rx: 5.4, ry: 8.8, rz: 4.4, cy: 16.4, seed: 92 },
    conifer: { rx: 3.9, ry: 6.9, rz: 3.6, cy: 8.1, seed: 93 },
    decid: { rx: 5.8, ry: 3.8, rz: 4.9, cy: 6.5, seed: 94 },
    shrub: { rx: 1.75, ry: 0.88, rz: 1.4, cy: 0.82, seed: 95 },
  };
  const systems = [];
  for (const [name, d] of Object.entries(defs)) {
    const list = placed[name]; if (!list || !list.length) continue;
    const listA = list.filter((_, i) => i % 3 === 0);
    const listB = list.filter((_, i) => i % 3 === 1);
    const listC = list.filter((_, i) => i % 3 === 2);
    const leafMat = leafMatOf(d.tex);
    const coreMat = coreMatOf(d.tex, d.core);
    const mkSys = (lst, p, tag) => {
      if (!lst.length) return;
      const tiers = geoSet(p, d.nums, d.sizes);
      systems.push(new SpeciesLOD(name + tag, lst, { tiers, leafMat, coreMat, trunkMat: d.bark }));
    };
    mkSys(listA, d.p, 'A');
    mkSys(listB, { ...d.p, ...variantB[name], trunk: d.p.trunk }, 'B');
    mkSys(listC, { ...d.p, ...variantC[name], trunk: d.p.trunk }, 'C');
  }
  // palms: high-detail 24-frond 3D crown + sculpted ringed trunk with flared base (few of them -> no LOD)
  {
    const list = placed.palm;
    if (list.length) {
      const fm = new THREE.MeshStandardMaterial({ map: palmTex, side: THREE.DoubleSide, alphaTest: 0.35, roughness: 0.68, envMapIntensity: 0.75, alphaToCoverage: true });
      patchFoliage(fm, { edgeFade: false });
      const crown = new THREE.InstancedMesh(palmGeometry(), fm, list.length);
      const trunk = new THREE.InstancedMesh(trunkGeometry(14, 0.44, 0.27, 0.65, 8, 0, true, true), barkOf('bark_palm', 0xe4d6c4), list.length);
      const m = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), ps = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
      const mc = new THREE.Matrix4();
      list.forEach((t, i) => {
        q.setFromAxisAngle(up, t[4]); const s = t[3];
        sc.set(s, s, s); ps.set(t[0], t[1] - 0.1, t[2]); m.compose(ps, q, sc); trunk.setMatrixAt(i, m);
        // top of curved trunk sits at (0, 14*s, 0) since sin(pi) = 0
        ps.set(t[0], t[1] + 13.95 * s, t[2]); mc.compose(ps, q, sc); crown.setMatrixAt(i, mc);
      });
      crown.castShadow = trunk.castShadow = true; crown.receiveShadow = trunk.receiveShadow = true;
      crown.frustumCulled = trunk.frustumCulled = false;
      group.add(crown, trunk);
    }
  }
  const lastCam = [1e9, 1e9, 0, 0, 0];
  const frustum = new THREE.Frustum(), pm = new THREE.Matrix4(), dir = new THREE.Vector3();
  // accepts a camera (with frustum culling) or a bare position (no culling)
  const update = (camOrPos, force = false) => {
    const cam = camOrPos.isCamera ? camOrPos : null;
    const pos = cam ? cam.position : camOrPos;
    if (cam) cam.getWorldDirection(dir); else dir.set(0, 0, 0);
    const moved = Math.hypot(pos.x - lastCam[0], pos.z - lastCam[1]) >= 6;
    const turned = dir.x * lastCam[2] + dir.y * lastCam[3] + dir.z * lastCam[4] < 0.996;
    if (!force && !moved && !turned) return;
    lastCam[0] = pos.x; lastCam[1] = pos.z; lastCam[2] = dir.x; lastCam[3] = dir.y; lastCam[4] = dir.z;
    let fr = null;
    if (cam) {
      // slightly widened frustum so turning a little doesn't pop trees in at the edges
      cam.updateMatrixWorld();
      const p0 = cam.projectionMatrix.clone();
      const sx = 0.85; p0.elements[0] *= sx; p0.elements[5] *= sx;
      pm.multiplyMatrices(p0, cam.matrixWorldInverse); frustum.setFromProjectionMatrix(pm); fr = frustum;
    }
    const R = [TREE_R0, TREE_R1, 2600];                     // near tier: dense fine leaf cards (most of the tree cost)
    for (const sys of systems) sys.update(pos.x, pos.z, R, fr);
  };
  const total = Object.values(placed).reduce((s, l) => s + l.length, 0);
  return { group, total, placed, update };
}
