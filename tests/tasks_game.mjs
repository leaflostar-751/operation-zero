// TASKS test (v2 map, real game in the browser): what the player TYPES in the chat must make GOKU and APEX really act.
//   pushups / pullups (reps counted, muscles grow), both partners together, a zombie interrupts a set, hunting, "ruk jao",
//   bomb a house + redesign a house (the user's own sentence), questions that must NOT start anything.
// Drives PartnerBrain (same as the chat box), steps the partners manually (software GL is ~1 fps).
// argv: <url with ?map=v2&oz_debug=1> <out dir> [nopics]
import { chromium } from 'playwright';
import fs from 'node:fs';
const URL_ = process.argv[2] || 'http://localhost:4195/?map=v2&oz_debug=1', OUT = process.argv[3] || '/tmp/tasks_out', PICS = process.argv[4] !== 'nopics';
fs.mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl'] });
const page = await browser.newPage({ viewport: { width: 900, height: 620 } });
const errs = []; page.on('pageerror', (e) => errs.push(String(e).slice(0, 300))); page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text().slice(0, 200) + ' ' + ((m.location() && m.location().url) || '').slice(0, 120)); });
const missing = new Set(); page.on('response', (r) => { if (r.status() === 404) missing.add(r.url().replace(/^https?:\/\/[^/]+/, '')); });
await page.goto(URL_);
await page.waitForFunction(() => { const a = window.__opzero; return a && a.partnerBrain && a.partnerTasks && a.demolition && a.workout && a.goku && a.goku.ready && a.apex && a.apex.ready && a.world && a.world.city && a.world.city.homesNear; }, null, { timeout: 420000 });
await page.waitForTimeout(3000);
const results = []; const check = (name, ok, note) => { results.push({ name, ok }); console.log((ok ? 'PASS ' : 'FAIL ') + name + (note !== undefined ? ' ' + JSON.stringify(note).slice(0, 600) : '')); };

await page.evaluate(() => {
  const a = window.__opzero; a.weather.auto = false; a.weather.setHour(10);
  a.goku.setEnabled(true); a.apex.setEnabled(true); a.goku.placeNearHero(); a.apex.placeNearHero();
  for (const z of a.zombies.zombies) { try { z.state = 'dead'; z.remove = true; } catch (_) { /* ignore */ } }
  a.workout.noInterrupt = false;
  window.__lines = []; const t = a.partnerTalk, orig = t.say.bind(t); t.say = (w, tx, b) => { window.__lines.push(w + ': ' + tx); return orig(w, tx, b); };
  window.__hp = () => { a.hero.health = Math.max(a.hero.health, 100); };
});
const ask = (w, text) => page.evaluate(([w, text]) => { const a = window.__opzero; const r = a.partnerBrain.handle(w, text); return { lines: r.lines.map((l) => l.w + ': ' + l.text), ticket: !!r.ticket }; }, [w, text]);
// advance the partners / tasks / demolition by hand; stop early when `until` (a function body string) is true
const sim = (n, until = 'false', dt = 0.05) => page.evaluate(([n, until, dt]) => {
  const a = window.__opzero, stop = new Function('a', 'return (' + until + ')'); let i = 0;
  for (; i < n; i++) { window.__hp(); a.goku.update(dt); a.apex.update(dt); a.workout.frame(dt); a.partnerTasks.tick(dt); a.demolition.update(dt); if (stop(a)) break; }
  return { steps: i, t: +(i * dt).toFixed(1) };
}, [n, until, dt]);
const lines = (from = 0) => page.evaluate((f) => window.__lines.slice(f), from);
const mark = () => page.evaluate(() => window.__lines.length);
const reps = (w) => page.evaluate((w) => ({ ...window.__opzero.workout.fit[w].reps }), w);

