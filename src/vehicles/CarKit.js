import * as THREE from 'three';
import { MeshBuilder } from '../world/HouseKit.js';

/**
 * CarKit: original traffic vehicles for the open world (generic designs, no brand marks, no logos).
 * Bodies are LOFTED from a side profile (hood, windshield, roof, rear window, trunk) and a plan taper, so they are
 * smooth shells with real proportions (length / width / height / wheelbase in metres), not stacked boxes.
 * One vertex-coloured geometry per vehicle+paint (paint = the 'paint' colour baked in), drawn as InstancedMesh.
 * Local frame: +Z forward, +Y up, +X = vehicle's LEFT, origin = centre of the body on the ground.
 *   buildCar(type, {paint, lod}) -> BufferGeometry        CAR_TYPES[type] = {name, L, W, H, wheelbase, kind}
 */
const c3 = (h) => new THREE.Color(h);
const GLASS = 0x2b3b49, UNDER = 0x121314, TRIM = 0x1b1c1e, CHROME = 0xbfc3c8, LAMP = 0xe8e4d2, TAIL = 0xa81616, AMBER = 0xd98a1a, RUBBER = 0x141414;
export const PART_COLORS = { GLASS, TAIL, LAMP };
export const PAINTS = { white: 0xe6e8ea, silver: 0xa4a9af, black: 0x15161a, red: 0xa3141c, blue: 0x1c3f86, green: 0x1d5a3a, grey: 0x5a5f66, beige: 0xc9b896, maroon: 0x5a1520, yellow: 0xe0b01a };

export const CAR_TYPES = {
  hatch:    { name: 'Small hatchback',        kind: 'car', L: 3.45, W: 1.475, H: 1.47, wheelbase: 2.36 },
  sedan:    { name: 'Compact sedan',          kind: 'car', L: 4.50, W: 1.78,  H: 1.46, wheelbase: 2.70 },
  suv:      { name: 'Mid-size SUV',           kind: 'car', L: 4.80, W: 1.86,  H: 1.84, wheelbase: 2.75 },
  pickup:   { name: 'Double-cab pickup',      kind: 'car', L: 5.30, W: 1.86,  H: 1.80, wheelbase: 3.10 },
  van:      { name: 'Passenger van (hiace-type)', kind: 'car', L: 5.30, W: 1.88, H: 2.28, wheelbase: 3.11 },
  rickshaw: { name: 'Auto-rickshaw',          kind: 'three', L: 2.70, W: 1.30, H: 1.72, wheelbase: 1.95 },
  bike70:   { name: '70cc motorbike',         kind: 'bike', L: 1.90, W: 0.70, H: 1.05, wheelbase: 1.24 },
  truck:    { name: 'Cargo truck (decorated)', kind: 'truck', L: 7.4, W: 2.45, H: 3.3, wheelbase: 4.2 },
  tractor:  { name: 'Farm tractor + trolley', kind: 'tractor', L: 3.6, W: 1.9, H: 2.5, wheelbase: 2.2 },
};

// shape parameters of the lofted cars
const SPEC = {
  hatch:  { L: 3.45, W: 1.475, H: 1.47, g: 0.17, belt: 0.93, hoodH: 0.84, hl: 0.78, ws: 0.62, rw: 0.34, tl: 0, cab: 0.86, ovF: 0.62, ovR: 0.5, R: 0.285, wt: 0.155, bp: [-0.16, -0.06], doors: [0.12, -0.2] },
  sedan:  { L: 4.50, W: 1.78, H: 1.46, g: 0.15, belt: 0.93, hoodH: 0.86, hl: 1.12, ws: 0.92, rw: 0.80, tl: 0.80, trunkH: 0.97, cab: 0.84, ovF: 0.9, ovR: 0.9, R: 0.32, wt: 0.205, bp: [-0.12, -0.02], doors: [0.46, -0.45] },
  suv:    { L: 4.80, W: 1.86, H: 1.84, g: 0.22, belt: 1.15, hoodH: 1.10, hl: 1.0, ws: 0.88, rw: 0.36, tl: 0, cab: 0.9, ovF: 0.95, ovR: 1.0, R: 0.38, wt: 0.245, rocker: true, bp: [-0.2, -0.08], doors: [0.5, -0.45] },
  pickup: { L: 5.30, W: 1.86, H: 1.80, g: 0.23, belt: 1.15, hoodH: 1.10, hl: 1.2, ws: 0.9, rw: 0.18, roofL: 1.0, bed: true, cab: 0.9, ovF: 0.95, ovR: 1.25, R: 0.385, wt: 0.25, rocker: true, bp: [-0.12, 0.0], doors: [0.5, -0.5] },
  van:    { L: 5.30, W: 1.88, H: 2.28, g: 0.20, belt: 1.05, hoodH: 1.0, hl: 0.9, ws: 1.1, rw: 0.28, tl: 0, cab: 0.95, ovF: 0.95, ovR: 1.2, R: 0.34, wt: 0.215, bp: [-0.1, 0.0], doors: [0.4, -0.9], vanWin: true },
};

