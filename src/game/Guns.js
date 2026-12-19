// Gun data, attachment maths and the loadout (what the hero owns, how each gun is built, rounds in each mag).
// Pure logic, no three.js: the unit test runs this file in plain node.

export const AMMO = {
  '9mm': { name: '9mm', pack: 30, price: 18, cap: 360 },
  '556': { name: '5.56', pack: 30, price: 24, cap: 300 },
  '12g': { name: '12 gauge', pack: 8, price: 20, cap: 64 },
  '762': { name: '7.62', pack: 10, price: 26, cap: 80 }
};

// tier: 0 = owned at the start, 1 = open, 2 = needs unlock "armory_2", 3 = needs unlock "armory_3"
// reloadT / reloadE: seconds for a tactical reload (round still in the chamber) / an empty reload (bolt closed, needs a charge)
export const WEAPONS = {
  p9: {
    id: 'p9', name: 'P-9 SPARROW', cls: 'Pistol', ammo: '9mm', mode: 'mag', magSize: 15, price: 90, tier: 1,
    modes: ['semi'], fireInterval: 0.12, reloadT: 1.35, reloadE: 1.85, damage: 20, pellets: 1, range: 70,
    spreadHip: 0.007, spreadAim: 0.0013, spreadMove: 0.006, bloom: 0.0012, bloomMax: 0.006, moa: 4.5,
    recoilPitch: 0.011, recoilYaw: 0.003, adsRate: 18, drawTime: 0.28, moveMult: 1.0, noise: 0.8, holdForward: 0.42,
    allow: { optic: ['iron', 'reddot', 'holo'], muzzle: ['none', 'supp', 'comp'], barrel: ['std'], under: ['none', 'laser'], mag: ['std', 'ext', 'fast'] }
  },
  sm5: {
    id: 'sm5', name: 'SM-5 VIPER', cls: 'SMG', ammo: '9mm', mode: 'mag', magSize: 30, price: 320, tier: 1,
    modes: ['auto', 'semi'], fireInterval: 0.068, reloadT: 1.8, reloadE: 2.3, damage: 14, pellets: 1, range: 85,
    spreadHip: 0.007, spreadAim: 0.00116, spreadMove: 0.006, bloom: 0.0008, bloomMax: 0.006, moa: 4,
    recoilPitch: 0.0042, recoilYaw: 0.003, adsRate: 15, drawTime: 0.35, moveMult: 0.98, noise: 0.9, holdForward: 0,
    allow: { optic: ['iron', 'reddot', 'holo', 'acog'], muzzle: ['none', 'supp', 'comp', 'flash'], barrel: ['std', 'short', 'long'], under: ['none', 'vgrip', 'angled', 'laser'], mag: ['std', 'ext', 'fast', 'drum'] }
  },
  ar7: {
    id: 'ar7', name: 'AR-7 CARBINE', cls: 'Carbine', ammo: '556', mode: 'mag', magSize: 30, price: 0, tier: 0,
    modes: ['auto', 'semi', 'burst'], fireInterval: 0.088, reloadT: 2.0, reloadE: 2.7, damage: 22, pellets: 1, range: 220,
    spreadHip: 0.006, spreadAim: 0.00073, spreadMove: 0.006, bloom: 0.0006, bloomMax: 0.005, moa: 2.5,
    recoilPitch: 0.0075, recoilYaw: 0.0028, adsRate: 14, drawTime: 0.45, moveMult: 0.95, noise: 1.0, holdForward: 0,
    allow: { optic: ['iron', 'reddot', 'holo', 'acog', 'scope6'], muzzle: ['none', 'supp', 'comp', 'flash'], barrel: ['std', 'short', 'long'], under: ['none', 'vgrip', 'angled', 'laser'], mag: ['std', 'ext', 'fast', 'drum'] }
  },
  kr12: {
    id: 'kr12', name: 'KR-12 HAMMER', cls: 'Shotgun', ammo: '12g', mode: 'shell', magSize: 8, price: 380, tier: 2,
    modes: ['pump'], fireInterval: 0.85, shellTime: 0.55, reloadStart: 0.6, damage: 11, pellets: 8, range: 45,
    spreadHip: 0.008, spreadAim: 0.0, spreadMove: 0.006, bloom: 0.002, bloomMax: 0.008, moa: 0, pelletCone: 0.0175,
    recoilPitch: 0.03, recoilYaw: 0.006, adsRate: 12, drawTime: 0.5, moveMult: 0.93, noise: 1.3, holdForward: 0,
    allow: { optic: ['iron', 'reddot', 'holo'], muzzle: ['none', 'choke', 'supp'], barrel: ['std', 'short', 'long'], under: ['none', 'laser'], mag: ['std', 'ext'] }
  },
  dm308: {
    id: 'dm308', name: 'DM-308 LONGBOW', cls: 'Marksman rifle', ammo: '762', mode: 'mag', magSize: 10, price: 650, tier: 2,
    modes: ['semi'], fireInterval: 0.32, reloadT: 2.4, reloadE: 3.1, damage: 58, pellets: 1, range: 420,
    spreadHip: 0.008, spreadAim: 0.00035, spreadMove: 0.01, bloom: 0.0012, bloomMax: 0.006, moa: 1.2,
    recoilPitch: 0.017, recoilYaw: 0.004, adsRate: 10, drawTime: 0.6, moveMult: 0.9, noise: 1.4, holdForward: 0,
    allow: { optic: ['iron', 'reddot', 'acog', 'scope6'], muzzle: ['none', 'supp', 'comp', 'flash'], barrel: ['std', 'short', 'long'], under: ['none', 'vgrip', 'angled'], mag: ['std', 'ext', 'fast'] }
  },
  lm7: {
    id: 'lm7', name: 'LM-7 ANVIL', cls: 'Light machine gun', ammo: '556', mode: 'mag', magSize: 100, price: 800, tier: 3,
    modes: ['auto'], fireInterval: 0.075, reloadT: 5.0, reloadE: 5.8, damage: 20, pellets: 1, range: 260,
    spreadHip: 0.008, spreadAim: 0.00116, spreadMove: 0.008, bloom: 0.0007, bloomMax: 0.007, moa: 4,
    recoilPitch: 0.0062, recoilYaw: 0.004, adsRate: 8, drawTime: 0.8, moveMult: 0.82, noise: 1.2, holdForward: 0,
    allow: { optic: ['iron', 'reddot', 'holo', 'acog'], muzzle: ['none', 'comp', 'flash'], barrel: ['std'], under: ['none', 'vgrip'], mag: ['std'] }
  }
};
export const WEAPON_ORDER = ['p9', 'sm5', 'ar7', 'kr12', 'dm308', 'lm7'];

