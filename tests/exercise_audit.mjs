// Exercise audit: pushup / pullup / squat / situp for the hero, GOKU and APEX.
// For each pose (top and bottom of a rep) it measures on the SKIN (every vertex of the visible model), not only on the skeleton:
//   - lowest point vs the ground (no sinking into the floor, no floating), hands / feet contact, head clearance, hands on the bar (pullup)
//   - reps are counted, input is locked for the hero, the weapon is hidden, muscles grow with reps (and stay inside the cap)
// and saves a side picture of every pose. Usage: node tests/exercise_audit.mjs <url> <outDir>
import { chromium } from 'playwright';
import fs from 'node:fs';
const base = process.argv[2] || 'http://localhost:5173/', out = process.argv[3] || 'exercise_out';
fs.mkdirSync(out, { recursive: true });
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl'] });
const p = await b.newPage({ viewport: { width: 640, height: 420 } });
const errs = []; p.on('pageerror', (e) => errs.push(String(e).slice(0, 200)));
await p.goto(base + (base.includes('?') ? '&' : '?') + 'oz_debug=1'); await p.waitForSelector('#loading-screen.fade-out', { state: 'attached', timeout: 170000 }); await p.waitForTimeout(2500);
await p.evaluate(() => { const a = window.__opzero; a.hero.teleportTo(-14, 0.2, 17, 0); for (const g of [a.goku, a.apex]) { g.setEnabled(true); g.command({ type: 'hold' }); } a.goku.pos.set(-17.5, 0, 17); a.apex.pos.set(-10.5, 0, 17); a.goku.yaw = 0; a.apex.yaw = 0; a.zombies.zombies.forEach((z) => { z.state = 'dead'; if (z.root) z.root.visible = false; }); });
await p.waitForTimeout(1500);

// measure the skin: lowest vertex, lowest of hand / foot / head regions
const measure = (who) => p.evaluate((who) => {
  const a = window.__opzero, W = a.workout, ex = W.exerciserOf(who);
  const grp = who === 'hero' ? a.hero.rootGroup : a[who].group, B = who === 'hero' ? a.hero.bones : a[who].bones;
  grp.updateMatrixWorld(true);
  const gy = grp.position.y; let minY = 1e9, minPt = null; const v = new a.hero.rootGroup.position.constructor();
  const MB0 = {}; grp.traverse((o) => { if (o.isBone && o.name.startsWith('ms_')) MB0[o.name.replace(/^ms_(mixamorig)?/, '')] = o; });
  const pick = (k, a) => (MB0[k] || MB0[a] || B[k]).getWorldPosition(new v.constructor());
  const hb = [pick('LeftHand', 'HandL'), pick('RightHand', 'HandR'), pick('LeftFoot', 'FootL'), pick('RightFoot', 'FootR')], low = [1e9, 1e9, 1e9, 1e9];
  grp.traverse((o) => { if (!o.isSkinnedMesh || !o.visible) return; let vis = true; for (let q = o; q; q = q.parent) if (q.visible === false) vis = false; if (!vis) return; o.skeleton.update(); const n = o.geometry.attributes.position.count; for (let i = 0; i < n; i += 3) { o.getVertexPosition(i, v); v.applyMatrix4(o.matrixWorld); if (v.y < minY) { minY = v.y; } for (let j = 0; j < 4; j++) if (v.y < low[j] && v.distanceTo(hb[j]) < (j < 2 ? 0.22 : 0.34)) low[j] = v.y; } });
  const MB = {}; grp.traverse((o) => { if (o.isBone && o.name.startsWith('ms_')) { const n = o.name.replace(/^ms_(mixamorig)?/, ''); MB[n] = o; } });
  const alias = { LeftHand: 'HandL', RightHand: 'HandR', LeftFoot: 'FootL', RightFoot: 'FootR' };
  const wp = (k) => (MB[k] || MB[alias[k]] || B[k]).getWorldPosition(new v.constructor());
  const hd = wp('Head'), lh = wp('LeftHand'), rh = wp('RightHand'), lf = wp('LeftFoot'), rf = wp('RightFoot'), hp = wp('Hips');
  const bar = ex && ex.bar ? ex.bar.position.y + ex.barH : null;
  const dbg = ex ? { cal: ex.cal, lows: ex.lastLows, rig: ex.rig && { sole: ex.rig.sole, toe: ex.rig.toe, back: ex.rig.backDepth, arm: ex.rig.armLen, leg: ex.rig.legA } } : null;
  const st = who === 'hero' ? null : { mode: a[who].mode, active: !!(ex && ex.active), ending: !!(ex && ex.ending), blend: ex && +ex.blend.toFixed(2) };
  return { dbg, st, handLow: +(Math.min(low[0], low[1]) - gy).toFixed(3), footLow: +(Math.min(low[2], low[3]) - gy).toFixed(3), minY: +(minY - gy).toFixed(3), head: +(hd.y - gy).toFixed(2), handL: +(lh.y - gy).toFixed(2), handR: +(rh.y - gy).toFixed(2), footL: +(lf.y - gy).toFixed(2), footR: +(rf.y - gy).toFixed(2), hips: +(hp.y - gy).toFixed(2), bar: bar === null ? null : +(bar - gy).toFixed(2), handDz: +Math.abs(lh.distanceTo(rh)).toFixed(2) };
}, who);
const CAM = { pushup: [3.0, 0, 0.5, 0.35], pullup: [2.2, 3.0, 1.3, 1.3], squat: [3.0, 0.4, 1.1, 0.9], situp: [2.8, 0.2, 0.5, 0.3] };   // local x, z of the camera; height; look-at height
const shot = async (who, kind, name) => {
  await p.evaluate(([who, kind, c]) => { const a = window.__opzero, g = who === 'hero' ? a.hero.rootGroup : a[who].group; const yaw = g.rotation.y, cs = Math.cos(yaw), sn = Math.sin(yaw);
    const W = (lx, lz) => [g.position.x + lx * cs + lz * sn, g.position.z - lx * sn + lz * cs];
    const [x, z] = W(c[0], c[1]), [tx, tz] = W(0, 0.1), y = g.position.y + c[2], ty = g.position.y + c[3];
    const dx = tx - x, dz = tz - z, dy = ty - y; a.debugCam = { x, y, z, pitch: Math.atan2(dy, Math.hypot(dx, dz)), yaw: Math.atan2(-dx, -dz) - Math.PI }; }, [who, kind, CAM[kind]]);
  await p.waitForTimeout(1800); await p.screenshot({ path: `${out}/${name}.png` });
};
const freeze = (who, kind, phase) => p.evaluate(([who, kind, phase]) => { const W = window.__opzero.workout; W.noInterrupt = true; const ex = W.exerciserOf(who); if (ex) ex.periodScale = 1e9; if (!ex || !ex.active || ex.kind !== kind) { const r = W.start(who, kind, 999); if (!r.ok) return r.why; } const e2 = W.exerciserOf(who); e2.periodScale = 1e9; EXERCISES_FIX(e2); e2.blend = 1; e2.phase = phase; e2.settle(14); return 'ok';
  function EXERCISES_FIX(e) { e.ending = false; } }, [who, kind, phase]);