function keysOf(p) {
  const zf = p.L / 2, zr = -p.L / 2, hw = p.W / 2, g = p.g, zc = zf - p.hl, zrf = zc - p.ws;
  let zt, zrr;
  if (p.bed) { zrr = zrf - p.roofL; zt = zrr - p.rw; }
  else if (p.tl > 0) { zt = zr + p.tl; zrr = zt + p.rw; }
  else { zt = zr + 0.07; zrr = zt + p.rw; }
  p.zf = zf; p.zr = zr; p.zc = zc; p.zrf = zrf; p.zrr = zrr; p.zt = zt;
  const k = [];
  k.push([zf, g + 0.16, p.hoodH - 0.16, p.hoodH - 0.14, hw * 0.82, hw * 0.78]);
  k.push([zf - 0.07, g + 0.10, p.hoodH - 0.07, p.hoodH - 0.05, hw * 0.93, hw * 0.88]);
  k.push([zf - 0.3, g + 0.03, p.hoodH - 0.02, p.hoodH, hw * 0.985, hw * 0.93]);
  k.push([zc + 0.05, g, p.hoodH, p.hoodH + 0.02, hw, hw * 0.94]);
  k.push([zc, g, p.hoodH + 0.02, p.hoodH + 0.04, hw, hw * p.cab]);
  k.push([zrf, g, p.belt, p.H - 0.01, hw, hw * p.cab * 0.97]);
  k.push([zrr, g, p.belt, p.H - 0.01, hw, hw * p.cab * 0.97]);
  if (p.bed) {
    const bf = p.belt - 0.30;
    k.push([zt, g, bf + 0.02, bf + 0.06, hw, hw * 0.98]);
    k.push([zt - 0.1, g, bf, bf + 0.02, hw, hw]);
    k.push([zr + 0.1, g + 0.05, bf, bf + 0.02, hw, hw]);
    k.push([zr, g + 0.2, bf - 0.05, bf - 0.03, hw * 0.95, hw * 0.93]);
  } else if (p.tl > 0) {
    k.push([zt, g, p.belt, p.trunkH + 0.02, hw, hw * 0.93]);
    k.push([zt - 0.18, g, p.belt, p.trunkH, hw, hw * 0.9]);
    k.push([zr + 0.2, g + 0.02, p.belt - 0.05, p.trunkH - 0.03, hw * 0.99, hw * 0.88]);
    k.push([zr + 0.05, g + 0.12, p.trunkH - 0.1, p.trunkH - 0.08, hw * 0.93, hw * 0.82]);
    k.push([zr, g + 0.20, p.trunkH - 0.14, p.trunkH - 0.12, hw * 0.86, hw * 0.78]);
  } else {
    k.push([zt, g + 0.04, p.belt - 0.02, p.belt + 0.02, hw, hw * 0.92]);
    k.push([zr + 0.03, g + 0.16, p.belt - 0.06, p.belt - 0.04, hw * 0.97, hw * 0.88]);
    k.push([zr, g + 0.24, p.belt - 0.10, p.belt - 0.08, hw * 0.92, hw * 0.84]);
  }
  k.sort((a, b) => b[0] - a[0]);          // front -> rear
  return k;
}

function dense(keys, n) {
  const zs = keys.map((q) => q[0]), out = [];
  for (let i = 0; i < n; i++) {
    const z = zs[0] + (zs[zs.length - 1] - zs[0]) * (i / (n - 1));
    let j = 0; while (j < zs.length - 2 && z < zs[j + 1]) j++;
    const t = (z - zs[j]) / (zs[j + 1] - zs[j] || 1), a = keys[j], b = keys[j + 1];
    out.push([z, ...[1, 2, 3, 4, 5].map((m) => a[m] + (b[m] - a[m]) * t)]);
  }
  for (let pass = 0; pass < 2; pass++) for (let i = 1; i < n - 1; i++) for (let m = 1; m <= 5; m++) out[i][m] = out[i][m] * 0.5 + (out[i - 1][m] + out[i + 1][m]) * 0.25;
  return out;
}

const ring = (s) => {
  const [, yb, yBelt, yt, hw, hwc] = s, yl = yb + 0.38 * (yBelt - yb);
  return [[-hw * 0.9, yb], [hw * 0.9, yb], [hw, yl], [hw, yBelt - 0.04], [hwc, yBelt + 0.02], [hwc * 0.84, yt - 0.05], [hwc * 0.42, yt], [-hwc * 0.42, yt], [-hwc * 0.84, yt - 0.05], [-hwc, yBelt + 0.02], [-hw, yBelt - 0.04], [-hw, yl]];
};

