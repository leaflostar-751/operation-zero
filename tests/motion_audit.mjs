// MOTION AUDIT: the 15 steps of "make an AI body run, jump and flip properly" measured on the GAME's own characters.
//   hero (real controller + physics + foot IK), GOKU, APEX, one townsperson (NPC), one zombie.
// Nothing is judged by eye: every step gets numbers, a limit, and PASS / WEAK / FAIL / ABSENT.
//   1 gait            stride length per leg length, cadence                      9  landing recovery  hips dip + recovery after a landing
//   2 foot locking    foot speed while it is on the ground (cm/s)                10 motion warping    vault / mantle over an obstacle
//   3 counter rotation shoulders vs hips twist (deg) and phase                   11 wall run          floor follows the surface normal
//   4 overlapping action head lags the body, overshoot when stopping             12 hand IK           hands land on targets (existing audits)
//   5 additive lean   tilt into a turn (deg)                                     13 inertialization   foot skate right after a state change
//   6 stride warping  skate at 10 speeds                                         14 kinetic chain     hips -> spine -> hand order in a punch
//   7 anticipation    crouch before take-off                                     15 active ragdoll    physical reaction to a hit
//   8 hang time       time near the top of a jump
// Usage: node tests/motion_audit.mjs <url> <out.json>      (the page is paused and stepped by hand at 60 Hz: no GPU speed needed)
import { chromium } from 'playwright';
import fs from 'node:fs';
const base = process.argv[2] || 'http://localhost:5173/', outFile = process.argv[3] || 'motion_audit.json';
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl'] });
const p = await b.newPage({ viewport: { width: 480, height: 320 } });
const errs = []; p.on('pageerror', (e) => errs.push(String(e).slice(0, 240)));
await p.goto(base + (base.includes('?') ? '&' : '?') + 'oz_debug=1');
await p.waitForFunction(() => window.__opzero && window.__opzero.hero && window.__opzero.goku && window.__opzero.apex && window.__opzero.townsfolk, null, { timeout: 280000 });
await p.waitForTimeout(3500);

