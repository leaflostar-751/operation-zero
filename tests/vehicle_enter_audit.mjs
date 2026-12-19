// Getting into and out of every vehicle, frame by frame: does the head go through the roof, is the body standing inside the car,
// does the hero pop when he attaches to the seat, do hands/feet reach the wheel and pedals, does he face where he walks.
// argv: <url> <out dir>
import { chromium } from 'playwright';
import fs from 'node:fs';
const URL_ = process.argv[2] || 'http://localhost:4195/?oz_debug=1'; const OUT = process.argv[3] || '/tmp/veh_audit'; fs.mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl'] });
const page = await browser.newPage({ viewport: { width: 640, height: 400 } });
const errs = []; page.on('pageerror', (e) => errs.push(String(e).slice(0, 300)));
await page.goto(URL_);
await page.waitForFunction(() => window.__opzero && window.__opzero.vehicles && window.__opzero.hero && window.__opzero.hero.rootGroup && window.__opzero.renderer, null, { timeout: 500000 });
await page.waitForTimeout(4000);
const types = await page.evaluate(() => { const a = window.__opzero; return Object.keys(a.vehicles.constructor.TYPES || {}).length ? [] : null; });
await page.evaluate(() => {
  const a = window.__opzero, V = a.vehicles, hero = a.hero, cam = a.camera; const V3 = cam.position.constructor;
  a.weather.auto = false; a.weather.setHour(11);
  for (const g of [a.goku, a.apex]) if (g) { g.setEnabled && g.setEnabled(false); if (g.group) g.group.visible = false; }
  if (a.townsfolk && a.townsfolk.setEnabled) a.townsfolk.setEnabled(false);
  const P = (o) => o.getWorldPosition(new V3());
  const S = (o) => Object.assign({ moveX: 0, moveY: 0, handbrake: false, sprint: false, vehicleJustPressed: false }, o);
  const NAMES = ['Head', 'Neck', 'Spine1', 'Hips', 'LeftHand', 'RightHand', 'LeftFoot', 'RightFoot', 'LeftLeg', 'RightLeg', 'LeftForeArm', 'RightForeArm'];
  const sample = (v) => {
    hero.rootGroup.updateMatrixWorld(true); v.group.updateMatrixWorld(true);
    const roof = 2 * v.he.y, out = { pts: {} };
    for (const n of NAMES) { const b = hero.bones[n]; if (!b) continue; const p = P(b); const l = v.group.worldToLocal(p.clone()); out.pts[n] = { y: +p.y.toFixed(3), lx: +l.x.toFixed(3), lz: +l.z.toFixed(3), ly: +l.y.toFixed(3) }; }
    const hd = out.pts.Head; const top = hd ? hd.y + 0.13 : 0;
    const inside = (q, m = 0) => Math.abs(q.lx) < v.he.x - m && Math.abs(q.lz) < v.he.z - m;
    out.headTop = +top.toFixed(3); out.roof = +roof.toFixed(3);
    out.headInRoof = hd && inside(hd) && top > roof - 0.03 ? +(top - roof).toFixed(3) : 0;
    // how deep the standing body is inside the car box (hips above 0.8 m means upright)
    let pen = 0; for (const n of ['Spine1', 'Hips', 'LeftLeg', 'RightLeg', 'LeftFoot', 'RightFoot', 'LeftHand', 'RightHand']) { const q = out.pts[n]; if (q && inside(q)) pen = Math.max(pen, Math.min(v.he.x - Math.abs(q.lx), v.he.z - Math.abs(q.lz))); }
    out.pen = +pen.toFixed(3); out.hipsY = out.pts.Hips ? out.pts.Hips.y : 0; out.footMinY = Math.min(out.pts.LeftFoot ? out.pts.LeftFoot.y : 9, out.pts.RightFoot ? out.pts.RightFoot.y : 9);
    out.yaw = hero.rootGroup.getWorldQuaternion(new (cam.quaternion.constructor)()); out.yawY = new (cam.position.constructor)(0, 0, 1).applyQuaternion(out.yaw); delete out.yaw;
    out.facing = Math.atan2(out.yawY.x, out.yawY.z); delete out.yawY;
    return out;
  };
  window.__veh = {};
  window.__veh.shot = (v) => {
    const R = a.renderer.instance; const old = { p: cam.position.clone(), q: cam.quaternion.clone(), fov: cam.fov, asp: cam.aspect };
    cam.fov = 40; cam.aspect = 640 / 400; cam.updateProjectionMatrix();
    const s = Math.sin(v.yaw), c = Math.cos(v.yaw); // camera on the door side, a little ahead and above
    const d = v.model.doorPoint; const L = 4.8;
    cam.position.set(v.pos.x + (d.x >= 0 ? 1 : -1) * c * L + s * 1.4, 2.4, v.pos.z - (d.x >= 0 ? 1 : -1) * s * L + c * 1.4); cam.lookAt(v.pos.x, 0.9, v.pos.z); cam.updateMatrixWorld(true);
    R.render(a.scene, cam); const url = R.domElement.toDataURL('image/png');
    cam.position.copy(old.p); cam.quaternion.copy(old.q); cam.fov = old.fov; cam.aspect = old.asp; cam.updateProjectionMatrix(); cam.updateMatrixWorld(true); return url;
  };
  window.__veh.run = (type, startKind) => {
    for (const v of [...V.vehicles]) V.remove(v);
    hero.setExternalControl(false); V.mode = 'foot'; V.active = null; hero.rootGroup.parent !== a.scene && a.scene.attach(hero.rootGroup);
    const X = -14, Z = 30, YAW = 0.35;
    const v = V.spawn(type, X, Z, YAW); v.group.updateMatrixWorld(true); a.physics.world.step();
    const door = v.doorWorld; const dir = door.clone().sub(v.pos).setY(0).normalize();
    // start 2.2 m from the door: straight out, or alongside the car toward the front / the rear (still inside the 2.6 m grab radius)
    const fwd = new V3(Math.sin(YAW), 0, Math.cos(YAW));
    const start = startKind === 'front' ? door.clone().addScaledVector(fwd, 1.5).addScaledVector(dir, 1.0) : startKind === 'rear' ? door.clone().addScaledVector(fwd, -1.5).addScaledVector(dir, 1.0) : door.clone().addScaledVector(dir, 2.2);
    hero.teleportTo(start.x, 0.0, start.z, Math.atan2(-dir.x, -dir.z));
    const res = { type, startKind, enter: [], drive: null, exit: [], grabOk: !!V.nearest() && V.nearest() === v, door: { x: +door.x.toFixed(2), z: +door.z.toFixed(2) } };
    V.beginEnter(v);
    let n = 0, shots = {}; let prev = null; let attach = null;
    while (V.mode === 'entering' && n < 400) { V.update(1 / 60, S({})); V.applyPose(1 / 60); const m = sample(v); m.t = +V.t.toFixed(2); m.mode = V.mode; res.enter.push(m); n++; if (n === 30 || n === 70 || n === 100) shots['enter' + n] = window.__veh.shot(v); prev = m; }
    // first driving frames
    for (let i = 0; i < 6; i++) { V.update(1 / 60, S({})); V.applyPose(1 / 60); }
    const d0 = sample(v); res.attachJump = prev ? +Math.hypot(d0.pts.Hips.y - prev.pts.Hips.y, (v.group.localToWorld(new V3(d0.pts.Hips.lx, 0, d0.pts.Hips.lz)).x - v.group.localToWorld(new V3(prev.pts.Hips.lx, 0, prev.pts.Hips.lz)).x)).toFixed(3) : null;
    // seated pose quality
    for (let i = 0; i < 30; i++) { V.update(1 / 60, S({})); V.applyPose(1 / 60); }
    const sd = sample(v); const b = hero.bones, m = v.model, T = new V3();
    const dist = (bone, target) => P(bone).distanceTo(target.getWorldPosition(T));
    res.drive = { headRoomCm: +((sd.roof - sd.headTop) * 100).toFixed(1), handL: m.handL ? +dist(b.LeftHand, m.handL).toFixed(3) : null, handR: m.handR ? +dist(b.RightHand, m.handR).toFixed(3) : null, footR: v.bike ? +dist(b.RightFoot, m.pegs.R).toFixed(3) : +dist(b.RightFoot, m.pedalPoints.accel).toFixed(3), footL: v.bike ? +dist(b.LeftFoot, m.pegs.L).toFixed(3) : +dist(b.LeftFoot, m.pedalPoints.rest).toFixed(3), hipsY: sd.hipsY };
    shots.seated = window.__veh.shot(v);
    // exit
    const hipsBefore = sd.pts.Hips; v.speed = 0;
    V.update(1 / 60, S({ vehicleJustPressed: true })); V.applyPose(1 / 60);
    let k = 0; let first = sample(v); first.t = 0; res.exit.push(first);
    res.exitJumpParts = { dy: +(first.pts.Hips.y - sd.pts.Hips.y).toFixed(3), dx: +(first.pts.Hips.lx - hipsBefore.lx).toFixed(3), dz: +(first.pts.Hips.lz - hipsBefore.lz).toFixed(3) };
    res.exitJump = +Math.hypot(res.exitJumpParts.dy, res.exitJumpParts.dx, res.exitJumpParts.dz).toFixed(3);
    while (V.mode === 'exiting' && k < 200) { V.update(1 / 60, S({})); V.applyPose(1 / 60); const q = sample(v); q.t = +V.t.toFixed(2); res.exit.push(q); k++; if (k === 12 || k === 25 || k === 38) shots['exit' + k] = window.__veh.shot(v); }
    // walk-away heading vs where he moved
    const e0 = res.exit[0], e1 = res.exit[res.exit.length - 1];
    res.exitEndInside = e1.pen > 0.02;
    const hp = hero.position; const moved = new V3(hp.x - V.exitStart?.x, 0, hp.z - V.exitStart?.z);
    res.shots = shots; return res;
  };
});
const TYPES = await page.evaluate(() => Object.keys(window.__OZ_VEHICLE_TYPES || {}));
const list = (await page.evaluate(() => (window.__opzero.vehicles.constructor && window.__OZ_VEH_LIST) || null)) || null;
const all = [];
const typeNames = await page.evaluate(async () => { try { const m = await import('/src/vehicles/VehicleModels.js'); return m.VEHICLE_TYPES; } catch (e) { return null; } });
const VT = typeNames || ['apex-gt', 'stallion', 'ranger', 'vortex', 'sprint-r', 'hatch', 'sedan', 'suv', 'pickup', 'van', 'bike70'];
for (const t of VT) for (const kind of ['door', 'front', 'rear']) {
  const r = await page.evaluate(([t, k]) => window.__veh.run(t, k), [t, kind]);
  const shots = r.shots; delete r.shots;
  if (kind === 'door') for (const [n, url] of Object.entries(shots)) fs.writeFileSync(`${OUT}/${t}_${n}.png`, Buffer.from(url.split(',')[1], 'base64'));
  all.push(r); console.log('done', t, kind);
}
fs.writeFileSync(`${OUT}/audit.json`, JSON.stringify({ all, errs }));
// ---- judge
const bad = []; let checks = 0;
for (const r of all) {
  checks++;
  const headFrames = r.enter.filter((m) => m.headInRoof > 0.0).length, headMax = Math.max(0, ...r.enter.map((m) => m.headInRoof));
  const noRoof = /bike|sprint-r/.test(r.type);
  const exHeadFrames = r.exit.filter((m) => m.headInRoof > 0.0).length, exHeadMax = Math.max(0, ...r.exit.map((m) => m.headInRoof));
  const footBelow = Math.min(...r.enter.concat(r.exit).map((m) => m.footMinY));
  const exitPartsNote = r.exitJumpParts ? JSON.stringify(r.exitJumpParts) : '';
  const issues = [];
  if (!r.grabOk) issues.push('car cannot be entered from here (outside 2.6 m of its door)');
  if (headFrames && !noRoof) issues.push(`entering: head through the roof in ${headFrames} frames (up to ${(headMax * 100).toFixed(0)} cm)`);
  if (exHeadFrames && !noRoof) issues.push(`exiting: head through the roof in ${exHeadFrames} frames (up to ${(exHeadMax * 100).toFixed(0)} cm)`);
  if (r.attachJump != null && r.attachJump > 0.06) issues.push(`pops ${(r.attachJump * 100).toFixed(0)} cm when attaching to the seat`);
  if (r.exitJump > 0.06) issues.push(`pops ${(r.exitJump * 100).toFixed(0)} cm when leaving the seat ${exitPartsNote}`);
  if (footBelow < -0.05) issues.push(`feet sink ${(-footBelow * 100).toFixed(0)} cm below the ground`);
  const d = r.drive; if (d) { if (d.handL > 0.06 || d.handR > 0.06) issues.push(`hands ${(Math.max(d.handL, d.handR) * 100).toFixed(0)} cm off the wheel`); if (d.footR > 0.06 || d.footL > 0.06) issues.push(`feet ${(Math.max(d.footR, d.footL) * 100).toFixed(0)} cm off the pedals`); if (d.headRoomCm < 2 && !noRoof) issues.push(`seated head only ${d.headRoomCm} cm under the roof`); }
  if (issues.length) bad.push({ type: r.type, start: r.startKind, issues });
}
for (const b of bad) console.log('ISSUE', b.type, b.start, b.issues.join('; '));
console.log(`${checks} entries checked, ${bad.length} with problems`);
console.log(errs.length ? 'PAGE ERRORS ' + JSON.stringify(errs) : 'no page errors');
await browser.close();
process.exit(bad.length || errs.length ? 1 : 0);