function loft(b, S, colorOf, capCol) {
  const K = 12, n = S.length, R = S.map((s) => ring(s));
  const v = (i, k) => [R[i][k][0], R[i][k][1], S[i][0]];
  const sub = (p, q) => [p[0] - q[0], p[1] - q[1], p[2] - q[2]], cr = (a, c) => [a[1] * c[2] - a[2] * c[1], a[2] * c[0] - a[0] * c[2], a[0] * c[1] - a[1] * c[0]];
  const nz = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
  for (let k = 0; k < K; k++) {
    const k1 = (k + 1) % K, fN = [];
    for (let i = 0; i < n - 1; i++) {
      // stations run front(+z) -> rear(-z): flip the winding so that normals point outward
      const A = v(i, k), B = v(i, k1), C = v(i + 1, k1);
      let f = cr(sub(B, A), sub(C, A)); if (Math.hypot(...f) < 1e-9) f = cr(sub(C, A), sub(v(i + 1, k), A));
      fN.push(nz([-f[0], -f[1], -f[2]]));
    }
    for (let i = 0; i < n - 1; i++) {
      const nA = i > 0 ? nz([fN[i - 1][0] + fN[i][0], fN[i - 1][1] + fN[i][1], fN[i - 1][2] + fN[i][2]]) : fN[i];
      const nB = i < n - 2 ? nz([fN[i][0] + fN[i + 1][0], fN[i][1] + fN[i + 1][1], fN[i][2] + fN[i + 1][2]]) : fN[i];
      const col = colorOf(i, k), A = v(i, k), B = v(i, k1), C = v(i + 1, k1), D = v(i + 1, k);
      for (const [p, nn] of [[A, nA], [C, nB], [B, nA], [A, nA], [D, nB], [C, nB]]) { b.P.push(...p); b.N.push(...nn); b.C.push(col.r, col.g, col.b); }
    }
  }
  // end caps
  for (const [i, sgn] of [[0, 1], [n - 1, -1]]) {
    const cx = 0, cy = R[i].reduce((a, q) => a + q[1], 0) / K, z = S[i][0], col = c3(capCol ?? 0x0d0e10);
    for (let k = 0; k < K; k++) {
      const a = R[i][k], c = R[i][(k + 1) % K], tri = sgn > 0 ? [[cx, cy], [c[0], c[1]], [a[0], a[1]]] : [[cx, cy], [c[0], c[1]], [a[0], a[1]]];
      for (const p of tri) { b.P.push(p[0], p[1], z); b.N.push(0, 0, sgn); b.C.push(col.r, col.g, col.b); }
    }
  }
}

function rod(b, p0, p1, r, hex, seg = 6) {
  const a = new THREE.Vector3(...p0), c = new THREE.Vector3(...p1), d = c.clone().sub(a), len = d.length(), mid = a.clone().add(c).multiplyScalar(0.5);
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
  b.geo(new THREE.CylinderGeometry(r, r, len, b.lo ? 4 : seg), new THREE.Matrix4().compose(mid, q, new THREE.Vector3(1, 1, 1)), hex);
}

/** wheel with rubber tyre, 5-spoke rim, brake disc; axis along x; side = +1 (left, +x) or -1 */
let WSINK = null, FSINK = null;   // rig mode: wheels (and the bike front end) are collected instead of merged into the body
function wheel(b, x, y, z, R, wid, side, o = {}) {
  if (WSINK && !b.isPart) { WSINK.push({ x, y, z, R, wid, side, o }); return; }
  const rim = o.rim ?? 0xb8bcc2, seg = b.lo ? 10 : 20;
  const prof = [[R * 0.66, -wid / 2], [R * 0.9, -wid / 2], [R * 0.985, -wid * 0.36], [R, -wid * 0.18], [R, wid * 0.18], [R * 0.985, wid * 0.36], [R * 0.9, wid / 2], [R * 0.66, wid / 2]].map((p) => new THREE.Vector2(p[0], p[1]));
  const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, -Math.PI / 2)), new THREE.Vector3(1, 1, 1));
  b.geo(new THREE.LatheGeometry(prof, seg), m, 0x232326, { j: 0.2 });
  const xo = x + side * wid * 0.32;
  b.geo(new THREE.CylinderGeometry(R * 0.7, R * 0.7, wid * 0.5, seg), new THREE.Matrix4().compose(new THREE.Vector3(xo, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, Math.PI / 2)), new THREE.Vector3(1, 1, 1)), 0x9da2a8);
  if (!b.lo) {
    for (let s = 0; s < 5; s++) { const a = (s / 5) * Math.PI * 2 + 0.3; b.boxR(xo + side * wid * 0.25, y + Math.cos(a + 0.55) * R * 0.38, z + Math.sin(a + 0.55) * R * 0.38, 0.02, R * 0.26, R * 0.2, 0, 0, a + 0.55, 0x2b2d31); }
    b.geo(new THREE.CylinderGeometry(R * 0.67, R * 0.67, 0.02, seg, 1, true), new THREE.Matrix4().compose(new THREE.Vector3(xo + side * wid * 0.25, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, Math.PI / 2)), new THREE.Vector3(1, 1, 1)), rim);
    b.geo(new THREE.CylinderGeometry(R * 0.5, R * 0.5, 0.025, seg), new THREE.Matrix4().compose(new THREE.Vector3(x - side * wid * 0.05, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, Math.PI / 2)), new THREE.Vector3(1, 1, 1)), 0x55585c);
  }
  b.geo(new THREE.CylinderGeometry(R * 0.14, R * 0.14, 0.05, 8), new THREE.Matrix4().compose(new THREE.Vector3(xo + side * wid * 0.26, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, Math.PI / 2)), new THREE.Vector3(1, 1, 1)), CHROME);
}