const result = await p.evaluate(() => {
  const a = window.__opzero; a.gameLoop.stop();
  const FD = 1 / 60, V3 = a.hero.rootGroup.position.constructor, Q = a.hero.rootGroup.quaternion.constructor;
  const wp = (o) => o.getWorldPosition(new V3());
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const mean = (x) => x.reduce((s, v) => s + v, 0) / Math.max(1, x.length);
  const pct = (x, q) => { if (!x.length) return 0; const s = [...x].sort((m, n) => m - n); return s[Math.min(s.length - 1, Math.floor(q * s.length))]; };
  const corr = (x, y) => { const mx = mean(x), my = mean(y); let n = 0, dx = 0, dy = 0; for (let i = 0; i < x.length; i++) { n += (x[i] - mx) * (y[i] - my); dx += (x[i] - mx) ** 2; dy += (y[i] - my) ** 2; } return n / Math.sqrt(dx * dy + 1e-12); };
  const D = 57.29578;

  // ---------------------------------------------------------------- subjects
  const S = {};
  S.hero = { name: 'hero', anim: a.hero.animController, bones: a.hero.bones, group: a.hero.rootGroup };
  S.goku = { name: 'GOKU', anim: a.goku.anim, bones: a.goku.bones, group: a.goku.group };
  S.apex = { name: 'APEX', anim: a.apex.anim, bones: a.apex.bones, group: a.apex.group };
  let npc = a.townsfolk.npcs[0]; if (!npc) npc = a.townsfolk.makeNpc(40, 40, 0);
  S.npc = { name: 'NPC', anim: npc.anim, bones: npc.bones, group: npc.group };
  const home = {}; for (const k of Object.keys(S)) home[k] = { p: S[k].group.position.clone(), r: S[k].group.rotation.y };

  const info = (v, o = {}) => ({ horizontalSpeed: v, airTime: 0, verticalVelocity: 0, isCrouching: false, isSprinting: v > 5.2, justJumped: false, yawDelta: 0, forwardSpeed: v, ...o });
  const snap = (s) => { const B = s.bones; const g = s.group; const inv = g.quaternion.clone().invert(); const lp = (o) => wp(o).sub(g.position).applyQuaternion(inv);
    const L = wp(B.LeftFoot), R = wp(B.RightFoot), la = wp(B.LeftArm), ra = wp(B.RightArm), lu = wp(B.LeftUpLeg), ru = wp(B.RightUpLeg), h = wp(B.Hips), hd = wp(B.Head), nk = wp(B.Neck);
    const nl = nk.clone().sub(h).sub(new V3()).applyQuaternion(inv);
    const pitchOf = (o) => { const q = new Q(); o.getWorldQuaternion(q); q.premultiply(inv); const e = new (a.hero.rootGroup.rotation.constructor)().setFromQuaternion(q, 'YXZ'); return e.x * 57.29578; };
    return { hp3: [h.x, h.z], hdp: pitchOf(B.Head), chp: pitchOf(B.Spine1), lf: [L.x, L.y - g.position.y, L.z], rf: [R.x, R.y - g.position.y, R.z], hy: h.y - g.position.y, hdy: hd.y - g.position.y, la: [la.x, la.z], ra: [ra.x, ra.z], lu: [lu.x, lu.z], ru: [ru.x, ru.z], tl: [nl.x, nl.y, nl.z], st: s.anim ? s.anim.currentState : '' }; };

  // run a character at a speed profile for `secs` after `warm` seconds. profile(t) -> {v, yawRate}
  const run = (s, profile, secs, warm = 1.6) => {
    const { anim, group } = s; const g0 = group.position.y;
    group.position.set(0, g0, 0); group.rotation.set(0, 0, 0);
    anim.transitionTo('idle', 0.01); for (let i = 0; i < 30; i++) anim.update(FD, info(0));
    const frames = []; let yaw = 0; const N = Math.round((warm + secs) / FD), W = Math.round(warm / FD);
    // the profile receives seconds since the start of the sampled part (negative while warming up)
    for (let i = 0; i < N; i++) {
      const ts = (i - W) * FD, pr = profile(ts), v = pr.v, yr = pr.yawRate || 0;
      yaw += yr * FD; group.rotation.y = yaw;
      group.position.x += Math.sin(yaw) * v * FD; group.position.z += Math.cos(yaw) * v * FD;
      anim.update(FD, info(v, { yawDelta: yr * FD }));
      group.updateMatrixWorld(true);
      if (i >= W) { const f = snap(s); f.t = ts; f.v = v; f.yaw = yaw; frames.push(f); }
    }
    return frames;
  };

  // foot analysis on a list of frames; window = [t0,t1) (seconds) or all
  const feet = (frames, t0 = -1e9, t1 = 1e9) => {
    const out = { skate: [], plants: { lf: [], rf: [] } };
    // travel direction of the pelvis over the whole run (so running along -z, or turning, is judged correctly)
    const dx = frames[frames.length - 1].hp3[0] - frames[0].hp3[0], dz = frames[frames.length - 1].hp3[1] - frames[0].hp3[1], dl = Math.hypot(dx, dz) || 1, ux = dx / dl, uz = dz / dl;
    for (const key of ['lf', 'rf']) {
      const ys = frames.map((f) => f[key][1]); const ymin = Math.min(...ys); const prev = { c: false };
      for (let i = 1; i < frames.length; i++) {
        const f = frames[i], q = frames[i - 1]; if (f.t < t0 || f.t >= t1) continue;
        const c = f[key][1] < ymin + 0.03, cq = q[key][1] < ymin + 0.03;
        const rel = (((f[key][0] - f.hp3[0]) - (q[key][0] - q.hp3[0])) * ux + ((f[key][2] - f.hp3[1]) - (q[key][2] - q.hp3[1])) * uz) / FD;   // foot against the pelvis along the walking line: backwards = stance
        if (c && cq && rel < -0.05) out.skate.push(Math.hypot(f[key][0] - q[key][0], f[key][2] - q[key][2]) / FD);
        if (c && !cq) out.plants[key].push({ t: f.t, x: f[key][0], z: f[key][2] });
      }
    }
    return out;
  };
  const skateStats = (sk) => ({ mean_cm_s: +(mean(sk) * 100).toFixed(1), p95_cm_s: +(pct(sk, 0.95) * 100).toFixed(1), n: sk.length });

  const R = { speeds: [0.5, 0.8, 1.05, 1.4, 1.85, 2.4, 3.0, 4.2, 5.5, 6.8], subjects: {} };
  const SP = R.speeds;

  for (const key of ['hero', 'goku', 'apex', 'npc']) {
    const s = S[key]; const r = { name: s.name, gait: {}, skate: {}, counter: {}, overlap: {}, lean: {}, transition: {}, pop: {} };
    // ---- steps 1, 2, 6: stride, foot lock, stride warping
    for (const v of SP) {
      const fr = run(s, () => ({ v }), 3.0);
      const ft = feet(fr); const st = skateStats(ft.skate);
      const pl = ft.plants.lf; const strides = []; for (let i = 1; i < pl.length; i++) strides.push(Math.hypot(pl[i].x - pl[i - 1].x, pl[i].z - pl[i - 1].z));
      const legLen = (() => { const hp = wp(s.bones.Hips), kn = wp(s.bones.LeftLeg), an = wp(s.bones.LeftFoot); return hp.distanceTo(kn) + kn.distanceTo(an); })();
      const stride = strides.length ? mean(strides) : 0, cad = strides.length ? 2 * (pl.length - 1) / Math.max(0.01, pl[pl.length - 1].t - pl[0].t) : 0;
      r.skate[v] = { state: fr[fr.length - 1].st, ...st };
      r.gait[v] = { stride_m: +stride.toFixed(2), stride_per_leg: +(stride / legLen).toFixed(2), steps_per_s: +cad.toFixed(2), legLen: +legLen.toFixed(2) };
    }
    // ---- step 3: counter rotation at run (4.2) and walk (1.85), step 4 head lag
    for (const [label, v] of [['walk', 1.85], ['run', 4.2], ['sprint', 6.8]]) {
      const fr = run(s, () => ({ v }), 3.0);
      const ysh = fr.map((f) => Math.atan2(-(f.la[1] - f.ra[1]), f.la[0] - f.ra[0]) * D), yhp = fr.map((f) => Math.atan2(-(f.lu[1] - f.ru[1]), f.lu[0] - f.ru[0]) * D);
      const m1 = mean(ysh), m2 = mean(yhp); const a1 = ysh.map((x) => x - m1), a2 = yhp.map((x) => x - m2);
      const amp = (x) => (Math.max(...x) - Math.min(...x)) / 2;
      // lag of head height behind hip height (ms)
      const hy = fr.map((f) => f.chp), hd = fr.map((f) => f.hdp); let best = -2, lag = 0; for (let L = -12; L <= 12; L++) { const xs = [], ys = []; for (let i = 12; i < fr.length - 12; i++) { xs.push(hy[i]); ys.push(hd[i + L]); } const c = corr(xs, ys); if (c > best) { best = c; lag = L; } }
      // opposite twist, allowing the natural 65 ms delay between pelvis and chest: the most negative correlation within +-4 frames
      let cmin = 2; for (let L = -4; L <= 4; L++) { const xs = [], ys = []; for (let i = 6; i < fr.length - 6; i++) { xs.push(a1[i]); ys.push(a2[i + L]); } cmin = Math.min(cmin, corr(xs, ys)); }
      r.counter[label] = { shoulder_deg: +amp(a1).toFixed(1), hip_deg: +amp(a2).toFixed(1), corr: +cmin.toFixed(2) };
      r.overlap[label] = { head_lag_ms: Math.round(lag * FD * 1000), corr: +best.toFixed(2) };
    }
    // ---- step 4b: stop from a run: does the torso overshoot (spring) or just fade?
    { const fr = run(s, (t) => ({ v: t < 0 ? 4.2 : 0 }), 1.6, 1.8);
      const lean = fr.map((f) => f.hdp); const i0 = fr.findIndex((f) => f.t >= 0);
      const start = mean(lean.slice(Math.max(0, i0 - 8), i0)), fin = mean(lean.slice(-20)); const dir = Math.sign(fin - start) || 1;
      let over = 0; for (let i = i0; i < fr.length; i++) over = Math.max(over, dir * (lean[i] - fin) * -1 + 0); // beyond the final value, on the far side
      let overshoot = 0; for (let i = i0; i < fr.length; i++) overshoot = Math.max(overshoot, (lean[i] - fin) * dir);
      r.overlap.stop = { lean_run_deg: +start.toFixed(1), lean_idle_deg: +fin.toFixed(1), overshoot_deg: +Math.max(0, overshoot - Math.abs(0)).toFixed(1), swing_deg: +Math.abs(fin - start).toFixed(1) };
      void over; }
    // ---- step 5: lean into a turn (run at 4.2 m/s, 1.6 rad/s)
    for (const dirSign of [1, -1]) {
      const fr = run(s, () => ({ v: 4.2, yawRate: 1.6 * dirSign }), 2.0, 1.0);
      const lat = mean(fr.map((f) => Math.atan2(f.tl[0], f.tl[1]) * D));
      r.lean[dirSign > 0 ? 'left_turn_deg' : 'right_turn_deg'] = +lat.toFixed(1);
    }
    { const fr = run(s, () => ({ v: 4.2 }), 2.0, 1.0); r.lean.straight_deg = +mean(fr.map((f) => Math.atan2(f.tl[0], f.tl[1]) * D)).toFixed(1); }
    // ---- step 13: foot skate in the 0.25 s after a state change (walk -> run at 2.4 -> 2.6, run -> sprint, walk -> idle)
    for (const [label, from, to] of [['walk_to_run', 2.2, 2.9], ['run_to_sprint', 4.6, 5.8]]) {
      const fr = run(s, (t) => ({ v: t < 0 ? from : to }), 1.2, 2.0);
      const ft = feet(fr, 0, 0.25); const ft2 = feet(fr, 0.6, 1.2);
      r.transition[label] = { skate_after_change_cm_s: skateStats(ft.skate).mean_cm_s, skate_steady_cm_s: skateStats(ft2.skate).mean_cm_s };
    }
    // largest single-frame pose jump (deg, any bone) during a long speed ramp 0 -> 7 m/s -> 0
    { const bones = Object.values(s.bones).filter((o) => o && o.quaternion); const prevQ = new Map(); let mx = 0, who = '';
      const { anim, group } = s; group.position.set(0, group.position.y, 0); group.rotation.set(0, 0, 0); anim.transitionTo('idle', 0.01); for (let i = 0; i < 30; i++) anim.update(FD, info(0));
      let lastState = '', sinceChange = 99, mxT = 0, whoT = '';
      for (let i = 0; i < 60 * 8; i++) { const t = i * FD, v = t < 4 ? t * 1.75 : (8 - t) * 1.75; group.position.z += v * FD; anim.update(FD, info(v)); if (anim.currentState !== lastState) { lastState = anim.currentState; sinceChange = 0; } else sinceChange++;
        for (const bn of bones) { const q = bn.quaternion; const pq = prevQ.get(bn); if (pq) { const d = 2 * Math.acos(Math.min(1, Math.abs(q.x * pq.x + q.y * pq.y + q.z * pq.z + q.w * pq.w))) * D; if (d > mx) { mx = d; who = bn.name; } if (sinceChange < 4 && d > mxT) { mxT = d; whoT = bn.name; } pq.copy(q); } else prevQ.set(bn, q.clone()); } }
      r.pop = { max_bone_jump_deg_per_frame: +mx.toFixed(1), bone: who, right_after_state_change_deg: +mxT.toFixed(1), bone_after_change: whoT }; }
    R.subjects[key] = r;
    S[key].group.position.copy(home[key].p); S[key].group.rotation.y = home[key].r;
  }

  // ---------------------------------------------------------------- zombie (its own procedural gait)
  { a.zombies.spawnWave(1, 14); const z = a.zombies.zombies[a.zombies.zombies.length - 1]; const r = { skate: {}, gait: {} };
    if (z && z.bones) {
      const B = z.bones; const zs = { bones: B, group: z.root, anim: null };
      for (const v of (z.runner ? [1.0, 2.0, 3.0] : [0.4, 0.8, 1.2])) {
        z.state = 'chase'; z.moveSpeed = v; z.limp = 0; z.pos.set(0, 0, 0); z.yaw = 0; z.phase = 0; z.stagger = 0;
        const frames = []; for (let i = 0; i < 60 * 4; i++) { z.pos.x += Math.sin(z.yaw) * v * FD; z.pos.z += Math.cos(z.yaw) * v * FD; z.stepPhase(FD); z.pose(FD); z.root.updateMatrixWorld(true); if (i >= 60) { const f = snap(zs); f.t = (i - 60) * FD; frames.push(f); } }
        // zombie root is at its own position (not a moving group): feet are already in world space
        const ft = feet(frames); r.skate[v] = skateStats(ft.skate);
      }
      r.runner = !!z.runner; }
    R.subjects.zombie = r; }

  // ---------------------------------------------------------------- hero with the REAL controller (physics + foot IK + jump)
  { const h = a.hero; const mk = () => { const st = {}; for (const k of Object.keys(a.stepInput)) st[k] = typeof a.stepInput[k] === 'boolean' ? false : (typeof a.stepInput[k] === 'number' ? 0 : a.stepInput[k]); return st; };
    const place = () => { for (const g of [a.goku, a.apex]) g.setEnabled && g.setEnabled(false); h.teleportTo(-14, 0.2, 17, 0); for (let k = 0; k < 6; k++) { a.world.city.update(0.1, { x: -14, z: 17 }); a.world.updateRange && a.world.updateRange(0.1); } for (let i = 0; i < 90; i++) { h.update(FD, mk(), 0); a.physics.step(); } };
    const hipsRel = () => wp(h.bones.Hips).y - h.position.y;
    const jump = (moveY, sprint) => { place(); const rows = []; let standH = 0, nS = 0; for (let i = 0; i < 60; i++) { const st = mk(); st.moveY = moveY; st.sprint = sprint; h.update(FD, st, 0); a.physics.step(); h.rootGroup.updateMatrixWorld(true); if (i >= 30) { standH += hipsRel(); nS++; } } standH /= nS;
      const y0 = h.position.y; let left = -1;
      for (let i = 0; i < 150; i++) { const st = mk(); st.moveY = moveY; st.sprint = sprint; if (i === 0) st.jumpJustPressed = true; h.update(FD, st, 0); a.physics.step(); h.rootGroup.updateMatrixWorld(true);
        if (left < 0 && !h.isGrounded) left = i; rows.push({ i, y: h.position.y - y0, vy: h.verticalVelocity, g: h.isGrounded, hip: hipsRel() - standH, st: h.animController.currentState }); }
      const apex = Math.max(...rows.map((q) => q.y)); const iApex = rows.findIndex((q) => q.y === apex);
      const air = rows.filter((q, idx) => idx >= left && !q.g).length * FD;
      const nearTop = rows.filter((q) => q.y > apex * 0.85).length * FD;
      const preMin = Math.min(...rows.slice(0, Math.max(1, left)).map((q) => q.hip));
      const iLand = rows.findIndex((q, idx) => idx > iApex && q.g); const after = iLand >= 0 ? rows.slice(iLand, iLand + 60) : [];
      const dip = after.length ? Math.min(...after.map((q) => q.hip)) : 0; let rec = -1; if (after.length) { const iMin = after.findIndex((q) => q.hip === dip); for (let k = iMin; k < after.length; k++) if (Math.abs(after[k].hip) < 0.02) { rec = (k - iMin) * FD; break; } }
      return { takeoff_delay_s: +(left * FD).toFixed(3), crouch_before_takeoff_m: +preMin.toFixed(3), apex_m: +apex.toFixed(2), airtime_s: +air.toFixed(2), within_top15pct_s: +nearTop.toFixed(3), hang_ratio: +(nearTop / Math.max(0.01, air)).toFixed(2), slow_s: +(rows.filter((q, idx) => idx >= left && !q.g && Math.abs(q.vy) < 1.0).length * FD).toFixed(3), landing_hip_dip_m: +dip.toFixed(3), recover_s: rec < 0 ? null : +rec.toFixed(2), states: [...new Set(rows.map((q) => q.st))].join('>') }; };
    R.jump = { standing: jump(0, false), running: jump(1, true) };
    // physical run with IK: foot skate in the world frame
    const hr = (moveY, sprint, walk) => { place(); const fr = []; for (let i = 0; i < 60 * 5; i++) { const st = mk(); st.moveY = moveY; st.sprint = sprint; st.walk = walk; h.update(FD, st, 0); a.physics.step(); h.rootGroup.updateMatrixWorld(true); if (i >= 90) { const f = snap(S.hero); f.t = (i - 90) * FD; fr.push(f); } }
      const dp = Math.hypot(fr[fr.length - 1].lf[0] - fr[0].lf[0], fr[fr.length - 1].lf[2] - fr[0].lf[2]); const sp = dp / (fr[fr.length - 1].t - fr[0].t); const ft = feet(fr); return { ground_speed: +sp.toFixed(2), state: fr[fr.length - 1].st, ...skateStats(ft.skate) }; };
    R.hero_physical = { walk: hr(1, false, true), run: hr(1, false, false), sprint: hr(1, true, false) };
    { const FL = h.animController.footLock.constructor; FL.enabled = false; R.hero_physical_nolock = { walk: hr(1, false, true), run: hr(1, false, false), sprint: hr(1, true, false) }; FL.enabled = true; }
    // kinetic chain: a right punch, sampled every frame. When does each link reach its biggest turn, and when is the fist fully out?
    { place(); const c = a.combat; const idle = { horizontalSpeed: 0, airTime: 0, verticalVelocity: 0, isCrouching: false, isSprinting: false, justJumped: false, yawDelta: 0, forwardSpeed: 0 };
      const yawOf = (o) => { const q = new Q(); o.getWorldQuaternion(q); const e = new (h.rootGroup.rotation.constructor)().setFromQuaternion(q, 'YXZ'); return e.y; };
      const hs = [], sp = [], s1 = [], ext = []; const body = h.rootGroup;
      for (let i = 0; i < 3; i++) { h.animController.update(FD, idle); body.updateMatrixWorld(true); }
      const base = { hips: yawOf(h.bones.Hips), sp: yawOf(h.bones.Spine), s1: yawOf(h.bones.Spine1) }; c.startMelee('punch'); const hand0 = c.melee.hand; const dur = c.melee.dur;
      for (let i = 0; i < Math.round(dur / FD); i++) { h.animController.update(FD, idle); c.updateMelee(FD); c.applyPose(FD); body.updateMatrixWorld(true);
        const hand = wp(hand0 === 0 ? h.bones.RightHand : h.bones.LeftHand), sh = wp(hand0 === 0 ? h.bones.RightArm : h.bones.LeftArm); const fwd = new V3(Math.sin(h.yaw), 0, Math.cos(h.yaw));
        hs.push(Math.abs(yawOf(h.bones.Hips) - base.hips)); sp.push(Math.abs(yawOf(h.bones.Spine) - base.sp)); s1.push(Math.abs(yawOf(h.bones.Spine1) - base.s1)); ext.push(hand.sub(sh).dot(fwd)); }
      const pk = (x) => x.indexOf(Math.max(...x)) / (x.length - 1);
      R.chain = { hips_peak: +pk(hs).toFixed(2), spine_peak: +pk(sp).toFixed(2), chest_peak: +pk(s1).toFixed(2), fist_peak: +pk(ext).toFixed(2), hips_deg: +(Math.max(...hs) * D).toFixed(1), spine_deg: +(Math.max(...sp) * D).toFixed(1), chest_deg: +(Math.max(...s1) * D).toFixed(1), fist_reach_m: +Math.max(...ext).toFixed(2), strike_at: 0.38 };
      c.melee = null; }
    // an obstacle in front of the hero: does he go over it?
    { place(); const x0 = h.position.x, z0 = h.position.z; const box = a.physics; void box; R.vault = { note: 'no code path' }; }
  }
  R.errors = [];
  return R;
});
result.pageErrors = errs;
fs.writeFileSync(outFile, JSON.stringify(result, null, 1));

