// GOKU graphics audit: fixed camera markers -> screenshots -> measured numbers -> ledger (memory between runs).
//
//   node tools/goku-graphics/graphics_audit.mjs --url "http://localhost:4173/?oz_debug=1&map=v2" --label "my change" \
//        [--out goku/graphics] [--ledger goku/graphics_ledger.json] [--commit abc123]
//
// What it measures (all numbers, no opinions):
//   per marker : colour entropy, dominant-colour share, edge density, luminance contrast, saturation   (pixel richness)
//   scene      : draw calls, triangles at the avenue marker vs the mobile budget (150 calls / 300k tris)
//   humans     : hips / head-bone height as a share of body height (real adults: ~0.52 and ~0.88), triangles per character
//   assets     : which optional real assets are still missing (404) - this is the ceiling on how "real" it can look
// What it can NOT measure: whether a face looks like a real person. It saves a contact sheet for a person (or a vision model) to judge.
// The ledger keeps every run, so the next run prints "better / worse than last time" per number. That is how GOKU "remembers".
import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const URL_ = arg('url', 'http://localhost:4173/?oz_debug=1&map=v2');
const OUT = arg('out', 'goku/graphics');
const LEDGER = arg('ledger', 'goku/graphics_ledger.json');
const LABEL = arg('label', 'unlabelled run');
let COMMIT = arg('commit', '');
if (!COMMIT) { try { COMMIT = execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim(); } catch { COMMIT = '-'; } }
fs.mkdirSync(OUT, { recursive: true });

const pw = await import(process.env.PW_PATH || 'playwright');
const browser = await pw.chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl'] });
const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
const errors = [], missing = new Set();
page.on('pageerror', (e) => errors.push(String(e).slice(0, 200)));
page.on('response', (r) => { if (r.status() === 404) { const u = new globalThis.URL(r.url()).pathname; if (u.includes('/assets/')) missing.add(u.slice(u.indexOf('/assets/') + 8)); } });
await page.goto(URL_);
await page.waitForFunction(() => window.__opzero && window.__opzero.hero && window.__OZ_DEBUG, null, { timeout: 180000 });
await page.waitForTimeout(6000);

// ---- in-page helpers
await page.evaluate(() => {
  window.__aud = {
    sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
    cam(cx, cy, cz, lx, ly, lz) {
      const dx = lx - cx, dz = lz - cz, dist = Math.hypot(dx, dz) || 1e-6;
      window.__OZ_DEBUG.flyCamera(cx, cy, cz, Math.atan2(dx, dz) * 180 / Math.PI, Math.atan2(ly - cy, dist) * 180 / Math.PI);
    },
    async pixels(dataUrl) {
      const img = new Image(); img.src = dataUrl; await img.decode();
      const W = 320, H = 180, c = document.createElement('canvas'); c.width = W; c.height = H;
      const g = c.getContext('2d'); g.drawImage(img, 0, 0, W, H);
      const d = g.getImageData(0, 0, W, H).data, n = W * H, lum = new Float32Array(n), hist = new Map();
      let sum = 0, sat = 0;
      for (let i = 0; i < n; i++) {
        const r = d[i * 4], gg = d[i * 4 + 1], b = d[i * 4 + 2], l = 0.2126 * r + 0.7152 * gg + 0.0722 * b;
        lum[i] = l; sum += l;
        const k = ((r >> 5) << 6) | ((gg >> 5) << 3) | (b >> 5); hist.set(k, (hist.get(k) || 0) + 1);
        const mx = Math.max(r, gg, b), mn = Math.min(r, gg, b); sat += mx ? (mx - mn) / mx : 0;
      }
      const mean = sum / n; let v = 0; for (let i = 0; i < n; i++) v += (lum[i] - mean) ** 2;
      let ent = 0, dom = 0; for (const c2 of hist.values()) { const p = c2 / n; ent -= p * Math.log2(p); dom = Math.max(dom, p); }
      let edge = 0;
      for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
        const i = y * W + x;
        const gx = -lum[i - W - 1] - 2 * lum[i - 1] - lum[i + W - 1] + lum[i - W + 1] + 2 * lum[i + 1] + lum[i + W + 1];
        const gy = -lum[i - W - 1] - 2 * lum[i - W] - lum[i - W + 1] + lum[i + W - 1] + 2 * lum[i + W] + lum[i + W + 1];
        if (Math.hypot(gx, gy) > 96) edge++;
      }
      return { entropyBits: +ent.toFixed(2), dominantShare: +dom.toFixed(3), edgeDensity: +(edge / ((W - 2) * (H - 2))).toFixed(4), contrast: +Math.sqrt(v / n).toFixed(1), meanLuma: +mean.toFixed(1), saturation: +(sat / n).toFixed(3) };
    },
    async sheet(items) {
      const cw = 480, ch = 270, cols = 2, rows = Math.ceil(items.length / cols), c = document.createElement('canvas');
      c.width = cw * cols; c.height = ch * rows; const g = c.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, c.width, c.height);
      for (let i = 0; i < items.length; i++) {
        const img = new Image(); img.src = items[i].url; await img.decode();
        const x = (i % cols) * cw, y = Math.floor(i / cols) * ch; g.drawImage(img, x, y, cw, ch);
        g.fillStyle = 'rgba(0,0,0,.65)'; g.fillRect(x, y, 190, 20); g.fillStyle = '#fff'; g.font = '13px sans-serif'; g.fillText(items[i].name, x + 6, y + 14);
      }
      return c.toDataURL('image/jpeg', 0.82);
    }
  };
});