export const SLOTS = ['optic', 'muzzle', 'barrel', 'under', 'mag'];
export const SLOT_LABEL = { optic: 'Optic', muzzle: 'Muzzle', barrel: 'Barrel', under: 'Underbarrel', mag: 'Magazine' };

// mods multiply the stat of the same name. zoom is the magnification when aiming.
export const ATTACH = {
  iron: { slot: 'optic', name: 'Iron sights', price: 0, tier: 0, zoom: 1.25, desc: 'Standard sights. No bulk.' },
  reddot: { slot: 'optic', name: 'Red dot', price: 40, tier: 1, zoom: 1.3, mods: { adsRate: 1.05 }, desc: 'Fast, clear aiming point.' },
  holo: { slot: 'optic', name: 'Holo sight', price: 70, tier: 1, zoom: 1.4, mods: { spreadAim: 0.95 }, desc: 'Wide view, a little tighter aim.' },
  acog: { slot: 'optic', name: 'ACOG 3x', price: 120, tier: 2, zoom: 2.2, mods: { adsRate: 0.92 }, desc: '3x zoom for mid range.' },
  scope6: { slot: 'optic', name: 'Scope 6x', price: 220, tier: 3, zoom: 3.8, mods: { adsRate: 0.78, spreadAim: 0.8 }, desc: '6x zoom. Slow to aim, very tight.' },
  none: { slot: 'muzzle', name: 'No muzzle device', price: 0, tier: 0, desc: 'Bare barrel.' },
  supp: { slot: 'muzzle', name: 'Suppressor', price: 110, tier: 1, mods: { damage: 0.92, range: 0.95, recoilPitch: 0.88, flash: 0, noise: 0.25 }, len: 0.13, desc: 'Quiet, no flash. Less damage.' },
  comp: { slot: 'muzzle', name: 'Compensator', price: 60, tier: 1, mods: { recoilPitch: 0.75, recoilYaw: 1.15 }, len: 0.05, desc: 'Less muzzle climb.' },
  flash: { slot: 'muzzle', name: 'Flash hider', price: 45, tier: 1, mods: { flash: 0.35, recoilYaw: 0.9 }, len: 0.06, desc: 'Small flash, steadier sideways.' },
  choke: { slot: 'muzzle', name: 'Choke', price: 50, tier: 1, mods: { pelletSpread: 0.6 }, len: 0.04, desc: 'Tighter shot pattern.' },
  std: { slot: 'barrel', name: 'Standard barrel', price: 0, tier: 0, desc: 'Factory barrel.' },
  short: { slot: 'barrel', name: 'Short barrel', price: 50, tier: 1, mods: { adsRate: 1.15, range: 0.85, drawTime: 0.85, spreadHip: 0.9, damage: 0.97 }, lenAdd: -0.07, desc: 'Handier, shorter reach.' },
  long: { slot: 'barrel', name: 'Long barrel', price: 80, tier: 1, mods: { range: 1.25, damage: 1.04, spreadAim: 0.82, adsRate: 0.88, moveMult: 0.97 }, lenAdd: 0.08, desc: 'Reach and accuracy, slower to handle.' },
  vgrip: { slot: 'under', name: 'Vertical grip', price: 55, tier: 1, mods: { recoilPitch: 0.88, recoilYaw: 0.85, bloom: 0.9 }, desc: 'Steadier on full auto.' },
  angled: { slot: 'under', name: 'Angled grip', price: 55, tier: 1, mods: { adsRate: 1.12, reloadT: 0.95, reloadE: 0.95 }, desc: 'Quicker aiming and handling.' },
  laser: { slot: 'under', name: 'Laser sight', price: 65, tier: 1, mods: { spreadHip: 0.7 }, desc: 'Much better hip-fire.' },
  ext: { slot: 'mag', name: 'Extended mag', price: 60, tier: 1, mods: { magSize: 1.5, reloadT: 1.1, reloadE: 1.1 }, desc: '+50% rounds. Slower reload.' },
  fast: { slot: 'mag', name: 'Fast mag', price: 70, tier: 1, mods: { reloadT: 0.78, reloadE: 0.8 }, desc: 'Same rounds, quicker swap.' },
  drum: { slot: 'mag', name: 'Drum mag', price: 150, tier: 3, mods: { magSize: 2.5, reloadT: 1.35, reloadE: 1.35, adsRate: 0.92, moveMult: 0.97 }, desc: '2.5x rounds. Heavy and slow.' }
};
// the same id can mean different slots (std barrel vs std mag), so a lookup is always (slot, id)
export const ATTACH_BY_SLOT = (() => {
  const o = { optic: {}, muzzle: {}, barrel: {}, under: {}, mag: {} };
  for (const [id, a] of Object.entries(ATTACH)) o[a.slot][id] = { id, ...a };
  o.mag.std = { id: 'std', slot: 'mag', name: 'Standard mag', price: 0, tier: 0, desc: 'Factory magazine.' };
  o.under.none = { id: 'none', slot: 'under', name: 'No underbarrel', price: 0, tier: 0, desc: 'Nothing fitted.' };
  return o;
})();