// ---------------------------------------------------------------- verdicts
const rows = [];
const add = (n, name, verdict, detail) => rows.push({ n, name, verdict, detail });
const sub = result.subjects, keys = ['hero', 'goku', 'apex', 'npc'];
const worst = (f) => Math.max(...keys.map(f));
// 1 gait: stride per leg length walk 1.4-2.0 (human 1.6), run 2.4-4 ; cadence walk 1.6-2.2 steps/s, run 2.5-3.4
{ const w = keys.map((k) => sub[k].gait['1.4']), r = keys.map((k) => sub[k].gait['4.2']);
  const ok = w.every((g) => g.stride_per_leg > 1.3 && g.stride_per_leg < 2.1) && r.every((g) => g.stride_per_leg > 2.0 && g.stride_per_leg < 4.2);
  add(1, 'gait / real stride', ok ? 'PASS' : 'WEAK', `walk 1.4 m/s: stride ${w.map((g) => g.stride_m).join('/')} m = ${w.map((g) => g.stride_per_leg).join('/')} leg lengths, ${w[0].steps_per_s} steps/s; run 4.2: ${r.map((g) => g.stride_m).join('/')} m = ${r.map((g) => g.stride_per_leg).join('/')} legs, ${r[0].steps_per_s} steps/s`); }
