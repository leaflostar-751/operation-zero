// GOKU world fix: repairs the arrangement problems that world_audit.mjs finds in the v2 world data. Deterministic, no randomness.
//
//   node tools/goku-graphics/world_fix.mjs                 # dry run: prints what would change, writes nothing
//   node tools/goku-graphics/world_fix.mjs --apply         # rewrites public/assets/world/v2/t_*.json + the counts in index.json
//
// Rules (same geometry as the audit, see worldgeo.mjs):
//   buildings  on an arterial carriageway / in the canal corridor / in a park / in water -> removed
//              overlapping another building: an overlap up to 6 m deep is fixed by pushing both apart along the
//              shortest way out (no house is moved more than 6 m in total); anything worse removes the smaller building
//              a push that would put a building on a road or in the canal is undone and the smaller one is removed instead
//   plot walls a walled house (crest_modern / crest_classic / bungalow) whose 1.9 m compound wall would cut through a neighbouring house or reach into a road
//              keeps its house but loses the wall (flag b[8] = 1, read by CityV2: open plot)
//   trees      on a compound wall line (hedges and bougainvillea may climb a wall: allowed), inside a building, on a carriageway (the planted median of a wide avenue is allowed), in the canal water,
//              or on the same spot as an earlier tree -> removed
// Only the v2 map data is touched (the default map is not). Everything removed or moved is listed in goku/analysis/world_fix_log.json.
import fs from 'node:fs';
import path from 'node:path';
import { corners, satDepth, distPointRect, segDist, inPoly, WALLED_TYPES, compoundRect, distPointOutline, inEntrance, parkFeatures, inParkFeature } from './worldgeo.mjs';

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const APPLY = process.argv.includes('--apply'), DATA = arg('data', 'public/assets/world/v2'), OUT = arg('out', 'goku/analysis');
const I = JSON.parse(fs.readFileSync(path.join(DATA, 'index.json'), 'utf8'));
const TYPES = I.types, SPECIES = I.species;
const SOFT = new Set(['hedge', 'bougain_w', 'bougain_m']);
const r2 = (n) => Math.round(n * 100) / 100;

const tiles = [];
for (const f of fs.readdirSync(DATA).sort()) {
  const m = /^t_(.*)\.json$/.exec(f); if (!m) continue;
  const t = JSON.parse(fs.readFileSync(path.join(DATA, f), 'utf8')); tiles.push({ f, k: m[1], b: t.b, t: t.t });
}
const B = [], T = [];
tiles.forEach((tl, ti) => {
  tl.b.forEach((b, bi) => B.push({ ti, bi, x: b[0], z: b[1], yaw: b[2], w: b[3], d: b[4], floors: b[5], type: TYPES[b[6]], gone: false, why: '', moved: 0 }));
  tl.t.forEach((q, qi) => T.push({ ti, qi, x: q[0], z: q[1], sp: SPECIES[q[2]], gone: false, why: '' }));
});

