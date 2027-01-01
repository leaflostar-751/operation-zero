// AUDIO AUDIT (OZ-053): sound measured with numbers, not "it seems to play".
//   A  ground lookup      what is under a foot: road / pavement / park / water / painted ground (surfaceAt)
//   B  footstep spectra   every surface rendered offline: loudness, brightness (spectral centroid), length must DIFFER per surface
//   C  heel-strike timing steps come from the real foot plants of hero, GOKU, APEX, a townsperson; left/right alternate; rate vs speed
//   D  live sound         the real audio graph is tapped with an analyser: a step makes a signal, silence makes none
//   E  bullet whiz-by     geometry of a passing bullet: crack only when it passes close, report arrives late (distance / 343 m/s)
//   F  zombie steps       the shamble emits steps from its own gait, far zombies are skipped
// Usage: node tests/audio_audit.mjs <url> <out.json>
import { chromium } from 'playwright';
import fs from 'node:fs';
const base = process.argv[2] || 'http://localhost:5173/', outFile = process.argv[3] || 'audio_audit.json';
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl', '--autoplay-policy=no-user-gesture-required'] });
const p = await b.newPage({ viewport: { width: 480, height: 320 } });
const errs = []; p.on('pageerror', (e) => errs.push(String(e).slice(0, 240)));
await p.goto(base + (base.includes('?') ? '&' : '?') + 'oz_debug=1');
await p.waitForFunction(() => window.__opzero && window.__opzero.hero && window.__opzero.goku && window.__opzero.apex && window.__opzero.townsfolk && window.__opzero.audio, null, { timeout: 280000 });
await p.waitForTimeout(3000);

const out = [];
const say = (ok, name, data) => { out.push({ ok, name, data }); console.log((ok ? 'PASS ' : 'FAIL ') + name + ' ' + JSON.stringify(data).slice(0, 420)); };