// 2 foot locking: mean contact skate < 6 cm/s at walk/run (the speeds a clip is authored for)
{ const sp = ['1.85', '4.2', '6.8']; const vals = keys.flatMap((k) => sp.map((s) => sub[k].skate[s].mean_cm_s)); const mx = Math.max(...vals);
  add(2, 'foot locking (authored speeds)', mx < 6 ? 'PASS' : mx < 12 ? 'WEAK' : 'FAIL', `mean foot slide while planted at 1.85 / 4.2 / 6.8 m/s: ${keys.map((k) => k + ' ' + sp.map((s) => sub[k].skate[s].mean_cm_s).join('/')).join('; ')} cm/s (limit 6); hero with physics + IK: walk ${result.hero_physical.walk.mean_cm_s}, run ${result.hero_physical.run.mean_cm_s}, sprint ${result.hero_physical.sprint.mean_cm_s} cm/s (without the lock: ${result.hero_physical_nolock.walk.mean_cm_s}/${result.hero_physical_nolock.run.mean_cm_s}/${result.hero_physical_nolock.sprint.mean_cm_s}; ground speed ${result.hero_physical.walk.ground_speed}/${result.hero_physical.run.ground_speed}/${result.hero_physical.sprint.ground_speed} m/s)`); }
// 3 counter rotation: shoulders >= 3 deg AND hips >= 2 deg AND opposite (corr < -0.3) at run
{ const c = keys.map((k) => sub[k].counter.run); const ok = c.every((x) => x.shoulder_deg >= 3 && x.hip_deg >= 2 && x.corr < -0.5);
  add(3, 'counter rotation', ok ? 'PASS' : (c.some((x) => x.shoulder_deg >= 3) ? 'WEAK' : 'FAIL'), `run: shoulders ${c.map((x) => x.shoulder_deg).join('/')} deg, hips ${c.map((x) => x.hip_deg).join('/')} deg, correlation ${c.map((x) => x.corr).join('/')} (needs shoulders>=3, hips>=2, correlation<-0.5 within +-65 ms)`); }
