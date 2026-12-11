import * as THREE from 'three';
import { loadPBR, rng } from './util.js';
import { makeRoofMaterial, patchWallMaterial, flatNormalTexture } from './shading.js';
import { NIGHT } from './night.js';
import { applyLandmarkStyle } from './landmarks.js';

// ---------------------------------------------------------------------------------------------
class Bucket {
  constructor() { this.pos = []; this.nor = []; this.uv = []; this.aA = []; this.aB = []; this.aC = []; this.aD = []; this.col = []; this.tint = [1, 1, 1]; this.idx = []; }
  vert(x, y, z, nx, ny, nz, u, v, a = [0, 0, 1, 1], b = [0, 0, 0, 0], c = [0, 0, 0, 0], d = [0, 0, 0, 0]) {
    const i = this.pos.length / 3;
    this.pos.push(x, y, z); this.nor.push(nx, ny, nz); this.uv.push(u, v);
    this.aA.push(...a); this.aB.push(...b); this.aC.push(...c); this.aD.push(...d); this.col.push(...this.tint);
    return i;
  }
  tri(a, b, c) { this.idx.push(a, b, c); }
  toMesh(material, name) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('aA', new THREE.Float32BufferAttribute(this.aA, 4));
    g.setAttribute('aB', new THREE.Float32BufferAttribute(this.aB, 4));
    g.setAttribute('aC', new THREE.Float32BufferAttribute(this.aC, 4));
    g.setAttribute('aD', new THREE.Float32BufferAttribute(this.aD, 4));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setIndex(this.idx);
    g.computeBoundingSphere(); g.computeBoundingBox();
    const m = new THREE.Mesh(g, material);
    m.castShadow = true; m.receiveShadow = true; m.name = name;
    return m;
  }
}

const KIND = { none: 0, grid: 1, ribbon: 2, garage: 3, storefront: 4, ribbonHigh: 2, ribbonL: 5, curtain: 6, arch: 7 };

export function createMaterials(manifest, anisotropy = 8) {
  const mats = {};
  // photographic wall textures (sampled without visible tiling in the shader)
  const tex = (key, texName, { tint = 0xffffff, nScale = 1 } = {}) => {
    const pbr = loadPBR(texName, anisotropy);
    const m = new THREE.MeshStandardMaterial({ map: pbr.map, normalMap: pbr.normalMap, color: tint, roughness: 1, metalness: 0, normalScale: new THREE.Vector2(nScale, nScale) });
    patchWallMaterial(m, { mode: 'tex' });
    m.userData.size = manifest[texName]?.size?.[0] ?? 2;
    mats[key] = m; return m;
  };
  for (const k of ['concrete_smooth', 'concrete_panels', 'concrete_slab', 'concrete_light']) tex(k, k, { nScale: 0.9 });
  tex('concrete_board', 'concrete_slab', { tint: 0xd6cfc3, nScale: 1.2 });
  tex('concrete_cream', 'concrete_light', { tint: new THREE.Color(1.42, 1.38, 1.27), nScale: 0.8 });   // cleaned cast-in-place concrete (Kennedy Library)   // warm board-formed concrete (University Union)
  {
    // all stucco / plaster walls share one material; the per-building colour comes from a six-entry palette in the shader
    const pbr = loadPBR('plaster_white', anisotropy);
    const m = new THREE.MeshStandardMaterial({ map: pbr.map, normalMap: pbr.normalMap, color: 0xffffff, roughness: 1, metalness: 0, normalScale: new THREE.Vector2(0.9, 0.9) });
    patchWallMaterial(m, { mode: 'stucco', lumAvg: 0.374 });
    m.userData.size = manifest.plaster_white?.size?.[0] ?? 2; mats.stucco = m;
  }
  // fully procedural brick and metal siding (no repeating texture at all)
  const proc = (key, mode, opts) => {
    const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 0, normalMap: flatNormalTexture() });
    patchWallMaterial(m, { mode, ...opts });
    m.userData.size = 1; mats[key] = m; return m;
  };
  proc('brick_red', 'brick', { brick: ['#9a4632', '#86402d', '#ac5a40'] });
  proc('brick_brown', 'brick', { brick: ['#7a4a36', '#683f2e', '#8c5843'] });
  proc('brick_buff', 'brick', { brick: ['#b88b5e', '#a87c52', '#c9a074'] });
  proc('brick_terracotta', 'brick', { brick: ['#b9714a', '#a8643f', '#c78258'] });   // Baker Center rainscreen
  proc('metal_silver', 'metal', { metal: '#aeb3b6' });
  proc('metal_silver_glass', 'metal', { metal: '#aeb3b6', glassReflect: 0.38 });
  proc('pac_glass', 'metal', { metal: '#697574', glassReflect: 0.66 });
  mats.pac_glass.defines.PAC_GLAZING = 1;
  proc('dark_glass', 'metal', { metal: '#33383d', glassReflect: 0.8 });   // smoked curtain wall (Grant M. Brown Engineering)
  proc('metal_dark', 'metal', { metal: '#4c4f52' });
  proc('metal_bronze', 'metal', { metal: '#6d6459' });
  proc('metal_red', 'metal', { metal: '#7d2e25' });
  // architectural cedar cladding & high-clarity modern curtain-wall glass (Vista Grande, yakʔitʸutʸu)
  proc('cedar_wood', 'wood', {});
  proc('vg_glass', 'metal', { metal: '#2e3134', glassReflect: 0.78 });
  // flat rainscreen / precast panels (Baker Center terracotta, PAC fly-tower bronze-grey, Vista Grande, yakʔitʸutʸu)
  {
    const mk = (key, color, { reflect = 0.22 } = {}) => {
      const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.88, metalness: 0.03, normalMap: flatNormalTexture() });
      patchWallMaterial(m, { mode: 'panel', panel: color, glassReflect: reflect });
      m.userData.size = 1; mats[key] = m;
    };
    mk('terracotta_panel', '#b26a47', { reflect: 0.30 });
    mk('bronze_panel', '#887d6f');
    mk('pac_panel', '#c7bda4');
    mk('ochre_panel', '#c79f55');     // Bonderson / Engineering IV gold slate-look panels
    mk('vg_limestone', '#d4c9b6', { reflect: 0.28 });   // Vista Grande warm buff architectural concrete/limestone
    mk('admin_panel', '#a6a9a5');                       // Administration (Building 1) grey cladding panels
    mk('ytt_white', '#ebe7de', { reflect: 0.35 });      // yakʔitʸutʸu crisp California alabaster-white architectural stucco/panels
    mk('ytt_sand', '#d1c4ae', { reflect: 0.35 });       // yakʔitʸutʸu refined warm sandstone-travertine lower storeys
  }
  mats.rail = new THREE.MeshStandardMaterial({ color: 0x2e3238, metalness: 0.75, roughness: 0.42 });
  mats.bronze_dark = new THREE.MeshStandardMaterial({ color: 0x2a2928, metalness: 0.62, roughness: 0.36 });   // anodized dark architectural bronze / steel
  mats.glass_rail = new THREE.MeshPhysicalMaterial({ color: 0xc8dfe2, roughness: 0.08, metalness: 0.12, transparent: true, opacity: 0.38, side: THREE.DoubleSide, depthWrite: false });
  // warm Western Red Cedar tongue-and-groove horizontal plank soffit texture (Vista Grande & YTT overhanging eaves)
  {
    const c = document.createElement('canvas'); c.width = 512; c.height = 512;
    const g = c.getContext('2d');
    const planks = 12, ph = 512 / planks;
    const pal = ['#c47e42', '#d28c4d', '#b47038', '#da9758', '#aa6732', '#ca8446'];
    for (let i = 0; i < planks; i++) {
      g.fillStyle = pal[(i * 5 + 1) % pal.length];
      g.fillRect(0, i * ph, 512, ph);
      // subtle wood grain streaks along plank
      for (let s = 0; s < 14; s++) {
        g.fillStyle = s % 2 ? 'rgba(65,30,10,0.09)' : 'rgba(255,222,175,0.08)';
        g.fillRect(0, i * ph + ((s * 3.1) % ph), 512, 1.5 + (s % 3));
      }
      // crisp tongue-and-groove plank groove
      g.fillStyle = 'rgba(42,20,8,0.52)';
      g.fillRect(0, i * ph, 512, 2.2);
      // occasional staggered butt joint
      const bx = ((i * 197 + 83) % 440) + 36;
      g.fillRect(bx, i * ph, 1.8, ph);
    }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = anisotropy;
    // subtle warm indirect bounce tint so shadowed overhanging wood soffits read warm honey-cedar instead of black
    mats.cedar_soffit = new THREE.MeshStandardMaterial({ map: t, roughness: 0.58, metalness: 0.02, envMapIntensity: 0.9, emissive: 0x5c3416, emissiveIntensity: 0.34 });
    mats.cedar_soffit.userData.size = 1.8;
  }
  // monocrystalline rooftop solar PV arrays (Vista Grande, yakʔitʸutʸu, Parking Structure 131)
  {
    const c = document.createElement('canvas'); c.width = 256; c.height = 256;
    const g = c.getContext('2d');
    g.fillStyle = '#141d2e'; g.fillRect(0, 0, 256, 256);
    // photovoltaic cells with subtle blue-navy silicon shimmer & silver busbars
    const cols = 6, rows = 10, cw = 256 / cols, ch = 256 / rows;
    for (let r = 0; r < rows; r++) for (let k = 0; k < cols; k++) {
      g.fillStyle = ((r + k) % 2 === 0) ? '#17233a' : '#131d32';
      g.fillRect(k * cw + 1.5, r * ch + 1.5, cw - 3, ch - 3);
      g.fillStyle = 'rgba(175,195,215,0.22)';
      g.fillRect(k * cw + cw * 0.33, r * ch + 1.5, 0.8, ch - 3);
      g.fillRect(k * cw + cw * 0.66, r * ch + 1.5, 0.8, ch - 3);
    }
    g.strokeStyle = '#9aa4b0'; g.lineWidth = 4; g.strokeRect(2, 2, 252, 252);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = anisotropy;
    mats.solar_pv = new THREE.MeshStandardMaterial({ map: t, roughness: 0.22, metalness: 0.45, envMapIntensity: 1.15 });
    mats.solar_pv.userData.size = 1.65;
  }
  mats.trim = new THREE.MeshStandardMaterial({ color: 0xe6dccb, roughness: 0.75, metalness: 0 });
  // landmark detailing: PAC's red roof fascia, pale parapet coping / cast-stone banding
  mats.fascia_red = new THREE.MeshStandardMaterial({ color: 0x8b2b20, metalness: 0.35, roughness: 0.48 });
  mats.coping = new THREE.MeshStandardMaterial({ color: 0xd7d1c3, roughness: 0.8, metalness: 0 });
  // Administration (Building 1): white precast fins and roof, darker checker panels, smoked slit windows, brown arch louvres
  mats.admin_white = new THREE.MeshStandardMaterial({ color: 0xe4e1d8, roughness: 0.78, metalness: 0 });
  mats.admin_shade = new THREE.MeshStandardMaterial({ color: 0x777c7c, roughness: 0.8, metalness: 0.05 });
  mats.admin_glass = new THREE.MeshStandardMaterial({ color: 0x202a31, roughness: 0.14, metalness: 0.65 });
  mats.admin_louvre = new THREE.MeshStandardMaterial({ color: 0x6b5648, roughness: 0.7, metalness: 0.1 });
  mats.admin_tan = new THREE.MeshStandardMaterial({ color: 0x9b8970, roughness: 0.85, metalness: 0 });   // colonnade columns
  for (const [k, c] of [['fin_orange', 0xe26a1c], ['fin_amber', 0xeaa722], ['fin_yellow', 0xdecb36], ['fin_green', 0x76a838], ['fin_lime', 0xb2c836], ['fin_red', 0xbc3c26], ['fin_teal', 0x2b928f]])
    mats[k] = new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.12, metalness: 0.08, emissive: c, emissiveIntensity: 0.08, transparent: true, opacity: 0.78, depthWrite: false, side: THREE.DoubleSide });   // laminated coloured glass fins (yakʔitʸutʸu lounges)
  mats.frame_bronze = new THREE.MeshStandardMaterial({ color: 0x3b312a, roughness: 0.38, metalness: 0.62 });
  mats.frame_copper = new THREE.MeshStandardMaterial({ color: 0x8a4d2f, roughness: 0.38, metalness: 0.58 });
  mats.panel_red = new THREE.MeshStandardMaterial({ color: 0xa8321f, roughness: 0.5, metalness: 0.25 });   // Rec Center red rainscreen bands
  {
    // clock face for the Business / Education tower (white dial, black Roman-style ticks and hands, bronze bezel)
    const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d');
    g.clearRect(0, 0, 256, 256);
    g.fillStyle = '#6b5a3e'; g.beginPath(); g.arc(128, 128, 124, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#f2efe6'; g.beginPath(); g.arc(128, 128, 112, 0, Math.PI * 2); g.fill();
    g.strokeStyle = '#1d1d1d'; g.lineCap = 'round';
    for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2; g.lineWidth = i % 3 === 0 ? 9 : 5; g.beginPath(); g.moveTo(128 + Math.sin(a) * 96, 128 - Math.cos(a) * 96); g.lineTo(128 + Math.sin(a) * (i % 3 === 0 ? 74 : 82), 128 - Math.cos(a) * (i % 3 === 0 ? 74 : 82)); g.stroke(); }
    g.lineWidth = 9; g.beginPath(); g.moveTo(128, 128); g.lineTo(128 + Math.sin(-0.9) * 52, 128 - Math.cos(-0.9) * 52); g.stroke();
    g.lineWidth = 6; g.beginPath(); g.moveTo(128, 128); g.lineTo(128 + Math.sin(2.2) * 84, 128 - Math.cos(2.2) * 84); g.stroke();
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
    mats.clock = new THREE.MeshStandardMaterial({ map: t, roughness: 0.5, metalness: 0, alphaTest: 0.5, transparent: false });
  }
  mats.lamp = new THREE.MeshStandardMaterial({ color: 0x2a2a28, roughness: 0.5, metalness: 0.4, emissive: 0xffd9a0, emissiveIntensity: 0 });
  mats.lamp.onBeforeCompile = (sh) => { sh.uniforms.uNight = NIGHT; sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uNight;').replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance = vec3(1.0, 0.85, 0.62) * 6.0 * uNight;'); };
  // plain (non-facade) concrete for canopies, fences, curbs
  {
    const pbr = loadPBR('concrete_smooth', anisotropy);
    const m = new THREE.MeshStandardMaterial({ ...pbr, roughness: 1, normalScale: new THREE.Vector2(0.8, 0.8) });
    m.userData.size = manifest.concrete_smooth?.size?.[0] ?? 1.5; mats.concrete_plain = m;
  }
  // roofs: procedural, always aligned with the slope
  mats.roof_clay = makeRoofMaterial('tile', '#8e3f26', '#b86a47', { seed: 1 });
  mats.roof_clay_dark = makeRoofMaterial('tile', '#6a3626', '#8c5239', { seed: 2 });
  mats.roof_grey = makeRoofMaterial('shingle', '#5a5b5e', '#7a7670', { seed: 3 });
  mats.roof_metal_silver = makeRoofMaterial('seam', '#b4babe', '#b4babe', { seed: 4 });
  mats.roof_metal_red = makeRoofMaterial('seam', '#7a2b22', '#7a2b22', { seed: 5 });
  mats.roof_metal_blue = makeRoofMaterial('seam', '#3f6f9e', '#3f6f9e', { seed: 9, side: THREE.FrontSide });
  mats.roof_flat = makeRoofMaterial('flat', '#aeb0ac', '#8c8f8c', { seed: 6, side: THREE.FrontSide });
  mats.roof_flat_b = makeRoofMaterial('flat', '#6c6d6b', '#52534f', { seed: 7, side: THREE.FrontSide });
  mats.roof_flat_c = makeRoofMaterial('flat', '#8a7a66', '#6e6253', { seed: 8, side: THREE.FrontSide });
  mats.roof_silver_clean = makeRoofMaterial('seam', '#c6ccd0', '#c6ccd0', { seed: 12, aerial: false });   // standing seam without the orthophoto tint (which reads blue in shadow)
  mats.roof_flat_new = makeRoofMaterial('flat', '#c4c5c1', '#a3a5a2', { seed: 11, side: THREE.FrontSide, aerial: false });   // built after the orthophoto
  for (const k of Object.keys(mats)) if (k.startsWith('roof_')) mats[k].userData.size = 1;
  mats.metal_silver_roof = mats.roof_metal_silver;
  mats.roof_pac = makeRoofMaterial('seam', '#d6dce0', '#d6dce0', { seed: 5 });
  // glass house
  mats.glass = new THREE.MeshPhysicalMaterial({ color: 0xcfe6df, roughness: 0.08, metalness: 0.1, transparent: true, opacity: 0.45, side: THREE.DoubleSide, depthWrite: false });
  mats.glass.userData.size = 2;
  return mats;
}

// ---------------------------------------------------------------------------------------------
// Roof material / shape / colour chosen from the real USGS aerial photo (median colour inside each footprint).
const LUT = new Float32Array(256).map((_, i) => { const v = i / 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); });
function rgb2hsv(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
  let h = 0;
  if (d > 0) { if (mx === r) h = ((g - b) / d) % 6; else if (mx === g) h = (b - r) / d + 2; else h = (r - g) / d + 4; h *= 60; if (h < 0) h += 360; }
  return { h, s: mx === 0 ? 0 : d / mx, v: mx };
}

function roofClass(rf) {
  if (!rf) return null;
  const [R, G, B, , gi] = rf;
  const hsv = rgb2hsv(R, G, B);
  const lumS = (0.299 * R + 0.587 * G + 0.114 * B) / 255;
  const veg = gi > 15 || (hsv.h > 70 && hsv.h < 170 && hsv.s > 0.18);
  if (veg) return null;
  if ((hsv.h <= 38 || hsv.h >= 346) && hsv.s >= 0.24 && hsv.v >= 0.22) return 'tile';
  return (hsv.s < 0.14 && lumS > 0.60) ? 'white' : lumS < 0.27 ? 'dark' : (hsv.h >= 24 && hsv.h <= 62 && hsv.s >= 0.15) ? 'tan' : 'grey';
}

function applyRoof(b, s, rf, mats, r01) {
  const [R, G, B, , gi] = rf;
  const hsv = rgb2hsv(R, G, B);
  const lumS = (0.299 * R + 0.587 * G + 0.114 * B) / 255;
  const tall = s.h > 13;
  const veg = gi > 15 || (hsv.h > 70 && hsv.h < 170 && hsv.s > 0.18);       // sample is tree canopy / lawn, not a roof
  const reddish = !veg && (hsv.h <= 38 || hsv.h >= 346) && hsv.s >= 0.24 && hsv.v >= 0.22;
  let cls = null;
  if (!veg) cls = reddish ? 'tile' : (hsv.s < 0.14 && lumS > 0.60) ? 'white' : lumS < 0.27 ? 'dark' : (hsv.h >= 24 && hsv.h <= 62 && hsv.s >= 0.15) ? 'tan' : 'grey';
  s._cls = cls;
  if (!cls) return;
  const kind = s.kind;
  const bldg = ['academic', 'dorm', 'church', 'retail'].includes(kind);
  let matKey = s.roofMat === 'metal_silver' ? 'roof_metal_silver' : s.roofMat === 'metal_red' ? 'roof_metal_red' : s.roofMat;
  if (s._lidarShape) {
    // shape is measured (LiDAR); the photo only decides the covering + colour
    if (s.roof !== 'flat') {
      if (s.roofMat === 'metal_red') { matKey = 'roof_metal_red'; }
      else if (cls === 'tile') { matKey = lumS < 0.36 ? 'roof_clay_dark' : 'roof_clay'; s.roofMat = matKey; s.eave = s.eave > 0.5 ? s.eave : (kind === 'house' ? 0.55 : 0.8); }
      else if (kind === 'ag' || kind === 'shed' || kind === 'garage' || (cls === 'white' && kind !== 'house')) { matKey = 'roof_metal_silver'; s.roofMat = 'metal_silver'; }
      else { matKey = 'roof_grey'; s.roofMat = 'roof_grey'; }
    } else { matKey = cls === 'dark' ? 'roof_flat_b' : (cls === 'tan' || cls === 'tile') ? 'roof_flat_c' : 'roof_flat'; s.flatMat = matKey; }
  } else if (cls === 'tile' && (bldg || kind === 'house') && !tall) {
    if (b.holes) { s.roof = 'flat'; s.flatMat = 'roof_flat_c'; matKey = 'roof_flat_c'; s.parapet = Math.max(s.parapet || 0, 0.5); }
    else if (b.rects && b.a < 5200) { s.roof = s.roof === 'gable' ? 'gable' : 'hip'; s.pitch = Math.min(s.pitch || 0.4, 0.42); s.parapet = 0; s.eave = s.eave > 0.5 ? s.eave : (kind === 'house' ? 0.55 : 0.8); matKey = lumS < 0.36 ? 'roof_clay_dark' : 'roof_clay'; s.roofMat = matKey; }
    else if (b.a < 3500) { s.roof = 'hipPoly'; s.pitch = 0.36; s.parapet = 0; matKey = lumS < 0.36 ? 'roof_clay_dark' : 'roof_clay'; s.roofMat = matKey; }
  } else if (cls !== 'tile') {
    if (bldg && !tall && (s.roof === 'hip' || s.roof === 'gable' || s.roof === 'hipPoly')) { s.roof = 'flat'; s.parapet = Math.max(s.parapet || 0, 0.55); }
    if (kind === 'house' && !tall) { if (s.roof === 'flat' && b.rects) s.roof = 'hip'; s.roofMat = 'roof_grey'; matKey = 'roof_grey'; }
    if (s.roof === 'flat' || s.roof === undefined) {
      matKey = cls === 'dark' ? 'roof_flat_b' : cls === 'tan' ? 'roof_flat_c' : 'roof_flat';
      s.flatMat = matKey;
    }
    if (kind === 'ag' || kind === 'shed') { matKey = (cls === 'dark' || lumS < 0.33) ? 'roof_metal_silver' : 'roof_metal_silver'; s.roofMat = 'metal_silver'; }
  }
  if (s.roof === 'flat' && !s.flatMat) { matKey = cls === 'dark' ? 'roof_flat_b' : cls === 'tan' ? 'roof_flat_c' : 'roof_flat'; s.flatMat = matKey; }
  if (s.roof === 'flat') matKey = s.flatMat || matKey;
  // colour: ratio between the photographed roof and the material's nominal albedo
  const nom = (mats[matKey] && mats[matKey].userData.nominal) || [0.3, 0.3, 0.3];
  const tgt = [LUT[R | 0], LUT[G | 0], LUT[B | 0]];
  const jit = (0.94 + 0.12 * r01) * 1.32;
  let t = tgt.map((v, i) => Math.min(2.8, Math.max(0.3, (v / nom[i]) * jit)));
  const k = tall ? 0.45 : 0.9;                                       // tall buildings: roof samples are displaced -> trust less
  t = t.map((v) => 1 + (v - 1) * k);
  s._tint = t; s._roofKey = matKey;
}

// ---------------------------------------------------------------------------------------------
function makePathIndex(data) {
  const cell = 24, grid = new Map();
  const add = (x, z) => { const k = Math.floor(x / cell) + ',' + Math.floor(z / cell); let a = grid.get(k); if (!a) grid.set(k, (a = [])); a.push(x, z); };
  for (const r of data.roads) {
    if (r.k !== 'walk' && r.k !== 'road') continue;
    if (r.hw === 'motorway' || r.hw === 'trunk' || r.hw === 'motorway_link') continue;
    const p = r.p;
    for (let i = 0; i + 3 < p.length; i += 2) {
      const L = Math.hypot(p[i + 2] - p[i], p[i + 3] - p[i + 1]); const n = Math.max(1, Math.ceil(L / 3));
      for (let s = 0; s <= n; s++) add(p[i] + ((p[i + 2] - p[i]) * s) / n, p[i + 1] + ((p[i + 3] - p[i + 1]) * s) / n);
    }
  }
  return (x, z, maxd = 30) => {
    let best = Infinity; const R = Math.ceil(maxd / cell);
    const cx = Math.floor(x / cell), cz = Math.floor(z / cell);
    for (let gx = cx - R; gx <= cx + R; gx++) for (let gz = cz - R; gz <= cz + R; gz++) {
      const a = grid.get(gx + ',' + gz); if (!a) continue;
      for (let i = 0; i < a.length; i += 2) { const d = Math.hypot(a[i] - x, a[i + 1] - z); if (d < best) best = d; }
    }
    return best;
  };
}

