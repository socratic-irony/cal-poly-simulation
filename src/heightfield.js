import * as THREE from 'three';

// Bilinear height lookup over the two terrain grids (core = 4 m, outer = 12 m).
// Also smooths high-frequency 4 m LiDAR sawtooth artifacts along roads, sidewalks, plazas, and
// post-2018 construction pads so walkways and roads never ride choppy diagonal staircase ridges.
export function smoothTerrainCore(meta, coreArr, data) {
  const g = meta.core, n = g.n, step = g.step, half = g.half;
  const orig = new Float32Array(coreArr);
  const mask = new Uint8Array(n * n); // 1 = road/walk/plaza corridor, 2 = post-2018 construction pad apron

  const markDisc = (x, z, r, val) => {
    const cr = Math.ceil(r / step);
    const ci = Math.round((x + half) / step), cj = Math.round((z + half) / step);
    const r2 = r * r;
    const i0 = Math.max(1, ci - cr), i1 = Math.min(n - 2, ci + cr);
    const j0 = Math.max(1, cj - cr), j1 = Math.min(n - 2, cj + cr);
    for (let j = j0; j <= j1; j++) {
      const dz = (-half + j * step) - z;
      const row = j * n;
      for (let i = i0; i <= i1; i++) {
        const dx = (-half + i * step) - x;
        if (dx * dx + dz * dz <= r2 && mask[row + i] < val) mask[row + i] = val;
      }
    }
  };

  if (data && data.roads) {
    for (const r of data.roads) {
      if (r.br || (r.k !== 'road' && r.k !== 'walk' && r.k !== 'steps' && r.k !== 'crossing')) continue;
      const p = r.p;
      const rad = Math.max(5.5, (r.w || 2) * 0.5 + 4.5);
      for (let i = 0; i + 3 < p.length; i += 2) {
        const ax = p[i], az = p[i + 1], bx = p[i + 2], bz = p[i + 3];
        const L = Math.hypot(bx - ax, bz - az);
        const segs = Math.max(1, Math.ceil(L / 3.0));
        for (let k = 0; k <= segs; k++) {
          const t = k / segs;
          markDisc(ax + (bx - ax) * t, az + (bz - az) * t, rad, 1);
        }
      }
    }
  }
  // Smooth & grade the 2018 construction-era dirt mound right around Vista Grande Dining Complex (opened 2020)
  if (data && data.buildings) {
    for (const b of data.buildings) {
      if (!b.n || !/Vista Grande Dining Complex/i.test(b.n)) continue;
      const P = b.p, m = P.length / 2;
      let cx = 0, cz = 0;
      for (let i = 0; i < m; i++) { cx += P[i * 2]; cz += P[i * 2 + 1]; }
      cx /= m; cz /= m;
      markDisc(cx, cz, 56, 2);
      // gently blend the construction dirt pile inside the immediate building terrace (r < 34 m) toward the finished pad (~22.6 m)
      const ci = Math.round((cx + half) / step), cj = Math.round((cz + half) / step), cr = Math.ceil(40 / step);
      for (let j = Math.max(1, cj - cr); j <= Math.min(n - 2, cj + cr); j++) {
        for (let i = Math.max(1, ci - cr); i <= Math.min(n - 2, ci + cr); i++) {
          const d = Math.hypot((-half + i * step) - cx, (-half + j * step) - cz);
          if (d >= 40) continue;
          const k = j * n + i;
          const w = Math.pow(Math.max(0, 1 - d / 40), 1.6) * 0.72;
          if (coreArr[k] > 22.8) coreArr[k] = coreArr[k] * (1 - w) + 22.6 * w;
        }
      }
    }
  }

  const tmp = new Float32Array(coreArr.length);
  for (let pass = 0; pass < 4; pass++) {
    tmp.set(coreArr);
    for (let j = 1; j < n - 1; j++) {
      const r0 = (j - 1) * n, r1 = j * n, r2 = (j + 1) * n;
      for (let i = 1; i < n - 1; i++) {
        const k = r1 + i;
        const h = coreArr[k];
        const avg = (
          (coreArr[r1 + i - 1] + coreArr[r1 + i + 1] + coreArr[r0 + i] + coreArr[r2 + i]) * 4 +
          (coreArr[r0 + i - 1] + coreArr[r0 + i + 1] + coreArr[r2 + i - 1] + coreArr[r2 + i + 1])
        ) * 0.05;
        const diff = avg - h;
        const mk = mask[k];
        let alpha = 0;
        if (mk === 2) {
          alpha = 0.62;
        } else if (mk === 1) {
          // strong corridor smoothing on roads/sidewalks (removes 4 m diagonal sawtooth steps)
          alpha = pass < 3 ? 0.54 : 0.35;
        } else if (pass < 2 && Math.abs(diff) > 0.14) {
          // outside corridors: only damp sharp 1-cell LiDAR spikes, keeping natural hills intact
          alpha = 0.38 * Math.min(1, (Math.abs(diff) - 0.14) / 0.35);
        }
        if (alpha > 0) {
          const maxDelta = mk === 2 ? 2.4 : 0.95;
          const next = h + diff * alpha;
          const dOrig = next - orig[k];
          tmp[k] = Math.abs(dOrig) > maxDelta ? orig[k] + Math.sign(dOrig) * maxDelta : next;
        }
      }
    }
    coreArr.set(tmp);
  }
}