export const attachFor = (slot, id) => (ATTACH_BY_SLOT[slot] && ATTACH_BY_SLOT[slot][id]) || null;
export const defaultAttach = () => ({ optic: 'iron', muzzle: 'none', barrel: 'std', under: 'none', mag: 'std' });

/** Final numbers of one gun with its attachments. */
export function statsFor(id, att) {
  const w = WEAPONS[id]; if (!w) return null;
  const at = { ...defaultAttach(), ...(att || {}) };
  const s = { ...w, flash: 1, pelletSpread: 1, zoom: 1.25, suppressed: false, len: 0, lenAdd: 0 };
  const mult = (k, v) => { s[k] = (s[k] == null ? 1 : s[k]) * v; };
  for (const slot of SLOTS) {
    const a = attachFor(slot, at[slot]); if (!a) continue;
    if (a.zoom) s.zoom = a.zoom;
    if (a.len) s.len = a.len;
    if (a.lenAdd) s.lenAdd = a.lenAdd;
    if (a.mods) for (const [k, v] of Object.entries(a.mods)) {
      if (k === 'flash') s.flash *= v;
      else if (k === 'noise') s.noise *= v;
      else if (k === 'pelletSpread') s.pelletSpread *= v;
      else mult(k, v);
    }
  }
  if (at.muzzle === 'supp') s.suppressed = true;
  s.magSize = Math.max(1, Math.round(w.magSize * (s.magSize / w.magSize)));
  if (s.mode === 'shell') { s.magSize = Math.round(w.magSize * (at.mag === 'ext' ? 1.5 : 1)); }
  s.adsFov = 65 / s.zoom;
  s.pelletCone = (w.pelletCone || 0) * s.pelletSpread;
  s.moaNow = s.spreadAim / 0.000291;   // the gun's own accuracy in MOA (1 MOA = 0.000291 rad)
  s.att = at;
  s.rpm = Math.round(60 / w.fireInterval);
  return s;
}