export function buildBuildings(data, hf, mats, roofs, lidar) {
  const pathDist = makePathIndex(data);
  const buckets = new Map();
  const bucket = (key) => { if (!buckets.has(key)) buckets.set(key, new Bucket()); return buckets.get(key); };
  const colliders = [];
  const info = [];
  const doors = [];
  const signs = [];

  const bandFlag = (st) => st.modernPanel ? 4 : st.stone ? 2 : st.panel ? 3 : st.belt ? 1 : 0;
  const roofKey = (s) => {
    if (s.roofMat === 'metal_silver') return 'roof_metal_silver';
    if (s.roofMat === 'metal_red') return 'roof_metal_red';
    return s.roofMat;
  };

  // grandstands are modelled by the bleacher generator; drop OSM building outlines that just trace the stands
  const stands = data.areas.filter((a) => a.k === 'bleachers').map((a) => a.rings[0]);
  const inStand = (x, z) => stands.some((r) => pointInsideRing(x, z, r));
  for (const b of expandPassages(data.buildings)) {
    const s = b.s;
    const P = b.p;
    { let cx0 = 0, cz0 = 0; const n0 = P.length / 2; for (let i = 0; i < n0; i++) { cx0 += P[i * 2]; cz0 += P[i * 2 + 1]; } cx0 /= n0; cz0 /= n0;
      if (stands.length && inStand(cx0, cz0) && !/press|box|suite/i.test(b.n || '')) continue; }
    const n = P.length / 2;
    if (n < 3) continue;

    // ground sampling (over the whole original footprint, so the parts of a split building share one grade)
    const PG = b._full || P, nG = PG.length / 2;
    let gMin = Infinity, gSum = 0;
    for (let i = 0; i < nG; i++) {
      const g = hf.at(PG[i * 2], PG[i * 2 + 1]);
      gMin = Math.min(gMin, g); gSum += g;
    }
    let cx = 0, cz = 0; for (let i = 0; i < nG; i++) { cx += PG[i * 2]; cz += PG[i * 2 + 1]; } cx /= nG; cz /= nG;
    const gC = hf.at(cx, cz);
    let pad = (gSum / nG * 0.6 + gC * 0.4) + 0.12;
    // ---- measured height / roof shape from the 2018 USGS LiDAR survey
    const lb = lidar && lidar[b.id];
    const useL = lb && lb.h != null && lb.cov > 0.35 && !s.noLidar;
    if (lb && lb.g != null) pad = lb.g + 0.04;
    // The footprint median can sit below the uphill entrance on a sloping site.
    if (s.fixedEntry) pad = hf.surface(...s.fixedEntry.door) + 0.04;
    const aerCls = roofClass(roofs && roofs[b.id]);
    if (useL) {
      // parking structures: the sloped ramps measure as a pitched roof, but the top deck is flat
      if (s.kind === 'garage' && lb.flat === 0) { lb.flat = 1; lb.tiers = null; lb.h = Math.max(lb.h, lb.peave ?? lb.h, (lb.p90 ?? lb.h) - 1.2); }
      s.h = Math.max(2.4, lb.h);
      // a clay-tile roof is always pitched, even where part of the footprint measures flat
      if (lb.flat === 1 && aerCls === 'tile' && (lb.pfrac || 0) > 0.12 && lb.pmed && ['academic', 'dorm', 'church', 'retail', 'house'].includes(s.kind)) {
        lb.flat = 0; lb.pitch = lb.pmed; lb.tiers = null;
        s.h = Math.max(2.4, lb.peave ?? lb.h);
      }
      // big non-tile buildings that measure as 'sloped' (vaults, sawtooth, stepped masses): stacked flat tiers instead of one huge hip roof
      if (lb.flat === 0 && aerCls !== 'tile' && b.a > 2500 && lb.tiers2) { lb.flat = 1; lb.tiers = lb.tiers2; s.h = Math.max(2.4, lb.h2); }
      else if (lb.flat === 0 && lb.peave != null && lb.peave > 2) s.h = Math.max(2.4, Math.min(s.h, lb.peave + 0.6));
      s.floors = Math.max(1, Math.round(s.h / s.floorH));
      // floor height that divides the measured height evenly (keeps the top row of windows whole)
      if (s.kind !== 'ag' && s.kind !== 'shed' && s.kind !== 'garage') s.floorH = Math.min(5.2, Math.max(2.9, (s.h - 0.4) / s.floors));
      if (s.kind !== 'greenhouse' && s.kind !== 'canopy') {
        if (lb.flat === 0) { s.roof = (s.roof === 'gable' || (lb.endfrac != null && lb.endfrac < 0.07 && b.rects && b.rects.length <= 3)) ? 'gable' : (lb.endfrac != null && lb.endfrac > 0.12 && b.rects ? 'hip' : (b.rects ? (s.roof === 'gable' ? 'gable' : 'hip') : (b.holes ? 'flat' : 'hipPoly'))); s.pitch = Math.min(0.9, Math.max(0.18, lb.pitch)); s.parapet = 0; }
        else { s.roof = 'flat'; s.parapet = s.kind === 'house' || s.kind === 'shed' ? 0.15 : (s.parapet > 0 && s.parapet < 0.3 ? s.parapet : Math.max(s.parapet || 0, 0.45)); }
        s._lidarShape = true;
      }
    }
    // landmark massing overrides (post-2018 buildings / bespoke roof forms)
    if (/Christopher Cohan/i.test(b.n || '')) { s.pac = PAC; s.wall = 'pac_glass'; s.airfoil = null; s.atrium = null; s.drum = null; s.forceH = PAC.E[0]; s.tierBlank = 0;
      // measure every height from the plaza grade at the front (the footprint average sits ~2 m lower)
      for (const [fx, fz] of PAC.F) pad = Math.max(pad, hf.at(fx, fz) + 0.12); }
    if (s.forceH) { s.h = s.forceH; s.floors = Math.max(1, Math.round(s.h / s.floorH)); }
    if (s.noTiers && lb) { lb.tiers = null; lb.vaults = null; }
    const yBot = Math.min(gMin, pad) - 1.0;
    const lift = b._lift || 0;
    const isCut = (i) => {
      if (!b._cuts) return false;
      const n0 = P.length / 2, mx = (P[i * 2] + P[((i + 1) % n0) * 2]) / 2, mz = (P[i * 2 + 1] + P[((i + 1) % n0) * 2 + 1]) / 2;
      return b._cuts.some(([cnx, cnz, cc]) => Math.abs(cnx * mx + cnz * mz - cc) < 0.08);
    };
    const vaults = (useL && lb.vaults && !s.noVaults) ? (b._split ? lb.vaults.filter((vt) => insideRing(vt.c[0], vt.c[1], P)) : lb.vaults) : [];
    // volumes that replace the flat-roof logic locally (vaults, tile wings): no tiers / rooftop units inside them
    const blockers = vaults.map((vt) => [vt.c[0], vt.c[1], vt.ang, vt.L / 2, vt.W / 2]);
    if (useL && lb.wings && b.rects) for (const w of lb.wings) { const r = b.rects[w[0]]; if (r) blockers.push([r[0], r[1], r[4], r[2], r[3]]); }
    const inVault = (x, z, m = 1) => blockers.some(([bx, bz, ang, hl, hw2]) => { const dx = x - bx, dz = z - bz, ca = Math.cos(ang), sa = Math.sin(ang);
      return Math.abs(dx * ca + dz * sa) < hl + m && Math.abs(-dx * sa + dz * ca) < hw2 + m; });
    const rnd0 = rng((b.id >>> 0) ^ 0x5bd1e995)();
    if (roofs && roofs[b.id]) applyRoof(b, s, roofs[b.id], mats, rnd0);
    if (s.flatForce) { s.flatMat = s.flatForce; s._tint = [1, 1, 1]; }
    const wallKey = /^(stucco|plaster)/.test(s.wall) ? 'stucco' : s.wall;
    const wallMat = mats[wallKey] || mats.stucco;
    const ts = wallMat.userData.size || 2;
    const isGlass = wallKey === 'glass';
    const rnd = rng(b.id >>> 0);
    let seed = rnd() * 0.96;
    if (s.frame === 'green') seed = 0.985;
    if (s.frame === 'dark') seed = 0.62 + seed * 0.3;   // dark bronze / charcoal window frames

    if (s.plates) {
      const top = addPlates(bucket, b, s, pad, s.plateSeed ?? seed, mats);
      colliders.push({ id: b.id, p: P, top: pad + top + 4, base: yBot, name: b.n, kind: s.kind, cx, cz });
      if (b.n) info.push({ id: b.id, name: b.n, cx, cz, h: top, pad });
      continue;
    }
    if (b.id === ADMIN_ID) {   // by id: a farm building out west is also called "Administration"
      const top = addAdministration(bucket, pad, yBot, seed, signs, doors);
      colliders.push({ id: b.id, p: P, top: pad + top + 4, base: yBot, name: b.n, kind: s.kind, cx, cz });
      if (b.n) info.push({ id: b.id, name: b.n, cx, cz, h: top, pad });
      continue;
    }
    if (s.vistaGrande) {
      const top = addVistaGrande(bucket, b, s, pad, yBot, seed, mats, signs, doors);
      colliders.push({ id: b.id, p: P, top: pad + top + 4, base: yBot, name: b.n, kind: s.kind, cx, cz });
      if (b.n) info.push({ id: b.id, name: b.n, cx, cz, h: top, pad });
      continue;
    }
    const hasPoly = s.roof === 'hipPoly';
    const hasPitched = ((s.roof === 'hip' || s.roof === 'gable') && b.rects) || hasPoly;
    const flat = !hasPitched;
    // clay-tile wings measured on an otherwise flat building (tools/lidar_wings.py): no parapet, it would poke through their eaves
    const wings = (useL && flat && lb.wings && b.rects) ? lb.wings.filter((w) => b.rects[w[0]]) : [];
    if (wings.length) s.parapet = Math.min(s.parapet || 0, 0.05);
    const wallTop = pad + s.h;
    const yTop = wallTop + (flat ? s.parapet : 0);
    const kind = KIND[s.win] ?? 1;
    const wb = bucket(isGlass ? 'glass' : wallKey);
    const rb = bucket(hasPitched ? roofKey(s) : (s.flatMat || (seed < 0.5 ? 'roof_flat' : seed < 0.8 ? 'roof_flat_b' : 'roof_flat_c')));
    rb.tint = s._tint || [1, 1, 1];   // flat roofs: orthophoto colour where valid, this median tint elsewhere
    const spBase = s.winSpacing || 3.6;

    // ---- entrance: the long edge closest to a walkway or street
    let doorEdge = -1, doorU = 0;
    if (s.fixedEntry) {
      const { sign, door } = s.fixedEntry;
      signs.push({ ...sign, y: pad + sign.y });
      doors.push(door);
    } else if (!s.pac && ['academic', 'dorm', 'retail', 'church'].includes(s.kind) && b.a > 180 && !lift) {
      let bestD = 30;
      for (let i = 0; i < n; i++) {
        const px = P[i * 2], pz = P[i * 2 + 1], qx = P[((i + 1) % n) * 2], qz = P[((i + 1) % n) * 2 + 1];
        const len = Math.hypot(qx - px, qz - pz); if (len < 7) continue;
        const nx = (qz - pz) / len, nz = -(qx - px) / len;
        const mx = (px + qx) / 2 + nx * 4, mz = (pz + qz) / 2 + nz * 4;
        if (pointInsideRing(mx, mz, P) || isCut(i)) continue;           // inner courtyards, passage sides
        const d = pathDist(mx, mz, 30) - len * 0.02;
        if (d < bestD) { bestD = d; doorEdge = i; }
      }
      if (doorEdge >= 0) { const i = doorEdge; const len = Math.hypot(P[((i + 1) % n) * 2] - P[i * 2], P[((i + 1) % n) * 2 + 1] - P[i * 2 + 1]); doorU = len * (0.38 + 0.24 * rnd()); }
    }

    // ---- smoothed vertex normals so gently curved facades shade as curves, not facets
    const enorm = [];
    for (let i = 0; i < n; i++) {
      const px = P[i * 2], pz = P[i * 2 + 1], qx = P[((i + 1) % n) * 2], qz = P[((i + 1) % n) * 2 + 1];
      const l = Math.hypot(qx - px, qz - pz) || 1;
      enorm.push([(qz - pz) / l, -(qx - px) / l]);
    }
    const smoothN = (e, nb) => { const a0 = enorm[e], b0 = enorm[nb]; if (a0[0] * b0[0] + a0[1] * b0[1] > 0.90) { const x = a0[0] + b0[0], z = a0[1] + b0[1], l = Math.hypot(x, z) || 1; return [x / l, z / l]; } return a0; };

    // ---- exterior walls
    for (let i = 0; i < n; i++) {
      const p = [P[i * 2], P[i * 2 + 1]];
      const q = [P[((i + 1) % n) * 2], P[((i + 1) % n) * 2 + 1]];
      const dx = q[0] - p[0], dz = q[1] - p[1];
      const len = Math.hypot(dx, dz);
      if (len < 0.05) continue;
      const nx = dz / len, nz = -dx / len;
      const nS = smoothN(i, (i + n - 1) % n), nE = smoothN(i, (i + 1) % n);
      const cols = Math.max(1, Math.round(len / spBase));
      const sp = len / cols;
      const ek = len < s.winW + 0.9 && kind !== 6 ? 0 : kind;      // curtain walls continue around short (curved) segments
      const hasDoor = i === doorEdge;
      const acc = s.accent === 'red' ? 1 : s.accent === 'green' ? 2 : 0;
      const A = [0, pad, sp, s.floorH], B = [s.winW, s.winH, ek, seed], C = [s.h, acc, hasDoor ? doorU : 0, hasDoor ? 1.15 : 0], D = [bandFlag(s), (s.trim ? 1 : 0) + (s.lites ? 2 : 0), s.recess ?? 0.18, (s.pal || 0) / 7];
      const ux = dx / len, uz = dz / len, ang = Math.atan2(dz, dx);
      if (hasDoor && !s.entryCanopy && b.n && !(b._part > 0) && ['academic', 'dorm', 'church', 'retail'].includes(s.kind)) {
        const big = b.a > 650 || s.floors >= 3;
        signs.push({ x: p[0] + ux * doorU, z: p[1] + uz * doorU, ux, uz, nx, nz, y: pad + (big ? 3.32 : 3.65), out: big ? 0.45 : 0.03, name: b.n });
      }
      if (hasDoor && s.arcade && len > 8) { doors.push([p[0] + ux * doorU + nx * 3.5, p[1] + uz * doorU + nz * 3.5]); }
      else if (hasDoor && s.atrium) {
        doors.push([p[0] + ux * doorU + nx * (s.atrium.d + 1.2), p[1] + uz * doorU + nz * (s.atrium.d + 1.2)]);
      }
      else if (hasDoor && s.entryCanopy) {
        // modern cantilevered dark-bronze & warm cedar-soffit entrance canopy + concrete entry stoop (yakʔitʸutʸu)
        const cw = s.entryCanopy.w || 6.4, cd = s.entryCanopy.d || 2.5, cy = pad + (s.entryCanopy.y || 3.15);
        const mx = p[0] + ux * doorU + nx * (cd * 0.5), mz = p[1] + uz * doorU + nz * (cd * 0.5);
        addBox(bucket('bronze_dark'), mx, cy + 0.08, mz, cw, 0.24, cd, ang, 1);
        addBox(bucket('cedar_soffit'), mx, cy, mz, cw - 0.16, 0.09, cd - 0.16, ang, 1.8);
        // Mount the hall name on a pale fascia clear of the canopy and the first row of windows.
        const frontX = mx + nx * cd / 2, frontZ = mz + nz * cd / 2;
        addBox(bucket('vg_limestone'), frontX, cy - 0.10, frontZ, cw - 0.14, 0.48, 0.10, ang, 1.6);
        if (b.n && !(b._part > 0)) {
          signs.push({ x: frontX, z: frontZ, ux, uz, nx, nz, y: cy - 0.055, out: 0.05, scale: 0.7, name: b.n });
        }
        // slim steel corner posts + concrete landing
        for (const sg of [-1, 1]) {
          const px0 = p[0] + ux * (doorU + sg * (cw * 0.45)) + nx * (cd - 0.18);
          const pz0 = p[1] + uz * (doorU + sg * (cw * 0.45)) + nz * (cd - 0.18);
          addBox(bucket('bronze_dark'), px0, pad - 0.2, pz0, 0.12, cy - pad + 0.22, 0.12, ang, 1);
        }
        addBox(bucket('vg_limestone'), p[0] + ux * doorU + nx * 1.1, pad - 0.65, p[1] + uz * doorU + nz * 1.1, cw + 0.8, 0.72, 2.2, ang, 1.6);
        doors.push([p[0] + ux * doorU + nx * (cd + 0.8), p[1] + uz * doorU + nz * (cd + 0.8)]);
      }
      else if (hasDoor) {
        if (b.a > 650 || s.floors >= 3) {
          addPortal(bucket(wallKey), bucket('concrete_plain'), bucket('rail'), { p, ux, uz, nx, nz, doorU, pad, wallH: s.h, ang, pal: s.pal || 0, seed });
          doors.push([p[0] + ux * doorU + nx * 3.2, p[1] + uz * doorU + nz * 3.2]);
        } else {
          const cwid = 3.4, cdep = 1.7;
          const mx = p[0] + ux * doorU + nx * cdep / 2, mz = p[1] + uz * doorU + nz * cdep / 2;
          addBox(bucket('concrete_plain'), mx, pad + 3.05, mz, cwid, 0.26, cdep, ang, 1.6);
          doors.push([p[0] + ux * doorU + nx * (cdep + 0.8), p[1] + uz * doorU + nz * (cdep + 0.8)]);
        }
      }
      // vertical concrete fins (e.g. the Pilling Building) at every bay boundary
      if (s.fins && len > 6 && !isCut(i)) {
        const fb = bucket(s.finMat || 'concrete_light'), fd = s.finDepth || 0.44, fw = s.finW || 0.30;
        const fy0 = lift ? pad + lift : s.finFrom ? pad + s.finFrom : pad - 0.1;
        for (let k = 0; k < cols; k++) {
          const off = k * sp;
          addBox(fb, p[0] + ux * off + nx * (fd / 2 - 0.02), fy0, p[1] + uz * off + nz * (fd / 2 - 0.02), fw, pad + s.h + (s.finFrom ? 0 : 0.9) - fy0, fd, ang, 1.6, [[0, pad, 1, 1], [0, 0, 0, seed], [0, 0, 0, 0], [0, 0, 0, 0]]);
        }
      }
      // ---- colonnade: ground storey pulled back behind square piers
      const arc = !lift && !isCut(i) && s.arcade && len > 8 && (s.arcadeAll || hasDoor || pathDist(p[0] + ux * len / 2 + nx * 6, p[1] + uz * len / 2 + nz * 6, 25) < 18) ? s.arcade : null;
      let wallFrom = lift ? pad + lift : yBot;
      if (arc) {
        const yA = pad + arc.h, d0 = arc.d;
        wallFrom = yA;
        const ip = [p[0] - nx * d0, p[1] - nz * d0], iq = [q[0] - nx * d0, q[1] - nz * d0];
        const Bg = [s.winW, s.winH, 4, seed], Cg = [arc.h + 0.3, 0, hasDoor ? doorU : 0, hasDoor ? 1.15 : 0];
        const g0 = wb.vert(ip[0], yBot, ip[1], nx, 0, nz, 0, yBot / ts, [0, pad, sp, s.floorH], Bg, Cg, D);
        const g1 = wb.vert(iq[0], yBot, iq[1], nx, 0, nz, len / ts, yBot / ts, [len, pad, sp, s.floorH], Bg, Cg, D);
        const g2 = wb.vert(iq[0], yA, iq[1], nx, 0, nz, len / ts, yA / ts, [len, pad, sp, s.floorH], Bg, Cg, D);
        const g3 = wb.vert(ip[0], yA, ip[1], nx, 0, nz, 0, yA / ts, [0, pad, sp, s.floorH], Bg, Cg, D);
        wb.tri(g1, g0, g3); wb.tri(g1, g3, g2);
        // soffit
        const cb = bucket('concrete_plain');
        const s0 = cb.vert(p[0], yA, p[1], 0, -1, 0, 0, 0), s1 = cb.vert(q[0], yA, q[1], 0, -1, 0, len, 0), s2 = cb.vert(iq[0], yA, iq[1], 0, -1, 0, len, d0), s3 = cb.vert(ip[0], yA, ip[1], 0, -1, 0, 0, d0);
        const syy = (q[0] - p[0]) * (ip[1] - p[1]) - (q[1] - p[1]) * (ip[0] - p[0]);
        if (syy > 0) { cb.tri(s0, s1, s2); cb.tri(s0, s2, s3); } else { cb.tri(s0, s2, s1); cb.tri(s0, s3, s2); }
        // end returns closing the recess
        for (const [e0, e1, sg] of [[p, ip, -1], [q, iq, 1]]) {
          const rx = ux * sg, rz = uz * sg;
          const r0 = wb.vert(e0[0], yBot, e0[1], rx, 0, rz, 0, 0, [0, pad, 1, s.floorH], [0, 0, 0, seed], [arc.h, 0, 0, 0], D);
          const r1 = wb.vert(e1[0], yBot, e1[1], rx, 0, rz, d0 / ts, 0, [d0, pad, 1, s.floorH], [0, 0, 0, seed], [arc.h, 0, 0, 0], D);
          const r2 = wb.vert(e1[0], yA, e1[1], rx, 0, rz, d0 / ts, 1, [d0, pad, 1, s.floorH], [0, 0, 0, seed], [arc.h, 0, 0, 0], D);
          const r3 = wb.vert(e0[0], yA, e0[1], rx, 0, rz, 0, 1, [0, pad, 1, s.floorH], [0, 0, 0, seed], [arc.h, 0, 0, 0], D);
          // winding: (r1-r0) x (r3-r0) should point along (rx, rz)
          const ax = e1[0] - e0[0], az = e1[1] - e0[1];
          const nxw = az * 1 - 0, nzw = -(ax * 1);                         // (a x up) = (az, 0, -ax)
          if (nxw * rx + nzw * rz < 0) { wb.tri(r0, r1, r2); wb.tri(r0, r2, r3); } else { wb.tri(r0, r2, r1); wb.tri(r0, r3, r2); }
        }
        // piers
        const nP = Math.max(2, Math.round(len / arc.sp) + 1);
        const pa = [[0, pad, 1, 1], [0, 0, 0, seed], [arc.h, 0, 0, 0], [D[0], 0, 0.1, D[3]]];
        for (let k = 0; k < nP; k++) {
          const t = (k / (nP - 1)) * (len - arc.w) + arc.w / 2;
          if (arc.round) addColumn(bucket('concrete_plain'), p[0] + ux * t - nx * arc.w * 0.9, yBot, p[1] + uz * t - nz * arc.w * 0.9, arc.w / 2, yA - yBot);
          else addBox(arc.mat ? bucket(arc.mat) : wb, p[0] + ux * t - nx * arc.w / 2, yBot, p[1] + uz * t - nz * arc.w / 2, arc.w, yA - yBot, arc.w, ang, ts, pa);
        }
      }
      if (hasPitched && len > 6 && s.kind !== 'greenhouse') {
        const nDs = Math.max(2, Math.round(len / 16) + 1);
        const dsb = bucket('rail');
        for (let k = 0; k < nDs; k++) {
          const t = 0.35 + (k / (nDs - 1)) * (len - 0.7);
          if (hasDoor && Math.abs(t - doorU) < 2.2) continue;
          const dx0 = p[0] + ux * t + nx * 0.09, dz0 = p[1] + uz * t + nz * 0.09;
          const yG = Math.min(pad, hf.surface(dx0 + nx * 0.3, dz0 + nz * 0.3)) - 0.05;
          addBox(dsb, dx0, yG, dz0, 0.09, pad + s.h + 0.05 - yG, 0.09, ang, 1);
          addBox(dsb, p[0] + ux * t + nx * 0.2, yG, p[1] + uz * t + nz * 0.2, 0.1, 0.12, 0.32, ang, 1);   // splash shoe
        }
      }
      // wall lights beside the entrance
      if (hasDoor && !(s.arcade && len > 8)) {
        for (const sg of [-1, 1]) {
          const t = doorU + sg * 1.9;
          addBox(bucket('lamp'), p[0] + ux * t + nx * 0.08, pad + 2.55, p[1] + uz * t + nz * 0.08, 0.18, 0.32, 0.16, ang, 1);
        }
      }
      // brick ground storey (Poly Canyon Village): a separate quad in the brick material, the stucco starts above it
      if (s.brickBase && !arc && s.h > s.floorH * 1.5) {
        const yB = pad + s.floorH, bb = bucket(s.baseMat || 'brick_red');
        const Db = [s.baseMat ? 3 : 0, 0, D[2], D[3]];
        const b0 = bb.vert(p[0], wallFrom, p[1], nS[0], 0, nS[1], 0, 0, [0, pad, sp, s.floorH], B, C, Db);
        const b1 = bb.vert(q[0], wallFrom, q[1], nE[0], 0, nE[1], len, 0, [len, pad, sp, s.floorH], B, C, Db);
        const b2 = bb.vert(q[0], yB, q[1], nE[0], 0, nE[1], len, 1, [len, pad, sp, s.floorH], B, C, Db);
        const b3 = bb.vert(p[0], yB, p[1], nS[0], 0, nS[1], 0, 1, [0, pad, sp, s.floorH], B, C, Db);
        bb.tri(b1, b0, b3); bb.tri(b1, b3, b2);
        // cast-stone course on top of the brick
        addBox(bucket('concrete_plain'), (p[0] + q[0]) / 2 + nx * 0.06, yB - 0.1, (p[1] + q[1]) / 2 + nz * 0.06, len + 0.12, 0.28, 0.16, ang, 1.6);
        wallFrom = yB;
      }
      // walls running along a measured vault volume (the Rec Center gyms) take the vault's cladding, without windows
      const onV = s.vaultWall && vaults.some((vt) => { const mx = (p[0] + q[0]) / 2 - vt.c[0], mz = (p[1] + q[1]) / 2 - vt.c[1], ca = Math.cos(vt.ang), sa = Math.sin(vt.ang);
        const u = Math.abs(mx * ca + mz * sa), v = Math.abs(-mx * sa + mz * ca); return u <= vt.L / 2 + 3 && v <= vt.W / 2 + 3 && (u >= vt.L / 2 - 3 || v >= vt.W / 2 - 3); });
      const wE = onV ? bucket(s.vaultWall) : wb, tE = onV ? (mats[s.vaultWall]?.userData.size || 1) : ts;
      const BE = onV ? [s.winW, s.winH, 0, seed] : B, CE = onV ? [s.h, 0, 0, 0] : C;
      // optional differently clad/tinted lower storeys (yakʔitʸutʸu's sandstone-travertine bases): emitted in two stacked strips
      const hasSplit = (s.basePal != null || s.baseWall) && s.baseH && pad + s.baseH > wallFrom + 0.5 && pad + s.baseH < yTop - 0.5;
      const ySplit = hasSplit ? pad + s.baseH : null;
      const baseBk = s.baseWall && !onV ? bucket(s.baseWall) : wE;
      const baseTs = s.baseWall && !onV ? (mats[s.baseWall]?.userData.size || 1) : tE;
      const strips = ySplit
        ? [[wallFrom, ySplit, [s.baseStone ? 2 : D[0], D[1], D[2], s.basePal != null ? s.basePal / 7 : D[3]], baseBk, baseTs], [ySplit, yTop, D, wE, tE]]
        : [[wallFrom, yTop, D, wE, tE]];
      for (const [ya, yb, Dk, bkt, bts] of strips) {
        const v0 = bkt.vert(p[0], ya, p[1], nS[0], 0, nS[1], 0, ya / bts, [0, pad, sp, s.floorH], BE, CE, Dk);
        const v1 = bkt.vert(q[0], ya, q[1], nE[0], 0, nE[1], len / bts, ya / bts, [len, pad, sp, s.floorH], BE, CE, Dk);
        const v2 = bkt.vert(q[0], yb, q[1], nE[0], 0, nE[1], len / bts, yb / bts, [len, pad, sp, s.floorH], BE, CE, Dk);
        const v3 = bkt.vert(p[0], yb, p[1], nS[0], 0, nS[1], 0, yb / bts, [0, pad, sp, s.floorH], BE, CE, Dk);
        bkt.tri(v1, v0, v3); bkt.tri(v1, v3, v2);
      }
      // crisp dark-bronze horizontal reveal trim at lower-storey cladding transition (yakʔitʸutʸu)
      if (ySplit && s.baseWall && len > 1.2 && !isCut(i)) {
        addBox(bucket('bronze_dark'), (p[0] + q[0]) / 2 + nx * 0.05, ySplit - 0.07, (p[1] + q[1]) / 2 + nz * 0.05, len + 0.08, 0.14, 0.14, ang, 1);
      }
      // sleek horizontal architectural sunshade eyebrows over sunlit upper-floor windows (yakʔitʸutʸu)
      if (s.eyebrows && len >= 6.5 && !isCut(i) && (nx * 0.35 + nz * 0.94 > -0.25)) {
        const eb = bucket(s.eyebrowMat || 'bronze_dark');
        const out = s.eyebrowOut || 0.44;
        // Match the shader's punched openings. Leave daylight between adjacent room shades.
        const shadeW = Math.min(sp - 0.18, s.winW + 0.42);
        const head = (s.floorH - s.winH) * 0.42 + s.winH;
        for (let fl = 1; fl < s.floors; fl++) {
          const yEy = pad + fl * s.floorH + head + 0.10;
          if (yEy > yTop - 0.5) continue;
          for (let bay = 0; bay < cols; bay++) {
            const u = (bay + 0.5) * sp;
            const x = p[0] + ux * u, z = p[1] + uz * u;
            addBox(eb, x + nx * (out / 2 - 0.02), yEy, z + nz * (out / 2 - 0.02), shadeW, 0.08, out, ang, 1);
          }
        }
      }
      // warm cedar vertical louver accent screens on select modern bays (Welcome Center, Scout Coffee)
      if (s.woodLouvers && len >= 6.0 && !isCut(i) && (i % 2 === 0)) {
        const lb = bucket('cedar_wood'), bb = bucket('bronze_dark');
        const segW = Math.min(len * 0.38, 6.0);
        const u0 = len * 0.16;
        const y0L = pad + 0.45, hL = Math.max(2.0, s.h - 0.8);
        const nSlat = Math.max(4, Math.round(segW / 0.36));
        for (let sl = 0; sl < nSlat; sl++) {
          const uS = u0 + (sl / (nSlat - 1)) * segW;
          addBox(lb, p[0] + ux * uS + nx * 0.28, y0L, p[1] + uz * uS + nz * 0.28, 0.06, hL, 0.26, ang, 1);
        }
        addBox(bb, p[0] + ux * (u0 + segW / 2) + nx * 0.28, y0L - 0.04, p[1] + uz * (u0 + segW / 2) + nz * 0.28, segW + 0.16, 0.07, 0.30, ang, 1);
        addBox(bb, p[0] + ux * (u0 + segW / 2) + nx * 0.28, y0L + hL, p[1] + uz * (u0 + segW / 2) + nz * 0.28, segW + 0.16, 0.07, 0.30, ang, 1);
      }
    }

    // ---- courtyard walls: the inner rings of buildings with holes (Dexter, ...) face their courtyards
    if (b.holes && !b._split) {
      for (let H of b.holes) {
        if (ringArea(H) > 0) H = revRing(H);
        const m = H.length / 2;
        for (let i = 0; i < m; i++) {
          const p = [H[i * 2], H[i * 2 + 1]], q = [H[((i + 1) % m) * 2], H[((i + 1) % m) * 2 + 1]];
          const dx = q[0] - p[0], dz = q[1] - p[1], len = Math.hypot(dx, dz);
          if (len < 0.05) continue;
          const nx = dz / len, nz = -dx / len;
          const cols = Math.max(1, Math.round(len / spBase)), sp = len / cols;
          const ek = len < s.winW + 0.9 && kind !== 6 ? 0 : kind;
          const Bh = [s.winW, s.winH, ek, seed], Ch = [s.h, 0, 0, 0], Dh = [bandFlag(s), (s.trim ? 1 : 0) + (s.lites ? 2 : 0), s.recess ?? 0.18, (s.pal || 0) / 7];
          const v0 = wb.vert(p[0], yBot, p[1], nx, 0, nz, 0, yBot / ts, [0, pad, sp, s.floorH], Bh, Ch, Dh);
          const v1 = wb.vert(q[0], yBot, q[1], nx, 0, nz, len / ts, yBot / ts, [len, pad, sp, s.floorH], Bh, Ch, Dh);
          const v2 = wb.vert(q[0], yTop, q[1], nx, 0, nz, len / ts, yTop / ts, [len, pad, sp, s.floorH], Bh, Ch, Dh);
          const v3 = wb.vert(p[0], yTop, p[1], nx, 0, nz, 0, yTop / ts, [0, pad, sp, s.floorH], Bh, Ch, Dh);
          wb.tri(v1, v0, v3); wb.tri(v1, v3, v2);
        }
      }
    }

    // ---- projecting glazed entry atrium (Baker / Frost / PAC) on the chosen entrance bay
    if (s.atrium && doorEdge >= 0 && !(b._part > 0)) {
      const i = doorEdge;
      const p = [P[i * 2], P[i * 2 + 1]], q = [P[((i + 1) % n) * 2], P[((i + 1) % n) * 2 + 1]];
      const dx = q[0] - p[0], dz = q[1] - p[1], len = Math.hypot(dx, dz) || 1;
      const ux = dx / len, uz = dz / len, nx = dz / len, nz = -dx / len;
      addAtrium(bucket, wallKey, mats, s, p, ux, uz, nx, nz, doorU, pad, seed, ts, s.pal || 0, Math.atan2(dz, dx));
    }
    if (s.drum && doorEdge >= 0 && !(b._part > 0)) {
      const i = doorEdge;
      const p = [P[i * 2], P[i * 2 + 1]], q = [P[((i + 1) % n) * 2], P[((i + 1) % n) * 2 + 1]];
      const dx = q[0] - p[0], dz = q[1] - p[1], len = Math.hypot(dx, dz) || 1;
      const ux = dx / len, uz = dz / len, nx = dz / len, nz = -dx / len;
      addDrum(bucket, wallKey, mats, s, p, ux, uz, nx, nz, doorU, pad, seed, ts, s.pal || 0);
    }

    // ---- projecting horizontal concrete bands (balcony parapets, heavy fascias)
    if (s.bands) {
      for (const bd of s.bands) {
        const y = bd.top ? pad + s.h + (s.parapet || 0) - bd.h + 0.04 : pad + bd.y;
        if (lift && y < pad + lift - 0.01) continue;
        addBandRing(bucket(bd.mat || s.wall), P, y, bd.h, bd.out, isCut);
      }
    }
    // ---- explicit volumes from the landmark table (glazed lanterns, towers) with optional louvers
    if (s.boxes && !(b._part > 0)) for (const bx of s.boxes) addLandmarkBox(bucket, bx, pad, seed);
    if (s.stairs && !(b._part > 0)) for (const st of s.stairs) addStair(bucket, st, pad);
    if (s.clocks && !(b._part > 0)) for (const ck of s.clocks) {
      const [nx, nz] = ck.n, ux = -nz, uz = nx, R = ck.r, [x, z] = ck.c;
      addQuad(bucket('clock'), [[x - ux * R, pad + ck.y - R, z - uz * R], [x + ux * R, pad + ck.y - R, z + uz * R], [x + ux * R, pad + ck.y + R, z + uz * R], [x - ux * R, pad + ck.y + R, z - uz * R]], [nx, 0, nz], [[1, 0], [0, 0], [0, 1], [1, 1]]);
    }
    if (s.lanterns && !(b._part > 0)) for (const ln of s.lanterns) addLantern(bucket, b._full || P, pad, s.h, s.floorH, ln, seed);
    // ---- breezeway under a bridge part: soffit (with a light strip) + paved floor
    if (lift) {
      const contour = []; for (let i = 0; i < n; i++) contour.push(new THREE.Vector2(P[i * 2], P[i * 2 + 1]));
      let tris = []; try { tris = THREE.ShapeUtils.triangulateShape(contour, []); } catch (e) { tris = []; }
      const cb = bucket('concrete_plain');
      for (const [yy, up] of [[pad + lift, false], [pad + 0.05, true]]) {
        const base = cb.pos.length / 3;
        for (const v of contour) cb.vert(v.x, yy, v.y, 0, up ? 1 : -1, 0, v.x / 1.5, v.y / 1.5);
        for (const t of tris) {
          const a = contour[t[0]], bb = contour[t[1]], c = contour[t[2]];
          const cr = (bb.x - a.x) * (c.y - a.y) - (bb.y - a.y) * (c.x - a.x);
          if ((cr < 0) === up) cb.tri(base + t[0], base + t[1], base + t[2]); else cb.tri(base + t[0], base + t[2], base + t[1]);
        }
      }
    }

    // ---- roofs
    if (flat) {
      const contour = []; for (let i = 0; i < n; i++) contour.push(new THREE.Vector2(P[i * 2], P[i * 2 + 1]));
      const holes = (b.holes || []).map((h) => { const r = []; for (let i = 0; i < h.length; i += 2) r.push(new THREE.Vector2(h[i], h[i + 1])); return r; });
      let tris = [];
      try { tris = THREE.ShapeUtils.triangulateShape(contour, holes); } catch (e) { tris = []; }
      const all = contour.concat(...holes);
      const rts = 1;
      const base = rb.pos.length / 3;
      for (const v of all) rb.vert(v.x, wallTop + 0.02, v.y, 0, 1, 0, v.x / rts, v.y / rts);
      for (const t of tris) {
        const a = all[t[0]], bb = all[t[1]], c = all[t[2]];
        const cr = (bb.x - a.x) * (c.y - a.y) - (bb.y - a.y) * (c.x - a.x); // (b-a)x(c-a) in x,z plane; +y normal when this is negative
        if (cr < 0) rb.tri(base + t[0], base + t[1], base + t[2]); else rb.tri(base + t[0], base + t[2], base + t[1]);
      }
      // parapet inner faces
      if (s.parapet > 0.05) {
        const pw = bucket(isGlass ? 'glass' : wallKey);
        for (let i = 0; i < n; i++) {
          const p = [P[i * 2], P[i * 2 + 1]], q = [P[((i + 1) % n) * 2], P[((i + 1) % n) * 2 + 1]];
          const dx = q[0] - p[0], dz = q[1] - p[1], len = Math.hypot(dx, dz);
          if (len < 0.05) continue;
          const nx = -dz / len, nz = dx / len; // inward
          const y0 = wallTop, y1 = yTop;
          const v0 = pw.vert(p[0], y0, p[1], nx, 0, nz, 0, y0 / ts);
          const v1 = pw.vert(q[0], y0, q[1], nx, 0, nz, len / ts, y0 / ts);
          const v2 = pw.vert(q[0], y1, q[1], nx, 0, nz, len / ts, y1 / ts);
          const v3 = pw.vert(p[0], y1, p[1], nx, 0, nz, 0, y1 / ts);
          pw.tri(v0, v1, v2); pw.tri(v0, v2, v3);
        }
      }
      // crisp parapet coping + coloured fascia band (PAC red eaves, Baker / Frost pale coping, YTT dark-bronze cap)
      if (s.coping) addEdgeBand(bucket(s.copingMat || 'coping'), P, yTop + 0.01, s.copingH ?? 0.13, s.copingD ?? 0.52, 0, 1);
      if (s.fascia) addEdgeBand(bucket(s.fascia), P, yTop - 0.55, 0.34, 0.17, 0.07, 1);
      if (s.plinth) addEdgeBand(bucket(s.plinthMat || 'vg_limestone'), P, pad - 0.45, 0.95, 0.16, 0.05, 1.6);
      if (s.solarRoof) addSolarArray(bucket, P, wallTop + 0.05, s, seed);
      if (s.woodCanopy) addWoodCanopy(bucket, P, pad, yTop, s.woodCanopy);
      // rooftop equipment measured by LiDAR (HVAC units, stair/elevator penthouses)
      if (useL && lb.units && lb.units.length && !s.noUnits) {
        for (const u of lb.units) {
          const [ux0, uz0, uw, ud, ua, uh, ub] = u;
          if (b._split && !insideRing(ux0, uz0, P)) continue;
          if (inVault(ux0, uz0)) continue;
          const big = uw * ud > 22;
          const key = big ? (s.unitMat || 'concrete_light') : 'metal_silver';
          addBox(bucket(key), ux0, pad + ub - 0.05, uz0, Math.max(0.6, uw - 0.15), Math.max(0.4, uh), Math.max(0.6, ud - 0.15), ua, big ? 1.8 : 1.1,
            big ? [[0, pad + ub, 1, 3.4], [0, 0, 0, seed], [uh + ub, 0, 0, 0], [0, 0, 0.1, 0]] : undefined);
        }
      } else if (!s.pac && s.kind !== 'house' && b.a > 350 && !useL) {
        const mb = bucket('metal_silver');
        const count = Math.min(6, Math.floor(b.a / 700) + 1);
        let tries = 0, placed = 0;
        const minX = Math.min(...P.filter((_, i) => i % 2 === 0)), maxX = Math.max(...P.filter((_, i) => i % 2 === 0));
        const minZ = Math.min(...P.filter((_, i) => i % 2 === 1)), maxZ = Math.max(...P.filter((_, i) => i % 2 === 1));
        while (placed < count && tries++ < 40) {
          const x = minX + rnd() * (maxX - minX), z = minZ + rnd() * (maxZ - minZ);
          if (!insideRing(x, z, P)) continue;
          // keep clear of the edges
          if (!insideRing(x + 3, z, P) || !insideRing(x - 3, z, P) || !insideRing(x, z + 3, P) || !insideRing(x, z - 3, P)) continue;
          const w = 1.6 + rnd() * 2.6, d = 1.4 + rnd() * 2.2, h = 0.9 + rnd() * 1.1;
          addBox(mb, x, wallTop + 0.02, z, w, h, d, rnd() * Math.PI, 1.1);
          placed++;
        }
      }
    } else {
      const o = s.roofMat && s.roofMat.startsWith('metal') ? 0.3 : (s.eave ?? 0.55);
      if (hasPoly) addPolyRoof(rb, P, wallTop, s, b.a, bucket('trim'));
      else for (const r of b.rects) addPitchedRoof(rb, wb, r, wallTop, s, o, ts, wallKey, bucket('trim'));
    }

    if (flat && s.pac) addPacShells(bucket, s, pad, seed, hf);
    // ---- bespoke swept airfoil roof (PAC): a large wing over the glass base
    if (flat && s.airfoil) addAirfoilRoof(bucket('roof_metal_silver'), bucket('fascia_red'), bucket('metal_silver'), P, wallTop + (s.parapet || 0) + (s.airfoil.lift || 0), s.airfoil);

    // ---- big flat sun canopy floating above the roof on slim posts (Engineering IV group)
    if (s.canopy && flat) {
      const tierTop = (useL && lb.tiers && !b._split) ? Math.max(s.h, ...lb.tiers.map((t) => t.h)) : s.h;
      const yC = pad + tierTop + (s.canopyLift ?? 2.8), off = s.canopyOut ?? 1.6, m = n;
      const ring = [];
      for (let i = 0; i < m; i++) {
        const p0 = [P[((i + m - 1) % m) * 2], P[((i + m - 1) % m) * 2 + 1]], p1 = [P[i * 2], P[i * 2 + 1]], p2 = [P[((i + 1) % m) * 2], P[((i + 1) % m) * 2 + 1]];
        const d0 = [p1[0] - p0[0], p1[1] - p0[1]], d1 = [p2[0] - p1[0], p2[1] - p1[1]];
        const l0 = Math.hypot(...d0) || 1, l1 = Math.hypot(...d1) || 1;
        const n0 = [d0[1] / l0, -d0[0] / l0], n1 = [d1[1] / l1, -d1[0] / l1];
        const k = 1 + n0[0] * n1[0] + n0[1] * n1[1];
        ring.push(new THREE.Vector2(p1[0] + (n0[0] + n1[0]) / Math.max(k, 0.5) * off, p1[1] + (n0[1] + n1[1]) / Math.max(k, 0.5) * off));
      }
      let tris = []; try { tris = THREE.ShapeUtils.triangulateShape(ring, []); } catch (e) { tris = []; }
      const cb = bucket('trim');
      for (const [yy, ny] of [[yC + 0.25, 1], [yC, -1]]) {
        const base = cb.pos.length / 3;
        for (const v of ring) cb.vert(v.x, yy, v.y, 0, ny, 0, v.x, v.y);
        for (const t of tris) {
          const a0 = ring[t[0]], b0 = ring[t[1]], c0 = ring[t[2]];
          const cr = (b0.x - a0.x) * (c0.y - a0.y) - (b0.y - a0.y) * (c0.x - a0.x);
          if ((cr < 0) === (ny > 0)) cb.tri(base + t[0], base + t[1], base + t[2]); else cb.tri(base + t[0], base + t[2], base + t[1]);
        }
      }
      for (let i = 0; i < m; i++) {               // fascia + posts at the corners
        const a0 = ring[i], b0 = ring[(i + 1) % m]; const L = Math.hypot(b0.x - a0.x, b0.y - a0.y); if (L < 0.5) continue;
        addBox(cb, (a0.x + b0.x) / 2, yC, (a0.y + b0.y) / 2, L, 0.25, 0.12, Math.atan2(b0.y - a0.y, b0.x - a0.x), 1);
        if (L > 8) addBox(bucket('rail'), P[i * 2], pad + s.h, P[i * 2 + 1], 0.22, yC - pad - s.h, 0.22, 0, 1);
      }
    }

    // ---- taller parts measured by LiDAR (stair towers, upper storeys, fly towers ...) stacked on the base volume
    let topH = s.h;
    if (useL && lb.tiers && flat && !s.noTiers) {
      const tiers = lb.tiers.slice().sort((a, b2) => a.h - b2.h);
      let prevH = s.h;
      for (const t of tiers) {
        if (t.h < prevH + 1.2) continue;
        for (const ring0 of t.rings) {
          let ring = ring0;
          if (b._split) { let rx = 0, rz = 0; const rn = ring.length / 2; for (let i = 0; i < ring.length; i += 2) { rx += ring[i]; rz += ring[i + 1]; } if (!insideRing(rx / rn, rz / rn, P)) continue; }
          { let rx = 0, rz = 0; const rn = ring.length / 2; for (let i = 0; i < ring.length; i += 2) { rx += ring[i]; rz += ring[i + 1]; } if (inVault(rx / rn, rz / rn, -1)) continue; }
          let ar = 0; for (let i = 0; i < ring.length; i += 2) { const j = (i + 2) % ring.length; ar += ring[i] * ring[j + 1] - ring[j] * ring[i + 1]; }
          if (ar < 0) { const rr = []; for (let i = ring.length - 2; i >= 0; i -= 2) rr.push(ring[i], ring[i + 1]); ring = rr; }
          emitPrism(ring, pad + prevH - 0.06, pad + t.h, t.h, !!s.tierBlank);
        }
        prevH = t.h; topH = Math.max(topH, t.h);
      }
    }
    // ---- curved / sloped roof volumes measured by LiDAR (barrel-vaulted gyms, hangars, curved shed roofs):
    //      the measured cross-section swept along the volume's axis, with end and side walls following it
    if (flat && vaults.length) {
      for (const vt of vaults) {
        if (b._split && !insideRing(vt.c[0], vt.c[1], P)) continue;
        const ca = Math.cos(vt.ang), sa = Math.sin(vt.ang), e1 = [ca, sa], e2 = [-sa, ca];
        const hl = vt.L / 2, hw = vt.W / 2, pr = vt.prof, NS = pr.length, st = vt.W / NS;
        const to = (u, v) => [vt.c[0] + u * e1[0] + v * e2[0], vt.c[1] + u * e1[1] + v * e2[1]];
        const vs = [-hw], hs = [pr[0] - (pr[1] - pr[0]) * 0.5];
        for (let j = 0; j < NS; j++) { vs.push(-hw + (j + 0.5) * st); hs.push(pr[j]); }
        vs.push(hw); hs.push(pr[NS - 1] + (pr[NS - 1] - pr[NS - 2]) * 0.5);
        // densify with a Catmull-Rom pass so the vault reads as a smooth curve, not 13 facets
        const V = [], Y = [];
        for (let k = 0; k < vs.length - 1; k++) {
          const h0 = hs[Math.max(0, k - 1)], h1 = hs[k], h2 = hs[k + 1], h3 = hs[Math.min(hs.length - 1, k + 2)];
          const sub = k === 0 || k === vs.length - 2 ? 1 : 3;
          for (let q = 0; q < sub; q++) {
            const t = q / sub, t2 = t * t, t3 = t2 * t;
            V.push(vs[k] + (vs[k + 1] - vs[k]) * t);
            Y.push(pad + Math.max(s.h + 0.3, 0.5 * (2 * h1 + (-h0 + h2) * t + (2 * h0 - 5 * h1 + 4 * h2 - h3) * t2 + (-h0 + 3 * h1 - 3 * h2 + h3) * t3)));
          }
        }
        V.push(vs[vs.length - 1]); Y.push(pad + Math.max(s.h + 0.3, hs[hs.length - 1]));
        const M = V.length;
        const nrm = V.map((_, k) => { const k0 = Math.max(0, k - 1), k1 = Math.min(M - 1, k + 1); const dv = V[k1] - V[k0], dy = Y[k1] - Y[k0], l = Math.hypot(dv, dy) || 1; return [-dy / l, dv / l]; });
        const arc = [0]; for (let k = 1; k < M; k++) arc.push(arc[k - 1] + Math.hypot(V[k] - V[k - 1], Y[k] - Y[k - 1]));
        const vbk = bucket(s.vaultRoof || (aerCls === 'tile' ? 'roof_clay' : 'roof_metal_silver'));
        const keepT = vbk.tint; vbk.tint = [1, 1, 1];
        const o = 0.35;                                             // small overhang at the eaves and ends
        const base = vbk.pos.length / 3;
        for (let k = 0; k < M; k++) {
          const vv = V[k] + (k === 0 ? -o : k === M - 1 ? o : 0);
          for (const u of [-hl - o, hl + o]) {
            const p = to(u, vv);
            vbk.vert(p[0], Y[k], p[1], nrm[k][0] * e2[0], nrm[k][1], nrm[k][0] * e2[1], u + hl, arc[k]);
          }
        }
        for (let k = 0; k < M - 1; k++) { const a0 = base + k * 2, a1 = a0 + 1, b0 = a0 + 2, b1 = a0 + 3; vbk.tri(a0, b0, b1); vbk.tri(a0, b1, a1); }
        vbk.tint = keepT;
        // walls: down to the ground in their own cladding (Rec Center gym box), else from the main roof up
        const toG = !!s.vaultGround;
        const vw = s.vaultWall ? bucket(s.vaultWall) : wb, vts = s.vaultWall ? (mats[s.vaultWall]?.userData.size || 1) : ts;
        const yW0 = toG ? yBot : pad + s.h - 0.06, off = toG ? 0.12 : 0;
        const Dv = [0, 0, 0.1, (s.pal || 0) / 7], Bv = [0, 0, 0, seed], Cv = [s.h, 0, 0, 0];
        for (const sg of [-1, 1]) {
          const nx = e1[0] * sg, nz = e1[1] * sg;
          for (let k = 0; k < M - 1; k++) {
            const pA = to(sg * (hl + off), V[k]), pB = to(sg * (hl + off), V[k + 1]);
            const uA = (V[k] + hw), uB = (V[k + 1] + hw);
            const i0 = vw.vert(pA[0], yW0, pA[1], nx, 0, nz, uA / vts, yW0 / vts, [uA, pad, 4, s.floorH], Bv, Cv, Dv);
            const i1 = vw.vert(pB[0], yW0, pB[1], nx, 0, nz, uB / vts, yW0 / vts, [uB, pad, 4, s.floorH], Bv, Cv, Dv);
            const i2 = vw.vert(pB[0], Y[k + 1], pB[1], nx, 0, nz, uB / vts, Y[k + 1] / vts, [uB, pad, 4, s.floorH], Bv, Cv, Dv);
            const i3 = vw.vert(pA[0], Y[k], pA[1], nx, 0, nz, uA / vts, Y[k] / vts, [uA, pad, 4, s.floorH], Bv, Cv, Dv);
            // (pB - pA) runs along +e2, so (i0, i1, i2) faces -e1: outward on the -u end
            if (sg < 0) { vw.tri(i0, i1, i2); vw.tri(i0, i2, i3); } else { vw.tri(i0, i2, i1); vw.tri(i0, i3, i2); }
          }
        }
        for (const sg of [-1, 1]) {
          const nx = e2[0] * sg, nz = e2[1] * sg, k = sg < 0 ? 0 : M - 1;
          const pA = to(-hl, V[k] + sg * off), pB = to(hl, V[k] + sg * off);
          const i0 = vw.vert(pA[0], yW0, pA[1], nx, 0, nz, 0, yW0 / vts, [0, pad, 4, s.floorH], Bv, Cv, Dv);
          const i1 = vw.vert(pB[0], yW0, pB[1], nx, 0, nz, vt.L / vts, yW0 / vts, [vt.L, pad, 4, s.floorH], Bv, Cv, Dv);
          const i2 = vw.vert(pB[0], Y[k], pB[1], nx, 0, nz, vt.L / vts, Y[k] / vts, [vt.L, pad, 4, s.floorH], Bv, Cv, Dv);
          const i3 = vw.vert(pA[0], Y[k], pA[1], nx, 0, nz, 0, Y[k] / vts, [0, pad, 4, s.floorH], Bv, Cv, Dv);
          if (sg > 0) { vw.tri(i0, i1, i2); vw.tri(i0, i2, i3); } else { vw.tri(i0, i2, i1); vw.tri(i0, i3, i2); }   // (pB - pA) along +e1: faces +e2
        }
        topH = Math.max(topH, Math.max(...pr));
      }
    }
    // ---- clay-tile wings: walls up to the measured eave, then a hipped / gabled tile roof over the wing's rectangle
    const roofWings = s.roofWings ?? wings.map(([k, eave, , pitch, gable, dark]) => ({
      rect: b.rects[k], eave, pitch, gable, dark,
    }));
    for (const { rect: r, eave, pitch, gable = true, dark } of roofWings) {
      const [rcx, rcz, rhw, rhd, rang] = r;
      const yE = pad + Math.max(eave, s.h);
      const ca = Math.cos(rang), sa = Math.sin(rang);
      const corner = (u, v) => [rcx + u * ca - v * sa, rcz + u * sa + v * ca];
      const ring = [...corner(-rhw, -rhd), ...corner(rhw, -rhd), ...corner(rhw, rhd), ...corner(-rhw, rhd)];
      if (yE > wallTop + 0.3) {
        const m = 4;
        for (let i = 0; i < m; i++) {
          const p = [ring[i * 2], ring[i * 2 + 1]], q = [ring[((i + 1) % m) * 2], ring[((i + 1) % m) * 2 + 1]];
          const dx = q[0] - p[0], dz = q[1] - p[1], len = Math.hypot(dx, dz); if (len < 0.5) continue;
          let nx = dz / len, nz = -dx / len;
          const mx = (p[0] + q[0]) / 2, mz = (p[1] + q[1]) / 2;
          if ((mx - rcx) * nx + (mz - rcz) * nz < 0) { nx = -nx; nz = -nz; }   // outward
          const cols = Math.max(1, Math.round(len / spBase)), sp = len / cols, ek = len < s.winW + 0.9 ? 0 : kind;
          const Bw = [s.winW, s.winH, ek, seed], Cw = [Math.max(eave, s.h), 0, 0, 0], Dw = [bandFlag(s), (s.trim ? 1 : 0) + (s.lites ? 2 : 0), s.recess ?? 0.18, (s.pal || 0) / 7];
          const y0 = wallTop - 0.06;
          const v0 = wb.vert(p[0], y0, p[1], nx, 0, nz, 0, y0 / ts, [0, pad, sp, s.floorH], Bw, Cw, Dw);
          const v1 = wb.vert(q[0], y0, q[1], nx, 0, nz, len / ts, y0 / ts, [len, pad, sp, s.floorH], Bw, Cw, Dw);
          const v2 = wb.vert(q[0], yE, q[1], nx, 0, nz, len / ts, yE / ts, [len, pad, sp, s.floorH], Bw, Cw, Dw);
          const v3 = wb.vert(p[0], yE, p[1], nx, 0, nz, 0, yE / ts, [0, pad, sp, s.floorH], Bw, Cw, Dw);
          // winding by geometry: (v1 - v0) x (v3 - v0) must point along the outward normal
          if (dz * nx * 1 - dx * nz * 1 > 0) { wb.tri(v1, v0, v3); wb.tri(v1, v3, v2); } else { wb.tri(v0, v1, v2); wb.tri(v0, v2, v3); }
        }
      }
      const wk = dark ? 'roof_clay_dark' : 'roof_clay', tb = bucket(wk), keepT = tb.tint; tb.tint = [1, 1, 1];
      const sW = { ...s, roof: gable ? 'gable' : 'hip', pitch: Math.min(0.7, Math.max(0.25, pitch)), roofMat: wk, eave: 0.6 };
      addPitchedRoof(tb, wb, r, yE, sW, 0.6, ts, wallKey, bucket('trim'));
      tb.tint = keepT;
      topH = Math.max(topH, Math.max(eave, s.h) + Math.min(rhw, rhd) * sW.pitch);
    }
    // ---- towers measured by LiDAR (clock / stair towers) rising above the roof: walls up to the eave + pyramid or flat top
    if (useL && lb.towers) {
      for (const tw of lb.towers) {
        if (tw.eave < s.h + 1.5) continue;
        const ca = Math.cos(tw.ang), sa = Math.sin(tw.ang);
        const pyr = tw.top - tw.eave > 0.8;
        const hw2 = Math.max(1.8, tw.w / 2 - (pyr ? 0.5 : 0.1)), hd2 = Math.max(1.8, tw.d / 2 - (pyr ? 0.5 : 0.1));   // LiDAR outline includes the eaves
        const C = (u, v) => [tw.c[0] + u * ca - v * sa, tw.c[1] + u * sa + v * ca];
        const ring = [C(-hw2, -hd2), C(hw2, -hd2), C(hw2, hd2), C(-hw2, hd2)];
        const y0 = wallTop - 0.3, yE = pad + tw.eave;
        const Dt = [bandFlag(s), (s.trim ? 1 : 0) + (s.lites ? 2 : 0), s.recess ?? 0.18, (s.pal || 0) / 7];
        for (let i = 0; i < 4; i++) {
          const p = ring[i], q = ring[(i + 1) % 4];
          const dx = q[0] - p[0], dz = q[1] - p[1], len = Math.hypot(dx, dz);
          let nx = dz / len, nz = -dx / len;
          const mx = (p[0] + q[0]) / 2, mz = (p[1] + q[1]) / 2;
          if ((mx - tw.c[0]) * nx + (mz - tw.c[1]) * nz < 0) { nx = -nx; nz = -nz; }
          const Bt = [Math.min(1.1, s.winW), Math.min(1.5, s.winH), len > 3.2 ? 1 : 0, seed], Ct = [tw.eave, 0, 0, 0];
          const v0 = wb.vert(p[0], y0, p[1], nx, 0, nz, 0, y0 / ts, [0, pad, len / Math.max(1, Math.round(len / 3.2)), 3.6], Bt, Ct, Dt);
          const v1 = wb.vert(q[0], y0, q[1], nx, 0, nz, len / ts, y0 / ts, [len, pad, len / Math.max(1, Math.round(len / 3.2)), 3.6], Bt, Ct, Dt);
          const v2 = wb.vert(q[0], yE, q[1], nx, 0, nz, len / ts, yE / ts, [len, pad, len / Math.max(1, Math.round(len / 3.2)), 3.6], Bt, Ct, Dt);
          const v3 = wb.vert(p[0], yE, p[1], nx, 0, nz, 0, yE / ts, [0, pad, len / Math.max(1, Math.round(len / 3.2)), 3.6], Bt, Ct, Dt);
          if (dz * nx - dx * nz > 0) { wb.tri(v1, v0, v3); wb.tri(v1, v3, v2); } else { wb.tri(v0, v1, v2); wb.tri(v0, v2, v3); }
          if (s.clock) {                                   // clock face high on each side
            const cb = bucket('clock'), R = Math.min(1.25, len * 0.3), cy = yE - R - 0.9, ux = dx / len, uz = dz / len, o = 0.06;
            const cxm = mx + nx * o, czm = mz + nz * o;
            const k0 = cb.vert(cxm - ux * R, cy - R, czm - uz * R, nx, 0, nz, 0, 0), k1 = cb.vert(cxm + ux * R, cy - R, czm + uz * R, nx, 0, nz, 1, 0);
            const k2 = cb.vert(cxm + ux * R, cy + R, czm + uz * R, nx, 0, nz, 1, 1), k3 = cb.vert(cxm - ux * R, cy + R, czm - uz * R, nx, 0, nz, 0, 1);
            if (dz * nx - dx * nz > 0) { cb.tri(k1, k0, k3); cb.tri(k1, k3, k2); } else { cb.tri(k0, k1, k2); cb.tri(k0, k2, k3); }
          }
        }
        const tile = tw.tile != null ? !!tw.tile : aerCls === 'tile';       // the tower's own roof colour in the aerial
        if (pyr) {
          const rk = tile ? 'roof_clay' : 'roof_grey', tb = bucket(rk), keepT = tb.tint; tb.tint = [1, 1, 1];
          const o = 0.55, ew = hw2 + o, ed = hd2 + o, yEa = yE - 0.15;
          const E = [C(-ew, -ed), C(ew, -ed), C(ew, ed), C(-ew, ed)], apex = [tw.c[0], pad + tw.top, tw.c[1]];
          for (let i = 0; i < 4; i++) {
            const a3 = [E[i][0], yEa, E[i][1]], b3 = [E[(i + 1) % 4][0], yEa, E[(i + 1) % 4][1]];
            const ex = b3[0] - a3[0], ez = b3[2] - a3[2], el = Math.hypot(ex, ez);
            let nx = (b3[1] - a3[1]) * (apex[2] - a3[2]) - (b3[2] - a3[2]) * (apex[1] - a3[1]);
            let ny = (b3[2] - a3[2]) * (apex[0] - a3[0]) - (b3[0] - a3[0]) * (apex[2] - a3[2]);
            let nz = (b3[0] - a3[0]) * (apex[1] - a3[1]) - (b3[1] - a3[1]) * (apex[0] - a3[0]);
            const flip = ny < 0; if (flip) { nx = -nx; ny = -ny; nz = -nz; } const nl = Math.hypot(nx, ny, nz) || 1; nx /= nl; ny /= nl; nz /= nl;
            const slopeLen = Math.hypot((a3[0] + b3[0]) / 2 - apex[0], yEa - apex[1], (a3[2] + b3[2]) / 2 - apex[2]);
            const i0 = tb.vert(a3[0], a3[1], a3[2], nx, ny, nz, 0, 0), i1 = tb.vert(b3[0], b3[1], b3[2], nx, ny, nz, el, 0), i2 = tb.vert(apex[0], apex[1], apex[2], nx, ny, nz, el / 2, slopeLen);
            if (!flip) tb.tri(i0, i1, i2); else tb.tri(i0, i2, i1);
          }
          tb.tint = keepT;
        } else {
          const contour = ring.map((pt) => new THREE.Vector2(pt[0], pt[1]));
          const base = rb.pos.length / 3;
          for (const v of contour) rb.vert(v.x, yE + 0.02, v.y, 0, 1, 0, v.x, v.y);
          const cr = (contour[1].x - contour[0].x) * (contour[2].y - contour[0].y) - (contour[1].y - contour[0].y) * (contour[2].x - contour[0].x);
          if (cr < 0) { rb.tri(base, base + 1, base + 2); rb.tri(base, base + 2, base + 3); } else { rb.tri(base, base + 2, base + 1); rb.tri(base, base + 3, base + 2); }
        }
        topH = Math.max(topH, tw.top);
      }
    }
    function emitPrism(R2, y0, y1, topRel, blank = false) {
      const m = R2.length / 2, par = 0.45;
      const tw = (blank && s.tierWall) ? bucket(s.tierWall) : wb;
      const tts = (blank && s.tierWall) ? (mats[s.tierWall]?.userData.size || ts) : ts;
      for (let i = 0; i < m; i++) {
        const p = [R2[i * 2], R2[i * 2 + 1]], q = [R2[((i + 1) % m) * 2], R2[((i + 1) % m) * 2 + 1]];
        const dx = q[0] - p[0], dz = q[1] - p[1], len = Math.hypot(dx, dz);
        if (len < 0.05) continue;
        const nx = dz / len, nz = -dx / len;
        const cols = Math.max(1, Math.round(len / spBase)), sp = len / cols;
        const ek = blank ? 0 : (len < s.winW + 0.9 ? 0 : kind);
        const B = [s.winW, s.winH, ek, seed], C = [topRel, 0, 0, 0], D = [(blank && s.tierPanel) ? 3 : bandFlag(s), (s.trim ? 1 : 0) + (s.lites ? 2 : 0), s.recess ?? 0.18, (s.pal || 0) / 7];
        const v0 = tw.vert(p[0], y0, p[1], nx, 0, nz, 0, y0 / tts, [0, pad, sp, s.floorH], B, C, D);
        const v1 = tw.vert(q[0], y0, q[1], nx, 0, nz, len / tts, y0 / tts, [len, pad, sp, s.floorH], B, C, D);
        const v2 = tw.vert(q[0], y1 + par, q[1], nx, 0, nz, len / tts, (y1 + par) / tts, [len, pad, sp, s.floorH], B, C, D);
        const v3 = tw.vert(p[0], y1 + par, p[1], nx, 0, nz, 0, (y1 + par) / tts, [0, pad, sp, s.floorH], B, C, D);
        tw.tri(v1, v0, v3); tw.tri(v1, v3, v2);
        // parapet inner face
        const w0 = tw.vert(p[0], y1, p[1], -nx, 0, -nz, 0, y1 / tts), w1 = tw.vert(q[0], y1, q[1], -nx, 0, -nz, len / tts, y1 / tts);
        const w2 = tw.vert(q[0], y1 + par, q[1], -nx, 0, -nz, len / tts, (y1 + par) / tts), w3 = tw.vert(p[0], y1 + par, p[1], -nx, 0, -nz, 0, (y1 + par) / tts);
        tw.tri(w0, w1, w2); tw.tri(w0, w2, w3);
      }
      // coloured fascia just below the upper-storey parapet + pale coping on top
      if (s.fascia) addEdgeBand(bucket(s.fascia), R2, y1 + par - 0.55, 0.34, 0.17, 0.07, 1);
      if (s.coping) addEdgeBand(bucket('coping'), R2, y1 + par + 0.01, 0.13, 0.52, 0, 1);
      if (s.curvedCap) addCurvedCap(rb, R2, y1 + par, s.curvedCap, 1);
      else {
        const contour = []; for (let i = 0; i < m; i++) contour.push(new THREE.Vector2(R2[i * 2], R2[i * 2 + 1]));
        let tris = []; try { tris = THREE.ShapeUtils.triangulateShape(contour, []); } catch (e) { tris = []; }
        const base = rb.pos.length / 3;
        for (const v of contour) rb.vert(v.x, y1 + 0.02, v.y, 0, 1, 0, v.x, v.y);
        for (const t of tris) {
          const a = contour[t[0]], bb = contour[t[1]], c = contour[t[2]];
          const cr = (bb.x - a.x) * (c.y - a.y) - (bb.y - a.y) * (c.x - a.x);
          if (cr < 0) rb.tri(base + t[0], base + t[1], base + t[2]); else rb.tri(base + t[0], base + t[2], base + t[1]);
        }
      }
    }

    if (!lift) colliders.push({ id: b.id, p: P, top: pad + topH + 4, base: yBot, name: b.n, kind: s.kind, cx, cz });
    if (b.n && !(b._part > 0)) info.push({ id: b.id, name: b.n, cx, cz, h: topH, pad });
  }

  const group = new THREE.Group();
  group.name = 'buildings';
  const signMesh = buildSigns(signs);
  if (signMesh) group.add(signMesh);
  for (const [key, bk] of buckets) {
    if (!bk.pos.length) continue;
    const mat = mats[key] || mats.stucco;
    const mesh = bk.toMesh(mat, 'bldg-' + key);
    if (key === 'glass') mesh.castShadow = false;
    group.add(mesh);
  }
  return { group, colliders, info, doors };
}

