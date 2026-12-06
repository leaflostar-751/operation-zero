// GOKU world audit: ARRANGEMENT of the whole city, read straight from the world data (no browser, no GPU, exact numbers).
//
//   node tools/goku-graphics/world_audit.mjs [--data public/assets/world/v2] [--out goku/analysis] [--label "text"]
//
// Checks (every number is counted over ALL buildings and trees, not a sample):
//   overlap     building/building, building/arterial road, building/canal, building/park, building/water
//   trees       tree on a road, tree inside a building, tree in the canal, two trees on the same spot
//   alignment   building yaw vs the nearest arterial road (only when one is within 45 m) and vs its nearest neighbour (block coherence)
//   setback     distance from the kerb for buildings along arterials (too close / too far)
//   emptiness   50 m cells inside the built-up area that hold nothing at all (bare ground = missing detail)
//   scale       footprint / floor outliers
//   ground      buildings and trees are placed on a flat y = 0 ground; the in-browser audit (OzDebug) ray-tests the real meshes
// What it cannot tell: whether the arrangement is "pretty". It finds things that are impossible or suspicious, with coordinates.
import fs from 'node:fs';
import path from 'node:path';

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const DATA = arg('data', 'public/assets/world/v2'), OUT = arg('out', 'goku/analysis'), LABEL = arg('label', 'world audit');
fs.mkdirSync(OUT, { recursive: true });

const I = JSON.parse(fs.readFileSync(path.join(DATA, 'index.json'), 'utf8'));
const TYPES = I.types, SPECIES = I.species;
const B = [], T = [];
for (const f of fs.readdirSync(DATA)) {
  if (!/^t_.*\.json$/.test(f)) continue;
  const t = JSON.parse(fs.readFileSync(path.join(DATA, f), 'utf8'));
  for (const b of t.b) B.push({ x: b[0], z: b[1], yaw: b[2], w: b[3], d: b[4], floors: b[5], type: TYPES[b[6]], seed: b[7], noWall: !!b[8] });
  for (const q of t.t) T.push({ x: q[0], z: q[1], sp: SPECIES[q[2]], s: q[3] });
}
const SOFT = new Set(['hedge', 'bougain_w', 'bougain_m']);   // bushes may be planted on top of each other (colour mixes)
const r1 = (n) => Math.round(n * 10) / 10, r2 = (n) => Math.round(n * 100) / 100, pct = (a, b) => (b ? r1((100 * a) / b) : 0);
const med = (a) => { if (!a.length) return null; const s = [...a].sort((p, q) => p - q); return s[Math.floor(s.length / 2)]; };

import { corners, axes, satDepth, distPointRect, segDist, inPoly, WALLED_TYPES, compoundRect, distPointOutline, inEntrance, parkFeatures, inParkFeature } from './worldgeo.mjs';

// ---------- spatial grids
const G = 40, key = (i, j) => i * 100003 + j;
function makeGrid() { const m = new Map(); return { m, add(i, j, v) { const k = key(i, j); let a = m.get(k); if (!a) m.set(k, (a = [])); a.push(v); }, get(i, j) { return this.m.get(key(i, j)) || []; } }; }
const bGrid = makeGrid(), tGrid = makeGrid();
B.forEach((b, i) => { const r = Math.hypot(b.w, b.d) / 2; for (let gi = Math.floor((b.x - r) / G); gi <= Math.floor((b.x + r) / G); gi++) for (let gj = Math.floor((b.z - r) / G); gj <= Math.floor((b.z + r) / G); gj++) bGrid.add(gi, gj, i); });
T.forEach((t, i) => tGrid.add(Math.floor(t.x / G), Math.floor(t.z / G), i));

