// Muscle growth LOOK test: GOKU, APEX and the hero with no training vs the maximum training, same camera, front and side.
// The vertex-inflate shader (Fitness.js) must not tear, spike or darken the model. argv: <url ?map=v2&chars=real> <out dir>
import { chromium } from 'playwright';
import fs from 'node:fs';
const URL_ = process.argv[2] || 'http://localhost:4195/?map=v2&chars=real', OUT = process.argv[3] || '/tmp/fit_out'; fs.mkdirSync(OUT, { recursive: true });
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl'] });
const p = await b.newPage({ viewport: { width: 640, height: 480 } });
const errs = []; p.on('pageerror', (e) => errs.push(String(e).slice(0, 200))); p.on('console', (m) => { if (m.type() === 'error' && !/404/.test(m.text())) errs.push(m.text().slice(0, 200)); });
await p.goto(URL_);
await p.waitForFunction(() => { const a = window.__opzero; return a && a.workout && a.goku && a.goku.ready && a.apex && a.apex.ready && a.goku.human && a.apex.human && a.hero.humanoid; }, null, { timeout: 420000 });
await p.waitForTimeout(3000);
await p.addStyleTag({ content: '#hud, .hud, #minimap, #gc-pin, #gc-panel, .mission, #mission { display: none !important; }' });
await p.evaluate(() => { const a = window.__opzero; a.weather.auto = false; a.weather.setHour(11); a.goku.setEnabled(true); a.apex.setEnabled(true); a.goku.command({ type: 'hold' }); a.apex.command({ type: 'hold' }); a.goku.placeNearHero(); a.apex.placeNearHero(); for (const z of a.zombies.zombies) { try { z.state = 'dead'; z.remove = true; } catch (_) { /* */ } } });
const who = ['goku', 'apex', 'hero'];
const info = await p.evaluate(() => { const a = window.__opzero; const o = {}; for (const w of ['goku', 'apex', 'hero']) o[w] = { shown: a.workout.shown[w], model: !!a.workout.modelOf(w) }; return o; });
console.log('model present / shader applied:', JSON.stringify(info));
const scales = await p.evaluate(() => { const a = window.__opzero; for (const w of ['goku', 'apex', 'hero']) a.workout.fit[w].xp.chest = 1e6; for (const w of ['goku', 'apex', 'hero']) a.workout.refreshMuscles(w); const o = {}; for (const w of ['goku', 'apex', 'hero']) { const f = a.workout.fit[w]; o[w] = (f._entries || []).map((e) => ({ mesh: e.mesh.name, metresPerUnit: +e.k.toFixed(4), maxUnits: +Math.max(...e.mat.userData.muscle).toFixed(3), maxMetres: +(Math.max(...e.mat.userData.muscle) * e.k).toFixed(3) })).slice(0, 2); f.xp.chest = 0; } for (const w of ['goku', 'apex', 'hero']) a.workout.refreshMuscles(w); return o; });
console.log('metres per vertex unit, biggest push (must be <= 0.05 m):', JSON.stringify(scales));
const shot = async (w, name, side) => {
  await p.evaluate(([w, side]) => {
    const a = window.__opzero; const P = w === 'hero' ? a.hero.position : a[w].pos; const yaw = w === 'hero' ? a.hero.yaw : a[w].group.rotation.y;
    const ang = yaw + (side ? Math.PI / 2 : 0.35); const d = 2.7; const x = P.x + Math.sin(ang) * d, z = P.z + Math.cos(ang) * d, y = P.y + 1.15;
    const dx = P.x - x, dz = P.z - z, dy = (P.y + 1.0) - y; a.debugCam = { x, y, z, pitch: Math.atan2(dy, Math.hypot(dx, dz)), yaw: Math.atan2(-dx, -dz) - Math.PI };
  }, [w, side]);
  await p.waitForTimeout(2200); await p.screenshot({ path: `${OUT}/${name}.png` });
};
for (const w of who) { await shot(w, `${w}_0_front`, false); await shot(w, `${w}_0_side`, true); }
const levels = await p.evaluate(() => { const a = window.__opzero; const out = {}; for (const w of ['goku', 'apex', 'hero']) { const f = a.workout.fit[w]; for (let i = 0; i < 4000; i++) { f.addRep('pushup', { chest: 1, arms: 0.8, shoulders: 0.5, core: 0.3 }); f.addRep('pullup', { back: 1, arms: 0.9, shoulders: 0.4, core: 0.2 }); f.addRep('squat', { legs: 1, core: 0.3 }); } a.workout.refreshMuscles(w); out[w] = f.summary().grown; } return out; });
console.log('after max training:', JSON.stringify(levels));
for (const w of who) { await shot(w, `${w}_1_front`, false); await shot(w, `${w}_1_side`, true); }
// geometry sanity: no NaN / huge vertex after inflating
const sane = await p.evaluate(() => { const a = window.__opzero; const o = {}; for (const w of ['goku', 'apex', 'hero']) { const m = a.workout.modelOf(w); let bad = 0, n = 0, maxY = 0; if (m && m.root) m.root.traverse((c) => { if (c.isSkinnedMesh) { const v = new c.position.constructor(); for (let i = 0; i < c.geometry.attributes.position.count; i += 7) { c.getVertexPosition(i, v); n++; if (!isFinite(v.x + v.y + v.z)) bad++; maxY = Math.max(maxY, Math.abs(v.y)); } } }); o[w] = { sampled: n, bad, maxAbsY: +maxY.toFixed(2) }; } return o; });
console.log('vertex sanity:', JSON.stringify(sane));
console.log('ERRS', JSON.stringify(errs.slice(0, 3)));
await b.close();
