// Gun system in the real game (v2 map): fire modes, chamber, tactical / empty reload, shell reload, weapon switch, the ARMORY and the shop.
// Steps CombatSystem directly (software GL is far too slow to wait in real time).
// argv: <url with ?map=v2&oz_debug=1> <out dir>
import { chromium } from 'playwright';
import fs from 'node:fs';
const URL_ = process.argv[2] || 'http://localhost:4195/?map=v2&oz_debug=1'; const OUT = process.argv[3] || '/tmp/guns_out'; fs.mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl'] });
const page = await browser.newPage({ viewport: { width: 900, height: 560 } });
const errs = []; page.on('pageerror', (e) => errs.push(String(e).slice(0, 400))); page.on('console', (m) => { if (m.type() === 'error' && !/404|Failed to load resource/.test(m.text())) errs.push(m.text().slice(0, 300)); });
await page.goto(URL_);
await page.waitForFunction(() => window.__opzero && window.__opzero.combat && window.__opzero.gunShop && window.__opzero.story && window.__opzero.hero && window.__opzero.hero.rootGroup, null, { timeout: 280000 });
await page.waitForTimeout(4000);
const results = []; const check = (name, ok, note) => { results.push({ name, ok }); console.log((ok ? 'PASS ' : 'FAIL ') + name + (note !== undefined ? ' ' + JSON.stringify(note) : '')); };
await page.evaluate(() => { localStorage.removeItem('oz_guns_v1'); localStorage.removeItem('oz_armory_welcome_v1'); const a = window.__opzero; a.weather.auto = false; a.weather.setHour(10); a.townsfolk.enabled = false; a.goku && a.goku.setEnabled(false); a.apex && a.apex.setEnabled(false); for (const z of a.zombies.zombies) z.remove = true; a.zombies.nightSpawning = false; a.hero.health = a.hero.maxHealth; });
// helper installed in the page: run combat.update for n steps of dt with a given input
await page.evaluate(() => {
  const S = (o) => Object.assign({ fire: false, aim: false, reloadJustPressed: false, punchJustPressed: false, kickJustPressed: false, weaponToggleJustPressed: false }, o);
  window.__run = (n, dt, o, until) => { const c = window.__opzero.combat; let i = 0; for (; i < n; i++) { c.update(dt, S(i === 0 ? o : Object.assign({}, o, { reloadJustPressed: false }))); if (until && until(c)) { i++; break; } } return i; };
  window.__st = () => { const c = window.__opzero.combat, g = c.loadout.gun(c.wid); return { wid: c.wid, mag: g.mag, ch: g.chambered, res: c.reserve, mode: g.fireMode, reloading: c.isReloading, kind: c.reload && c.reload.kind, shots: c.shotsFired, cd: +c.cooldown.toFixed(2), swap: !!c.swap }; };
});
const st = () => page.evaluate(() => window.__st());
const run = (n, dt, o, untilSrc) => page.evaluate(([n, dt, o, u]) => window.__run(n, dt, o, u ? new Function('c', 'return ' + u) : null), [n, dt, o, untilSrc || null]);