const G = 40, key = (i, j) => i * 100003 + j;
const mk = () => ({ m: new Map(), add(i, j, v) { const k = key(i, j); let a = this.m.get(k); if (!a) this.m.set(k, (a = [])); a.push(v); }, get(i, j) { return this.m.get(key(i, j)) || []; } });
const segs = [], sGrid = mk();
for (const r of I.roads) for (let i = 0; i + 1 < r.pts.length; i++) {
  const a = r.pts[i], b = r.pts[i + 1], idx = segs.length; segs.push({ a, b, hw: r.w / 2 });
  const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 10) + 1, seen = new Set();
  for (let k = 0; k <= n; k++) { const x = a[0] + ((b[0] - a[0]) * k) / n, z = a[1] + ((b[1] - a[1]) * k) / n; for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) { const gi = Math.floor(x / G) + di, gj = Math.floor(z / G) + dj, kk = key(gi, gj); if (!seen.has(kk)) { seen.add(kk); sGrid.add(gi, gj, idx); } } }
}
const roadEdge = (x, z) => { let best = null; const gi = Math.floor(x / G), gj = Math.floor(z / G); for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) for (const si of sGrid.get(gi + di, gj + dj)) { const s = segs[si], d = segDist(x, z, s.a, s.b); if (!best || d - s.hw < best.edge) best = { dist: d, hw: s.hw, edge: d - s.hw }; } return best; };
const canalDist = (x, z) => { let m = Infinity; const p = I.canal.pts; for (let i = 0; i + 1 < p.length; i++) m = Math.min(m, segDist(x, z, p[i], p[i + 1])); return m; };
const parks = I.parks.filter((p) => p.kind === 'park'), water = I.parks.filter((p) => p.kind === 'water');
const intrudesRoadOrCanal = (b) => {
  for (const [cx, cz] of [...corners(b), [b.x, b.z]]) { const q = roadEdge(cx, cz); if (q && q.edge < -0.3) return 'road'; }
  if (canalDist(b.x, b.z) - Math.hypot(b.w, b.d) / 2 < I.canal.w / 2) return 'canal';
  return '';
};
const area = (b) => b.w * b.d;
const stats = { buildingsBefore: B.length, treesBefore: T.length, removedBuildings: {}, movedBuildings: 0, removedTrees: {}, plotWallsDropped: 0 };
const bump = (o, k) => { o[k] = (o[k] || 0) + 1; };

// ---- 1. buildings that cannot stay
for (const b of B) {
  const why = intrudesRoadOrCanal(b);
  if (why) { b.gone = true; b.why = 'on ' + why; bump(stats.removedBuildings, b.why); continue; }
  if (parks.some((p) => inPoly(b.x, b.z, p.pts))) { b.gone = true; b.why = 'in park'; bump(stats.removedBuildings, b.why); }
  else if (water.some((p) => inPoly(b.x, b.z, p.pts))) { b.gone = true; b.why = 'in water'; bump(stats.removedBuildings, b.why); }
}
// ---- 2. overlaps
const SHRINK = 0.15, TOL = 0.3, NUDGE_MAX = 6, MOVE_CAP = 6;
function overlapPairs() {
  const grid = mk(); B.forEach((b, i) => { if (b.gone) return; const r = Math.hypot(b.w, b.d) / 2; for (let gi = Math.floor((b.x - r) / G); gi <= Math.floor((b.x + r) / G); gi++) for (let gj = Math.floor((b.z - r) / G); gj <= Math.floor((b.z + r) / G); gj++) grid.add(gi, gj, i); });
  const done = new Set(), out = [];
  for (const list of grid.m.values()) for (let a = 0; a < list.length; a++) for (let c = a + 1; c < list.length; c++) {
    const i = Math.min(list[a], list[c]), j = Math.max(list[a], list[c]), k = i * 100000 + j; if (done.has(k)) continue; done.add(k);
    const A = B[i], Bb = B[j]; if (Math.hypot(A.x - Bb.x, A.z - Bb.z) > (Math.hypot(A.w, A.d) + Math.hypot(Bb.w, Bb.d)) / 2) continue;
    const p = satDepth(A, Bb, SHRINK, true); if (p.depth > TOL) out.push({ i, j, ...p });
  }
  return out.sort((p, q) => q.depth - p.depth || p.i - q.i || p.j - q.j);
}
let passes = 0;
for (; passes < 10; passes++) {
  const pairs = overlapPairs(); if (!pairs.length) break;
  for (const p of pairs) {
    const A = B[p.i], Bb = B[p.j]; if (A.gone || Bb.gone) continue;
    const now = satDepth(A, Bb, SHRINK, true); if (now.depth <= TOL) continue;
    const dropSmaller = () => { const v = area(A) < area(Bb) || (area(A) === area(Bb) && p.i > p.j) ? A : Bb; v.gone = true; v.why = 'overlap ' + r2(now.depth) + ' m'; bump(stats.removedBuildings, 'overlap'); };
    if (now.depth > NUDGE_MAX) { dropSmaller(); continue; }
    const s = (now.depth + 0.2) / 2;
    if (A.moved + s > MOVE_CAP || Bb.moved + s > MOVE_CAP) { dropSmaller(); continue; }   // never walk a house further than the cap in total
    const ax = A.x, az = A.z, bx = Bb.x, bz = Bb.z;
    A.x -= now.nx * s; A.z -= now.nz * s; Bb.x += now.nx * s; Bb.z += now.nz * s;
    if (intrudesRoadOrCanal(A) || intrudesRoadOrCanal(Bb)) { A.x = ax; A.z = az; Bb.x = bx; Bb.z = bz; dropSmaller(); continue; }
    A.moved += s; Bb.moved += s;
  }
}
for (const p of overlapPairs()) { const A = B[p.i], Bb = B[p.j]; if (A.gone || Bb.gone) continue; const v = area(A) <= area(Bb) ? A : Bb; v.gone = true; v.why = 'overlap left after ' + passes + ' passes'; bump(stats.removedBuildings, 'overlap'); }
stats.movedBuildings = B.filter((b) => !b.gone && b.moved > 0).length;