function buildLofted(type, paint, lod) {
  const p = { ...SPEC[type] }, b = new MeshBuilder(type.length * 31 + 5, lod), P = c3(paint), keys = keysOf(p), S = dense(keys, lod ? 22 : 40), hw = p.W / 2;
  const zs = (q, i) => q[i][0];
  const inR = (z, r) => z <= r[0] && z >= r[1];
  const windF = [p.zc + 0.02, p.zrf - 0.02], windR = [p.zrr + 0.02, p.zt - 0.02];
  const colorOf = (i, k) => {
    const z = (S[i][0] + S[i + 1][0]) / 2, cab = (S[i][3] - S[i][2] + S[i + 1][3] - S[i + 1][2]) / 2;
    const wF = inR(z, windF), wR = !p.bed || true ? inR(z, windR) : false;
    if (k === 0) return c3(UNDER);
    if (k === 1 || k === 11) return p.rocker ? c3(TRIM) : P;
    if (k === 4 || k === 8) {
      if (cab < 0.2 || wF || wR) return P;
      if (p.bp && inR(z, [p.zrf + p.bp[0] + 0.0, p.zrf + p.bp[1] - 0.0]) ) return P;
      const zb = p.zc - p.ws * 0.0 + (p.bp ? 0 : 0);
      return c3(GLASS);
    }
    if (k >= 5 && k <= 7) { if ((wF || wR) && cab > 0.15 && S[i][3] > p.belt + 0.1) return c3(GLASS); return P; }
    return P;
  };
  loft(b, S, colorOf, paint);
  const zf = p.zf, zr = p.zr, g = p.g;
  // B-pillar + door seams + handles
  const seamZ = [p.zc - 0.55, p.zrf + (p.bp ? p.bp[0] : -0.1) * 0 + 0.0 - 0.0];
  const dz = [p.zc - 0.42, (p.zc + p.zrr) / 2 - 0.15, p.zrr + 0.12].map((z, i) => z);
  const cabTop = p.belt + 0.02;
  for (const sd of [1, -1]) {
    for (const z of [p.zc - 0.5, (p.zc + p.zrr) / 2 - 0.2, p.zrr + (type === 'van' ? 0.0 : 0.2)]) b.box(sd * (hw + 0.002) - 0.004, g + 0.28, z, sd * (hw + 0.002) + 0.004, p.belt + 0.02, z + 0.012, 0x0d0e10);
    for (const z of [p.zc - 0.85, (p.zc + p.zrr) / 2 - 0.5]) b.box(sd * (hw + 0.01) - 0.012, p.belt - 0.16, z, sd * (hw + 0.01) + 0.012, p.belt - 0.12, z - 0.13, CHROME);
    // mirror
    b.box(sd * (hw - 0.02) - 0.01, p.belt + 0.04, p.zc - 0.1, sd * (hw + 0.1) + 0.01, p.belt + 0.07, p.zc - 0.05, TRIM);
    b.box(sd * (hw + 0.07) - 0.025, p.belt + 0.03, p.zc - 0.2, sd * (hw + 0.14) + 0.025, p.belt + 0.15, p.zc - 0.03, P);
  }
  // front: grille, headlights, bumper, plate; rear: tail lights, plate
  const gy0 = g + 0.26, gy1 = p.hoodH - 0.17;
  b.box(-hw * 0.36, gy0, zf - 0.04, hw * 0.36, gy1, zf + 0.012, 0x0b0c0e);
  if (!b.lo) for (let y = gy0 + 0.04; y < gy1 - 0.02; y += 0.055) b.box(-hw * 0.34, y, zf - 0.045, hw * 0.34, y + 0.012, zf + 0.016, 0x3a3c40);
  for (const sd of [1, -1]) {
    b.box(sd * hw * 0.42, p.hoodH - 0.3, zf - 0.1, sd * hw * 0.88, p.hoodH - 0.12, zf - 0.005, LAMP);
    b.box(sd * hw * 0.5, p.hoodH - 0.27, zf - 0.11, sd * hw * 0.8, p.hoodH - 0.18, zf + 0.0, 0xcdd2d6);
    b.box(sd * hw * 0.7, g + 0.2, zf - 0.08, sd * hw * 0.92, g + 0.27, zf + 0.0, AMBER);                // fog / indicator
    const ty = type === 'sedan' ? p.trunkH - 0.3 : p.belt - 0.28;
    b.box(sd * hw * 0.58, ty, zr - 0.005, sd * hw * 0.93, ty + (type === 'van' ? 0.45 : 0.2), zr + 0.07, TAIL);
    b.box(sd * hw * 0.62, g + 0.3, zr - 0.01, sd * hw * 0.74, g + 0.35, zr + 0.05, AMBER);
  }
  b.box(-hw * 0.9, g + 0.12, zf - 0.05, hw * 0.9, g + 0.27, zf + 0.0, TRIM);                      // front lower grille / valance
  b.box(-0.26, g + 0.3, zf - 0.02, 0.26, g + 0.41, zf + 0.012, 0xeceff1); b.box(-0.26, g + 0.3, zr - 0.012, 0.26, g + 0.41, zr + 0.02, 0xeceff1);   // plates
  b.box(-hw * 0.88, g + 0.13, zr - 0.01, hw * 0.88, g + 0.25, zr + 0.06, TRIM);                    // rear bumper strip
  // wheels
  const zF = zf - p.ovF, zR = zr + p.ovR, wx = hw - 0.1;
  for (const sd of [1, -1]) for (const z of [zF, zR]) {
    wheel(b, sd * wx, p.R, z, p.R, p.wt, sd);
    b.geo(new THREE.CylinderGeometry(p.R * 1.22, p.R * 1.22, 0.02, b.lo ? 10 : 20), new THREE.Matrix4().compose(new THREE.Vector3(sd * (hw + 0.003), p.R + 0.02, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, Math.PI / 2)), new THREE.Vector3(1, 1, 1)), 0x0b0b0c);
  }
  // type specific parts
  if (type === 'suv' || type === 'pickup' || type === 'van') b.box(-hw * 0.95, g + 0.08, zf - 0.1, hw * 0.95, g + 0.3, zf + 0.0, P);
  if (type === 'suv') {
    for (const sd of [1, -1]) { b.box(sd * (hw * 0.5) - 0.025, p.H, p.zrf - 0.1, sd * (hw * 0.5) + 0.025, p.H + 0.06, p.zrr + 0.15, 0x2a2c30); }    // roof rails
    b.box(-0.07, p.H, p.zrr + 0.3, 0.07, p.H + 0.14, zr + 0.5, TRIM);
    b.geo(new THREE.CylinderGeometry(0.28, 0.28, 0.1, 14), new THREE.Matrix4().compose(new THREE.Vector3(0, p.belt - 0.28, zr - 0.06), new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2, 0, 0)), new THREE.Vector3(1, 1, 1)), 0x17181a);   // spare wheel on tailgate
  }
  if (type === 'pickup') {
    const bf = p.belt - 0.30, zt = p.zt - 0.1;
    for (const sd of [1, -1]) { b.box(sd * (hw - 0.06), bf, zr, sd * hw, p.belt - 0.02, zt, P); b.box(sd * (hw - 0.075), p.belt - 0.04, zr, sd * (hw + 0.01), p.belt + 0.02, zt, 0x2a2c30); }
    b.box(-hw, bf, zr, hw, p.belt - 0.02, zr + 0.06, P); b.box(-hw, bf, zt - 0.06, hw, p.belt + 0.2, zt, P);
    b.box(-hw + 0.06, bf - 0.02, zr + 0.06, hw - 0.06, bf + 0.03, zt - 0.06, 0x232426);
    for (const sd of [1, -1]) b.box(sd * (hw * 0.55) - 0.02, p.H, p.zrr - 0.05, sd * (hw * 0.55) + 0.02, p.H + 0.05, p.zrf + 0.1, 0x2a2c30);
    rod(b, [-hw + 0.12, bf, zt - 0.1], [-hw + 0.12, p.belt + 0.55, zt - 0.1], 0.03, CHROME); rod(b, [hw - 0.12, bf, zt - 0.1], [hw - 0.12, p.belt + 0.55, zt - 0.1], 0.03, CHROME); rod(b, [-hw + 0.12, p.belt + 0.55, zt - 0.1], [hw - 0.12, p.belt + 0.55, zt - 0.1], 0.03, CHROME);   // roll bar
  }
  if (type === 'van') {
    for (const sd of [1, -1]) b.box(sd * (hw + 0.003) - 0.012, g + 0.25, p.zc - 1.5, sd * (hw + 0.003) + 0.012, p.belt + 1.0, p.zc - 1.5 + 0.02, 0x0d0e10);
    b.box(-hw * 0.2, p.H, p.zc - 1.5, hw * 0.2, p.H + 0.12, p.zc - 2.4, 0xdfe2e4);   // roof vent
  }
  if (type === 'sedan' || type === 'hatch') b.box(-0.015, p.H - 0.002, p.zrr + 0.15, 0.015, p.H + 0.12, p.zrr + 0.17, TRIM);   // small antenna
  return b.build();
}