function pointInsideRing(x, z, P) {
  let c = false;
  for (let i = 0, j = P.length - 2; i < P.length; j = i, i += 2) {
    const xi = P[i], zi = P[i + 1], xj = P[j], zj = P[j + 1];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c;
  }
  return c;
}
function insideRing(x, z, P) {
  let c = false;
  for (let i = 0, j = P.length - 2; i < P.length; j = i, i += 2) {
    const xi = P[i], zi = P[i + 1], xj = P[j], zj = P[j + 1];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c;
  }
  return c;
}

// axis-aligned (rotated about Y) box; attrs = [A,B,C,D] facade attribute sets (optional)
function addBox(bk, cx, y0, cz, w, h, d, ang, ts, attrs) {
  const c = Math.cos(ang), s = Math.sin(ang);
  const hw = w / 2, hd = d / 2;
  const corner = (lx, lz) => [cx + lx * c - lz * s, cz + lx * s + lz * c];
  const P = [corner(-hw, -hd), corner(hw, -hd), corner(hw, hd), corner(-hw, hd)];
  const at = (u) => (attrs ? [[u * ts, attrs[0][1], attrs[0][2], attrs[0][3]], attrs[1], attrs[2], attrs[3]] : [[u * ts, 0, 1, 1], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]]);
  for (let i = 0; i < 4; i++) {
    const p = P[i], q = P[(i + 1) % 4];
    const dx = q[0] - p[0], dz = q[1] - p[1], len = Math.hypot(dx, dz);
    const nx = dz / len, nz = -dx / len;
    const a0 = at(0), a1 = at(len / ts);
    const a = bk.vert(p[0], y0, p[1], nx, 0, nz, 0, 0, ...a0), b = bk.vert(q[0], y0, q[1], nx, 0, nz, len / ts, 0, ...a1);
    const c2 = bk.vert(q[0], y0 + h, q[1], nx, 0, nz, len / ts, h / ts, ...a1), d2 = bk.vert(p[0], y0 + h, p[1], nx, 0, nz, 0, h / ts, ...a0);
    bk.tri(b, a, d2); bk.tri(b, d2, c2);
  }
  const t0 = bk.vert(P[0][0], y0 + h, P[0][1], 0, 1, 0, 0, 0, ...at(0)), t1 = bk.vert(P[1][0], y0 + h, P[1][1], 0, 1, 0, 1, 0, ...at(1));
  const t2 = bk.vert(P[2][0], y0 + h, P[2][1], 0, 1, 0, 1, 1, ...at(1)), t3 = bk.vert(P[3][0], y0 + h, P[3][1], 0, 1, 0, 0, 1, ...at(0));
  // winding chosen so that normal is +y regardless of rotation
  const cr = (P[1][0] - P[0][0]) * (P[2][1] - P[0][1]) - (P[1][1] - P[0][1]) * (P[2][0] - P[0][0]);
  if (cr < 0) { bk.tri(t0, t1, t2); bk.tri(t0, t2, t3); } else { bk.tri(t0, t2, t1); bk.tri(t0, t3, t2); }
}

