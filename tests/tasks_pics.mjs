// PICTURES of what the chat orders do in the live game (software GL, ~1 fps): the chat box with the answers, the bomb fuse, the blast,
// the rubble, the building site while a house is rebuilt, and the new house.   argv: <url ?map=v2&oz_debug=1> <out dir>
import { chromium } from 'playwright';
import fs from 'node:fs';
const URL_ = process.argv[2] || 'http://localhost:4195/?map=v2&oz_debug=1', OUT = process.argv[3] || '/tmp/tasks_pics'; fs.mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl'] });
const page = await browser.newPage({ viewport: { width: 900, height: 620 } });
const errs = []; page.on('pageerror', (e) => errs.push(String(e).slice(0, 300)));
await page.goto(URL_);
await page.waitForFunction(() => { const a = window.__opzero; return a && a.partnerTasks && a.demolition && a.goku && a.goku.ready && a.apex && a.apex.ready && a.world && a.world.city && a.world.city.homesNear; }, null, { timeout: 420000 });
await page.waitForTimeout(3000);
await page.evaluate(() => {
  const a = window.__opzero; a.weather.auto = false; a.weather.setHour(11);
  a.goku.setEnabled(true); a.apex.setEnabled(true);
  for (const z of a.zombies.zombies) { try { z.state = 'dead'; z.remove = true; } catch (_) { /* ignore */ } }
  window.__hp = () => { a.hero.health = Math.max(a.hero.health, 100); };
});
const ask = (w, text) => page.evaluate(([w, text]) => { const a = window.__opzero; a.gokuChat.submit(w, text); return true; }, [w, text]);
const sim = (n, until = 'false', dt = 0.05) => page.evaluate(([n, until, dt]) => {
  const a = window.__opzero, stop = new Function('a', 'return (' + until + ')'); let i = 0;
  for (; i < n; i++) { window.__hp(); a.goku.update(dt); a.apex.update(dt); a.workout.frame(dt); a.partnerTasks.tick(dt); a.demolition.update(dt); if (stop(a)) break; }
  return i;
}, [n, until, dt]);
const cam = (x, y, z, tx, ty, tz) => page.evaluate(([x, y, z, tx, ty, tz]) => { const a = window.__opzero; const dx = tx - x, dz = tz - z, dy = ty - y; a.debugCam = { x, y, z, pitch: Math.atan2(dy, Math.hypot(dx, dz)), yaw: Math.atan2(-dx, -dz) - Math.PI }; }, [x, y, z, tx, ty, tz]);
const shot = async (name, wait = 2500) => { await page.waitForTimeout(wait); await page.screenshot({ path: `${OUT}/${name}.png` }); console.log('shot', name); };
const place = (idx) => page.evaluate((idx) => {   // hero 40 m from a house, facing it; returns that house
  const a = window.__opzero, c = a.world.city, h0 = a.hero.position, T = a.partnerTasks; const homes = c.homesNear(h0.x, h0.z, 160);
  let n = 0;
  for (const H of homes) for (let k = 0; k < 8; k++) {
    const an = k * Math.PI / 4, dx = Math.sin(an), dz = Math.cos(an), x = H.x + dx * 40, z = H.z + dz * 40; if (c.hitsBuilding && c.hitsBuilding(x, z)) continue;
    const y = a.story.items.groundAt(x, z, h0.y); a.hero.teleportTo(x, y, z, 0); a.cameraController.yaw = Math.atan2(dx, dz); a.goku.placeNearHero(); a.apex.placeNearHero();
    const pk = T.pickHouses(1); if (!pk.list.length || Math.hypot(pk.list[0].x - x, pk.list[0].z - z) < 32) continue;
    if (n++ < idx) continue;
    const q = pk.list[0]; return { id: q.id, x: q.x, z: q.z, w: q.w, floors: q.floors, hx: x, hz: z, hy: y, dx, dz };
  }
  return null;
}, idx);
const view = async (H, side = 30, up = 7) => { const g = await page.evaluate(([x, z]) => window.__opzero.story.items.groundAt(x, z, 0), [H.x, H.z]); await cam(H.x + H.dx * side - H.dz * 14, g + up, H.z + H.dz * side + H.dx * 14, H.x, g + 5, H.z); };

// 1) chat box with the answers
let H = await place(0); if (!H) { console.log('no spot'); process.exit(1); }
await page.evaluate(() => { const a = window.__opzero; a.gokuChat.show(); });
await ask('goku', 'pushups laga pullups laga'); await ask('goku', 'ya wala house ko redesigin ker mara samnan ya wala house ko taba ker da boomb sa');
await page.waitForTimeout(1500); await page.screenshot({ path: OUT + '/1_chat_orders.png' }); console.log('shot chat');
await page.evaluate(() => { window.__opzero.gokuChat.hide(); window.__opzero.partnerTasks.q.goku = []; window.__opzero.partnerTasks.q.apex = []; const d = window.__opzero.demolition; for (const j of d.jobs.slice()) { d.finish(j); } window.__opzero.goku.command({ type: 'follow' }); });

// 2) BOMB: one house in front
H = await place(0); await ask('goku', 'ye ghar bomb se uda do');
await sim(3000, "a.demolition.jobs.some((j) => j.kind === 'bomb' && j.phase === 'fuse' && j.t > 1.5)");
await view(H); await shot('2_bomb_fuse');
await sim(400, "a.demolition.jobs.some((j) => j.phase === 'fuse' && j.t > 7.85)");
await shot('3_bomb_blast_a', 4500); await shot('3_bomb_blast_b', 5000);
await sim(200); await view(H, 26, 5); await shot('4_rubble', 4000);
const gone = await page.evaluate((id) => window.__opzero.world.city.isDestroyed(id), H.id); console.log('house destroyed:', gone);

// 3) REDESIGN: the next house in front
H = await place(1) || await place(0); await view(H, 30, 7); await shot('5a_before_redesign', 3500); await ask('apex', 'ghar redesign kar do');
await sim(3000, "a.demolition.jobs.some((j) => j.kind === 'redesign' && j.phase === 'build' && j.t > 12)");
await view(H, 26, 6); await shot('5_building_site', 4000);
await sim(2500, "!a.demolition.jobs.length"); await view(H, 30, 7); await shot('6_new_house', 6000);
console.log('errors:', errs.length, errs.slice(0, 2));
await browser.close();