const roads = I.roads.map((r) => ({ id: r.id, type: r.type, w: r.w, pts: r.pts }));
const segs = [];   // every arterial segment with its half width
const sGrid = makeGrid();
for (const r of roads) for (let i = 0; i + 1 < r.pts.length; i++) {
  const a = r.pts[i], b = r.pts[i + 1], idx = segs.length; segs.push({ a, b, hw: r.w / 2, road: r.id });
  const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 10) + 1;
  const seen = new Set();
  for (let k = 0; k <= n; k++) { const x = a[0] + ((b[0] - a[0]) * k) / n, z = a[1] + ((b[1] - a[1]) * k) / n; for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) { const gi = Math.floor(x / G) + di, gj = Math.floor(z / G) + dj, kk = key(gi, gj); if (!seen.has(kk)) { seen.add(kk); sGrid.add(gi, gj, idx); } } }
}
const nearestRoad = (x, z) => {   // {dist to centreline, hw, road, tangent angle} among nearby segments
  let best = null; const gi = Math.floor(x / G), gj = Math.floor(z / G);
  for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) for (const si of sGrid.get(gi + di, gj + dj)) {
    const s = segs[si], d = segDist(x, z, s.a, s.b);
    if (!best || d - s.hw < best.edge) best = { dist: d, hw: s.hw, edge: d - s.hw, road: s.road, ang: Math.atan2(s.b[1] - s.a[1], s.b[0] - s.a[0]) };
  }
  return best;
};
const canal = { w: I.canal.w, pts: I.canal.pts };
const canalDist = (x, z) => { let m = Infinity; for (let i = 0; i + 1 < canal.pts.length; i++) m = Math.min(m, segDist(x, z, canal.pts[i], canal.pts[i + 1])); return m; };

const findings = {};
const worst = (arr, n = 8) => arr.sort((p, q) => q.depth - p.depth).slice(0, n);

