import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const white = 0xfaf9ef, green = 0x00543d, gold = 0xffbd34;
const charcoal = 0x1b2226, silver = 0xa9b5b6, glass = 0x24465b;

// Join transverse profiles. Compute smooth normals before splitting the
// vertices at paint boundaries so the pinstripes follow the curved skin.
function loft(rings, paint) {
  const geometry = new THREE.BufferGeometry();
  const width = rings[0].length;
  const indices = [], colors = [];
  const color = new THREE.Color();
  for (let i = 0; i < rings.length - 1; i++) {
    for (let j = 0; j < width; j++) {
      const a = i * width + j, b = i * width + (j + 1) % width;
      indices.push(a, b, a + width, b, b + width, a + width);
      color.setHex(paint(i, j));
      for (let k = 0; k < 6; k++) colors.push(color.r, color.g, color.b);
    }
  }
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(rings.flat(2), 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const skin = geometry.toNonIndexed();
  skin.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  return skin;
}

function solid(geometry, tint) {
  const g = geometry.toNonIndexed();
  g.deleteAttribute('uv');
  const rgb = new THREE.Color(tint);
  const colors = new Float32Array(g.attributes.position.count * 3);
  for (let i = 0; i < colors.length; i += 3) rgb.toArray(colors, i);
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return g;
}

function pod(x, y, z, rx, ry, rz, tint) {
  return solid(new THREE.SphereGeometry(1, 16, 10).scale(rx, ry, rz).translate(x, y, z), tint);
}

function strut(start, end, radius, tint) {
  const a = new THREE.Vector3(...start), b = new THREE.Vector3(...end);
  const axis = b.clone().sub(a);
  const length = axis.length();
  const rotation = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), axis.normalize());
  const center = a.lerp(b, 0.5);
  return solid(new THREE.CylinderGeometry(radius, radius, length, 8)
    .applyQuaternion(rotation).translate(center.x, center.y, center.z), tint);
}

// Each spanwise station gives distance from the root, rise, leading and
// trailing edge positions, thickness and paint for the following panel.
function airfoil(stations, side, vertical = false) {
  const profile = [[0, 0], [0.04, 0.32], [0.24, 0.59], [0.5, 0.5], [1, 0.04],
    [1, -0.04], [0.5, -0.31], [0.24, -0.41], [0.04, -0.26]];
  const rings = stations.map(([span, rise, lead, trail, thickness]) =>
    profile.map(([u, v]) => {
      const y = rise + thickness * v;
      const z = lead + u * (trail - lead);
      return vertical ? [-y, span, z] : [side * span, y, z];
    }));
  const skin = loft(rings, (i) => stations[i][5]);
  const caps = [0, rings.length - 1].map((index) => {
    const cap = new THREE.BufferGeometry();
    cap.setAttribute('position', new THREE.Float32BufferAttribute(rings[index].flat(), 3));
    const triangles = [];
    for (let i = 1; i < profile.length - 1; i++) triangles.push(0, i, i + 1);
    cap.setIndex(triangles);
    cap.computeVertexNormals();
    return solid(cap, stations[index === 0 ? 0 : index - 1][5]);
  });
  return mergeGeometries([skin, ...caps]);
}

