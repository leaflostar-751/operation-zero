// GOKU collider audit: is what you SEE also what STOPS you?  (G-15 item 1, first used for G-04: plot walls)
//
//   node tools/goku-graphics/collider_audit.mjs --url "http://localhost:4195/?oz_debug=1&map=v2" [--data public/assets/world/v2] [--out goku/analysis] [--label "text"] [--houses 12]
//
// The compound (plot) walls of crest_modern / crest_classic / bungalow houses are drawn 1.9 m high. For a sample of such houses spread over the whole city the audit
//   1. walks the hero next to the house so the game streams its real Rapier colliders in,
//   2. fires real Rapier rays from 3 m OUTSIDE each wall side (4 sides, 5 spots, heights 1.0 and 1.7 m) towards the house,
//   3. calls a spot SOLID when the first thing the ray hits is 3.0 m away (the outer face of the wall) - and counts what it hit otherwise,
//   4. fires a ray through the middle of each gate: the gate must stay OPEN (people have to get in).
// Its own self-test runs first: a ray at a spot that is known to be solid (the house wall itself) must say solid, and a ray into open air must say not solid.
// What it cannot tell: whether a wall is thick enough for fast cars (tunnelling) or looks right. Not measured: roofs, balconies, fences of other kinds.
import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const URL_ = arg('url', 'http://localhost:4195/?oz_debug=1&map=v2'), DATA = arg('data', 'public/assets/world/v2'), OUT = arg('out', 'goku/analysis'), LABEL = arg('label', 'collider audit');
const NHOUSES = +arg('houses', 12), THROTTLE = +arg('throttle', 1), NOSYNC = process.argv.includes('--nosync');   // --nosync = the old behaviour (ask at once), only to show the problem it hides   // --throttle 6 = the page runs on a CPU 6x slower (a slow CI machine or a weak phone): the audit must give the same answer
let COMMIT = '-'; try { COMMIT = execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim(); } catch { /* not a repo */ }
fs.mkdirSync(OUT, { recursive: true });

// ---- the houses (from the world data, exact) and the ray plan for each (local frame: front +z, same maths as CityV2.compoundWall / makeLocal)
const I = JSON.parse(fs.readFileSync(path.join(DATA, 'index.json'), 'utf8'));
const GATE = { crest_modern: 2.6, crest_classic: 1.2, bungalow: 1.5 };
const all = [];
for (const f of fs.readdirSync(DATA).sort()) {
  if (!/^t_.*\.json$/.test(f)) continue;
  const t = JSON.parse(fs.readFileSync(path.join(DATA, f), 'utf8'));
  for (const b of t.b) { const type = I.types[b[6]]; if (GATE[type] !== undefined && !b[8]) all.push({ x: b[0], z: b[1], yaw: b[2], w: b[3], d: b[4], type, seed: b[7] }); }
}
const step = Math.max(1, Math.floor(all.length / NHOUSES)), picks = [];
for (let i = Math.floor(step / 2); i < all.length && picks.length < NHOUSES; i += step) picks.push(all[i]);
const plan = (h) => {
  const c = Math.cos(h.yaw), s = Math.sin(h.yaw), W = (lx, lz) => [h.x + lx * c + lz * s, h.z - lx * s + lz * c], D = (lx, lz) => [lx * c + lz * s, -lx * s + lz * c];
  const x0 = -h.w / 2 - 0.9, x1 = h.w / 2 + 0.9, z0 = -h.d / 2 - 0.4, z1 = h.d / 2 + 2.4, gu = -h.w / 2 + GATE[h.type], ga = Math.max(x0, gu - 2.1), gb = Math.min(x1, gu + 2.1);
  const lin = (a, b, n) => Array.from({ length: n }, (_, i) => a + ((b - a) * (i + 0.5)) / n);
  const rays = [];   // {side, o:[x,z], dir:[dx,dz]} ; heights added later
  for (const z of lin(z0 + 1.2, z1 - 1.2, 5)) { rays.push({ side: 'left', o: W(x0 - 3, z), dir: D(1, 0) }); rays.push({ side: 'right', o: W(x1 + 3, z), dir: D(-1, 0) }); }
  for (const x of lin(x0 + 1.0, x1 - 1.0, 5)) rays.push({ side: 'back', o: W(x, z0 - 3), dir: D(0, 1) });
  for (const [a, b] of [[x0 + 0.8, ga - 0.6], [gb + 0.6, x1 - 0.8]]) if (b - a > 1.2) for (const x of lin(a, b, Math.max(1, Math.min(3, Math.floor((b - a) / 1.5))))) rays.push({ side: 'front', o: W(x, z1 + 3), dir: D(0, -1) });
  const gate = { side: 'gate', o: W(gu, z1 + 3), dir: D(0, -1) };
  const street = W(gu, z1 + 11);   // where the hero stands
  return { rays, gate, street, front: D(0, -1) };
};