// run a box along each edge of a footprint (parapet coping / coloured roof fascia bands)
function addEdgeBand(bk, P, y, h, depth, off, ts) {
  const n = P.length / 2;
  for (let i = 0; i < n; i++) {
    const p = [P[i * 2], P[i * 2 + 1]], q = [P[((i + 1) % n) * 2], P[((i + 1) % n) * 2 + 1]];
    const dx = q[0] - p[0], dz = q[1] - p[1], len = Math.hypot(dx, dz);
    if (len < 0.4) continue;
    const nx = dz / len, nz = -dx / len;
    addBox(bk, (p[0] + q[0]) / 2 + nx * off, y, (p[1] + q[1]) / 2 + nz * off, len + 0.06, h, depth, Math.atan2(dz, dx), ts);
  }
}

// glazed entry atrium: a projecting curtain-wall box on the entrance bay, with a metal roof + fascia
function addAtrium(makeBucket, wallKey, mats, s, p, ux, uz, nx, nz, doorU, pad, seed, ts, pal, ang) {
  const { w, d, h } = s.atrium;
  const cx = p[0] + ux * doorU + nx * (d / 2), cz = p[1] + uz * doorU + nz * (d / 2);
  const y0 = pad - 0.06, fh = s.floorH || 4.0;
  const at = [
    [0, pad, 1, fh],
    [s.winW || 1.6, s.winH || 2.0, 6, seed],       // kind 6 = curtain wall (glass + mullions)
    [h, 0, 0, 0],
    [0, 0, 0.10, pal / 7],
  ];
  addBox(makeBucket(wallKey), cx, y0, cz, w, h, d, ang, ts, at);
  const yR = pad + h;
  addBox(makeBucket('concrete_plain'), cx, y0 - 0.24, cz, w + 0.28, 0.28, d + 0.28, ang, 1.5);
  if (!s.atrium.curved) {
    addBox(makeBucket(s.fascia || 'fascia_red'), cx, yR - 0.30, cz, w + 0.62, 0.34, d + 0.62, ang, 1);
    addBox(makeBucket('roof_metal_silver'), cx, yR + 0.02, cz, w + 0.55, 0.22, d + 0.55, ang, 1);
  } else {
    // shallow curved standing-seam canopy (PAC): arch across the width, swept through the depth,
    // with the red fascia following both curved edges
    const vb = makeBucket('roof_metal_silver'), fb = makeBucket(s.fascia || 'fascia_red');
    const NS = 20, rise = Math.min(4.2, d * 0.75 + 1.1);
    const pt = (t, dep) => {
      const u = (t - 0.5) * w, v = dep * d / 2;
      return [cx + ux * u + nx * v, yR + rise * Math.sin(Math.PI * t), cz + uz * u + nz * v];
    };
    const nu = NS + 1, base = vb.pos.length / 3;
    for (let dep = 0; dep < 2; dep++) {
      for (let i = 0; i <= NS; i++) {
        const t = i / NS, [x, y, z] = pt(t, dep ? 1 : -1);
        const dy = rise * Math.PI * Math.cos(Math.PI * t), dx = w;
        let nX = -dy * ux, nY = dx, nZ = -dy * uz;
        const nl = Math.hypot(nX, nY, nZ) || 1;
        vb.vert(x, y, z, nX / nl, nY / nl, nZ / nl, t * w, dep * d);
      }
    }
    for (let i = 0; i < NS; i++) {
      const a = base + i, b = base + i + 1, c = base + nu + i + 1, e = base + nu + i;
      const A = [vb.pos[a * 3], vb.pos[a * 3 + 1], vb.pos[a * 3 + 2]];
      const B = [vb.pos[b * 3], vb.pos[b * 3 + 1], vb.pos[b * 3 + 2]];
      const C = [vb.pos[c * 3], vb.pos[c * 3 + 1], vb.pos[c * 3 + 2]];
      const cy = (B[1] - A[1]) * (C[2] - A[2]) - (B[2] - A[2]) * (C[1] - A[1]);
      if (cy < 0) { vb.tri(a, c, b); vb.tri(a, e, c); } else { vb.tri(a, b, c); vb.tri(a, c, e); }
      for (const dep of [1, -1]) {
        const [x0, y0a, z0] = pt(i / NS, dep), [x1, y1a, z1] = pt((i + 1) / NS, dep);
        const L = Math.hypot(x1 - x0, z1 - z0) || 1;
        addBox(fb, (x0 + x1) / 2, (y0a + y1a) / 2 - 0.16, (z0 + z1) / 2, L + 0.06, 0.30, 0.20, Math.atan2(z1 - z0, x1 - x0), 1);
      }
    }
  }
  // slim mullion posts at the outer corners
  for (const sx of [-1, 1]) {
    const px = cx + ux * (w / 2 - 0.06) * sx + nx * (d / 2 - 0.08);
    const pz = cz + uz * (w / 2 - 0.06) * sx + nz * (d / 2 - 0.08);
    addBox(makeBucket('rail'), px, y0, pz, 0.10, h, 0.10, ang, 1);
  }
}

// cylindrical glazed corner drum (PAC lobby): curtain-wall cylinder with a silver cap and red fascia ring
function addDrum(makeBucket, wallKey, mats, s, p, ux, uz, nx, nz, doorU, pad, seed, ts, pal) {
  const { r, h, off = 0 } = s.drum;
  const cx = s.drum.at ? s.drum.at[0] : p[0] + ux * (doorU + off) + nx * (r * 0.45);
  const cz = s.drum.at ? s.drum.at[1] : p[1] + uz * (doorU + off) + nz * (r * 0.45);
  const y0 = pad - 0.06, fh = s.floorH || 4.0, N = 28;
  const wb = makeBucket(wallKey), bb = makeBucket('roof_metal_silver'), fb = makeBucket(s.fascia || 'fascia_red');
  const D = [0, 0, 0.10, pal / 7];
  const B = [s.winW || 1.6, s.winH || 2.0, 6, seed], C = [h, 0, 0, 0];
  const circ = 2 * Math.PI * r;
  for (let i = 0; i < N; i++) {
    const a0 = (i / N) * Math.PI * 2, a1 = ((i + 1) / N) * Math.PI * 2;
    const c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1);
    const p0 = [cx + c0 * r, cz + s0 * r], p1 = [cx + c1 * r, cz + s1 * r];
    const u0 = (i / N) * circ, u1 = ((i + 1) / N) * circ;
    const v0 = wb.vert(p0[0], y0, p0[1], c0, 0, s0, u0 / ts, y0 / ts, [u0, pad, 3.2, fh], B, C, D);
    const v1 = wb.vert(p1[0], y0, p1[1], c1, 0, s1, u1 / ts, y0 / ts, [u1, pad, 3.2, fh], B, C, D);
    const v2 = wb.vert(p1[0], pad + h, p1[1], c1, 0, s1, u1 / ts, (pad + h) / ts, [u1, pad, 3.2, fh], B, C, D);
    const v3 = wb.vert(p0[0], pad + h, p0[1], c0, 0, s0, u0 / ts, (pad + h) / ts, [u0, pad, 3.2, fh], B, C, D);
    wb.tri(v0, v1, v2); wb.tri(v0, v2, v3);
    // red fascia ring around the top rim
    const f0 = fb.vert(p0[0], pad + h - 0.32, p0[1], c0, 0, s0, 0, 0), f1 = fb.vert(p1[0], pad + h - 0.32, p1[1], c1, 0, s1, 0, 0);
    const f2 = fb.vert(p1[0], pad + h + 0.05, p1[1], c1, 0, s1, 0, 0), f3 = fb.vert(p0[0], pad + h + 0.05, p0[1], c0, 0, s0, 0, 0);
    fb.tri(f0, f1, f2); fb.tri(f0, f2, f3);
  }
  // silver cap disc
  const cbase = bb.pos.length / 3;
  bb.vert(cx, pad + h + 0.06, cz, 0, 1, 0, 0, 0);
  for (let i = 0; i <= N; i++) {
    const a = (i / N) * Math.PI * 2;
    bb.vert(cx + Math.cos(a) * (r + 0.15), pad + h + 0.06, cz + Math.sin(a) * (r + 0.15), 0, 1, 0, Math.cos(a), Math.sin(a));
  }
  for (let i = 0; i < N; i++) bb.tri(cbase, cbase + 1 + i, cbase + 2 + i);
  // plinth
  addBox(makeBucket('concrete_plain'), cx, y0 - 0.22, cz, r * 2.2, 0.26, r * 2.2, 0, 1.5);
}

// recessed-look entrance: stucco portal frame, landing + two steps, steel handrails
function addPortal(wb, cb, rl, o) {
  const { p, ux, uz, nx, nz, doorU, pad, wallH, ang, pal, seed } = o;
  const cx = p[0] + ux * doorU, cz = p[1] + uz * doorU;
  const half = 1.15, pw = 0.5, depth = 0.42, hF = Math.min(wallH - 0.3, 4.5);
  const at = (along, out) => [cx + ux * along + nx * out, cz + uz * along + nz * out];
  const attrs = [[0, pad, 1, 1], [0, 0, 0, seed], [0, 0, 0, 0], [0, 0, 0.12, pal / 7]];
  for (const sg of [-1, 1]) { const [x, z] = at(sg * (half + pw / 2), depth / 2); addBox(wb, x, pad - 0.05, z, pw, hF + 0.05, depth, ang, 2, attrs); }
  { const [x, z] = at(0, depth / 2); addBox(wb, x, pad + 2.75, z, 2 * half + 2 * pw, hF - 2.75, depth, ang, 2, attrs); }
  const wFull = 2 * half + 2 * pw + 0.5;
  { const [x, z] = at(0, depth + 0.55); addBox(cb, x, pad - 0.9, z, wFull, 0.9, 1.1, ang, 1.6); }
  for (let k = 1; k <= 2; k++) { const [x, z] = at(0, depth + 1.1 + (k - 0.5) * 0.34); addBox(cb, x, pad - 0.9, z, wFull, 0.9 - 0.17 * k, 0.34, ang, 1.6); }
  for (const sg of [-1, 1]) {
    const off = sg * (wFull / 2 - 0.08);
    for (const out of [depth + 0.12, depth + 1.1, depth + 1.78]) { const [x, z] = at(off, out); addBox(rl, x, pad - 0.2 - (out > depth + 1.2 ? 0.34 : 0), z, 0.05, 1.1, 0.05, ang, 1); }
    const [x, z] = at(off, depth + 0.95); addBox(rl, x, pad + 0.88, z, 0.05, 0.05, 1.9, ang, 1);
  }
}

// clay ridge / hip cap: a low two-sided prism lying along the segment a->b
function addCap(rb, a, b, wHalf, slope) {
  const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
  const L = Math.hypot(dx, dy, dz); if (L < 0.5) return;
  let px = -dz, pz = dx; const pl = Math.hypot(px, pz); if (pl < 1e-4) return;
  px = (px / pl) * wHalf; pz = (pz / pl) * wHalf;
  const lift = 0.14, drop = wHalf * slope;
  const quad = (p0, p1, p2, p3, u1) => {
    const e1 = [p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]], e2 = [p3[0] - p0[0], p3[1] - p0[1], p3[2] - p0[2]];
    let nx = e1[1] * e2[2] - e1[2] * e2[1], ny = e1[2] * e2[0] - e1[0] * e2[2], nz = e1[0] * e2[1] - e1[1] * e2[0];
    const flip = ny < 0; if (flip) { nx = -nx; ny = -ny; nz = -nz; }
    const nl = Math.hypot(nx, ny, nz) || 1; nx /= nl; ny /= nl; nz /= nl;
    const i0 = rb.vert(p0[0], p0[1], p0[2], nx, ny, nz, 0, 0), i1 = rb.vert(p1[0], p1[1], p1[2], nx, ny, nz, 0, L);
    const i2 = rb.vert(p2[0], p2[1], p2[2], nx, ny, nz, u1, L), i3 = rb.vert(p3[0], p3[1], p3[2], nx, ny, nz, u1, 0);
    if (!flip) { rb.tri(i0, i1, i2); rb.tri(i0, i2, i3); } else { rb.tri(i0, i2, i1); rb.tri(i0, i3, i2); }
  };
  const aL = [a[0] + px, a[1] - drop + 0.02, a[2] + pz], bL = [b[0] + px, b[1] - drop + 0.02, b[2] + pz];
  const aR = [a[0] - px, a[1] - drop + 0.02, a[2] - pz], bR = [b[0] - px, b[1] - drop + 0.02, b[2] - pz];
  const aT = [a[0], a[1] + lift, a[2]], bT = [b[0], b[1] + lift, b[2]];
  quad(aL, bL, bT, aT, wHalf); quad(aR, bR, bT, aT, wHalf);
}

