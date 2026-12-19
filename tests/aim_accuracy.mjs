// Where do the bullets land? Fires real shots through CombatSystem.shootOnce at a big wall high above the city and measures
// the angle between each impact and the crosshair ray, then compares with real-world accuracy figures (1 MOA = 0.000291 rad).
// argv: <url> <out json>
import { chromium } from 'playwright';
import fs from 'node:fs';
const URL_ = process.argv[2] || 'http://localhost:4195/?oz_debug=1'; const OUT = process.argv[3] || '/tmp/aim_accuracy.json';
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl'] });
const page = await browser.newPage({ viewport: { width: 900, height: 560 } });
const errs = []; page.on('pageerror', (e) => errs.push(String(e).slice(0, 300)));
await page.goto(URL_);
await page.waitForFunction(() => window.__opzero && window.__opzero.combat && window.__opzero.hero && window.__opzero.hero.rootGroup, null, { timeout: 400000 });
await page.waitForTimeout(3000);

const data = await page.evaluate(() => {
  const a = window.__opzero, c = a.combat, hero = a.hero, cam = a.camera;
  a.weather.auto = false;
  // stand the hero high above everything, camera 3 m behind and a little to the right, looking along -z (like the real 3rd person view)
  const H = 400, HX = 0, HZ = 0;
  hero.teleportTo(HX, H, HZ, Math.PI);
  hero.smoothedSpeed = 0; hero.isCrouching = false;
  const walls = [];
  const setWall = (D) => { for (const w of walls) a.physics.removeEntry(w); walls.length = 0; walls.push(a.physics.createFixedBox(HX, H, HZ - D, 80, 80, 0.5)); a.physics.world.step(); };
  const pose = () => {
    c.applyPose && c.applyPose(0.016);
    cam.position.set(HX + 0.35, H + 1.7, HZ + 3.0); cam.rotation.set(0, 0, 0); cam.updateMatrixWorld(true);
    hero.rootGroup.updateMatrixWorld(true);
  };
  const rec = [];
  const origHit = c.applyHit.bind(c);
  c.applyHit = (hit, dir, dmg, kind) => { rec.push(hit.point.clone()); };
  const camPos = () => new (cam.position.constructor)().copy(cam.position);
  const out = {};
  const MOA = 0.000291;
  const run = (wid, D, cond, N, burst) => {
    c.activate(wid); setWall(D); pose();
    c.aimBlend = cond.aim ? 1 : 0;
    hero.smoothedSpeed = cond.move ? 3 : 0; hero.isCrouching = !!cond.crouch;
    const st = c.stats; const errs = [], dx = [], dy = [];
    c.bloom = 0;
    for (let i = 0; i < N; i++) {
      c.refillAll(); c.cooldown = 0; c.reload = null;
      if (!burst) c.bloom = 0;
      pose(); c.aimBlend = cond.aim ? 1 : 0; hero.smoothedSpeed = cond.move ? 3 : 0; rec.length = 0;   // applyPose eases aimBlend back, so set it right before the shot
      c.shootOnce();
      c.recoilPitch = 0; c.recoilYaw = 0;
      for (const p of rec) {
        const cp = cam.position, v = p.clone().sub(cp), dist = v.length();
        // crosshair ray = camera forward (-z), so error = angle off -z
        const ang = Math.atan2(Math.hypot(v.x, v.y), -v.z);
        errs.push(ang); dx.push(v.x / -v.z); dy.push(v.y / -v.z);
      }
    }
    return { errs, dx, dy, hits: errs.length, st };
  };
  const stat = (r, shotsPerGroup = 5) => {
    const n = r.errs.length; if (!n) return { n: 0 };
    const mean = r.errs.reduce((s, v) => s + v, 0) / n;
    const sorted = [...r.errs].sort((p, q) => p - q);
    const p95 = sorted[Math.floor(n * 0.95)];
    const cx = r.dx.reduce((s, v) => s + v, 0) / n, cy = r.dy.reduce((s, v) => s + v, 0) / n;
    // extreme spread of consecutive groups
    const es = [];
    for (let g = 0; g + shotsPerGroup <= n; g += shotsPerGroup) {
      let m = 0;
      for (let i = g; i < g + shotsPerGroup; i++) for (let j = i + 1; j < g + shotsPerGroup; j++) m = Math.max(m, Math.hypot(r.dx[i] - r.dx[j], r.dy[i] - r.dy[j]));
      es.push(m);
    }
    const esMean = es.length ? es.reduce((s, v) => s + v, 0) / es.length : 0;
    return { n, meanMOA: +(mean / MOA).toFixed(2), p95MOA: +(p95 / MOA).toFixed(2), groupMOA: +(esMean / MOA).toFixed(2), biasMOA: +(Math.hypot(cx, cy) / MOA).toFixed(2), maxMOA: +(sorted[n - 1] / MOA).toFixed(2) };
  };
  // ---- single-bullet guns: ADS standing, hip standing, ADS moving, 10-round burst bloom
  for (const wid of ['ar7', 'p9', 'sm5', 'dm308', 'lm7']) {
    c.loadout.giveWeapon(wid);
    out[wid] = {};
    for (const D of [25, 50, 100]) {
      if (D > c.loadout && false) continue;
      c.activate(wid);
      if (D > c.stats.range) { out[wid]['D' + D] = 'out of range'; continue; }
      out[wid]['D' + D] = {
        ads: stat(run(wid, D, { aim: true }, 60)),
        hip: stat(run(wid, D, { aim: false }, 60)),
        adsMove: stat(run(wid, D, { aim: true, move: true }, 60)),
        adsCrouch: stat(run(wid, D, { aim: true, crouch: true }, 60)),
        burst10: stat(run(wid, D, { aim: true }, 10, true), 5),
      };
    }
  }
  // ---- shotgun pattern at 25 yd (22.9 m)
  c.loadout.giveWeapon('kr12'); c.activate('kr12');
  {
    const D = 22.9; setWall(D); pose();
    const diam = [], cxs = [];
    for (let i = 0; i < 20; i++) {
      c.refillAll(); c.cooldown = 0; c.bloom = 0; pose(); c.aimBlend = 1; hero.smoothedSpeed = 0; rec.length = 0; c.shootOnce();
      let minx = 1e9, maxx = -1e9, miny = 1e9, maxy = -1e9, n = 0;
      for (const p of rec) { minx = Math.min(minx, p.x); maxx = Math.max(maxx, p.x); miny = Math.min(miny, p.y); maxy = Math.max(maxy, p.y); n++; }
      diam.push(Math.max(maxx - minx, maxy - miny)); cxs.push({ n, cx: (minx + maxx) / 2 - cam.position.x, cy: (miny + maxy) / 2 - cam.position.y });
    }
    out.kr12 = { pelletsPerShot: cxs[0].n, patternDiameter_m_at_25yd: +(diam.reduce((s, v) => s + v, 0) / diam.length).toFixed(2), maxCentreOffset_m: +Math.max(...cxs.map((q) => Math.hypot(q.cx, q.cy))).toFixed(2) };
  }
  // ---- obstacle right next to the camera must not catch the bullet
  c.activate('ar7'); setWall(30); pose(); c.aimBlend = 1; hero.smoothedSpeed = 0;
  const post = a.physics.createFixedBox(HX + 0.35, H + 1.7, HZ + 3.0 - 1.5, 0.15, 2, 0.15); a.physics.world.step();   // 1.5 m in front of the camera, on the aim line, still behind the muzzle
  { let hitsPost = 0, hitsWall = 0; for (let i = 0; i < 12; i++) { c.refillAll(); c.cooldown = 0; c.bloom = 0; pose(); c.aimBlend = 1; rec.length = 0; c.shootOnce(); for (const p of rec) { if (Math.abs(p.z - (HZ - 30)) < 0.7) hitsWall++; else hitsPost++; } } out.obstacle = { hitsWall, hitsOther: hitsPost }; }
  c.applyHit = origHit;
  // reticle gap vs real cone
  c.activate('ar7'); c.aimBlend = 1; hero.smoothedSpeed = 0; c.bloom = 0;
  out.reticle = { adsConeMOA: +(c.currentCone() / MOA).toFixed(2), hipConeMOA: (() => { c.aimBlend = 0; return +(c.currentCone() / MOA).toFixed(2); })() };
  return out;
});
fs.writeFileSync(OUT, JSON.stringify({ data, errs }, null, 1));
const R = []; const ck = (n, ok, note) => { R.push(ok); console.log((ok ? 'PASS ' : 'FAIL ') + n + (note !== undefined ? ' ' + JSON.stringify(note) : '')); };
for (const w of ['ar7', 'p9', 'sm5', 'dm308', 'lm7']) for (const D of ['D25', 'D50', 'D100']) { const d = data[w][D]; console.log(w, D, typeof d === 'string' ? d : JSON.stringify(d)); }
console.log('kr12', JSON.stringify(data.kr12)); console.log('obstacle', JSON.stringify(data.obstacle)); console.log('reticle', JSON.stringify(data.reticle));
const A = data.ar7.D50;
ck('AR-7 aimed, standing: 5-shot group within real carbine range (1.5-6 MOA)', A.ads.groupMOA >= 1.5 && A.ads.groupMOA <= 6, A.ads);
ck('AR-7 shots are centred on the crosshair (bias < 0.5 MOA)', A.ads.biasMOA < 0.5 && A.hip.biasMOA < 5, { ads: A.ads.biasMOA, hip: A.hip.biasMOA });
ck('hip fire is clearly looser than aimed (>= 3x)', A.hip.meanMOA >= 3 * A.ads.meanMOA, { hip: A.hip.meanMOA, ads: A.ads.meanMOA });
ck('hip fire not absurd (mean error < 40 MOA ~ 1.2 m at 100 m)', A.hip.meanMOA < 40, A.hip.meanMOA);
ck('moving worsens aim, crouching improves it', A.adsMove.meanMOA > A.ads.meanMOA && A.adsCrouch.meanMOA < A.ads.meanMOA, { move: A.adsMove.meanMOA, ads: A.ads.meanMOA, crouch: A.adsCrouch.meanMOA });
ck('error is the same angle at 25, 50 and 100 m (a cone, not a fixed offset)', Math.abs(data.ar7.D25.ads.meanMOA - data.ar7.D100.ads.meanMOA) < 0.8 * data.ar7.D50.ads.meanMOA, { d25: data.ar7.D25.ads.meanMOA, d100: data.ar7.D100.ads.meanMOA });
ck('10-round auto burst stays tight (mean < 14 MOA)', A.burst10.meanMOA < 14, A.burst10);
ck('pistol 9mm aimed within 3-12 MOA group', data.p9.D25.ads.groupMOA >= 3 && data.p9.D25.ads.groupMOA <= 12, data.p9.D25.ads);
const dm = data.dm308.D100; ck('DM-308 marksman aimed is tighter than AR-7 and under 3 MOA group', dm.ads.groupMOA < A.ads.groupMOA && dm.ads.groupMOA < 3, { dm: dm.ads.groupMOA, ar: A.ads.groupMOA });
ck('12-gauge pattern at 25 yd is 0.4-1.0 m wide (real buckshot 0.5-0.9 m)', data.kr12.patternDiameter_m_at_25yd >= 0.4 && data.kr12.patternDiameter_m_at_25yd <= 1.0, data.kr12);
ck('shotgun fires 8 pellets', data.kr12.pelletsPerShot === 8, data.kr12.pelletsPerShot);
ck('an obstacle beside the camera no longer catches the bullet', data.obstacle.hitsWall >= 11 && data.obstacle.hitsOther === 0, data.obstacle);
ck('no page errors', errs.length === 0, errs);
await browser.close();
if (R.some((x) => !x)) { console.log('AIM FAIL'); process.exit(1); } else console.log('AIM PASS');