// ---- browser
const pw = await import(process.env.PW_PATH || 'playwright');
const browser = await pw.chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl'] });
const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e).slice(0, 200)));
page.on('console', (m) => { if (m.type() === 'error' && !/404|Failed to load resource/.test(m.text())) errors.push('console: ' + m.text().slice(0, 200)); });
if (THROTTLE > 1) { const cdp = await page.context().newCDPSession(page); await cdp.send('Emulation.setCPUThrottlingRate', { rate: THROTTLE }); }
await page.goto(URL_);
await page.waitForFunction(() => window.__opzero && window.__opzero.hero && window.__opzero.physics && window.__OZ_DEBUG, null, { timeout: 180000 });
await page.waitForTimeout(5000);

const shoot = (rays, h) => page.evaluate(([rays, hs]) => {   // first thing each ray hits: distance in m (null = nothing within 9 m)
  const w = window.__opzero, out = [];
  for (const r of rays) for (const y of hs) { const hit = w.physics.castRay({ x: r.o[0], y, z: r.o[1] }, { x: r.dir[0], y: 0, z: r.dir[1] }, 9, w.hero.collider); out.push({ side: r.side, y, d: hit ? +hit.toi.toFixed(2) : null }); }
  return out;
}, [rays, h]);
const classify = (d) => (d === null ? 'miss' : d < 2.75 ? 'blocked' : d <= 3.25 ? 'solid' : 'miss');   // wall outer face is 3.0 m from the ray start

const results = [];
let selftest = null;
for (let hi = 0; hi < picks.length; hi++) {
  const h = picks[hi], p = plan(h);
  await page.evaluate(([x, z]) => { const w = window.__opzero; w.hero.teleportTo(x, 0.1, z); }, p.street);
  // wait until the tile's colliders are really in Rapier (entries created by CityV2.update when the hero is close)
  let ready = false;
  for (let k = 0; k < 40 && !ready; k++) { await page.waitForTimeout(NOSYNC ? 30 : 500); ready = await page.evaluate(([x, z]) => { const c = window.__opzero.world.city; for (const ch of c.chunks.values()) if (Math.abs(ch.cx - (Math.floor(x / 250) + 0.5) * 250) < 1 && Math.abs(ch.cz - (Math.floor(z / 250) + 0.5) * 250) < 1) return !!ch.entries; return false; }, [h.x, h.z]); }
  if (!ready) { results.push({ house: h, ready: false }); continue; }
  // Rapier answers ray questions from its query pipeline, and a collider that was just inserted only gets into it on the next world step. On a slow machine (CI: a few frames per second)
  // the audit can ask in that gap and get 'nothing there' for a wall that exists (found on GitHub: 55% solid, 5 of 12 gates 'closed', while the same code gave 100% here). So: refresh it, then ask.
  if (!NOSYNC) await page.evaluate(() => new Promise((res) => { const wd = window.__opzero.physics.world; if (typeof wd.updateSceneQueries === 'function') wd.updateSceneQueries(); else wd.step(); requestAnimationFrame(() => requestAnimationFrame(res)); }));
  const walls = await shoot(p.rays, [1.0, 1.7]), gate = await shoot([p.gate], [1.0]);
  if (!selftest) {   // self-test once, with the first house: known solid = the house's own side wall (ray starts 0.2 m from it, inside the compound but clear of the 0.5 m collider of the wall); known empty = a ray 60 m above the roofs
    const c = Math.cos(h.yaw), s = Math.sin(h.yaw), W = (lx, lz) => [h.x + lx * c + lz * s, h.z - lx * s + lz * c], D = (lx, lz) => [lx * c + lz * s, -lx * s + lz * c];
    const [a] = await shoot([{ side: 'selftest-solid', o: W(h.w / 2 + 0.2, 0), dir: D(-1, 0) }], [1.0]), [b] = await shoot([{ side: 'selftest-air', o: W(h.w / 2 + 0.2, 0), dir: D(-1, 0) }], [60]);
    selftest = { solidHit: a.d, solidSays: a.d !== null && Math.abs(a.d - 0.2) < 0.15 ? 'solid' : 'miss', airHit: b.d, airSays: b.d === null ? 'miss' : 'solid' };
  }
  results.push({ house: h, ready: true, walls: walls.map((q) => ({ ...q, cls: classify(q.d) })), gate: gate.map((q) => ({ ...q, cls: q.d !== null && q.d > 3.25 ? 'open' : 'closed' })) });
}
await browser.close();