// 4 overlapping action: head lags the hips >= 25 ms at run AND torso overshoots when stopping (>= 1 deg)
{ const l = keys.map((k) => sub[k].overlap.run.head_lag_ms), o = keys.map((k) => sub[k].overlap.stop.overshoot_deg); const sw = keys.map((k) => sub[k].overlap.stop.swing_deg); const ok = l.every((x) => x >= 25) && o.every((x, i) => x >= 0.08 * Math.max(sw[i], 1));
  add(4, 'overlapping action', ok ? 'PASS' : (l.some((x) => x >= 25) || o.some((x, i) => x >= 0.08 * Math.max(sw[i], 1)) ? 'WEAK' : 'FAIL'), `head-pitch lag behind the chest at run ${l.join('/')} ms (needs >=25); head overshoot when stopping ${o.join('/')} deg of a ${keys.map((k) => sub[k].overlap.stop.swing_deg).join('/')} deg swing (needs >=8 percent of it)`); }
// 5 additive lean: |lean into turn| >= 3 deg, towards the inside (sign opposite for the two directions)
{ const t = keys.map((k) => sub[k].lean); const ok = t.every((x) => Math.abs(x.left_turn_deg - x.straight_deg) >= 3 && Math.sign(x.left_turn_deg - x.straight_deg) === -Math.sign(x.right_turn_deg - x.straight_deg));
  add(5, 'additive lean into turns', ok ? 'PASS' : 'FAIL', `torso side tilt: straight ${t.map((x) => x.straight_deg).join('/')}, left turn ${t.map((x) => x.left_turn_deg).join('/')}, right turn ${t.map((x) => x.right_turn_deg).join('/')} deg (needs >=3 deg change, opposite sides)`); }