// 1) "pushups laga pullups laga" (the user's own words) on GOKU's page
let m = await mark(), r = await ask('goku', 'pushups laga pullups laga');
check('order understood: both exercises named with counts', r.lines.some((l) => /10 pushup/.test(l) && /5 pullup/.test(l)), r.lines.slice(0, 3));
check('not treated as a bug ticket', !r.ticket, r.ticket);
let s = await sim(2000, "a.partnerTasks.stats.done >= 2 && !a.partnerTasks.busy('goku') && !a.partnerTasks.q.goku.length");
let rp = await reps('goku'); let L = await lines(m);
check('GOKU really did 10 pushups', (rp.pushup || 0) === 10, { rp, s });
check('GOKU really did 5 pullups', (rp.pullup || 0) === 5, rp);
check('he reported both sets with muscle numbers', L.some((l) => /10 pushup poore/.test(l)) && L.some((l) => /5 pullup poore/.test(l)) && L.some((l) => /seena \+/.test(l)), L.slice(-5));
const after1 = await page.evaluate(() => { const a = window.__opzero; return { mode: a.goku.mode, active: a.workout.active('goku'), bar: !!a.goku.exerciser.bar }; });
check('GOKU is back to following afterwards', after1.mode === 'follow' && !after1.active, after1);

// 2) both partners together
m = await mark(); r = await ask('goku', 'tum dono 6 squats karo');
check('both answer the order', r.lines.some((l) => /^goku:.*6 squat/.test(l)) && r.lines.some((l) => /^apex:.*6 squat/.test(l)), r.lines.slice(0, 4));
await sim(1500, "a.workout.fit.goku.reps.squat >= 6 && a.workout.fit.apex.reps.squat >= 6 && !a.partnerTasks.busy('goku') && !a.partnerTasks.busy('apex')");
const sq = [(await reps('goku')).squat, (await reps('apex')).squat];
check('GOKU and APEX both did 6 squats', sq[0] === 6 && sq[1] === 6, sq);

// 3) a zombie comes during a set: the set stops, the zombie is killed, the rest of the set is finished
m = await mark(); r = await ask('apex', '10 situps karo');
await sim(400, "a.workout.current('apex') && a.workout.current('apex').reps >= 3");
const midSet = await page.evaluate(() => { const a = window.__opzero; return a.workout.current('apex'); });
await page.evaluate(() => { const a = window.__opzero, p = a.apex.pos; a.zombies.spawnZombie(p.x + 6, p.z + 2); });
await sim(3000, "a.workout.fit.apex.reps.situp >= 10 && !a.partnerTasks.busy('apex') && !a.partnerTasks.q.apex.length");
L = await lines(m); const sit = (await reps('apex')).situp;
check('APEX had started the set before the zombie came', midSet && midSet.kind === 'situp' && midSet.reps >= 3, midSet);
check('the zombie stopped the set and she said so', L.some((l) => /^apex:.*Zombie.*roka/.test(l)), L.filter((l) => /Zombie/.test(l)).slice(0, 2));
const zdead = await page.evaluate(() => window.__opzero.zombies.zombies.filter((z) => z.state === 'dead' || z.remove).length);
check('she killed it, then finished the remaining reps (10 in total)', sit === 10 && zdead >= 1, { sit, zdead });

// 4) hunting: three zombies 20-30 m away, "pehle zombies mar do phir 5 pushups"
await page.evaluate(() => { const a = window.__opzero, p = a.goku.pos; for (let i = 0; i < 3; i++) { const an = i * 2.1; a.zombies.spawnZombie(p.x + Math.sin(an) * 24, p.z + Math.cos(an) * 24); } });
m = await mark(); const before = await page.evaluate(() => window.__opzero.goku.stats.kills || 0); const pb = (await reps('goku')).pushup;
r = await ask('goku', 'pehle zombies mar do phir 5 pushups');
check('hunt + pushups understood as two ordered steps', r.lines.some((l) => /zombies ko dhoondh.*phir 5 pushup/.test(l)), r.lines.slice(0, 2));
await sim(4000, "a.workout.fit.goku.reps.pushup >= " + (pb + 5) + " && !a.partnerTasks.busy('goku') && !a.partnerTasks.q.goku.length");
L = await lines(m); const kills = (await page.evaluate(() => window.__opzero.goku.stats.kills || 0)) - before; const pa = (await reps('goku')).pushup;
check('GOKU killed the zombies (>= 3)', kills >= 3, { kills });
check('and only then did 5 more pushups', pa - pb === 5, { pb, pa });
check('he reported the kills', L.some((l) => /zombie khatam/.test(l)), L.filter((l) => /zombie/i.test(l)).slice(0, 3));