function buildRickshaw(paint, lod) {
  const b = new MeshBuilder(77, lod), P = c3(paint), L = 2.7, hw = 0.64;
  const keys = [[1.35, 0.4, 0.86, 0.9, 0.34, 0.3], [1.2, 0.3, 0.88, 1.0, 0.5, 0.4], [0.85, 0.28, 0.9, 1.5, 0.6, 0.5], [0.62, 0.28, 0.9, 1.73, 0.62, 0.55], [-0.9, 0.3, 0.9, 1.73, 0.64, 0.57], [-1.1, 0.3, 0.9, 1.55, 0.62, 0.52], [-1.18, 0.32, 0.86, 0.9, 0.6, 0.5], [-1.2, 0.34, 0.86, 0.88, 0.58, 0.48]];
  const S = dense(keys, lod ? 16 : 28);
  loft(b, S, (i, k) => { const z = (S[i][0] + S[i + 1][0]) / 2, h = S[i][3];
    if (k === 0) return c3(UNDER);
    if (k >= 4 && k <= 8) { if (z > 0.62 && h > 1.0) return c3(GLASS); return z > 0.62 ? P : c3(0x1a1a1c); }          // open sides: dark canvas curtains, windshield glass
    if (k >= 5 && k <= 7) return c3(0x1a1a1c);
    return P; }, paint);
  // roof canvas (dark) is segs 5..7 above -> already dark; floor, seats
  b.box(-0.5, 0.32, -1.05, 0.5, 0.52, -0.1, 0x3b2a22); b.box(-0.5, 0.52, -1.05, 0.5, 0.95, -0.9, 0x3b2a22);   // rear bench
  b.box(-0.2, 0.3, 0.1, 0.2, 0.5, 0.6, 0x2a2a2a);                                                           // driver seat
  // handlebar + front fork + wheel
  rod(b, [0, 0.25, 1.2], [0, 0.95, 1.0], 0.03, 0x666a70); b.box(-0.42, 0.88, 0.62, 0.42, 0.93, 0.7, 0x222326);
  wheel(b, 0, 0.26, 1.15, 0.26, 0.11, 1);
  b.box(-0.2, 0.16, 1.0, 0.2, 0.34, 1.32, P);                                    // front mudguard
  for (const sd of [1, -1]) { wheel(b, sd * 0.57, 0.26, -0.7, 0.26, 0.12, sd); b.box(sd * 0.57 - 0.07, 0.3, -0.95, sd * 0.57 + 0.07, 0.5, -0.45, P); }
  for (const sd of [1, -1]) b.box(sd * 0.2 - 0.07, 0.62, 1.3, sd * 0.2 + 0.07, 0.75, 1.36, LAMP);
  b.box(-0.45, 0.4, -1.22, 0.45, 0.56, -1.17, TAIL); b.box(-0.18, 0.28, -1.22, 0.18, 0.38, -1.19, 0xeceff1);
  b.box(-0.6, 1.73, 0.62, 0.6, 1.78, 0.8, 0x1a1a1c);                             // sun visor
  b.cyl(0.4, 0.2, -1.0, 0.04, 0.04, 0.2, 0x5a5d62, 6);                             // exhaust
  return b.build();
}