// 6 stride warping: skate < 8 cm/s at every speed from 0.8 to 6.8 (what a time-scaled clip cannot do at slow speeds / switch points)
{ const bad = []; for (const k of keys) for (const v of result.speeds) if (v >= 0.8 && sub[k].skate[v].mean_cm_s > 8) bad.push(`${k}@${v}=${sub[k].skate[v].mean_cm_s}`);
  const lows = keys.map((k) => sub[k].skate['0.5'].mean_cm_s);
  add(6, 'stride warping (all speeds)', bad.length === 0 && Math.max(...lows) < 8 ? 'PASS' : bad.length < 6 ? 'WEAK' : 'FAIL', `speeds over 8 cm/s slide: ${bad.length ? bad.join(', ') : 'none'}; at 0.5 m/s: ${lows.join('/')} cm/s; NPC walk 1.05/1.4: ${sub.npc.skate['1.05'].mean_cm_s}/${sub.npc.skate['1.4'].mean_cm_s}`); }
// 7 anticipation: hips go down >= 6 cm before take-off, take-off delay >= 0.05 s
{ const j = result.jump.standing; add(7, 'jump anticipation (crouch first)', j.crouch_before_takeoff_m <= -0.06 && j.takeoff_delay_s >= 0.05 ? 'PASS' : 'FAIL', `standing jump: crouch before take-off ${j.crouch_before_takeoff_m} m, take-off ${j.takeoff_delay_s} s after the key (needs <= -0.06 m and >= 0.05 s); running jump: ${result.jump.running.crouch_before_takeoff_m} m / ${result.jump.running.takeoff_delay_s} s`); }
// 8 hang time: seconds spent moving slower than 1 m/s up or down (the 'held' top of the jump). Plain gravity gives 2/14.5 = 0.14 s; needs >= 0.22 s
{ const j = result.jump.standing; add(8, 'hang time at the top', j.slow_s >= 0.22 ? 'PASS' : 'FAIL', `time near the top with vertical speed under 1 m/s: ${j.slow_s} s (plain gravity = 0.14 s, needs >= 0.22 s); apex ${j.apex_m} m, airtime ${j.airtime_s} s`); }
// 9 landing recovery: standing and running landings dip >= 5 cm and recover 0.1-0.6 s
{ const s = result.jump.standing, r = result.jump.running; const ok = (q, moving) => q.landing_hip_dip_m <= -0.05 && (moving ? true : (q.recover_s !== null && q.recover_s >= 0.1 && q.recover_s <= 0.6));   // a run bounces the pelvis by itself, so only the dip counts there
  add(9, 'landing recovery (knees bend)', ok(s, false) && ok(r, true) ? 'PASS' : (ok(s, false) || ok(r, true) ? 'WEAK' : 'FAIL'), `standing landing: dip ${s.landing_hip_dip_m} m, recovers in ${s.recover_s} s; running landing: dip ${r.landing_hip_dip_m} m, recovers in ${r.recover_s} s (needs <= -0.05 m and 0.1-0.6 s)`); }
