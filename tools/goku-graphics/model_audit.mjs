// GOKU model audit (needs a browser): SYMMETRY of every vehicle, the hero and a zombie, and GROUND CONTACT of trees, vehicles and people.
//
//   node tools/goku-graphics/model_audit.mjs --url "http://localhost:4173/?oz_debug=1&map=v2" [--out goku/analysis] [--label "text"]
//
// Symmetry: the model's visible surface (skinned parts in bind pose) is sampled densely and voxelised in the model's own frame
// (x = left-right). Every occupied voxel is mirrored across x = 0; it counts as matched when the mirror voxel or one of its 26 neighbours is occupied.
// symmetryPct = matched / occupied. It also names WHERE the biggest unmatched blob is (x, y, z in the model frame, metres) and which mesh owns it.
// Ground contact: lowest visible point of each vehicle / the hero versus the ground height under it; trees use the game's own exact
// ray test (OzDebug.audit.floatingTrees, gap in metres) at several places of the map.
// Limits: symmetry is geometric, not artistic (a deliberate asymmetric part such as a rifle, a holster or a damaged zombie arm shows as asymmetry
// and is listed as such); wheels are measured at rest, not under suspension travel.
import fs from 'node:fs';
import path from 'node:path';

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const URL_ = arg('url', 'http://localhost:4173/?oz_debug=1&map=v2'), OUT = arg('out', 'goku/analysis'), LABEL = arg('label', 'model audit');
fs.mkdirSync(OUT, { recursive: true });
const pw = await import(process.env.PW_PATH || 'playwright');
const browser = await pw.chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl'] });
const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
const errors = []; page.on('pageerror', (e) => errors.push(String(e).slice(0, 200)));
await page.goto(URL_);
await page.waitForFunction(() => window.__opzero && window.__opzero.hero && window.__OZ_DEBUG, null, { timeout: 180000 });
await page.waitForTimeout(6000);