/* ------------------------------------------------------------ A: ground lookup */
await p.evaluate(() => { const a = window.__opzero; a.gameLoop.stop(); a.world.city._splatPixels(); });   // the game starts reading the painted ground by itself; make sure
await p.waitForTimeout(2500);
const A = await p.evaluate(() => {
  const a = window.__opzero, c = a.world.city, I = c.index, res = {};
  const seg = (r, k) => { const [x0, z0] = r.pts[k], [x1, z1] = r.pts[k + 1]; const L = Math.hypot(x1 - x0, z1 - z0) || 1; return { mx: (x0 + x1) / 2, mz: (z0 + z1) / 2, nx: -(z1 - z0) / L, nz: (x1 - x0) / L, L }; };
  for (const type of ['highway', 'main', 'street']) {
    const roads = I.roads.filter((r) => r.type === type && r.pts.length > 3).slice(0, 8);
    let onRoad = 0, edge = 0, n = 0, edgeSurf = {};
    for (const r of roads) {
      let best = 0, bk = 0; for (let k = 0; k < r.pts.length - 1; k++) { const s = seg(r, k); if (s.L > best) { best = s.L; bk = k; } }
      const s = seg(r, bk); n++;
      if (c.surfaceAt(s.mx, s.mz) === 'asphalt') onRoad++;
      const off = r.w / 2 + 1.2, e = c.surfaceAt(s.mx + s.nx * off, s.mz + s.nz * off); edgeSurf[e] = (edgeSurf[e] || 0) + 1;
      if (e === (type === 'main' ? 'concrete' : 'gravel')) edge++;
    }
    res[type] = { roads: n, asphaltOnCentre: onRoad, edgeOK: edge, edgeSurf };
  }
  // parks: random points inside each polygon (own point-in-polygon) must be grass (park) or puddle (pond)
  const pip = (pts, x, z) => { let ins = false; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) { const xi = pts[i][0], zi = pts[i][1], xj = pts[j][0], zj = pts[j][1]; if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) ins = !ins; } return ins; };
  res.parks = [];
  for (const pk of I.parks || []) {
    let a0 = 1e9, b0 = 1e9, c0 = -1e9, d0 = -1e9; for (const q of pk.pts) { a0 = Math.min(a0, q[0]); c0 = Math.max(c0, q[0]); b0 = Math.min(b0, q[1]); d0 = Math.max(d0, q[1]); }
    let n = 0, grass = 0, puddle = 0, road = 0, other = 0, seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let t = 0; t < 600 && n < 60; t++) { const x = a0 + rnd() * (c0 - a0), z = b0 + rnd() * (d0 - b0); if (!pip(pk.pts, x, z)) continue; n++; const s = c.surfaceAt(x, z); if (s === 'grass') grass++; else if (s === 'puddle') puddle++; else if (s === 'asphalt') road++; else other++; }
    res.parks.push({ id: pk.id, kind: pk.kind, n, grass, puddle, road, other });
  }
  // canal centre line
  let cp = 0, cn = 0, cb = 0; const sp = c.canal.sp; for (let i = 0; i < sp.length - 1; i += Math.max(1, Math.floor(sp.length / 25))) { const x = (sp[i][0] + sp[i + 1][0]) / 2, z = (sp[i][1] + sp[i + 1][1]) / 2; cn++; const s = c.surfaceAt(x, z); if (s === 'puddle') cp++; else if (s === 'asphalt') cb++; }
  res.canal = { samples: cn, water: cp, bridgeRoad: cb };
  // painted ground: grid over the whole map away from roads/parks/canal -> count grass vs dirt, and the splat must be loaded
  const S = I.splat; let g = 0, d = 0, o = 0; const tally = {};
  for (let i = 0; i < 4000; i++) { const x = S.x0 + (i * 7919 % 1000) / 1000 * S.w, z = S.z0 + (i * 104729 % 997) / 997 * S.h; const s = c.surfaceAt(x, z); tally[s] = (tally[s] || 0) + 1; }
  res.ground = { splatLoaded: !!c._splatPx, tally };
  return res;
});
{
  const roadsOK = ['highway', 'main', 'street'].every((t) => A[t].roads === 0 || A[t].asphaltOnCentre >= A[t].roads * 0.75);
  const edgeOK = ['highway', 'main', 'street'].every((t) => A[t].roads === 0 || A[t].edgeOK >= A[t].roads * 0.5);
  say(roadsOK, 'A1 road centre line is asphalt (>=75% per road type)', { highway: A.highway, main: A.main, street: A.street });
  say(edgeOK, 'A2 verge beside the road: concrete (main) / gravel (others), >=50% (other roads, parks or water can sit there)', { highway: A.highway.edgeSurf, main: A.main.edgeSurf, street: A.street.edgeSurf });
  const parksOK = A.parks.every((k) => k.n > 0 && (k.kind === 'water' ? k.puddle >= k.n * 0.8 : (k.grass >= k.n * 0.6 && k.grass + k.road === k.n)));
  say(parksOK, 'A3 inside a park: grass (a road that crosses the park stays asphalt), inside a pond: water', A.parks);
  say(A.canal.samples > 0 && A.canal.water + A.canal.bridgeRoad === A.canal.samples && A.canal.water > 0, 'A4 canal centre line: water (or road where a bridge crosses it)', A.canal);
  const gtot = Object.values(A.ground.tally).reduce((s, v) => s + v, 0), gd = (A.ground.tally.grass || 0) + (A.ground.tally.dirt || 0);
  say(A.ground.splatLoaded && (A.ground.tally.dirt || 0) > 0 && (A.ground.tally.grass || 0) > 0, 'A5 painted ground is read (both grass and dirt exist over the map)', { ...A.ground, groundShare: +(gd / gtot).toFixed(2) });
}