export class Heightfield {
  constructor(meta, coreArr, outerArr, farArr = null) {
    this.farArr = farArr;
    this.meta = meta;
    this.coreArr = coreArr;
    this.outerArr = outerArr;
  }

  _grid(g, arr, x, z) {
    const n = g.n;
    let fx = (x + g.half) / g.step, fz = (z + g.half) / g.step;
    fx = Math.min(Math.max(fx, 0), n - 1.001);
    fz = Math.min(Math.max(fz, 0), n - 1.001);
    const i = Math.floor(fx), j = Math.floor(fz);
    const tx = fx - i, tz = fz - j;
    const a = arr[j * n + i], b = arr[j * n + i + 1], c = arr[(j + 1) * n + i], d = arr[(j + 1) * n + i + 1];
    return (a * (1 - tx) + b * tx) * (1 - tz) + (c * (1 - tx) + d * tx) * tz;
  }

  at(x, z) {
    const c = this.meta.core;
    if (Math.abs(x) < c.half - c.step && Math.abs(z) < c.half - c.step) return this._grid(c, this.coreArr, x, z);
    const o = this.meta.outer;
    if (this.farArr && this.meta.far && (Math.abs(x) >= o.half - o.step || Math.abs(z) >= o.half - o.step)) return this._grid(this.meta.far, this.farArr, x, z);
    return this._grid(this.meta.outer, this.outerArr, x, z);
  }

  // height of the actual rendered core mesh (matches its triangulation exactly; falls back to bilinear outside)
  surface(x, z) {
    const g = this.meta.core, n = g.n;
    if (Math.abs(x) >= g.half - g.step || Math.abs(z) >= g.half - g.step) return this.at(x, z);
    const fx = (x + g.half) / g.step, fz = (z + g.half) / g.step;
    const i = Math.floor(fx), j = Math.floor(fz), tx = fx - i, tz = fz - j;
    const a = this.coreArr[j * n + i], b = this.coreArr[j * n + i + 1], c = this.coreArr[(j + 1) * n + i], d = this.coreArr[(j + 1) * n + i + 1];
    // triangles (a,c,b) and (b,c,d): diagonal b-c  (tx + tz = 1)
    if (tx + tz <= 1) return a + (b - a) * tx + (c - a) * tz;
    return d + (c - d) * (1 - tx) + (b - d) * (1 - tz);
  }

  normalAt(x, z, e = 4) {
    const hx = this.at(x + e, z) - this.at(x - e, z);
    const hz = this.at(x, z + e) - this.at(x, z - e);
    return new THREE.Vector3(-hx, 2 * e, -hz).normalize();
  }
}

function gridPositions(g, arr) {
  const n = g.n;
  const pos = new Float32Array(n * n * 3);
  const nor = new Float32Array(n * n * 3);
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const k = j * n + i;
      pos[k * 3] = -g.half + i * g.step;
      pos[k * 3 + 1] = arr[k];
      pos[k * 3 + 2] = -g.half + j * g.step;
      const hl = arr[j * n + Math.max(i - 1, 0)], hr = arr[j * n + Math.min(i + 1, n - 1)];
      const hu = arr[Math.max(j - 1, 0) * n + i], hd = arr[Math.min(j + 1, n - 1) * n + i];
      const nx = hl - hr, nz = hu - hd, ny = 2 * g.step;
      const l = Math.hypot(nx, ny, nz);
      nor[k * 3] = nx / l; nor[k * 3 + 1] = ny / l; nor[k * 3 + 2] = nz / l;
    }
  }
  return { pos, nor };
}

