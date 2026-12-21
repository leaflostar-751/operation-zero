import * as THREE from 'three';
import { rng } from './TreeKit.js';

/**
 * HouseKit: parametric, original house / building types for OPERATION ZERO (no real building is copied).
 * Every building is ONE vertex-coloured BufferGeometry (+ normal), so a city can draw each (type, size, palette)
 * variant as an InstancedMesh.  Local frame: metres, origin = plot centre on the ground, FRONT faces +z, y up.
 * Walls are built from boxes around REAL window/door holes (recessed glass, frames, sills), floor slab bands,
 * parapets, balconies, tanks, solar panels, AC units, scaffolding, etc. No religious building types exist here.
 *   buildHouse(type, {w, d, floors, seed, lod, plot})   ->   BufferGeometry
 *   HOUSE_TYPES[type]  = {name, district, w:[min,max], d:[min,max], floors:[min,max]}
 */
const c3 = (h) => new THREE.Color(h);
const GLASS = 0x26343f, CONC = 0xaaa79e, ROOFC = 0x7b7770, WOOD = 0x5b3a22, DARKWOOD = 0x3c2616, BLACK = 0x1e2024, WHITE = 0xeeece6, SHUT = 0x7e8791, BRICK = 0xa8502f;
const PAL = {
  plaster: [0xe6dabd, 0xd8b88a, 0xc8d2b4, 0xe4c2a6, 0xb6cad6, 0xece2d2, 0xd7a698, 0xd9cfa8],
  modern: [0xf0eee8, 0xd8d6cf, 0xc9c3b8, 0xe9e4d8, 0xb9bcc0],
  old: [0xcfb590, 0xb8825f, 0xa9b5ac, 0xd9c7a0, 0xbf9b83],
  mud: [0xb99d77, 0xa88f6c, 0xc4a77f],
};
const pickc = (arr, r) => arr[Math.floor(r() * arr.length) % arr.length];

class HB {
  constructor(seed, lod) { this.r = rng(seed * 7919 + 13); this.lo = lod > 0; this.P = []; this.N = []; this.C = []; this.T = []; this.tag = 0; this.ws = seed; this.wn = 0; }
  /** a window's own switch-on threshold 1..255 (night shader: lit when threshold <= the share of windows that are on). Own hash, so the house's random sequence (this.r) is untouched. */
  winThr() { let n = (this.ws * 131 + ++this.wn * 7919) | 0; n = (n ^ 61) ^ (n >>> 16); n = (n + (n << 3)) | 0; n ^= n >>> 4; n = Math.imul(n, 0x27d4eb2d); n ^= n >>> 15; return 1 + Math.floor(((n >>> 0) / 4294967296) * 254); }
  _quad(a, b, c, d, n, col, jit, gr) {
    const k = 1 + (this.r() - 0.5) * jit;
    for (const v of [a, b, c, a, c, d]) {
      this.P.push(v[0], v[1], v[2]); this.N.push(n[0], n[1], n[2]);
      const gm = gr ? 1 - gr * Math.exp(-Math.max(0, v[1]) / 0.8) : 1;
      this.C.push(col.r * k * gm, col.g * k * gm, col.b * k * gm); this.T.push(this.tag);
    }
  }
  box(x0, y0, z0, x1, y1, z1, hex, o = {}) {
    if (x1 - x0 < 1e-4 || y1 - y0 < 1e-4 || z1 - z0 < 1e-4) return;
    const col = hex.isColor ? hex : c3(hex), j = o.j ?? 0.05, g = o.g ?? 0;
    const s = o.skip || '';
    if (!s.includes('+x')) this._quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [1, 0, 0], col, j, g);
    if (!s.includes('-x')) this._quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0], col, j, g);
    if (!s.includes('+y')) this._quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], [0, 1, 0], col, j, 0);
    if (!s.includes('-y')) this._quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [0, -1, 0], col, j, g);
    if (!s.includes('+z')) this._quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1], col, j, g);
    if (!s.includes('-z')) this._quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [0, 0, -1], col, j, g);
  }
  /** facade-local box: u along the facade (left->right seen from outside), y up, d outward from the wall plane */
  lbox(f, u0, y0, d0, u1, y1, d1, hex, o) {
    const xa = f.ox + u0 * f.ux + d0 * f.dx, xb = f.ox + u1 * f.ux + d1 * f.dx, za = f.oz + u0 * f.uz + d0 * f.dz, zb = f.oz + u1 * f.uz + d1 * f.dz;
    this.box(Math.min(xa, xb), y0, Math.min(za, zb), Math.max(xa, xb), y1, Math.max(za, zb), hex, o);
  }
  geo(g, m4, hex, o = {}) {   // any three geometry (cylinder, cone ...)
    const col = hex.isColor ? hex : c3(hex), j = o.j ?? 0.05;
    let q = g.index ? g.toNonIndexed() : g.clone(); q.applyMatrix4(m4); q.computeVertexNormals();
    const p = q.attributes.position, n = q.attributes.normal;
    for (let i = 0; i < p.count; i += 3) {
      const k = 1 + (this.r() - 0.5) * j;
      for (let v = 0; v < 3; v++) { this.P.push(p.getX(i + v), p.getY(i + v), p.getZ(i + v)); this.N.push(n.getX(i + v), n.getY(i + v), n.getZ(i + v)); this.C.push(col.r * k, col.g * k, col.b * k); this.T.push(0); }
    }
  }
  cyl(x, y, z, r0, r1, h, hex, seg = 10) { this.geo(new THREE.CylinderGeometry(r1, r0, h, this.lo ? Math.min(seg, 6) : seg), new THREE.Matrix4().makeTranslation(x, y + h / 2, z), hex); }
  boxR(cx, cy, cz, sx, sy, sz, rx, ry, rz, hex) { this.geo(new THREE.BoxGeometry(sx, sy, sz), new THREE.Matrix4().compose(new THREE.Vector3(cx, cy, cz), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(1, 1, 1)), hex); }
  /** triangular-prism roof: ridge along x (axis 'x') or z; eaves at y, ridge at y+h */
  gable(x0, x1, z0, z1, y, h, axis, hex, over = 0.5, hip = false) {
    const g = new THREE.BufferGeometry(), a = x0 - over, b = x1 + over, c = z0 - over, d = z1 + over, m = (x0 + x1) / 2, n = (z0 + z1) / 2;
    let P;
    if (axis === 'x') P = [a, y, d, b, y, d, b, y + h, n, a, y, d, b, y + h, n, a, y + h, n, a, y, c, a, y + h, n, b, y + h, n, a, y, c, b, y + h, n, b, y, c, a, y, d, a, y + h, n, a, y, c, b, y, d, b, y, c, b, y + h, n];
    else P = [a, y, d, b, y, d, m, y + h, d, a, y, c, m, y + h, c, b, y, c, a, y, c, a, y, d, m, y + h, d, a, y, c, m, y + h, d, m, y + h, c, b, y, d, b, y, c, m, y + h, c, b, y, d, m, y + h, c, m, y + h, d];
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    this.geo(g, new THREE.Matrix4(), hex, { j: 0.12 });
    // underside / gable-end caps
    this.box(a, y - 0.12, c, b, y, d, hex);
  }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.P, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.N, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.C, 3));
    g.setAttribute('aLit', new THREE.BufferAttribute(new Uint8Array(this.T), 1, true));   // window switch-on thresholds (0 = not a window)
    g.computeBoundingBox(); g.computeBoundingSphere();
    return g;
  }
}

const frames = (x0, x1, z0, z1) => ({
  front: { ox: x0, oz: z1, ux: 1, uz: 0, dx: 0, dz: 1, L: x1 - x0 },
  back: { ox: x1, oz: z0, ux: -1, uz: 0, dx: 0, dz: -1, L: x1 - x0 },
  right: { ox: x1, oz: z1, ux: 0, uz: -1, dx: 1, dz: 0, L: z1 - z0 },
  left: { ox: x0, oz: z0, ux: 0, uz: 1, dx: -1, dz: 0, L: z1 - z0 },
});

/** window row helper: n evenly spaced openings over length L */
const row = (L, n, w, h, y, kind = 'win', o = {}) => Array.from({ length: n }, (_, i) => ({ u: (L / n) * (i + 0.5), y, w, h, kind, ...o }));