const shots = [], markers = {};
async function shoot(name, settleMs = 2600) {
  await page.waitForTimeout(settleMs);
  const buf = await page.screenshot();
  const file = path.join(OUT, name + '.png'); fs.writeFileSync(file, buf);
  const url = 'data:image/png;base64,' + buf.toString('base64');
  markers[name] = await page.evaluate((u) => window.__aud.pixels(u), url);
  shots.push({ name, url });
}

// ---- markers (fixed, so every run looks at the same places)
const geo = await page.evaluate(async () => {
  const w = window.__opzero, c = w.world.city, hp = w.hero.position;
  const r = c.roads.find((r) => r.id === 'OV_D') || c.roads.find((r) => r.type === 'main');
  const i = Math.floor(r.sp.length / 2), a = r.sp[i], b = r.sp[Math.min(i + 3, r.sp.length - 1)];
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  return { spawn: [hp.x, hp.y, hp.z], yaw: w.hero.yaw, road: { x: a[0], z: a[1], dx: (b[0] - a[0]) / L, dz: (b[1] - a[1]) / L } };
});
const [sx, sy, sz] = geo.spawn, fx = Math.sin(geo.yaw), fz = Math.cos(geo.yaw);

await page.evaluate(([x, y, z, fx, fz]) => window.__aud.cam(x + fx * 3.2, 1.6, z + fz * 3.2, x, 1.0, z), [sx, sy, sz, fx, fz]);
await shoot('hero_full');
await page.evaluate(([x, y, z, fx, fz]) => window.__aud.cam(x + fx * 1.25, 1.55, z + fz * 1.25, x, 1.45, z), [sx, sy, sz, fx, fz]);
await shoot('hero_face');

await page.evaluate(([x, z, fx, fz]) => {
  const w = window.__opzero; w.zombies.zombies.forEach((q) => { q.remove = true; });
  if (w.goku && w.goku.group) w.goku.group.visible = false;   // the partner walks into the shot otherwise
  w.hero.rootGroup.visible = false;
  w.zombies.spawnZombie(x + fx * 7, z + fz * 7, { seed: 7 });
}, [sx, sz, fx, fz]);
await page.waitForTimeout(1500);
await page.evaluate(([x, z, fx, fz]) => {
  const w = window.__opzero, q = w.zombies.zombies[w.zombies.zombies.length - 1]; q.state = 'idle'; q.speed = 0;
  const zp = q.pos; window.__aud.cam(zp.x - fx * 2.6, 1.5, zp.z - fz * 2.6, zp.x, 1.25, zp.z);
}, [sx, sz, fx, fz]);
await shoot('zombie_close');

await page.evaluate(() => { const w = window.__opzero; if (w.goku && w.goku.group) w.goku.group.visible = true; w.hero.rootGroup.visible = true; window.__aud.cam(10, 2.0, 14, 24, 0.9, 14); });
await shoot('cars_lot');
await page.evaluate(([x, z, fx, fz]) => window.__aud.cam(x - fx * 5, 2.2, z - fz * 5, x + fx * 12, 1.3, z + fz * 12), [sx, sz, fx, fz]);
await shoot('park_wide');