export function createAirplane() {
  const group = new THREE.Group();
  group.name = 'High-wing trainer';
  const enamel = new THREE.MeshStandardMaterial({
    vertexColors: true, roughness: 0.42, metalness: 0.08, side: THREE.DoubleSide,
  });
  function attach(name, parts, x = 0, y = 0, z = 0) {
    const mesh = new THREE.Mesh(mergeGeometries(parts), enamel);
    mesh.name = name;
    mesh.position.set(x, y, z);
    mesh.receiveShadow = true;
    group.add(mesh);
    return mesh;
  }

  // Longitudinal stations from cowling to tailcone: z, half-width, keel, crown.
  const body = [
    [-2.53, 0.01, -0.06, -0.04], [-2.49, 0.38, -0.36, 0.26],
    [-2.23, 0.48, -0.46, 0.36], [-1.46, 0.54, -0.53, 0.4],
    [-0.86, 0.62, -0.55, 0.93], [-0.04, 0.63, -0.54, 0.96],
    [0.78, 0.58, -0.48, 0.88], [1.46, 0.48, -0.34, 0.52],
    [2.6, 0.31, -0.12, 0.42], [4.18, 0.13, 0.12, 0.39], [4.42, 0.01, 0.25, 0.27],
  ];
  const rings = body.map(([z, radius, bottom, top]) =>
    Array.from({ length: 40 }, (_, i) => {
      const angle = i * Math.PI / 20;
      return [radius * Math.sin(angle), (bottom + top + (top - bottom) * Math.cos(angle)) / 2, z];
    }));
  const parts = [loft(rings, (i, j) => {
    const band = Math.min(j, 39 - j);
    if (i >= 3 && i <= 6 && band < 9) return glass;
    if (band === 10) return gold;
    return band >= 12 && band <= 15 ? green : white;
  })];
  // Window frames wrap over the crown of the cabin.
  for (const i of [4, 5, 6]) {
    for (let j = -9; j < 9; j++) {
      parts.push(strut(rings[i][(40 + j) % 40], rings[i][(41 + j) % 40], 0.026, white));
    }
  }
  parts.push(strut(rings[3][0], rings[4][0], 0.022, white));
  const ailerons = [], elevators = [];
  for (const side of [-1, 1]) {
    parts.push(airfoil([
      [0, 0.84, -1.22, 0.52, 0.21, white], [2.6, 0.92, -1.2, 0.52, 0.19, white],
      [2.61, 0.92, -1.2, 0.21, 0.19, white], [4.18, 0.98, -1.06, 0.21, 0.15, gold],
      [4.32, 0.985, -1.04, 0.21, 0.15, white], [4.41, 0.99, -1.03, 0.21, 0.15, green],
      [4.86, 1, -0.96, 0.21, 0.13, green], [5, 1.01, -0.8, 0.12, 0.01],
    ], side));
    ailerons.push(attach('Aileron', [airfoil([
      [2.62, 0, 0, 0.3, 0.09, white], [4.18, 0.06, 0, 0.24, 0.07, gold],
      [4.32, 0.065, 0, 0.23, 0.07, white], [4.41, 0.07, 0, 0.22, 0.07, green],
      [4.86, 0.08, 0, 0.17, 0.05],
    ], side)], 0, 0.92, 0.22));
    parts.push(strut([side * 0.42, -0.32, -0.55], [side * 3.31, 0.95, -0.66], 0.046, white));
    parts.push(pod(side * 4.94, 1.01, -0.42, 0.06, 0.057, 0.14, side < 0 ? 0xff2316 : 0x00ff68));
    parts.push(airfoil([
      [0, 0.28, 3.02, 4.02, 0.13, white], [1.33, 0.28, 3.32, 4.02, 0.11, gold],
      [1.43, 0.28, 3.34, 4.02, 0.1, green], [1.74, 0.28, 3.51, 4.02, 0.02],
    ], side));
    elevators.push(attach('Elevator', [airfoil([
      [0.14, 0, 0, 0.39, 0.08, green], [1.72, 0, 0, 0.23, 0.04],
    ], side)], 0, 0.28, 4.03));
    parts.push(strut([side * 0.37, -0.29, 0.1], [side * 1.05, -1.03, 0.32], 0.055, silver));
    parts.push(pod(side * 0.23, -0.03, -2.49, 0.13, 0.086, 0.035, charcoal));
  }

  parts.push(airfoil([
    [0.29, 0, 2.72, 4.14, 0.19, green], [1.26, 0, 3.47, 4.14, 0.12, gold],
    [1.38, 0, 3.55, 4.14, 0.11, white], [1.67, 0, 3.78, 4.14, 0.09, green],
    [1.73, 0, 3.86, 4.14, 0.02],
  ], 1, true));
  const rudder = attach('Rudder', [airfoil([
    [0.39, 0, 0, 0.43, 0.11, green], [1.26, 0, 0, 0.31, 0.09, gold],
    [1.38, 0, 0, 0.29, 0.08, white], [1.67, 0, 0, 0.25, 0.06, green],
    [1.73, 0, 0, 0.2, 0.02],
  ], 1, true)], 0, 0, 4.15);
  parts.push(strut([0, -0.3, -1.93], [0, -1.03, -1.85], 0.05, silver));
  for (const x of [-1.05, 0, 1.05]) {
    const z = x === 0 ? -1.85 : 0.32;
    parts.push(solid(new THREE.TorusGeometry(0.155, 0.069, 8, 20)
      .rotateY(Math.PI / 2).translate(x, -1.03, z), charcoal));
    parts.push(pod(x, -1.03, z, 0.085, 0.115, 0.115, silver));
    parts.push(pod(x, -0.96, z + 0.025, 0.129, 0.151, 0.33, green));
  }
  parts.push(pod(0, -0.05, -2.66, 0.19, 0.19, 0.29, green));
  attach('Airframe', parts);
  const propeller = attach('Propeller', [
    pod(0, 0, 0, 0.074, 0.97, 0.029, charcoal),
    ...[-0.89, 0.89].map((y) => pod(0, y, 0, 0.045, 0.083, 0.032, gold)),
  ], 0, -0.05, -2.66);

  function update(dt, throttle, bank, pitch) {
    propeller.rotation.z = (propeller.rotation.z + dt * (65 + 200 * throttle)) % (2 * Math.PI);
    // Positive bank raises the starboard aileron. Positive pitch raises both elevators.
    const roll = THREE.MathUtils.clamp(bank * 0.45, -0.36, 0.36);
    ailerons[0].rotation.x = roll;
    ailerons[1].rotation.x = -roll;
    for (const elevator of elevators) elevator.rotation.x = THREE.MathUtils.clamp(-pitch, -0.4, 0.4);
    rudder.rotation.y = roll * 0.65;
  }
  return { group, update };
}