function fit(b, f, o, t, pal) {
  const u0 = o.u - o.w / 2, u1 = o.u + o.w / 2, y0 = o.y, y1 = o.y + o.h, lo = b.lo;
  const fr = o.frame ?? pal.frame ?? WHITE;
  if (o.kind === 'win') {
    const gl = o.curtain ? (b.r() < 0.5 ? 0xb9a98a : 0x8b9aa6) : GLASS;
    b.tag = b.winThr(); b.lbox(f, u0, y0, -t + 0.05, u1, y1, -t + 0.09, gl, { j: 0.25 }); b.tag = 0;   // the glass pane can light up at night
    for (const [a, c] of [[u0, u0 + 0.05], [u1 - 0.05, u1]]) b.lbox(f, a, y0, -0.05, c, y1, 0.015, fr, { skip: '' });
    b.lbox(f, u0, y1 - 0.05, -0.05, u1, y1, 0.015, fr); b.lbox(f, u0, y0, -0.05, u1, y0 + 0.05, 0.015, fr);
    if (!lo) {
      if (o.w > 1.1) b.lbox(f, o.u - 0.025, y0, -0.05, o.u + 0.025, y1, 0.01, fr);
      b.lbox(f, u0 - 0.07, y0 - 0.05, 0, u1 + 0.07, y0, 0.1, pal.sill ?? CONC);
      if (o.grill) { for (let u = u0 + 0.1; u < u1 - 0.05; u += 0.13) b.lbox(f, u, y0, 0.03, u + 0.02, y1, 0.05, BLACK); b.lbox(f, u0, y0 + o.h * 0.5, 0.03, u1, y0 + o.h * 0.5 + 0.02, 0.05, BLACK); }
      if (o.lintel) b.lbox(f, u0 - 0.1, y1, 0, u1 + 0.1, y1 + 0.12, 0.08, pal.sill ?? CONC);
    }
  } else if (o.kind === 'door') {
    b.lbox(f, u0, y0, -t + 0.04, u1, y1, -t + 0.12, o.col ?? WOOD, { j: 0.12 });
    b.lbox(f, u0 - 0.06, y0, -0.05, u0, y1 + 0.06, 0.04, o.frameCol ?? DARKWOOD); b.lbox(f, u1, y0, -0.05, u1 + 0.06, y1 + 0.06, 0.04, o.frameCol ?? DARKWOOD); b.lbox(f, u0 - 0.06, y1, -0.05, u1 + 0.06, y1 + 0.06, 0.04, o.frameCol ?? DARKWOOD);
    if (!lo) { b.lbox(f, o.u - 0.02, y0 + 0.1, -t + 0.12, o.u + 0.02, y1 - 0.1, -t + 0.14, DARKWOOD); b.lbox(f, u1 - 0.18, y0 + 0.95, -t + 0.12, u1 - 0.1, y0 + 1.05, -t + 0.2, 0xb0a070); b.lbox(f, u0 - 0.15, y0 - 0.05, 0, u1 + 0.15, y0 + 0.05, 0.4, CONC); }
  } else if (o.kind === 'glassdoor') {
    b.lbox(f, u0, y0, -t + 0.05, u1, y1, -t + 0.09, 0x3a5668, { j: 0.2 });
    b.lbox(f, u0, y0, -0.04, u0 + 0.05, y1, 0.02, BLACK); b.lbox(f, u1 - 0.05, y0, -0.04, u1, y1, 0.02, BLACK); b.lbox(f, u0, y1 - 0.05, -0.04, u1, y1, 0.02, BLACK); b.lbox(f, o.u - 0.02, y0, -0.04, o.u + 0.02, y1, 0.02, BLACK);
  } else if (o.kind === 'shop' || o.kind === 'garage') {
    const down = o.down ?? 0.55, sc = o.col ?? SHUT;
    b.lbox(f, u0, y0, -t + 0.05, u1, y1, -t + 0.09, 0x15181b);
    const hh = o.h * down;
    b.lbox(f, u0, y1 - hh, -0.12, u1, y1, -0.04, sc, { j: 0.1 });
    if (!lo) for (let y = y1 - hh; y < y1 - 0.05; y += 0.12) b.lbox(f, u0, y, -0.04, u1, y + 0.025, 0.0, 0x4b5259);
    b.lbox(f, u0 - 0.1, y0, -0.1, u0, y1 + 0.12, 0.05, CONC); b.lbox(f, u1, y0, -0.1, u1 + 0.1, y1 + 0.12, 0.05, CONC); b.lbox(f, u0 - 0.1, y1, -0.1, u1 + 0.1, y1 + 0.14, 0.05, CONC);
    if (o.kind === 'shop' && !lo && o.sign) { b.lbox(f, u0 - 0.1, y1 + 0.22, 0, u1 + 0.1, y1 + 0.85, 0.12, o.sign); b.lbox(f, u0 + 0.2, y1 + 0.4, 0.12, u1 - 0.2, y1 + 0.46, 0.135, 0xf2f0ea); b.lbox(f, u0 + 0.2, y1 + 0.58, 0.12, u0 + (u1 - u0) * 0.6, y1 + 0.64, 0.135, 0xf2f0ea); }
  } else if (o.kind === 'slit') {
    b.lbox(f, u0, y0, -t + 0.04, u1, y1, -t + 0.08, 0x111417); b.lbox(f, u0 - 0.05, y1, 0, u1 + 0.05, y1 + 0.07, 0.07, o.frame ?? CONC);
  }
  if (o.ac && !lo) { // outdoor AC unit under / beside the opening
    const au = o.u + o.w / 2 + 0.55, ay = o.y + 0.1;
    b.lbox(f, au - 0.45, ay, 0, au + 0.45, ay + 0.62, 0.34, 0xe3e5e6); b.lbox(f, au - 0.3, ay + 0.1, 0.34, au + 0.05, ay + 0.45, 0.37, 0x3b4046); b.lbox(f, au - 0.5, ay - 0.06, 0, au + 0.5, ay, 0.4, 0x666b70);
  }
}

/** one wall face: boxes around the openings, floor-slab bands, plinth */
function facade(b, f, u0, u1, y0, y1, t, ops, col, o = {}) {
  const pal = o.pal || {};
  const xs = new Set([u0, u1]);
  for (const p of ops) { xs.add(Math.max(u0, p.u - p.w / 2)); xs.add(Math.min(u1, p.u + p.w / 2)); }
  const X = [...xs].sort((a, c) => a - c);
  for (let i = 0; i < X.length - 1; i++) {
    const ua = X[i], ub = X[i + 1]; if (ub - ua < 1e-3) continue;
    const cov = ops.filter((p) => p.u - p.w / 2 <= ua + 1e-6 && p.u + p.w / 2 >= ub - 1e-6).sort((a, c) => a.y - c.y);
    let cy = y0;
    for (const p of cov) { if (p.y > cy) b.lbox(f, ua, cy, -t, ub, p.y, 0, col, { g: 0.22, j: 0.012 }); cy = Math.max(cy, p.y + p.h); }
    if (cy < y1) b.lbox(f, ua, cy, -t, ub, y1, 0, col, { g: 0.22, j: 0.012 });
  }
  for (const p of ops) fit(b, f, p, t, pal);
  if (o.bands) for (const yb of o.bands) b.lbox(f, u0 - (o.bandExt ?? 0), yb - 0.1, 0, u1 + (o.bandExt ?? 0), yb + 0.16, 0.05, o.bandCol ?? CONC);
  if (o.plinth) {
    const blocked = ops.filter((p) => p.y < o.plinth.h).map((p) => [p.u - p.w / 2 - 0.06, p.u + p.w / 2 + 0.06]).sort((a, c) => a[0] - c[0]);
    let cu = u0 - (o.bandExt ?? 0);
    for (const [a, c] of blocked) { if (a > cu) b.lbox(f, cu, y0, 0, a, y0 + o.plinth.h, 0.03, o.plinth.col); cu = Math.max(cu, c); }
    if (cu < u1 + (o.bandExt ?? 0)) b.lbox(f, cu, y0, 0, u1 + (o.bandExt ?? 0), y0 + o.plinth.h, 0.03, o.plinth.col);
  }
}

/** a complete rectangular mass: 4 facades + roof slab + parapet */
function mass(b, m) {
  const { x0, x1, z0, z1, y0, H } = m, t = m.t ?? 0.23, F = frames(x0, x1, z0, z1), col = c3(m.col);
  const ops = m.ops || {};
  for (const s of ['front', 'back', 'left', 'right']) {
    const f = F[s], inner = (s === 'left' || s === 'right') ? t : 0;
    if (m.skip && m.skip.includes(s)) continue;
    facade(b, f, inner, f.L - inner, y0, y0 + H, t, ops[s] || [], col, { bands: m.bands, bandCol: m.bandCol, bandExt: (s === 'front' || s === 'back') ? 0.05 : 0, plinth: m.plinth, pal: m.pal });
  }
  b.box(x0 + t, y0 + H - 0.22, z0 + t, x1 - t, y0 + H, z1 - t, m.roofCol ?? ROOFC, { j: 0.15 });
  if (m.parapet) {
    const ph = m.parapet.h, pt = m.parapet.t ?? 0.16, pc = m.parapet.col ?? m.col, y = y0 + H, cap = m.parapet.cap ?? CONC;
    b.box(x0, y, z1 - pt, x1, y + ph, z1, pc, { g: 0 }); b.box(x0, y, z0, x1, y + ph, z0 + pt, pc); b.box(x0, y, z0 + pt, x0 + pt, y + ph, z1 - pt, pc); b.box(x1 - pt, y, z0 + pt, x1, y + ph, z1 - pt, pc);
    b.box(x0 - 0.04, y + ph, z0 - 0.04, x1 + 0.04, y + ph + 0.06, z1 + 0.04, cap, { skip: '' });
    if (m.parapet.void) b.box(x0 + pt + 0.01, y, z0 + pt + 0.01, x1 - pt - 0.01, y + 0.001, z1 - pt - 0.01, m.roofCol ?? ROOFC);
  }
}