// avenue: teleport the hero there so the streaming city loads around it
await page.evaluate(({ road }) => window.__opzero.hero.teleportTo(road.x, 0.1, road.z), geo);
await page.waitForTimeout(9000);
await page.evaluate(({ road }) => window.__aud.cam(road.x, 1.7, road.z, road.x + road.dx * 40, 1.5, road.z + road.dz * 40), geo);
await shoot('avenue_far', 3500);
const tier = await page.evaluate(() => window.__opzero.activeTierName);
const perf = await page.evaluate(async () => {
  const R = window.__opzero.renderer.instance, f = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r({ calls: R.info.render.calls, tris: R.info.render.triangles }))));
  return await f();
});
await page.evaluate(({ road }) => window.__aud.cam(road.x - road.dz * 5, 1.7, road.z + road.dx * 5, road.x - road.dz * 25, 1.6, road.z + road.dx * 25), geo);
await shoot('avenue_house_L');
await page.evaluate(({ road }) => window.__aud.cam(road.x + road.dz * 5, 1.7, road.z - road.dx * 5, road.x + road.dz * 25, 1.6, road.z - road.dx * 25), geo);
await shoot('avenue_house_R');

// ---- humans: proportions + triangles
const humans = await page.evaluate(() => {
  const w = window.__opzero, B = w.hero.bones, out = {};
  if (B && B.Hips && B.Head) {
    // measure the skeleton in its bind pose (animation would crouch/lean it); the next frame restores the animation
    const hg = w.hero.humanoid && w.hero.humanoid.group;
    if (hg) hg.traverse((o) => { if (o.isSkinnedMesh && o.skeleton) o.skeleton.pose(); });
    w.hero.rootGroup.updateMatrixWorld(true);
    const V = B.Hips.position.constructor, p = (b) => { const v = new V(); b.getWorldPosition(v); return v; };
    const ground = new V(); w.hero.rootGroup.getWorldPosition(ground);
    const H = (p(B.Head).y + 0.2) - ground.y;
    out.hero = { heightM: +H.toFixed(2), hipsShare: +((p(B.Hips).y - ground.y) / H).toFixed(3), headBoneShare: +((p(B.Head).y - ground.y) / H).toFixed(3), headsTall: +(H / 0.24).toFixed(1), usingFallbackRig: !!w.hero.usingFallbackRig };
  }
  const tri = (root) => { let t = 0, m = 0; root.traverse((o) => { if (o.isMesh && o.visible) { m++; t += o.geometry.index ? o.geometry.index.count / 3 : o.geometry.attributes.position.count / 3; } }); return { tris: Math.round(t), meshes: m }; };
  if (w.hero.humanoid) out.heroMesh = tri(w.hero.humanoid.group);
  const z = w.zombies.zombies[w.zombies.zombies.length - 1];
  if (z && z.human) out.zombieMesh = tri(z.human.group);
  return out;
});

const sheetUrl = await page.evaluate((s) => window.__aud.sheet(s), shots);
fs.writeFileSync(path.join(OUT, 'contact_sheet.jpg'), Buffer.from(sheetUrl.split(',')[1], 'base64'));
await browser.close();

// ---- verdicts
const verdicts = [];
for (const [n, m] of Object.entries(markers)) {
  const bad = [];
  if (m.dominantShare > 0.6) bad.push('one colour covers >60%');
  if (m.entropyBits < 3.0) bad.push('colour entropy <3 bits (flat)');
  const warn = [];
  if (m.edgeDensity < 0.04) warn.push('edge density <0.04 (primitive-dominant)');
  if (m.contrast < 45) warn.push('contrast <45 (washed out)');
  verdicts.push({ marker: n, verdict: bad.length ? 'FAIL' : warn.length ? 'WARN' : 'PASS', why: [...bad, ...warn] });
}
const budget = { drawCalls: perf.calls, triangles: perf.tris, drawCallsOk: perf.calls <= 150, trianglesOk: perf.tris <= 300000 };
const humanOk = humans.hero ? humans.hero.hipsShare >= 0.47 && humans.hero.hipsShare <= 0.57 && humans.hero.headBoneShare >= 0.85 && humans.hero.headBoneShare <= 0.92 : null;

// ---- ledger (append) + comparison with the previous run
let ledger = { version: 1, about: 'GOKU graphics memory: one entry per audit run, never rewritten.', runs: [] };
try { ledger = JSON.parse(fs.readFileSync(LEDGER, 'utf8')); } catch { /* first run */ }
const prev = ledger.runs[ledger.runs.length - 1];
const run = { id: ledger.runs.length + 1, date: new Date().toISOString(), label: LABEL, commit: COMMIT, tier, markers, budget, humans, humanProportionsOk: humanOk, missingAssets: [...missing].sort(), errors: errors.slice(0, 5), verdicts };
ledger.runs.push(run);
fs.mkdirSync(path.dirname(LEDGER), { recursive: true });
fs.writeFileSync(LEDGER, JSON.stringify(ledger, null, 1));

