// CHAT TASKS test (v2 map): the partners must DO things the player types, report bugs in one format, compare with the real world,
// and test the game by themselves. Drives PartnerBrain / GokuChat directly (software GL is too slow to wait in real time).
// argv: <url with ?map=v2&oz_debug=1> <out dir>
import { chromium } from 'playwright';
import fs from 'node:fs';
const URL_ = process.argv[2] || 'http://localhost:4195/?map=v2&oz_debug=1'; const OUT = process.argv[3] || '/tmp/chat_tasks_out'; fs.mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl'] });
const page = await browser.newPage({ viewport: { width: 900, height: 620 } });
const errs = []; page.on('pageerror', (e) => errs.push(String(e).slice(0, 300)));
await page.goto(URL_);
await page.waitForFunction(() => window.__opzero && window.__opzero.partnerBrain && window.__opzero.gokuChat && window.__opzero.goku && window.__opzero.goku.ready && window.__opzero.apex && window.__opzero.apex.ready && window.__opzero.story && window.__opzero.story.lab && window.__OZ_DEBUG, null, { timeout: 420000 }).catch((e) => { console.log('NOT READY', String(e).slice(0, 200)); });
await page.waitForTimeout(3000);
const results = []; const check = (name, ok, note) => { results.push({ name, ok }); console.log((ok ? 'PASS ' : 'FAIL ') + name + (note ? ' ' + JSON.stringify(note).slice(0, 700) : '')); };
const ask = (w, text) => page.evaluate(([w, text]) => { const a = window.__opzero; const r = a.partnerBrain.handle(w, text); return { lines: r.lines.map((l) => l.w + ': ' + l.text), ticket: r.ticket ? { id: r.ticket.id, area: r.ticket.area, severity: r.ticket.severity, measured: r.ticket.measured, expected: r.ticket.expected, status: r.ticket.status } : null }; }, [w, text]);
await page.addStyleTag({ content: '#hud, .hud, #minimap { display: none !important; }' });
await page.evaluate(() => { const a = window.__opzero; a.weather.auto = false; a.weather.setHour(10); a.goku.setEnabled(true); a.apex.setEnabled(true); a.goku.placeNearHero(); a.apex.placeNearHero(); a.partnerBrain.tickets.length = 0; });
await page.waitForTimeout(2000);

// 1) "lab dikhao": a beacon at the real lab and GOKU walks there
let r = await ask('goku', 'lab dikhao');
const lab = await page.evaluate(() => { const a = window.__opzero; const b = a.partnerBrain._beacon; return { beacon: !!b, bx: b && Math.round(b.x), bz: b && Math.round(b.z), labx: Math.round(a.story.lab.x), labz: Math.round(a.story.lab.z), mode: a.goku.mode, wp: a.goku.waypoint && { x: Math.round(a.goku.waypoint.x), z: Math.round(a.goku.waypoint.z) } }; });
check('"lab dikhao": beacon on the real lab', lab.beacon && lab.bx === lab.labx && lab.bz === lab.labz, { lab, line: r.lines[0] });
check('"lab dikhao": GOKU is sent there (goto mode)', lab.mode === 'goto' && lab.wp && lab.wp.x === lab.labx, lab);