/** 0..100 bars for the shop screen */
export function statBars(id, att) {
  const s = statsFor(id, att); if (!s) return null;
  const clamp = (v) => Math.max(2, Math.min(100, Math.round(v)));
  const burst = s.damage * s.pellets;
  return {
    Damage: clamp((burst / 90) * 100 * (s.pellets > 1 ? 0.95 : 1)),
    'Fire rate': clamp((s.rpm / 900) * 100),
    Range: clamp((s.range / 420) * 100),
    Accuracy: clamp(s.pellets > 1 ? 100 - s.pelletCone * 3000 : 100 - s.moaNow * 8),
    Control: clamp(100 - s.recoilPitch * 4200),
    Mobility: clamp(s.moveMult * s.adsRate * 5.5),
    Magazine: clamp((s.magSize / 100) * 100 + 8)
  };
}

const KEY = 'oz_guns_v1';
const lsGet = () => { try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (_) { return null; } };
const lsSet = (v) => { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch (_) { /* private mode */ } };

/** What the hero owns and the rounds in each gun. Owns the ammo rules (chamber, tactical / empty reload, shell loading). */
export class Loadout {
  constructor({ persist = true } = {}) {
    this.persist = persist;
    this.owned = {}; this.attOwned = {}; this.reserve = {}; this.order = []; this.current = 'ar7';
    this.listeners = [];
    const saved = persist ? lsGet() : null;
    if (saved && saved.owned && saved.owned.ar7) {
      this.owned = saved.owned; this.attOwned = saved.attOwned || {}; this.reserve = saved.reserve || {};
      this.order = (saved.order || []).filter((i) => this.owned[i]); this.current = this.owned[saved.current] ? saved.current : 'ar7';
    } else {
      this.giveWeapon('ar7', { reserve: 120 });
    }
    for (const id of Object.keys(this.owned)) if (!this.order.includes(id)) this.order.push(id);
    for (const k of Object.keys(AMMO)) if (this.reserve[k] == null) this.reserve[k] = 0;
  }
  onChange(f) { this.listeners.push(f); }
  save() { if (this.persist) lsSet({ owned: this.owned, attOwned: this.attOwned, reserve: this.reserve, order: this.order, current: this.current }); for (const f of this.listeners) { try { f(); } catch (_) { /* ui only */ } } }

  has(id) { return !!this.owned[id]; }
  gun(id = this.current) { return this.owned[id]; }
  stats(id = this.current) { const g = this.owned[id]; return g ? statsFor(id, g.att) : null; }
  ownsAtt(slot, id) { const a = attachFor(slot, id); if (!a) return false; return a.price === 0 || !!this.attOwned[slot + ':' + id]; }

  giveWeapon(id, { reserve = null } = {}) {
    const w = WEAPONS[id]; if (!w || this.owned[id]) return false;
    const att = defaultAttach();
    this.owned[id] = { att, mag: w.magSize, chambered: 1, fireMode: w.modes[0] };
    if (!this.order.includes(id)) this.order.push(id);
    const give = reserve != null ? reserve : (w.mode === 'shell' ? 16 : w.magSize * 2);
    this.addReserve(w.ammo, give);
    this.save(); return true;
  }
  addReserve(type, n) { const cap = AMMO[type].cap; const before = this.reserve[type] || 0; this.reserve[type] = Math.min(cap, before + n); return this.reserve[type] - before; }
  reserveOf(id = this.current) { const w = WEAPONS[id]; return w ? this.reserve[w.ammo] || 0 : 0; }

  /** total rounds ready to fire (mag + chamber) */
  loaded(id = this.current) { const g = this.owned[id]; return g ? g.mag + g.chambered : 0; }