function buildBike(paint, lod) {
  const b = new MeshBuilder(91, lod), P = c3(paint), R = 0.3, zF = 0.62, zR = -0.62;
  const mainB = b;
  const wheel1 = (z, b = mainB) => { if (WSINK && b === mainB) { WSINK.push({ bike: true, x: 0, y: R, z, R, wid: 0.09, side: 1, draw: (bd) => wheel1(0, bd) }); return; } const prof = [[R * 0.7, -0.045], [R * 0.95, -0.045], [R, 0], [R * 0.95, 0.045], [R * 0.7, 0.045]].map((q) => new THREE.Vector2(q[0], q[1])); b.geo(new THREE.LatheGeometry(prof, lod ? 10 : 20), new THREE.Matrix4().compose(new THREE.Vector3(0, R, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, -Math.PI / 2)), new THREE.Vector3(1, 1, 1)), RUBBER); b.geo(new THREE.CylinderGeometry(R * 0.72, R * 0.72, 0.03, lod ? 10 : 18), new THREE.Matrix4().compose(new THREE.Vector3(0, R, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, Math.PI / 2)), new THREE.Vector3(1, 1, 1)), 0xb6babf); if (!lod) for (let s = 0; s < 12; s++) { const a = s * Math.PI / 6; rod(b, [0, R, z], [0, R + Math.cos(a) * R * 0.7, z + Math.sin(a) * R * 0.7], 0.005, 0x9a9da2, 3); } };
  wheel1(zF); wheel1(zR);
  const fb = FSINK ? (FSINK.b = new MeshBuilder(92, lod)) : b;   // front end (fork, bars, headlamp, mudguard) steers as one piece in the game rig
  // forks, handlebar, headlight, front mudguard
  for (const sd of [1, -1]) { rod(fb, [sd * 0.1, R, zF], [sd * 0.09, 0.95, zF - 0.17], 0.022, 0xb6babf); }
  rod(fb, [-0.3, 1.02, zF - 0.2], [0.3, 1.02, zF - 0.2], 0.014, 0x1a1a1a); for (const sd of [1, -1]) rod(fb, [sd * 0.3, 1.02, zF - 0.2], [sd * 0.34, 1.0, zF - 0.3], 0.018, 0x1a1a1a);
  fb.geo(new THREE.SphereGeometry(0.1, 12, 8), new THREE.Matrix4().makeTranslation(0, 0.93, zF - 0.06), LAMP);
  fb.box(-0.04, R + 0.17, zF - 0.14, 0.04, R + 0.2, zF + 0.28, P);
  b.box(-0.045, R + 0.1, zR - 0.28, 0.045, R + 0.14, zR + 0.26, P);       // rear mudguard
  // frame, tank, engine, seat
  rod(b, [0, 0.9, zF - 0.17], [0, 0.45, zR + 0.4], 0.04, 0x2a2b2e); rod(b, [0, 0.45, zR + 0.4], [0, R, zR], 0.03, 0x2a2b2e); rod(b, [0, 0.45, zF - 0.2], [0, R, zF], 0.03, 0x2a2b2e);
  b.geo(new THREE.SphereGeometry(1, 14, 10), new THREE.Matrix4().compose(new THREE.Vector3(0, 0.78, 0.12), new THREE.Quaternion(), new THREE.Vector3(0.13, 0.12, 0.3)), P);   // fuel tank
  b.box(-0.1, 0.32, -0.28, 0.1, 0.62, 0.22, 0x55585d);                       // engine block
  b.box(-0.12, 0.78, -0.62, 0.12, 0.88, -0.1, 0x1c1c1e); b.box(-0.11, 0.7, -0.62, 0.11, 0.78, -0.1, 0x2a2a2c);   // seat
  b.box(0.1, 0.3, -0.5, 0.15, 0.4, 0.2, 0xb6babf); rod(b, [0.13, 0.35, -0.4], [0.16, 0.3, zR - 0.1], 0.03, 0xb6babf);   // exhaust
  b.box(-0.04, 0.55, zR - 0.1, 0.04, 0.66, zR - 0.02, TAIL);
  rod(b, [-0.12, 0.65, -0.15], [-0.12, 0.35, zR], 0.014, 0x555);      // rear shock
  b.box(-0.06, 0.28, 0.0, 0.06, 0.4, 0.06, 0x888b90);               // kick lever / pedal
  return b.build();
}