/* ------------------------------------------------------------ B: footstep spectra, offline */
const B = await p.evaluate(async () => { const au = window.__opzero.audio; const r = {}; for (const s of ['asphalt', 'concrete', 'gravel', 'dirt', 'grass', 'wood', 'metal', 'puddle']) r[s] = await au.renderStep(s); return r; });
{
  const names = Object.keys(B); let minSep = 9, worst = '';
  for (let i = 0; i < names.length; i++) for (let j = i + 1; j < names.length; j++) {
    const x = B[names[i]], y = B[names[j]];
    // separation = biggest relative difference in brightness, length or loudness (log scale)
    const sep = Math.max(Math.abs(Math.log(x.centroid_hz / y.centroid_hz)), Math.abs(Math.log((x.length_s + 0.01) / (y.length_s + 0.01))) * 0.8, Math.abs(Math.log(x.rms / y.rms)) * 0.8);
    if (sep < minSep) { minSep = sep; worst = names[i] + '/' + names[j]; }
  }
  say(names.every((n) => B[n].peak > 0.05 && B[n].peak < 1.6), 'B1 every surface makes a sound of sensible level (peak 0.05..1.6)', Object.fromEntries(names.map((n) => [n, B[n].peak])));
  say(minSep > 0.12, 'B2 every pair of surfaces differs clearly (centroid / length / loudness, log distance > 0.12)', { minSep: +minSep.toFixed(3), closestPair: worst, table: B });
  say(B.metal.length_s > 2 * B.asphalt.length_s && B.gravel.centroid_hz > B.dirt.centroid_hz && B.grass.centroid_hz > B.dirt.centroid_hz, 'B3 physical sense: metal rings longer than asphalt, gravel and grass are brighter than dirt', { metalLen: B.metal.length_s, asphaltLen: B.asphalt.length_s, gravelHz: B.gravel.centroid_hz, grassHz: B.grass.centroid_hz, dirtHz: B.dirt.centroid_hz });
}

/* ------------------------------------------------------------ C: heel-strike events from the real foot plants */
const C = await p.evaluate(() => {
  const a = window.__opzero, au = a.audio; a.gameLoop.stop();
  const FD = 1 / 60, V3 = a.hero.rootGroup.position.constructor;
  let npc = a.townsfolk.npcs[0]; if (!npc) npc = a.townsfolk.makeNpc(40, 40, 0);
  const subj = { hero: { anim: a.hero.animController, group: a.hero.rootGroup }, GOKU: { anim: a.goku.anim, group: a.goku.group }, APEX: { anim: a.apex.anim, group: a.apex.group }, NPC: { anim: npc.anim, group: npc.group } };
  const info = (v) => ({ horizontalSpeed: v, airTime: 0, verticalVelocity: 0, isCrouching: false, isSprinting: v > 5.2, justJumped: false, yawDelta: 0, forwardSpeed: v });
  const res = {};
  for (const [name, s] of Object.entries(subj)) {
    res[name] = {};
    for (const v of [1.5, 3.8, 6.4]) {
      const { anim, group } = s; const keep = anim.onFootstep, ev = [];
      anim.onFootstep = (side, pos, spd) => ev.push({ side, t: t, x: pos.x, z: pos.z, spd });
      group.position.set(0, group.position.y, 0); group.rotation.set(0, 0, 0);
      anim.transitionTo('idle', 0.01); for (let i = 0; i < 30; i++) anim.update(FD, info(0));
      let t = 0; const N = Math.round(8 / FD);
      for (let i = 0; i < N; i++) { t = i * FD; group.position.z += v * FD; anim.update(FD, info(v)); }
      anim.onFootstep = keep;
      const late = ev.filter((e) => e.t > 2);        // after the start-up
      const dts = late.slice(1).map((e, i) => e.t - late[i].t);
      let alt = 0; for (let i = 1; i < late.length; i++) if (late[i].side !== late[i - 1].side) alt++;
      const T = late.length > 1 ? late[late.length - 1].t - late[0].t : 1;
      res[name][v] = { steps: late.length, perSec: +((late.length - 1) / T).toFixed(2), alternate: late.length > 1 ? +(alt / (late.length - 1)).toFixed(2) : 0, minGap: +Math.min(...dts, 9).toFixed(3), stepLen: +(v / ((late.length - 1) / T)).toFixed(2) };
    }
  }
  return res;
});
for (const [name, r] of Object.entries(C)) {
  const ok = [1.5, 3.8, 6.4].every((v) => r[v].steps >= 6 && r[v].alternate >= 0.9 && r[v].minGap > 0.15) && r[6.4].perSec > r[1.5].perSec;
  say(ok, `C ${name}: steps fire at heel strike, left/right alternate, faster when running`, r);
}