  /** set an attachment (the caller checked ownership / money). A new mag size tops the mag up only when it shrinks. */
  setAttach(id, slot, aid) {
    const g = this.owned[id]; if (!g) return false;
    if (!WEAPONS[id].allow[slot] || !WEAPONS[id].allow[slot].includes(aid)) return false;
    g.att[slot] = aid;
    const cap = statsFor(id, g.att).magSize;
    if (g.mag > cap) { this.reserve[WEAPONS[id].ammo] = Math.min(AMMO[WEAPONS[id].ammo].cap, (this.reserve[WEAPONS[id].ammo] || 0) + (g.mag - cap)); g.mag = cap; }
    this.save(); return true;
  }

  // ---------------- firing / reloading rules ----------------
  /** can a round be fired right now? ('pump' = shell weapon with an empty chamber and shells in the tube) */
  readiness(id = this.current) {
    const g = this.owned[id]; if (!g) return 'none';
    if (g.chambered) return 'ready';
    if (g.mag > 0) return 'rack';
    return 'empty';
  }
  /** a shot leaves the barrel; the next round feeds from the mag (shell guns need a pump first) */
  fireOne(id = this.current) {
    const g = this.owned[id], w = WEAPONS[id]; if (!g || !g.chambered) return false;
    g.chambered = 0;
    if (w.mode === 'mag' && g.mag > 0) { g.mag -= 1; g.chambered = 1; }
    return true;
  }
  /** pump / charging handle: moves one round from the mag / tube into the chamber */
  rack(id = this.current) { const g = this.owned[id]; if (!g || g.chambered || g.mag <= 0) return false; g.mag -= 1; g.chambered = 1; return true; }
  /** kind of reload that would start now, or null when it makes no sense */
  reloadKind(id = this.current) {
    const g = this.owned[id], w = WEAPONS[id]; if (!g) return null;
    const st = statsFor(id, g.att);
    if (w.mode === 'shell') return g.mag < st.magSize && this.reserveOf(id) > 0 ? 'shell' : null;
    if (g.mag >= st.magSize && g.chambered) return null;
    if (this.reserveOf(id) <= 0) return null;
    return g.chambered ? 'tactical' : 'empty';
  }
  reloadTime(id = this.current, kind) { const st = this.stats(id); return kind === 'empty' ? st.reloadE : st.reloadT; }
  /** the mag swap finished: the old mag's rounds go back to the loose pool, a full mag goes in; an empty gun then gets its charge */
  finishMagReload(id = this.current, kind) {
    const g = this.owned[id], w = WEAPONS[id], st = this.stats(id); if (!g) return;
    const type = w.ammo;
    this.reserve[type] = (this.reserve[type] || 0) + g.mag; g.mag = 0;
    const take = Math.min(st.magSize, this.reserve[type]); g.mag = take; this.reserve[type] -= take;
    if (kind === 'empty' && !g.chambered && g.mag > 0) { g.mag -= 1; g.chambered = 1; }
    this.save();
  }
  /** one shell goes into the tube */
  loadShell(id = this.current) {
    const g = this.owned[id], w = WEAPONS[id], st = this.stats(id); if (!g || g.mag >= st.magSize || (this.reserve[w.ammo] || 0) <= 0) return false;
    g.mag += 1; this.reserve[w.ammo] -= 1; return true;
  }
  refillAll() {
    for (const [id, g] of Object.entries(this.owned)) { const st = statsFor(id, g.att); g.mag = st.magSize; g.chambered = 1; const w = WEAPONS[id]; this.reserve[w.ammo] = Math.max(this.reserve[w.ammo] || 0, w.mode === 'shell' ? 24 : w.magSize * 3); }
    this.save();
  }
  cycleFireMode(id = this.current) {
    const g = this.owned[id], w = WEAPONS[id]; if (!g || w.modes.length < 2) return g ? g.fireMode : null;
    g.fireMode = w.modes[(w.modes.indexOf(g.fireMode) + 1) % w.modes.length]; this.save(); return g.fireMode;
  }
}

/** Damage at a distance: full up to 40% of the range, then a straight fall to 55% at the range limit. */
export function falloff(dist, range) {
  const r0 = range * 0.4; if (dist <= r0) return 1;
  return 1 - 0.45 * Math.min(1, (dist - r0) / (range - r0));
}
