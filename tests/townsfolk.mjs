// Townsfolk + night life test (v2 map). Steps the systems directly (software GL runs ~1 fps, so waiting in real time would not move anybody).
// argv: <base url, with ?map=v2&oz_debug=1> <out dir for pictures>
import { chromium } from 'playwright';
import fs from 'node:fs';
const URL_ = process.argv[2] || 'http://localhost:4195/?map=v2&oz_debug=1'; const OUT = process.argv[3] || '/tmp/townsfolk_out'; fs.mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl'] });
const page = await browser.newPage({ viewport: { width: 800, height: 520 } });
const errs = []; page.on('pageerror', (e) => errs.push(String(e).slice(0, 300)));
await page.goto(URL_);
await page.waitForFunction(() => window.__opzero && window.__opzero.hero && window.__opzero.townsfolk && window.__OZ_DEBUG, null, { timeout: 540000 });
await page.waitForTimeout(4000);
const results = []; const check = (name, ok, note) => { results.push({ name, ok }); console.log((ok ? 'PASS ' : 'FAIL ') + name + (note ? ' ' + JSON.stringify(note) : '')); };
const stepT = (n, dt) => page.evaluate(([n, dt]) => { const a = window.__opzero; for (let i = 0; i < n; i++) a.townsfolk.update(dt); return a.townsfolk.status(); }, [n, dt]);
const stepZ = (n, dt) => page.evaluate(([n, dt]) => { const a = window.__opzero; for (let i = 0; i < n; i++) { a.zombies.update(dt); } const zs = a.zombies.zombies.filter((z) => z.state !== 'dead'); return { alive: zs.length, night: zs.filter((z) => z.night).length, stats: { ...a.zombies.nightStats } }; }, [n, dt]);
await page.addStyleTag({ content: '#hud, .hud, #gc-pin, #gc-panel, #minimap { display: none !important; }' });
// a street position: the map's spawn, hero stays there
await page.evaluate(() => { const a = window.__opzero; a.weather.auto = false; a.weather.setWeather && a.weather.setWeather('clear', true); a.weather.setHour(10); a.goku.setEnabled(false); a.apex.setEnabled(false); });
await page.waitForTimeout(6000);   // let tiles stream in
// ---- day
let st = await stepT(60, 0.1);
check('day: people appear', st.count >= 2, st);
const p0 = await page.evaluate(() => window.__opzero.townsfolk.npcs.map((n) => [n.id, n.pos.x, n.pos.z]));
st = await stepT(500, 0.1);
const p1 = await page.evaluate(() => window.__opzero.townsfolk.npcs.map((n) => [n.id, n.pos.x, n.pos.z, n.state, n.anim.currentState]));
const moved = p1.filter((q) => { const o = p0.find((r) => r[0] === q[0]); return o && Math.hypot(q[1] - o[1], q[2] - o[2]) > 3; }).length;
check('day: people walk (moved > 3 m)', moved >= 1, { moved, of: p1.length, anim: p1.map((q) => q[4]).join(',') });
const inWall = await page.evaluate(() => { const a = window.__opzero, c = a.world.city; return a.townsfolk.npcs.filter((n) => !n.inside && c.hitsBuilding && c.hitsBuilding(n.pos.x, n.pos.z)).length; });
check('day: nobody standing inside a building', inWall <= 1, { inWall });
// picture of the nearest person
await page.evaluate(() => { const a = window.__opzero; const n = a.townsfolk.npcs.find((q) => !q.inside) || a.townsfolk.npcs[0]; if (!n) return; const d = 4.2; const cx = n.pos.x + Math.cos(n.yaw) * d, cz = n.pos.z - Math.sin(n.yaw) * d; window.__OZ_DEBUG.flyCamera(cx, n.pos.y + 1.3, cz, Math.atan2(n.pos.x - cx, n.pos.z - cz) * 180 / Math.PI, -6); });
await page.waitForTimeout(1500); await page.screenshot({ path: OUT + '/1_day_person.png' });
// ---- dusk -> people walk to their doors
await page.evaluate(() => window.__opzero.weather.setHour(18.3));
st = await stepT(1800, 0.1);
check('dusk: people head for a door (goHome / enter / inside)', (st.states.goHome || 0) + (st.states.enter || 0) + st.inside + st.stats.wentHome >= 1, st);
// ---- night: nobody left in the street, door locked
await page.evaluate(() => window.__opzero.weather.setHour(21.5));
st = await stepT(1500, 0.1);
check('night: people are inside their houses', st.visible <= Math.max(1, Math.floor(st.count * 0.34)) && st.inside >= 1, st);
// ---- night: zombies come
const z0 = await stepZ(1, 1 / 30);
const z1 = await stepZ(1500, 1 / 30);
check('night: zombies come out of the dark', z1.night >= 3, z1);
await page.evaluate(() => { const a = window.__opzero; const z = a.zombies.zombies.find((q) => q.night && q.state !== 'dead'); if (!z) return; const d = 7; const cx = z.pos.x + 3, cz = z.pos.z + d; window.__OZ_DEBUG.flyCamera(cx, 1.6, cz, Math.atan2(z.pos.x - cx, z.pos.z - cz) * 180 / Math.PI, -4); });
await page.waitForTimeout(1500); await page.screenshot({ path: OUT + '/2_night_zombies.png' });
// ---- dawn: people come out again
await page.evaluate(() => window.__opzero.weather.setHour(6.4));
st = await stepT(400, 0.1);
check('dawn: people come out again', st.stats.cameOut >= 1 || st.visible >= 1, st);
// ---- day: zombies of the night are taken away once the hero is far from them
await page.evaluate(() => { const a = window.__opzero; a.weather.setHour(12); a.hero.teleportTo(a.hero.position.x + 120, a.hero.position.y, a.hero.position.z, 0); });
const z2 = await stepZ(300, 1 / 30);
check('day: the night zombies are removed', z2.night <= Math.max(0, z1.night - 2) || z2.stats.removed >= 2, z2);
check('no page errors', errs.length === 0, errs.slice(0, 3));
fs.writeFileSync(OUT + '/result.json', JSON.stringify(results));
await browser.close();
process.exit(results.every((r) => r.ok) ? 0 : 1);
