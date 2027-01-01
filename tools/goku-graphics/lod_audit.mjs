// GOKU LOD parity audit (needs a browser): the same house is built by TWO different builders - HouseKit (near, L0) and CityV2.simpleHouse (mid / far, L1, L2).
// If they disagree, a house changes size, loses its portico or grows a taller wall when the player walks towards it ("popping").
//
//   node tools/goku-graphics/lod_audit.mjs --url "http://localhost:4195/?oz_debug=1&map=v2" [--out goku/analysis] [--label "text"] [--per 5]
//
// For every house type it builds real buildings from the loaded tiles at LOD 0, 1 and 2 and compares their bounding boxes: footprint overshoot per side
// (x / z, metres) and height difference. The FAR version being larger than the near one is what pops (PASS < 0.8 m, WARN < 2 m, FAIL beyond);
// the near one having extra detail (scaffolding, portico, balcony) is normal and only reported.
import fs from 'node:fs';
import path from 'node:path';

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const URL_ = arg('url', 'http://localhost:4195/?oz_debug=1&map=v2'), OUT = arg('out', 'goku/analysis'), LABEL = arg('label', 'lod audit'), PER = +arg('per', 5);
const pw = await import(process.env.PW_PATH || 'playwright');
const browser = await pw.chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl'] });
const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
const errors = []; page.on('pageerror', (e) => errors.push(String(e).slice(0, 200)));
await page.goto(URL_);
await page.waitForFunction(() => window.__opzero && window.__opzero.hero && window.__OZ_DEBUG, null, { timeout: 180000 });
await page.waitForTimeout(6000);

const result = await page.evaluate((PER) => {
  const c = window.__opzero.world.city, byType = {};
  for (const t of c.tiles.values()) t.b.forEach((b, i) => { const id = c.types[b[6]]; (byType[id] ||= []).push([t, i]); });
  const out = {};
  for (const [id, list] of Object.entries(byType)) {
    const rows = [], step = Math.max(1, Math.floor(list.length / PER));
    for (let k = 0; k < list.length && rows.length < PER; k += step) {
      const [t, i] = list[k], b = t.b[i], box = {};
      for (const lod of [0, 1, 2]) {
        const g = c._buildCell(t, { bs: [i] }, lod); if (!g) { box[lod] = null; continue; }
        g.computeBoundingBox(); const m = g.boundingBox; box[lod] = { x0: m.min.x, x1: m.max.x, z0: m.min.z, z1: m.max.z, y1: m.max.y, tris: (g.index ? g.index.count : g.attributes.position.count) / 3 }; g.dispose();
      }
      const cmp = (a, bb) => (!a || !bb) ? null : { dx0: +(bb.x0 - a.x0).toFixed(2), dx1: +(a.x1 - bb.x1).toFixed(2), dz0: +(bb.z0 - a.z0).toFixed(2), dz1: +(a.z1 - bb.z1).toFixed(2), dH: +(a.y1 - bb.y1).toFixed(2) };
      rows.push({ at: [b[0], b[1]], w: b[3], d: b[4], floors: b[5], tris: [box[0] && box[0].tris, box[1] && box[1].tris, box[2] && box[2].tris].map((v) => v && Math.round(v)), L0vL1: cmp(box[0], box[1]), L1vL2: cmp(box[1], box[2]) });
    }
    out[id] = { total: list.length, rows };
  }
  return out;
}, PER);
await browser.close();

// ---- verdicts. What pops when the player walks closer is the FAR version being LARGER than the near one (L1 sticks out beyond L0, or is taller):
// "popDown" below. The near version having MORE (scaffolding, portico, balcony, clutter) is normal detail, reported as "extraNear".
const rowStats = (c) => c ? { pop: Math.max(-c.dx0, -c.dx1, -c.dz0, -c.dz1, -c.dH, 0), extra: Math.max(c.dx0, c.dx1, c.dz0, c.dz1, c.dH, 0) } : { pop: 0, extra: 0 };
const v = [], rowsOut = [];
for (const [id, r] of Object.entries(result)) {
  const st = r.rows.map((q) => rowStats(q.L0vL1)), pop = Math.max(0, ...st.map((q) => q.pop)), extra = Math.max(0, ...st.map((q) => q.extra));
  const hDiff = Math.max(0, ...r.rows.map((q) => (q.L0vL1 ? Math.abs(q.L0vL1.dH) : 0)));
  const status = pop < 0.8 ? 'PASS' : pop < 2 ? 'WARN' : 'FAIL';
  v.push({ id: 'lod:' + id, status, text: `far (L1) larger than near (L0) by up to ${pop.toFixed(2)} m; near has up to ${extra.toFixed(2)} m of extra detail outside the far shape; top height differs up to ${hDiff.toFixed(2)} m (${r.rows.length} of ${r.total} houses sampled)` });
  rowsOut.push({ type: id, total: r.total, ...r });
}
const run = { date: new Date().toISOString(), label: LABEL, verdicts: v, result, errors: errors.slice(0, 3) };
fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(path.join(OUT, 'lod_audit.json'), JSON.stringify(run, null, 1));
const lp = path.join(OUT, 'lod_audit_ledger.json'); let led = { about: 'GOKU LOD-parity memory: one entry per run.', runs: [] };
try { led = JSON.parse(fs.readFileSync(lp, 'utf8')); } catch { /* first run */ }
const prev = led.runs[led.runs.length - 1];
led.runs.push({ date: run.date, label: LABEL, verdicts: Object.fromEntries(v.map((x) => [x.id, x.status])) });
fs.writeFileSync(lp, JSON.stringify(led, null, 1));
const L = [`# GOKU LOD parity audit: ${LABEL}`, '', run.date, '', '| house type | status | numbers |', '|---|---|---|', ...v.map((x) => `| ${x.id.slice(4)} | ${x.status} | ${x.text} |`)];
if (prev) { const ch = v.filter((x) => prev.verdicts[x.id] && prev.verdicts[x.id] !== x.status); if (ch.length) L.push('', 'Versus previous run:', ...ch.map((x) => `- ${x.id}: ${prev.verdicts[x.id]} -> ${x.status}`)); }
L.push('', 'Why it matters: near houses are built by HouseKit.js, mid / far ones by CityV2.simpleHouse. Differences show up as houses that pop in size, lose a portico or gain a taller wall when the player approaches.', errors.length ? `\nPage errors: ${errors.slice(0, 2).join(' | ')}` : '');
fs.writeFileSync(path.join(OUT, 'lod_audit.md'), L.join('\n'));
console.log(L.join('\n'));
