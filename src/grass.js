import * as THREE from 'three';
import { SPLAT } from './ground.js';
import { GLSL_COMMON } from './shading.js';

// Instanced 3D curved grass blade clumps in a frustum-culled window around the camera (world-anchored).
// Pure opaque tapered 3D blades (zero alpha-test discard overhead) covering both mowed campus lawns
// and taller wild / planting-bed / hillside grass with traveling wind waves and sun translucency.

function clumpGeometry() {
  const pos = [], nor = [], bladeAttr = [], idx = [];
  let s = 1337;
  const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);

  const BLADES = 11;
  for (let b = 0; b < BLADES; b++) {
    // golden-angle scatter inside a ~0.25 m clump radius so clumps interleave seamlessly
    const a = b * 2.39996 + (rnd() - 0.5) * 0.45;
    const rad = Math.sqrt((b + 0.35) / BLADES) * 0.24;
    const ox = Math.cos(a) * rad, oz = Math.sin(a) * rad;
    const dir = a + (rnd() - 0.5) * 1.4;
    const dx = Math.cos(dir), dz = Math.sin(dir);
    const px = -dz, pz = dx;                           // blade width axis

    const h = 0.65 + rnd() * 0.55;                     // relative blade height inside clump
    const w0 = 0.017 + rnd() * 0.012;                  // fine realistic blade half-width
    const bend = 0.24 + rnd() * 0.38;                  // natural outward arch
    const seed = rnd();

    const base = pos.length / 3;
    // 2-segment curved tapered blade: root(0) -> mid(0.52) -> sharp tip(1.0)
    const y0 = 0, y1 = h * 0.52, y2 = h;
    const b1 = bend * 0.30 * h, b2 = bend * 1.0 * h;
    const w1 = w0 * 0.60;

    // gently upward-biased normals with slight V-fold tilt across the blade width for crisp specular catch
    const nxL = px * -0.22 + dx * 0.16, nzL = pz * -0.22 + dz * 0.16;
    const nxR = px * 0.22 + dx * 0.16, nzR = pz * 0.22 + dz * 0.16;
    const nl = Math.hypot(nxL, 0.94, nzL);
    const nr = Math.hypot(nxR, 0.94, nzR);

    // 0: root-L, 1: root-R
    pos.push(ox - px * w0, y0, oz - pz * w0); nor.push(nxL / nl, 0.94 / nl, nzL / nl); bladeAttr.push(0.0, seed, -1.0);
    pos.push(ox + px * w0, y0, oz + pz * w0); nor.push(nxR / nr, 0.94 / nr, nzR / nr); bladeAttr.push(0.0, seed, 1.0);
    // 2: mid-L, 3: mid-R
    pos.push(ox + dx * b1 - px * w1, y1, oz + dz * b1 - pz * w1); nor.push(nxL / nl, 0.94 / nl, nzL / nl); bladeAttr.push(0.52, seed, -1.0);
    pos.push(ox + dx * b1 + px * w1, y1, oz + dz * b1 + pz * w1); nor.push(nxR / nr, 0.94 / nr, nzR / nr); bladeAttr.push(0.52, seed, 1.0);
    // 4: tip
    const nt = Math.hypot(dx * 0.35, 0.92, dz * 0.35);
    pos.push(ox + dx * b2, y2, oz + dz * b2); nor.push((dx * 0.35) / nt, 0.92 / nt, (dz * 0.35) / nt); bladeAttr.push(1.0, seed, 0.0);

    idx.push(base, base + 1, base + 2, base + 1, base + 3, base + 2, base + 2, base + 3, base + 4);
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('aBlade', new THREE.Float32BufferAttribute(bladeAttr, 3));
  g.setIndex(idx);
  return g;
}