function balcony(b, f, u0, u1, y, depth, o = {}) {
  b.lbox(f, u0, y - 0.18, 0, u1, y, depth, o.slab ?? CONC);
  const rc = o.rail ?? BLACK, h = o.h ?? 1.0, sty = o.style ?? 'bars';
  const sides = [[u0, u0 + 0.05, 0, depth], [u1 - 0.05, u1, 0, depth]];
  if (sty === 'solid') { b.lbox(f, u0, y, depth - 0.12, u1, y + 0.95, depth, o.wall ?? WHITE); for (const [a, c] of sides) b.lbox(f, a, y, 0, c, y + 0.95, depth, o.wall ?? WHITE); return; }
  if (sty === 'glass') { b.lbox(f, u0, y, depth - 0.04, u1, y + 1.0, depth - 0.02, 0x7ba3b8, { j: 0.2 }); b.lbox(f, u0, y + 1.0, depth - 0.06, u1, y + 1.04, depth, 0xcfd3d6); return; }
  b.lbox(f, u0, y + h - 0.05, depth - 0.05, u1, y + h, depth, rc); b.lbox(f, u0, y + 0.45, depth - 0.03, u1, y + 0.48, depth - 0.01, rc);
  for (const [a, c] of sides) { b.lbox(f, a, y + h - 0.05, 0, c, y + h, depth, rc); }
  if (!b.lo) for (let u = u0 + 0.1; u < u1 - 0.05; u += 0.15) b.lbox(f, u, y, depth - 0.045, u + 0.022, y + h, depth - 0.02, rc);
}

function tank(b, x, y, z, r = 0.55, col = 0x1f2733) { b.cyl(x, y, z, r, r, 1.15, col, 12); b.cyl(x, y + 1.15, z, r * 0.7, r * 0.15, 0.3, col, 12); }
function solar(b, x, y, z, w, d) { b.box(x - w / 2 + 0.02, y, z + d * 0.1, x - w / 2 + 0.07, y + 0.45, z + d * 0.1 + 0.05, 0x9a9da0); b.box(x + w / 2 - 0.07, y, z + d * 0.1, x + w / 2 - 0.02, y + 0.45, z + d * 0.1 + 0.05, 0x9a9da0); b.boxR(x, y + 0.5, z, w, 0.05, d, -0.45, 0, 0, 0x1d2b42); b.boxR(x, y + 0.53, z, w - 0.08, 0.01, d - 0.08, -0.45, 0, 0, 0x2f4a73); }
function dish(b, x, y, z) { b.cyl(x, y, z, 0.03, 0.03, 0.7, 0x888b8e, 5); b.geo(new THREE.ConeGeometry(0.4, 0.14, 12), new THREE.Matrix4().compose(new THREE.Vector3(x, y + 0.85, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(-2.3, 0.5, 0)), new THREE.Vector3(1, 1, 1)), 0xd8dadc); }
function pipe(b, x, z, h, hex = 0x55585c) { b.cyl(x, 0, z, 0.05, 0.05, h, hex, 6); }
function stairHead(b, x0, z0, w, d, y, col, door = true) {
  b.box(x0, y, z0, x0 + w, y + 2.5, z0 + d, col, { g: 0.1 }); b.box(x0 - 0.1, y + 2.5, z0 - 0.1, x0 + w + 0.1, y + 2.66, z0 + d + 0.1, CONC);
  if (door) b.box(x0 + w * 0.25, y, z0 + d, x0 + w * 0.75, y + 2.0, z0 + d + 0.04, 0x5c4a3a);
}
const darken = (h, k) => { const c = c3(h); c.multiplyScalar(k); return c; };

/** plot boundary wall + gate (front +z).  gateU = centre of the gate along the front. */
export function boundary(b, w, d, o = {}) {
  const x0 = -w / 2 - 0.9, x1 = w / 2 + 0.9, z0 = -d / 2 - 0.4, z1 = d / 2 + 2.4, h = o.h ?? 1.9, t = 0.2, wc = o.col ?? 0xd9d2c0, gu = o.gate ?? 0, gw = 4.2;
  b.box(x0, 0, z0, x1, h, z0 + t, wc, { g: 0.15 }); b.box(x0, 0, z0 + t, x0 + t, h, z1, wc, { g: 0.15 }); b.box(x1 - t, 0, z0 + t, x1, h, z1, wc, { g: 0.15 });
  b.box(x0, 0, z1 - t, gu - gw / 2, h, z1, wc, { g: 0.15 }); b.box(gu + gw / 2, 0, z1 - t, x1, h, z1, wc, { g: 0.15 });
  b.box(x0 - 0.04, h, z0 - 0.04, x1 + 0.04, h + 0.07, z0 + t + 0.04, CONC); b.box(x0 - 0.04, h, z0, x0 + t + 0.04, h + 0.07, z1 + 0.04, CONC); b.box(x1 - t - 0.04, h, z0, x1 + 0.04, h + 0.07, z1 + 0.04, CONC);
  b.box(x0, h, z1 - t - 0.04, gu - gw / 2, h + 0.07, z1 + 0.04, CONC); b.box(gu + gw / 2, h, z1 - t - 0.04, x1, h + 0.07, z1 + 0.04, CONC);
  for (const px of [gu - gw / 2 - 0.2, gu + gw / 2]) { b.box(px, 0, z1 - 0.3, px + 0.4, h + 0.55, z1 + 0.1, 0xcfc8b6); b.box(px - 0.04, h + 0.55, z1 - 0.34, px + 0.44, h + 0.65, z1 + 0.14, CONC); b.box(px + 0.1, h + 0.65, z1 - 0.2, px + 0.3, h + 0.8, z1, 0xf2dc9a); }
  const gc = o.gateCol ?? 0x2a3a2f;     // sliding / swing gate leaves, slightly open
  b.box(gu - gw / 2, 0.15, z1 - 0.12, gu + 0.2, h - 0.1, z1 - 0.06, gc); b.box(gu - gw / 2, h - 0.35, z1 - 0.14, gu + 0.2, h - 0.25, z1 - 0.04, gc);
  if (!b.lo) for (let u = gu - gw / 2 + 0.15; u < gu + 0.15; u += 0.18) b.box(u, 0.15, z1 - 0.14, u + 0.04, h - 0.1, z1 - 0.04, 0x1c2a20);
  b.box(gu + 0.4, 0.15, z1 - 0.12, gu + gw / 2, h - 0.1, z1 - 0.06, gc);
}

/* ------------------------------------------------------------------ house types */
const T = {};