/* ------------------------------------------------------------ C2: a walk across the map gives the surfaces under the feet */
const C2 = await p.evaluate(() => {
  const a = window.__opzero, au = a.audio, c = a.world.city, FD = 1 / 60; const { anim, group } = { anim: a.hero.animController, group: a.hero.rootGroup };
  // a line from the middle of a main road, across the verge, to 40 m away; a step is asked for its ground
  const r = c.index.roads.find((q) => q.type === 'main' && q.pts.length > 3); let best = 0, k = 0; for (let i = 0; i < r.pts.length - 1; i++) { const L = Math.hypot(r.pts[i + 1][0] - r.pts[i][0], r.pts[i + 1][1] - r.pts[i][1]); if (L > best) { best = L; k = i; } }
  const [x0, z0] = r.pts[k], [x1, z1] = r.pts[k + 1]; const L = Math.hypot(x1 - x0, z1 - z0), nx = -(z1 - z0) / L, nz = (x1 - x0) / L;
  const sx = (x0 + x1) / 2, sz = (z0 + z1) / 2; const seen = []; const keep = anim.onFootstep;
  anim.onFootstep = (side, pos, spd) => seen.push({ d: Math.round(Math.hypot(pos.x - sx, pos.z - sz)), s: c.surfaceAt(pos.x, pos.z) });
  group.position.set(sx, group.position.y, sz); group.rotation.set(0, Math.atan2(nx, nz), 0);
  anim.transitionTo('idle', 0.01); for (let i = 0; i < 30; i++) anim.update(FD, { horizontalSpeed: 0, airTime: 0, verticalVelocity: 0, isCrouching: false, isSprinting: false, justJumped: false, yawDelta: 0, forwardSpeed: 0 });
  for (let i = 0; i < 25 * 60; i++) { group.position.x += nx * 1.6 * FD; group.position.z += nz * 1.6 * FD; anim.update(FD, { horizontalSpeed: 1.6, airTime: 0, verticalVelocity: 0, isCrouching: false, isSprinting: false, justJumped: false, yawDelta: 0, forwardSpeed: 1.6 }); }
  anim.onFootstep = keep;
  const seq = []; for (const e of seen) if (!seq.length || seq[seq.length - 1].s !== e.s) seq.push({ s: e.s, from_m: e.d });
  return { roadWidth: r.w, steps: seen.length, seq };
});
say(C2.steps > 10 && C2.seq.length >= 2 && C2.seq[0].s === 'asphalt', 'C2 walking away from a road centre: the ground under the steps changes (asphalt first, then the verge / ground)', C2);