// ---------------------------------------------------------------------------------------------
// Christopher Cohan Performing Arts Center: three stepped, curved silver standing-seam shells that
// wrap the SE plaza. Red edges cap the lower two tiers and the arched hall
// has a rolled silver edge above the clerestory.
const PAC = {
  // front edge of the footprint, SW -> NE (world x,z). Inward normal points NW, into the building.
  F: [[368.1, 182.7], [374.7, 179], [380.2, 176.1], [386.7, 174.6], [393.1, 174], [398.1, 170.9], [402, 165.1], [406.5, 157.2], [410, 151.3], [416.6, 139.6]],
  E: [4.0, 9.6, 15.2],         // lip height of each tier above ground
  D: [0, 7.5, 15],              // depth of each tier's glass line behind the front edge
  OV: [4.0, 3.2, 2.6],          // overhang past the glass
  crest: 28, crestD: 36, backD: 66, backY: 19, glassH: 4.4,
};
export function pacCurve() {
  // smooth the front curve (Catmull-Rom) and compute inward normals + arc length
  const raw = PAC.F, pts = [];
  for (let i = 0; i < raw.length - 1; i++) {
    const p0 = raw[Math.max(0, i - 1)], p1 = raw[i], p2 = raw[i + 1], p3 = raw[Math.min(raw.length - 1, i + 2)];
    for (let k = 0; k < 4; k++) {
      const t = k / 4, t2 = t * t, t3 = t2 * t;
      pts.push([0, 1].map((c) => 0.5 * ((2 * p1[c]) + (-p0[c] + p2[c]) * t + (2 * p0[c] - 5 * p1[c] + 4 * p2[c] - p3[c]) * t2 + (-p0[c] + 3 * p1[c] - 3 * p2[c] + p3[c]) * t3)));
    }
  }
  pts.push(raw[raw.length - 1]);
  const N = pts.length, nrm = [], arc = [0];
  for (let i = 0; i < N; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(N - 1, i + 1)];
    const tx = b[0] - a[0], tz = b[1] - a[1], l = Math.hypot(tx, tz) || 1;
    nrm.push([tz / l, -tx / l]);
    if (i) arc.push(arc[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  }
  return { pts, nrm, arc, N };
}
function addPacShells(bucket, s, pad, seed, hf) {
  const C = PAC, rb = bucket('roof_pac'), ub = bucket('metal_silver'), fb = bucket('fascia_red'), gb = bucket(s.wall), pb = bucket('pac_panel');
  const { pts, nrm, arc, N } = pacCurve();
  // The tight lobby bend has a smaller radius than the roof depth. Sweeping
  // every point down its own normal would fold the pans over each other.
  // Run parallel to the hall axis and ease the bend into a straight crest.
  const dx = pts[N - 1][0] - pts[0][0], dz = pts[N - 1][1] - pts[0][1];
  const width = Math.hypot(dx, dz), mnx = dz / width, mnz = -dx / width;
  const setback = pts.map(([x, z]) => (pts[0][0] - x) * mnx + (pts[0][1] - z) * mnz);
  const at = (i, d, y) => {
    const t = THREE.MathUtils.smoothstep(d, 0, C.crestD);
    const along = d + setback[i] * t;
    // The projecting entrance canopy wraps more tightly around the glass.
    const rim = Math.min(0, d) * 0.75;
    return [pts[i][0] + mnx * along + (nrm[i][0] - mnx) * rim, y,
            pts[i][1] + mnz * along + (nrm[i][1] - mnz) * rim];
  };
  // emit a quad v0..v3 with winding chosen so the face normal points along (nx,ny,nz)
  const quad = (bk, v0, v1, v2, v3, nx, ny, nz) => {
    const P0 = [bk.pos[v0 * 3], bk.pos[v0 * 3 + 1], bk.pos[v0 * 3 + 2]], P1 = [bk.pos[v1 * 3], bk.pos[v1 * 3 + 1], bk.pos[v1 * 3 + 2]], P2 = [bk.pos[v2 * 3], bk.pos[v2 * 3 + 1], bk.pos[v2 * 3 + 2]];
    const e1 = [P1[0] - P0[0], P1[1] - P0[1], P1[2] - P0[2]], e2 = [P2[0] - P0[0], P2[1] - P0[1], P2[2] - P0[2]];
    const cx = e1[1] * e2[2] - e1[2] * e2[1], cy = e1[2] * e2[0] - e1[0] * e2[2], cz = e1[0] * e2[1] - e1[1] * e2[0];
    if (cx * nx + cy * ny + cz * nz >= 0) { bk.tri(v0, v1, v2); bk.tri(v0, v2, v3); } else { bk.tri(v0, v2, v1); bk.tri(v0, v3, v2); }
  };
  // lofted surface over (u index i, depth samples) with smooth normals; flip = underside
  const loft = (depths, height, sweep, thickness = null) => {
    const M = depths.length, flip = thickness !== null;
    const g = pts.map((_, i) => depths.map((d, j) => {
      const along = d + sweep(i / (N - 1), j / (M - 1));
      return at(i, along, height(d) - (flip ? thickness(d) : 0));
    }));
    const id = [];
    for (let i = 0; i < N; i++) {
      id.push([]);
      for (let j = 0; j < M; j++) {
        const a = g[Math.max(0, i - 1)][j], b = g[Math.min(N - 1, i + 1)][j], c = g[i][Math.max(0, j - 1)], d = g[i][Math.min(M - 1, j + 1)];
        const du = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], dv = [d[0] - c[0], d[1] - c[1], d[2] - c[2]];
        let nx = dv[1] * du[2] - dv[2] * du[1], ny = dv[2] * du[0] - dv[0] * du[2], nz = dv[0] * du[1] - dv[1] * du[0];
        if (ny < 0) { nx = -nx; ny = -ny; nz = -nz; }
        const nl = Math.hypot(nx, ny, nz) || 1, k = flip ? -1 : 1;
        id[i].push(rb.vert(g[i][j][0], g[i][j][1], g[i][j][2], k * nx / nl, k * ny / nl, k * nz / nl, arc[i], depths[j]));
      }
    }
    for (let i = 0; i < N - 1; i++) for (let j = 0; j < M - 1; j++) {
      const a = id[i][j], b = id[i + 1][j], c = id[i + 1][j + 1], d = id[i][j + 1];
      if (flip) { rb.tri(a, c, b); rb.tri(a, d, c); } else { rb.tri(a, b, c); rb.tri(a, c, d); }
    }
  };
  const lin = (a, b, n) => Array.from({ length: n + 1 }, (_, k) => a + ((b - a) * k) / n);
  // S-curve of the upper tiers in plan, zero at the gable ends.
  const wob = (k, u) => [0, 1.9, 3.0][k] * Math.pow(Math.sin(Math.PI * u), 0.6) * Math.sin(2 * Math.PI * (1.05 * u) + 1.4 * k);
  // tier roofs -----------------------------------------------------------------------------
  const rises = [C.E[1] - C.glassH - C.E[0], C.E[2] - C.glassH - C.E[1]];
  const secs = [];
  for (let k = 0; k < 2; k++) secs.push({ k, d0: C.D[k] - C.OV[k], d1: C.D[k + 1] + 0.6, y0: pad + C.E[k], y1: pad + C.E[k] + rises[k], shape: (t) => Math.pow(t, 1.4) });
  // main shell: rises steeply behind the last glass line to the crest, then falls to the back wall
  const dm0 = C.D[2] - C.OV[2], y2 = pad + C.E[2], yc = pad + C.crest, yb = pad + C.backY;
  // Both gables share the full arch profile seen in CalPoly02–04. The long
  // front pitch rolls into a level tangent where it meets the rear curve.
  const mainY = (d) => {
    if (d < C.crestD) {
      const t = (C.crestD - d) / (C.crestD - dm0);
      return yc - (yc - y2) * t * t * (1.6 - 0.6 * t);
    }
    const t = (d - C.crestD) / (C.backD - C.crestD);
    return yc - (yc - yb) * t * t;
  };
  const surfY = [];
  for (const sc of secs) {
    const f = (d) => sc.y0 + (sc.y1 - sc.y0) * sc.shape(Math.min(1, Math.max(0, (d - sc.d0) / (sc.d1 - sc.d0))));
    const ds = lin(sc.d0, sc.d1, 8);
    const shf = (u, t) => wob(sc.k, u) * (1 - t) + wob(sc.k + 1, u) * t;
    const thickness = d => 0.19 + 0.19 * THREE.MathUtils.smoothstep(d, sc.d0, C.D[sc.k]);
    loft(ds, f, shf);
    loft(ds, f, shf, thickness);
    surfY.push({ d0: sc.d0, d1: sc.d1, f });
  }
  {
    const ds = lin(dm0, C.backD, 48);
    const sweep = (u, t) => wob(2, u) * (1 - THREE.MathUtils.smoothstep(t, 0, 0.44));
    loft(ds, mainY, sweep);
    loft(ds, mainY, sweep, () => 0.72);
    surfY.push({ d0: dm0, d1: C.backD, f: mainY });
  }
  const topAt = (d) => { let y = -1; for (const sc of surfY) if (d >= sc.d0 && d <= sc.d1) y = Math.max(y, sc.f(d)); return y; };
  // Rolled metal edges connect the top skin directly to its panelled soffit.
  // The lower canopies have slim red flashings, the hall a larger silver roll.
  for (let k = 0; k < 3; k++) {
    const radius = k === 2 ? 0.36 : 0.095;
    const edge = k === 2 ? rb : fb;
    const steps = k === 2 ? 8 : 4;
    let previous;
    for (let i = 0; i < N; i++) {
      const d = C.D[k] - C.OV[k] + wob(k, i / (N - 1));
      const center = at(i, d, pad + C.E[k] - radius);
      const row = [];
      for (let j = 0; j <= steps; j++) {
        const angle = Math.PI * j / steps;
        const nx = -nrm[i][0] * Math.sin(angle), ny = Math.cos(angle), nz = -nrm[i][1] * Math.sin(angle);
        row.push(edge.vert(center[0] + radius * nx, center[1] + radius * ny, center[2] + radius * nz,
          nx, ny, nz, arc[i], radius * angle));
        if (i && j) {
          edge.tri(previous[j - 1], row[j], row[j - 1]);
          edge.tri(previous[j - 1], previous[j], row[j]);
        }
      }
      previous = row;
    }
  }
  // Keep the supports beside the doors, following the falling plaza grade.
  const columns = bucket('coping');
  for (const i of [3, 7, 11, 15, 19, 23, 27, 31, 35]) {
    const [x, , z] = at(i, -0.7, 0);
    const foot = hf.surface(x, z) - 0.1;
    addColumn(columns, x, foot, z, 0.17, pad + C.E[0] - 0.16 - foot, 16);
  }
  // The NE end of the clerestory sweeps forward under a red flashing,
  // returning to the gable just below the silver roll (CalPoly02).
  {
    const end = N - 1, start = end - 8;
    const sill = pad + C.E[1] + 0.25, cap = pad + C.E[2] - 0.69;
    const trim = bucket('bronze_dark');
    // Keep the returning panes clear of the glass behind them, with the
    // transition hidden inside a deep jamb at the first bay.
    const front = i => C.D[2] + wob(2, i / end) - 0.14 - 4.46 * THREE.MathUtils.smoothstep(i, start, end);
    const glass = (a, b, offset) => {
      const dx = b[0] - a[0], dz = b[2] - a[2], length = Math.hypot(dx, dz);
      const nx = -dz / length, nz = dx / length;
      const vertex = (p, y, u) => gb.vert(p[0], y, p[2], nx, 0, nz, u, y - sill,
        [u, sill, 1.5, cap - sill], [1.35, cap - sill, 6, seed], [cap - sill, 0, 0, 0]);
      quad(gb, vertex(a, sill, offset), vertex(b, sill, offset + length),
        vertex(b, cap, offset + length), vertex(a, cap, offset), nx, 0, nz);
      addBox(trim, (a[0] + b[0]) / 2 + nx * 0.035, sill + (cap - sill) * 0.72 - 0.045,
        (a[2] + b[2]) / 2 + nz * 0.035, length + 0.025, 0.09, 0.10, Math.atan2(dz, dx), 1);
      return offset + length;
    };
    const cover = (a, b, c, d) => {
      const low = ([x, y, z]) => [x, y - 0.18, z];
      addQuad(rb, [a, b, c, d], [0, 1, 0]);
      addQuad(rb, [a, b, c, d].map(low), [0, -1, 0]);
      const outward = new THREE.Vector3(a[2] - b[2], 0, b[0] - a[0]).normalize();
      addQuad(fb, [a, b, low(b), low(a)], outward.toArray());
    };
    const lip = i => at(i, front(i) - 1.25, cap);
    const rear = i => at(i, C.D[2] + wob(2, i / end) + 0.1, cap);
    let offset = 0;
    for (let i = start; i < end; i++) {
      offset = glass(at(i, front(i), sill), at(i + 1, front(i + 1), sill), offset);
      cover(lip(i), lip(i + 1), rear(i + 1), rear(i));
    }
    // Inset the side pane from the precast gable plane and close the two
    // exposed ends of the flashing. The corner posts cover the glass joints.
    const tangent = Math.atan2(mnx, -mnz);
    const side = (d) => {
      const [x, y, z] = at(end, d, sill);
      return [x + mnz * 0.05, y, z - mnx * 0.05];
    };
    glass(side(front(end)), side(dm0 + 0.15), offset);
    for (const [i, sign] of [[start, -1], [end, 1]]) {
      const [x, , z] = at(i, front(i) + (i === start ? 0.07 : 0), sill);
      addBox(trim, x, sill, z, 0.16, cap - sill - 0.1, 0.31, tangent, 1);
      const a = lip(i), b = i === end ? at(end, dm0, cap) : rear(i);
      addQuad(fb, [a, b, [b[0], cap - 0.18, b[2]], [a[0], cap - 0.18, a[2]]],
        [-mnz * sign, 0, mnx * sign]);
    }
  }
  // Fit each curtain wall to its roof profile. Measure the frame spacing
  // along the curved glass, independent of the plaza below.
  const frames = bucket('bronze_dark');
  for (let k = 1; k < 3; k++) {
    const d = C.D[k];
    const sill = surfY[k - 1].f(d) - 0.08;
    const head = k === 2 ? mainY(d) - 0.38 : pad + C.E[k] - 0.10;
    const height = head - sill;
    const line = pts.map((_, i) => at(i, d + wob(k, i / (N - 1)), sill));
    let run = 0;
    for (let i = 0; i < N - 1; i++) {
      const [x, , z] = line[i], [x1, , z1] = line[i + 1];
      const dx = x1 - x, dz = z1 - z, len = Math.hypot(dx, dz);
      const nx = -dz / len, nz = dx / len;
      const glass = (px, pz, y, u) => gb.vert(px, y, pz, nx, 0, nz, u, y - sill,
        [u, sill, 1.5, height], [1.35, height, 6, seed], [height, 0, 0, 0]);
      quad(gb, glass(x, z, sill, run), glass(x1, z1, sill, run + len),
        glass(x1, z1, head, run + len), glass(x, z, head, run), nx, 0, nz);
      // Projecting transom below the narrow upper panes (CalPoly04).
      addBox(frames, (x + x1) / 2 + nx * 0.035, sill + height * 0.72 - 0.045,
        (z + z1) / 2 + nz * 0.035, len + 0.025, 0.09, 0.10, Math.atan2(dz, dx), 1);
      run += len;
    }
  }
  // end walls (east + west gables) with a silver arch frame, and the back wall -----------------
  // Large precast panels with aligned joints on the hall gables.
  const panel = (point, nx, nz, u) => pb.vert(...point, nx, 0, nz, u, point[1] - pad,
    [u, pad, 1, 1], [0, 0, 0, seed], [C.crest, 0, 0, 0], [4, 0, 0, 0]);
  for (const [ie, sg] of [[0, -1], [N - 1, 1]]) {
    const tx = (pts[Math.min(N - 1, ie + 1)][0] - pts[Math.max(0, ie - 1)][0]), tz = (pts[Math.min(N - 1, ie + 1)][1] - pts[Math.max(0, ie - 1)][1]), tl = Math.hypot(tx, tz) || 1;
    const ox = sg * tx / tl, oz = sg * tz / tl;
    const ds = lin(-C.OV[0], C.backD, 90);
    for (let j = 0; j < ds.length - 1; j++) {
      const d0 = ds[j], d1 = ds[j + 1], t0 = topAt(d0), t1 = topAt(d1);
      if (t0 < 0 || t1 < 0) continue;
      const p0 = at(ie, d0, pad - 7), p1 = at(ie, d1, pad - 7), q0 = at(ie, d0, t0 - 0.5), q1 = at(ie, d1, t1 - 0.5);
      quad(pb, panel(p0, ox, oz, d0), panel(p1, ox, oz, d1),
        panel(q1, ox, oz, d1), panel(q0, ox, oz, d0), ox, 0, oz);
      // silver frame along the arch edge
      const a = at(ie, d0, t0 + 0.05), b = at(ie, d1, t1 + 0.05), a2 = at(ie, d0, t0 - 0.9), b2 = at(ie, d1, t1 - 0.9);
      const s0 = ub.vert(a2[0] + ox * 0.12, a2[1], a2[2] + oz * 0.12, ox, 0, oz, 0, 0), s1 = ub.vert(b2[0] + ox * 0.12, b2[1], b2[2] + oz * 0.12, ox, 0, oz, 1, 0);
      const s2 = ub.vert(b[0] + ox * 0.12, b[1], b[2] + oz * 0.12, ox, 0, oz, 1, 1), s3 = ub.vert(a[0] + ox * 0.12, a[1], a[2] + oz * 0.12, ox, 0, oz, 0, 1);
      quad(ub, s0, s1, s2, s3, ox, 0, oz);
    }
  }
  // back wall
  for (let i = 0; i < N - 1; i++) {
    const a = at(i, C.backD, pad - 7), b = at(i + 1, C.backD, pad - 7), a2 = at(i, C.backD, mainY(C.backD)), b2 = at(i + 1, C.backD, mainY(C.backD));
    const u = width * i / (N - 1), next = width * (i + 1) / (N - 1);
    quad(pb, panel(a, mnx, mnz, u), panel(b, mnx, mnz, next),
      panel(b2, mnx, mnz, next), panel(a2, mnx, mnz, u), mnx, 0, mnz);
  }
}

// Large swept airfoil / wing roof (the PAC's signature): a leaf-shaped plan with a cambered
// cross-section, rising along the length and finished with a continuous red edge.
function addAirfoilRoof(rb, fb, ub, P, y0, opts) {
  const n = P.length / 2;
  let cx = 0, cz = 0, minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (let i = 0; i < n; i++) {
    const x = P[i * 2], z = P[i * 2 + 1];
    cx += x; cz += z;
    minX = Math.min(minX, x); maxX = Math.max(maxX, x); minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z);
  }
  cx /= n; cz /= n;
  const ew = maxX - minX, ed = maxZ - minZ;
  const ang = opts.ang != null ? opts.ang : (ew >= ed ? 0 : Math.PI / 2);
  const L = opts.L || Math.max(24, (ew >= ed ? ew : ed) * 0.84);
  const W = opts.W || Math.max(14, Math.min(ew, ed) * 0.66);
  const rise = opts.rise || Math.min(16, W * 0.30);
  const sweep = opts.sweep != null ? opts.sweep : L * 0.10;
  const ca = Math.cos(ang), sa = Math.sin(ang), ux = [ca, sa], vx = [-sa, ca];
  const offV = opts.offset || 0;
  const NU = 32, NV = 20;
  const grid = [];
  for (let i = 0; i <= NU; i++) {
    const u = -1 + (2 * i) / NU;
    const halfW = (W / 2) * (0.12 + 0.88 * Math.sqrt(Math.max(0, 1 - Math.pow(Math.abs(u), 8.0))));
    const sweepOff = sweep * u;
    const riseU = rise * (0.38 + 0.62 * ((u + 1) / 2));
    const row = [];
    for (let j = 0; j <= NV; j++) {
      const v = -1 + (2 * j) / NV, t = (v + 1) / 2;
      // cambered airfoil: sharp leading edge at v=-1, crest ~40 % back, thin trailing edge
      const prof = Math.pow(Math.sin(Math.PI * Math.pow(t, 0.55)), 0.75) * (1.0 - 0.55 * t);
      const y = y0 + riseU * prof;
      const x = cx + ux[0] * (u * L / 2) + vx[0] * (v * halfW + sweepOff + offV);
      const z = cz + ux[1] * (u * L / 2) + vx[1] * (v * halfW + sweepOff + offV);
      row.push([x, y, z]);
    }
    grid.push(row);
  }
  // smooth vertex normals from surface derivatives
  const idx = [], nrm = [];
  for (let i = 0; i <= NU; i++) {
    idx.push([]); nrm.push([]);
    for (let j = 0; j <= NV; j++) {
      const p = grid[i][j];
      const a = grid[Math.max(0, i - 1)][j], b = grid[Math.min(NU, i + 1)][j];
      const c = grid[i][Math.max(0, j - 1)], d = grid[i][Math.min(NV, j + 1)];
      const du = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], dv = [d[0] - c[0], d[1] - c[1], d[2] - c[2]];
      let nx = dv[1] * du[2] - dv[2] * du[1], ny = dv[2] * du[0] - dv[0] * du[2], nz = dv[0] * du[1] - dv[1] * du[0];
      const nl = Math.hypot(nx, ny, nz) || 1;
      idx[i].push(rb.vert(p[0], p[1], p[2], nx / nl, ny / nl, nz / nl, ((i / NU) * L), ((j / NV) * W)));
    }
  }
  for (let i = 0; i < NU; i++) for (let j = 0; j < NV; j++) {
    const a = idx[i][j], b = idx[i + 1][j], c = idx[i + 1][j + 1], d = idx[i][j + 1];
    const A = grid[i][j], B = grid[i + 1][j], C = grid[i + 1][j + 1];
    const cy = (B[1] - A[1]) * (C[2] - A[2]) - (B[2] - A[2]) * (C[1] - A[1]);
    if (cy > 0) { rb.tri(a, b, c); rb.tri(a, c, d); } else { rb.tri(a, c, b); rb.tri(a, d, c); }
  }
  // underside / soffit, offset down so the wing reads as a solid airfoil
  const uIdx = [];
  for (let i = 0; i <= NU; i++) {
    uIdx.push([]);
    for (let j = 0; j <= NV; j++) {
      const p = grid[i][j];
      const a = grid[Math.max(0, i - 1)][j], b = grid[Math.min(NU, i + 1)][j];
      const c = grid[i][Math.max(0, j - 1)], d = grid[i][Math.min(NV, j + 1)];
      const du = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], dv = [d[0] - c[0], d[1] - c[1], d[2] - c[2]];
      let nx = dv[1] * du[2] - dv[2] * du[1], ny = dv[2] * du[0] - dv[0] * du[2], nz = dv[0] * du[1] - dv[1] * du[0];
      const nl = Math.hypot(nx, ny, nz) || 1;
      uIdx[i].push(ub.vert(p[0], p[1] - 0.45, p[2], -nx / nl, -ny / nl, -nz / nl, ((i / NU) * L), ((j / NV) * W)));
    }
  }
  for (let i = 0; i < NU; i++) for (let j = 0; j < NV; j++) {
    const a = uIdx[i][j], b = uIdx[i + 1][j], c = uIdx[i + 1][j + 1], d = uIdx[i][j + 1];
    ub.tri(a, c, b); ub.tri(a, d, c);
  }
  // continuous red fascia around the airfoil edge (the bright lip in the photos)
  const per = [];
  for (let i = 0; i <= NU; i++) per.push(grid[i][0]);
  for (let j = 1; j <= NV; j++) per.push(grid[NU][j]);
  for (let i = NU - 1; i >= 0; i--) per.push(grid[i][NV]);
  for (let j = NV - 1; j >= 1; j--) per.push(grid[0][j]);
  for (let k = 0; k < per.length - 1; k++) {
    const a = per[k], b = per[k + 1];
    const ex = b[0] - a[0], ez = b[2] - a[2], el = Math.hypot(ex, ez) || 1;
    let ox = ez / el, oz = -ex / el;
    if (ox * ((a[0] + b[0]) / 2 - cx) + oz * ((a[2] + b[2]) / 2 - cz) < 0) { ox = -ox; oz = -oz; }
    const b0 = fb.vert(a[0] + ox * 0.06, a[1] - 0.50, a[2] + oz * 0.06, ox, 0, oz, 0, 0);
    const b1 = fb.vert(b[0] + ox * 0.06, b[1] - 0.50, b[2] + oz * 0.06, ox, 0, oz, el, 0);
    const b2 = fb.vert(b[0] + ox * 0.06, b[1] + 0.02, b[2] + oz * 0.06, ox, 0, oz, el, 1);
    const b3 = fb.vert(a[0] + ox * 0.06, a[1] + 0.02, a[2] + oz * 0.06, ox, 0, oz, 0, 1);
    fb.tri(b0, b1, b2); fb.tri(b0, b2, b3);
  }
}

// Shallow curved (domed / hipped) roof cap over an arbitrary footprint: several inset rings rise
// along a smooth curve to a small flat top. Used for the PAC's sweeping silver roofs.
function addCurvedCap(rb, P, y0, rise, ts = 1) {
  const n = P.length / 2;
  if (n < 3 || rise < 0.1) return;
  let area = 0, cx = 0, cz = 0;
  for (let i = 0; i < n; i++) {
    const x0 = P[i * 2], z0 = P[i * 2 + 1], x1 = P[((i + 1) % n) * 2], z1 = P[((i + 1) % n) * 2 + 1];
    area += x0 * z1 - x1 * z0; cx += x0; cz += z0;
  }
  cx /= n; cz /= n;
  const inset = Math.min(10, Math.max(1.6, Math.sqrt(Math.abs(area) * 0.5) * 0.16));
  const dirs = [];
  for (let i = 0; i < n; i++) {
    const p0 = [P[((i + n - 1) % n) * 2], P[((i + n - 1) % n) * 2 + 1]];
    const p1 = [P[i * 2], P[i * 2 + 1]];
    const p2 = [P[((i + 1) % n) * 2], P[((i + 1) % n) * 2 + 1]];
    const d0 = [p1[0] - p0[0], p1[1] - p0[1]], d1 = [p2[0] - p1[0], p2[1] - p1[1]];
    const l0 = Math.hypot(d0[0], d0[1]) || 1, l1 = Math.hypot(d1[0], d1[1]) || 1;
    const n0 = [-d0[1] / l0, d0[0] / l0], n1 = [-d1[1] / l1, d1[0] / l1];
    let mx = n0[0] + n1[0], mz = n0[1] + n1[1];
    const ml = Math.hypot(mx, mz) || 1; mx /= ml; mz /= ml;
    // point the miter toward the interior
    if (mx * (cx - p1[0]) + mz * (cz - p1[1]) < 0) { mx = -mx; mz = -mz; }
    dirs.push([mx, mz]);
  }
  const N = 5, rings = [];
  for (let k = 0; k <= N; k++) {
    const t = k / N, ring = [];
    const off = inset * t * insetCurve(t);
    const y = y0 + rise * Math.sin(Math.PI * 0.5 * t);
    for (let i = 0; i < n; i++) ring.push([P[i * 2] + dirs[i][0] * off, y, P[i * 2 + 1] + dirs[i][1] * off]);
    rings.push(ring);
  }
  for (let k = 0; k < N; k++) {
    const A = rings[k], B = rings[k + 1];
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const a = A[i], b = A[j], c = B[j], d = B[i];
      const e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], e2 = [d[0] - a[0], d[1] - a[1], d[2] - a[2]];
      let nx = e1[1] * e2[2] - e1[2] * e2[1], ny = e1[2] * e2[0] - e1[0] * e2[2], nz = e1[0] * e2[1] - e1[1] * e2[0];
      const flip = ny < 0; if (flip) { nx = -nx; ny = -ny; nz = -nz; }
      const nl = Math.hypot(nx, ny, nz) || 1; nx /= nl; ny /= nl; nz /= nl;
      const len = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1;
      const i0 = rb.vert(a[0], a[1], a[2], nx, ny, nz, 0, 0);
      const i1 = rb.vert(b[0], b[1], b[2], nx, ny, nz, len / ts, 0);
      const i2 = rb.vert(c[0], c[1], c[2], nx, ny, nz, len / ts, rise / N / ts);
      const i3 = rb.vert(d[0], d[1], d[2], nx, ny, nz, 0, rise / N / ts);
      if (!flip) { rb.tri(i0, i1, i2); rb.tri(i0, i2, i3); } else { rb.tri(i0, i2, i1); rb.tri(i0, i3, i2); }
    }
  }
  // small flat top cap
  const top = rings[N], contour = top.map((p) => new THREE.Vector2(p[0], p[2]));
  let tris = []; try { tris = THREE.ShapeUtils.triangulateShape(contour, []); } catch (e) { tris = []; }
  const base = rb.pos.length / 3;
  for (const v of top) rb.vert(v[0], v[1] + 0.01, v[2], 0, 1, 0, v[0] / ts, v[2] / ts);
  for (const t of tris) {
    const A = contour[t[0]], B = contour[t[1]], C = contour[t[2]];
    const cr = (B.x - A.x) * (C.y - A.y) - (B.y - A.y) * (C.x - A.x);
    if (cr < 0) rb.tri(base + t[0], base + t[1], base + t[2]); else rb.tri(base + t[0], base + t[2], base + t[1]);
  }
}
function insetCurve(t) { return 0.65 + 0.35 * t; }

// Truncated-hip roof for arbitrary (curved / L / U shaped) footprints: the eave ring is inset towards a flat ridge ring.
function addPolyRoof(rb, P, y0, s, area, tb) {
  const n = P.length / 2;
  let per = 0; for (let i = 0; i < n; i++) per += Math.hypot(P[((i + 1) % n) * 2] - P[i * 2], P[((i + 1) % n) * 2 + 1] - P[i * 2 + 1]);
  const thick = (2 * area) / per;                          // approx. wing thickness
  const inset = Math.min(6.5, Math.max(1.5, thick * 0.38));
  const rise = inset * (s.pitch || 0.4) * 1.0;
  const ts = 1;
  const out = [], inn = [], wl = [];
  for (let i = 0; i < n; i++) {
    const p0 = [P[((i + n - 1) % n) * 2], P[((i + n - 1) % n) * 2 + 1]], p1 = [P[i * 2], P[i * 2 + 1]], p2 = [P[((i + 1) % n) * 2], P[((i + 1) % n) * 2 + 1]];
    const d0 = [p1[0] - p0[0], p1[1] - p0[1]], d1 = [p2[0] - p1[0], p2[1] - p1[1]];
    const l0 = Math.hypot(...d0) || 1, l1 = Math.hypot(...d1) || 1;
    const n0 = [d0[1] / l0, -d0[0] / l0], n1 = [d1[1] / l1, -d1[0] / l1];          // outward normals
    const k = 1 + n0[0] * n1[0] + n0[1] * n1[1];
    let mx = (n0[0] + n1[0]) / Math.max(k, 0.35), mz = (n0[1] + n1[1]) / Math.max(k, 0.35);   // miter (clamped)
    const ov = (s.eave ?? 0.55) * (/clay/.test(s.roofMat || '') ? 1 : 0.6);
    wl.push(p1); out.push([p1[0] + mx * ov, p1[1] + mz * ov]); inn.push([p1[0] - mx * inset, p1[1] - mz * inset]);
  }
  // sloped band (starts at the overhang, lowered by the overhang x pitch)
  const ovy = (s.eave ?? 0.55) * (/clay/.test(s.roofMat || '') ? 1 : 0.6) * (s.pitch || 0.4);
  const eave = y0 - 0.1 - ovy, ridge = y0 - 0.1 + rise;
  if (tb) {
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, A = out[i], B = out[j], Ai = wl[i], Bi = wl[j];
      const L2 = Math.hypot(B[0] - A[0], B[1] - A[1]); if (L2 < 0.05) continue;
      const nx = (B[1] - A[1]) / L2, nz = -(B[0] - A[0]) / L2;
      const f0 = tb.vert(A[0], eave - 0.22, A[1], nx, 0, nz, 0, 0), f1 = tb.vert(B[0], eave - 0.22, B[1], nx, 0, nz, L2, 0);
      const f2 = tb.vert(B[0], eave + 0.02, B[1], nx, 0, nz, L2, 0.24), f3 = tb.vert(A[0], eave + 0.02, A[1], nx, 0, nz, 0, 0.24);
      tb.tri(f1, f0, f3); tb.tri(f1, f3, f2);
      const s0 = tb.vert(A[0], eave - 0.22, A[1], 0, -1, 0, 0, 0), s1 = tb.vert(B[0], eave - 0.22, B[1], 0, -1, 0, L2, 0);
      const s2 = tb.vert(Bi[0], eave - 0.22, Bi[1], 0, -1, 0, L2, 1), s3 = tb.vert(Ai[0], eave - 0.22, Ai[1], 0, -1, 0, 0, 1);
      const ny = (B[0] - A[0]) * (Ai[1] - A[1]) - (B[1] - A[1]) * (Ai[0] - A[0]);
      if (ny > 0) { tb.tri(s0, s1, s2); tb.tri(s0, s2, s3); } else { tb.tri(s0, s2, s1); tb.tri(s0, s3, s2); }
    }
  }
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const a = out[i], b = out[j], c = inn[j], d = inn[i];
    const e1 = [b[0] - a[0], ridge - eave, b[1] - a[1]], e2 = [d[0] - a[0], ridge - eave, d[1] - a[1]];
    let nx = e1[1] * e2[2] - e1[2] * e2[1], ny = e1[2] * e2[0] - e1[0] * e2[2], nz = e1[0] * e2[1] - e1[1] * e2[0];
    const flip = ny < 0; if (flip) { nx = -nx; ny = -ny; nz = -nz; }
    const nl = Math.hypot(nx, ny, nz) || 1; nx /= nl; ny /= nl; nz /= nl;
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const sl = Math.hypot(inset, rise);
    const v = [rb.vert(a[0], eave, a[1], nx, ny, nz, 0, 0), rb.vert(b[0], eave, b[1], nx, ny, nz, len / ts, 0), rb.vert(c[0], ridge, c[1], nx, ny, nz, len / ts, sl / ts), rb.vert(d[0], ridge, d[1], nx, ny, nz, 0, sl / ts)];
    if (!flip) { rb.tri(v[0], v[1], v[2]); rb.tri(v[0], v[2], v[3]); } else { rb.tri(v[0], v[2], v[1]); rb.tri(v[0], v[3], v[2]); }
  }
  // flat ridge cap
  const contour = inn.map((p) => new THREE.Vector2(p[0], p[1]));
  let tris = []; try { tris = THREE.ShapeUtils.triangulateShape(contour, []); } catch (e) { tris = []; }
  const base = rb.pos.length / 3;
  for (const v of contour) rb.vert(v.x, ridge, v.y, 0, 1, 0, v.x / ts, v.y / ts);
  for (const t of tris) {
    const A = contour[t[0]], B = contour[t[1]], C = contour[t[2]];
    const cr = (B.x - A.x) * (C.y - A.y) - (B.y - A.y) * (C.x - A.x);
    if (cr < 0) rb.tri(base + t[0], base + t[1], base + t[2]); else rb.tri(base + t[0], base + t[2], base + t[1]);
  }
}