/** West Quarter: narrow 3-4 floor plastered row house, shop or garage on the ground floor, balconies, tanks on the roof */
T.west_row = (b, o) => {
  const r = b.r, w = o.w || 6.5, d = o.d || 13, fl = o.floors || 3, gf = 3.5, fh = 3.15, H = gf + (fl - 1) * fh;
  const col = o.col ?? pickc(PAL.plaster, r), x0 = -w / 2, x1 = w / 2, z0 = -d / 2, z1 = d / 2, pal = { frame: r() < 0.5 ? WHITE : 0x6a4a30 };
  const front = [], shop = r() < 0.45;
  if (shop) front.push({ u: w / 2, y: 0, w: w - 1.2, h: 2.7, kind: 'shop', down: 0.2 + r() * 0.7, col: pickc([SHUT, 0x6e8a74, 0x8a5a4a, 0x5c6b86], r), sign: pickc([0x2b5fa8, 0xb83a2e, 0x2e7d4f, 0xd8a31e], r) });
  else { front.push({ u: 1.1, y: 0, w: 1.1, h: 2.2, kind: 'door', col: pickc([WOOD, 0x2e5a3b, 0x6a2a2a, 0x2c4560], r) }); front.push({ u: w - 1.6, y: 0.9, w: 1.5, h: 1.3, kind: 'win', grill: true, curtain: true }); }
  const upperOps = [];
  const balcU0 = w * 0.18, balcU1 = w * 0.82;
  for (let f = 1; f < fl; f++) {
    const y = gf + (f - 1) * fh + 0.2;
    if (f === 1 || (f === 2 && fl >= 4 && r() < 0.5)) { front.push({ u: w / 2, y: y, w: 1.3, h: 2.2, kind: 'glassdoor' }); }
    else for (let k = 0; k < 2; k++) front.push({ u: w * (0.28 + 0.44 * k), y: y + 0.5, w: 1.25, h: 1.4, kind: 'win', curtain: true, ac: k === 1 && r() < 0.6, lintel: true });
    if (f === 1) { front.push({ u: 0.7, y: y + 0.5, w: 0.8, h: 1.4, kind: 'win', curtain: true }); front.push({ u: w - 0.7, y: y + 0.5, w: 0.8, h: 1.4, kind: 'win', curtain: true }); }
  }
  const back = []; for (let f = 0; f < fl; f++) back.push(...row(w, 2, 1.0, 1.2, (f === 0 ? 1.2 : gf + (f - 1) * fh + 0.8), 'win', { grill: f === 0 }));
  const bands = []; for (let f = 1; f < fl; f++) bands.push(gf + (f - 1) * fh);
  mass(b, { x0, x1, z0, z1, y0: 0, H, col, ops: { front, back, left: [], right: [] }, bands, bandCol: darken(col, 0.9), plinth: { h: 0.55, col: darken(col, 0.55) }, parapet: { h: 1.1, col, cap: 0xcdc7b8 }, pal });
  const F = frames(x0, x1, z0, z1);
  if (fl >= 2) balcony(b, F.front, balcU0, balcU1, gf + 0.0, 1.0, { style: r() < 0.5 ? 'bars' : 'solid', rail: BLACK, wall: darken(col, 1.0) });
  if (fl >= 3 && r() < 0.5) balcony(b, F.front, w * 0.3, w * 0.7, gf + fh, 0.8, { style: 'bars', rail: 0x2c3a2e });
  // roof clutter
  const y = H;
  tank(b, x0 + 1.0, y, z0 + 1.6); if (r() < 0.7) tank(b, x0 + 2.4, y, z0 + 1.6);
  stairHead(b, x1 - 2.6, z0 + 0.5, 2.1, 2.6, y, col);
  if (r() < 0.6) solar(b, 0, y, z1 - 1.8, 2.2, 1.3); if (r() < 0.5) dish(b, x1 - 0.9, y, z1 - 0.9);
  pipe(b, x1 + 0.12, z1 - 0.3, H + 0.6);
};

/** Crestview modern villa (2 floors + roof room), garage + porch, cantilevered upper volume, boundary wall */
T.crest_modern = (b, o) => {
  const r = b.r, w = o.w || 12, d = o.d || 17, x0 = -w / 2, x1 = w / 2, z0 = -d / 2, z1 = d / 2, gh = 3.4, uh = 3.2;
  const base = o.col ?? pickc(PAL.modern, r), accent = pickc([0x6e5a4a, 0x59606a, 0x8a6a45, 0x3f4a44], r), pal = { frame: 0x2a2d31, sill: 0xdad7cf };
  const gar = r() < 0.7, gwid = 3.4;
  const gf = [], F0 = frames(x0, x1, z0, z1);
  if (gar) gf.push({ u: 0.4 + gwid / 2 + 0.3, y: 0, w: gwid, h: 2.5, kind: 'garage', col: 0x8d9298, down: 0.98 });
  const pu = gar ? w - 3.2 : w / 2;
  gf.push({ u: pu, y: 0, w: 1.3, h: 2.3, kind: 'door', col: 0x4a3322, frameCol: 0x2a1c12 });
  gf.push({ u: gar ? 5.8 : 2.2, y: 0.9, w: 1.8, h: 1.8, kind: 'win', frame: 0x2a2d31 });
  if (!gar) gf.push({ u: w - 1.6, y: 0.9, w: 1.8, h: 1.8, kind: 'win', frame: 0x2a2d31 });
  mass(b, { x0, x1, z0: z0, z1: z1 - 2.0, y0: 0, H: gh, col: base, ops: { front: [], back: row(w, 3, 1.6, 1.5, 1.0), left: row(d - 2, 2, 1.4, 1.4, 1.0), right: row(d - 2, 2, 1.4, 1.4, 1.0) }, plinth: { h: 0.4, col: darken(base, 0.55) }, roofCol: CONC, pal });
  // ground-floor front plane is set back 2.0 m under the cantilevered upper floor; build it as its own wall with the openings
  const zf = z1 - 2.0; const Ff = { ox: x0, oz: zf, ux: 1, uz: 0, dx: 0, dz: 1 };
  facade(b, Ff, 0, w, 0, gh, 0.23, gf, c3(base), { plinth: { h: 0.4, col: darken(base, 0.55) }, pal });
  // porch: two slim pillars + slab
  const px = x0 + pu;
  b.box(px - 1.6, gh - 0.25, zf, px + 1.6, gh, z1 + 0.6, CONC); b.box(px - 1.6, 0, z1 + 0.35, px - 1.35, gh - 0.25, z1 + 0.6, base); b.box(px + 1.35, 0, z1 + 0.35, px + 1.6, gh - 0.25, z1 + 0.6, base);
  b.box(px - 1.5, 0, zf + 0.23, px + 1.5, 0.12, z1 + 0.7, 0x8e8a82, { j: 0.15 });
  // stone-clad feature wall beside the door
  b.box(x0 + (gar ? w - 1.1 : w - 0.9), 0, zf, x1, gh - 0.3, zf + 0.12, accent, { j: 0.3 });
  // upper volume, cantilevered 0.9 m beyond the porch line
  const uy = gh, uz1 = z1 + 0.9;
  const up = { front: [], back: row(w, 3, 1.6, 1.4, uy + 0.9), left: row(d - 1, 2, 1.4, 1.4, uy + 0.9), right: row(d - 1, 2, 1.4, 1.4, uy + 0.9) };
  up.front.push({ u: w * 0.32, y: uy + 0.7, w: w * 0.5, h: 1.6, kind: 'win', frame: 0x2a2d31, curtain: r() < 0.3 });
  up.front.push({ u: w * 0.84, y: uy + 0.7, w: 1.5, h: 2.1, kind: 'glassdoor' });
  mass(b, { x0: x0 - 0.1, x1: x1 + 0.1, z0, z1: uz1, y0: uy, H: uh, col: darken(base, 1.0), ops: up, bands: [], parapet: { h: 0.95, col: base, cap: WHITE }, roofCol: ROOFC, pal });
  const Fu = frames(x0 - 0.1, x1 + 0.1, z0, uz1);
  balcony(b, Fu.front, w * 0.7, w * 0.98, uy + 0.0, 1.1, { style: 'glass', slab: WHITE });
  b.box(x0 - 0.15, uy, z0 - 0.05, x1 + 0.15, uy + 0.12, uz1 + 0.05, WHITE);                       // soffit / slab edge band
  b.box(x0 + 0.5, uy + uh - 0.05, uz1 - 0.2, x0 + w * 0.55, uy + uh + 0.04, uz1 + 0.35, accent);   // wood-look eyebrow
  // roof terrace: barsati room + tank + solar
  const ry = uy + uh;
  mass(b, { x0: x1 - 4.6, x1: x1 - 0.2, z0: z0 + 3, z1: z0 + 8, y0: ry, H: 2.9, col: accent, ops: { front: [{ u: 1.3, y: 0.6, w: 1.6, h: 1.8, kind: 'win', frame: 0x2a2d31 }, { u: 3.3, y: 0, w: 1.0, h: 2.2, kind: 'door' }], back: [], left: [], right: row(5, 1, 1.2, 1.2, 0.9) }, parapet: { h: 0.3, col: accent }, pal });
  tank(b, x0 + 1.2, ry, z0 + 1.4); solar(b, x0 + 3, ry, z1 - 3.4, 2.6, 1.4); solar(b, x0 + 6, ry, z1 - 3.4, 2.6, 1.4);
  if (o.plot !== false) boundary(b, w, d, { gate: x0 + 0.4 + gwid / 2 + 0.3, col: base });
};