// ---------- 1. building / building
{
  const hits = []; const done = new Set();
  for (const list of bGrid.m.values()) for (let a = 0; a < list.length; a++) for (let b2 = a + 1; b2 < list.length; b2++) {
    const i = list[a], j = list[b2], k = i < j ? i * 100000 + j : j * 100000 + i; if (done.has(k)) continue; done.add(k);
    const A = B[i], Bb = B[j]; if (Math.hypot(A.x - Bb.x, A.z - Bb.z) > (Math.hypot(A.w, A.d) + Math.hypot(Bb.w, Bb.d)) / 2) continue;
    const d = satDepth(A, Bb, 0.15); if (d > 0.3) hits.push({ a: i, b: j, x: r1(A.x), z: r1(A.z), types: A.type + '+' + Bb.type, depth: r2(d) });
  }
  const byPair = {}; for (const h of hits) byPair[h.types] = (byPair[h.types] || 0) + 1;
  findings.buildingOverlap = { byTypePair: Object.fromEntries(Object.entries(byPair).sort((a, b) => b[1] - a[1]).slice(0, 8)), pairs: hits.length, buildingsInvolved: new Set(hits.flatMap((h) => [h.a, h.b])).size, deeper_than_1m: hits.filter((h) => h.depth > 1).length, worst: worst(hits) };
}
// ---------- 2. building vs arterial road and canal, park, water
{
  const onRoad = [], close = [], inCanal = [], inPark = [], inWater = [], setbacks = [];
  const parks = I.parks.filter((p) => p.kind === 'park'), water = I.parks.filter((p) => p.kind === 'water');
  for (const b of B) {
    const nr = nearestRoad(b.x, b.z);
    if (nr && nr.dist < 80) {
      let m = Infinity; for (const [cx, cz] of [...corners(b), [b.x, b.z]]) { const q = nearestRoad(cx, cz); if (q) m = Math.min(m, q.edge); }
      if (m < -0.3) onRoad.push({ x: r1(b.x), z: r1(b.z), road: nr.road, type: b.type, depth: r2(-m) });
      else if (m < 1.0) close.push({ x: r1(b.x), z: r1(b.z), road: nr.road, type: b.type, depth: r2(1 - m) });
      if (m >= 0 && m < 40) setbacks.push(m);
    }
    if (canalDist(b.x, b.z) - Math.hypot(b.w, b.d) / 2 < canal.w / 2) inCanal.push({ x: r1(b.x), z: r1(b.z), type: b.type, depth: r2(canal.w / 2 - canalDist(b.x, b.z)) });
    for (const p of parks) if (inPoly(b.x, b.z, p.pts)) inPark.push({ x: r1(b.x), z: r1(b.z), park: p.id, type: b.type, depth: 1 });
    for (const p of water) if (inPoly(b.x, b.z, p.pts)) inWater.push({ x: r1(b.x), z: r1(b.z), water: p.id, type: b.type, depth: 1 });
  }
  findings.buildingOnRoad = { count: onRoad.length, worst: worst(onRoad) };
  findings.buildingTouchingKerb = { count: close.length, note: 'footprint within 1 m of the carriageway edge', worst: worst(close, 5) };
  findings.buildingInCanal = { count: inCanal.length, worst: worst(inCanal, 5) };
  findings.buildingInPark = { count: inPark.length, worst: inPark.slice(0, 5) };
  findings.buildingInWater = { count: inWater.length, worst: inWater.slice(0, 5) };
  findings.setback = { measured: setbacks.length, medianFromKerbM: r1(med(setbacks)), under3m: setbacks.filter((v) => v < 3).length, over25m: setbacks.filter((v) => v > 25).length };
}
// ---------- 3. trees
{
  const onRoad = [], inB = [], inCanal = [], twin = []; const seen = new Set();
  T.forEach((t, i) => {
    const nr = nearestRoad(t.x, t.z); const medianTree = nr && nr.hw >= 11 && nr.dist < 3;   // wide avenues have a planted median on the centre line: by design
    if (nr && nr.edge < -0.4 && !medianTree) onRoad.push({ x: r1(t.x), z: r1(t.z), sp: t.sp, road: nr.road, depth: r2(-nr.edge) });
    for (const bi of bGrid.get(Math.floor(t.x / G), Math.floor(t.z / G))) { const b = B[bi]; if (distPointRect(t.x, t.z, b) < 0.25 && !SOFT.has(t.sp)) { inB.push({ x: r1(t.x), z: r1(t.z), sp: t.sp, type: b.type, depth: 1 }); break; } }
    if (canalDist(t.x, t.z) < canal.w * 0.31 - 0.5) inCanal.push({ x: r1(t.x), z: r1(t.z), sp: t.sp, depth: r2(canal.w * 0.31 - canalDist(t.x, t.z)) });   // water ribbon = 62 % of the canal corridor
    const gi = Math.floor(t.x / G), gj = Math.floor(t.z / G);
    for (const j of tGrid.get(gi, gj)) { if (j <= i) continue; const o = T[j]; if (Math.hypot(o.x - t.x, o.z - t.z) < 0.5 && !SOFT.has(t.sp) && !SOFT.has(o.sp)) { const k = i * 1e6 + j; if (!seen.has(k)) { seen.add(k); twin.push({ x: r1(t.x), z: r1(t.z), sp: t.sp + '+' + o.sp, depth: 1 }); } } }
  });
  findings.treeOnRoad = { count: onRoad.length, worst: worst(onRoad, 5) };
  findings.treeInsideBuilding = { count: inB.length, worst: inB.slice(0, 5) };
  findings.treeInCanal = { count: inCanal.length, worst: worst(inCanal, 5) };
  findings.treesOnSameSpot = { count: twin.length, worst: twin.slice(0, 5) };
}
// ---------- 3b. the plot (compound) wall that walled houses carry: trees on the wall line, wall on a road, other houses inside it
{
  const treeOnWall = [], wallOnRoad = [], houseInWall = [], treeInEntrance = []; let walled = 0;
  B.forEach((b, i) => {
    if (!WALLED_TYPES.has(b.type) || b.noWall) return; walled++;
    const cr = compoundRect(b), cs = [...corners(cr)];
    for (const [cx, cz] of cs) { const q = nearestRoad(cx, cz); if (q && q.edge < -0.3) { wallOnRoad.push({ x: r1(b.x), z: r1(b.z), type: b.type, road: q.road, depth: r2(-q.edge) }); break; } }
    const gi = Math.floor(b.x / G), gj = Math.floor(b.z / G);
    for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) {
      for (const j of bGrid.get(gi + di, gj + dj)) { if (j === i) continue; const o = B[j]; const d = satDepth(cr, o, 0.15); if (d > 0.3 && !houseInWall.some((h) => h.a === j && h.b === i)) houseInWall.push({ a: i, b: j, x: r1(b.x), z: r1(b.z), type: b.type + ' wall vs ' + o.type, depth: r2(d) }); }
      for (const ti of tGrid.get(gi + di, gj + dj)) { const t = T[ti]; if (inEntrance(b, t.x, t.z) && !treeInEntrance.some((q) => q.ti === ti)) treeInEntrance.push({ ti, x: r1(t.x), z: r1(t.z), sp: t.sp, type: b.type, depth: 1 });
        if (SOFT.has(t.sp)) continue; const d = distPointOutline(t.x, t.z, cr); if (Math.abs(d) < 0.6 && !treeOnWall.some((q) => q.ti === ti)) treeOnWall.push({ ti, x: r1(t.x), z: r1(t.z), sp: t.sp, type: b.type, depth: r2(0.6 - Math.abs(d)) }); }
    }
  });
  findings.treeOnPlotWall = { count: treeOnWall.length, worst: worst(treeOnWall, 5), note: 'tree trunk within 60 cm of a compound wall line (houses: ' + walled + ' walled)' };
  findings.treeInEntrance = { count: treeInEntrance.length, worst: worst(treeInEntrance, 5), note: 'tree or bush in the door path / garage forecourt / gate approach of a walled house' };
  findings.plotWallOnRoad = { count: wallOnRoad.length, worst: worst(wallOnRoad, 5), note: 'a corner of the 1.9 m wall reaches into an arterial carriageway' };
  findings.houseInsidePlotWall = { count: houseInWall.length, worst: worst(houseInWall, 5), note: 'another house footprint cuts through this house\'s wall rectangle' };
}
// ---------- 3c. trees against what the game builds INSIDE parks (fountains, paths, plaza, benches, lamps) and against pond water
{
  const pf = I.parks.filter((p) => p.kind === 'park').map((p) => ({ id: p.id, f: parkFeatures(p) })).filter((q) => q.f);
  const ponds = I.parks.filter((p) => p.kind === 'water'), inFeat = [], inPond = [];
  T.forEach((t) => {
    for (const { id, f } of pf) { const why = inParkFeature(f, t.x, t.z); if (why) { inFeat.push({ x: r1(t.x), z: r1(t.z), sp: t.sp, type: id + ': ' + why, depth: 1 }); break; } }
    for (const p of ponds) if (inPoly(t.x, t.z, p.pts)) { inPond.push({ x: r1(t.x), z: r1(t.z), sp: t.sp, type: p.id, depth: 1 }); break; }
  });
  const byWhy = {}; for (const q of inFeat) { const k = q.type.split(': ')[1]; byWhy[k] = (byWhy[k] || 0) + 1; }
  findings.treeInParkFeature = { count: inFeat.length, worst: inFeat.slice(0, 5), byWhy, note: 'tree in a fountain, on a park path / plaza, or on a bench / lamp spot (parkPlan, not in the tile data)' };
  findings.treeInPondWater = { count: inPond.length, worst: inPond.slice(0, 5) };
}
// ---------- 4. alignment
{
  const fold = (a) => { a = Math.abs(a) % (Math.PI / 2); return Math.min(a, Math.PI / 2 - a) * 180 / Math.PI; };
  const roadDev = [], nbDev = [], out = [];
  B.forEach((b, i) => {
    const nr = nearestRoad(b.x, b.z);
    if (nr && nr.edge < 45 && nr.edge > -1) { const d = fold(b.yaw - nr.ang); roadDev.push(d); if (d > 20) out.push({ x: r1(b.x), z: r1(b.z), road: nr.road, type: b.type, depth: r1(d) }); }
    let bd = Infinity, bj = -1; for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) for (const j of bGrid.get(Math.floor(b.x / G) + di, Math.floor(b.z / G) + dj)) { if (j === i) continue; const d = Math.hypot(B[j].x - b.x, B[j].z - b.z); if (d < bd) { bd = d; bj = j; } }
    if (bj >= 0 && bd < 30) nbDev.push(fold(b.yaw - B[bj].yaw));
  });
  findings.alignment = {
    alongRoads: { measured: roadDev.length, within5deg: pct(roadDev.filter((d) => d <= 5).length, roadDev.length), within10deg: pct(roadDev.filter((d) => d <= 10).length, roadDev.length), over20deg: out.length, medianDeg: r1(med(roadDev)) },
    withNeighbours: { measured: nbDev.length, within5deg: pct(nbDev.filter((d) => d <= 5).length, nbDev.length), within10deg: pct(nbDev.filter((d) => d <= 10).length, nbDev.length), medianDeg: r1(med(nbDev)) },
    worstAgainstRoad: worst(out, 6),
  };
}
// ---------- 5. emptiness inside the built-up area
{
  const C = 50, occ = new Set(), ci = (v) => Math.floor(v / C);
  for (const b of B) occ.add(ci(b.x) + ',' + ci(b.z));
  for (const t of T) occ.add(ci(t.x) + ',' + ci(t.z));
  for (const s of segs) { const n = Math.ceil(Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1]) / 20) + 1; for (let k = 0; k <= n; k++) occ.add(ci(s.a[0] + ((s.b[0] - s.a[0]) * k) / n) + ',' + ci(s.a[1] + ((s.b[1] - s.a[1]) * k) / n)); }
  const builtup = new Set(); for (const b of B) for (let di = -3; di <= 3; di++) for (let dj = -3; dj <= 3; dj++) builtup.add(ci(b.x) + di + ',' + (ci(b.z) + dj));
  const inside = (x, z) => I.parks.some((p) => inPoly(x, z, p.pts)) || canalDist(x, z) < canal.w / 2 + 10;
  let n = 0, bare = 0; const samples = [];
  for (const k of builtup) { const [i, j] = k.split(',').map(Number), cx = (i + 0.5) * C, cz = (j + 0.5) * C; if (inside(cx, cz)) continue; n++; if (!occ.has(k)) { bare++; if (samples.length < 6 && (i * 7 + j * 13) % 11 === 0) samples.push([r1(cx), r1(cz)]); } }
  findings.emptiness = { builtUpCells50m: n, completelyBareCells: bare, barePercent: pct(bare, n), sampleCentres: samples };
}
// ---------- 6. scale outliers
{
  const big = B.filter((b) => b.w > 60 || b.d > 60).length, tiny = B.filter((b) => b.w < 3 || b.d < 3).length, tall = B.filter((b) => b.floors > 10).length;
  const byType = {}; for (const b of B) { const t = (byType[b.type] ||= { n: 0, w: [], d: [], f: [] }); t.n++; t.w.push(b.w); t.d.push(b.d); t.f.push(b.floors); }
  findings.scale = { footprintOver60m: big, footprintUnder3m: tiny, over10floors: tall, byType: Object.fromEntries(Object.entries(byType).map(([k, v]) => [k, { n: v.n, medianW: r1(med(v.w)), medianD: r1(med(v.d)), medianFloors: med(v.f) }])) };
}
findings.counts = { buildings: B.length, trees: T.length, arterialRoads: roads.length, speciesUsed: [...new Set(T.map((t) => t.sp))].length, typesUsed: [...new Set(B.map((b) => b.type))].length };
findings.ground = { note: 'buildings and trees sit on a flat y = 0 ground by construction; real-mesh ray tests live in the browser audit (OzDebug.audit.floatingTrees)' };