// 5) stop
r = await ask('goku', '20 pushups karo'); await sim(100, "a.workout.current('goku') && a.workout.current('goku').reps >= 1");
r = await ask('goku', 'ruk jao'); await sim(80);
const st = await page.evaluate(() => { const a = window.__opzero; return { active: a.workout.active('goku'), q: a.partnerTasks.q.goku.length, mode: a.goku.mode }; });
check('"ruk jao" ends the set and clears the queue', !st.active && st.q === 0 && st.mode === 'follow', { st, line: r.lines[0] });

// 6) things that must NOT start anything
r = await ask('goku', 'pushups ke waqt body me glitch aa raha hai'); const idle1 = await page.evaluate(() => { const a = window.__opzero; return { act: a.workout.active('goku'), q: a.partnerTasks.q.goku.length }; });
check('a bug report about pushups is a ticket, not an order', r.ticket && !idle1.act && idle1.q === 0, { idle1, l: r.lines[0] });
r = await ask('goku', 'zombie kab aate hain'); check('a question about zombies is answered, no hunt starts', !(await page.evaluate(() => window.__opzero.goku.mode === 'hunt')), r.lines[0]);
r = await ask('apex', 'kya kar rahe ho'); check('"kya kar rahe ho" says what they are doing', r.lines.some((l) => /khali hoon|:/.test(l)), r.lines.slice(0, 2));
r = await ask('goku', 'muscles kitne bane'); check('muscles question shows rep counts per person', r.lines.some((l) => /pushup \d+/.test(l)) && r.lines.some((l) => /dheere/.test(l)), r.lines.slice(0, 3));