/** Crestview classic kothi: central portico with columns + balcony, hipped terracotta wings */
T.crest_classic = (b, o) => {
  const r = b.r, w = o.w || 13, d = o.d || 18, x0 = -w / 2, x1 = w / 2, z0 = -d / 2, z1 = d / 2, gh = 3.5, uh = 3.2;
  const col = o.col ?? pickc([0xf0e6cc, 0xe9d7b0, 0xe8c9a8, 0xf2eee2], r), pal = { frame: WHITE, sill: 0xf4efe2 };
  const wing = (w - 5.2) / 2;
  const front = [
    { u: wing / 2, y: 0.9, w: 1.7, h: 1.9, kind: 'win', lintel: true }, { u: w - wing / 2, y: 0.9, w: 1.7, h: 1.9, kind: 'win', lintel: true },
    { u: w / 2, y: 0, w: 1.8, h: 2.6, kind: 'door', col: 0x5a3820, frameCol: WHITE }, { u: w / 2 - 1.7, y: 0.9, w: 0.9, h: 1.9, kind: 'win' }, { u: w / 2 + 1.7, y: 0.9, w: 0.9, h: 1.9, kind: 'win' },
  ];
  const upper = [];
  upper.push({ u: wing / 2, y: gh + 0.8, w: 1.7, h: 1.7, kind: 'win', lintel: true }, { u: w - wing / 2, y: gh + 0.8, w: 1.7, h: 1.7, kind: 'win', lintel: true }, { u: w / 2, y: gh + 0.2, w: 1.8, h: 2.4, kind: 'glassdoor' });
  mass(b, { x0, x1, z0, z1, y0: 0, H: gh + uh, col, ops: { front: [...front, ...upper], back: [...row(w, 4, 1.4, 1.5, 1.0), ...row(w, 4, 1.4, 1.5, gh + 0.8)], left: [...row(d, 3, 1.4, 1.6, 1.0), ...row(d, 3, 1.4, 1.6, gh + 0.8)], right: [...row(d, 3, 1.4, 1.6, 1.0), ...row(d, 3, 1.4, 1.6, gh + 0.8)] }, bands: [gh], bandCol: 0xf1ebdc, plinth: { h: 0.6, col: 0xb8a98a }, parapet: { h: 0.0001 }, pal });
  const Ff = frames(x0, x1, z0, z1).front;
  // portico: 4 round columns, balcony with balusters above, pediment
  const pd = 1.85, cx = [w / 2 - 2.2, w / 2 - 0.75, w / 2 + 0.75, w / 2 + 2.2];
  b.box(x0 + w / 2 - 2.8, 0, z1, x0 + w / 2 + 2.8, 0.25, z1 + pd + 0.2, 0xc7c1b3);
  for (const u of cx) { b.cyl(x0 + u, 0.25, z1 + pd - 0.3, 0.3, 0.3, 0.3, 0xf4efe2, 10); b.cyl(x0 + u, 0.55, z1 + pd - 0.3, 0.22, 0.2, gh - 0.9, 0xf4efe2, 12); b.cyl(x0 + u, gh - 0.35, z1 + pd - 0.3, 0.28, 0.28, 0.2, 0xf4efe2, 10); }
  b.box(x0 + w / 2 - 2.9, gh - 0.15, z1 - 0.05, x0 + w / 2 + 2.9, gh + 0.08, z1 + pd + 0.3, 0xf1ebdc);
  const bf = { ox: x0 + w / 2 - 2.9, oz: z1 + pd + 0.3, ux: 1, uz: 0, dx: 0, dz: 1 };
  balcony(b, { ox: x0 + w / 2 - 2.9, oz: z1 + 0.0, ux: 1, uz: 0, dx: 0, dz: 1 }, 0, 5.8, gh + 0.08, pd + 0.3, { style: 'bars', rail: 0xf4efe2, h: 0.95, slab: 0xf1ebdc });
  b.box(x0 + w / 2 - 2.5, gh + 0.08, z1 + pd - 0.25, x0 + w / 2 - 2.3, gh + 1.0, z1 + pd, 0xf4efe2);
  b.geo(new THREE.CylinderGeometry(0.1, 0.1, 0.1), new THREE.Matrix4(), 0xffffff);
  // roofs: flat central + terracotta hips over the two wings
  const tile = pickc([0xa04a2c, 0x8f4a30, 0x7d4a3a], r), H = gh + uh;
  b.gable(x0, x0 + wing + 0.1, z0, z1, H, 1.9, 'z', tile, 0.45); b.gable(x1 - wing - 0.1, x1, z0, z1, H, 1.9, 'z', tile, 0.45);
  b.gable(x0 + wing - 0.5, x1 - wing + 0.5, z0 + 3, z1 - 3, H, 1.2, 'x', tile, 0.4);
  b.box(x0 + wing + 1.0, H - 0.1, z1 - 0.2, x1 - wing - 1.0, H + 0.04, z1 + pd + 0.45, 0xf1ebdc);
  // chimney + tank
  b.box(x1 - wing / 2 - 0.3, H + 1.2, z0 + 4, x1 - wing / 2 + 0.3, H + 2.8, z0 + 4.6, 0xb08a68); tank(b, w / 2 - 1.2, H - 0.1, z0 + 1.5);
  if (o.plot !== false) boundary(b, w, d, { gate: x0 + 1.2, col: 0xeee3c8, gateCol: 0x2f2a22, h: 2.0 });
};

/** Old Quarter haveli house: tall, narrow, timber bay windows (jharokha), chajja eaves, lattice parapet, brick patches */
T.old_haveli = (b, o) => {
  const r = b.r, w = o.w || 5.6, d = o.d || 11, fl = o.floors || 3, gf = 3.3, fh = 3.0, H = gf + (fl - 1) * fh, x0 = -w / 2, x1 = w / 2, z0 = -d / 2, z1 = d / 2;
  const col = o.col ?? pickc(PAL.old, r), pal = { frame: DARKWOOD, sill: 0xb8aa92 };
  const front = [{ u: w * 0.32, y: 0, w: 1.25, h: 2.3, kind: 'door', col: DARKWOOD, frameCol: 0x2a1a0e }, { u: w * 0.78, y: 1.6, w: 0.5, h: 0.8, kind: 'slit' }];
  for (let f = 1; f < fl; f++) { const y = gf + (f - 1) * fh; front.push({ u: w * 0.78, y: y + 0.8, w: 0.9, h: 1.3, kind: 'win', frame: DARKWOOD }); }
  mass(b, { x0, x1, z0, z1, y0: 0, H, col, ops: { front, back: row(w, 1, 1.0, 1.3, 1.6).concat(row(w, 1, 1.0, 1.3, gf + 0.9), row(w, 1, 1.0, 1.3, gf + fh + 0.9)), left: [], right: [] }, plinth: { h: 0.8, col: 0x8a5b42 }, pal });
  const F = frames(x0, x1, z0, z1).front;
  // exposed brick patches where plaster fell off
  for (let k = 0; k < 4; k++) { const u = r() * (w - 1), y = 0.8 + r() * (H - 2), s = 0.4 + r() * 0.8; if (u > w * 0.32 - 1 && u < w * 0.32 + 1 && y < 2.5) continue; b.lbox(F, u, y, 0.0, u + s, y + s * 0.8, 0.02, BRICK, { j: 0.35 }); }
  // timber bays (jharokha) on floors 1..n-1, supported on corbels
  for (let f = 1; f < fl; f++) {
    const y = gf + (f - 1) * fh + 0.35, bu = w * 0.1, bw = w * 0.52;
    b.lbox(F, bu, y, 0, bu + bw, y + 0.14, 0.75, DARKWOOD);
    for (const u of [bu + 0.2, bu + bw - 0.3]) b.lbox(F, u, y - 0.4, 0, u + 0.1, y, 0.5, DARKWOOD);
    b.lbox(F, bu, y + 0.14, 0.04, bu + bw, y + 1.75, 0.7, 0x2e1b0f);                       // dark opening
    for (let u = bu + 0.05; u < bu + bw; u += 0.2) b.lbox(F, u, y + 0.14, 0.7, u + 0.035, y + 1.75, 0.74, WOOD);   // lattice bars
    for (let yy = y + 0.45; yy < y + 1.7; yy += 0.4) b.lbox(F, bu, yy, 0.7, bu + bw, yy + 0.035, 0.74, WOOD);
    b.lbox(F, bu - 0.05, y + 1.75, -0.02, bu + bw + 0.05, y + 1.9, 0.8, DARKWOOD);
    b.lbox(F, bu, y + 1.9, 0.0, bu + bw, y + 2.05, 0.86, pickc([0x7a3b2a, 0x3e6d5c, DARKWOOD], r));                 // coloured canopy slab
  }
  // chajja (projecting eave) + lattice parapet
  b.lbox(F, -0.15, H - 0.2, 0, w + 0.15, H + 0.0, 0.7, 0x8a5b42); for (let u = 0.2; u < w; u += 1.2) b.lbox(F, u, H - 0.6, 0, u + 0.12, H - 0.2, 0.5, DARKWOOD);
  for (const s of ['front', 'back']) { const fr = frames(x0, x1, z0, z1)[s]; b.lbox(fr, 0, H, -0.2, w, H + 0.25, 0, col); for (let u = 0.05; u < w - 0.15; u += 0.3) b.lbox(fr, u, H + 0.25, -0.2, u + 0.18, H + 0.85, 0, col); b.lbox(fr, 0, H + 0.85, -0.22, w, H + 0.95, 0.02, 0xb8aa92); }
  b.box(x0, H, z0, x0 + 0.2, H + 0.95, z1, col); b.box(x1 - 0.2, H, z0, x1, H + 0.95, z1, col);
  tank(b, x1 - 0.9, H, z0 + 1.5, 0.5); stairHead(b, x0 + 0.4, z0 + 2.8, 1.8, 2.2, H, col);
  b.cyl(x0 + 1.2, H, z0 + 1.0, 0.07, 0.07, 1.2, 0x6a6a6a, 6);   // chimney / vent pipe
};