/** decorated cargo truck: cab + painted wooden cargo box with colour panels */
function buildTruck(paint, lod) {
  const b = new MeshBuilder(55, lod), P = c3(paint), W = 2.45, hw = W / 2, g = 0.55;
  b.box(-0.55, 0.45, -3.4, 0.55, 0.85, 3.4, UNDER);                                                  // chassis rails
  // cab
  b.box(-hw + 0.05, g, 1.35, hw - 0.05, 2.45, 3.3, P, { j: 0.03 }); b.box(-hw + 0.15, 2.45, 1.45, hw - 0.15, 2.75, 3.0, P);
  b.box(-hw + 0.25, 1.65, 3.28, hw - 0.25, 2.55, 3.31, GLASS); b.box(-hw + 0.05, 1.5, 3.28, hw - 0.05, 1.65, 3.33, CHROME);
  for (const sd of [1, -1]) { b.box(sd * (hw - 0.04) - 0.01, 1.65, 2.0, sd * (hw - 0.04) + 0.01, 2.45, 3.0, GLASS); b.box(sd * hw - 0.02, 0.95, 3.0, sd * hw + 0.02, 1.0, 3.28, 0x0d0e10); b.box(sd * (hw - 0.1) - 0.1, 0.55, 3.28, sd * (hw - 0.1) + 0.1, 0.95, 3.38, LAMP); }
  b.box(-0.75, 0.55, 3.28, 0.75, 1.25, 3.38, 0x0d0e10); for (let y = 0.6; y < 1.2; y += 0.1) b.box(-0.73, y, 3.36, 0.73, y + 0.02, 3.4, CHROME);
  b.box(-hw, 0.35, 3.3, hw, 0.6, 3.5, CHROME); b.box(-hw + 0.2, 0.2, 3.3, hw - 0.2, 0.36, 3.45, TRIM);
  // cargo box with painted panels
  const cx0 = -hw, cx1 = hw, z0 = -3.4, z1 = 1.2, cy = 1.0;
  b.box(cx0, cy - 0.1, z0, cx1, cy + 0.12, z1, 0x7a5a38);
  const side = [0xb8302a, 0x2a6a4a, 0xd8a82a, 0x2a4a8a];
  for (const sd of [1, -1]) {
    const xs = sd > 0 ? cx1 - 0.08 : cx0, xe = sd > 0 ? cx1 : cx0 + 0.08;
    b.box(xs, cy + 0.12, z0, xe, cy + 1.45, z1, 0xd8c9a0, { j: 0.04 });
    for (let k = 0; k < 4; k++) { const za = z0 + 0.2 + k * (z1 - z0 - 0.4) / 4; b.box(sd > 0 ? xe : xs - 0.015, cy + 0.35, za, sd > 0 ? xe + 0.015 : xs, cy + 1.2, za + (z1 - z0 - 0.4) / 4 - 0.12, side[k], { j: 0.05 }); b.box(sd > 0 ? xe : xs - 0.02, cy + 0.6, za + 0.2, sd > 0 ? xe + 0.02 : xs, cy + 0.95, za + (z1 - z0 - 0.4) / 4 - 0.32, 0xf0e2b0); }
    b.box(xs - (sd < 0 ? 0.04 : 0), cy + 1.45, z0, xe + (sd > 0 ? 0.04 : 0), cy + 1.55, z1, 0x3a2a1a);
  }
  b.box(cx0, cy + 0.12, z0, cx1, cy + 1.45, z0 + 0.08, 0xd8c9a0); b.box(cx0, cy + 0.12, z1 - 0.08, cx1, cy + 1.85, z1, 0x3a2a1a);    // tailgate / headboard
  b.box(cx0 + 0.3, cy + 0.4, z0 - 0.015, cx1 - 0.3, cy + 1.2, z0, 0xb8302a); b.box(cx0 + 0.5, cy + 0.6, z0 - 0.02, cx1 - 0.5, cy + 1.0, z0, 0xf0e2b0);
  b.box(-0.4, 0.5, z0 - 0.05, 0.4, 0.62, z0 + 0.05, 0xeceff1);
  for (const sd of [1, -1]) b.box(sd * 0.9 - 0.15, 0.7, z0 - 0.04, sd * 0.9 + 0.15, 0.9, z0, TAIL);
  // wheels: front single, rear dual
  for (const sd of [1, -1]) { wheel(b, sd * (hw - 0.2), 0.5, 2.5, 0.5, 0.28, sd); wheel(b, sd * (hw - 0.2), 0.5, -1.9, 0.5, 0.28, sd); wheel(b, sd * (hw - 0.5), 0.5, -1.9, 0.5, 0.28, sd); wheel(b, sd * (hw - 0.2), 0.5, -2.95, 0.5, 0.28, sd); wheel(b, sd * (hw - 0.5), 0.5, -2.95, 0.5, 0.28, sd); }
  b.cyl(hw - 0.15, 1.0, 1.4, 0.07, 0.07, 2.35, 0x888b90, 8);                                    // vertical exhaust stack
  return b.build();
}