// hip / gable roof for one oriented rectangle r = [cx, cz, hw, hd, angle]
function addPitchedRoof(rb, wb, r, y0, s, o, wallTs, wallKey, tb) {
  const [cx, cz, hw0, hd0, ang] = r;
  const ca = Math.cos(ang), sa = Math.sin(ang);
  const e1 = [ca, sa], e2 = [-sa, ca];
  const to = (u, v) => [cx + u * e1[0] + v * e2[0], cz + u * e1[1] + v * e2[1]];
  const ts = 1;
  const longU = hw0 >= hd0;
  const W = hw0 + o, D = hd0 + o;
  const half = longU ? D : W;                // half width across the ridge
  const L = longU ? W - D : D - W;           // ridge half length (hip)
  const rise = half * s.pitch * 2 * 0.5;     // ridge height above eave
  const gable = s.roof === 'gable';
  const Lr = gable ? (longU ? W : D) : L;
  // ridge endpoints in (u,v)
  const R1 = longU ? [-Lr, 0] : [0, -Lr], R2 = longU ? [Lr, 0] : [0, Lr];
  const C = [[-W, -D], [W, -D], [W, D], [-W, D]];
  const ey = (pt, h) => { const p = to(pt[0], pt[1]); return [p[0], h, p[1]]; };
  const faces = [];
  if (longU) {
    faces.push([C[0], C[1], R2, R1]);                       // -v side (quad)
    faces.push([C[2], C[3], R1, R2]);                       // +v side (quad)
    if (!gable) { faces.push([C[1], C[2], R2]); faces.push([C[3], C[0], R1]); }
  } else {
    faces.push([C[1], C[2], R2, R1]);
    faces.push([C[3], C[0], R1, R2]);
    if (!gable) { faces.push([C[2], C[3], R2]); faces.push([C[0], C[1], R1]); }
  }
  const isRidge = (pt) => pt === R1 || pt === R2;
  // painted fascia board along the eaves + flat soffit back to the wall line
  if (tb && o > 0.15) {
    const yE0 = y0 - o * s.pitch;
    const Wi = W - o, Di = D - o;
    const sides = [[[-W, -D], [W, -D], [-Wi, -Di], [Wi, -Di], [0, -1]], [[W, D], [-W, D], [Wi, Di], [-Wi, Di], [0, 1]],
                   [[W, -D], [W, D], [Wi, -Di], [Wi, Di], [1, 0]], [[-W, D], [-W, -D], [-Wi, Di], [-Wi, -Di], [-1, 0]]];
    sides.forEach(([a, b, ai, bi, nrm], k) => {
      if (gable && ((longU && k >= 2) || (!longU && k < 2))) return;     // rake ends of gables: skip
      const A = to(a[0], a[1]), B = to(b[0], b[1]), Ai = to(ai[0], ai[1]), Bi = to(bi[0], bi[1]);
      const nx = nrm[0] * e1[0] + nrm[1] * e2[0], nz = nrm[0] * e1[1] + nrm[1] * e2[1];
      const L2 = Math.hypot(B[0] - A[0], B[1] - A[1]);
      // fascia (vertical, faces out)
      const f0 = tb.vert(A[0], yE0 - 0.24, A[1], nx, 0, nz, 0, 0), f1 = tb.vert(B[0], yE0 - 0.24, B[1], nx, 0, nz, L2, 0);
      const f2 = tb.vert(B[0], yE0 + 0.03, B[1], nx, 0, nz, L2, 0.27), f3 = tb.vert(A[0], yE0 + 0.03, A[1], nx, 0, nz, 0, 0.27);
      // winding: outward normal (nx,nz) -> pick by cross product of (B-A) x up
      const cx2 = (B[1] - A[1]) * 1, cz2 = -(B[0] - A[0]) * 1;            // (B-A) x (0,1,0) = (dz, 0, -dx)
      if (cx2 * nx + cz2 * nz > 0) { tb.tri(f0, f2, f1); tb.tri(f0, f3, f2); } else { tb.tri(f0, f1, f2); tb.tri(f0, f2, f3); }
      // soffit (horizontal underside, faces down)
      const s0 = tb.vert(A[0], yE0 - 0.24, A[1], 0, -1, 0, 0, 0), s1 = tb.vert(B[0], yE0 - 0.24, B[1], 0, -1, 0, L2, 0);
      const s2 = tb.vert(Bi[0], yE0 - 0.24, Bi[1], 0, -1, 0, L2, o), s3 = tb.vert(Ai[0], yE0 - 0.24, Ai[1], 0, -1, 0, 0, o);
      const ny = (B[0] - A[0]) * (Ai[1] - A[1]) - (B[1] - A[1]) * (Ai[0] - A[0]);   // y of (B-A)x(Ai-A) sign test
      if (ny > 0) { tb.tri(s0, s1, s2); tb.tri(s0, s2, s3); } else { tb.tri(s0, s2, s1); tb.tri(s0, s3, s2); }
    });
  }
  for (const f of faces) {
    const yE = y0 - o * s.pitch;
    const pts3 = f.map((pt) => ey(pt, yE + (isRidge(pt) ? rise : 0)));
    // face basis: eave direction = first edge, slope direction = projection of up-slope
    const a = pts3[0], b = pts3[1], c = pts3[f.length === 4 ? 2 : 2];
    let nx = (b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]);
    let ny = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]);
    let nz = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    let nl = Math.hypot(nx, ny, nz) || 1; nx /= nl; ny /= nl; nz /= nl;
    const flip = ny < 0;
    if (flip) { nx = -nx; ny = -ny; nz = -nz; }
    const ex = b[0] - a[0], ez = b[2] - a[2], el = Math.hypot(ex, ez) || 1;
    const ux = ex / el, uz = ez / el;                       // along eave
    // slope dir: n x u projected
    let sx = ny * uz - nz * 0, sy = nz * ux - nx * uz, sz = nx * 0 - ny * ux;
    const sl = Math.hypot(sx, sy, sz) || 1; sx /= sl; sy /= sl; sz /= sl;
    if (sy < 0) { sx = -sx; sy = -sy; sz = -sz; }            // v must run UP the slope
    const idx = pts3.map((p) => rb.vert(p[0], p[1], p[2], nx, ny, nz, ((p[0] - a[0]) * ux + (p[2] - a[2]) * uz) / ts, ((p[0] - a[0]) * sx + (p[1] - a[1]) * sy + (p[2] - a[2]) * sz) / ts));
    if (!flip) { for (let k = 1; k < idx.length - 1; k++) rb.tri(idx[0], idx[k], idx[k + 1]); }
    else { for (let k = 1; k < idx.length - 1; k++) rb.tri(idx[0], idx[k + 1], idx[k]); }
  }
  // clay ridge + hip caps
  if (/clay/.test(s.roofMat || '')) {
    const yEave = y0 - o * s.pitch, hi = yEave + rise;
    addCap(rb, ey(R1, hi), ey(R2, hi), 0.22, s.pitch);
    if (!gable) {
      const pairs = longU ? [[C[0], R1], [C[3], R1], [C[1], R2], [C[2], R2]] : [[C[0], R1], [C[1], R1], [C[3], R2], [C[2], R2]];
      for (const [cc, rr] of pairs) addCap(rb, ey(cc, yEave), ey(rr, hi), 0.2, s.pitch * 0.7);
    }
  }
  // gable end walls (triangles in wall material)
  if (gable) {
    const ends = longU
      ? [[[ W - o, -(D - o)], [W - o, D - o], [W - o, 0], 1, 0], [[-(W - o), D - o], [-(W - o), -(D - o)], [-(W - o), 0], -1, 0]]
      : [[[-(W - o), D - o], [W - o, D - o], [0, D - o], 0, 1], [[W - o, -(D - o)], [-(W - o), -(D - o)], [0, -(D - o)], 0, -1]];
    for (const [pa, pb, pc, lx, lv] of ends) {
      const A = to(pa[0], pa[1]), B = to(pb[0], pb[1]), Cc = to(pc[0], pc[1]);
      const nxw = lx * e1[0] + lv * e2[0], nzw = lx * e1[1] + lv * e2[1];
      const ia = wb.vert(A[0], y0 - 0.02, A[1], nxw, 0, nzw, 0, y0 / wallTs, [0, 0, 1, 1]);
      const ib = wb.vert(B[0], y0 - 0.02, B[1], nxw, 0, nzw, Math.hypot(B[0] - A[0], B[1] - A[1]) / wallTs, y0 / wallTs, [0, 0, 1, 1]);
      const ic = wb.vert(Cc[0], y0 + rise * ((half - o) / half), Cc[1], nxw, 0, nzw, Math.hypot(B[0] - A[0], B[1] - A[1]) / wallTs / 2, (y0 + rise) / wallTs, [0, 0, 1, 1]);
      // choose winding so the triangle faces outward: 3D cross of (B-A) x (C-A) dotted with the end normal
      const bx = B[0] - A[0], by = 0, bz = B[1] - A[1];
      const cx2 = Cc[0] - A[0], cy2 = rise, cz2 = Cc[1] - A[1];
      const cxn = by * cz2 - bz * cy2, czn = bx * cy2 - by * cx2;
      if (cxn * nxw + czn * nzw >= 0) wb.tri(ia, ib, ic); else wb.tri(ia, ic, ib);
    }
  }
}

// ---------------------------------------------------------------------------------------------
// Cast-letter building names over the main entrances (one texture atlas for all of them).
function signText(name) {
  const num = (name.match(/\((\d{1,3}[A-Z]?)\)/) || [])[1] || '';
  let t = name.replace(/\s*\([^)]*\)\s*/g, ' ').replace(/^\d+[A-Z]?-\s*/, '').replace(/\s+/g, ' ').trim();
  t = t.replace(/^Julian A\. McPhee /, '').replace(/^Christopher Cohan /, '').replace(/^Robert E\. /, '').replace(/^Warren J\. /, '').replace(/^William and Linda /, '');
  if (t.length > 34) t = t.slice(0, 34).replace(/\s+\S*$/, '');
  return (t + (num ? '  ' + num : '')).toUpperCase();
}

function buildSigns(signs) {
  if (!signs.length) return null;
  const CW = 512, CH = 64, COLS = 4, ROWS = 64;
  const cv = document.createElement('canvas'); cv.width = CW * COLS; cv.height = CH * ROWS;
  const ctx = cv.getContext('2d');
  const pos = [], uv = [], nor = [], idx = [];
  signs.slice(0, COLS * ROWS).forEach((sg, i) => {
    const text = signText(sg.name);
    const cx = (i % COLS) * CW, cy = Math.floor(i / COLS) * CH;
    ctx.font = '600 40px "Times New Roman", Georgia, serif';
    const tw = Math.min(CW - 12, ctx.measureText(text).width);
    ctx.save(); ctx.translate(cx + CW / 2, cy + CH / 2 + 14);
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.fillText(text, 2, 2, CW - 12);
    ctx.fillStyle = '#4a3b2b'; ctx.fillText(text, 0, 0, CW - 12);
    ctx.restore();
    // quad: width from the measured text, 0.42 m tall letters
    const k0 = sg.scale || 1, w = Math.max(1.2, (tw / 40) * 0.36) * k0, h = 0.55 * k0;
    const u0 = (cx + CW / 2 - tw / 2 - 4) / cv.width, u1 = (cx + CW / 2 + tw / 2 + 4) / cv.width;
    const v0 = 1 - (cy + CH) / cv.height, v1 = 1 - cy / cv.height;
    const ox = sg.x + sg.nx * (sg.out + 0.02), oz = sg.z + sg.nz * (sg.out + 0.02);
    const k = pos.length / 3;
    const P = (a, yy) => [ox + sg.ux * a, yy, oz + sg.uz * a];
    // text reads left-to-right when facing the wall from outside: run along -u
    pos.push(...P(w / 2, sg.y), ...P(-w / 2, sg.y), ...P(-w / 2, sg.y + h), ...P(w / 2, sg.y + h));
    uv.push(u0, v0, u1, v0, u1, v1, u0, v1);
    for (let m = 0; m < 4; m++) nor.push(sg.nx, 0, sg.nz);
    idx.push(k, k + 1, k + 2, k, k + 2, k + 3);
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: tex, transparent: true, alphaTest: 0.35, metalness: 0.5, roughness: 0.45, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
  m.name = 'signs';
  return m;
}

// ---------------------------------------------------------------------------------------------
// Breezeways: split a footprint along passage strips. Each strip becomes a "bridge" part (only the
// floors above the clear height), the rest stays solid; all parts share the original id + grade.
function clipHalf(P, nx, nz, c) {            // keep the side where nx*x + nz*z >= c
  const n = P.length / 2, out = [];
  for (let i = 0; i < n; i++) {
    const x0 = P[i * 2], z0 = P[i * 2 + 1], x1 = P[((i + 1) % n) * 2], z1 = P[((i + 1) % n) * 2 + 1];
    const d0 = nx * x0 + nz * z0 - c, d1 = nx * x1 + nz * z1 - c;
    if (d0 >= 0) out.push(x0, z0);
    if ((d0 >= 0) !== (d1 >= 0)) { const t = d0 / (d0 - d1); out.push(x0 + (x1 - x0) * t, z0 + (z1 - z0) * t); }
  }
  // drop near-duplicate points
  const o2 = [];
  for (let i = 0; i < out.length; i += 2) { const k = o2.length; if (k && Math.hypot(out[i] - o2[k - 2], out[i + 1] - o2[k - 1]) < 0.05) continue; o2.push(out[i], out[i + 1]); }
  if (o2.length >= 4 && Math.hypot(o2[0] - o2[o2.length - 2], o2[1] - o2[o2.length - 1]) < 0.05) o2.length -= 2;
  return o2;
}
function ringArea(P) { let a = 0; const n = P.length / 2; for (let i = 0; i < n; i++) { const j = (i + 1) % n; a += P[i * 2] * P[j * 2 + 1] - P[j * 2] * P[i * 2 + 1]; } return a / 2; }
function expandPassages(buildings) {
  const out = [];
  for (const b of buildings) {
    applyLandmarkStyle(b);
    const ps = b.s.passages || [], sl = b.s.splits || [];
    if (!ps.length && !sl.length) { out.push(b); continue; }
    let parts = [{ p: b.p, lift: 0 }];
    const cuts = [];
    for (const pa of ps) {
      const dx = pa.b[0] - pa.a[0], dz = pa.b[1] - pa.a[1], L = Math.hypot(dx, dz) || 1;
      const nx = -dz / L, nz = dx / L, c0 = nx * pa.a[0] + nz * pa.a[1], hw = pa.w / 2;
      cuts.push([nx, nz, c0 + hw], [nx, nz, c0 - hw]);
      const next = [];
      for (const pt of parts) {
        if (pt.lift) { next.push(pt); continue; }
        const A = clipHalf(pt.p, nx, nz, c0 + hw);
        const B = clipHalf(pt.p, -nx, -nz, -(c0 - hw));
        const M = clipHalf(clipHalf(pt.p, nx, nz, c0 - hw), -nx, -nz, -(c0 + hw));
        for (const q of [A, B]) if (q.length >= 6 && Math.abs(ringArea(q)) > 3) next.push({ p: q, lift: 0 });
        if (M.length >= 6 && Math.abs(ringArea(M)) > 3) next.push({ p: M, lift: pa.h });
      }
      parts = next;
    }
    // plain cut lines (no passage): divide the footprint into blocks that can take different styles
    for (const sp of sl) {
      const dx = sp.b[0] - sp.a[0], dz = sp.b[1] - sp.a[1], L = Math.hypot(dx, dz) || 1;
      const nx = -dz / L, nz = dx / L, c0 = nx * sp.a[0] + nz * sp.a[1];
      cuts.push([nx, nz, c0]);
      const next = [];
      for (const pt of parts) {
        for (const q of [clipHalf(pt.p, nx, nz, c0), clipHalf(pt.p, -nx, -nz, -c0)]) if (q.length >= 6 && Math.abs(ringArea(q)) > 3) next.push({ p: q, lift: pt.lift });
      }
      parts = next;
    }
    // the largest solid part carries the name, sign and entrance features
    parts.sort((u, v) => (u.lift ? 1 : 0) - (v.lift ? 1 : 0) || Math.abs(ringArea(v.p)) - Math.abs(ringArea(u.p)));
    parts.forEach((pt, k) => {
      let cx = 0, cz = 0; const m = pt.p.length / 2; for (let i = 0; i < m; i++) { cx += pt.p[i * 2]; cz += pt.p[i * 2 + 1]; }
      const extra = b.s.cells ? b.s.cells(cx / m, cz / m, pt.lift, Math.abs(ringArea(pt.p))) || {} : {};
      const pp = extra.fillet ? filletRing(pt.p, extra.fillet, cuts) : pt.p;
      out.push({ ...b, p: pp, s: { ...b.s, ...extra }, rects: undefined, holes: undefined, _split: true, _part: k, _lift: pt.lift, _full: b.p, _cuts: cuts });
    });
  }
  return out;
}
// projecting band around a footprint: one box per edge, lengthened so convex corners close up
function addBandRing(bk, P, y, h, out, skip) {
  const n = P.length / 2;
  for (let i = 0; i < n; i++) {
    if (skip && skip(i)) continue;
    const p = [P[i * 2], P[i * 2 + 1]], q = [P[((i + 1) % n) * 2], P[((i + 1) % n) * 2 + 1]];
    const dx = q[0] - p[0], dz = q[1] - p[1], len = Math.hypot(dx, dz);
    if (len < 0.4) continue;
    const nx = dz / len, nz = -dx / len;
    addBox(bk, (p[0] + q[0]) / 2 + nx * (out / 2 - 0.05), y, (p[1] + q[1]) / 2 + nz * (out / 2 - 0.05), len + out * 2, h, out + 0.1, Math.atan2(dz, dx), 1.6,
      [[0, y - 6, 1, 1], [0, 0, 0, 0.5], [0, 0, 0, 0], [0, 0, 0, 0]]);
  }
}

// explicit landmark volume: a rotated box with facade-shaded walls (curtain glass by default), a flat
// roof, optional coping and horizontal sun-shade louvers on the given faces (0..3 = +u, +v, -u, -v)
function addLandmarkBox(bucket, bx, pad, seed) {
  const { c, w, d, h, ang = 0, y0 = 0 } = bx;
  const key = bx.mat || 'metal_silver_glass';
  const wb = bucket(key), ca = Math.cos(ang), sa = Math.sin(ang);
  const to = (u, v) => [c[0] + u * ca - v * sa, c[1] + u * sa + v * ca];
  const C = [to(-w / 2, -d / 2), to(w / 2, -d / 2), to(w / 2, d / 2), to(-w / 2, d / 2)];
  const kind = { curtain: 6, ribbon: 2, grid: 1, none: 0 }[bx.win || 'curtain'] ?? 6;
  const fh = bx.floorH || 4.2, yA = pad + y0 - 0.05, yB = pad + h;
  const Bv = [bx.winW || 1.5, bx.winH || 2.0, kind, bx.seed ?? seed], Cv = [h, 0, 0, 0], Dv = [bx.panel ? 3 : 0, 0, bx.recess ?? 0.12, 0];
  for (let i = 0; i < 4; i++) {
    const p = C[i], q = C[(i + 1) % 4];
    const dx = q[0] - p[0], dz = q[1] - p[1], len = Math.hypot(dx, dz);
    const nx = dz / len, nz = -dx / len;
    // the box corners are clockwise in x,z for ang=0 (u right, v down), so this normal points outward
    const sp = len / Math.max(1, Math.round(len / (bx.spacing || 1.6)));
    const v0 = wb.vert(p[0], yA, p[1], nx, 0, nz, 0, 0, [0, pad, sp, fh], Bv, Cv, Dv), v1 = wb.vert(q[0], yA, q[1], nx, 0, nz, len, 0, [len, pad, sp, fh], Bv, Cv, Dv);
    const v2 = wb.vert(q[0], yB, q[1], nx, 0, nz, len, 1, [len, pad, sp, fh], Bv, Cv, Dv), v3 = wb.vert(p[0], yB, p[1], nx, 0, nz, 0, 1, [0, pad, sp, fh], Bv, Cv, Dv);
    const e1 = [q[0] - p[0], 0, q[1] - p[1]], e2 = [0, 1, 0];
    const cxn = e1[1] * e2[2] - e1[2] * e2[1], czn = e1[0] * e2[1] - e1[1] * e2[0];   // (q-p) x up
    if (cxn * nx + czn * nz >= 0) { wb.tri(v0, v1, v2); wb.tri(v0, v2, v3); } else { wb.tri(v0, v2, v1); wb.tri(v0, v3, v2); }
    // louvers: thin horizontal blades proud of this face
    if (bx.louvers && (!bx.louverFaces || bx.louverFaces.includes(i))) {
      const lb = bucket(bx.louverMat || 'metal_silver');
      for (let y = y0 + (bx.louverFrom ?? 1.2); y < h - 0.4; y += bx.louvers) {
        addBox(lb, (p[0] + q[0]) / 2 + nx * 0.55, pad + y, (p[1] + q[1]) / 2 + nz * 0.55, len + 0.2, 0.07, 0.9, Math.atan2(dz, dx), 1);
      }
      // slim vertical posts carrying the blades
      for (let k = 0; k <= Math.round(len / 3); k++) {
        const t = (k / Math.max(1, Math.round(len / 3))) * len;
        addBox(lb, p[0] + (dx / len) * t + nx * 0.55, pad + y0, p[1] + (dz / len) * t + nz * 0.55, 0.08, h - y0, 0.9, Math.atan2(dz, dx), 1);
      }
    }
  }
  // roof + coping
  const rb = bucket(bx.roofMat || 'roof_flat'), base = rb.pos.length / 3;
  for (const q of C) rb.vert(q[0], yB + 0.02, q[1], 0, 1, 0, q[0], q[1]);
  const cr = (C[1][0] - C[0][0]) * (C[2][1] - C[0][1]) - (C[1][1] - C[0][1]) * (C[2][0] - C[0][0]);
  if (cr < 0) { rb.tri(base, base + 1, base + 2); rb.tri(base, base + 2, base + 3); } else { rb.tri(base, base + 2, base + 1); rb.tri(base, base + 3, base + 2); }
  if (bx.coping !== 0) {
    const P = [C[0][0], C[0][1], C[1][0], C[1][1], C[2][0], C[2][1], C[3][0], C[3][1]];
    addBandRing(bucket(bx.copingMat || 'metal_silver'), P, yB - 0.1, 0.5, 0.25);
  }
}

// round off the convex corners of a ring (radius r), leaving corners that sit on a cut line square
function filletRing(P, r, cuts) {
  const n = P.length / 2, out = [];
  const onCut = (x, z) => cuts.some(([nx, nz, c]) => Math.abs(nx * x + nz * z - c) < 0.08);
  const sgn = Math.sign(ringArea(P));
  for (let i = 0; i < n; i++) {
    const a = [P[((i + n - 1) % n) * 2], P[((i + n - 1) % n) * 2 + 1]], b = [P[i * 2], P[i * 2 + 1]], c = [P[((i + 1) % n) * 2], P[((i + 1) % n) * 2 + 1]];
    const l1 = Math.hypot(b[0] - a[0], b[1] - a[1]), l2 = Math.hypot(c[0] - b[0], c[1] - b[1]);
    const d1 = [(b[0] - a[0]) / l1, (b[1] - a[1]) / l1], d2 = [(c[0] - b[0]) / l2, (c[1] - b[1]) / l2];
    const cross = d1[0] * d2[1] - d1[1] * d2[0];
    const turn = Math.acos(Math.max(-1, Math.min(1, d1[0] * d2[0] + d1[1] * d2[1])));
    const t = Math.min(r * Math.tan(turn / 2), l1 * 0.45, l2 * 0.45);
    if (onCut(b[0], b[1]) || cross * sgn <= 0 || turn < 0.35 || t < 0.5) { out.push(b[0], b[1]); continue; }
    const rr = t / Math.tan(turn / 2), N = Math.max(4, Math.round(turn / 0.12));
    const p0 = [b[0] - d1[0] * t, b[1] - d1[1] * t];
    const nrm = [-d1[1] * Math.sign(cross), d1[0] * Math.sign(cross)];
    const cc = [p0[0] + nrm[0] * rr, p0[1] + nrm[1] * rr];
    const a0 = Math.atan2(p0[1] - cc[1], p0[0] - cc[0]);
    for (let k = 0; k <= N; k++) { const ang = a0 + Math.sign(cross) * turn * (k / N); out.push(cc[0] + Math.cos(ang) * rr, cc[1] + Math.sin(ang) * rr); }
  }
  return out;
}
// round column (cylinder) for colonnades
function addColumn(bk, x, y0, z, r, h, seg = 16) {
  for (let i = 0; i < seg; i++) {
    const a0 = (i / seg) * Math.PI * 2, a1 = ((i + 1) / seg) * Math.PI * 2;
    const c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1);
    const v0 = bk.vert(x + c0 * r, y0, z + s0 * r, c0, 0, s0, i / seg * 2, 0), v1 = bk.vert(x + c1 * r, y0, z + s1 * r, c1, 0, s1, (i + 1) / seg * 2, 0);
    const v2 = bk.vert(x + c1 * r, y0 + h, z + s1 * r, c1, 0, s1, (i + 1) / seg * 2, h / 1.5), v3 = bk.vert(x + c0 * r, y0 + h, z + s0 * r, c0, 0, s0, i / seg * 2, h / 1.5);
    bk.tri(v0, v2, v1); bk.tri(v0, v3, v2);
  }
}

// glazed lounge "lantern" on a bar building (yakʔitʸutʸu, Valerio Dewalt Train): a crisp full-height
// curtain-wall lounge cantilevered out of the facade, wrapped in a slender metallic portal frame, with
// visible dark floor slabs, warm cedar wood lounge ceilings, horizontal tie bars, and finely-spaced
// angled laminated coloured glass vertical fins.
function addLantern(bucket, P, pad, h, fh, ln, seed) {
  const n = P.length / 2;
  let cx = 0, cz = 0; for (let i = 0; i < n; i++) { cx += P[i * 2]; cz += P[i * 2 + 1]; } cx /= n; cz /= n;
  let sxx = 0, szz = 0, sxz = 0;
  for (let i = 0; i < n; i++) { const x = P[i * 2] - cx, z = P[i * 2 + 1] - cz; sxx += x * x; szz += z * z; sxz += x * z; }
  const th = 0.5 * Math.atan2(2 * sxz, sxx - szz), a = [Math.cos(th), Math.sin(th)], q = [-a[1], a[0]];
  let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
  for (let i = 0; i < n; i++) { const x = P[i * 2] - cx, z = P[i * 2 + 1] - cz; const u = x * a[0] + z * a[1], v = x * q[0] + z * q[1]; u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v); }
  const w = ln.w || 9.2, d = ln.d || 3.0, side = ln.side || 1, H = h + (ln.extra ?? 0.55);
  const uc = u0 + (ln.u ?? 0.15) * (u1 - u0);
  // the facade on that side at this station along the bar (footprints are notched, so not the bbox)
  let vf = side > 0 ? -Infinity : Infinity;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const xa = P[i * 2] - cx, za = P[i * 2 + 1] - cz, xb = P[j * 2] - cx, zb = P[j * 2 + 1] - cz;
    const ua = xa * a[0] + za * a[1], ub = xb * a[0] + zb * a[1];
    if ((ua - uc) * (ub - uc) > 0 || ua === ub) continue;
    const t = (uc - ua) / (ub - ua), va = xa * q[0] + za * q[1], vb = xb * q[0] + zb * q[1], v = va + (vb - va) * t;
    vf = side > 0 ? Math.max(vf, v) : Math.min(vf, v);
  }
  if (!isFinite(vf)) vf = side > 0 ? v1 : v0;
  const vc = vf + side * (d / 2 - (ln.inset ?? 1.1));
  const c = [cx + a[0] * uc + q[0] * vc, cz + a[1] * uc + q[1] * vc];
  const fx = (du, dv) => [c[0] + a[0] * du + q[0] * dv, c[1] + a[1] * du + q[1] * dv];
  const out = side * (d / 2);

  // high-clarity dark-mullion glass curtain-wall box
  const spacing = 1.45;
  addLandmarkBox(bucket, { c, w, d, h: H, ang: th, mat: 'vg_glass', spacing, winH: 2.55, floorH: fh, coping: 0, roofMat: 'roof_flat_new' }, pad, seed);

  // sleek architectural portal frame (slender side cheeks + crisp thin fascia + warm cedar soffit under header)
  const fb = bucket(ln.frame || 'frame_bronze');
  const db = bucket('bronze_dark');
  const cb = bucket('cedar_soffit');
  const fT = 0.28, fD = 0.72;
  for (const sg of [-1, 1]) {
    const [x, z] = fx(sg * (w / 2 + fT * 0.45), out + side * (fD * 0.15));
    addBox(fb, x, pad - 0.1, z, fT, H + 0.32, fD, th, 1);
  }
  // top header wrap & warm cedar soffit lip
  {
    const [x, z] = fx(0, out - side * (d * 0.32));
    addBox(fb, x, pad + H - 0.18, z, w + fT * 2.0, 0.42, d + fD * 0.72, th, 1);
    const [sx, sz] = fx(0, out + side * (fD * 0.20));
    addBox(cb, sx, pad + H - 0.22, sz, w - 0.04, 0.06, fD * 0.85, th, 1.8);
  }
  // Raised mullion caps track the six glazed bays behind the angled fins.
  const bays = Math.max(1, Math.round(w / spacing));
  for (let bay = 1; bay < bays; bay++) {
    const [x, z] = fx(w * (bay / bays - 0.5), out + side * 0.025);
    addBox(db, x, pad, z, 0.055, H - 0.18, 0.09, th, 1);
  }
  // Horizontal floor-slab spandrels and fin tie-bars
  const nFloors = Math.max(2, Math.round(H / fh));
  for (let fl = 1; fl < nFloors; fl++) {
    const yFl = pad + fl * fh;
    if (yFl > pad + H - 0.8) break;
    const [bx, bz] = fx(0, out + side * 0.06);
    addBox(db, bx, yFl - 0.16, bz, w + 0.04, 0.22, 0.24, th, 1);
    // thin knife-edge horizontal tie bar neatly behind the coloured fins at each floor
    const [tx, tz] = fx(0, out + side * 0.20);
    addBox(db, tx, yFl - 0.04, tz, w - 0.20, 0.05, 0.05, th, 1);
  }
  // subtle dark plinth & ground-floor entry sill under the lantern
  {
    const [px, pz] = fx(0, out + side * 0.08);
    addBox(bucket('vg_limestone'), px, pad - 0.45, pz, w + 0.6, 0.52, d + 0.4, th, 1.6);
  }

  // finely-spaced angled laminated coloured glass vertical fins (Chumash-inspired landscape palette)
  const cols = ln.fins || ['fin_orange', 'fin_amber', 'fin_yellow'];
  const nF = Math.max(5, Math.round(w / 1.05));
  for (let k = 0; k < nF; k++) {
    const du = -w / 2 + 0.42 + (k / (nF - 1)) * (w - 0.84);
    const [x, z] = fx(du, out + side * 0.34);
    // rhythmic palette distribution (no muddy clumping)
    const ci = (k + Math.floor(seed * 7)) % cols.length;
    addBox(bucket(cols[ci]), x, pad + 0.45, z, 0.042, H - 0.80, 0.56, th + side * 0.58, 1);
  }
}