/** Grey structure: concrete frame under construction, partial brick infill, rebar, scaffolding, material piles */
T.grey_structure = (b, o) => {
  const r = b.r, w = o.w || 9, d = o.d || 14, x0 = -w / 2, x1 = w / 2, z0 = -d / 2, z1 = d / 2, fh = 3.2, done = o.floors || 2, conc = 0x9c9a94, nx = Math.max(2, Math.round(w / 3.6)), nz = Math.max(2, Math.round(d / 3.8));
  b.box(x0 - 0.2, 0, z0 - 0.2, x1 + 0.2, 0.3, z1 + 0.2, 0x8a8880);      // plinth / raft
  for (let f = 0; f < done; f++) {
    const y = 0.3 + f * fh;
    for (let i = 0; i <= nx; i++) for (let k = 0; k <= nz; k++) {
      if (i > 0 && i < nx && k > 0 && k < nz) continue;
      const x = x0 + (w / nx) * i, z = z0 + (d / nz) * k;
      b.box(x - 0.15, y, z - 0.15, x + 0.15, y + fh, z + 0.15, conc, { g: 0.2, j: 0.12 });
    }
    b.box(x0 - 0.2, y + fh - 0.2, z0 - 0.2, x1 + 0.2, y + fh, z1 + 0.2, 0xaaa8a0, { j: 0.1 });      // slab
    // beams under the slab
    for (let i = 0; i <= nx; i++) { const x = x0 + (w / nx) * i; b.box(x - 0.12, y + fh - 0.5, z0, x + 0.12, y + fh - 0.2, z1, conc); }
    // brick infill (bottom floor mostly, upper partly), with window holes left open
    const F = frames(x0, x1, z0, z1);
    const fill = f === 0 ? 1.0 : f === 1 ? 0.5 : 0.1;
    for (const s of ['front', 'back', 'left', 'right']) {
      const fr = F[s], L = fr.L, n = s === 'front' || s === 'back' ? nx : nz, step = L / n;
      for (let i = 0; i < n; i++) {
        if (r() > fill) continue;
        const u0 = i * step + 0.15, u1 = (i + 1) * step - 0.15, hole = r() < 0.7;
        if (hole) { const wu = (u1 - u0) * 0.45, mid = (u0 + u1) / 2; b.lbox(fr, u0, y, -0.2, mid - wu / 2, y + fh - 0.5, 0, BRICK, { j: 0.3, g: 0.2 }); b.lbox(fr, mid + wu / 2, y, -0.2, u1, y + fh - 0.5, 0, BRICK, { j: 0.3, g: 0.2 }); b.lbox(fr, mid - wu / 2, y, -0.2, mid + wu / 2, y + 0.9, 0, BRICK, { j: 0.3 }); b.lbox(fr, mid - wu / 2, y + 2.1, -0.2, mid + wu / 2, y + fh - 0.5, 0, BRICK, { j: 0.3 }); }
        else b.lbox(fr, u0, y, -0.2, u1, y + fh - 0.5, 0, BRICK, { j: 0.3, g: 0.2 });
      }
    }
  }
  // rebar (starter bars) from the top columns + roof slab edge
  const ty = 0.3 + done * fh;
  for (let i = 0; i <= nx; i++) for (let k = 0; k <= nz; k++) { if (i > 0 && i < nx && k > 0 && k < nz) continue; const x = x0 + (w / nx) * i, z = z0 + (d / nz) * k; if (r() < 0.8) for (const [dx, dz] of [[-0.08, -0.08], [0.08, -0.08], [-0.08, 0.08], [0.08, 0.08]]) b.cyl(x + dx, ty, z + dz, 0.012, 0.012, 0.9 + r() * 0.4, 0x6a3b22, 4); }
  // scaffolding on the front: poles + planks
  const sz = z1 + 0.5;
  for (let i = 0; i <= 4; i++) { const x = x0 - 0.3 + i * (w + 0.6) / 4; b.cyl(x, 0, sz, 0.035, 0.035, ty + 1.2, 0x8f8c84, 5); }
  for (let lv = 1; lv <= done + 1; lv++) { const y = lv * 2.0; b.box(x0 - 0.3, y, sz - 0.25, x1 + 0.3, y + 0.06, sz + 0.25, 0xa8844f, { j: 0.2 }); b.box(x0 - 0.3, y, sz - 0.02, x1 + 0.3, y + 0.04, sz + 0.02, 0x8f8c84); }
  // material piles: bricks, sand, cement bags
  for (let i = 0; i < 5; i++) for (let k = 0; k < 3; k++) b.box(x1 + 1.0 + i * 0.26, k * 0.1, z1 + 1.2, x1 + 1.22 + i * 0.26, k * 0.1 + 0.09, z1 + 1.55, BRICK, { j: 0.3 });
  b.geo(new THREE.ConeGeometry(1.4, 1.1, 9), new THREE.Matrix4().makeTranslation(x0 - 1.8, 0.55, z1 + 1.6), 0xc9b98f); b.geo(new THREE.ConeGeometry(0.9, 0.7, 8), new THREE.Matrix4().makeTranslation(x0 - 0.4, 0.35, z1 + 2.4), 0x9d9a90);
  for (let k = 0; k < 6; k++) b.box(x1 - 1.4 + (k % 3) * 0.55, Math.floor(k / 3) * 0.16, z1 + 2.3, x1 - 0.9 + (k % 3) * 0.55, Math.floor(k / 3) * 0.16 + 0.15, z1 + 2.8, 0xb9b3a6, { j: 0.2 });
};

/** Apartment block (5-6 floors), balconies in a grid, stair core, rooftop tanks */
T.apartment = (b, o) => {
  const r = b.r, w = o.w || 16, d = o.d || 14, fl = o.floors || 5, gf = 3.6, fh = 3.1, H = gf + (fl - 1) * fh, x0 = -w / 2, x1 = w / 2, z0 = -d / 2, z1 = d / 2;
  const col = o.col ?? pickc([0xd6d2c6, 0xe2dccb, 0xc9ccc8, 0xd9c8b0], r), acc = pickc([0x4f6f8a, 0x8a4f3c, 0x4d7a62, 0x6b5c8a], r), pal = { frame: 0x2a2d31, sill: 0xe4e0d4 };
  const nb = 4, bw = w / nb, front = [];
  front.push({ u: bw * 0.5, y: 0, w: 2.6, h: 2.5, kind: 'shop', down: 0.45, sign: acc, col: SHUT }, { u: bw * 1.5, y: 0, w: 2.6, h: 2.5, kind: 'shop', down: 0.9, sign: 0xc9a227, col: 0x77806f });
  front.push({ u: bw * 2.5, y: 0, w: 2.8, h: 2.6, kind: 'glassdoor' }, { u: bw * 3.5, y: 0, w: 2.6, h: 2.5, kind: 'shop', down: 0.3, sign: 0xb63a2e, col: SHUT });
  for (let f = 1; f < fl; f++) { const y = gf + (f - 1) * fh; for (let k = 0; k < nb; k++) { if (k === 2) { front.push({ u: bw * 2.5, y: y + 0.9, w: 1.2, h: 1.2, kind: 'win' }); continue; } front.push({ u: bw * (k + 0.5), y: y + 0.2, w: 1.6, h: 2.2, kind: 'glassdoor' }); } }
  const bands = []; for (let f = 1; f < fl; f++) bands.push(gf + (f - 1) * fh);
  mass(b, { x0, x1, z0, z1, y0: 0, H, col, ops: { front, back: Array.from({ length: fl }, (_, f) => row(w, 5, 1.3, 1.3, f === 0 ? 1.4 : gf + (f - 1) * fh + 0.9)).flat(), left: Array.from({ length: fl }, (_, f) => row(d, 3, 1.3, 1.3, f === 0 ? 1.4 : gf + (f - 1) * fh + 0.9)).flat(), right: [] }, bands, bandCol: darken(col, 0.85), plinth: { h: 0.4, col: darken(col, 0.6) }, parapet: { h: 1.0, col, cap: 0xe0dccf }, pal });
  const F = frames(x0, x1, z0, z1).front;
  for (let f = 1; f < fl; f++) for (let k = 0; k < nb; k++) if (k !== 2) balcony(b, F, bw * k + 0.3, bw * (k + 1) - 0.3, gf + (f - 1) * fh, 1.2, { style: (k + f) % 2 ? 'bars' : 'solid', rail: 0x30343a, wall: (k + f) % 3 === 0 ? acc : WHITE });
  b.lbox(F, bw * 2 + 0.15, 0, 0, bw * 3 - 0.15, H + 0.4, 0.06, darken(acc, 0.95));    // coloured stair-core strip
  const y = H; tank(b, x0 + 1.2, y, z0 + 1.5, 0.6); tank(b, x0 + 2.8, y, z0 + 1.5, 0.6); tank(b, x0 + 4.4, y, z0 + 1.5, 0.6);
  stairHead(b, x1 - 4, z0 + 1.2, 3.2, 3.0, y, col); b.box(x0 + 5.5, y, z0 + 5, x0 + 9.5, y + 1.0, z0 + 6.2, 0x6c7378);      // lift motor room / AC plant
  solar(b, x0 + 3, y, z1 - 2.6, 2.4, 1.4); solar(b, x0 + 6, y, z1 - 2.6, 2.4, 1.4); dish(b, x1 - 1.5, y, z1 - 1.2); dish(b, x1 - 2.6, y, z1 - 1.0);
};