// 2) "gaadi dikhao": nearest car + real-world line
r = await ask('goku', 'gaadi dikhao');
check('"gaadi dikhao": real-world comparison line', r.lines.some((l) => /Asli duniya se:.*lambai.*chaudai.*unchai/.test(l)), r.lines);
// 3) "zombie dikhao" (APEX page): moving target, nobody is sent to it
await page.evaluate(() => { const a = window.__opzero; const h = a.hero.position; a.zombies.spawnZombie && a.zombies.spawnZombie(h.x + 20, h.z + 6); });
r = await ask('apex', 'zombie dikhao');
check('"zombie dikhao": answered with distance', r.lines.some((l) => /zombie/i.test(l) && /meter/.test(l)), r.lines);
// 4) "report": whole game against the real world, BUG blocks or an honest all-clear
r = await ask('goku', 'report');
const rep = r.lines.join('\n');
check('"report": counts what it checked', /\d+ cheezein/.test(rep), r.lines.slice(0, 2));
check('"report": BUG format or an honest all-clear', /BUG #\d+ \[(HIGH|MEDIUM|LOW)\]/.test(rep) || /sab asli range ke andar/.test(rep), r.lines.slice(0, 4));
// 5) a real mismatch is found: a pistol with a 40-round magazine, a car 9 m long
const bad = await page.evaluate(() => { const W = window.__OZ_GUN_DATA; const a = window.__opzero; W.p9.magSize = 40; const v = a.vehicles.vehicles[0]; if (v) v.model.dims.length = 9; return { car: v && v.type }; });
r = await ask('goku', 'banduk ka report');
const rep2 = r.lines.join('\n');
check('"report": finds the 40-round pistol (real: 7-20)', /P-9.*magazine/i.test(rep2) && /7–20/.test(rep2), r.lines.filter((l) => /P-9/.test(l)).slice(0, 1));
const rv = await ask('goku', 'gaadi ka report');
check('"report": finds the 9 m car', bad.car ? /ki lambai asli/.test(rv.lines.join('\n')) && /9 m/.test(rv.lines.join('\n')) : true, { car: bad.car });
check('"report": ticket carries measured + real-world + severity', rv.ticket && rv.ticket.expected && rv.ticket.measured && rv.ticket.severity, rv.ticket);
// 6) "masle": list with the same fields
r = await ask('goku', 'masle kitne hain');
check('"masle": lists open tickets with real-world numbers', r.lines.some((l) => /\[(HIGH|MEDIUM|LOW)\]/.test(l) && /naapa/.test(l) && /asli/.test(l)), r.lines.slice(0, 3));
// 7) a normal bug sentence -> measured + compared + ticket in the same format
r = await ask('goku', 'gaadi ke tyre me glitch h');
check('bug sentence: ticket + measurement', r.ticket && r.lines.some((l) => /Ticket #\d+/.test(l)) && r.lines.some((l) => /Naapa|BUG #/.test(l)), r.lines.slice(0, 3));
// 8) the self-test works alone: timer, dedupe, red dot, self-heal
const st1 = await page.evaluate(() => {
  const a = window.__opzero, b = a.partnerBrain; const before = b.selfStats.runs; const notes0 = a.goku.notesList.length;
  W: { window.__OZ_GUN_DATA.p9.magSize = 40; }
  b.tickets.length = 0;
  // a crate 5 m in the air
  const h = a.hero.position; const it = a.story.items.add({ kind: 'crate', x: h.x + 12, z: h.z + 3, label: 'Test crate (x)' }); it.group.position.y += 5;
  for (let i = 0; i < 45; i++) b.update(1);   // 45 "seconds": the first self-test fires at 40 s
  const runs1 = b.selfStats.runs - before;
  const healed = Math.abs(it.group.position.y - a.story.items.groundAt(it.x, it.z, h.y)) < 0.3;
  const found = b.tickets.filter((t) => t.source === 'self-test').map((t) => ({ id: t.id, area: t.area, text: t.text }));
  const notes = a.goku.notesList.length - notes0;
  a.gokuChat.updateDot();
  const dot = !a.gokuChat.dot.hidden;
  // second run: nothing new (no duplicate tickets)
  b.selfTest('periodic'); const keys = b.tickets.map((t) => t.key).filter(Boolean); const dup = keys.length - new Set(keys).size;
  const inbox = a.gokuChat.inbox.filter((m) => /source: self-test/.test(m.text)).length;
  return { runs1, healed, found, notes, dot, dup, inbox, checked: b.selfStats.lastChecked, fixedLive: b.tickets.filter((t) => t.status === 'fixed-live').length };
});
check('self-test starts by itself (timer)', st1.runs1 >= 1, st1);
check('self-test finds the 40-round pistol and opens a ticket', st1.found.some((t) => t.area === 'weapon'), st1.found);
check('self-test lights the red dot (GOKU note)', st1.notes >= 1 && st1.dot, { notes: st1.notes, dot: st1.dot });
check('self-test heals a floating crate by itself', st1.healed && st1.fixedLive >= 1, { healed: st1.healed, fixedLive: st1.fixedLive });
check('self-test does not duplicate tickets', st1.dup === 0, { dup: st1.dup });
check('self-test tickets reach the inbox for the real GOKU', st1.inbox >= 1, { inbox: st1.inbox });
// 9) the real chat window: typed text in, structured answer out, a picture
await page.evaluate(() => { const a = window.__opzero; window.__OZ_GUN_DATA.p9.magSize = 40; a.gokuChat.chat.goku.length = 0; a.gokuChat.show(); a.gokuChat.go(0, true); a.gokuChat.submit('goku', 'report'); });
await page.waitForTimeout(9000);
const chatTxt = await page.evaluate(() => window.__opzero.gokuChat.chat.goku.map((m) => m.text).join('\n'));
check('chat window shows the BUG block', /BUG #\d+/.test(chatTxt) && /Naapa:/.test(chatTxt) && /Asli duniya:/.test(chatTxt), chatTxt.slice(0, 400));
await page.screenshot({ path: OUT + '/chat_report.png' });
// 10) export: everything he asked + answers + tickets as text to paste to Claude; a sentence the brain did not get is marked
await page.evaluate(() => { const a = window.__opzero; a.gokuChat.submit('goku', 'zxqv blorp nonsense kuch'); });
await page.waitForTimeout(6000);
await page.evaluate(() => { window.__opzero.gokuChat.submit('goku', 'export'); });
const ex = await page.evaluate(() => { const box = document.querySelector('#gc-panel .gc-export'); const ta = box.querySelector('textarea'); return { visible: !box.hidden, text: ta.value }; });
check('export opens with questions, answers and tickets', ex.visible && /tumhare sawal aur jawab/.test(ex.text) && /Q: report/.test(ex.text) && /== Masle \/ tickets/.test(ex.text), ex.text.slice(0, 300));
check('export marks the sentence the chat did not understand', /Q \[SAMAJH NAHI AAYA\]: zxqv blorp/.test(ex.text) && /Kul \d+ sawal, [1-9]\d* samajh nahi aaye/.test(ex.text), ex.text.split('\n').filter((l) => /SAMAJH|Kul/.test(l)).slice(0, 3));
check('export text is not too long to paste (< 9000 chars)', ex.text.length < 9000, { len: ex.text.length });
const sel = await page.evaluate(() => { const ta = document.querySelector('#gc-panel .gc-export textarea'); document.querySelector('#gc-panel .gc-selall').click(); const m = document.querySelector('#gc-panel .gc-msg'); return { ta: getComputedStyle(ta).userSelect, msg: getComputedStyle(m).userSelect, selLen: ta.selectionEnd - ta.selectionStart, len: ta.value.length }; });
check('export text and chat messages can be selected (game turns selection off globally)', sel.ta === 'text' && sel.msg === 'text', sel);
check('"Sab select" selects the whole export', sel.selLen === sel.len && sel.len > 100, sel);
await page.screenshot({ path: OUT + '/chat_export.png' });
await page.evaluate(() => { window.__OZ_GUN_DATA.p9.magSize = 15; const a = window.__opzero; a.gokuChat.hide(); });
check('no page errors', errs.length === 0, errs.slice(0, 3));
const failed = results.filter((x) => !x.ok); console.log(failed.length ? `RESULT: ${failed.length} FAILED` : 'RESULT: ALL PASS');
await browser.close(); process.exit(failed.length ? 1 : 0);