/* ------------------------------------------------------------ D: live audio graph is tapped with an analyser */
const D = await p.evaluate(async () => {
  const a = window.__opzero, au = a.audio; const c = au.ensure(); if (!c) return { ctx: false };
  await c.resume().catch(() => {});
  const an = c.createAnalyser(); an.fftSize = 2048; au.master.connect(an); const buf = new Float32Array(an.fftSize);
  const peak = async (wait) => { await new Promise((r) => setTimeout(r, wait)); an.getFloatTimeDomainData(buf); let m = 0; for (const v of buf) m = Math.max(m, Math.abs(v)); return m; };
  const e = a.camera.matrixWorld.elements, ear = { x: e[12], y: e[13] - 1.4, z: e[14] - 3 };
  au.update(0.016, a.camera);
  const res = { state: c.state, sampleRate: c.sampleRate };
  await new Promise((r) => setTimeout(r, 300)); res.silence = +(await peak(10)).toFixed(4);
  // reset stats then play 6 steps on different surfaces 1 m in front of the ear
  for (const s of ['asphalt', 'gravel', 'grass', 'metal']) { au.step('hero', { x: ear.x, y: 0, z: ear.z - 0.5 }, 3, s); res['peak_' + s] = +(await peak(30)).toFixed(3); await new Promise((r) => setTimeout(r, 300)); }
  // panning: a step far to the left vs right of the listener must give different left/right energy. Use a splitter on a separate analyser pair.
  const sp = c.createChannelSplitter(2), aL = c.createAnalyser(), aR = c.createAnalyser(); aL.fftSize = aR.fftSize = 2048; au.master.connect(sp); sp.connect(aL, 0); sp.connect(aR, 1);
  const bl = new Float32Array(2048), br = new Float32Array(2048);
  const fw = { x: -e[8], z: -e[10] }, rt = { x: -fw.z, z: fw.x };   // right-hand direction on the ground (forward (0,-1) -> right (+1,0))
  const side = async (sgn) => { let mL = 0, mR = 0; au.step('npc', { x: e[12] + rt.x * 4 * sgn + fw.x * 2, y: 0, z: e[14] + rt.z * 4 * sgn + fw.z * 2 }, 3, 'concrete'); for (let k = 0; k < 6; k++) { await new Promise((r) => setTimeout(r, 15)); aL.getFloatTimeDomainData(bl); aR.getFloatTimeDomainData(br); for (let i = 0; i < 2048; i++) { mL = Math.max(mL, Math.abs(bl[i])); mR = Math.max(mR, Math.abs(br[i])); } } await new Promise((r) => setTimeout(r, 300)); return { L: +mL.toFixed(4), R: +mR.toFixed(4) }; };
  res.rightSide = await side(1); res.leftSide = await side(-1);
  // distance: the same step 3 m and 40 m away
  const dist = async (d) => { let m = 0; au.step('npc', { x: e[12] + fw.x * d, y: 0, z: e[14] + fw.z * d }, 3, 'concrete'); for (let k = 0; k < 6; k++) { await new Promise((r) => setTimeout(r, 15)); an.getFloatTimeDomainData(buf); for (const v of buf) m = Math.max(m, Math.abs(v)); } await new Promise((r) => setTimeout(r, 300)); return +m.toFixed(4); };
  res.near3m = await dist(3); res.far40m = await dist(40);
  res.stats = JSON.parse(JSON.stringify(au.stats));
  return res;
});
if (D.ctx === false) say(false, 'D audio context could not be created', D);
else {
  say(D.state === 'running' && D.silence < 0.002, 'D1 real audio graph runs, and is silent when nothing plays', { state: D.state, silence: D.silence });
  say(['asphalt', 'gravel', 'grass', 'metal'].every((s) => D['peak_' + s] > 0.01), 'D2 a footstep on each surface reaches the output (peak > 0.01)', { asphalt: D.peak_asphalt, gravel: D.peak_gravel, grass: D.peak_grass, metal: D.peak_metal });
  say(D.rightSide.R > D.rightSide.L * 1.3 && D.leftSide.L > D.leftSide.R * 1.3, 'D3 3D panning: a step on the right is louder in the right ear, on the left in the left ear (x1.3)', { rightSide: D.rightSide, leftSide: D.leftSide });
  say(D.near3m > D.far40m * 3, 'D4 distance: the same step 3 m away is >3x louder than at 40 m', { near3m: D.near3m, far40m: D.far40m });
}