const result = await page.evaluate(async () => {
  const w = window.__opzero, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const MAT = w.camera.matrix.constructor, VEC = w.hero.position.constructor;
  const mm = (a, b) => new MAT().multiplyMatrices(a, b);

  // ---- surface sampler: world-space points on every visible triangle of a root, bind pose for skinned meshes
  function surfacePoints(root, h) {
    const pts = [], owners = [], v = [new VEC(), new VEC(), new VEC()], tmp = new VEC();
    root.traverse((o) => { if (o.isSkinnedMesh && o.skeleton) o.skeleton.pose(); });
    root.updateMatrixWorld(true);
    root.traverse((o) => {
      if (!o.isMesh || !o.visible || !o.geometry || (o.material && o.material.visible === false)) return;
      if (o.material && o.material.transparent && o.material.opacity < 0.5) return;           // glass: its frame is measured by the body anyway
      const g = o.geometry, pos = g.attributes.position, idx = g.index; if (!pos) return;
      const nTri = idx ? idx.count / 3 : pos.count / 3, name = o.name || (o.parent && o.parent.name) || 'mesh';
      const get = (i, t) => { if (o.isSkinnedMesh && o.getVertexPosition) { o.getVertexPosition(i, t); return t.applyMatrix4(o.matrixWorld); } t.fromBufferAttribute(pos, i); return t.applyMatrix4(o.matrixWorld); };
      const inst = o.isInstancedMesh ? Math.min(o.count, 1) : 1;                              // one instance is enough
      for (let k = 0; k < inst; k++) for (let t = 0; t < nTri; t++) {
        const i0 = idx ? idx.getX(t * 3) : t * 3, i1 = idx ? idx.getX(t * 3 + 1) : t * 3 + 1, i2 = idx ? idx.getX(t * 3 + 2) : t * 3 + 2;
        get(i0, v[0]); get(i1, v[1]); get(i2, v[2]);
        const e1x = v[1].x - v[0].x, e1y = v[1].y - v[0].y, e1z = v[1].z - v[0].z, e2x = v[2].x - v[0].x, e2y = v[2].y - v[0].y, e2z = v[2].z - v[0].z;
        const cx = e1y * e2z - e1z * e2y, cy = e1z * e2x - e1x * e2z, cz = e1x * e2y - e1y * e2x, area = Math.sqrt(cx * cx + cy * cy + cz * cz) / 2;
        const n = Math.min(60, Math.max(1, Math.ceil(area / (h * h * 0.3))));
        for (let s = 0; s < n; s++) { let a = (s + 0.5) / n, b = ((s * 0.618034) % 1); if (a + b > 1) { a = 1 - a; b = 1 - b; } pts.push(v[0].x + e1x * a + e2x * b, v[0].y + e1y * a + e2y * b, v[0].z + e1z * a + e2z * b); owners.push(name); }
      }
    });
    return { pts, owners };
  }
  // ---- symmetry in the frame of `frameObj` (x = left/right)
  function symmetry(root, frameObj) {
    root.updateMatrixWorld(true);
    const inv = frameObj.matrixWorld.clone().invert();
    let { pts, owners } = surfacePoints(root, 0.05);
    // size from a first pass, then re-sample with a voxel of length/70
    const P = [], t = new VEC(); for (let i = 0; i < pts.length; i += 3) { t.set(pts[i], pts[i + 1], pts[i + 2]).applyMatrix4(inv); P.push(t.x, t.y, t.z); }
    let mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9]; for (let i = 0; i < P.length; i += 3) for (let k = 0; k < 3; k++) { mn[k] = Math.min(mn[k], P[i + k]); mx[k] = Math.max(mx[k], P[i + k]); }
    const size = [mx[0] - mn[0], mx[1] - mn[1], mx[2] - mn[2]], L = Math.max(...size), h = L / 70;
    const key = (i, j, k) => i + ',' + j + ',' + k, occ = new Map();
    for (let i = 0; i < P.length; i += 3) { const k = key(Math.round(P[i] / h), Math.round(P[i + 1] / h), Math.round(P[i + 2] / h)); if (!occ.has(k)) occ.set(k, owners[i / 3]); }
    let matched = 0, unm = []; const own = {};
    for (const [k, name] of occ) {
      const [i, j, kk] = k.split(',').map(Number); let ok = false;
      for (let a = -1; a <= 1 && !ok; a++) for (let b = -1; b <= 1 && !ok; b++) for (let c = -1; c <= 1 && !ok; c++) if (occ.has(key(-i + a, j + b, kk + c))) ok = true;
      if (ok) matched++; else { unm.push([i, j, kk]); own[name] = (own[name] || 0) + 1; }
    }
    // biggest unmatched blob: bin the unmatched voxels in 8x8x8 cells of 0.1 L
    const bins = new Map(); for (const [i, j, k] of unm) { const bk = key(Math.floor(i * h / (L / 8)), Math.floor(j * h / (L / 8)), Math.floor(k * h / (L / 8))); const b = bins.get(bk) || { n: 0, x: 0, y: 0, z: 0 }; b.n++; b.x += i * h; b.y += j * h; b.z += k * h; bins.set(bk, b); }
    let worst = null; for (const b of bins.values()) if (!worst || b.n > worst.n) worst = b;
    const r = (n) => Math.round(n * 100) / 100;
    return { symmetryPct: r((100 * matched) / occ.size), voxels: occ.size, sizeM: size.map(r), unmatchedWorst: worst ? { atXYZ: [r(worst.x / worst.n), r(worst.y / worst.n), r(worst.z / worst.n)], voxels: worst.n } : null, unmatchedByMesh: Object.entries(own).sort((a, b) => b[1] - a[1]).slice(0, 3) };
  }

  const out = { vehicles: [], humans: {}, ground: { vehicles: [], trees: [] } };
  // ---- vehicles
  for (const v of w.vehicles.vehicles) {
    const g = v.group; const keepY = g.rotation.y, kp = g.position.clone();
    g.rotation.set(0, 0, 0); g.updateMatrixWorld(true);        // symmetric frame = the car at rest, no yaw
    const s = symmetry(g, g); out.vehicles.push({ type: v.type, bike: !!v.bike, ...s });
    // ground contact (at rest): lowest visible vertex of the model versus the ground under the car (flat y = 0 unless the road is raised)
    let low = 1e9; g.traverse((o) => { if (o.isMesh && o.visible && o.geometry && o.geometry.attributes.position && !(o.material && o.material.transparent)) { const p = o.geometry.attributes.position, t = new VEC(); const step = Math.max(1, Math.floor(p.count / 800)); for (let i = 0; i < p.count; i += step) { t.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld); if (t.y < low) low = t.y; } } });
    out.ground.vehicles.push({ type: v.type, lowestPointAboveGroundM: Math.round((low - kp.y + g.position.y - g.position.y) * 100) / 100, groupY: Math.round(kp.y * 100) / 100 });
    g.rotation.y = keepY;
  }
  // ---- hero + zombie
  const hero = w.hero.humanoid && w.hero.humanoid.group;
  if (hero) { const root = w.hero.rootGroup; const sy = root.rotation.y; root.rotation.y = 0; root.updateMatrixWorld(true); out.humans.hero = symmetry(hero, root); root.rotation.y = sy; }
  w.zombies.zombies.forEach((q) => { q.remove = true; });
  const fx = Math.sin(w.hero.yaw), fz = Math.cos(w.hero.yaw), hp = w.hero.position;
  w.zombies.spawnZombie(hp.x + fx * 9, hp.z + fz * 9, { seed: 7 }); await sleep(1500);
  const z = w.zombies.zombies[w.zombies.zombies.length - 1];
  if (z && z.human) { const root = z.human.group.parent || z.human.group; const sy = root.rotation.y; root.rotation.y = 0; root.updateMatrixWorld(true); out.humans.zombie = symmetry(z.human.group, root); root.rotation.y = sy; }
  // ---- feet of the hero
  const B = w.hero.bones; if (B && B.LeftFoot) { const t = new VEC(), a = new VEC(); B.LeftFoot.getWorldPosition(t); B.RightFoot.getWorldPosition(a); out.ground.heroFeetBoneY = [Math.round((t.y - w.hero.position.y) * 100) / 100, Math.round((a.y - w.hero.position.y) * 100) / 100]; }
  // ---- tree species: where does each tree model's lowest point sit? (v2 plants every tree at y = 0, so this IS the air/ground answer per species)
  const c = w.world.city; out.ground.treeSpecies = [];
  if (c.pool) for (const P of c.pool) for (const [tag, mesh] of [['hi', P.hi], ['lo', P.lo]]) { const g = mesh.geometry; g.computeBoundingBox(); out.ground.treeSpecies.push({ sp: P.sp, lod: tag, lowestY: Math.round(g.boundingBox.min.y * 100) / 100, heightM: Math.round((g.boundingBox.max.y - g.boundingBox.min.y) * 10) / 10 }); }
  out.ground.groundMeshY = c.groundMesh ? Math.round(c.groundMesh.position.y * 1000) / 1000 : null;
  // ---- self-test: bolt one lopsided box onto a car and check the symmetry score drops and the hotspot lands on it
  { const car = w.vehicles.vehicles.find((q) => !q.bike) || w.vehicles.vehicles[0], g = car.group, ry = g.rotation.y; g.rotation.y = 0; g.updateMatrixWorld(true);
    const before = symmetry(g, g);
    out.selftest = { skipped: true };
    // no `import('three')` here: a production build has no import map, so a bare 'three' fails to resolve (seen on the GitHub run) and the self-test was silently skipped.
    // The lopsided box is built from the car's OWN classes: clone one of its meshes and give the clone a hand-made 12-triangle box.
    try { let m0 = null; g.traverse((o) => { if (!m0 && o.isMesh && !o.isSkinnedMesh && !o.isInstancedMesh && o.geometry && o.geometry.attributes && o.geometry.attributes.position) m0 = o; });
      const hx = 0.2, hy = 0.2, hz = 0.6, V = [[-hx, -hy, -hz], [hx, -hy, -hz], [hx, hy, -hz], [-hx, hy, -hz], [-hx, -hy, hz], [hx, -hy, hz], [hx, hy, hz], [-hx, hy, hz]];
      const F = [[0, 1, 2, 3], [5, 4, 7, 6], [4, 0, 3, 7], [1, 5, 6, 2], [3, 2, 6, 7], [4, 5, 1, 0]], arr = [];
      for (const q of F) for (const k of [0, 1, 2, 0, 2, 3]) arr.push(...V[q[k]]);
      const geo = m0.geometry.clone(); geo.setIndex(null); for (const nm of Object.keys(geo.attributes)) geo.deleteAttribute(nm);
      geo.setAttribute('position', new m0.geometry.attributes.position.constructor(new Float32Array(arr), 3));
      const bump = m0.clone(); bump.geometry = geo; bump.name = 'selftest-bump'; bump.position.set(before.sizeM[0] * 0.5, 0.9, 0); bump.rotation.set(0, 0, 0); bump.scale.set(1, 1, 1); bump.quaternion.identity(); g.add(bump); g.updateMatrixWorld(true);
      const after = symmetry(g, g); g.remove(bump); out.selftest = { before: before.symmetryPct, after: after.symmetryPct, hotspot: after.unmatchedWorst && after.unmatchedWorst.atXYZ, boxAt: [Math.round(bump.position.x * 100) / 100, 0.9, 0] };
    } catch (e) { out.selftest = { skipped: true, why: String(e).slice(0, 120) }; }
    g.rotation.y = ry; }
  // ---- trees at several places: the game's own exact ray test
  const spots = [[0, 4], [336, 34], [-900, 300], [600, -300], [-1400, 700]];
  for (const [x, zz] of spots) {
    w.hero.teleportTo(x, 0.1, zz); await sleep(9000);
    const f = window.__OZ_DEBUG.audit.floatingTrees(0.15), ins = window.__OZ_DEBUG.audit.treesInsideColliders();
    const gaps = f.findings.map((q) => q.gap).filter((q) => q !== null);
    out.ground.trees.push({ at: [x, zz], checked: f.checked, floatingOrSunk: f.findings.length, noSurface: f.findings.filter((q) => q.gap === null).length, worstGapM: gaps.length ? Math.max(...gaps.map(Math.abs)) : 0, insideColliders: ins.findings.length });
  }
  return out;
});
await browser.close();

