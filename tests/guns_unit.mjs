// Pure-logic checks for the gun data and the ammo rules (runs in plain node, no browser).
import { WEAPONS, WEAPON_ORDER, ATTACH_BY_SLOT, SLOTS, statsFor, statBars, Loadout, falloff, AMMO } from '../src/game/Guns.js';
let fail = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fail++; };

// every weapon's allowed attachments exist and match their slot
for (const id of WEAPON_ORDER) {
  const w = WEAPONS[id]; let bad = [];
  for (const slot of SLOTS) for (const a of w.allow[slot] || []) { const d = ATTACH_BY_SLOT[slot][a]; if (!d || d.slot !== slot) bad.push(slot + ':' + a); }
  ok(!bad.length, `${id}: allowed attachments all exist (${bad.join(',') || 'ok'})`);
  ok(!!AMMO[w.ammo] && w.modes.length > 0 && w.magSize > 0, `${id}: ammo type and fire modes valid`);
}
// attachment maths
const base = statsFor('ar7', {}), sup = statsFor('ar7', { muzzle: 'supp' }), ext = statsFor('ar7', { mag: 'ext' }), drum = statsFor('ar7', { mag: 'drum' }), sc = statsFor('ar7', { optic: 'scope6' });
ok(sup.damage < base.damage && sup.flash === 0 && sup.suppressed && sup.noise < 0.5, `suppressor: damage ${base.damage}->${sup.damage.toFixed(1)}, no flash, quiet`);
ok(ext.magSize === 45 && drum.magSize === 75, `mag sizes: ext ${ext.magSize}, drum ${drum.magSize}`);
ok(ext.reloadT > base.reloadT, `extended mag reloads slower (${base.reloadT}->${ext.reloadT.toFixed(2)})`);
ok(sc.adsFov < base.adsFov * 0.5 && sc.adsRate < base.adsRate, `6x scope: fov ${base.adsFov.toFixed(0)}->${sc.adsFov.toFixed(0)}, slower aim`);
ok(statsFor('kr12', { muzzle: 'choke' }).pelletSpread < 1, 'choke tightens the pattern');
const bars = statBars('dm308', {}); ok(Object.values(bars).every((v) => v >= 2 && v <= 100), 'stat bars within 2..100');
ok(falloff(10, 100) === 1 && Math.abs(falloff(100, 100) - 0.55) < 1e-9 && falloff(70, 100) < 1, 'damage falloff');

// loadout: chamber + tactical / empty reload
const L = new Loadout({ persist: false });
ok(L.has('ar7') && L.loaded('ar7') === 31 && L.reserveOf('ar7') === 120, 'start: AR-7 30+1, 120 reserve');
for (let i = 0; i < 5; i++) L.fireOne('ar7');
ok(L.gun('ar7').mag === 25 && L.gun('ar7').chambered === 1, 'after 5 shots: 25+1 (next round feeds)');
let k = L.reloadKind('ar7'); ok(k === 'tactical', 'reload with a round chambered = tactical');
L.finishMagReload('ar7', k);
ok(L.gun('ar7').mag === 30 && L.gun('ar7').chambered === 1 && L.reserveOf('ar7') === 120 - 5, `tactical reload keeps the chamber: 30+1, reserve ${L.reserveOf('ar7')}`);
while (L.fireOne('ar7'));
ok(L.loaded('ar7') === 0 && L.readiness('ar7') === 'empty', 'run dry: 0 loaded');
k = L.reloadKind('ar7'); ok(k === 'empty', 'reload on an empty gun = empty reload (slower)');
ok(L.reloadTime('ar7', 'empty') > L.reloadTime('ar7', 'tactical'), `empty reload is slower (${L.reloadTime('ar7', 'tactical')}s vs ${L.reloadTime('ar7', 'empty')}s)`);
const before = L.reserveOf('ar7'); L.finishMagReload('ar7', k);
ok(L.gun('ar7').chambered === 1 && L.gun('ar7').mag === 29 && L.reserveOf('ar7') === before - 30, `empty reload charges the gun: 29+1, reserve ${before}->${L.reserveOf('ar7')}`);
// no spare ammo -> no reload
L.reserve['556'] = 0; ok(L.reloadKind('ar7') === null, 'no reserve: reload refused');

// buying + shells
ok(L.giveWeapon('kr12') && L.has('kr12') && L.reserveOf('kr12') === 16, 'shotgun given with 16 shells');
const sg = L.gun('kr12'); ok(sg.mag === 8 && sg.chambered === 1, 'shotgun 8 in tube + 1 in chamber');
L.fireOne('kr12'); ok(sg.chambered === 0 && sg.mag === 8 && L.readiness('kr12') === 'rack', 'after a shot the shotgun needs a pump');
L.rack('kr12'); ok(sg.chambered === 1 && sg.mag === 7, 'pump chambers a shell');
ok(L.reloadKind('kr12') === 'shell', 'shell reload possible'); ok(L.loadShell('kr12') && sg.mag === 8 && L.reserveOf('kr12') === 15, 'one shell loaded');
// attachments: wrong slot item refused, mag shrink returns rounds
ok(!L.setAttach('p9', 'optic', 'scope6'), 'pistol cannot take a 6x scope');
L.giveWeapon('sm5'); L.setAttach('sm5', 'mag', 'drum'); L.gun('sm5').mag = 75; L.setAttach('sm5', 'mag', 'std');
ok(L.gun('sm5').mag === 30, 'swapping a drum for a standard mag cannot keep 75 rounds');
L.cycleFireMode('ar7'); ok(L.gun('ar7').fireMode === 'semi' || L.gun('ar7').fireMode === 'burst', 'fire mode cycles');
console.log(fail ? `GUNS UNIT FAILED (${fail})` : 'GUNS UNIT PASS');
process.exit(fail ? 1 : 0);