/* ------------------------------------------------------------ E: bullet whiz-by geometry */
const E = await p.evaluate(() => {
  const a = window.__opzero, au = a.audio, res = {};
  const ear = { x: 0, y: 1.6, z: 0 }; const w0 = au.stats.whizz;
  // shooter 900 m away at +z, bullet flies to -z and passes 2 m to the side of the ear
  au.flyby({ x: 2, y: 1.6, z: 900 }, { x: 2, y: 1.6, z: -100 }, ear); res.close = { ...au.last.flyby, whizzed: au.stats.whizz - w0 };
  const w1 = au.stats.whizz; au.flyby({ x: 40, y: 1.6, z: 900 }, { x: 40, y: 1.6, z: -100 }, ear); res.far = { ...au.last.flyby, whizzed: au.stats.whizz - w1 };
  const w2 = au.stats.whizz; au.flyby({ x: 2, y: 1.6, z: -5 }, { x: 2, y: 1.6, z: -900 }, ear); res.goingAway = { ...au.last.flyby, whizzed: au.stats.whizz - w2 };
  const w3 = au.stats.whizz; au.flyby({ x: 0.5, y: 1.6, z: 200 }, { x: 0.5, y: 1.6, z: 0.4 }, ear); res.hitsNearEar = { ...au.last.flyby, whizzed: au.stats.whizz - w3 };
  const w4 = au.stats.whizz; const d = a.combat.incomingShot({ x: 1.5, y: a.camera.position.y, z: a.camera.position.z + 300 }, { x: 1.5, y: a.camera.position.y, z: a.camera.position.z - 300 }); res.viaCombat = { dist: +d.toFixed(2), whizzed: au.stats.whizz - w4 };
  return res;
});
say(E.close.whizzed === 1 && E.close.dist < 2.5 && Math.abs(E.close.crackDelay - 900 / 343) < 0.05, 'E1 a shot from 900 m passing 2 m away: crack now, the gun report arrives 2.6 s later (900 / 343)', E.close);
say(E.far.whizzed === 0, 'E2 a shot passing 38 m away makes no crack', E.far);
say(E.goingAway.whizzed === 0, 'E3 a shot flying away from the player makes no crack', E.goingAway);
say(E.viaCombat.whizzed === 1, 'E4 combat.incomingShot() reaches the audio (for the future enemy gunmen and for GOKU)', E.viaCombat);

/* ------------------------------------------------------------ F: zombie steps */
const F = await p.evaluate(() => {
  const a = window.__opzero, au = a.audio, z = a.zombies, FD = 1 / 60; const res = {};
  const e = a.camera.matrixWorld.elements; const camX = e[12], camZ = e[14];
  const mk = (dx, dz) => { const zz = z.spawnZombie(camX + dx, camZ + dz, { seed: 5 }); return zz; };
  const near = mk(6, 0), far = mk(120, 0);
  for (const zz of [near, far]) { zz.moveSpeed = 1.2; zz.stepPhase && (zz._stepK = undefined); }
  const s0 = au.stats.steps, c0 = au.stats.culled || 0;
  au.last.who = '';
  let nearSteps = 0;
  for (let i = 0; i < 6 * 60; i++) { near.moveSpeed = 1.2; far.moveSpeed = 1.2; near.stepPhase(FD); far.stepPhase(FD); }
  res.steps = au.stats.steps - s0; res.culled = (au.stats.culled || 0) - c0; res.lastWho = au.last.who;
  return res;
});
say(F.steps >= 6 && F.culled >= 6 && F.lastWho === 'zombie', 'F1 a zombie 6 m away steps (about 2 per second over 6 s), one 120 m away is skipped', F);

say(errs.length === 0, 'no page errors', errs);
const fails = out.filter((o) => !o.ok).length;
fs.writeFileSync(outFile, JSON.stringify({ results: out, surfaceTable: B }, null, 1));
console.log(`RESULT ${fails ? 'FAIL' : 'PASS'} ${out.length - fails}/${out.length}`);
await b.close();