const arrow = (a, b, higherBetter = true) => (b === a ? '=' : (b > a) === higherBetter ? 'better' : 'WORSE');
// ---- what to work on next (worst first) - this is what keeps the improvement loop going
const focus = [];
for (const v of verdicts.filter((x) => x.verdict === 'FAIL')) focus.push(`FAIL ${v.marker}: ${v.why.join('; ')}`);
if (!budget.drawCallsOk || !budget.trianglesOk) focus.push(`budget over at the avenue: ${budget.drawCalls} calls / ${budget.triangles} tris`);
if (humanOk === false) focus.push(`hero proportions off: hips ${humans.hero.hipsShare}, head bone ${humans.hero.headBoneShare}`);
for (const v of verdicts.filter((x) => x.verdict === 'WARN').sort((a, b) => markers[a.marker].contrast - markers[b.marker].contrast)) focus.push(`WARN ${v.marker}: ${v.why.join('; ')}`);
if (run.missingAssets.some((a) => a.startsWith('characters/'))) focus.push('humans are procedural (hero.glb / zombie.glb / animations missing): this is the ceiling for how real people can look');
run.focus = focus;
ledger.runs[ledger.runs.length - 1] = run;
fs.writeFileSync(LEDGER, JSON.stringify(ledger, null, 1));

const L = [];
L.push(`# GOKU graphics audit - run ${run.id}: ${LABEL}`, '', `commit ${COMMIT}, tier ${tier}, ${run.date}`, '');
L.push('| marker | verdict | entropy | dominant | edges | contrast | vs previous run |', '|---|---|---|---|---|---|---|');
for (const v of verdicts) {
  const m = markers[v.marker], pm = prev && prev.markers && prev.markers[v.marker];
  const d = pm ? `edges ${arrow(pm.edgeDensity, m.edgeDensity)} (${pm.edgeDensity} -> ${m.edgeDensity}), contrast ${arrow(pm.contrast, m.contrast)}` : 'first time seen';
  L.push(`| ${v.marker} | ${v.verdict}${v.why.length ? ' (' + v.why.join('; ') + ')' : ''} | ${m.entropyBits} | ${m.dominantShare} | ${m.edgeDensity} | ${m.contrast} | ${d} |`);
}
L.push('', `Budget at the avenue marker (mobile): ${budget.drawCalls} draw calls (limit 150) ${budget.drawCallsOk ? 'OK' : 'OVER'}, ${budget.triangles} triangles (limit 300000) ${budget.trianglesOk ? 'OK' : 'OVER'}` + (prev && prev.budget ? `; previous run ${prev.budget.drawCalls} calls / ${prev.budget.triangles} tris (${arrow(prev.budget.drawCalls, budget.drawCalls, false)})` : ''));
if (humans.hero) L.push('', `Hero proportions: hips at ${humans.hero.hipsShare} of height (real adults ~0.52), head bone at ${humans.hero.headBoneShare} (~0.88) -> ${humanOk ? 'OK' : 'OFF'}; fallback rig: ${humans.hero.usingFallbackRig}`);
if (humans.heroMesh) L.push(`Hero mesh: ${humans.heroMesh.meshes} visible meshes, ${humans.heroMesh.tris} triangles; zombie (near): ${humans.zombieMesh ? humans.zombieMesh.meshes + ' meshes, ' + humans.zombieMesh.tris + ' triangles' : 'n/a'}`);
L.push('', 'Next focus (worst first):', ...(focus.length ? focus.map((f, i) => `${i + 1}. ${f}`) : ['nothing measured is failing; judge the contact sheet by eye']));
L.push('', `Missing optional real assets (${run.missingAssets.length}): ${run.missingAssets.slice(0, 12).join(', ')}${run.missingAssets.length > 12 ? ' ...' : ''}`,
  '', 'Not measured: whether faces/bodies look like real people. Open contact_sheet.jpg and judge; the numbers above only catch flat, empty or over-budget scenes.');
fs.writeFileSync(path.join(OUT, 'graphics_report.md'), L.join('\n'));
console.log(L.join('\n'));
if (errors.length) console.log('\npage errors:', errors.slice(0, 3));
