import * as THREE from 'three';
import { collect, M4, clump, limb, tube, rng, hash3, leafCards } from './TreeKit.js';

/**
 * Regional tree species (fictional-map belt). Every species = ONE merged, vertex-coloured geometry
 * (same format as Trees.js, drawn as InstancedMesh). lod 0 = near (~0.4-1.6k tris), lod 1 = far (~4x lighter).
 * Original shapes built from primitives; heights are real-world metres so they sit correctly next to houses.
 */
export const SPECIES_META = {
  neem:       { name: 'Neem',                 h: 10, w: 10, solidR: 0.45 },
  shisham:    { name: 'Shisham (Tahli)',      h: 13, w: 7,  solidR: 0.35 },
  kikar:      { name: 'Kikar (acacia)',       h: 7,  w: 8,  solidR: 0.30 },
  eucalyptus: { name: 'Safeda (eucalyptus)',  h: 16, w: 4,  solidR: 0.28 },
  ashoka:     { name: 'Ashok (columnar)',     h: 11, w: 3.8, solidR: 0.28 },
  datepalm:   { name: 'Khajoor (date palm)',  h: 11, w: 6,  solidR: 0.40 },
  fanpalm:    { name: 'Fan palm',             h: 14, w: 4,  solidR: 0.28 },
  banyan:     { name: 'Bargad (banyan)',      h: 12, w: 18, solidR: 1.1 },
  mango:      { name: 'Aam (mango)',          h: 11, w: 10, solidR: 0.45 },
  poplar:     { name: 'Poplar (row tree)',    h: 18, w: 3,  solidR: 0.22 },
  gulmohar:   { name: 'Gulmohar (red bloom)', h: 9,  w: 9,  solidR: 0.40 },
  amaltas:    { name: 'Amaltas (yellow bloom)', h: 8, w: 6, solidR: 0.30 },
  bougain_m:  { name: 'Bougainvillea (pink)', h: 2.4, w: 3, solidR: 0, noSolid: true },
  bougain_w:  { name: 'Bougainvillea (white)', h: 2.4, w: 3, solidR: 0, noSolid: true },
  hedge:      { name: 'Clipped hedge',        h: 1.1, w: 2.4, solidR: 0, noSolid: true },
  bamboo:     { name: 'Bamboo clump',         h: 7,  w: 3,  solidR: 0.6 },
  dead:       { name: 'Dead tree',            h: 7,  w: 5,  solidR: 0.28 },
};

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

let CARDS = false;   // leaf cards on every crown clump (only the near, full-detail trees of the v2 map ask for them)
function foliage(t, LO, x, y, z, rx, ry, rz, o, seed, big, small, isSat = false) {
  if (!LO && !isSat && o.sat) for (let k = 0; k < o.sat; k++) {   // satellite lumps break up the round silhouette
    const a = hash3(seed, k, 1, 7) * 6.28, e = (hash3(seed, k, 2, 7) - 0.3) * 0.9;
    foliage(t, LO, x + Math.cos(a) * rx * 0.85, y + e * ry, z + Math.sin(a) * rz * 0.85, rx * 0.52, ry * 0.55, rz * 0.52, o, seed * 3 + k + 1, big, small, true);
  }
  const cardK = CARDS ? 0.5 : 1;   // under leaf cards the core is rounder and smaller, the cards form the outline
  const g = clump(LO ? 0 : (o.detail ?? 1), seed, (big ?? o.big ?? 0.32) * cardK, (small ?? o.small ?? 0.22) * cardK);
  const cf = (c, px, py, pz) => {
    const rel = clamp((py - (y - ry)) / (2 * ry), 0, 1);
    const j = hash3(px * 3, py * 3, pz * 3, seed);
    const patch = Math.abs(Math.sin(px * 1.7 + pz * 1.3 + seed));
    let h = o.h + j * (o.hj ?? 0.04) + patch * 0.02, s = o.s + patch * 0.1, l = o.l0 + rel * (o.l1 - o.l0) + j * 0.05 + patch * 0.03;
    const bc = o.bloom ? (o.bloom.cell ?? 1.6) : 1.6;
    if (o.bloom && hash3(Math.floor(px * bc), Math.floor(py * bc), Math.floor(pz * bc), seed + 9) < o.bloom.p) { h = o.bloom.h + j * 0.02; s = o.bloom.s; l = o.bloom.l + j * 0.08; }
    c.setHSL(h, s, l);
  };
  t.push(g, M4(x, y, z, rx * (CARDS ? 0.88 : 1), ry * (CARDS ? 0.88 : 1), rz * (CARDS ? 0.88 : 1), 0, seed * 1.7, 0), CARDS ? (c, px, py, pz) => { cf(c, px, py, pz); if (o.bloom) c.setHSL(o.h, o.s, o.l0 + 0.03); c.multiplyScalar(0.6); } : cf, true);   // with cards the clump is only the shadowed core
  if (CARDS) {
    const size = o.leaf ?? 0.5, area = 4 * Math.PI * Math.pow((Math.pow(rx * ry, 1.6) + Math.pow(ry * rz, 1.6) + Math.pow(rx * rz, 1.6)) / 3, 1 / 1.6);
    const n = clamp(Math.round(1.7 * area / (size * size)), 10, 150);
    t.push(leafCards(seed * 13 + 5, x, y, z, rx, ry, rz, n, size * 0.5), new THREE.Matrix4(), (c, px, py, pz) => { cf(c, px, py, pz); c.offsetHSL(0, 0, 0.03); }, false);
  }
}