// ---- verdicts
const v = [];
for (const m of result.vehicles) v.push({ id: 'symmetry:' + m.type, status: m.symmetryPct >= 95 ? 'PASS' : m.symmetryPct >= 88 ? 'WARN' : 'FAIL', text: `${m.symmetryPct}% of surface voxels have a mirror partner` + (m.unmatchedWorst ? `; biggest mismatch near x=${m.unmatchedWorst.atXYZ[0]} y=${m.unmatchedWorst.atXYZ[1]} z=${m.unmatchedWorst.atXYZ[2]} (${(m.unmatchedByMesh[0] || ['?'])[0]})` : '') });
for (const [k, m] of Object.entries(result.humans)) v.push({ id: 'symmetry:' + k, status: m.symmetryPct >= 92 ? 'PASS' : m.symmetryPct >= 82 ? 'WARN' : 'FAIL', text: `${m.symmetryPct}% matched` + (m.unmatchedWorst ? `; biggest mismatch near x=${m.unmatchedWorst.atXYZ[0]} y=${m.unmatchedWorst.atXYZ[1]} z=${m.unmatchedWorst.atXYZ[2]} (${(m.unmatchedByMesh[0] || ['?'])[0]})` : '') + ' (rifle/holster/damage are deliberate asymmetry)' });
for (const g of result.ground.vehicles) v.push({ id: 'ground:' + g.type, status: Math.abs(g.lowestPointAboveGroundM) <= 0.12 ? 'PASS' : Math.abs(g.lowestPointAboveGroundM) <= 0.3 ? 'WARN' : 'FAIL', text: `lowest point ${g.lowestPointAboveGroundM} m above the car's own origin height` });
for (const t of (result.ground.treeSpecies || []).filter((q) => q.lod === 'hi')) v.push({ id: 'treebase:' + t.sp, status: t.lowestY > 0.08 ? 'FAIL' : t.lowestY >= -0.2 ? 'PASS' : t.lowestY >= -0.45 ? 'WARN' : 'FAIL', text: `lowest point of the model is ${t.lowestY} m from the ground it is planted on (${t.heightM} m tall; roots / flare buried up to 20 cm is right, 20-45 cm is deep, above ground = floating, below 45 cm = buried)` });
{ const s = result.selftest; if (s && !s.skipped) { const hit = s.hotspot && Math.hypot(s.hotspot[0] - s.boxAt[0], s.hotspot[2] - s.boxAt[2]) < 0.9; v.push({ id: 'selftest:symmetry-detects-a-lopsided-box', status: s.after < s.before - 0.5 && hit ? 'PASS' : 'FAIL', text: `score ${s.before}% -> ${s.after}% after bolting a box on one side; hotspot ${JSON.stringify(s.hotspot)} vs box ${JSON.stringify(s.boxAt)}` }); } else v.push({ id: 'selftest:symmetry-detects-a-lopsided-box', status: 'WARN', text: 'self-test skipped: ' + (s && s.why) }); }
for (const t of result.ground.trees) v.push({ id: `trees@${t.at.join(',')}`, status: t.floatingOrSunk === 0 ? 'PASS' : t.floatingOrSunk < 10 ? 'WARN' : 'FAIL', text: `${t.checked} trees ray-tested: ${t.floatingOrSunk} floating/sunk beyond 15 cm (${t.noSurface} with no surface), worst gap ${t.worstGapM} m, ${t.insideColliders} inside solids` });
const run = { date: new Date().toISOString(), label: LABEL, verdicts: v, result, errors: errors.slice(0, 3) };
const lp = path.join(OUT, 'model_audit_ledger.json'); let led = { about: 'GOKU model memory (symmetry + ground contact): one entry per run.', runs: [] };
try { led = JSON.parse(fs.readFileSync(lp, 'utf8')); } catch { /* first */ }
const prev = led.runs[led.runs.length - 1]; led.runs.push({ ...run, result: undefined, summary: Object.fromEntries(v.map((x) => [x.id, x.text.split(' ')[0]])) }); fs.writeFileSync(lp, JSON.stringify(led, null, 1));
fs.writeFileSync(path.join(OUT, 'model_audit.json'), JSON.stringify(run, null, 1));
const L = [`# GOKU model audit: ${LABEL}`, '', run.date, '', '| check | status | numbers |', '|---|---|---|', ...v.map((x) => `| ${x.id} | ${x.status} | ${x.text} |`)];
if (prev) L.push('', 'Previous run is in model_audit_ledger.json (compare the summary entries).');
L.push('', 'Not measured: surface quality, wheel travel under load, whether a part is "pretty". Symmetry is geometric only.');
fs.writeFileSync(path.join(OUT, 'model_audit.md'), L.join('\n')); console.log(L.join('\n'));
if (errors.length) console.log('page errors:', errors.slice(0, 3));