export class Grass {
  constructor(scene, hf, occ, splat, terrainUniforms) {
    this.hf = hf; this.occ = occ;
    this.R_LAWN = 20; this.R_WILD = 36;
    this.cellLawn = 0.34; this.cellWild = 0.56;

    // 1.27 m grid from splat A (hardscape) and B (lawn / soil / dirt) so blades stop crisply at sidewalks & curbs
    const size = 2048;
    this.nsz = size;
    this.step = (2 * SPLAT.half) / size;
    const readCanvas = (cv) => {
      const c = document.createElement('canvas'); c.width = c.height = size;
      const ctx = c.getContext('2d', { willReadFrequently: true });
      ctx.drawImage(cv, 0, 0, size, size);
      return ctx.getImageData(0, 0, size, size).data;
    };
    const dA = readCanvas(splat.canvasA);
    const dB = readCanvas(splat.canvasB);
    // bitmask per cell: 1 = blocked (hardscape / soil / dirt), 2 = managed lawn
    const mask = new Uint8Array(size * size);
    for (let i = 0; i < size * size; i++) {
      const q = i * 4;
      const hard = dA[q] > 65 || dA[q + 1] > 65 || dA[q + 2] > 65;
      const soil = dB[q] > 105 || dB[q + 2] > 105;
      const lawn = dB[q + 1] > 120;
      mask[i] = (hard || soil ? 1 : 0) | (lawn ? 2 : 0);
    }
    this.mask = mask;

    const max = 24000;
    const tu = terrainUniforms || {};
    this.U = {
      uTime: { value: 0 },
      uDry: tu.uDry || { value: 0.7 },
      uMacro: tu.uMacro || { value: null },
      uMacroW: tu.uMacroW || { value: null },
      uMacroGain: tu.uMacroGain || { value: 1.7 },
      uMacroK: tu.uMacroK || { value: 0.0 },
      uAO: tu.uAO || { value: null },
      uSplatC: tu.uSplatC || { value: new THREE.Vector3(SPLAT.cx, SPLAT.cz, SPLAT.half) },
    };

    const mat = new THREE.MeshStandardMaterial({
      color: 0xffffff, side: THREE.DoubleSide, roughness: 0.82, metalness: 0, envMapIntensity: 0.55,
    });
    mat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, this.U);
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', `#include <common>
          uniform float uTime;
          attribute vec3 aBlade;
          attribute vec2 aInst;           // x = lawn (0 or 1), y = clump seed
          varying float vH;
          varying float vLawn;
          varying float vSeed;
          varying float vSide;
          varying vec3 vGW;`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          vH = aBlade.x;
          vLawn = aInst.x;
          vSeed = fract(aBlade.y + aInst.y);
          vSide = aBlade.z;
          vec3 ip = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
          // coherent traveling wind gusts + higher-frequency blade flutter
          float gust = sin(uTime * 1.75 + ip.x * 0.21 + ip.z * 0.16) * 0.65
                     + sin(uTime * 3.1 + ip.x * 0.57 - ip.z * 0.43 + vSeed * 6.28) * 0.35;
          float amp = mix(0.24, 0.11, vLawn) * (vH * vH);
          // mowing stripe directional lean on managed lawns (matches 77 deg bands in ground.js)
          vec2 sd = vec2(0.2250, 0.9744);
          float band = smoothstep(-0.3, 0.3, sin(dot(ip.xz, sd) * 1.6535)) * 2.0 - 1.0;
          vec2 mowLean = vec2(-sd.y, sd.x) * band * 0.08 * vLawn * vH;
          transformed.x += gust * amp + mowLean.x;
          transformed.z += gust * 0.65 * amp + mowLean.y;
          transformed.y -= abs(gust) * amp * 0.18;
          vGW = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;`);
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', `#include <common>
          ${GLSL_COMMON}
          uniform float uDry;
          uniform sampler2D uMacro; uniform sampler2D uMacroW; uniform float uMacroGain; uniform float uMacroK;
          uniform sampler2D uAO; uniform vec3 uSplatC;
          varying float vH; varying float vLawn; varying float vSeed; varying float vSide; varying vec3 vGW;
          vec3 desatG(vec3 c, float k){ float l = dot(c, vec3(0.299, 0.587, 0.114)); return mix(vec3(l), c, k); }`)
        .replace('#include <map_fragment>', `#include <map_fragment>
          vec2 gp = vec2(vGW.x, -vGW.z);
          // match terrain macro colour transfer (aerial photo + season slider) so blades never clash with the ground
          vec2 muv = (vGW.xz + 2000.0) / 4000.0;
          vec3 mc = texture2D(uMacro, clamp(muv, 0.002, 0.998)).rgb;
          float mw = smoothstep(0.05, 0.6, texture2D(uMacroW, clamp(muv, 0.002, 0.998)).r) * uMacroK;
          float mL = dot(mc, vec3(0.2126, 0.7152, 0.0722));
          vec3 lush = vec3(0.60, 1.0, 0.40) * mL * 0.80;
          mc = mix(lush, mc, smoothstep(0.05, 0.62, uDry));
          mc *= mix(vec3(1.0), vec3(1.16, 1.04, 0.78), smoothstep(0.7, 1.0, uDry));
          vec3 mg = mc * uMacroGain; mg *= min(1.0, 0.30 / max(dot(mg, vec3(0.2126, 0.7152, 0.0722)), 1e-3));

          // lawn palette vs California wild grass / coastal oat palette
          float patchN = fbm2(gp * 0.06 + 3.0);
          vec3 lawnBase = mix(vec3(0.085, 0.165, 0.045), vec3(0.145, 0.205, 0.062), patchN);
          // per-blade stochastic variation: occasional dry straw blade or deeper emerald blade
          lawnBase = mix(lawnBase, vec3(0.20, 0.19, 0.08), step(0.88, vSeed) * 0.48);
          lawnBase = mix(lawnBase, vec3(0.07, 0.175, 0.045), step(vSeed, 0.18) * 0.40);
          // mowing stripe modulation matching ground.js
          vec2 sd = vec2(0.2250, 0.9744);
          float band = smoothstep(-0.3, 0.3, sin(dot(vGW.xz, sd) * 1.6535)) * 2.0 - 1.0;
          vec2 vd = normalize(cameraPosition.xz - vGW.xz + 1e-4);
          lawnBase *= 1.0 + 0.12 * dot(vd, vec2(-sd.y, sd.x)) * band;
          lawnBase = mix(lawnBase, mg * 0.92, mw * 0.52);

          vec3 wildGreen = vec3(0.10, 0.165, 0.055), wildGold = vec3(0.27, 0.21, 0.095);
          float wDry = clamp(uDry + (vSeed - 0.5) * 0.45 + (patchN - 0.5) * 0.35, 0.0, 1.0);
          vec3 wildBase = mix(wildGreen, wildGold, wDry);
          wildBase = mix(wildBase, mg * (0.90 + 0.22 * vSeed), mw * 0.72);

          vec3 baseCol = mix(wildBase, lawnBase, vLawn);
          // root-to-tip lighting gradient: darker turf root -> slightly brighter natural blade tip
          vec3 tipTint = mix(vec3(1.12, 1.10, 0.86), vec3(1.04, 1.08, 0.84), vLawn);
          vec3 col = baseCol * mix(vec3(0.68, 0.72, 0.62), tipTint, pow(vH, 0.95));
          // subtle central rib highlight
          col *= 0.95 + 0.08 * (1.0 - abs(vSide));
          // contact shadow AO from trees & buildings
          vec2 suv = (vGW.xz - uSplatC.xy) / (2.0 * uSplatC.z) + 0.5;
          float inS = step(0.0, suv.x) * step(suv.x, 1.0) * step(0.0, suv.y) * step(suv.y, 1.0);
          float aoV = mix(1.0, textureLod(uAO, clamp(suv, 0.0, 1.0), 0.0).r, inS);
          col *= aoV;
          diffuseColor.rgb = col;`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(0.92, 0.66, vH);')
        .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
          #if NUM_DIR_LIGHTS > 0
            // shadow-aware backlit sun subsurface transmission (never glows inside tree/building shadows!)
            float sunLit = smoothstep(0.015, 0.16, dot(reflectedLight.directDiffuse, vec3(0.3, 0.6, 0.1)));
            vec3 vDir = normalize(vViewPosition);
            float back = pow(clamp(dot(vDir, -directionalLights[0].direction), 0.0, 1.0), 2.8);
            float wrap = (0.14 + 0.42 * back) * sunLit;
            reflectedLight.directDiffuse += diffuseColor.rgb * directionalLights[0].color * vec3(1.02, 1.14, 0.65) * wrap * (0.20 + 0.80 * vH);
          #endif`);
    };
    mat.customProgramCacheKey = () => 'grass-blades-v3';

    this.mesh = new THREE.InstancedMesh(clumpGeometry(), mat, max);
    this.aInst = new THREE.InstancedBufferAttribute(new Float32Array(max * 2), 2);
    this.mesh.geometry.setAttribute('aInst', this.aInst);
    this.mesh.count = 0; this.mesh.frustumCulled = false; this.mesh.receiveShadow = true; this.mesh.castShadow = false; this.mesh.name = 'grass';
    scene.add(this.mesh);
    this.last = [1e9, 1e9, 0, 0];
    this.m = new THREE.Matrix4(); this.q = new THREE.Quaternion(); this.v = new THREE.Vector3(); this.sc = new THREE.Vector3();
    this.up = new THREE.Vector3(0, 1, 0); this.dir = new THREE.Vector3();
  }

  sampleMask(x, z) {
    const gx = Math.floor((x - SPLAT.cx + SPLAT.half) / this.step);
    const gz = Math.floor((z - SPLAT.cz + SPLAT.half) / this.step);
    if (gx < 0 || gz < 0 || gx >= this.nsz || gz >= this.nsz) return 0;
    return this.mask[gz * this.nsz + gx];
  }

  update(camOrPos, t) {
    this.U.uTime.value = t;
    const isCam = camOrPos && camOrPos.isCamera;
    const cam = isCam ? camOrPos.position : camOrPos;
    const groundY = this.hf.at(cam.x, cam.z);
    const near = cam.y - groundY < 48;
    this.mesh.visible = near;
    if (!near) return;

    let fx = 0, fz = 0, useCone = false;
    if (isCam) {
      camOrPos.getWorldDirection(this.dir);
      const hl = Math.hypot(this.dir.x, this.dir.z);
      if (hl > 0.25) { fx = this.dir.x / hl; fz = this.dir.z / hl; useCone = true; }
    }
    const moved = Math.hypot(cam.x - this.last[0], cam.z - this.last[1]) >= 1.8;
    const turned = useCone && (fx * this.last[2] + fz * this.last[3] < 0.985);
    if (!moved && !turned) return;
    this.last = [cam.x, cam.z, fx, fz];

    const max = this.mesh.instanceMatrix.count;
    const matArr = this.mesh.instanceMatrix.array;
    const instArr = this.aInst.array;
    let k = 0;
    const emitGrid = (R, cell, wantLawn) => {
      const i0 = Math.floor((cam.x - R) / cell), i1 = Math.floor((cam.x + R) / cell);
      const j0 = Math.floor((cam.z - R) / cell), j1 = Math.floor((cam.z + R) / cell);
      const R2 = R * R;
      for (let i = i0; i <= i1 && k < max; i++) {
        for (let j = j0; j <= j1 && k < max; j++) {
          let h = (Math.imul(i, 73856093) ^ Math.imul(j, 19349663) ^ (wantLawn ? 0x27d4eb2d : 0x165667b1)) >>> 0;
          const rnd = () => { h ^= h << 13; h >>>= 0; h ^= h >>> 17; h ^= h << 5; h >>>= 0; return h / 4294967296; };
          const x = (i + 0.12 + rnd() * 0.76) * cell, z = (j + 0.12 + rnd() * 0.76) * cell;
          const dx = x - cam.x, dz = z - cam.z, d2 = dx * dx + dz * dz;
          if (d2 > R2) continue;
          // generous 210 deg view cone + 8 m surround ring so fast turns/pans never pop grass at screen edges
          if (useCone && d2 > 64) {
            const invD = 1 / Math.sqrt(d2);
            if (dx * invD * fx + dz * invD * fz < -0.25) continue;
          }
          const mk = this.sampleMask(x, z);
          if ((mk & 1) !== 0) continue;
          const isLawn = (mk & 2) !== 0;
          if (isLawn !== wantLawn) continue;
          if (this.occ.blocked(x, z)) continue;
          // check a small margin so blades don't overhang curbs or sidewalk edges
          if ((this.sampleMask(x + 0.45, z) & 1) || (this.sampleMask(x - 0.45, z) & 1) ||
              (this.sampleMask(x, z + 0.45) & 1) || (this.sampleMask(x, z - 0.45) & 1)) continue;

          const d = Math.sqrt(d2);
          const fade0 = 1 - Math.max(0, (d - R * 0.45) / (R * 0.55));
          const fade = fade0 * fade0;
          if (fade <= 0.03) continue;
          const hgt = (wantLawn ? 0.075 + rnd() * 0.045 : 0.22 + rnd() * 0.30) * (0.06 + 0.94 * fade);
          const wsc = (wantLawn ? 0.85 + rnd() * 0.30 : 0.95 + rnd() * 0.50) * (0.65 + 0.35 * fade);
          const ang = rnd() * 6.2831853;
          const ca = Math.cos(ang) * wsc, sa = Math.sin(ang) * wsc;
          const y = this.hf.surface(x, z) - 0.015;
          const o = k * 16;
          matArr[o] = ca;      matArr[o + 1] = 0;   matArr[o + 2] = -sa; matArr[o + 3] = 0;
          matArr[o + 4] = 0;   matArr[o + 5] = hgt; matArr[o + 6] = 0;   matArr[o + 7] = 0;
          matArr[o + 8] = sa;  matArr[o + 9] = 0;   matArr[o + 10] = ca; matArr[o + 11] = 0;
          matArr[o + 12] = x;  matArr[o + 13] = y;  matArr[o + 14] = z;  matArr[o + 15] = 1;
          instArr[k * 2] = wantLawn ? 1 : 0;
          instArr[k * 2 + 1] = rnd();
          k++;
        }
      }
    };

    emitGrid(this.R_LAWN, this.cellLawn, true);
    emitGrid(this.R_WILD, this.cellWild, false);
    this.mesh.count = k;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.aInst.needsUpdate = true;
  }
}