// ---------------------------------------------------------------------------------------------
// Clean monocrystalline solar PV array rows + louvered mechanical screen inside a flat roof
function addSolarArray(bucket, P, y0, s, seed) {
  const n = P.length / 2;
  let cx = 0, cz = 0; for (let i = 0; i < n; i++) { cx += P[i * 2]; cz += P[i * 2 + 1]; } cx /= n; cz /= n;
  let sxx = 0, szz = 0, sxz = 0;
  for (let i = 0; i < n; i++) { const x = P[i * 2] - cx, z = P[i * 2 + 1] - cz; sxx += x * x; szz += z * z; sxz += x * z; }
  const th = 0.5 * Math.atan2(2 * sxz, sxx - szz);
  const ux = Math.cos(th), uz = Math.sin(th), vx = -uz, vz = ux;
  let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
  for (let i = 0; i < n; i++) {
    const x = P[i * 2] - cx, z = P[i * 2 + 1] - cz;
    const u = x * ux + z * uz, v = x * vx + z * vz;
    u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v);
  }
  const pb = bucket('solar_pv'), fb = bucket('bronze_dark');
  const toW = (u, v) => [cx + u * ux + v * vx, cz + u * uz + v * vz];
  const margin = 3.0;
  const rowStep = 2.65, panelL = 2.95, panelW = 1.85;
  const tilt = 0.20; // ~11.5 deg solar tilt
  const dy = Math.sin(tilt) * panelW;
  const ok = (u, v) => {
    const pts = [toW(u - panelL * 0.52, v - panelW * 0.52), toW(u + panelL * 0.52, v - panelW * 0.52),
                 toW(u + panelL * 0.52, v + panelW * 0.52), toW(u - panelL * 0.52, v + panelW * 0.52)];
    return pts.every(([x, z]) => insideRing(x, z, P));
  };
  for (let v = v0 + margin; v <= v1 - margin; v += rowStep) {
    for (let u = u0 + margin; u <= u1 - margin; u += panelL + 0.08) {
      if (!ok(u, v)) continue;
      // leave a clean central maintenance / skylight / mechanical aisle
      if (Math.abs(u) < 2.2 && Math.abs(v) < 3.0) continue;
      const a0 = toW(u - panelL * 0.5, v - panelW * 0.5), a1 = toW(u + panelL * 0.5, v - panelW * 0.5);
      const b1 = toW(u + panelL * 0.5, v + panelW * 0.5), b0 = toW(u - panelL * 0.5, v + panelW * 0.5);
      const yLo = y0 + 0.32, yHi = yLo + dy;
      const nx = -vx * Math.sin(tilt), ny = Math.cos(tilt), nz = -vz * Math.sin(tilt);
      const i0 = pb.vert(a0[0], yLo, a0[1], nx, ny, nz, 0, 0);
      const i1 = pb.vert(a1[0], yLo, a1[1], nx, ny, nz, 1.5, 0);
      const i2 = pb.vert(b1[0], yHi, b1[1], nx, ny, nz, 1.5, 1.0);
      const i3 = pb.vert(b0[0], yHi, b0[1], nx, ny, nz, 0, 1.0);
      const cr = (a1[0] - a0[0]) * (b1[1] - a0[1]) - (a1[1] - a0[1]) * (b1[0] - a0[0]);
      if (cr < 0) { pb.tri(i0, i1, i2); pb.tri(i0, i2, i3); } else { pb.tri(i0, i2, i1); pb.tri(i0, i3, i2); }
      // slim dark-bronze support struts
      const [sx, sz] = toW(u, v + panelW * 0.25);
      addBox(fb, sx, y0, sz, panelL * 0.72, yLo + dy * 0.65 - y0, 0.08, th, 1);
    }
  }
  // tidy architectural louvered mechanical screen near roof center
  if (insideRing(cx, cz, P)) {
    const mw = Math.min(7.5, (u1 - u0) * 0.14), md = Math.min(4.8, (v1 - v0) * 0.22);
    if (mw > 2.2 && md > 2.0) addBox(fb, cx, y0, cz, mw, 1.45, md, th, 1);
  }
  void seed;
}

// ---------------------------------------------------------------------------------------------
// Modern cantilevered flat roof canopy with warm cedar soffit & dark-bronze fascia (Welcome Center, Scout Coffee)
function addWoodCanopy(bucket, P, pad, yTop, cfg) {
  const outer = ringArea(P) < 0 ? revRing(P) : P.slice();
  const out = cfg.out ?? 1.9, thick = cfg.thick ?? 0.36;
  const n = outer.length / 2;
  const expanded = [];
  for (let i = 0; i < n; i++) {
    const a = [outer[((i + n - 1) % n) * 2], outer[((i + n - 1) % n) * 2 + 1]];
    const b = [outer[i * 2], outer[i * 2 + 1]];
    const c = [outer[((i + 1) % n) * 2], outer[((i + 1) % n) * 2 + 1]];
    const l0 = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, l1 = Math.hypot(c[0] - b[0], c[1] - b[1]) || 1;
    const n0 = [(b[1] - a[1]) / l0, -(b[0] - a[0]) / l0], n1 = [(c[1] - b[1]) / l1, -(c[0] - b[0]) / l1];
    const k = Math.max(0.55, 1 + n0[0] * n1[0] + n0[1] * n1[1]);
    expanded.push([b[0] + ((n0[0] + n1[0]) / k) * out, b[1] + ((n0[1] + n1[1]) / k) * out]);
  }
  const cb = bucket('cedar_soffit'), fb = bucket('bronze_dark'), rb = bucket('roof_flat_new');
  const ySof = yTop - 0.05, yRoof = ySof + thick;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const p0 = [outer[i * 2], outer[i * 2 + 1]], p1 = [outer[j * 2], outer[j * 2 + 1]];
    const e0 = expanded[i], e1 = expanded[j];
    const L = Math.hypot(e1[0] - e0[0], e1[1] - e0[1]); if (L < 0.3) continue;
    // cedar soffit underside quad
    const s0 = cb.vert(p0[0], ySof, p0[1], 0, -1, 0, p0[0] / 1.8, p0[1] / 1.8);
    const s1 = cb.vert(p1[0], ySof, p1[1], 0, -1, 0, p1[0] / 1.8, p1[1] / 1.8);
    const s2 = cb.vert(e1[0], ySof, e1[1], 0, -1, 0, e1[0] / 1.8, e1[1] / 1.8);
    const s3 = cb.vert(e0[0], ySof, e0[1], 0, -1, 0, e0[0] / 1.8, e0[1] / 1.8);
    const cr = (p1[0] - p0[0]) * (e1[1] - p0[1]) - (p1[1] - p0[1]) * (e1[0] - p0[0]);
    if (cr > 0) { cb.tri(s0, s1, s2); cb.tri(s0, s2, s3); } else { cb.tri(s0, s2, s1); cb.tri(s0, s3, s2); }
    // roof top overhang quad
    const r0 = rb.vert(p0[0], yRoof, p0[1], 0, 1, 0, p0[0], p0[1]);
    const r1 = rb.vert(p1[0], yRoof, p1[1], 0, 1, 0, p1[0], p1[1]);
    const r2 = rb.vert(e1[0], yRoof, e1[1], 0, 1, 0, e1[0], e1[1]);
    const r3 = rb.vert(e0[0], yRoof, e0[1], 0, 1, 0, e0[0], e0[1]);
    if (cr < 0) { rb.tri(r0, r1, r2); rb.tri(r0, r2, r3); } else { rb.tri(r0, r2, r1); rb.tri(r0, r3, r2); }
    // dark-bronze knife-edge fascia around outer rim
    const ang = Math.atan2(e1[1] - e0[1], e1[0] - e0[0]);
    addBox(fb, (e0[0] + e1[0]) / 2, ySof - 0.04, (e0[1] + e1[1]) / 2, L + 0.12, thick + 0.08, 0.16, ang, 1);
    // slim steel perimeter support columns along long overhanging edges
    if (cfg.columns && L >= 7.0) {
      const nc = Math.max(2, Math.round(L / 6.2));
      for (let k = 1; k < nc; k++) {
        const t = k / nc;
        const px = e0[0] + (e1[0] - e0[0]) * t - ((e1[1] - e0[1]) / L) * 0.45;
        const pz = e0[1] + (e1[1] - e0[1]) * t + ((e1[0] - e0[0]) / L) * 0.45;
        addBox(fb, px, pad - 0.35, pz, 0.18, ySof - pad + 0.38, 0.18, ang, 1);
      }
    }
  }
}

// ---------------------------------------------------------------------------------------------
// Vista Grande Dining Complex (Building 112, RNT Architects, 2020):
// Two-storey contemporary California dining pavilion with deep cantilevered Western Red Cedar soffit
// roofs, dark-bronze knife-edge fascias, wraparound ground veranda & second-floor glass-railed dining
// balcony, panoramic floor-to-ceiling glazing, warm limestone structural piers, vertical cedar louver
// screens, crowning clerestory light-monitor pavilion, rooftop solar PV arrays, and outdoor dining patio.
function addVistaGrande(bucket, b, s, pad, yBot, seed, mats, signs, doors) {
  const outer = ringArea(b.p) < 0 ? revRing(b.p) : b.p.slice();
  const n = outer.length / 2;
  const H1 = 4.55, H2 = 9.35, ROOF_T = 0.54;
  const y1 = pad + H1, y2 = pad + H2;

  const gb = bucket('vg_glass');
  const lb = bucket('vg_limestone');
  const cb = bucket('cedar_soffit');
  const cw = bucket('cedar_wood');
  const fb = bucket('bronze_dark');
  const rb = bucket('roof_flat_new');
  const gr = bucket('glass_rail');
  const lp = bucket('lamp');
  const gTs = mats.vg_glass?.userData.size || 1;
  const lTs = mats.vg_limestone?.userData.size || 1;

  // helper: outward-facing vertical wall quad between p and q
  const wallQuad = (bk, p, q, yA, yB, nx, nz, ts, A0, A1, Bv, Cv, Dv) => {
    const v0 = bk.vert(p[0], yA, p[1], nx, 0, nz, 0, yA / ts, A0, Bv, Cv, Dv);
    const v1 = bk.vert(q[0], yA, q[1], nx, 0, nz, Math.hypot(q[0] - p[0], q[1] - p[1]) / ts, yA / ts, A1, Bv, Cv, Dv);
    const v2 = bk.vert(q[0], yB, q[1], nx, 0, nz, Math.hypot(q[0] - p[0], q[1] - p[1]) / ts, yB / ts, A1, Bv, Cv, Dv);
    const v3 = bk.vert(p[0], yB, p[1], nx, 0, nz, 0, yB / ts, A0, Bv, Cv, Dv);
    bk.tri(v1, v0, v3); bk.tri(v1, v3, v2);
  };
  // helper: horizontal quad with given up (+1) or down (-1) normal
  const horizQuad = (bk, a, b0, c0, d0, y, up, uvSc = 1) => {
    const i0 = bk.vert(a[0], y, a[1], 0, up, 0, a[0] / uvSc, a[1] / uvSc);
    const i1 = bk.vert(b0[0], y, b0[1], 0, up, 0, b0[0] / uvSc, b0[1] / uvSc);
    const i2 = bk.vert(c0[0], y, c0[1], 0, up, 0, c0[0] / uvSc, c0[1] / uvSc);
    const i3 = bk.vert(d0[0], y, d0[1], 0, up, 0, d0[0] / uvSc, d0[1] / uvSc);
    const cr = (b0[0] - a[0]) * (c0[1] - a[1]) - (b0[1] - a[1]) * (c0[0] - a[0]);
    if ((cr < 0) === (up > 0)) { bk.tri(i0, i1, i2); bk.tri(i0, i2, i3); } else { bk.tri(i0, i2, i1); bk.tri(i0, i3, i2); }
  };

  // 1) Graded architectural concrete terrace plinth anchoring the whole footprint cleanly into the hillside
  {
    const contour = []; for (let i = 0; i < n; i++) contour.push(new THREE.Vector2(outer[i * 2], outer[i * 2 + 1]));
    let tris = []; try { tris = THREE.ShapeUtils.triangulateShape(contour, []); } catch (e) { tris = []; }
    const base = lb.pos.length / 3;
    for (const v of contour) lb.vert(v.x, pad + 0.08, v.y, 0, 1, 0, v.x, v.y);
    for (const t of tris) {
      const a0 = contour[t[0]], b0 = contour[t[1]], c0 = contour[t[2]];
      const cr = (b0.x - a0.x) * (c0.y - a0.y) - (b0.y - a0.y) * (c0.x - a0.x);
      if (cr < 0) lb.tri(base + t[0], base + t[1], base + t[2]); else lb.tri(base + t[0], base + t[2], base + t[1]);
    }
    // main roof membrane inside footprint
    const rBase = rb.pos.length / 3;
    for (const v of contour) rb.vert(v.x, y2 + ROOF_T + 0.01, v.y, 0, 1, 0, v.x, v.y);
    for (const t of tris) {
      const a0 = contour[t[0]], b0 = contour[t[1]], c0 = contour[t[2]];
      const cr = (b0.x - a0.x) * (c0.y - a0.y) - (b0.y - a0.y) * (c0.x - a0.x);
      if (cr < 0) rb.tri(rBase + t[0], rBase + t[1], rBase + t[2]); else rb.tri(rBase + t[0], rBase + t[2], rBase + t[1]);
    }
  }

  // compute smooth outward mitered points for the iconic sweeping cantilevered roof (+2.7 m overhang!)
  const roofOut = [];
  const OV = 2.65;
  for (let i = 0; i < n; i++) {
    const a = [outer[((i + n - 1) % n) * 2], outer[((i + n - 1) % n) * 2 + 1]];
    const b0 = [outer[i * 2], outer[i * 2 + 1]];
    const c0 = [outer[((i + 1) % n) * 2], outer[((i + 1) % n) * 2 + 1]];
    const l0 = Math.hypot(b0[0] - a[0], b0[1] - a[1]) || 1, l1 = Math.hypot(c0[0] - b0[0], c0[1] - b0[1]) || 1;
    const n0 = [(b0[1] - a[1]) / l0, -(b0[0] - a[0]) / l0], n1 = [(c0[1] - b0[1]) / l1, -(c0[0] - b0[0]) / l1];
    const k = Math.max(0.65, 1 + n0[0] * n1[0] + n0[1] * n1[1]);
    roofOut.push([b0[0] + ((n0[0] + n1[0]) / k) * OV, b0[1] + ((n0[1] + n1[1]) / k) * OV]);
  }

  // 2) Walk every facade edge: public dining facades (SW Grand Ave, NW Campus, SE Terrace) get deep verandas,
  //    wraparound Level 2 glass-railed dining balconies, panoramic glazing, limestone piers & cedar louver screens;
  //    the uphill NE service wall gets warm buff limestone panels + high clerestory ribbons.
  // edge k runs from vertex k to k+1; public long edges are the ones whose glazing is set back
  const edge = (k) => {
    const a = (k + n) % n, c = (a + 1) % n;
    const dx = outer[c * 2] - outer[a * 2], dz = outer[c * 2 + 1] - outer[a * 2 + 1], len = Math.hypot(dx, dz);
    const isService = len > 0 && (dz * 0.55 + dx * 0.83) / len > 0.65;
    return { dx, dz, len, isService, recessed: !isService && len >= 6.5 };
  };
  // set-back walls cross each other (closing the shell) only at a convex corner between two recessed edges
  const closedCorner = (k0, k1) => { const a = edge(k0), c = edge(k1); return a.recessed && c.recessed && a.dx * c.dz - a.dz * c.dx > 0; };
  // limestone end wall of a recess, p-line to set-back line, drawn from both sides so no sightline slips past it
  const returnCheek = (e0, e1, yA, yB, ux, uz, depth) => {
    const hgt = yB - yA;
    for (const sg of [-1, 1]) {
      const rx = ux * sg, rz = uz * sg;
      const vtx = (e, y, u) => lb.vert(e[0], y, e[1], rx, 0, rz, u / lTs, (y - yA) / lTs, [u, yA, 1, hgt], [0, 0, 0, seed], [hgt, 0, 0, 0], [3, 0, 0.1, 0]);
      const r0 = vtx(e0, yA, 0), r1 = vtx(e1, yA, depth), r2 = vtx(e1, yB, depth), r3 = vtx(e0, yB, 0);
      const ax = e1[0] - e0[0], az = e1[1] - e0[1];
      if (az * rx - ax * rz < 0) { lb.tri(r0, r1, r2); lb.tri(r0, r2, r3); } else { lb.tri(r0, r2, r1); lb.tri(r0, r3, r2); }
    }
  };

  let signPlaced = false;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const p = [outer[i * 2], outer[i * 2 + 1]], q = [outer[j * 2], outer[j * 2 + 1]];
    const { dx, dz, len, isService, recessed: isPublicLong } = edge(i);
    if (len < 0.25) continue;
    const ux = dx / len, uz = dz / len, nx = dz / len, nz = -dx / len, ang = Math.atan2(dz, dx);

    // classify facade orientation: NE uphill service side has normal around (+0.55, -0.83)
    const isGrandSW = (nx * -0.55 + nz * 0.84) > 0.65;
    const isTerraceSE = (nx * 0.88 + nz * 0.47) > 0.65;

    // solid concrete plinth skirt to ground
    wallQuad(lb, p, q, yBot, pad + 0.14, nx, nz, lTs, [0, pad, 1, 1], [len, pad, 1, 1], [0, 0, 0, seed], [0.5, 0, 0, 0], [3, 0, 0.1, 0]);

    if (isPublicLong) {
      // ---- Level 1: covered outdoor dining veranda (curtain-wall recessed 2.4 m behind dark-bronze columns & cedar soffit)
      const d1 = 2.4;
      const ip = [p[0] - nx * d1, p[1] - nz * d1], iq = [q[0] - nx * d1, q[1] - nz * d1];
      const sp1 = len / Math.max(2, Math.round(len / 1.65));
      wallQuad(gb, ip, iq, yBot, y1 + 0.05, nx, nz, gTs, [0, pad, sp1, H1], [len, pad, sp1, H1], [1.5, 3.2, 6, seed], [H1, 0, 0, 0], [0, 0, 0.08, 0]);
      // warm cedar wood soffit lining the covered ground veranda
      horizQuad(cb, p, q, iq, ip, y1 - 0.04, -1, 1.8);
      // return cheeks in warm architectural limestone
      returnCheek(p, ip, yBot, y1, ux, uz, d1);
      returnCheek(q, iq, yBot, y1, ux, uz, d1);
      // slender dark-bronze perimeter structural columns + recessed warm soffit lights
      const nCol = Math.max(2, Math.round(len / 5.4) + 1);
      for (let k = 0; k < nCol; k++) {
        const t = 0.35 + (k / (nCol - 1)) * (len - 0.7);
        const cx0 = p[0] + ux * t - nx * 0.22, cz0 = p[1] + uz * t - nz * 0.22;
        addBox(fb, cx0, yBot, cz0, 0.26, y1 - yBot, 0.26, ang, 1);
        if (k < nCol - 1) {
          const tm = 0.35 + ((k + 0.5) / (nCol - 1)) * (len - 0.7);
          addBox(lp, p[0] + ux * tm - nx * (d1 * 0.5), y1 - 0.10, p[1] + uz * tm - nz * (d1 * 0.5), 0.30, 0.06, 0.30, ang, 1);
        }
      }

      // ---- Level 2: projecting balcony slab + clear glass & bronze terrace guardrail + panoramic dining glazing
      const balcOut = 0.45;
      const mxE = (p[0] + q[0]) / 2, mzE = (p[1] + q[1]) / 2;
      // concrete/bronze balcony deck slab edge
      addBox(lb, mxE + nx * (balcOut * 0.5 - 0.3), y1 - 0.10, mzE + nz * (balcOut * 0.5 - 0.3), len + 0.5, 0.34, balcOut + 1.4, ang, 1.6);
      addBox(fb, mxE + nx * (balcOut + 0.06), y1 - 0.12, mzE + nz * (balcOut + 0.06), len + 0.55, 0.38, 0.10, ang, 1);
      // clear laminated glass guardrail + dark-bronze top cap rail & posts
      const rX = mxE + nx * (balcOut - 0.04), rZ = mzE + nz * (balcOut - 0.04);
      addBox(gr, rX, y1 + 0.28, rZ, len + 0.1, 1.06, 0.04, ang, 1);
      addBox(fb, rX, y1 + 1.32, rZ, len + 0.18, 0.07, 0.09, ang, 1);
      const nPost = Math.max(2, Math.round(len / 1.9) + 1);
      for (let k = 0; k < nPost; k++) {
        const t = (k / (nPost - 1)) * len;
        addBox(fb, p[0] + ux * t + nx * (balcOut - 0.04), y1 + 0.22, p[1] + uz * t + nz * (balcOut - 0.04), 0.055, 1.12, 0.055, ang, 1);
      }

      // recessed Level 2 panoramic curtain-wall glass (leaves a real 1.15 m walkable dining balcony!)
      const d2 = 0.95;
      const u2p = [p[0] - nx * d2, p[1] - nz * d2], u2q = [q[0] - nx * d2, q[1] - nz * d2];
      const sp2 = len / Math.max(2, Math.round(len / 1.6));
      wallQuad(gb, u2p, u2q, y1 + 0.15, y2 + 0.05, nx, nz, gTs, [0, y1, sp2, H2 - H1], [len, y1, sp2, H2 - H1], [1.5, 3.6, 6, seed], [H2 - H1, 0, 0, 0], [0, 0, 0.08, 0]);
      // matching Level 2 end walls wherever the neighbouring glazing does not close the corner
      if (!closedCorner(i - 1, i)) returnCheek(p, u2p, y1, y2 + 0.05, ux, uz, d2);
      if (!closedCorner(i, i + 1)) returnCheek(q, u2q, y1, y2 + 0.05, ux, uz, d2);
      // crisp dark-bronze horizontal sunshade blade at upper transom line
      addBox(fb, (u2p[0] + u2q[0]) / 2 + nx * 0.55, y2 - 1.35, (u2p[1] + u2q[1]) / 2 + nz * 0.55, len - 0.4, 0.09, 1.05, ang, 1);

      // warm architectural limestone feature piers framing ends of long dining facades
      if (len >= 11) {
        for (const t of [0.85, len - 0.85]) {
          addBox(lb, p[0] + ux * t - nx * (d2 - 0.15), y1 + 0.15, p[1] + uz * t - nz * (d2 - 0.15), 1.65, H2 - H1 - 0.10, 0.65, ang, 1.6,
            [[0, pad, 1, 1], [0, 0, 0, seed], [H2, 0, 0, 0], [3, 0, 0.1, 0]]);
        }
        // signature warm Western Red Cedar vertical louver sunshade screens shading sunny SW & SE glass
        if (isGrandSW || isTerraceSE) {
          const scrW = Math.min(len * 0.34, 6.2), uStart = len * 0.33;
          const nSlat = Math.max(6, Math.round(scrW / 0.38));
          for (let sl = 0; sl < nSlat; sl++) {
            const uS = uStart + (sl / (nSlat - 1)) * scrW;
            addBox(cw, p[0] + ux * uS - nx * (d2 - 0.48), y1 + 0.45, p[1] + uz * uS - nz * (d2 - 0.48), 0.075, H2 - H1 - 0.65, 0.34, ang, 1);
          }
          // dark-bronze top & bottom louver frame rails
          const uMid = uStart + scrW * 0.5;
          addBox(fb, p[0] + ux * uMid - nx * (d2 - 0.48), y1 + 0.40, p[1] + uz * uMid - nz * (d2 - 0.48), scrW + 0.2, 0.08, 0.38, ang, 1);
          addBox(fb, p[0] + ux * uMid - nx * (d2 - 0.48), y2 - 0.20, p[1] + uz * uMid - nz * (d2 - 0.48), scrW + 0.2, 0.08, 0.38, ang, 1);
        }
      }

      // outdoor dining plaza tables & warm concrete planter seat-walls along SW & SE verandas
      if ((isGrandSW || isTerraceSE) && len >= 12) {
        const nTab = Math.min(4, Math.floor(len / 5.5));
        for (let k = 0; k < nTab; k++) {
          const t = 2.6 + (k + 0.5) * ((len - 5.2) / nTab);
          const tx = p[0] + ux * t + nx * 2.2, tz = p[1] + uz * t + nz * 2.2;
          // modern cedar timber dining table + dark-steel legs + bench
          addBox(cb, tx, pad + 0.74, tz, 1.9, 0.07, 0.95, ang, 1.8);
          addBox(fb, tx - ux * 0.75, pad + 0.05, tz - uz * 0.75, 0.08, 0.70, 0.85, ang, 1);
          addBox(fb, tx + ux * 0.75, pad + 0.05, tz + uz * 0.75, 0.08, 0.70, 0.85, ang, 1);
          addBox(cb, tx + nx * 0.78, pad + 0.45, tz + nz * 0.78, 1.8, 0.06, 0.36, ang, 1.8);
          addBox(cb, tx - nx * 0.78, pad + 0.45, tz - nz * 0.78, 1.8, 0.06, 0.36, ang, 1.8);
        }
        // architectural limestone planter wall bordering the terrace
        addBox(lb, mxE + nx * 4.2, pad - 0.15, mzE + nz * 4.2, len * 0.58, 0.72, 0.55, ang, 1.6);
      }

      // architectural "VISTA GRANDE" sign mounted cleanly on the outer Grand Ave balcony fascia
      if (isGrandSW && !signPlaced && len >= 14) {
        signPlaced = true;
        signs.push({ x: mxE, z: mzE, ux, uz, nx, nz, y: y1 - 0.12, out: balcOut + 0.16, name: 'VISTA GRANDE DINING COMPLEX' });
        doors.push([mxE + nx * 4.5, mzE + nz * 4.5]);
      }
    } else {
      // Uphill NE kitchen/service wall & short stepping wall segments: warm buff architectural limestone panels
      const winKind = isService && len >= 6 ? 2 : 0;   // high ribbon windows on long service walls, solid limestone on short returns
      const sp = len / Math.max(1, Math.round(len / 3.2));
      wallQuad(lb, p, q, yBot, y2 + 0.05, nx, nz, lTs, [0, pad, sp, H1], [len, pad, sp, H1], [1.8, 1.3, winKind, seed], [H2, 0, 0, 0], [3, 0, 0.25, 0]);
      // horizontal dark-bronze reveal at mezzanine level
      addBox(fb, (p[0] + q[0]) / 2 + nx * 0.06, y1 - 0.10, (p[1] + q[1]) / 2 + nz * 0.06, len + 0.12, 0.20, 0.16, ang, 1);
    }

    // ---- 3) Iconic sweeping cantilevered roof wing (2.65 m overhang with warm cedar plank soffit & dark-bronze knife-edge fascia)
    const e0 = roofOut[i], e1 = roofOut[j];
    const eL = Math.hypot(e1[0] - e0[0], e1[1] - e0[1]);
    if (eL > 0.2) {
      // warm cedar wood soffit underside (extends inward to recessed L2 wall too so zero gap!)
      const pIn = isPublicLong ? [p[0] - nx * 1.0, p[1] - nz * 1.0] : p;
      const qIn = isPublicLong ? [q[0] - nx * 1.0, q[1] - nz * 1.0] : q;
      horizQuad(cb, pIn, qIn, e1, e0, y2 - 0.02, -1, 1.8);
      horizQuad(rb, p, q, e1, e0, y2 + ROOF_T, 1, 1.0);
      // stepped dark-bronze knife-edge metal fascia
      const eAng = Math.atan2(e1[1] - e0[1], e1[0] - e0[0]);
      addBox(fb, (e0[0] + e1[0]) / 2, y2 - 0.04, (e0[1] + e1[1]) / 2, eL + 0.16, ROOF_T + 0.08, 0.18, eAng, 1);
      addBox(bucket('metal_silver'), (e0[0] + e1[0]) / 2, y2 + ROOF_T - 0.02, (e0[1] + e1[1]) / 2, eL + 0.20, 0.07, 0.22, eAng, 1);
    }
  }

  // ---- 4) Crowning double-height Clerestory Light-Monitor Pavilion over the main dining hall
  {
    const mC = [506.0, 153.2], mAng = 0.585; // 33.5 deg aligned with Vista Grande's principal axis
    const mW = 28.0, mD = 14.5, mY0 = y2 + ROOF_T - 0.05, mH = 2.35;
    addLandmarkBox(bucket, { c: mC, w: mW, d: mD, h: H2 + ROOF_T + mH, y0: H2 + ROOF_T - 0.05, ang: mAng, mat: 'vg_glass', win: 'curtain', spacing: 1.6, winH: 1.9, floorH: mH, coping: 0, roofMat: 'roof_flat_new' }, pad, seed);
    // cantilevered monitor canopy roof (+2.1 m overhang) with warm cedar soffit & dark-bronze fascia
    const ca = Math.cos(mAng), sa = Math.sin(mAng);
    const mc = (u, v) => [mC[0] + u * ca - v * sa, mC[1] + u * sa + v * ca];
    const hw = mW / 2 + 2.1, hd = mD / 2 + 2.1;
    const R = [mc(-hw, -hd), mc(hw, -hd), mc(hw, hd), mc(-hw, hd)];
    const yMY = mY0 + mH;
    horizQuad(cb, R[0], R[1], R[2], R[3], yMY, -1, 1.8);
    horizQuad(rb, R[0], R[1], R[2], R[3], yMY + 0.36, 1, 1.0);
    for (let k = 0; k < 4; k++) {
      const a0 = R[k], b0 = R[(k + 1) % 4];
      const L = Math.hypot(b0[0] - a0[0], b0[1] - a0[1]);
      addBox(fb, (a0[0] + b0[0]) / 2, yMY - 0.03, (a0[1] + b0[1]) / 2, L + 0.14, 0.42, 0.16, Math.atan2(b0[1] - a0[1], b0[0] - a0[0]), 1);
    }
  }

  // ---- 5) Rooftop Solar PV Arrays flanking the clerestory monitor + clean mechanical screen
  {
    const mAng = 0.585, ux = Math.cos(mAng), uz = Math.sin(mAng), vx = -uz, vz = ux;
    const pb = bucket('solar_pv');
    const yR = y2 + ROOF_T + 0.06;
    const placeBank = (uCenter, vCenter, nU, nV) => {
      for (let iv = 0; iv < nV; iv++) for (let iu = 0; iu < nU; iu++) {
        const u = uCenter + (iu - (nU - 1) / 2) * 2.85, v = vCenter + (iv - (nV - 1) / 2) * 2.8;
        const x = 506.0 + u * ux + v * vx, z = 153.2 + u * uz + v * vz;
        if (!insideRing(x, z, outer)) continue;
        const pt = (du, dv) => [x + du * ux + dv * vx, z + du * uz + dv * vz];
        const a0 = pt(-1.25, -0.8), a1 = pt(1.25, -0.8), b1 = pt(1.25, 0.8), b0 = pt(-1.25, 0.8);
        const yLo = yR + 0.28, yHi = yLo + 0.34;
        const i0 = pb.vert(a0[0], yLo, a0[1], -vx * 0.21, 0.98, -vz * 0.21, 0, 0);
        const i1 = pb.vert(a1[0], yLo, a1[1], -vx * 0.21, 0.98, -vz * 0.21, 1.5, 0);
        const i2 = pb.vert(b1[0], yHi, b1[1], -vx * 0.21, 0.98, -vz * 0.21, 1.5, 1.0);
        const i3 = pb.vert(b0[0], yHi, b0[1], -vx * 0.21, 0.98, -vz * 0.21, 0, 1.0);
        const cr = (a1[0] - a0[0]) * (b1[1] - a0[1]) - (a1[1] - a0[1]) * (b1[0] - a0[0]);
        if (cr < 0) { pb.tri(i0, i1, i2); pb.tri(i0, i2, i3); } else { pb.tri(i0, i2, i1); pb.tri(i0, i3, i2); }
        addBox(fb, x, yR, z, 1.8, 0.38, 0.08, mAng, 1);
      }
    };
    placeBank(0, 14.5, 8, 2);
    placeBank(0, -14.0, 6, 2);
    // neat dark-bronze louvered rooftop mechanical equipment screen on NE service side
    const mx = 506.0 - 16.5 * ux - 10.5 * vx, mz = 153.2 - 16.5 * uz - 10.5 * vz;
    if (insideRing(mx, mz, outer)) addBox(fb, mx, yR, mz, 7.2, 1.55, 4.4, mAng, 1);
  }

  return H2 + ROOF_T + 2.8;
}