const barkFn = (h, s, l, rough = 0.05) => (c, x, y, z, vi) => { const j = hash3(x * 5, y * 4, z * 5, 3); c.setHSL(h, s + j * 0.08, l + j * rough + Math.min(0.06, y * 0.006)); };

/** curved tube trunk; pts [[x,y,z]...], radii[] */
function trunk(t, pts, radii, radial, color) { t.push(tube(pts, radii, radial), new THREE.Matrix4(), color, true); }

/** palm frond: a tapered, notched, drooping double strip along +z (origin at the stem) */
function frond(len, wid, segs, droop, notch = true) {
  const P = [], I = [];
  for (let i = 0; i <= segs; i++) {
    const u = i / segs, z = u * len, y = -droop * u * u * len * 0.5 + 0.03 * Math.sin(u * 3);
    const w = wid * Math.sin(Math.PI * Math.min(1, 0.12 + u * 0.88)) * (1 - 0.35 * u) * (notch && i % 2 ? 0.62 : 1);
    P.push(-w, y - 0.07 * w, z, 0, y + 0.06 * w, z, w, y - 0.07 * w, z);
  }
  for (let i = 0; i < segs; i++) { const a = i * 3; I.push(a, a + 3, a + 1, a + 1, a + 3, a + 4, a + 1, a + 4, a + 2, a + 2, a + 4, a + 5); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); return g;
}

/** fan-palm leaf: stalk + spiky half-disc, drooping outward (along +z) */
function fan(R, spikes, droop) {
  const P = [0, 0, 0], I = [];
  const n = spikes * 2;
  for (let i = 0; i <= n; i++) {
    const a = -1.15 + (i / n) * 2.3, r = R * (i % 2 ? 0.62 : 1);
    const x = Math.sin(a) * r, zz = Math.cos(a) * r;
    P.push(x, -droop * zz * zz * 0.18 - Math.abs(x) * 0.12, zz);
  }
  for (let i = 0; i < n; i++) I.push(0, 1 + i, 2 + i);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); return g;
}