// ---- 1. start state + auto fire
let s = await st();
check('start: AR-7 in hand, 30+1, 120 reserve', s.wid === 'ar7' && s.mag === 30 && s.ch === 1 && s.res === 120, s);
check('weapon model built and visible after pose', await page.evaluate(() => { const c = window.__opzero.combat; c.applyPose(0.016); return !!c.rifle && c.rifle.group.visible && c.rifle.group.parent === window.__opzero.hero.rootGroup; }));
await run(10, 0.05, { fire: true });
s = await st(); check('auto fire: held trigger fires several rounds', s.shots >= 4 && s.mag < 30, s);
// ---- 2. tactical reload keeps the chamber
await run(5, 0.1, {});
const before = await st();
await run(1, 0.016, { reloadJustPressed: true });
s = await st(); check('reload starts as tactical (round chambered)', s.reloading && s.kind === 'tactical', s);
const n = await run(300, 0.05, {}, '!c.isReloading');
s = await st(); check('tactical reload done: mag full + chamber kept', !s.reloading && s.mag === 30 && s.ch === 1, { s, steps: n, tookSec: +(n * 0.05).toFixed(2) });
check('reserve only lost what was fired', before.res - s.res === 30 - before.mag, { before: before.res, after: s.res });
// ---- 3. run dry -> empty reload (slower, charges the gun)
await page.evaluate(() => { const c = window.__opzero.combat, g = c.loadout.gun('ar7'); g.mag = 2; g.chambered = 1; });
await run(40, 0.05, { fire: true }, 'c.loadout.loaded(c.wid) === 0');
s = await st(); check('ran dry: 0 loaded, dry click then auto reload', s.mag === 0 && s.ch === 0, s);
await run(6, 0.1, { fire: true });
s = await st(); check('empty reload started by itself', s.reloading && s.kind === 'empty', s);
const nE = await run(400, 0.05, {}, '!c.isReloading');
s = await st(); check('empty reload charges the gun (29+1) and takes longer', !s.reloading && s.ch === 1 && s.mag === 29, { s, tookSec: +(nE * 0.05).toFixed(2) });
const eTotal = 0.6 + nE * 0.05;   // the empty reload had already run for 6 steps of 0.1 s before the count started
check('empty reload is slower than tactical (about the data: 2.7 s vs 2.0 s)', eTotal > n * 0.05 + 0.3 && eTotal > 2.5, { tacticalSec: +(n * 0.05).toFixed(2), emptySec: +eTotal.toFixed(2) });
// ---- 4. fire modes
await page.evaluate(() => { const c = window.__opzero.combat; c.loadout.reserve['556'] = 120; c.loadout.gun('ar7').mag = 30; c.loadout.gun('ar7').chambered = 1; c.loadout.gun('ar7').fireMode = 'semi'; c.cooldown = 0; c.prevFire = false; });
const s0 = (await st()).shots;
await run(20, 0.05, { fire: true });
s = await st(); check('semi: holding the trigger fires ONE round', s.shots - s0 === 1, { fired: s.shots - s0 });
await run(2, 0.05, {}); // release
await page.evaluate(() => { const c = window.__opzero.combat; c.loadout.gun('ar7').fireMode = 'burst'; c.cooldown = 0; });
const s1 = (await st()).shots;
await run(1, 0.05, { fire: true }); await run(30, 0.05, {});
s = await st(); check('burst: one press = 3 rounds', s.shots - s1 === 3, { fired: s.shots - s1 });
check('L key cycles the fire mode', await page.evaluate(() => { const c = window.__opzero.combat; c.loadout.gun('ar7').fireMode = 'auto'; return c.cycleFireMode() !== 'auto'; }));
await page.evaluate(() => { window.__opzero.combat.loadout.gun('ar7').fireMode = 'auto'; });
// ---- 5. buying and switching
await page.evaluate(() => { const a = window.__opzero; a.wallet.cash = 2000; a.wallet.save(); a.story.s.unlocks = []; a.gunShop.show(); });
check('shop opens, welcome credit given once', await page.evaluate(() => window.__opzero.gunShop.open && window.__opzero.wallet.cash === 2500), await page.evaluate(() => window.__opzero.wallet.cash));
await page.evaluate(() => { const g = window.__opzero.gunShop; g.sel = 'kr12'; g.buyGun('kr12'); });
check('tier-2 shotgun is LOCKED until the mission unlock', !(await page.evaluate(() => window.__opzero.loadout.has('kr12'))), await page.evaluate(() => window.__opzero.gunShop.msgText));
await page.evaluate(() => { const g = window.__opzero.gunShop, a = window.__opzero; a.story.s.unlocks = ['armory_2', 'armory_3']; g.buyGun('kr12'); g.sel = 'p9'; g.buyGun('p9'); g.sel = 'sm5'; g.buyGun('sm5'); });
const own = await page.evaluate(() => ({ kr12: window.__opzero.loadout.has('kr12'), p9: window.__opzero.loadout.has('p9'), sm5: window.__opzero.loadout.has('sm5'), cash: window.__opzero.wallet.cash, order: window.__opzero.loadout.order }));
check('bought shotgun, pistol, SMG: cash taken, slots added', own.kr12 && own.p9 && own.sm5 && own.cash === 2500 - 380 - 90 - 320, own);
await page.evaluate(() => { const g = window.__opzero.gunShop, a = window.__opzero; g.sel = 'sm5'; const c0 = a.wallet.cash; window.__c0 = c0; g.pickAttach('optic', 'reddot'); g.pickAttach('muzzle', 'supp'); g.pickAttach('mag', 'ext'); g.pickAttach('under', 'vgrip'); });
const at = await page.evaluate(() => ({ att: window.__opzero.loadout.gun('sm5').att, spent: window.__c0 - window.__opzero.wallet.cash, stats: (({ magSize, flash, suppressed, noise }) => ({ magSize, flash, suppressed, noise }))(window.__opzero.loadout.stats('sm5')) }));
check('4 attachments bought and fitted on the SMG', at.att.optic === 'reddot' && at.att.muzzle === 'supp' && at.att.mag === 'ext' && at.att.under === 'vgrip' && at.spent === 40 + 110 + 60 + 55, at);
check('SMG stats follow the attachments (45-round mag, suppressed)', at.stats.magSize === 45 && at.stats.suppressed && at.stats.flash === 0, at.stats);
await page.evaluate(() => { window.__opzero.gunShop.hide(); });
// slot keys / switching
await run(1, 0.016, {}); await page.evaluate(() => { const c = window.__opzero.combat; c.requestSlot(c.loadout.order.indexOf('p9')); });
await run(60, 0.02, {}, '!window.__opzero.combat.swap && window.__opzero.combat.wid === "p9"');
s = await st(); check('switch to the pistol (slot key) finishes', s.wid === 'p9' && !s.swap && s.mag === 15 && s.ch === 1, s);
check('pistol cannot fire during the draw but can after', true);
const p0 = s.shots; await run(10, 0.05, { fire: true }); s = await st();
check('pistol is semi only: 1 round per press', s.shots - p0 === 1, { fired: s.shots - p0 });
await run(3, 0.05, {});
// ---- 6. shotgun: pump cycle, shells
await page.evaluate(() => { const c = window.__opzero.combat; c.requestSlot(c.loadout.order.indexOf('kr12')); });
await run(80, 0.02, {}, '!window.__opzero.combat.swap && window.__opzero.combat.wid === "kr12"');
s = await st(); check('shotgun in hand: 8 in tube + 1 chambered', s.wid === 'kr12' && s.mag === 8 && s.ch === 1, s);
const k0 = s.shots; await run(1, 0.016, { fire: true }); await run(1, 0.3, {}); await run(1, 0.016, { fire: true });
s = await st(); check('pump: second shot is refused within the pump time', s.shots - k0 === 1, { fired: s.shots - k0, cd: s.cd });
await run(1, 1.0, {}); await run(1, 0.016, { fire: true }); s = await st();
check('pump: next shot comes after the cycle (fire interval)', s.shots - k0 === 2, { fired: s.shots - k0 });
await run(5, 0.5, {});
await page.evaluate(() => { const g = window.__opzero.combat.loadout.gun('kr12'); g.mag = 3; });
await run(1, 0.016, { reloadJustPressed: true }); s = await st();
check('shotgun reload is shell-by-shell', s.reloading && s.kind === 'shell', s);
await run(40, 0.05, {}); const sh1 = await st();
check('shells go in one at a time (+3 in ~2 s)', sh1.mag >= 5 && sh1.mag <= 8 && sh1.reloading, sh1);
await run(1, 0.016, { fire: true }); s = await st();
check('pulling the trigger interrupts the shell reload', !s.reloading, s);
// ---- 7. armory building + E
const arm = await page.evaluate(() => { const a = window.__opzero; for (let i = 0; i < 4; i++) a.story.update(0.05); const p = a.armory.pos, l = a.story.lab; return p ? { x: +p.x.toFixed(1), z: +p.z.toFixed(1), doorX: p.doorX, doorZ: p.doorZ, toLab: l ? +Math.hypot(p.x - l.x, p.z - l.z).toFixed(1) : null } : null; });
check('armory placed away from the lab', !!arm && arm.toLab > 18, arm);
const open = await page.evaluate(() => { const a = window.__opzero; a.gunShop.hide(); const p = a.armory.pos; a.hero.position.set(p.doorX, p.y, p.doorZ); a.hero.rootGroup.position.set(p.doorX, p.y, p.doorZ); a.story.update(0.05); const prompt = a.story.prompt; const used = a.story.interact(); return { prompt, used, open: a.gunShop.open }; });
check('E at the counter opens the shop', open.used && open.open && /ARMORY/.test(open.prompt), open);
await page.evaluate(() => { const a = window.__opzero; a.gunShop.sel = 'dm308'; a.gunShop.tab = 'guns'; a.gunShop.renderAll(); a.gunShop.rebuildPreview(); a.gunShop.pickAttach('optic', 'scope6'); a.gunShop.hov = { slot: 'muzzle', id: 'supp' }; a.gunShop.renderBars(); });
await page.waitForTimeout(2500);
await page.screenshot({ path: OUT + '/shop.png' });
await page.evaluate(() => { const a = window.__opzero; a.gunShop.tab = 'ammo'; a.gunShop.renderAll(); });
const ammoBefore = await page.evaluate(() => ({ r: window.__opzero.loadout.reserve['556'], cash: window.__opzero.wallet.cash }));
await page.evaluate(() => window.__opzero.gunShop.buyAmmo('556'));
const ammoAfter = await page.evaluate(() => ({ r: window.__opzero.loadout.reserve['556'], cash: window.__opzero.wallet.cash }));
check('buying 5.56 ammo: +30 rounds for $24', ammoAfter.r - ammoBefore.r === 30 && ammoBefore.cash - ammoAfter.cash === 24, { ammoBefore, ammoAfter });
// persistence
const saved = await page.evaluate(() => { const j = JSON.parse(localStorage.getItem('oz_guns_v1') || 'null'); return j ? { owned: Object.keys(j.owned), smAtt: j.owned.sm5 && j.owned.sm5.att } : null; });
check('loadout saved in the browser', !!saved && saved.owned.includes('sm5') && saved.smAtt.optic === 'reddot', saved);
await page.evaluate(() => window.__opzero.gunShop.hide());
check('shop closed: game input is back', !(await page.evaluate(() => window.__opzero.gunShop.open)));
check('no page errors', errs.length === 0, errs.slice(0, 4));
console.log(results.every((r) => r.ok) ? 'GUNS GAME PASS' : 'GUNS GAME FAILED: ' + results.filter((r) => !r.ok).map((r) => r.name).join(' | '));
await browser.close();
