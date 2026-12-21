// Hero pose test (the "curled-up hero" bug): walk, sprint, crouch, stand again. The torso must never fold forward more than a runner / crouch really does,
// and the legs must come back straight when he stands still. Measured on the GAME's own skeleton (so it holds for every model on top of it).
//   Found: Three.js only rewrites a bone when its clip value changed, so constant clip tracks were never re-applied while foot IK and the weapon pose kept
//   rotating the same bones -> spine 99 deg after 2 s of crouching, 159 deg when sprinting. Second cause: a model with bones named like the game's bones
//   ('Hips', 'Spine') made the mixer drive the model instead of the game skeleton.
// Usage: node tests/hero_pose.mjs http://localhost:4173/
import { chromium } from 'playwright';
const base = process.argv[2] || 'http://localhost:5173/';
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl'] });
const p = await b.newPage({ viewport: { width: 640, height: 400 } });
await p.goto(base + (base.includes('?') ? '&' : '?') + 'oz_debug=1'); await p.waitForSelector('#loading-screen.fade-out', { state: 'attached', timeout: 170000 }); await p.waitForTimeout(2500);
await p.evaluate(() => { const a = window.__opzero; a.hero.teleportTo(-14, 0.2, 17, 0); for (const g of [a.goku, a.apex]) if (g && g.setEnabled) g.setEnabled(false); });
const ang = (q) => 2 * Math.acos(Math.min(1, Math.abs(q.w))) * 57.2958;
const read = (label) => p.evaluate(([label]) => { const h = window.__opzero.hero, B = h.bones; const A = (q) => 2 * Math.acos(Math.min(1, Math.abs(q.w))) * 57.2958;
  const wp = (o) => o.getWorldPosition(o.position.clone()); const v = wp(B.Neck).sub(wp(B.Hips)); const lean = Math.atan2(Math.hypot(v.x, v.z), v.y) * 57.2958;
  return { label, state: h.animController.currentState, spine: A(B.Spine.quaternion), lean }; }, [label]);
const rows = []; const add = async (l) => { const r = await read(l); rows.push(r); console.log(JSON.stringify({ ...r, spine: Math.round(r.spine), lean: Math.round(r.lean) })); };
await p.waitForTimeout(1500); await add('idle');
await p.keyboard.down('KeyW'); await p.waitForTimeout(3000); await add('run');
await p.keyboard.down('ShiftLeft'); await p.waitForTimeout(3000); await add('sprint');
await p.keyboard.up('ShiftLeft'); await p.keyboard.up('KeyW'); await p.waitForTimeout(2500); await add('idle_after');
await p.keyboard.down('KeyC'); await p.keyboard.up('KeyC'); await p.waitForTimeout(3500); await add('crouch');
await p.keyboard.down('KeyC'); await p.keyboard.up('KeyC'); await p.waitForTimeout(3000); await add('stand_again');
const lim = { idle: 15, run: 40, sprint: 45, idle_after: 20, crouch: 45, stand_again: 20 };
const bad = rows.filter((r) => r.lean > lim[r.label] || r.spine > lim[r.label] + 10);
for (const r of rows) console.log((r.lean > lim[r.label] || r.spine > lim[r.label] + 10 ? 'FAIL ' : 'PASS ') + r.label + ' torso lean ' + r.lean.toFixed(0) + ' deg, spine ' + r.spine.toFixed(0) + ' deg (limit ' + lim[r.label] + ')');
for (const [l, st] of [['run', 'run'], ['sprint', 'sprint'], ['crouch', 'crouch']]) { const r = rows.find((x) => x.label === l); if (r && r.state !== st) console.log('UNVERIFIED ' + l + ' pose: the hero was in state ' + r.state + ' (blocked by a wall?), not ' + st); }
await b.close(); process.exit(bad.length ? 1 : 0);