// ---------- verdicts
const v = [];
const add = (id, status, text) => v.push({ id, status, text });
const f = findings;
add('buildingOverlap', f.buildingOverlap.pairs === 0 ? 'PASS' : f.buildingOverlap.pairs < 25 ? 'WARN' : 'FAIL', `${f.buildingOverlap.pairs} overlapping pairs (${f.buildingOverlap.deeper_than_1m} deeper than 1 m)`);
add('buildingOnRoad', f.buildingOnRoad.count === 0 ? 'PASS' : 'FAIL', `${f.buildingOnRoad.count} buildings reach into an arterial carriageway`);
add('buildingTouchingKerb', f.buildingTouchingKerb.count === 0 ? 'PASS' : 'WARN', `${f.buildingTouchingKerb.count} buildings within 1 m of the kerb`);
add('buildingInCanal', f.buildingInCanal.count === 0 ? 'PASS' : 'FAIL', `${f.buildingInCanal.count} buildings in the canal`);
add('buildingInPark', f.buildingInPark.count + f.buildingInWater.count === 0 ? 'PASS' : 'FAIL', `${f.buildingInPark.count} in parks, ${f.buildingInWater.count} in water`);
add('treeOnRoad', f.treeOnRoad.count === 0 ? 'PASS' : f.treeOnRoad.count < 50 ? 'WARN' : 'FAIL', `${f.treeOnRoad.count} trees stand in an arterial carriageway`);
add('treeInsideBuilding', f.treeInsideBuilding.count === 0 ? 'PASS' : f.treeInsideBuilding.count < 50 ? 'WARN' : 'FAIL', `${f.treeInsideBuilding.count} trees inside a building footprint`);
add('treeInCanal', f.treeInCanal.count === 0 ? 'PASS' : 'WARN', `${f.treeInCanal.count} trees standing in the canal water`);
add('treeOnPlotWall', f.treeOnPlotWall.count === 0 ? 'PASS' : f.treeOnPlotWall.count < 25 ? 'WARN' : 'FAIL', `${f.treeOnPlotWall.count} trees stand on a compound wall line`);
add('treeInEntrance', f.treeInEntrance.count === 0 ? 'PASS' : f.treeInEntrance.count < 25 ? 'WARN' : 'FAIL', `${f.treeInEntrance.count} trees stand in a house entrance / gate approach`);
add('treeInParkFeature', f.treeInParkFeature.count === 0 ? 'PASS' : f.treeInParkFeature.count < 25 ? 'WARN' : 'FAIL', `${f.treeInParkFeature.count} trees stand in a fountain / on a park path, plaza, bench or lamp spot ` + JSON.stringify(f.treeInParkFeature.byWhy));
add('treeInPondWater', f.treeInPondWater.count === 0 ? 'PASS' : 'FAIL', `${f.treeInPondWater.count} trees stand in pond water`);
add('plotWallOnRoad', f.plotWallOnRoad.count === 0 ? 'PASS' : f.plotWallOnRoad.count < 25 ? 'WARN' : 'FAIL', `${f.plotWallOnRoad.count} compound walls reach into an arterial carriageway`);
add('houseInsidePlotWall', f.houseInsidePlotWall.count === 0 ? 'PASS' : f.houseInsidePlotWall.count < 50 ? 'WARN' : 'FAIL', `${f.houseInsidePlotWall.count} house footprints cut through a neighbour's compound wall`);
add('treesOnSameSpot', f.treesOnSameSpot.count === 0 ? 'PASS' : f.treesOnSameSpot.count < 100 ? 'WARN' : 'FAIL', `${f.treesOnSameSpot.count} tree pairs closer than 50 cm`);
add('alignmentRoads', f.alignment.alongRoads.within10deg >= 70 ? 'PASS' : 'WARN', `${f.alignment.alongRoads.within10deg}% of buildings near an arterial are within 10 deg of its direction`);
add('alignmentBlocks', f.alignment.withNeighbours.within10deg >= 60 ? 'PASS' : 'WARN', `${f.alignment.withNeighbours.within10deg}% are within 10 deg of their nearest neighbour`);
add('emptiness', f.emptiness.barePercent < 15 ? 'PASS' : 'WARN', `${f.emptiness.barePercent}% of built-up 50 m cells hold nothing (bare ground)`);
const run = { date: new Date().toISOString(), label: LABEL, counts: f.counts, verdicts: v, key: { overlapPairs: f.buildingOverlap.pairs, onRoad: f.buildingOnRoad.count, kerb: f.buildingTouchingKerb.count, treeOnRoad: f.treeOnRoad.count, treeInBuilding: f.treeInsideBuilding.count, sameSpot: f.treesOnSameSpot.count, treeOnPlotWall: f.treeOnPlotWall.count, treeInEntrance: f.treeInEntrance.count, plotWallOnRoad: f.plotWallOnRoad.count, houseInPlotWall: f.houseInsidePlotWall.count, roadAlign10: f.alignment.alongRoads.within10deg, blockAlign10: f.alignment.withNeighbours.within10deg, barePct: f.emptiness.barePercent } };
fs.writeFileSync(path.join(OUT, 'world_audit.json'), JSON.stringify({ ...run, findings }, null, 1));
const ledgerPath = path.join(OUT, 'world_audit_ledger.json');
let ledger = { about: 'GOKU world-arrangement memory: one entry per run, never rewritten.', runs: [] };
try { ledger = JSON.parse(fs.readFileSync(ledgerPath, 'utf8')); } catch { /* first run */ }
const prev = ledger.runs[ledger.runs.length - 1];
ledger.runs.push(run); fs.writeFileSync(ledgerPath, JSON.stringify(ledger, null, 1));
const L = [`# GOKU world audit: ${LABEL}`, '', `${f.counts.buildings} buildings, ${f.counts.trees} trees, ${f.counts.arterialRoads} arterial roads, ${f.counts.typesUsed} house types, ${f.counts.speciesUsed} tree species. ${run.date}`, '', '| check | status | numbers |', '|---|---|---|'];
for (const x of v) L.push(`| ${x.id} | ${x.status} | ${x.text} |`);
if (prev) { L.push('', 'Versus previous run:'); for (const [k, val] of Object.entries(run.key)) L.push(`- ${k}: ${prev.key[k]} -> ${val}`); }
L.push('', `Setback of buildings from the kerb: median ${f.setback.medianFromKerbM} m, ${f.setback.under3m} under 3 m, ${f.setback.over25m} over 25 m (of ${f.setback.measured}).`);
L.push('', 'Worst cases (x, z in metres):');
for (const k of ['buildingOverlap', 'buildingOnRoad', 'treeOnRoad', 'treeInsideBuilding']) if (f[k].worst && f[k].worst.length) L.push(`- ${k}: ` + f[k].worst.slice(0, 3).map((w) => `(${w.x}, ${w.z}) ${w.types || w.type || w.sp || ''} depth ${w.depth}`).join('; '));
L.push('', 'Not measured: whether the arrangement looks pretty or real; minor lanes (they are generated in the game, not stored in the data).');
fs.writeFileSync(path.join(OUT, 'world_audit.md'), L.join('\n'));
console.log(L.join('\n'));