export function buildTerrainMeshes(hf, material) {
  const { core, outer } = hf.meta;
  const group = new THREE.Group();

  // ---- core mesh (with a skirt so the seam to the outer ring never shows sky)
  {
    const n = core.n;
    const { pos, nor } = gridPositions(core, hf.coreArr);
    const idx = [];
    for (let j = 0; j < n - 1; j++) {
      for (let i = 0; i < n - 1; i++) {
        const a = j * n + i, b = a + 1, c = a + n, d = c + 1;
        idx.push(a, c, b, b, c, d);
      }
    }
    // skirt
    const extraPos = [], extraNor = [];
    const base = n * n;
    let e = 0;
    const edge = [];
    for (let i = 0; i < n; i++) edge.push(i);                       // north edge (j=0)
    for (let j = 1; j < n; j++) edge.push(j * n + n - 1);           // east edge
    for (let i = n - 2; i >= 0; i--) edge.push((n - 1) * n + i);    // south edge
    for (let j = n - 2; j > 0; j--) edge.push(j * n);               // west edge
    for (const k of edge) {
      extraPos.push(pos[k * 3], pos[k * 3 + 1] - 8, pos[k * 3 + 2]);
      extraNor.push(nor[k * 3], nor[k * 3 + 1], nor[k * 3 + 2]);
    }
    for (let m = 0; m < edge.length; m++) {
      const m2 = (m + 1) % edge.length;
      const a = edge[m], b = edge[m2], c = base + m, d = base + m2;
      idx.push(a, b, c, b, d, c, a, c, b, b, c, d);
    }
    const P = new Float32Array(pos.length + extraPos.length); P.set(pos); P.set(extraPos, pos.length);
    const N = new Float32Array(nor.length + extraNor.length); N.set(nor); N.set(extraNor, nor.length);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(P, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(N, 3));
    g.setIndex(idx);
    g.computeBoundingSphere(); g.computeBoundingBox();
    const m = new THREE.Mesh(g, material);
    m.receiveShadow = true; m.name = 'terrain-core';
    group.add(m);
    e++;
  }

  // ---- outer ring (cells inside the core are skipped)
  {
    const n = outer.n;
    const { pos, nor } = gridPositions(outer, hf.outerArr);
    const idx = [];
    for (let j = 0; j < n - 1; j++) {
      for (let i = 0; i < n - 1; i++) {
        const cx = -outer.half + (i + 0.5) * outer.step, cz = -outer.half + (j + 0.5) * outer.step;
        if (Math.abs(cx) < core.half - 0.01 && Math.abs(cz) < core.half - 0.01) continue;
        const a = j * n + i, b = a + 1, c = a + n, d = c + 1;
        idx.push(a, c, b, b, c, d);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    g.setIndex(idx);
    g.computeBoundingSphere();
    const m = new THREE.Mesh(g, material);
    m.receiveShadow = true; m.name = 'terrain-outer';
    group.add(m);
  }
  // ---- far ring (cells fully inside the outer grid are skipped)
  if (hf.farArr && hf.meta.far) {
    const fg = hf.meta.far, n = fg.n;
    const { pos, nor } = gridPositions(fg, hf.farArr);
    const idx = [];
    for (let j = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) {
      const x0 = -fg.half + i * fg.step, z0 = -fg.half + j * fg.step, x1 = x0 + fg.step, z1 = z0 + fg.step;
      const inside = Math.max(Math.abs(x0), Math.abs(x1)) <= outer.half && Math.max(Math.abs(z0), Math.abs(z1)) <= outer.half;
      if (inside) continue;
      const a = j * n + i, b = a + 1, c = a + n, d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    g.setIndex(idx); g.computeBoundingSphere();
    const m = new THREE.Mesh(g, material); m.receiveShadow = false; m.name = 'terrain-far';
    group.add(m);
  }
  return group;
}