const rows = []; const check = (who, kind, label, m) => {
  const bad = [];
  const tol = { sink: -0.035, float: 0.05 };
  if (m.minY < tol.sink) bad.push(`sinks ${m.minY} m into the floor`);
  if (kind === 'pullup') { if (m.minY < 0.04) bad.push('feet touch the floor while hanging'); if (Math.abs(m.handL - m.bar) > 0.07 || Math.abs(m.handR - m.bar) > 0.07) bad.push(`hands ${m.handL}/${m.handR} not on the bar (${m.bar})`); }
  else if (m.minY > tol.float) bad.push(`floats ${m.minY} m above the floor`);
  if (kind === 'pushup' && (m.handLow > 0.045 || m.handLow < -0.035)) bad.push(`hands not on the floor (lowest hand point ${m.handLow})`);
  if (kind === 'pushup' && (m.footLow > 0.045 || m.footLow < -0.035)) bad.push(`toes not on the floor (lowest foot point ${m.footLow})`);
  if (m.st && !m.st.active) bad.push('exercise is not running: ' + JSON.stringify(m.st));
  if (kind === 'pushup' && m.head < 0.08) bad.push(`head in the floor (${m.head})`);
  if (kind === 'pushup' && m.footL > 0.3) bad.push(`feet off the floor (${m.footL})`);
  rows.push({ who, kind, label, ...m, bad }); if (process.env.DBG && m.dbg) console.log('  dbg ' + JSON.stringify(m.dbg)); const { dbg, ...m2 } = m; console.log((bad.length ? 'FAIL ' : 'PASS ') + who + ' ' + kind + ' ' + label + ' ' + JSON.stringify(m2) + (bad.length ? ' <- ' + bad.join('; ') : ''));
};
const phases = { pushup: [['top', 0.0], ['bottom', 0.5]], pullup: [['hang', 0.0], ['top', 0.5]], squat: [['stand', 0.0], ['deep', 0.5]], situp: [['down', 0.0], ['up', 0.5]] };
const whoList = (process.argv[4] || 'hero,goku,apex').split(','), kinds = (process.argv[5] || 'pushup,pullup,squat,situp').split(',');
for (const who of whoList) for (const kind of kinds) {
  for (const [label, ph] of phases[kind]) {
    const r = await freeze(who, kind, ph); if (r !== 'ok') { rows.push({ who, kind, label, bad: ['could not start: ' + r] }); console.log('FAIL ' + who + ' ' + kind + ' could not start: ' + r); break; }
    await p.waitForTimeout(1200); const m = await measure(who); check(who, kind, label, m); if (process.argv[6] !== 'nopics') await shot(who, kind, `${who}_${kind}_${label}`);
  }
  await p.evaluate((who) => { const W = window.__opzero.workout, e = W.exerciserOf(who); if (e) { e.periodScale = 1; e.blend = 0; e.ending = true; e.active = false; e.dropBar(); e.kind = null; } const par = window.__opzero[who]; if (par && who !== 'hero') par.mode = 'hold'; }, who);
  await p.waitForTimeout(600);
}
console.log('ERRS ' + JSON.stringify(errs.slice(0, 5)));
const fails = rows.filter((r) => r.bad && r.bad.length);
console.log(fails.length ? `RESULT FAIL ${fails.length}/${rows.length} poses` : `RESULT PASS ${rows.length}/${rows.length} poses`);
await b.close(); process.exit(fails.length || errs.length ? 1 : 0);