/** Farmhouse: low mud-brick house, covered veranda on timber posts, shutters, flat mud roof with drain spout */
T.farmhouse = (b, o) => {
  const r = b.r, w = o.w || 12, d = o.d || 8, x0 = -w / 2, x1 = w / 2, z0 = -d / 2, z1 = d / 2, H = 3.0, col = o.col ?? pickc(PAL.mud, r), pal = { frame: 0x5a3b20, sill: 0x9d8b70 };
  mass(b, { x0, x1, z0, z1, y0: 0, H, t: 0.4, col, ops: { front: [{ u: 2.2, y: 0.8, w: 0.9, h: 1.1, kind: 'win', frame: 0x4a2e18 }, { u: w / 2, y: 0, w: 1.2, h: 2.1, kind: 'door', col: 0x5a3b20, frameCol: 0x3a2412 }, { u: w - 2.2, y: 0.8, w: 0.9, h: 1.1, kind: 'win', frame: 0x4a2e18 }], back: row(w, 3, 0.7, 0.9, 1.2), left: [{ u: d / 2, y: 0.9, w: 0.8, h: 1.0, kind: 'win' }], right: [] }, plinth: { h: 0.5, col: darken(col, 0.7) }, parapet: { h: 0.4, col: darken(col, 1.05), cap: darken(col, 0.95), t: 0.3 }, roofCol: darken(col, 0.8), pal });
  // veranda: timber posts + low flat roof of reeds/straw over mud
  const vz = z1 + 2.2;
  for (let i = 0; i < 5; i++) { const x = x0 + 0.4 + i * (w - 0.8) / 4; b.box(x - 0.1, 0, vz - 0.1, x + 0.1, 2.5, vz + 0.1, WOOD); }
  b.box(x0 - 0.3, 2.5, z1, x1 + 0.3, 2.7, vz + 0.35, 0x7a6038, { j: 0.2 }); b.box(x0 - 0.3, 2.7, z1, x1 + 0.3, 2.86, vz + 0.35, 0x9b8a5f, { j: 0.3 });
  b.box(x0 + 0.2, 0, z1, x1 - 0.2, 0.18, vz + 0.1, darken(col, 0.82), { j: 0.15 });
  // charpai (string bed) under the veranda
  b.box(x0 + 1.5, 0.35, z1 + 0.5, x0 + 3.5, 0.42, z1 + 1.3, 0x7a5a30); for (const [dx, dz] of [[0, 0], [2, 0], [0, 0.8], [2, 0.8]]) b.box(x0 + 1.5 + dx - 0.04 + (dx ? 0.0 : 0.02), 0, z1 + 0.5 + dz - 0.04, x0 + 1.5 + dx + 0.06, 0.36, z1 + 0.5 + dz + 0.06, WOOD);
  b.cyl(x1 + 0.1, 2.0, z0 + 2, 0.06, 0.06, 1.1, 0x5c6063, 6); b.box(x1 + 0.05, 2.9, z0 + 1.7, x1 + 0.9, 3.0, z0 + 2.3, 0x5c6063);       // drain spout
  tank(b, x0 + 1.0, H + 0.1, z0 + 1.0, 0.5, 0x1f4a7a);
};

/** Open cattle shed: corrugated roof on posts, manger, hay */
T.farm_shed = (b, o) => {
  const r = b.r, w = o.w || 9, d = o.d || 5, x0 = -w / 2, x1 = w / 2, z0 = -d / 2, z1 = d / 2;
  b.box(x0 - 0.2, 0, z0 - 0.2, x1 + 0.2, 0.12, z1 + 0.2, 0x7a6a50, { j: 0.2 });
  for (let i = 0; i <= 3; i++) { const x = x0 + i * w / 3; b.box(x - 0.1, 0.1, z1 - 0.2, x + 0.1, 2.9, z1, WOOD); b.box(x - 0.1, 0.1, z0, x + 0.1, 2.5, z0 + 0.2, WOOD); }
  b.box(x0, 0.1, z0, x1, 2.4, z0 + 0.15, darken(0xb99d77, 0.9));
  b.boxR(0, 2.7, 0, w + 0.9, 0.08, d + 1.0, 0.12, 0, 0, 0x8d9aa6); if (!b.lo) for (let i = 0; i < 18; i++) b.boxR(-w / 2 - 0.4 + i * (w + 0.8) / 17, 2.78, 0, 0.12, 0.05, d + 1.0, 0.12, 0, 0, 0x7a8794);
  b.box(x0 + 0.5, 0.1, z1 - 1.2, x1 - 0.5, 0.65, z1 - 0.6, 0x9a8a6e);                         // manger
  for (let k = 0; k < 6; k++) b.box(x0 + 0.6 + k * 1.3, 0.65, z1 - 1.1, x0 + 1.4 + k * 1.3, 0.8, z1 - 0.7, 0xc9ae5a, { j: 0.3 });
};

/** Haystack / wheat-straw stack */
T.haystack = (b, o) => {      // rectangular stack of straw bales (pyramid), NOT round: no rounded-cap shape anywhere
  const r = b.r, bw = 0.9, bh = 0.46, bd = 0.46, nx = 5, nz = 3;
  for (let l = 0; l < 6; l++) {
    const cx = nx - Math.floor(l * 0.8), cz = Math.max(1, nz - Math.floor(l * 0.5));
    for (let i = 0; i < cx; i++) for (let k = 0; k < cz; k++) {
      const x = (i - (cx - 1) / 2) * (bw + 0.02), z = (k - (cz - 1) / 2) * (bd * 2 + 0.02), c = [0xc9ae5a, 0xbfa34f, 0xd2b866][Math.floor(r() * 3)];
      b.box(x - bw / 2, l * (bh + 0.01), z - bd, x + bw / 2, l * (bh + 0.01) + bh, z + bd, c, { j: 0.12 });
      if (!b.lo) { b.box(x - 0.2, l * (bh + 0.01), z - bd - 0.004, x - 0.17, l * (bh + 0.01) + bh, z + bd + 0.004, 0x6b5a2c); b.box(x + 0.17, l * (bh + 0.01), z - bd - 0.004, x + 0.2, l * (bh + 0.01) + bh, z + bd + 0.004, 0x6b5a2c); }
    }
  }
};