// ---- verdicts
const v = []; const add = (id, status, text) => v.push({ id, status, text });
const ok = results.filter((r) => r.ready), bad = results.filter((r) => !r.ready);
const stX = selftest && selftest.solidSays === 'solid' && selftest.airSays === 'miss';
add('selftest', stX ? 'PASS' : 'FAIL', selftest ? `ray 0.2 m from the house wall -> hit ${selftest.solidHit} m = ${selftest.solidSays} (must be solid, 0.2 m); ray 60 m above the roofs -> ${selftest.airHit === null ? 'nothing' : selftest.airHit + ' m'} = ${selftest.airSays} (must be miss)` : 'no house could be loaded for the self-test');
const per = (side) => { const a = ok.flatMap((r) => r.walls.filter((q) => q.side === side)); const n = a.length, s = a.filter((q) => q.cls === 'solid').length, bl = a.filter((q) => q.cls === 'blocked').length; return { n, s, bl, valid: n - bl }; };
const sides = ['left', 'right', 'back', 'front'], P = Object.fromEntries(sides.map((k) => [k, per(k)]));
const tot = sides.reduce((a, k) => ({ valid: a.valid + P[k].valid, s: a.s + P[k].s, bl: a.bl + P[k].bl, n: a.n + P[k].n }), { valid: 0, s: 0, bl: 0, n: 0 });
const pct = tot.valid ? Math.round((1000 * tot.s) / tot.valid) / 10 : 0;
add('wallsSolid', !ok.length ? 'FAIL' : pct >= 95 ? 'PASS' : pct >= 50 ? 'WARN' : 'FAIL', `${tot.s} of ${tot.valid} wall rays stopped by the wall (${pct}%), ${ok.length} houses; ` + sides.map((k) => `${k} ${P[k].s}/${P[k].valid}`).join(', ') + `; ${tot.bl} more rays hit a tree/lamp/car/neighbour first (not counted)`);
const g = ok.flatMap((r) => r.gate), gOpen = g.filter((q) => q.cls === 'open').length;
add('gatesOpen', !g.length ? 'WARN' : gOpen === g.length ? 'PASS' : gOpen / g.length >= 0.8 ? 'WARN' : 'FAIL', `${gOpen} of ${g.length} gates let a ray through (closed = nobody can enter the plot)`);
add('housesLoaded', bad.length === 0 ? 'PASS' : 'WARN', `${ok.length} of ${results.length} sampled houses had their colliders streamed in` + (bad.length ? `; not loaded: ${bad.map((r) => r.house.x.toFixed(0) + ',' + r.house.z.toFixed(0)).join(' ')}` : ''));
add('consoleErrors', errors.length === 0 ? 'PASS' : 'FAIL', `${errors.length} page errors` + (errors.length ? ': ' + errors.slice(0, 2).join(' | ') : ''));

const run = { date: new Date().toISOString(), label: LABEL, commit: COMMIT, housesInData: all.length, sampled: picks.length, selftest, perSide: P, verdicts: v, results, errors };
fs.writeFileSync(path.join(OUT, 'collider_audit.json'), JSON.stringify(run, null, 1));
const ledgerPath = path.join(OUT, 'collider_ledger.json'); let ledger = { about: 'GOKU collider-audit memory: one entry per run, never rewritten.', runs: [] };
try { ledger = JSON.parse(fs.readFileSync(ledgerPath, 'utf8')); } catch { /* first run */ }
const prev = ledger.runs[ledger.runs.length - 1];
ledger.runs.push({ date: run.date, label: LABEL, commit: COMMIT, verdicts: Object.fromEntries(v.map((x) => [x.id, x.status])), key: { wallSolidPct: pct, valid: tot.valid, gatesOpen: gOpen, gates: g.length, houses: ok.length } });
fs.writeFileSync(ledgerPath, JSON.stringify(ledger, null, 1));
const L = [`# GOKU collider audit: ${LABEL}`, '', `${picks.length} of ${all.length} walled houses sampled, commit ${COMMIT}, ${run.date}. Real Rapier rays, 3 m outside each wall.`, '', '| check | status | numbers |', '|---|---|---|'];
for (const x of v) L.push(`| ${x.id} | ${x.status} | ${x.text} |`);
if (prev) { L.push('', 'Versus previous run:'); const was = prev.verdicts || {}; for (const x of v) if (was[x.id] && was[x.id] !== x.status) L.push(`- ${x.id}: ${was[x.id]} -> ${x.status}`); }
L.push('', 'Not measured: tunnelling of fast cars through thin walls, roofs, balconies, other kinds of fence.');
fs.writeFileSync(path.join(OUT, 'collider_audit.md'), L.join('\n'));
console.log(L.join('\n'));