// ---- 2b. plot walls that would cut through a neighbour or reach into a road: the wall is dropped (open plot), the house stays
const wallGridB = mk(); B.forEach((b, i) => { if (b.gone) return; const r = Math.hypot(b.w, b.d) / 2 + 4; for (let gi = Math.floor((b.x - r) / G); gi <= Math.floor((b.x + r) / G); gi++) for (let gj = Math.floor((b.z - r) / G); gj <= Math.floor((b.z + r) / G); gj++) wallGridB.add(gi, gj, i); });
B.forEach((b, i) => {
  if (b.gone || !WALLED_TYPES.has(b.type)) return;
  const cr = compoundRect(b); let why = '';
  for (const [cx, cz] of corners(cr)) { const q = roadEdge(cx, cz); if (q && q.edge < -0.3) { why = 'wall on road'; break; } }
  if (!why) { const seen = new Set(); for (const j of wallGridB.get(Math.floor(b.x / G), Math.floor(b.z / G))) { if (j === i || seen.has(j) || B[j].gone) continue; seen.add(j); if (satDepth(cr, B[j], SHRINK) > TOL) { why = 'wall cuts a neighbour'; break; } } }
  if (why) { b.noWall = true; stats.plotWallsDropped++; bump(stats.plotWallReasons ||= {}, why); }
});