/** Shop row: three 2-floor shopfronts with shutters, signboards, awnings and first-floor windows */
T.shop_row = (b, o) => {
  const r = b.r, n = o.n || 3, sw = o.sw || 4.6, w = n * sw, d = o.d || 11, x0 = -w / 2, x1 = w / 2, z0 = -d / 2, z1 = d / 2, gf = 3.5, fh = 3.1, fl = o.floors || 2, H = gf + (fl - 1) * fh;
  const col = o.col ?? pickc(PAL.plaster, r), pal = { frame: 0x30343a };
  const front = [];
  for (let k = 0; k < n; k++) {
    front.push({ u: sw * (k + 0.5), y: 0, w: sw - 0.9, h: 2.8, kind: 'shop', down: pickc([0.15, 0.4, 0.95], r), col: pickc([SHUT, 0x70829a, 0x8a5a4a, 0x6e8a74], r), sign: pickc([0x2b5fa8, 0xb83a2e, 0x2e7d4f, 0xd8a31e, 0x7a3a8a], r) });
    for (let f = 1; f < fl; f++) front.push({ u: sw * (k + 0.5), y: gf + (f - 1) * fh + 0.5, w: 1.6, h: 1.4, kind: 'win', curtain: true, ac: r() < 0.5, grill: r() < 0.4 });
  }
  const bands = []; for (let f = 1; f < fl; f++) bands.push(gf + (f - 1) * fh);
  mass(b, { x0, x1, z0, z1, y0: 0, H, col, ops: { front, back: Array.from({ length: fl }, (_, f) => row(w, n * 2, 1.0, 1.2, f === 0 ? 1.4 : gf + (f - 1) * fh + 0.8)).flat(), left: [], right: [] }, bands, bandCol: darken(col, 0.9), plinth: { h: 0.45, col: darken(col, 0.55) }, parapet: { h: 1.0, col, cap: 0xcdc7b8 }, pal });
  const F = frames(x0, x1, z0, z1).front;
  for (let k = 0; k < n; k++) {     // striped awning over each shop
    if (r() < 0.6) { const aw = pickc([0xb83a2e, 0x2b5fa8, 0x2e7d4f, 0xd8a31e], r); for (let s = 0; s < 8; s++) b.lbox(F, sw * k + 0.45 + s * (sw - 0.9) / 8, 2.95 - s * 0.0, 0.0, sw * k + 0.45 + (s + 1) * (sw - 0.9) / 8, 3.2, 1.1 + 0.0, s % 2 ? aw : 0xf0eee6, { j: 0.03 }); }
  }
  tank(b, x0 + 1.0, H, z0 + 1.4); tank(b, x1 - 1.2, H, z0 + 1.4); stairHead(b, 0, H > 0 ? z0 + 0.4 : 0, 2.0, 2.4, H, col);
  b.box(x0 + w * 0.25, H, z1 - 0.5, x0 + w * 0.55, H + 1.7, z1 - 0.38, pickc([0x2b5fa8, 0xb83a2e, 0xd8a31e], r)); // rooftop hoarding
};

/** Pitched-roof bungalow (modern gable villa): hip roof in dark tile, dormer-like gable, porch */
T.bungalow = (b, o) => {
  const r = b.r, w = o.w || 11, d = o.d || 14, x0 = -w / 2, x1 = w / 2, z0 = -d / 2, z1 = d / 2, gh = 3.3, uh = 3.0, col = o.col ?? pickc([0xece6d6, 0xdcd2b8, 0xc9c6bd, 0xe6d5bd], r), pal = { frame: WHITE };
  const front = [{ u: 2.2, y: 0.9, w: 1.9, h: 1.7, kind: 'win', lintel: true }, { u: w - 2.2, y: 0.9, w: 1.9, h: 1.7, kind: 'win', lintel: true }, { u: w / 2, y: 0, w: 1.5, h: 2.4, kind: 'door', col: 0x4a3322 }, { u: 2.2, y: gh + 0.8, w: 1.9, h: 1.5, kind: 'win' }, { u: w - 2.2, y: gh + 0.8, w: 1.9, h: 1.5, kind: 'win' }, { u: w / 2, y: gh + 0.8, w: 1.5, h: 1.5, kind: 'win' }];
  mass(b, { x0, x1, z0, z1, y0: 0, H: gh + uh, col, ops: { front, back: [...row(w, 3, 1.5, 1.4, 1.0), ...row(w, 3, 1.5, 1.4, gh + 0.9)], left: [...row(d, 2, 1.4, 1.4, 1.0), ...row(d, 2, 1.4, 1.4, gh + 0.9)], right: [...row(d, 2, 1.4, 1.4, 1.0), ...row(d, 2, 1.4, 1.4, gh + 0.9)] }, bands: [gh], bandCol: WHITE, plinth: { h: 0.5, col: darken(col, 0.55) }, parapet: { h: 0.0001 }, pal });
  const H = gh + uh, tile = pickc([0x4a4d52, 0x6b3c2e, 0x56483f], r);
  b.gable(x0, x1, z0, z1, H, 2.6, 'x', tile, 0.6);
  const Fr = frames(x0, x1, z0, z1).front;
  b.box(x0 + w / 2 - 1.8, 2.7, z1, x0 + w / 2 + 1.8, 2.95, z1 + 1.6, WHITE); b.box(x0 + w / 2 - 1.8, 0, z1 + 1.4, x0 + w / 2 - 1.62, 2.7, z1 + 1.6, WHITE); b.box(x0 + w / 2 + 1.62, 0, z1 + 1.4, x0 + w / 2 + 1.8, 2.7, z1 + 1.6, WHITE);
  b.gable(x0 + w / 2 - 1.8, x0 + w / 2 + 1.8, z1, z1 + 1.7, 2.95, 0.7, 'x', tile, 0.15);
  b.box(x1 - 2.2, H + 1.6, z0 + 3, x1 - 1.6, H + 3.4, z0 + 3.6, 0xb08a68);
  if (o.plot !== false) boundary(b, w, d, { gate: x0 + 1.5, col: 0xe2dac6 });
};

export const HOUSE_TYPES = {
  west_row:       { name: 'West Quarter row house (3-4 floors)', district: 'west',  w: [5.5, 8], d: [11, 15], floors: [3, 4] },
  old_haveli:     { name: 'Old Quarter timber-bay house',         district: 'old',   w: [4.8, 6.4], d: [9, 13], floors: [2, 3] },
  shop_row:       { name: 'Shop row (3 shops + flat above)',      district: 'bazaar', w: [13, 15], d: [10, 12], floors: [2, 3] },
  crest_modern:   { name: 'Crestview modern villa',               district: 'crest', w: [10, 14], d: [15, 19], floors: [2, 2] },
  crest_classic:  { name: 'Crestview classic kothi',              district: 'crest', w: [12, 15], d: [16, 20], floors: [2, 2] },
  bungalow:       { name: 'Pitched-roof bungalow',                district: 'crest', w: [10, 12], d: [13, 16], floors: [2, 2] },
  apartment:      { name: 'Apartment block (5 floors)',           district: 'crest', w: [14, 18], d: [12, 15], floors: [5, 6] },
  grey_structure: { name: 'Grey structure (under construction)',  district: 'crest', w: [8, 11], d: [12, 15], floors: [2, 3] },
  farmhouse:      { name: 'Farm house (mud brick)',               district: 'farm',  w: [10, 13], d: [7, 9], floors: [1, 1] },
  farm_shed:      { name: 'Cattle shed',                          district: 'farm',  w: [8, 11], d: [4.5, 6], floors: [1, 1] },
  haystack:       { name: 'Hay bale stack',                          district: 'farm',  w: [3.6, 5], d: [3.6, 5], floors: [1, 1] },
};

export function buildHouse(type, o = {}) {
  const b = new HB(o.seed ?? 1, o.lod ?? 0);
  T[type](b, o);
  return b.build();
}

const MAT = () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0 });
export function catalogue(lod = 0) {
  const mat = MAT(), out = [];
  const seeds = { west_row: [3, 5], old_haveli: [2, 4], crest_modern: [4, 9], crest_classic: [2, 6], apartment: [1, 3], bungalow: [2, 3], shop_row: [1, 2] };
  for (const id of Object.keys(HOUSE_TYPES)) {
    const ht = HOUSE_TYPES[id], s = (seeds[id] || [1])[0];
    const g = buildHouse(id, { seed: s, lod, w: (ht.w[0] + ht.w[1]) / 2, d: (ht.d[0] + ht.d[1]) / 2, floors: ht.floors[0] });
    const grp = new THREE.Group(); const m = new THREE.Mesh(g, mat); m.castShadow = true; m.receiveShadow = true; grp.add(m);
    out.push({ id, name: ht.name, sub: Math.round(g.attributes.position.count / 3) + ' tris', group: grp, size: 18 });
  }
  return out;
}
export const WALL_PAL = {
  west_row: PAL.plaster, shop_row: PAL.plaster, old_haveli: PAL.old, farmhouse: PAL.mud, crest_modern: PAL.modern,
  crest_classic: [0xf0e6cc, 0xe9d7b0, 0xe8c9a8, 0xf2eee2], apartment: [0xd6d2c6, 0xe2dccb, 0xc9ccc8, 0xd9c8b0],
  bungalow: [0xece6d6, 0xdcd2b8, 0xc9c6bd, 0xe6d5bd], grey_structure: [0x9c9a94], farm_shed: [0xb99d77],
};
export { HB as MeshBuilder };