function buildTractor(paint, lod) {
  const b = new MeshBuilder(66, lod), P = c3(paint);
  // tractor: hood, seat, big rear wheels, small front wheels, exhaust, canopy
  b.box(-0.45, 0.75, 0.2, 0.45, 1.5, 1.9, P); b.box(-0.35, 1.5, 0.3, 0.35, 1.58, 1.8, P);
  b.box(-0.4, 0.55, 1.4, 0.4, 0.95, 2.0, 0x2a2a2c); for (let y = 0.65; y < 0.95; y += 0.07) b.box(-0.38, y, 1.97, 0.38, y + 0.025, 2.03, 0x555);
  b.box(-0.35, 0.5, -0.4, 0.35, 1.1, 0.3, 0x3a3d40);                                           // gearbox
  b.box(-0.3, 0.85, -0.15, 0.3, 0.97, 0.15, 0x1c1c1e); b.box(-0.3, 0.97, -0.3, 0.3, 1.4, -0.2, 0x1c1c1e);    // seat
  for (const sd of [1, -1]) { b.box(sd * 0.55 - 0.1, 0.6, -0.3, sd * 0.55 + 0.1, 0.85, 0.5, P); }
  rod(b, [0.2, 1.5, 1.5], [0.2, 2.5, 1.5], 0.04, 0x55585c); b.cyl(0.2, 2.5, 1.5, 0.07, 0.04, 0.12, 0x333, 8);
  for (const sd of [1, -1]) for (const [x, z] of [[0.9, -0.5], [0.9, 0.6]]) rod(b, [sd * 0.62, 2.35, z - 0.4 + (z > 0 ? 0.4 : 0)], [sd * 0.62, 1.55, z - 0.4 + (z > 0 ? 0.4 : 0)], 0.03, 0x55585c);
  b.box(-0.7, 2.35, -0.9, 0.7, 2.42, 0.7, P);                                                   // canopy
  wheel(b, 0.95, 0.72, -0.35, 0.72, 0.42, 1); wheel(b, -0.95, 0.72, -0.35, 0.72, 0.42, -1);
  wheel(b, 0.7, 0.36, 1.7, 0.36, 0.16, 1); wheel(b, -0.7, 0.36, 1.7, 0.36, 0.16, -1);
  b.box(-0.04, 0.4, 1.7, 0.04, 0.9, 2.1, 0x55585c); b.box(-0.7, 0.35, 1.65, 0.7, 0.42, 1.75, 0x44464a);
  b.box(-0.06, 0.4, -0.8, 0.06, 0.55, -0.4, 0x666);                                              // draw-bar
  for (const sd of [1, -1]) b.box(sd * 0.3 - 0.08, 1.1, 2.0, sd * 0.3 + 0.08, 1.22, 2.06, LAMP);
  return b.build();
}

export function buildCar(type, o = {}) {
  const paint = o.paint ?? PAINTS.white, lod = o.lod ?? 0;
  if (SPEC[type]) return buildLofted(type, paint, lod);
  if (type === 'rickshaw') return buildRickshaw(paint, lod);
  if (type === 'bike70') return buildBike(paint, lod);
  if (type === 'truck') return buildTruck(paint, lod);
  if (type === 'tractor') return buildTractor(paint, lod);
  throw new Error('unknown car type ' + type);
}

export function catalogue(lod = 0) {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.15 }), out = [];
  const paints = { hatch: PAINTS.silver, sedan: PAINTS.white, suv: PAINTS.maroon, pickup: PAINTS.beige, van: PAINTS.white, rickshaw: 0xd6b01a, bike70: PAINTS.red, truck: 0x2a6a8a, tractor: 0x2a5a9a };
  for (const id of Object.keys(CAR_TYPES)) {
    const t = CAR_TYPES[id], g = buildCar(id, { paint: paints[id], lod });
    const grp = new THREE.Group(); const m = new THREE.Mesh(g, mat); m.castShadow = true; m.receiveShadow = true; grp.add(m);
    out.push({ id, name: t.name, sub: Math.round(g.attributes.position.count / 3) + ' tris  ' + t.L + 'x' + t.W + 'x' + t.H + ' m', group: grp, size: t.L * 1.2 });
  }
  return out;
}

/** shape numbers (zc, zrf, zrr, zt ...) of a lofted car - used by the game rig to place seats and the dashboard */
export function specOf(type) { const p = { ...SPEC[type] }; keysOf(p); return p; }

/**
 * Parts for the drivable game rig: the body WITHOUT wheels plus every wheel as its own small geometry, so wheels can spin
 * and steer. Wheel geometry is centred on its own axle: wheels[i] = { x, y, z, R, wid, side, geo, bike? }.
 * bike70 also returns `front` = { geo, pivot:[x,y,z] } (fork + bars + headlamp), steered as one piece.
 */
export function buildCarParts(type, o = {}) {
  const paint = o.paint ?? PAINTS.white, lod = o.lod ?? 0;
  let ws, fs, body;
  WSINK = []; FSINK = type === 'bike70' ? {} : null;
  try { body = buildCar(type, { paint, lod }); } finally { ws = WSINK; fs = FSINK; WSINK = null; FSINK = null; }
  const wheels = ws.map((w, i) => {
    const wb = new MeshBuilder(40 + i, lod); wb.isPart = true;
    let geo;
    if (w.bike) { w.draw(wb); geo = wb.build(); geo.translate(0, -w.R, 0); }
    else { wheel(wb, 0, 0, 0, w.R, w.wid, w.side, w.o); geo = wb.build(); }
    return { x: w.x, y: w.y, z: w.z, R: w.R, wid: w.wid, side: w.side, bike: !!w.bike, geo };
  });
  const out = { body, wheels, spec: SPEC[type] ? specOf(type) : null };
  if (fs && fs.b) {
    const piv = [0, 0.95, 0.62 - 0.17];
    const g = fs.b.build(); g.translate(-piv[0], -piv[1], -piv[2]);
    out.front = { geo: g, pivot: piv };
  }
  return out;
}
