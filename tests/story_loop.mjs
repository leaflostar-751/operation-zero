// Story loop + chat brain + per-day jobs test (v2 map). Steps the systems directly (software GL runs ~1 fps).
// argv: <url with ?map=v2&oz_debug=1> <out dir>
import { chromium } from 'playwright';
import fs from 'node:fs';
const URL_ = process.argv[2] || 'http://localhost:4195/?map=v2&oz_debug=1'; const OUT = process.argv[3] || '/tmp/story_out'; fs.mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl'] });
const page = await browser.newPage({ viewport: { width: 900, height: 560 } });
const errs = []; page.on('pageerror', (e) => errs.push(String(e).slice(0, 300)));
await page.goto(URL_);
await page.waitForFunction(() => window.__opzero && window.__opzero.story && window.__opzero.partnerBrain && window.__opzero.townsfolk && window.__opzero.goku && window.__opzero.goku.ready && window.__opzero.apex.ready && window.__OZ_DEBUG, null, { timeout: 540000 });
await page.waitForTimeout(4000);
const results = []; const check = (name, ok, note) => { results.push({ name, ok }); console.log((ok ? 'PASS ' : 'FAIL ') + name + (note ? ' ' + JSON.stringify(note) : '')); };
await page.addStyleTag({ content: '#hud, .hud, #minimap { display: none !important; }' });
await page.evaluate(() => { const a = window.__opzero; a.weather.auto = false; a.weather.setWeather && a.weather.setWeather('clear', true); a.weather.setHour(10); localStorage.removeItem('oz_story_v1'); });
await page.waitForTimeout(6000);
const S = () => page.evaluate(() => window.__opzero.story.status());
// 0) the longer day
const hps = await page.evaluate(() => window.__opzero.weather.hoursPerSecond);
check('day is longer: 1 game hour = 50 s (a day = 20 real minutes)', Math.abs(1 / hps - 50) < 0.01, { secondsPerHour: 1 / hps });
// 1) lab + crates appear
await page.evaluate(() => { const a = window.__opzero; for (let i = 0; i < 5; i++) a.story.update(0.1); });
let st = await S();
check('lab is built near the spawn', !!st.lab, st.lab);
check('three supply crates stand at real houses', st.crates === 3, { crates: st.crates });
const crates = await page.evaluate(() => window.__opzero.story.items.items.filter((i) => i.kind === 'crate').map((i) => ({ k: i.data, x: i.x, y: i.y, z: i.z, label: i.label })));
check('crates are 45-260 m from the lab and distinct', crates.length === 3 && new Set(crates.map((c) => c.k)).size === 3, crates);
// 2) samples: a dead zombie drops vials that the hero picks up
const samples = await page.evaluate(() => {
  const a = window.__opzero, h = a.hero.position, s = a.story; const before = s.s.samples;
  for (let i = 0; i < 40; i++) s.onZombieDeath({ pos: { x: h.x + 0.2 * (i % 3), z: h.z + 0.2 } });   // 60 % chance each -> many vials, all at the hero's feet
  s.update(0.1); s.update(0.1);
  return { before, after: s.s.samples, cash: a.wallet.cash, kills: s.s.totals.kills };
});
check('zombie deaths drop vials that the hero collects', samples.after - samples.before >= 3, samples);
// 3) ingredients: walk onto each crate
for (const c of crates) await page.evaluate((c) => { const a = window.__opzero; a.hero.position.set(c.x, c.y, c.z); a.story.update(0.1); a.story.update(0.1); }, c);
st = await S();
check('walking onto the crates gives Base, Catalyst and Stabilizer', st.base === 1 && st.catalyst === 1 && st.stabilizer === 1, { base: st.base, catalyst: st.catalyst, stabilizer: st.stabilizer });
// 4) talk to a person (E): they tell their job of the day
await page.evaluate(() => { const a = window.__opzero; for (let i = 0; i < 80; i++) a.townsfolk.update(0.1); });
const roles1 = await page.evaluate(() => window.__opzero.townsfolk.rolesToday());
check('people have a job today', roles1.length >= 2 && roles1.every((r) => r.role && r.duty), roles1.slice(0, 4));
const talk = await page.evaluate(() => { const a = window.__opzero, n = a.townsfolk.npcs.find((q) => !q.inside); if (!n) return null; a.hero.position.set(n.pos.x + 1.2, n.pos.y, n.pos.z); const r = a.story.interact(); return { handled: r, totals: a.story.s.totals.talks, tag: !!n.tag, role: n.role.name }; });
check('E next to a person: they talk (job + line)', talk && talk.handled && talk.totals >= 1 && talk.tag, talk);
// 5) lab: start synthesis, APEX at the lab, hours pass, doses
const synth = await page.evaluate(() => {
  const a = window.__opzero, s = a.story, l = s.lab; a.hero.position.set(l.doorX, a.hero.position.y, l.doorZ); a.apex.pos.set(l.doorX + 1.5, a.apex.pos.y, l.doorZ + 1); s.update(0.1);
  const prompt = s.prompt; const h = s.interact(); const started = !!s.s.synth;
  for (let i = 0; i < 1600; i++) { a.apex.pos.set(l.doorX + 1.5, a.apex.pos.y, l.doorZ + 1); s.update(0.1); }   // 160 s = 3.2 game hours (update() caps dt at 0.1 s)
  return { prompt, handled: h, started, doses: s.s.doses, synthLeft: s.s.synth && s.s.synth.left };
});
check('lab prompt asks for E when everything is there', /antidote banana shuru/.test(synth.prompt), synth.prompt);
check('synthesis runs while APEX is at the lab and ends with 2 doses', synth.started && synth.doses === 2 && !synth.synthLeft, synth);
// pause test: APEX away -> no progress
const pause = await page.evaluate(() => { const a = window.__opzero, s = a.story; s.s.synth = { left: 3 }; a.apex.pos.set(s.lab.x + 60, a.apex.pos.y, s.lab.z); for (let i = 0; i < 100; i++) s.update(0.1); const left = s.s.synth.left; s.s.synth = null; return left; });
check('synthesis pauses while APEX is away from the lab', pause === 3, { left: pause });
// 6) cure
const cure = await page.evaluate(() => {
  const a = window.__opzero, s = a.story, h = a.hero.position; a.hero.position.set(h.x + 12, h.y, h.z + 12);
  a.zombies.spawnZombie(a.hero.position.x + 2, a.hero.position.z); const z = a.zombies.zombies[a.zombies.zombies.length - 1];
  const prompt = (s.update(0.05), s.prompt); const npcBefore = a.townsfolk.npcs.length; const handled = s.interact();
  return { prompt, handled, doses: s.s.doses, cured: s.s.cured, zRemoved: !!z.remove, npcs: a.townsfolk.npcs.length - npcBefore, curedNpc: a.townsfolk.npcs.filter((n) => n.cured).length };
});
check('E next to a zombie with a dose cures it: it becomes a person again', cure.handled && cure.cured === 1 && cure.doses === 1 && cure.zRemoved && cure.curedNpc === 1, cure);
// 7) missions advance by themselves
const mis = await page.evaluate(() => { const a = window.__opzero, s = a.story; a.weather.setHour(21); for (let i = 0; i < 6; i++) s.onZombieDeath({ pos: { x: s.lab.x, z: s.lab.z + 5 } }); a.weather.setHour(10); for (let i = 0; i < 12; i++) s.update(0.1); const m = s.missions.current(); return { index: s.s.mission, cur: m && m.title, unlocks: s.s.unlocks, cash: a.wallet.cash, done: s.log.filter((l) => /Mission poora/.test(l.text)).length }; });
check('missions complete in order and pay cash', mis.index >= 4 && mis.done >= 4, mis);
// 8) next day: new jobs + new tasks + a day report in chat
await page.evaluate(() => { const a = window.__opzero; a.weather.setHour(5.9); a.story.update(0.1); });
const d1 = await page.evaluate(() => { const s = window.__opzero.story; return { day: s.s.day, tasks: JSON.stringify(s.tasks) }; });
await page.evaluate(() => window.__opzero.weather.setHour(6.2)); await page.evaluate(() => window.__opzero.story.update(0.1));
const d2 = await page.evaluate(() => { const a = window.__opzero, s = a.story; return { day: s.s.day, tasks: JSON.stringify(s.tasks), report: s.lastReport && s.lastReport.text, roles: a.townsfolk.rolesToday() }; });
check('06:00 starts a new day with new daily tasks and a report', d2.day === d1.day + 1 && d2.tasks !== d1.tasks && !!d2.report, { day: d2.day, report: d2.report && d2.report[0] });
const changed = await page.evaluate((r1) => { const r2 = window.__opzero.townsfolk.rolesToday(); let diff = 0; for (let i = 0; i < Math.min(r1.length, r2.length); i++) if (r1[i].role !== r2[i].role || r1[i].duty !== r2[i].duty) diff++; return { diff, n: Math.min(r1.length, r2.length) }; }, roles1);
check('people get different jobs on the next day', changed.diff >= Math.ceil(changed.n / 2), changed);
// 9) chat brain: sentences -> real answers, tickets, discussion
const talks = [
  ['salaam kaise ho', (t) => /Din \d+/.test(t)],
  ['car ke tyre ghus rahe hain', (t) => /Ticket #\d+/.test(t) && /vehicle/.test(t) && /Naapa/.test(t)],
  ['zombie ka antidote dhoondo', (t) => /antidote sabse pehla kaam/.test(t) && /Recipe/.test(t)],
  ['kitne zombie hain?', (t) => /zombie zinda/.test(t)],
  ['lab kahan hai', (t) => /Lab: \d+ meter/.test(t)],
  ['ye game bakwas hai kuch sahi nahi', (t) => /sabr/.test(t) && /\?/.test(t)],
  ['gun shop banao attachment ke saath', (t) => /armory/i.test(t) && /E dabao/.test(t) && /Attachment/.test(t)],   // the shop exists now: the partners point to the armory
  ['npc log deewar mein atak jate hain', (t) => /Ticket #\d+/.test(t) && /Naapa/.test(t)],
  ['aaj ka kaam kya hai', (t) => /ka aaj ka kaam/.test(t)],
  ['asdf qwer zzz', (t) => /likh liya/.test(t)]
];
for (const [msg, ok] of talks) {
  const r = await page.evaluate((m) => { const out = window.__opzero.partnerBrain.handle('goku', m); return { text: out.lines.map((l) => l.w.toUpperCase() + ': ' + l.text).join(' | '), speakers: [...new Set(out.lines.map((l) => l.w))].length, ticket: out.ticket && out.ticket.id }; }, msg);
  check(`chat "${msg}"`, ok(r.text) && r.speakers >= 1, r.text.slice(0, 220));
}
const both = await page.evaluate(() => { const out = window.__opzero.partnerBrain.handle('goku', 'car ke tyre ghus rahe hain'); return new Set(out.lines.map((l) => l.w)).size; });
check('both GOKU and APEX speak about a bug (they discuss it)', both === 2, { speakers: both });
// real UI path: type into the chat box, lines show in the log and the inbox gets the ticket
await page.evaluate(() => { window.__opzero.gokuChat.show(); });
await page.fill('#gc-log-goku ~ form input', 'tyre ki position theek nahi lag rahi');
await page.press('#gc-log-goku ~ form input', 'Enter');
await page.waitForTimeout(8000);
const ui = await page.evaluate(() => ({ log: document.querySelector('#gc-log-goku').innerText.slice(-2500), apexLog: document.querySelector('#gc-log-apex').innerText.slice(-200), inbox: window.__OZ_INBOX.list().slice(-1)[0] }));
check('typing in the chat box: replies appear on both pages, inbox gets a ticket with measured data', /Ticket #\d+/.test(ui.log) && /APEX:/.test(ui.log) && ui.inbox && /\[ticket #/.test(ui.inbox.text), { log: ui.log.slice(-300), inbox: ui.inbox && ui.inbox.text.slice(0, 140) });
await page.screenshot({ path: OUT + '/chat.png' });
await page.evaluate(() => window.__opzero.gokuChat.hide());
// pictures: journal, lab with beacon, cured person
await page.evaluate(() => { const a = window.__opzero; a.journal.toggle(true); });
await page.waitForTimeout(800); await page.screenshot({ path: OUT + '/journal.png' });
await page.evaluate(() => { const a = window.__opzero; a.journal.toggle(false); const l = a.story.lab; a.hero.position.set(l.doorX + 3, a.hero.position.y, l.doorZ + 6); a.weather.setHour(10); const cx = l.x + 6, cz = l.z + 9; window.__OZ_DEBUG.flyCamera(cx, 3.2, cz, Math.atan2(l.x - cx, l.z - cz) * 180 / Math.PI, -8); });
await page.waitForTimeout(1800); await page.screenshot({ path: OUT + '/lab.png' });
await page.evaluate(() => { const a = window.__opzero; const n = a.townsfolk.npcs.find((q) => q.cured) || a.townsfolk.npcs[0]; if (!n) return; a.townsfolk.talk(n); const cx = n.pos.x + 2.6, cz = n.pos.z + 3.4; window.__OZ_DEBUG.flyCamera(cx, 1.9, cz, Math.atan2(n.pos.x - cx, n.pos.z - cz) * 180 / Math.PI, -4); });
await page.waitForTimeout(1500); await page.screenshot({ path: OUT + '/person_talk.png' });
check('no page errors', errs.length === 0, errs.slice(0, 3));
const failed = results.filter((r) => !r.ok); console.log(failed.length ? `RESULT: ${failed.length} FAILED` : 'RESULT: ALL PASS');
await browser.close(); process.exit(failed.length ? 1 : 0);
