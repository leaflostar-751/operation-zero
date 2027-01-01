// Hands vs guns: for every weapon and every state (hip, walk, aim, crouch-aim, sprint, reloads, swap, pump) measure where the hands are
// compared with where the grips are, whether an arm is stretched past its reach, whether the gun is inside the body, and whether the
// model's hands agree with the game skeleton. Also saves a picture of each state from the shooter's right side.
// argv: <url> <out dir> [fitted]
import { chromium } from 'playwright';
import fs from 'node:fs';
const URL_ = process.argv[2] || 'http://localhost:4195/?oz_debug=1'; const OUT = process.argv[3] || '/tmp/gun_pose'; fs.mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl'] });
const page = await browser.newPage({ viewport: { width: 640, height: 400 } });
const errs = []; page.on('pageerror', (e) => errs.push(String(e).slice(0, 300)));
await page.goto(URL_);
await page.waitForFunction(() => window.__opzero && window.__opzero.combat && window.__opzero.hero && window.__opzero.hero.rootGroup && window.__opzero.renderer, null, { timeout: 500000 });
await page.waitForTimeout(4000);
await page.evaluate(() => {
  const a = window.__opzero, c = a.combat, hero = a.hero, cam = a.camera;
  a.weather.auto = false; a.weather.setWeather && a.weather.setWeather('clear', true); a.weather.setHour(11);
  for (const g of [a.goku, a.apex]) if (g) { g.setEnabled && g.setEnabled(false); if (g.group) g.group.visible = false; }
  hero.teleportTo(-14, 0.2, 17, Math.PI);
  const V3 = cam.position.constructor;
  const P = (o) => o.getWorldPosition(new V3());
  const S = (o) => Object.assign({ fire: false, aim: false, reloadJustPressed: false, punchJustPressed: false, kickJustPressed: false, weaponToggleJustPressed: false }, o);
  const find = (root, n) => { let r = null; root.traverse((o) => { if (o.isBone && o.name === n) r = o; }); return r; };
  const segDist = (p, a0, b0) => { const ab = b0.clone().sub(a0), t = Math.max(0, Math.min(1, p.clone().sub(a0).dot(ab) / ab.lengthSq())); return p.distanceTo(a0.clone().addScaledVector(ab, t)); };
  window.__tick = (dt, o, v = {}) => {
    hero.isSprinting = !!v.sprint; hero.isCrouching = !!v.crouch; hero.smoothedSpeed = v.speed || 0;
    c.update(dt, S(o));
    hero.animController.update(dt, { horizontalSpeed: hero.smoothedSpeed, airTime: 0, verticalVelocity: 0, isCrouching: hero.isCrouching, isSprinting: hero.isSprinting, justJumped: false, yawDelta: 0, forwardSpeed: hero.smoothedSpeed });
    c.applyPose(dt);
  };
  window.__measure = () => {
    const b = hero.bones, r = c.rifle, t = c._tmp; hero.rootGroup.updateMatrixWorld(true);
    const gR = P(r.gripR), hR = P(b.RightHand), hL = P(b.LeftHand), tL = (c._leftWanted || t.hand).clone();
    const reach = (up, mid, hand, target) => { const s = P(up), L1 = s.distanceTo(P(mid)), L2 = P(mid).distanceTo(P(hand)); return +(s.distanceTo(target) / (L1 + L2)).toFixed(3); };
    // gun inside the torso? capsule hips->neck, radius 0.13
    const hips = P(b.Hips), neck = P(b.Neck), st = P(r.stockPoint), mz = P(r.muzzle); let pen = 0;
    for (let i = 0; i <= 8; i++) { const p = st.clone().lerp(mz, i / 8); pen = Math.max(pen, 0.13 - segDist(p, hips.clone().setY(hips.y + 0.25), neck)); }
    const o = { dR: +hR.distanceTo(gR).toFixed(3), dL: +hL.distanceTo(tL).toFixed(3), reachR: reach(b.RightArm, b.RightForeArm, b.RightHand, gR), reachL: reach(b.LeftArm, b.LeftForeArm, b.LeftHand, tL), pen: +Math.max(0, pen).toFixed(3) };
    const mR = find(hero.rootGroup, 'ms_RightHand'), mL = find(hero.rootGroup, 'ms_LeftHand');
    if (mR && mL) { hero.rootGroup.updateMatrixWorld(true); o.modelR = +P(mR).distanceTo(hR).toFixed(3); o.modelL = +P(mL).distanceTo(hL).toFixed(3); }
    return o;
  };
  window.__shot = () => {
    const R = a.renderer.instance, h = hero.rootGroup.position;
    const old = { p: cam.position.clone(), q: cam.quaternion.clone(), fov: cam.fov, asp: cam.aspect };
    cam.fov = 38; cam.aspect = 640 / 400; cam.updateProjectionMatrix();
    cam.position.set(h.x + 2.1, h.y + 1.45, h.z - 1.0); cam.lookAt(h.x, h.y + 1.2, h.z - 0.45); cam.updateMatrixWorld(true);
    R.render(a.scene, cam); const url = R.domElement.toDataURL('image/png');
    cam.position.copy(old.p); cam.quaternion.copy(old.q); cam.fov = old.fov; cam.aspect = old.asp; cam.updateProjectionMatrix(); cam.updateMatrixWorld(true);
    return url;
  };
  window.__setGun = (id, fitted) => {
    c.loadout.giveWeapon(id);
    if (fitted) { const W = c.loadout.owned[id], allow = {}; /* take the last optic, first muzzle, first underbarrel, last mag */ }
    c.activate(id); c.refillAll(); c.cancelReload(); c.swap = null; c.pendingSwap = null; c.cooldown = 0; c.aimBlend = 0;
  };
});
const FIT = process.argv[4] === 'fitted';
const WEAPONS = ['ar7', 'p9', 'sm5', 'kr12', 'dm308', 'lm7'];
const all = {};
for (const id of WEAPONS) {
  await page.evaluate(([id, fit]) => {
    window.__setGun(id, false);
    if (fit) { // fit the most "different" attachments so the grips have to move with the parts
      const c = window.__opzero.combat; const w = c.loadout; const Wd = (async () => null)();
    }
  }, [id, FIT]);
  if (FIT) {
    await page.evaluate(async (id) => {
      const c = window.__opzero.combat, L = c.loadout;
      const al = window.__OZ_GUN_DATA[id].allow;
      for (const slot of Object.keys(al)) { const list = al[slot]; const pick = slot === 'optic' ? list[list.length - 1] : slot === 'mag' ? list[list.length - 1] : list.find((x) => x !== 'none' && x !== 'std' && x !== 'iron') || list[0]; L.setAttach(id, slot, pick); }
      c.refreshModel(id); c.refillAll(); c.cancelReload(); c.aimBlend = 0;
    }, id);
  }
  const rows = {};
  const settle = async (n, dt, o, v) => page.evaluate(([n, dt, o, v]) => { for (let i = 0; i < n; i++) window.__tick(dt, o, v); return window.__measure(); }, [n, dt, o, v]);
  const shot = async (name) => { const url = await page.evaluate(() => window.__shot()); fs.writeFileSync(`${OUT}/${id}${FIT ? '_fit' : ''}_${name}.png`, Buffer.from(url.split(',')[1], 'base64')); };
  rows.hip = await settle(40, 0.05, {}, {}); await shot('hip');
  rows.walk = await settle(40, 0.05, {}, { speed: 3 });
  rows.aim = await settle(40, 0.05, { aim: true }, {}); await shot('aim');
  rows.aimCrouch = await settle(40, 0.05, { aim: true }, { crouch: true });
  rows.sprint = await settle(40, 0.05, {}, { sprint: true, speed: 6 }); await shot('sprint');
  // tactical reload: sample at 20%, 40%, 60%, 85%
  await page.evaluate(() => { window.__tick(0.05, {}, {}); });
  const reloadSamples = async (empty) => {
    await page.evaluate((empty) => { const c = window.__opzero.combat, g = c.loadout.gun(c.wid); if (empty) { g.mag = 0; g.chambered = 0; } else { g.mag = Math.max(1, Math.floor(g.mag / 2)); } c.cancelReload(); c.cooldown = 0; c.tryReload(); }, empty);
    const dur = await page.evaluate(() => { const c = window.__opzero.combat; return c.reload ? c.reload.dur : 2; });
    const out = []; let t = 0;
    for (const frac of [0.2, 0.4, 0.6, 0.85]) {
      const steps = Math.max(1, Math.round((frac * dur - t) / 0.05)); t += steps * 0.05;
      out.push(await page.evaluate(([n]) => { for (let i = 0; i < n; i++) window.__tick(0.05, {}, {}); return Object.assign({ reloading: window.__opzero.combat.isReloading }, window.__measure()); }, [steps]));
      if (frac === 0.4) await shot(empty ? 'reloadEmpty' : 'reload');
    }
    await page.evaluate(() => { const c = window.__opzero.combat; c.cancelReload(); c.refillAll(); });
    return out;
  };
  rows.reloadT = await reloadSamples(false);
  rows.reloadE = await reloadSamples(true);
  if (id === 'kr12') { // shell by shell + pump after a shot
    await page.evaluate(() => { const c = window.__opzero.combat, g = c.loadout.gun(c.wid); g.mag = 2; c.cancelReload(); c.cooldown = 0; c.tryReload(); });
    const out = []; for (let k = 0; k < 4; k++) { out.push(await settle(14, 0.05, {}, {})); if (k === 1) await shot('shellReload'); }
    rows.shellReload = out; await page.evaluate(() => { const c = window.__opzero.combat; c.cancelReload(); c.refillAll(); });
    await page.evaluate(() => { const c = window.__opzero.combat; c.cooldown = 0; c.aimBlend = 1; window.__tick(0.016, { aim: true }, {}); c.shootOnce(); });
    rows.pump = []; for (let k = 0; k < 4; k++) { rows.pump.push(await settle(5, 0.05, { aim: true }, {})); if (k === 1) await shot('pump'); }
  }
  all[id] = rows;
  console.log('done', id);
}
fs.writeFileSync(`${OUT}/audit${FIT ? '_fit' : ''}.json`, JSON.stringify({ all, errs }, null, 1));
// ---- judge
let fail = 0; const bad = [];
const flat = (id, rows) => { for (const [state, v] of Object.entries(rows)) for (const [i, m] of (Array.isArray(v) ? v : [v]).entries()) yield_(id, state + (Array.isArray(v) ? '#' + i : ''), m); };
const yield_ = (id, name, m) => {
  const issues = [];
  const tolL = /^(reload|shell|pump)/.test(name) ? 0.06 : 0.03;
  if (m.dR > 0.03) issues.push('right hand ' + (m.dR * 100).toFixed(1) + ' cm off grip');
  if (m.dL > tolL) issues.push('left hand ' + (m.dL * 100).toFixed(1) + ' cm off target');
  if (m.reachR >= 0.999) issues.push('right arm fully stretched (' + m.reachR + ')');
  if (m.reachL >= 0.999 && m.dL > tolL) issues.push('left arm fully stretched (' + m.reachL + ')');
  if (m.pen > 0.11) issues.push('gun inside body by ' + (m.pen * 100).toFixed(0) + ' cm');
  if (m.modelR !== undefined && (m.modelR > 0.12 || m.modelL > 0.12)) issues.push('model hand differs from game hand by ' + (Math.max(m.modelR, m.modelL) * 100).toFixed(0) + ' cm');
  if (issues.length) { fail++; bad.push({ id, state: name, issues, m }); }
};
for (const [id, rows] of Object.entries(all)) flat(id, rows);
for (const b of bad) console.log('ISSUE', b.id, b.state, b.issues.join('; '), JSON.stringify(b.m));
const total = Object.values(all).reduce((s, r) => s + Object.values(r).reduce((q, v) => q + (Array.isArray(v) ? v.length : 1), 0), 0);
console.log(`${total} poses checked, ${fail} with problems`);
console.log(errs.length ? 'PAGE ERRORS ' + JSON.stringify(errs) : 'no page errors');
await browser.close();
process.exit(fail || errs.length ? 1 : 0);