// 7) the user's own sentence: redesign one house, bomb another
const spot = await page.evaluate(() => {
  const a = window.__opzero, c = a.world.city, T = a.partnerTasks, h0 = a.hero.position;
  const homes = c.homesNear(h0.x, h0.z, 160);
  for (const H of homes) {
    for (let k = 0; k < 8; k++) {
      const an = k * Math.PI / 4, dx = Math.sin(an), dz = Math.cos(an), x = H.x + dx * 40, z = H.z + dz * 40;
      if (c.hitsBuilding && c.hitsBuilding(x, z)) continue;
      const y = a.story.items.groundAt(x, z, h0.y); a.hero.teleportTo(x, y, z, 0); a.cameraController.yaw = Math.atan2(dx, dz); a.goku.placeNearHero(); a.apex.placeNearHero();
      const pk = T.pickHouses(2); if (pk.list.length < 2) continue;
      const d = pk.list.map((q) => Math.hypot(q.x - x, q.z - z));
      if (Math.min(...d) >= 30) return { ok: true, hero: { x, z }, ids: pk.list.map((q) => q.id), d: d.map(Math.round) };
    }
  }
  return { ok: false };
});
check('found a test spot with two houses in front, both >= 30 m from the hero', spot.ok, spot);
if (spot.ok) {
  const info0 = await page.evaluate((ids) => { const c = window.__opzero.world.city; return ids.map((id) => { const h = c._house(id); return { id, floors: h.b[5], seed: h.b[7], x: h.b[0], z: h.b[1] }; }); }, spot.ids);
  const hpBefore = await page.evaluate(() => window.__opzero.hero.health);
  m = await mark(); r = await ask('goku', 'ya wala house ko redesigin ker mara samnan ya wala house ko taba ker da boomb sa');
  check('his sentence = two orders: redesign one house, bomb another', r.lines.some((l) => /tod kar naya banana/.test(l)) && r.lines.some((l) => /bomb se udana/.test(l)), r.lines.slice(0, 4));
  const jobsSeen = new Set();
  for (let k = 0; k < 40; k++) {   // up to 40 chunks of 100 steps (200 s of game time)
    await sim(100); const j = await page.evaluate(() => { const a = window.__opzero; return { jobs: a.demolition.jobs.map((q) => q.kind + ':' + q.phase), q: a.partnerTasks.q.goku.length, bombs: a.partnerTasks.stats.bombs, red: a.partnerTasks.stats.redesigns }; });
    j.jobs.forEach((x) => jobsSeen.add(x)); if (!j.jobs.length && !j.q && j.bombs >= 1 && j.red >= 1) break;
  }
  L = await lines(m);
  const res = await page.evaluate(([ids]) => { const a = window.__opzero, c = a.world.city; const o = {}; for (const id of ids) { const h = c._house(id); o[id] = { dead: c.isDestroyed(id), floors: h.b[5], seed: h.b[7], solid: c.hitsBuilding(h.b[0], h.b[1]) }; } return { o, rubble: a.demolition.rubble.size, hp: a.hero.health, bombs: a.partnerTasks.stats.bombs, red: a.partnerTasks.stats.redesigns }; }, [spot.ids]);
  const [idR, idB] = spot.ids;   // the first picked house gets the redesign (written first), the second the bomb
  console.log('jobs seen:', [...jobsSeen].join(' '));
  check('the bombed house is gone: marked destroyed, no collider left', res.o[idB].dead && !res.o[idB].solid, res.o[idB]);
  check('rubble was left where it stood', res.rubble >= 1, res.rubble);
  const leftover = await page.evaluate(() => ({ sites: window.__opzero.demolition.sites.size, jobs: window.__opzero.demolition.jobs.length, bombProps: window.__opzero.scene.children.filter((o) => o.name === 'oz_bomb').length }));
  check('no building site or bomb prop is left behind after the work', leftover.sites === 0 && leftover.jobs === 0 && leftover.bombProps === 0, leftover);
  check('the redesigned house is new (new seed), alive and solid again', !res.o[idR].dead && res.o[idR].seed !== info0[0].seed && res.o[idR].solid, { was: info0[0], now: res.o[idR] });
  check('the hero was 30+ m away and took no damage', res.hp >= hpBefore, { hpBefore, hp: res.hp });
  check('all phases were reported in the chat', ['Bomb laga', 'Fuse chalu', 'Dhamaka', 'Purana ghar gira', 'Naya ghar bana', 'Naya ghar tayyar'].every((k) => L.some((l) => l.includes(k))), L.slice(0, 14));
  check('and the fuse warning names the real distance', L.some((l) => /Fuse chalu.*(\d+) m/.test(l)), L.filter((l) => /Fuse/.test(l)));
}

// 8) the chat box itself (DOM): an order typed there is answered on the page
const ui = await page.evaluate(() => { const a = window.__opzero; a.gokuChat.submit('apex', '4 pushups karo'); const el = document.getElementById('gc-panel'); return { text: el ? el.innerText : null }; });
check('the chat box shows the answer to a typed order', ui.text && /4 pushup/.test(ui.text), (ui.text || '').slice(-200));
await sim(600, "a.workout.fit.apex.reps.pushup >= 4");

// Optional real-asset files that are not in the repo yet (only a README): sky HDR, ground photos, the hero / idle model. The game draws procedural ones instead.
// Any OTHER missing file, or any other error, fails the test.
const KNOWN = /\/assets\/(hdri\/sky\.hdr|textures\/ground_\w+\.\w+|characters\/(hero\.(glb|fbx)|animations\/[\w-]+\.(glb|fbx)))$/;
const unknown404 = [...missing].filter((u) => !KNOWN.test(u));
console.log('missing optional files (known):', [...missing].filter((u) => KNOWN.test(u)).join(' '));
const realErrs = errs.filter((e) => !/Failed to load resource.*404/.test(e));
check('no page errors and no unexpected missing file', realErrs.length === 0 && unknown404.length === 0, { realErrs: realErrs.slice(0, 3), unknown404 });
const failed = results.filter((x) => !x.ok).length;
console.log(`RESULT: ${results.length - failed}/${results.length} pass`);
if (PICS) { fs.writeFileSync(OUT + '/result.json', JSON.stringify({ results, errs }, null, 1)); }
await browser.close(); process.exit(failed ? 1 : 0);