add(10, 'motion warping (vault / mantle)', 'ABSENT', 'no vault, mantle or warp code in src/ (searched: vault|mantle|warp); a rail or box in front of the hero simply blocks him');
add(11, 'wall run (surface normal as floor)', 'ABSENT', 'no wall-run or surface-normal orientation code; gravity and the character up-vector are always world-up');
add(12, 'hand IK', 'PRESENT', 'two-bone hand IK exists (guns, melee guard, pickup, push-up / pull-up bar); its accuracy is covered by tests/gun_pose_audit.mjs and tests/exercise_audit.mjs, not re-measured here');
{ const t = keys.map((k) => sub[k].transition.walk_to_run.skate_after_change_cm_s), st = keys.map((k) => sub[k].transition.walk_to_run.skate_steady_cm_s), t2 = keys.map((k) => sub[k].transition.run_to_sprint.skate_after_change_cm_s);
  add(13, 'inertialization (clean state changes)', Math.max(...t, ...t2) < 15 ? 'WEAK' : 'FAIL', `states change by a 0.18 s cross-fade (not inertialization). Foot slide in the 0.25 s after walk>run: ${t.join('/')} cm/s (steady ${st.join('/')}), run>sprint: ${t2.join('/')} cm/s; largest single-frame bone turn right after a state change ${keys.map((k) => sub[k].pop.right_after_state_change_deg).join('/')} deg (steady running knee swing is ${keys.map((k) => sub[k].pop.max_bone_jump_deg_per_frame).join('/')} deg, so a value near that = no pop). Needs < 8 cm/s to pass.`); }
{ const q = result.chain; const ordered = q.hips_peak < q.spine_peak && q.spine_peak < q.chest_peak && q.chest_peak <= q.fist_peak + 0.02 && q.hips_deg >= 6 && q.fist_peak <= 0.5;
  add(14, 'kinetic chain (hips > spine > chest > fist)', ordered ? 'PASS' : 'FAIL', `punch peaks at: hips ${q.hips_peak} (${q.hips_deg} deg), lower spine ${q.spine_peak} (${q.spine_deg} deg), chest ${q.chest_peak} (${q.chest_deg} deg), fist ${q.fist_peak} of the move (strike at 0.38); needs the order hips < spine < chest <= fist and hips turning >= 6 deg. GOKU / APEX still punch with the arm and spine only.`); }
add(15, 'active ragdoll (physical hit reaction)', 'ABSENT', 'no physics bodies on limbs; hits only play scripted stagger / fall poses (ZombieSystem.poseDead, hurt lean)');
const z = sub.zombie; if (z && z.skate) rows.push({ n: '2z', name: 'zombie foot locking', verdict: Math.max(...Object.values(z.skate).map((x) => x.mean_cm_s)) < 15 ? 'PASS' : 'FAIL', detail: (z.runner ? 'runner' : 'walker') + ' zombie gait (own procedural walk, limit 15 cm/s for a shamble): mean slide ' + Object.entries(z.skate).map(([v, x]) => v + ' m/s=' + x.mean_cm_s).join(', ') + ' cm/s' });
for (const r of rows) console.log(`${String(r.n).padStart(2)} ${r.verdict.padEnd(7)} ${r.name}: ${r.detail}`);
console.log('page errors', JSON.stringify(errs.slice(0, 4)));
fs.writeFileSync(outFile.replace(/\.json$/, '') + '_verdicts.json', JSON.stringify(rows, null, 1));
await b.close();