export function makeSpeciesGeos(lod = 0, opts = {}) {
  const LO = lod > 0, out = {};
  CARDS = !!opts.cards && !LO;
  const rnd = (s) => rng(s);

  // ---------------- neem: short thick trunk, wide dark rounded crown
  {
    const t = collect(), r = rnd(11);
    trunk(t, [[0, -0.2, 0], [0.05, 1.0, 0.03], [0.1, 2.0, 0], [0.12, 2.9, -0.05]], [0.66, 0.48, 0.4, 0.36], LO ? 6 : 9, barkFn(0.075, 0.18, 0.15, 0.06));
    for (let k = 0; k < (LO ? 3 : 5); k++) { const a = k * 1.26 + 0.3; t.push(limb([Math.cos(a) * 1.0, -0.45, Math.sin(a) * 1.0], 0.22, 0.05, 5), M4(0, 0.5, 0), barkFn(0.075, 0.18, 0.14), true); }
    const o = { h: 0.255, s: 0.5, l0: 0.08, l1: 0.27, sat: 2 };
    for (let k = 0; k < 5; k++) {
      const a = k * 1.2566 + r() * 0.4, d = 2.9 + r() * 0.5, y = 5.4 + r() * 0.7;
      t.push(limb([Math.cos(a) * d * 0.85, y - 2.8 - 1.3, Math.sin(a) * d * 0.85], 0.2, 0.07, 5), M4(0.12, 2.8, -0.05), barkFn(0.075, 0.18, 0.15), true);
      foliage(t, LO, Math.cos(a) * d, y, Math.sin(a) * d, 2.4, 1.8, 2.4, o, k * 7 + 1);
      foliage(t, LO, Math.cos(a + 0.6) * (d + 1.6), y - 0.9, Math.sin(a + 0.6) * (d + 1.6), 1.7, 1.3, 1.7, o, k * 7 + 4);
    }
    foliage(t, LO, 0, 7.6, 0, 2.8, 2.1, 2.8, o, 99);
    out.neem = t.build();
  }
  // ---------------- shisham: straight trunk, three upright leaders, open light-green crown
  {
    const t = collect(), r = rnd(23);
    trunk(t, [[0, -0.1, 0], [0.12, 1.2, 0.05], [-0.05, 2.4, 0.1], [0.05, 3.4, 0]], [0.4, 0.3, 0.25, 0.22], LO ? 6 : 8, barkFn(0.085, 0.18, 0.11, 0.04));
    const o = { h: 0.2, s: 0.5, l0: 0.13, l1: 0.34, hj: 0.05, sat: 1 };
    for (let k = 0; k < 3; k++) {
      const a = k * 2.094 + 0.5, lx = Math.cos(a), lz = Math.sin(a);
      const pts = [[0.05, 3.3, 0], [lx * 0.7, 5.3, lz * 0.7], [lx * 1.3, 7.6, lz * 1.3], [lx * 1.6, 10.4, lz * 1.6]];
      trunk(t, pts, [0.2, 0.14, 0.1, 0.05], 5, barkFn(0.09, 0.14, 0.22));
      for (let j = 0; j < 3; j++) {
        const y = 5.8 + j * 2.1 + r() * 0.5, f = [0.7, 1.3, 1.6][j] * 1.0;
        foliage(t, LO, lx * f + (r() - 0.5) * 0.8, y, lz * f + (r() - 0.5) * 0.8, 1.5 - j * 0.1, 1.2, 1.5 - j * 0.1, o, k * 5 + j * 2 + 3);
      }
    }
    foliage(t, LO, 0.1, 11.2, 0, 1.3, 1.1, 1.3, o, 77);
    out.shisham = t.build();
  }
  // ---------------- kikar: twisted dark trunk, flat umbrella
  {
    const t = collect(), r = rnd(31);
    trunk(t, [[0, -0.1, 0], [0.35, 1.3, 0.1], [-0.15, 2.6, 0.45], [0.4, 3.6, 0.2], [0.2, 4.5, -0.3]], [0.36, 0.28, 0.23, 0.19, 0.16], LO ? 5 : 7, barkFn(0.06, 0.22, 0.08, 0.05));
    const o = { h: 0.235, s: 0.32, l0: 0.11, l1: 0.27, hj: 0.04 };
    const top = [0.2, 4.4, -0.3];
    for (let k = 0; k < 6; k++) {
      const a = k * 1.047 + r() * 0.3, d = 2.8 + r() * 1.0;
      t.push(limb([Math.cos(a) * d * 0.8, 1.3 + r() * 0.5, Math.sin(a) * d * 0.8], 0.14, 0.04, 4), M4(top[0], top[1], top[2]), barkFn(0.06, 0.22, 0.08), true);
      foliage(t, LO, top[0] + Math.cos(a) * d, 5.6 + r() * 0.5, top[2] + Math.sin(a) * d, 2.1, 0.8, 2.1, o, k * 3 + 2, 0.3, 0.3);
    }
    foliage(t, LO, top[0], 6.4, top[2], 2.6, 0.9, 2.6, o, 55);
    out.kikar = t.build();
  }
  // ---------------- eucalyptus: tall pale trunk, small drooping crown on top
  {
    const t = collect(), r = rnd(41);
    const pts = [], rad = [];
    for (let i = 0; i <= 7; i++) { const y = i * 2.1; pts.push([0.35 * Math.sin(i * 0.9), y, 0.25 * Math.cos(i * 0.7)]); rad.push(0.3 - i * 0.026); }
    t.push(tube(pts, rad, LO ? 5 : 7), new THREE.Matrix4(), (c, x, y, z) => {
      const band = hash3(Math.floor(y * 2.2), Math.round(x * 3), 0, 5), j = hash3(x * 9, y * 3, z * 9, 2);
      if (y < 1.6) c.setHSL(0.08, 0.3, 0.2 + j * 0.06); else c.setHSL(0.11 + band * 0.04, 0.1 + band * 0.14, 0.42 + band * 0.22 + j * 0.05);
    }, true);
    const o = { h: 0.30, s: 0.28, l0: 0.12, l1: 0.30, hj: 0.05, big: 0.4 };
    const cx = pts[6][0], cz = pts[6][2];
    for (let k = 0; k < (LO ? 6 : 9); k++) {
      const a = k * 0.8 + r(), d = 0.5 + r() * 1.3, y = 9.8 + r() * 4.6;
      t.push(limb([Math.cos(a) * d, 1.4 + r(), Math.sin(a) * d], 0.07, 0.02, 4), M4(pts[5][0], 10.2 + (k % 3) * 0.7, pts[5][2]), barkFn(0.1, 0.12, 0.4), true);
      foliage(t, LO, cx + Math.cos(a) * d, y, cz + Math.sin(a) * d, 0.95, 2.1, 0.95, o, k * 5 + 1);
      if (!LO) foliage(t, LO, cx + Math.cos(a) * d * 1.5, y - 1.1, cz + Math.sin(a) * d * 1.5, 0.6, 1.3, 0.6, o, k * 5 + 3);
    }
    out.eucalyptus = t.build();
  }
  // ---------------- ashoka: very dark narrow tear-drop
  {
    const t = collect();
    trunk(t, [[0, -0.1, 0], [0, 1.3, 0], [0, 2.8, 0]], [0.28, 0.22, 0.18], 6, barkFn(0.07, 0.2, 0.14));
    const prof = []; const N = LO ? 7 : 12;
    for (let i = 0; i <= N; i++) { const u = i / N; prof.push(new THREE.Vector2(Math.max(0.02, 1.9 * Math.pow(Math.sin(Math.PI * Math.pow(u, 0.72)), 0.9)), 1.4 + u * 9.6)); }
    const g = new THREE.LatheGeometry(prof, LO ? 8 : 14);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const k = 1 + (hash3(p.getX(i) * 4, p.getY(i) * 3, p.getZ(i) * 4, 8) - 0.5) * 0.3; p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k); }
    t.push(g, M4(0, 0, 0), (c, x, y, z) => { const u = (y - 1.4) / 9.6, j = hash3(x * 4, y * 4, z * 4, 2); c.setHSL(0.31 + j * 0.03, 0.55, 0.08 + u * 0.14 + j * 0.05 + Math.abs(Math.sin(x * 3 + y)) * 0.03); }, true);
    out.ashoka = t.build();
  }
  // ---------------- date palm
  {
    const t = collect(), r = rnd(53);
    const pts = [], rad = [], step = LO ? 2.4 : 0.32, H = 9.4;
    for (let y = -0.2, i = 0; y <= H + 0.01; y += step, i++) { pts.push([0.45 * (y / H) * (y / H), y, 0]); rad.push((y < 0.8 ? 0.5 - y * 0.12 : 0.4) * (LO ? 1 : (i % 2 ? 1.07 : 0.97))); }
    t.push(tube(pts, rad, LO ? 6 : 9), new THREE.Matrix4(), (c, x, y, z, vi) => { const j = hash3(x * 9, y * 9, z * 9, 3); c.setHSL(0.075, 0.28 + j * 0.1, 0.2 + (Math.floor(y / 0.32) % 2) * 0.04 + j * 0.05); }, true);
    const top = [0.45, H, 0];
    t.push(new THREE.IcosahedronGeometry(0.62, LO ? 0 : 1), M4(top[0], top[1] - 0.15, 0, 1, 0.8, 1), (c) => c.setHSL(0.085, 0.4, 0.17), true);
    const nf = LO ? 14 : 28;
    for (let f = 0; f < nf; f++) {
      const a = f * 2.399, u = f / nf, el = 0.95 - u * 1.55 + (r() - 0.5) * 0.12;     // young fronds point up, old ones droop
      const len = 3.7 + r() * 0.8 + (1 - u) * 0.3;
      const g = frond(len, 0.95 - u * 0.15, LO ? 5 : 9, 0.6 + (1 - Math.abs(el)) * 0.5);
      t.push(g, M4(top[0], top[1], top[2], 1, 1, 1, -el, a, 0), (c, x, y, z, vi) => { const j = hash3(x * 6, y * 6, z * 6, f); c.setHSL(0.26 + j * 0.03, 0.3 + (1 - u) * 0.08, 0.15 + (1 - u) * 0.07 + j * 0.05 + (y - top[1]) * 0.012); });
    }
    if (!LO) for (let k = 0; k < 3; k++) { const a = k * 2.1 + 0.4; t.push(new THREE.IcosahedronGeometry(0.28, 0), M4(top[0] + Math.cos(a) * 0.75, top[1] - 0.75, Math.sin(a) * 0.75, 1, 1.5, 1), (c) => c.setHSL(0.07, 0.7, 0.32), true); }
    out.datepalm = t.build();
  }
  // ---------------- fan palm (washingtonia)
  {
    const t = collect(), r = rnd(61);
    const pts = [], rad = [], H = 12.3;
    for (let i = 0; i <= (LO ? 4 : 10); i++) { const u = i / (LO ? 4 : 10); pts.push([0.35 * u * u, u * H, 0.1 * u]); rad.push(0.34 - u * 0.12 + (LO ? 0 : (i % 2 ? 0.02 : 0))); }
    t.push(tube(pts, rad, LO ? 6 : 8), new THREE.Matrix4(), (c, x, y, z) => { const j = hash3(x * 7, y * 7, z * 7, 3); c.setHSL(0.09, 0.16 + j * 0.06, 0.15 + (Math.floor(y / 0.35) % 2) * 0.03 + j * 0.06); }, true);
    const top = pts[pts.length - 1];
    t.push(new THREE.CylinderGeometry(0.95, 0.28, 2.0, LO ? 6 : 9, 1, true), M4(top[0], top[1] - 0.8, top[2]), (c, x, y, z) => { const j = hash3(x * 5, y * 5, z * 5, 4); c.setHSL(0.09, 0.35, 0.22 + j * 0.12); }, true);   // hanging dead-frond skirt
    const nf = LO ? 10 : 18;
    for (let f = 0; f < nf; f++) {
      const a = f * 2.399, ring = f % 3, el = 0.75 - ring * 0.45 + (r() - 0.5) * 0.15;
      t.push(limb([0, 0.55 * Math.sin(el + 0.5), 1.5], 0.04, 0.025, 3), M4(top[0], top[1], top[2], 1, 1, 1, 0, a, 0), barkFn(0.1, 0.3, 0.22), true);
      t.push(fan(2.9, LO ? 5 : 8, 0.9 + ring * 0.4), M4(top[0] + Math.sin(a) * 1.5, top[1] + 0.15 + ring * -0.12, top[2] + Math.cos(a) * 1.5, 1, 1, 1, -el * 0.55, a, 0), (c, x, y, z) => { const j = hash3(x * 6, y * 6, z * 6, f); c.setHSL(0.27 + j * 0.03, 0.42, 0.17 + j * 0.07 + (y - top[1]) * 0.02); });
    }
    out.fanpalm = t.build();
  }
  // ---------------- banyan: massive, aerial roots
  {
    const t = collect(), r = rnd(71);
    trunk(t, [[0, -0.3, 0], [0.1, 1.2, 0], [0, 2.6, 0.1], [0.1, 3.8, 0]], [1.25, 0.9, 0.85, 0.8], LO ? 8 : 12, barkFn(0.08, 0.1, 0.24, 0.06));
    for (let k = 0; k < 6; k++) { const a = k * 1.047; t.push(limb([Math.cos(a) * 1.4, -0.8, Math.sin(a) * 1.4], 0.4, 0.08, 5), M4(0, 0.9, 0), barkFn(0.08, 0.1, 0.22), true); }
    const o = { h: 0.27, s: 0.45, l0: 0.08, l1: 0.25, sat: 2 };
    for (let k = 0; k < 8; k++) {
      const a = k * 0.785 + r() * 0.3, d = 5.2 + r() * 2.2, y = 7.6 + r() * 1.2;
      t.push(limb([Math.cos(a) * d * 0.8, y - 3.8 - 1.6, Math.sin(a) * d * 0.8], 0.4, 0.1, 5), M4(0, 3.8, 0), barkFn(0.08, 0.1, 0.22), true);
      foliage(t, LO, Math.cos(a) * d, y, Math.sin(a) * d, 3.6, 2.0, 3.6, o, k * 3 + 1);
      if (k % 2 === 0) {   // aerial root hanging to the ground (root pillar)
        const rx = Math.cos(a) * d * 0.95, rz = Math.sin(a) * d * 0.95;
        t.push(limb([0, -(y - 3.0), 0], 0.34, 0.24, 6), M4(rx, y - 3.0, rz), barkFn(0.08, 0.12, 0.26), true);
      }
    }
    foliage(t, LO, 0, 9.6, 0, 4.4, 2.3, 4.4, o, 91);
    for (let k = 0; k < (LO ? 3 : 8); k++) { const a = r() * 6.28, d = 1.5 + r() * 4; t.push(limb([0, -3.6, 0], 0.03, 0.025, 3), M4(Math.cos(a) * d, 7.2, Math.sin(a) * d), barkFn(0.08, 0.12, 0.3), true); }
    out.banyan = t.build();
  }
  // ---------------- mango: dense glossy rounded crown
  {
    const t = collect(), r = rnd(81);
    trunk(t, [[0, -0.2, 0], [0.05, 0.9, 0], [0.12, 1.8, 0.05]], [0.55, 0.45, 0.4], LO ? 6 : 9, barkFn(0.06, 0.2, 0.12, 0.05));
    const o = { h: 0.29, s: 0.5, l0: 0.06, l1: 0.22, bloom: { h: 0.035, s: 0.45, l: 0.26, p: 0.025 }, sat: 2 };
    for (let k = 0; k < 6; k++) {
      const a = k * 1.047 + r() * 0.3, d = 2.3 + r() * 0.7, y = 4.8 + r() * 1.5;
      t.push(limb([Math.cos(a) * d * 0.8, y - 1.8 - 1.4, Math.sin(a) * d * 0.8], 0.2, 0.07, 5), M4(0.12, 1.8, 0.05), barkFn(0.06, 0.2, 0.12), true);
      foliage(t, LO, Math.cos(a) * d, y, Math.sin(a) * d, 2.4, 2.0, 2.4, o, k * 5 + 2);
    }
    foliage(t, LO, 0, 7.8, 0, 3.0, 2.6, 3.0, o, 33);
    foliage(t, LO, 0, 5.0, 0, 2.6, 1.8, 2.6, o, 34);
    out.mango = t.build();
  }
  // ---------------- poplar: slim columnar row tree
  {
    const t = collect(), r = rnd(91);
    trunk(t, [[0, -0.1, 0], [0.05, 3, 0], [0, 6, 0.05], [0.05, 9, 0]], [0.22, 0.17, 0.13, 0.1], 5, barkFn(0.1, 0.1, 0.3, 0.05));
    const o = { h: 0.235, s: 0.55, l0: 0.14, l1: 0.36 };
    for (let k = 0; k < 7; k++) { const y = 4.2 + k * 2.1; foliage(t, LO, (r() - 0.5) * 0.5, y, (r() - 0.5) * 0.5, 1.25 - Math.abs(k - 3) * 0.1, 2.0, 1.25 - Math.abs(k - 3) * 0.1, o, k * 3 + 2); }
    out.poplar = t.build();
  }
  // ---------------- gulmohar (red bloom) and amaltas (yellow bloom): wide flat crown
  for (const [name, bloom, seed, ht] of [['gulmohar', { h: 0.012, s: 0.9, l: 0.42, p: 0.4 }, 101, 3.0], ['amaltas', { h: 0.145, s: 0.92, l: 0.5, p: 0.28 }, 111, 2.4]]) {
    const t = collect(), r = rnd(seed), W = name === 'gulmohar' ? 1 : 0.72;
    trunk(t, [[0, -0.2, 0], [0.1, 1.2, 0], [0, ht, 0.1]], [0.52, 0.4, 0.34], LO ? 6 : 8, barkFn(0.07, 0.15, 0.2, 0.05));
    const o = { h: 0.255, s: 0.5, l0: 0.12, l1: 0.3, bloom, sat: 1 };
    for (let k = 0; k < 6; k++) {
      const a = k * 1.047 + r() * 0.4, d = 3.0 * W + r() * 0.8, y = ht + 2.3 + r() * 0.6;
      t.push(limb([Math.cos(a) * d * 0.8, y - ht - 1.0, Math.sin(a) * d * 0.8], 0.15, 0.05, 4), M4(0, ht, 0), barkFn(0.07, 0.15, 0.2), true);
      foliage(t, LO, Math.cos(a) * d, y, Math.sin(a) * d, 2.3 * W + 0.4, 1.2, 2.3 * W + 0.4, o, k * 4 + 3);
    }
    foliage(t, LO, 0, ht + 3.4, 0, 2.7 * W + 0.3, 1.4, 2.7 * W + 0.3, o, 66);
    if (name === 'amaltas' && !LO) for (let k = 0; k < 14; k++) { const a = r() * 6.28, d = 1 + r() * 2.8; t.push(limb([0, -1.0 - r() * 0.7, 0], 0.03, 0.015, 3), M4(Math.cos(a) * d, ht + 2.4 + r() * 0.5, Math.sin(a) * d), (c, x, y) => c.setHSL(0.14, 0.9, 0.5 + (y % 0.2)), true); }
    out[name] = t.build();
  }
  // ---------------- bougainvillea mounds
  for (const [name, bloom, seed] of [['bougain_m', { h: 0.93, s: 0.78, l: 0.42, p: 0.6, cell: 3.4 }, 121], ['bougain_w', { h: 0.1, s: 0.2, l: 0.86, p: 0.5, cell: 3.4 }, 131]]) {
    const t = collect(), r = rnd(seed), o = { h: 0.27, s: 0.5, l0: 0.14, l1: 0.3, bloom, big: 0.3, small: 0.3, detail: 2, leaf: 0.3 };
    for (let k = 0; k < 6; k++) { const a = k * 1.05 + r(), d = 0.3 + r() * 0.7; foliage(t, LO, Math.cos(a) * d, 0.8 + r() * 0.7, Math.sin(a) * d, 0.8 + r() * 0.3, 0.65 + r() * 0.25, 0.8 + r() * 0.3, o, k * 5 + 1); }
    out[name] = t.build();
  }
  // ---------------- clipped hedge (2.4 m long, tile it along a wall)
  {
    const t = collect(), o = { h: 0.285, s: 0.55, l0: 0.14, l1: 0.3, big: 0.12, small: 0.12 };
    for (let k = 0; k < 3; k++) foliage(t, LO, (k - 1) * 0.85, 0.5, 0, 0.6, 0.55, 0.5, o, k * 3 + 1);
    out.hedge = t.build();
  }
  // ---------------- bamboo clump
  {
    const t = collect(), r = rnd(141);
    for (let k = 0; k < (LO ? 6 : 10); k++) {
      const a = r() * 6.28, d = 0.15 + r() * 0.5, lean = 0.12 + r() * 0.2, H = 5.5 + r() * 2.8;
      const pts = [[0, 0, 0], [lean * 0.4 * Math.cos(a) * H * 0.3, H * 0.35, lean * 0.4 * Math.sin(a) * H * 0.3], [lean * Math.cos(a) * H * 0.6, H * 0.7, lean * Math.sin(a) * H * 0.6], [lean * 1.3 * Math.cos(a) * H * 0.9, H, lean * 1.3 * Math.sin(a) * H * 0.9]];
      t.push(tube(pts, [0.06, 0.05, 0.04, 0.025], 5), M4(Math.cos(a) * d, 0, Math.sin(a) * d), (c, x, y) => c.setHSL(0.19 + (Math.floor(y / 0.5) % 2) * 0.02, 0.5, 0.3 + (Math.floor(y / 0.5) % 2) * -0.07), true);
      const tp = pts[3];
      for (let j = 0; j < 3; j++) foliage(t, true, Math.cos(a) * d + tp[0] + (j - 1) * 0.3, tp[1] - 0.5 - j * 0.9, Math.sin(a) * d + tp[2], 0.65, 0.22, 0.4, { h: 0.235, s: 0.55, l0: 0.17, l1: 0.3 }, k * 7 + j);
    }
    out.bamboo = t.build();
  }
  // ---------------- dead tree (zombie wasteland)
  {
    const t = collect(), r = rnd(151);
    const col = barkFn(0.08, 0.08, 0.2, 0.05);
    const grow = (x, y, z, dir, len, rad, depth) => {
      const end = [dir[0] * len, dir[1] * len, dir[2] * len];
      t.push(limb(end, rad, rad * 0.6, depth > 1 ? 6 : 4), M4(x, y, z), col, true);
      if (depth <= 0) return;
      const nx = x + end[0], ny = y + end[1], nz = z + end[2], kids = depth > 2 ? 3 : 2;
      for (let k = 0; k < kids; k++) {
        const a = r() * 6.28, sp = 0.5 + r() * 0.5;
        const d = new THREE.Vector3(dir[0] + Math.cos(a) * sp, dir[1] * 0.8 + 0.35, dir[2] + Math.sin(a) * sp).normalize();
        grow(nx, ny, nz, [d.x, d.y, d.z], len * (0.66 + r() * 0.12), rad * 0.62, depth - 1);
      }
    };
    trunk(t, [[0, -0.2, 0], [0.12, 1.3, 0.05], [-0.1, 2.6, 0.1]], [0.42, 0.3, 0.24], LO ? 5 : 7, col);
    grow(-0.1, 2.6, 0.1, [0.1, 1, 0.05], 2.2, 0.22, LO ? 2 : 3);
    for (let k = 0; k < 3; k++) { const a = k * 2.1 + 0.5; grow(-0.1, 2.0 + k * 0.2, 0.1, [Math.cos(a) * 0.8, 0.6, Math.sin(a) * 0.8], 2.4 - k * 0.2, 0.16, LO ? 1 : 2); }
    out.dead = t.build();
  }
  return out;
}
