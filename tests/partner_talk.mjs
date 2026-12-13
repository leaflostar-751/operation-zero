// GOKU + APEX talk test (v2 map). Steps PartnerTalk directly; software GL is far too slow to wait in real time.
// argv: <url with ?map=v2&oz_debug=1> <out dir>
import { chromium } from 'playwright';
import fs from 'node:fs';
const URL_ = process.argv[2] || 'http://localhost:4195/?map=v2&oz_debug=1'; const OUT = process.argv[3] || '/tmp/partner_out'; fs.mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl'] });
const page = await browser.newPage({ viewport: { width: 800, height: 520 } });
const errs = []; page.on('pageerror', (e) => errs.push(String(e).slice(0, 300)));
await page.goto(URL_);
await page.waitForFunction(() => window.__opzero && window.__opzero.partnerTalk && window.__opzero.goku && window.__opzero.goku.ready && window.__opzero.apex && window.__opzero.apex.ready && window.__OZ_DEBUG, null, { timeout: 540000 });
await page.waitForTimeout(4000);
const results = []; const check = (name, ok, note) => { results.push({ name, ok }); console.log((ok ? 'PASS ' : 'FAIL ') + name + (note ? ' ' + JSON.stringify(note) : '')); };
const step = (n, dt) => page.evaluate(([n, dt]) => { const a = window.__opzero; for (let i = 0; i < n; i++) a.partnerTalk.update(dt); return a.partnerTalk.status(); }, [n, dt]);
await page.addStyleTag({ content: '#hud, .hud, #gc-pin, #minimap { display: none !important; }' });
await page.evaluate(() => { const a = window.__opzero; a.weather.auto = false; a.weather.setHour(10); a.goku.setEnabled(true); a.apex.setEnabled(true); a.goku.placeNearHero(); a.apex.placeNearHero(); });
await page.waitForTimeout(6000);
// 1) phase comments: dusk -> night -> dawn
await page.evaluate(() => window.__opzero.partnerTalk.update(0.05));
await page.evaluate(() => window.__opzero.weather.setHour(18.0));
let st = await step(20, 0.5);
check('dusk: they comment', st.lines >= 1 || st.queued >= 1, { lines: st.lines, queued: st.queued });
st = await step(200, 0.5);
const chatLines = await page.evaluate(() => { const c = window.__opzero.gokuChat.chat; return { goku: c.goku.length, apex: c.apex.length, last: c.goku.slice(-2).map((m) => m.text) }; });
check('lines reach both chat pages', chatLines.goku >= 2 && chatLines.apex >= 2, chatLines);
await page.evaluate(() => window.__opzero.weather.setHour(21));
st = await step(120, 0.5);
check('night: more lines', st.lines >= 3, { lines: st.lines });
// 2) a zombie close to the hero -> warning
await page.evaluate(() => { const a = window.__opzero; const h = a.hero.position; a.zombies.spawnZombie && a.zombies.spawnZombie(h.x + 8, h.z + 4); });
st = await step(60, 0.5);
check('zombie near: warning spoken', st.last.some((l) => /zombie/i.test(l.text)), st.last.map((l) => l.text));
// 3) calm time: banter between the two (needs them within 15 m)
await page.evaluate(() => { const a = window.__opzero; for (const z of a.zombies.zombies) z.remove = true; a.weather.setHour(10); a.partnerTalk.banterT = 0; a.partnerTalk.queue.length = 0; a.partnerTalk.gap = 0; });
st = await step(300, 0.5);
check('calm: they banter with each other', st.scenes >= 3, { scenes: st.scenes, lines: st.lines });
// 4) inspection: real overlapping houses near the hero
const insp = await page.evaluate(() => {
  const a = window.__opzero, pt = a.partnerTalk, c = a.world.city;
  // go to the known overlap area of the v2 map; the inspection must find a real overlap by measurement
  a.hero.position.set(-94, 0, 45); a.hero.rootGroup && a.hero.rootGroup.position.set(-94, 0, 45);
  const homes = c.homesNear(-94, 45, 70); let pairs = 0; for (let i = 0; i < homes.length; i++) for (let j = i + 1; j < homes.length; j++) if (pt.overlap(homes[i], homes[j]) > 0.5) pairs++;
  pt.reported.clear(); pt.queue.length = 0; pt.gap = 0; pt.inspectT = 0;
  const f = pt.inspect();
  return { homes: homes.length, overlapPairs: pairs, finding: f && { type: f.type, text: f.text, x: Math.round(f.x), z: Math.round(f.z) }, notes: a.goku.notesList.filter((n) => n.type === 'house_overlap').length };
});
check('inspection measures overlapping houses', insp.overlapPairs >= 1 && insp.finding && insp.finding.type === 'house_overlap', insp);
check('finding written into GOKU notes (red dot)', insp.notes >= 1, { notes: insp.notes });
// 5) no false alarm on a clean overlap test: two far houses never overlap
const sat = await page.evaluate(() => { const pt = window.__opzero.partnerTalk; return { far: pt.overlap({ x: 0, z: 0, yaw: 0, w: 10, d: 10 }, { x: 30, z: 0, yaw: 0, w: 10, d: 10 }), touch: pt.overlap({ x: 0, z: 0, yaw: 0, w: 10, d: 10 }, { x: 8, z: 0, yaw: 0.3, w: 10, d: 10 }) }; });
check('overlap maths: far=0, overlapping>0', sat.far === 0 && sat.touch > 0, sat);
// picture with a bubble
await page.evaluate(() => { const a = window.__opzero, pt = a.partnerTalk; pt.queue.length = 0; pt.gap = 0; pt.say('goku', 'Yahan do ghar ek doosre mein ghuse hain.'); pt.say('apex', 'Pakka? Dobara naap ke dekh.'); const g = a.goku.pos; a.goku.group.visible = true; const d = 5; const cx = g.x + 2, cz = g.z + d; window.__OZ_DEBUG.flyCamera(cx, 2.2, cz, Math.atan2(g.x - cx, g.z - cz) * 180 / Math.PI, -6); });
await page.waitForTimeout(1500); await page.screenshot({ path: OUT + '/bubbles.png' });
check('no page errors', errs.length === 0, errs.slice(0, 3));
const failed = results.filter((r) => !r.ok); console.log(failed.length ? `RESULT: ${failed.length} FAILED` : 'RESULT: ALL PASS');
await browser.close(); process.exit(failed.length ? 1 : 0);