// ---- 3. trees (against the repaired buildings)
const bGrid = mk(); B.forEach((b, i) => { if (b.gone) return; const r = Math.hypot(b.w, b.d) / 2; for (let gi = Math.floor((b.x - r) / G); gi <= Math.floor((b.x + r) / G); gi++) for (let gj = Math.floor((b.z - r) / G); gj <= Math.floor((b.z + r) / G); gj++) bGrid.add(gi, gj, i); });
const tGrid = mk(); T.forEach((t, i) => tGrid.add(Math.floor(t.x / G), Math.floor(t.z / G), i));
const wallRects = new Map(); B.forEach((b, i) => { if (!b.gone && !b.noWall && WALLED_TYPES.has(b.type)) wallRects.set(i, compoundRect(b)); });
const parkFeat = parks.map((p) => parkFeatures(p)).filter(Boolean);
T.forEach((t, i) => {
  const road = roadEdge(t.x, t.z);
  for (const pf of parkFeat) { const why = inParkFeature(pf, t.x, t.z); if (why) { t.gone = true; t.why = why; bump(stats.removedTrees, t.why); return; } }
  for (const p of water) if (inPoly(t.x, t.z, p.pts)) { t.gone = true; t.why = 'in pond water'; bump(stats.removedTrees, t.why); return; }
  if (road && road.edge < -0.4 && !(road.hw >= 11 && road.dist < 3)) { t.gone = true; t.why = 'on road'; bump(stats.removedTrees, t.why); return; }
  if (canalDist(t.x, t.z) < I.canal.w * 0.31 - 0.5) { t.gone = true; t.why = 'in canal water'; bump(stats.removedTrees, t.why); return; }
  for (const bi of wallGridB.get(Math.floor(t.x / G), Math.floor(t.z / G))) if (!B[bi].gone && inEntrance(B[bi], t.x, t.z)) { t.gone = true; t.why = 'in entrance'; bump(stats.removedTrees, t.why); return; }
  if (!SOFT.has(t.sp)) for (const bi of wallGridB.get(Math.floor(t.x / G), Math.floor(t.z / G))) { const cr = wallRects.get(bi); if (cr && Math.abs(distPointOutline(t.x, t.z, cr)) < 0.6) { t.gone = true; t.why = 'on plot wall'; bump(stats.removedTrees, t.why); return; } }
  if (!SOFT.has(t.sp)) for (const bi of bGrid.get(Math.floor(t.x / G), Math.floor(t.z / G))) if (distPointRect(t.x, t.z, B[bi]) < 0.25) { t.gone = true; t.why = 'inside building'; bump(stats.removedTrees, t.why); return; }
  if (!SOFT.has(t.sp)) for (const j of tGrid.get(Math.floor(t.x / G), Math.floor(t.z / G))) { if (j >= i || T[j].gone || SOFT.has(T[j].sp)) continue; if (Math.hypot(T[j].x - t.x, T[j].z - t.z) < 0.5) { t.gone = true; t.why = 'same spot as an earlier tree'; bump(stats.removedTrees, t.why); return; } }
});

stats.buildingsAfter = B.filter((b) => !b.gone).length; stats.treesAfter = T.filter((t) => !t.gone).length;
stats.removedBuildingsTotal = stats.buildingsBefore - stats.buildingsAfter; stats.removedTreesTotal = stats.treesBefore - stats.treesAfter;
stats.removedBuildingsPercent = r2((100 * stats.removedBuildingsTotal) / stats.buildingsBefore); stats.removedTreesPercent = r2((100 * stats.removedTreesTotal) / stats.treesBefore); stats.overlapPasses = passes;
console.log(JSON.stringify(stats, null, 1));
if (!APPLY) { console.log('DRY RUN: nothing was written. Add --apply to rewrite the tile files.'); process.exit(0); }

const log = { date: new Date().toISOString(), stats, removedBuildings: B.filter((b) => b.gone).map((b) => [r2(b.x), r2(b.z), b.type, b.why]), movedBuildings: B.filter((b) => !b.gone && b.moved > 0).length, removedTrees: T.filter((t) => t.gone).map((t) => [r2(t.x), r2(t.z), t.sp, t.why]) };
tiles.forEach((tl, ti) => {
  const nb = B.filter((b) => b.ti === ti), nt = T.filter((t) => t.ti === ti);
  const nbNew = nb.filter((b) => !b.gone).map((b) => { const o = tl.b[b.bi].slice(); o[0] = r2(b.x); o[1] = r2(b.z); if (b.noWall) o[8] = 1; return o; });
  const ntNew = nt.filter((t) => !t.gone).map((t) => tl.t[t.qi]);
  fs.writeFileSync(path.join(DATA, tl.f), JSON.stringify({ b: nbNew, t: ntNew }));
  if (I.tiles[tl.k]) { I.tiles[tl.k][0] = nbNew.length; I.tiles[tl.k][1] = ntNew.length; }
});
fs.writeFileSync(path.join(DATA, 'index.json'), JSON.stringify(I));
fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(path.join(OUT, 'world_fix_log.json'), JSON.stringify(log));
console.log('APPLIED. Log:', path.join(OUT, 'world_fix_log.json'));