// four corners in loop order, wound so the front face looks along `nrm`
function addQuad(bk, C, nrm, uv) {
  const ids = C.map((c, i) => bk.vert(c[0], c[1], c[2], nrm[0], nrm[1], nrm[2], uv ? uv[i][0] : (c[0] + c[2]) / 1.6, uv ? uv[i][1] : c[1] / 1.6));
  const [a, b, c] = C, e = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], f = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  const front = (e[1] * f[2] - e[2] * f[1]) * nrm[0] + (e[2] * f[0] - e[0] * f[2]) * nrm[1] + (e[0] * f[1] - e[1] * f[0]) * nrm[2] > 0;
  for (const [i, j, k] of [[0, 1, 2], [0, 2, 3]]) { if (front) bk.tri(ids[i], ids[j], ids[k]); else bk.tri(ids[i], ids[k], ids[j]); }
}

// open concrete stair beside a wall, rising from a to b: treads plus a solid sloping parapet each side
function addStair(bucket, st, pad) {
  const bk = bucket(st.mat || 'concrete_board');
  const [ax, az] = st.a, [bx, bz] = st.b;
  const len = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / len, uz = (bz - az) / len, ang = Math.atan2(uz, ux);
  const n = Math.round(st.rise / 0.18);
  for (let k = 0; k < n; k++) {
    const t = (k + 0.5) * len / n, y = pad + (k + 1) * st.rise / n;
    addBox(bk, ax + ux * t, y - 0.4, az + uz * t, len / n + 0.02, 0.4, st.w, ang, 1.6);
  }
  for (const side of [-1, 1]) {
    const nx = -uz * side, nz = ux * side;
    const at = (end, off, y) => [(end ? bx : ax) + nx * off, y, (end ? bz : az) + nz * off];
    const o0 = st.w / 2, o1 = st.w / 2 + 0.22, lo = pad - 0.4, hi = pad + st.rise - 0.4, H = 1.45;
    for (const [off, s] of [[o1, 1], [o0, -1]]) addQuad(bk, [at(0, off, lo), at(1, off, hi), at(1, off, hi + H), at(0, off, lo + H)], [nx * s, 0, nz * s]);
    addQuad(bk, [at(0, o0, lo + H), at(0, o1, lo + H), at(1, o1, hi + H), at(1, o0, hi + H)], [0, 1, 0]);
    addQuad(bk, [at(0, o0, lo), at(0, o1, lo), at(0, o1, lo + H), at(0, o0, lo + H)], [-ux, 0, -uz]);
    addQuad(bk, [at(1, o0, hi), at(1, o1, hi), at(1, o1, hi + H), at(1, o0, hi + H)], [ux, 0, uz]);
  }
}

// ---------------------------------------------------------------------------------------------
// Administration (Building 1, State Division of Architecture, 1963). A five-storey slab raised on
// columns over a recessed glass lobby; white vertical fins on the long faces, checkered panels with
// slit windows on the ends; a thin overhanging roof carried on a run of shallow arches. South of it,
// a two-storey wing of blank brick boxes and glazed links. Massing from the footprint and LiDAR
// (tower 21.4 m, wing 9 m), facades from 1960s and 2005 photographs.
const ADMIN_ID = 45638402;
function addAdministration(bucket, pad, yBot, seed, signs, doors) {
  const O = [246, -61.9], U = [0.978, 0.2087], V = [-0.2087, 0.978], W = 39.2, D = 17.5;
  const at = (u, v) => [O[0] + U[0] * u + V[0] * v, O[1] + U[1] * u + V[1] * v];
  // the site falls about 4 m from the road to the west end: the colonnade stands at road level (`base`)
  // with a lower storey showing beneath it downhill. Heights below are above `base`.
  const E = 4.2, base = pad + E;
  const G = 3.8, T = 13.8, SPRING = 14.2, CROWN = 16.2, SLAB = 16.8, ROOF = 17.2, OV = 1.9, INSET = 2.4;
  const white = bucket('admin_white'), shade = bucket('admin_shade'), win = bucket('admin_glass'), louvre = bucket('admin_louvre');
  const panel = bucket('admin_panel'), glass = bucket('vg_glass'), conc = bucket('concrete_plain'), brick = bucket('brick_terracotta');

  // facade-shaded wall between two ground points, outward normal to the right of travel
  const wall = (bk, p, q, y0, y1, Bv, spacing, floorH) => {
    const len = Math.hypot(q[0] - p[0], q[1] - p[1]), nx = (q[1] - p[1]) / len, nz = -(q[0] - p[0]) / len;
    const sp = len / Math.max(1, Math.round(len / spacing));
    const v = (c, y, u) => bk.vert(c[0], y, c[1], nx, 0, nz, u, y, [u, pad, sp, floorH], Bv, [y1 - pad, 0, 0, 0], [0, 0, 0.08, 0]);
    const v0 = v(p, y0, 0), v1 = v(q, y0, len), v2 = v(q, y1, len), v3 = v(p, y1, 0);
    bk.tri(v1, v0, v3); bk.tri(v1, v3, v2);
  };
  const curtain = (p, q, y0, y1) => wall(glass, p, q, y0, y1, [1.4, 3.4, 6, seed], 1.5, 4.4);

  const corners = [[0, 0], [W, 0], [W, D], [0, D]];
  const inner = [[INSET, INSET], [W - INSET, INSET], [W - INSET, D - INSET], [INSET, D - INSET]];
  // lobby glazing, the soffit over the colonnade, and a terrace slab under it all
  for (let i = 0; i < 4; i++) curtain(at(...inner[i]), at(...inner[(i + 1) % 4]), base, base + G);
  const flat = (bk, pts, y, up) => addQuad(bk, pts.map((c) => [c[0], y, c[1]]), [0, up, 0]);
  flat(conc, corners.map((c) => at(...c)), base + G, -1);
  flat(conc, corners.map((c) => at(...c)), base + 0.08, 1);

  for (let f = 0; f < 4; f++) {
    const a = at(...corners[f]), b = at(...corners[(f + 1) % 4]);
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / len, uz = (b[1] - a[1]) / len;
    const nx = uz, nz = -ux, ang = Math.atan2(uz, ux), long = f % 2 === 0;
    const P = (t, out) => [a[0] + ux * t + nx * out, a[1] + uz * t + nz * out];
    const box = (bk, t, out, y0, w, h, d) => { const c = P(t, out); addBox(bk, c[0], base + y0, c[1], w, h, d, ang, 1.6); };
    const bays = long ? 5 : 2, bayW = len / bays;

    for (let k = 0; k <= bays; k++) { const c = P(Math.min(len - 0.45, Math.max(0.45, k * bayW)), -0.45); addBox(bucket('admin_tan'), c[0], base, c[1], 0.6, G, 0.6, ang, 1.6); }
    if (long) curtain(a, b, yBot, base + 0.1); else wall(panel, a, b, yBot, base + 0.1, [0, 0, 0, seed], len, E);
    box(white, len / 2, 0.02, -0.12, len + 0.3, 0.3, 0.3);
    box(white, len / 2, 0.02, G - 0.05, len + 0.3, 0.45, 0.3);                        // floor-slab edge

    wall(panel, a, b, base + G, base + T, [0, 0, 0, seed], len, T - G);
    const fh = (T - G - 0.4) / 4;
    if (long) {
      const m = len / 28;
      for (let fl = 0; fl < 4; fl++) {
        const sill = G + 0.55 + fl * fh;
        // Narrow horizontal panel joints sit well behind the white vertical fins.
        box(shade, len / 2, 0.015, sill - 0.13, len, 0.04, 0.05);
        for (let i = 0; i < 28; i++) {
          const t = (i + 0.5) * m, h = fh * (((i + fl) % 3) ? 0.74 : 0.5);
          box(win, t, 0.02, sill, m * 0.5, h, 0.07);
          box(shade, t, 0.08, sill - 0.045, m * 0.56, 0.05, 0.18);
          if (h > 1.5) box(shade, t, 0.06, sill + h - 0.38, m * 0.5, 0.04, 0.05);
        }
      }
      for (let i = 0; i <= 28; i++) box(white, i * m, 0.26, G + 0.3, 0.17, T - G + 0.1, 0.56);
    } else {
      const m = len / 14;
      for (let fl = 0; fl < 4; fl++) for (let i = 0; i < 14; i++) {
        const t = (i + 0.5) * m, y = G + 0.45 + fl * fh;
        if (fl < 3 && i % 2 === 1) box(win, t, 0.02, y + 0.2, 0.55, 1.5, 0.08);
        if ((i + fl) % 2 === 0) box(shade, t, 0.01, y + (fl < 3 ? 1.75 : 0.25), m - 0.1, 0.55, 0.05);
        if (fl === 3 && i % 2 === 1) box(shade, t, 0.01, y + 1.1, m - 0.1, 0.55, 0.05);
      }
      for (const t of [0.12, len - 0.12]) box(white, t, 0.08, G + 0.3, 0.34, T - G + 0.1, 0.34);
    }

    // ---- arcaded roof: an arch over each bay at the wall, coving out to a flat, thin roof edge, so the
    // piers between arches flare into brackets; ends are mitred so neighbouring faces meet on the diagonal
    const cove = (o) => 1 - (1 - o / OV) ** 1.7;
    const yv = (t, o) => {
      let y = SPRING;
      if (t > 0 && t < len) {
        const k = Math.min(bays - 1, Math.floor(t / bayW)), x = (t - (k + 0.5) * bayW) / (bayW / 2 - 0.22);
        y += (CROWN - SPRING) * Math.sqrt(Math.max(0, 1 - x * x));
      }
      return base + y + (SLAB - y) * cove(o);
    };
    const stations = (o) => {
      const ts = [-o];
      for (let k = 0; k < bays; k++) for (let j = 0; j <= 16; j++) ts.push(k * bayW + 0.22 + (bayW - 0.44) * (1 - Math.cos((j / 16) * Math.PI)) / 2);
      ts.push(len + o);
      return ts;
    };
    const V3 = (t, o, y) => { const c = P(t, o); return [c[0], y, c[1]]; };
    const rows = [0, 0.3, 0.7, 1.2, OV];
    for (let r = 0; r + 1 < rows.length; r++) {
      const o0 = rows[r], o1 = rows[r + 1], s0 = stations(o0), s1 = stations(o1);
      for (let i = 0; i + 1 < s0.length; i++) {
        const y00 = yv(s0[i], o0), y10 = yv(s0[i + 1], o0), y11 = yv(s1[i + 1], o1), y01 = yv(s1[i], o1);
        const gt = (y10 - y00) / Math.max(0.05, s0[i + 1] - s0[i]), go = (y01 - y00) / (o1 - o0);
        const nm = Math.hypot(gt, go, 1);
        addQuad(white, [V3(s0[i], o0, y00), V3(s0[i + 1], o0, y10), V3(s1[i + 1], o1, y11), V3(s1[i], o1, y01)], [(gt * ux + go * nx) / nm, -1 / nm, (gt * uz + go * nz) / nm]);
      }
    }
    const face = stations(0).slice(1, -1);
    const wallLine = [0, ...face, len];
    for (let i = 0; i + 1 < wallLine.length; i++) addQuad(louvre, [V3(wallLine[i], 0, base + T), V3(wallLine[i + 1], 0, base + T), V3(wallLine[i + 1], 0, yv(wallLine[i + 1], 0)), V3(wallLine[i], 0, yv(wallLine[i], 0))], [nx, 0, nz]);
    for (let t = 0.5; t < len - 0.3; t += 0.55) { const top = yv(t, 0) - base - 0.08; if (top > T + 0.3) box(shade, t, 0.04, T, 0.07, top - T, 0.08); }
    box(white, len / 2, 0.06, T - 0.12, len + 0.1, 0.24, 0.2);
    box(white, len / 2, OV, SLAB, len + OV * 2 + 0.16, ROOF - SLAB, 0.16);             // roof-slab edge
  }
  flat(bucket('roof_flat_new'), [at(-OV, -OV), at(W + OV, -OV), at(W + OV, D + OV), at(-OV, D + OV)], base + ROOF - 0.02, 1);

  // ---- two-storey wing: blank brick boxes with glazed links
  const H = 8.8;
  const ring = [[240.9, -57], [244.7, -56.2], at(0, D), at(31.6, D), [271.4, -26.4], [274.4, -25.8], [269.8, -4.7], [231.4, -13]];
  const mix = (p, q, t) => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
  const seg = (i, t0, t1, kind) => {
    const p = mix(ring[i], ring[(i + 1) % ring.length], t0), q = mix(ring[i], ring[(i + 1) % ring.length], t1);
    const len = Math.hypot(q[0] - p[0], q[1] - p[1]), nx = (q[1] - p[1]) / len, nz = -(q[0] - p[0]) / len, ang = Math.atan2(q[1] - p[1], q[0] - p[0]);
    const mx = (p[0] + q[0]) / 2, mz = (p[1] + q[1]) / 2;
    const top = kind === 'under' ? E + G : H;   // edges shared with the tower stop at its first floor
    if (kind === 'glass') {
      curtain(p, q, yBot, pad + H);
    } else wall(brick, p, q, yBot, pad + top, [0, 0, 0, seed], len, top);
    if (kind !== 'under') addBox(white, mx + nx * 0.03, pad + H - 0.05, mz + nz * 0.03, len + 0.2, 0.34, 0.3, ang, 1.6);
    return { mx, mz, nx, nz, ux: (q[0] - p[0]) / len, uz: (q[1] - p[1]) / len };
  };
  seg(0, 0, 1, 'brick'); seg(1, 0, 1, 'under'); seg(2, 0, 1, 'under');
  const link = seg(3, 0, 1, 'glass');
  // Road-level double doors in the glazed connector. Keep their threshold level
  // with the raised colonnade even where the lower storey is exposed.
  const entry = (bk, t, out, y, w, h, d) => {
    const x = link.mx + link.ux * t + link.nx * out;
    const z = link.mz + link.uz * t + link.nz * out;
    addBox(bk, x, base + y, z, w, h, d, Math.atan2(link.uz, link.ux), 1.6);
  };
  entry(conc, 0, 0.72, -0.19, 4.4, 0.27, 1.6);
  entry(white, 0, 0.68, 2.85, 4.4, 0.18, 1.5);
  entry(shade, 0, 0.06, 2.36, 3.9, 0.09, 0.15);
  for (const t of [-1.9, -1, 0, 1, 1.9]) entry(shade, t, 0.05, 0.08, 0.075, 2.77, 0.14);
  for (const side of [-1, 1]) {
    entry(win, side * 0.5, 0.025, 0.09, 0.95, 2.28, 0.04);
    entry(bucket('metal_silver'), side * 0.14, 0.08, 0.89, 0.036, 0.54, 0.09);
  }
  seg(4, 0, 1, 'brick');
  const front = seg(5, 0, 1, 'brick');
  seg(6, 0, 0.6, 'brick'); seg(6, 0.6, 0.82, 'glass'); seg(6, 0.82, 1, 'brick');
  seg(7, 0, 0.35, 'brick'); seg(7, 0.35, 0.65, 'glass'); seg(7, 0.65, 1, 'brick');
  const contour = ring.map((c) => new THREE.Vector2(c[0], c[1])), rb = bucket('roof_flat');
  for (const t of THREE.ShapeUtils.triangulateShape(contour, [])) {
    const [a, b, c] = t.map((i) => contour[i]);
    const ids = [a, b, c].map((v) => rb.vert(v.x, pad + H + 0.02, v.y, 0, 1, 0, v.x, v.y));
    if ((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x) < 0) rb.tri(ids[0], ids[1], ids[2]); else rb.tri(ids[0], ids[2], ids[1]);
  }
  // set south of centre, clear of the big tree standing in front of this wall
  signs.push({ x: front.mx + front.ux * 5, z: front.mz + front.uz * 5, ux: front.ux, uz: front.uz, nx: front.nx, nz: front.nz, y: pad + 5.9, out: 0.06, scale: 2.1, name: 'ADMINISTRATION' });
  doors.push([link.mx + link.nx * 3, link.mz + link.nz * 3]);
  return E + ROOF;
}

// ---------------------------------------------------------------------------------------------
// Bespoke massing from stacked "floor plates" (Kennedy Library, ...). Each plate is a polygon with
// optional holes (courtyards), in a building-aligned local frame, that gets a facade wall, optional
// shade fins, projecting bands, perimeter columns and a flat roof. Rings are normalised so that
// (dz, -dx) points out of the solid for both the outer ring and the holes.
function offsetRing(P, d) {
  const n = P.length / 2, out = [];
  for (let i = 0; i < n; i++) {
    const a = [P[((i + n - 1) % n) * 2], P[((i + n - 1) % n) * 2 + 1]], b = [P[i * 2], P[i * 2 + 1]], c = [P[((i + 1) % n) * 2], P[((i + 1) % n) * 2 + 1]];
    const l0 = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, l1 = Math.hypot(c[0] - b[0], c[1] - b[1]) || 1;
    const n0 = [(b[1] - a[1]) / l0, -(b[0] - a[0]) / l0], n1 = [(c[1] - b[1]) / l1, -(c[0] - b[0]) / l1];
    const k = Math.max(0.3, 1 + n0[0] * n1[0] + n0[1] * n1[1]);
    out.push(b[0] + ((n0[0] + n1[0]) / k) * d, b[1] + ((n0[1] + n1[1]) / k) * d);
  }
  return out;
}
const revRing = (P) => { const r = []; for (let i = P.length - 2; i >= 0; i -= 2) r.push(P[i], P[i + 1]); return r; };
function addPlates(bucket, b, s, pad, seed, mats) {
  const F = s.plateFrame || { o: [0, 0], ang: 0 }, ca = Math.cos(F.ang), sa = Math.sin(F.ang);
  const toW = (ring) => { const r = []; for (const [u, v] of ring) r.push(F.o[0] + u * ca - v * sa, F.o[1] + u * sa + v * ca); return r; };
  let top = 0;
  for (const pl of s.plates) {
    let outer = pl.poly === 'footprint' ? b.p.slice() : toW(pl.poly);
    let holes = pl.holes === 'footprint' ? (b.holes || []).map((h) => h.slice()) : (pl.holes || []).map(toW);
    if (ringArea(outer) < 0) outer = revRing(outer);
    holes = holes.map((h) => (ringArea(h) > 0 ? revRing(h) : h));
    const outline = [outer, ...holes];
    const rings = pl.inset ? outline.map((r) => offsetRing(r, -pl.inset)) : outline;
    const y0 = pad + pl.y0, y1 = pad + pl.y1, h = pl.y1 - pl.y0;
    top = Math.max(top, pl.y1);
    const key = pl.wall || s.wall, wb = bucket(key), ts = mats[key]?.userData.size || 2;
    const kind = KIND[pl.win ?? 'ribbon'] ?? 2, sp0 = pl.spacing || 1.5, fh = pl.floorH || h;
    const Bv = [pl.winW || 1.2, pl.winH || 2.0, kind, pl.seed ?? seed], Cv = [h, 0, 0, 0], Dv = [pl.panel ? 3 : 0, 0, pl.recess ?? 0.3, 0];
    for (const R of rings) {
      const n = R.length / 2;
      for (let i = 0; i < n; i++) {
        const p = [R[i * 2], R[i * 2 + 1]], q = [R[((i + 1) % n) * 2], R[((i + 1) % n) * 2 + 1]];
        const dx = q[0] - p[0], dz = q[1] - p[1], len = Math.hypot(dx, dz);
        if (len < 0.05) continue;
        const nx = dz / len, nz = -dx / len, ux = dx / len, uz = dz / len, ang = Math.atan2(dz, dx);
        const cols = Math.max(1, Math.round(len / sp0)), sp = len / cols;
        const Bw = len < 1.2 ? [Bv[0], Bv[1], 0, Bv[3]] : Bv;
        const v0 = wb.vert(p[0], y0, p[1], nx, 0, nz, 0, y0 / ts, [0, y0, sp, fh], Bw, Cv, Dv);
        const v1 = wb.vert(q[0], y0, q[1], nx, 0, nz, len / ts, y0 / ts, [len, y0, sp, fh], Bw, Cv, Dv);
        const v2 = wb.vert(q[0], y1, q[1], nx, 0, nz, len / ts, y1 / ts, [len, y0, sp, fh], Bw, Cv, Dv);
        const v3 = wb.vert(p[0], y1, p[1], nx, 0, nz, 0, y1 / ts, [0, y0, sp, fh], Bw, Cv, Dv);
        wb.tri(v1, v0, v3); wb.tri(v1, v3, v2);
        if (pl.fins && len > 2) {
          const fb = bucket(pl.finMat || key), fd = pl.fins.d ?? 0.55, fw = pl.fins.w ?? 0.2, f0 = pl.fins.from ?? 1.3, f1 = pl.fins.to ?? h;
          for (let k = 0; k <= cols; k++) {
            const off = Math.min(len - fw / 2, Math.max(fw / 2, k * sp));
            addBox(fb, p[0] + ux * off + nx * (fd / 2 - 0.02), y0 + f0, p[1] + uz * off + nz * (fd / 2 - 0.02), fw, f1 - f0, fd, ang, 1.6, [[0, y0 - 8, 1, 1], [0, 0, 0, seed], [0, 0, 0, 0], [0, 0, 0, 0]]);
          }
        }
      }
    }
    // roof
    {
      const rb = bucket(pl.roof || s.flatMat || 'roof_flat_c'); rb.tint = s._tint || [1, 1, 1];
      const contour = [], hs = [];
      for (let i = 0; i < rings[0].length; i += 2) contour.push(new THREE.Vector2(rings[0][i], rings[0][i + 1]));
      for (const hR of rings.slice(1)) { const r = []; for (let i = 0; i < hR.length; i += 2) r.push(new THREE.Vector2(hR[i], hR[i + 1])); hs.push(r); }
      let tris = []; try { tris = THREE.ShapeUtils.triangulateShape(contour, hs); } catch (e) { tris = []; }
      const all = contour.concat(...hs), base = rb.pos.length / 3;
      for (const v of all) rb.vert(v.x, y1 + 0.02, v.y, 0, 1, 0, v.x, v.y);
      for (const t of tris) {
        const a = all[t[0]], bb = all[t[1]], c = all[t[2]];
        const cr = (bb.x - a.x) * (c.y - a.y) - (bb.y - a.y) * (c.x - a.x);
        if (cr < 0) rb.tri(base + t[0], base + t[1], base + t[2]); else rb.tri(base + t[0], base + t[2], base + t[1]);
      }
      // soffit for plates that overhang the one below (ground floor inset)
      if (pl.soffit) {
        const cb = bucket('concrete_plain'), b2 = cb.pos.length / 3;
        for (const v of all) cb.vert(v.x, y0 - 0.02, v.y, 0, -1, 0, v.x / 1.5, v.y / 1.5);
        for (const t of tris) {
          const a = all[t[0]], bb = all[t[1]], c = all[t[2]];
          const cr = (bb.x - a.x) * (c.y - a.y) - (bb.y - a.y) * (c.x - a.x);
          if (cr < 0) cb.tri(b2 + t[0], b2 + t[2], b2 + t[1]); else cb.tri(b2 + t[0], b2 + t[1], b2 + t[2]);
        }
      }
    }
    for (const bd of pl.bands || []) for (const R of rings) addBandRing(bucket(bd.mat || key), R, pad + bd.y, bd.h, bd.out);
    // square columns standing on the un-inset outline
    if (pl.columns) {
      const cb = bucket(pl.columns.mat || key), cw = pl.columns.w || 0.75;
      for (const R of outline) {
        const n = R.length / 2;
        for (let i = 0; i < n; i++) {
          const p = [R[i * 2], R[i * 2 + 1]], q = [R[((i + 1) % n) * 2], R[((i + 1) % n) * 2 + 1]];
          const dx = q[0] - p[0], dz = q[1] - p[1], len = Math.hypot(dx, dz); if (len < 3) continue;
          const nx = dz / len, nz = -dx / len, m = Math.max(1, Math.round(len / (pl.columns.sp || 7.5)));
          for (let k = 0; k < m; k++) {
            const t = (k / m) * len + cw / 2;
            const cy0 = pl.columns.from != null ? pad + pl.columns.from : y0 - 0.6, co = pl.columns.out || 0;
            addBox(cb, p[0] + (dx / len) * t + nx * (co - cw / 2), cy0, p[1] + (dz / len) * t + nz * (co - cw / 2), cw, y1 - cy0 - (pl.columns.from != null ? h : 0), cw, Math.atan2(dz, dx), 1.6, [[0, y0 - 8, 1, 1], [0, 0, 0, seed], [0, 0, 0, 0], [0, 0, 0, 0]]);
          }
        }
      }
    }
  }
  return top;
}
