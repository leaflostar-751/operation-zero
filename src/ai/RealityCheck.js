// REALITY CHECK: compares what is running in the game with real-world numbers and returns findings in ONE report format.
//
// Every finding has: key (dedupe), area, severity (high|medium|low), title, where {x,z}, measured, expected, diff, fix.
// "measured" is read live from the game (bounding boxes, tuned constants, positions); "expected" is a real-world range.
// HONEST: only things the game can really measure are checked here. A real-world range is a plausible range, not a law:
// a finding says "outside the range", the owner decides if it is on purpose (a game is allowed to be faster than reality).
import * as THREE from 'three';

const KMH = 3.6;
const MOA_PER_RAD = 3437.75;

// real-world plausible ranges (metres, km/h, seconds ...). Sources: manufacturer spec sheets of typical models of each class.
export const REAL = {
  human: { h: [1.5, 1.95] },
  vehicle: {   // class -> length, width, height (m), top speed (km/h), tyre radius (m)
    hatch: { L: [3.3, 4.4], W: [1.45, 1.82], H: [1.4, 1.6], top: [140, 210], R: [0.27, 0.34] },   // includes small city cars (Alto/Mehran class: 3.4 m x 1.5 m)
    sedan: { L: [4.4, 5.0], W: [1.75, 1.95], H: [1.35, 1.6], top: [160, 250], R: [0.3, 0.36] },
    suv: { L: [4.3, 5.1], W: [1.8, 2.05], H: [1.6, 1.95], top: [150, 230], R: [0.34, 0.42] },
    pickup: { L: [5.0, 5.9], W: [1.8, 2.1], H: [1.7, 2.0], top: [140, 200], R: [0.35, 0.43] },
    van: { L: [4.8, 6.0], W: [1.8, 2.1], H: [1.9, 2.6], top: [130, 170], R: [0.3, 0.37] },
    bike70: { L: [1.8, 2.1], W: [0.6, 0.85], H: [0.95, 1.2], top: [60, 95], R: [0.26, 0.33] },
    superbike: { L: [1.95, 2.2], W: [0.65, 0.85], H: [1.0, 1.3], top: [240, 320], R: [0.29, 0.34] },
    coupe: { L: [4.2, 4.9], W: [1.7, 1.95], H: [1.2, 1.4], top: [180, 300], R: [0.3, 0.37] },
    muscle: { L: [4.6, 5.2], W: [1.85, 2.0], H: [1.3, 1.5], top: [190, 290], R: [0.32, 0.39] },
    hyper: { L: [4.3, 4.9], W: [1.9, 2.1], H: [1.05, 1.25], top: [300, 420], R: [0.32, 0.38] }
  },
  // game vehicle id -> real-world class it is meant to be
  vclass: { hatch: 'hatch', sedan: 'sedan', suv: 'suv', pickup: 'pickup', van: 'van', bike70: 'bike70', 'sprint-r': 'superbike', 'apex-gt': 'coupe', stallion: 'muscle', ranger: 'suv', vortex: 'hyper' },
  gun: {   // class -> magazine, tactical reload (s), empty reload (s), group size at aimed fire (MOA)
    Pistol: { mag: [7, 20], reloadT: [1.1, 2.4], reloadE: [1.5, 3.0], moa: [2, 8] },
    SMG: { mag: [20, 50], reloadT: [1.4, 2.6], reloadE: [1.8, 3.2], moa: [2, 8] },
    Carbine: { mag: [20, 40], reloadT: [1.6, 2.8], reloadE: [2.0, 3.5], moa: [1.5, 5] },
    Rifle: { mag: [20, 40], reloadT: [1.8, 3.0], reloadE: [2.2, 3.6], moa: [1, 4] },
    Shotgun: { mag: [4, 10], reloadT: [0.4, 1.0], reloadE: [0.4, 1.0], moa: [0, 0] },
    Marksman: { mag: [5, 20], reloadT: [2.0, 3.5], reloadE: [2.4, 4.0], moa: [0.5, 2.5] },
    LMG: { mag: [100, 250], reloadT: [4.5, 8.5], reloadE: [5.0, 9.5], moa: [2, 6] }
  },
  walk: [1.0, 1.7],        // m/s, a person walking
  jog: [2.2, 4.5],         // a running zombie / jogger
  sprint: [5.5, 9.5],      // a fast runner
  dayMinutes: [12, 90]     // sensible length of one full day in a game
};

// a small tolerance on top of each real range, so a car that is 5 cm shorter than the shortest real one is not a "bug"
const TOL = { human: 0.02, dim: 0.05, tyre: 0.08, speed: 0.1, gun: 0.08 };
const inR = (v, r, tol = 0) => v >= r[0] * (1 - tol) && v <= r[1] * (1 + tol);
const rng = (r, u = '') => `${r[0]}–${r[1]}${u}`;
const f1 = (v) => (Math.round(v * 10) / 10);
const f2 = (v) => (Math.round(v * 100) / 100);

function finding(o) {
  return Object.assign({ severity: 'medium', where: null, fix: '', area: 'general' }, o);
}

/** run the checks. app = window.__opzero. returns findings[] (empty = everything inside the real ranges) */
export function audit(app, opts = {}) {
  const out = []; let n = 0; const hero = app.hero; const hp = hero && hero.position ? { x: +hero.position.x.toFixed(0), z: +hero.position.z.toFixed(0) } : { x: 0, z: 0 };
  const box = new THREE.Box3();
  const part = new THREE.Box3();
  // height of the visible meshes of a person (sprites such as speech bubbles and hidden parts do not count)
  const heightOf = (obj) => {
    if (!obj) return null; obj.updateMatrixWorld(true); box.makeEmpty();
    obj.traverse((o) => {
      if (!o.isMesh || o.isSprite || !o.geometry || !o.geometry.attributes.position) return;
      for (let q = o; q; q = q.parent) { if (!q.visible) return; if (q === obj) break; }
      part.setFromObject(o, true); if (!part.isEmpty()) box.union(part);
    });
    if (box.isEmpty()) return null; const h = box.max.y - box.min.y; return Number.isFinite(h) && h > 0.2 && h < 6 ? h : null;
  };

  // ---------------- people: height vs a real adult
  const people = [];
  const onFoot = !app.vehicles || app.vehicles.mode === 'foot';
  if (hero && hero.rootGroup && onFoot && !hero.isCrouching) people.push(['Hero', hero.rootGroup, hp]);
  if (app.goku && app.goku.group && app.goku.ready) people.push(['GOKU', app.goku.group, { x: +app.goku.pos.x.toFixed(0), z: +app.goku.pos.z.toFixed(0) }]);
  if (app.apex && app.apex.group && app.apex.ready) people.push(['APEX', app.apex.group, { x: +app.apex.pos.x.toFixed(0), z: +app.apex.pos.z.toFixed(0) }]);
  const nv = app.townsfolk && app.townsfolk.npcs ? app.townsfolk.npcs.find((n) => n.group && n.group.visible) : null;
  if (nv) people.push(['Townsperson', nv.group, { x: +nv.pos.x.toFixed(0), z: +nv.pos.z.toFixed(0) }]);
  const zv = app.zombies && app.zombies.zombies ? app.zombies.zombies.find((z) => z.root && z.state !== 'dead' && !z.remove && z.root.visible) : null;
  if (zv) people.push(['Zombie', zv.root, { x: +zv.pos.x.toFixed(0), z: +zv.pos.z.toFixed(0) }]);
  for (const [name, g, where] of people) {
    const h = heightOf(g); if (h == null) continue; n++;
    const rg = name === 'Zombie' ? [1.3, 1.95] : REAL.human.h;
    if (!inR(h, rg, TOL.human)) out.push(finding({ key: 'height:' + name, area: 'character', severity: 'medium', title: `${name} ka qad asli insaan jaisa nahi`, where, measured: `${f2(h)} m`, expected: `${rng(rg, ' m')} (balig insaan)`, diff: h < rg[0] ? `${f2(rg[0] - h)} m chhota` : `${f2(h - rg[1])} m lamba`, fix: 'model ka scale ya HERO_HEIGHT theek karna' }));
  }

  // ---------------- vehicles: size, tyre and top speed vs the real class
  const vs = (app.vehicles && app.vehicles.vehicles) || []; const seen = new Set();
  for (const v of vs) {
    if (seen.has(v.type)) continue; seen.add(v.type);
    const cls = REAL.vclass[v.type]; const R = cls && REAL.vehicle[cls]; const d = v.model && v.model.dims; if (!R || !d) continue;
    const name = (v.info && v.info.name) || v.type; const where = { x: +v.pos.x.toFixed(0), z: +v.pos.z.toFixed(0) };
    const dim = [['lambai', d.length, R.L, 'L'], ['chaudai', d.width, R.W, 'W'], ['unchai', d.height, R.H, 'H']];
    for (const [nm, val, rg] of dim) {
      if (Number.isFinite(val)) n++;
      if (!Number.isFinite(val) || inR(val, rg, TOL.dim)) continue;
      out.push(finding({ key: `vdim:${v.type}:${nm}`, area: 'vehicle', severity: 'medium', title: `${name} ki ${nm} asli ${cls} se alag`, where, measured: `${f2(val)} m`, expected: `${rng(rg, ' m')}`, diff: val < rg[0] ? `${f2(rg[0] - val)} m kam` : `${f2(val - rg[1])} m zyada`, fix: 'gaadi ke model ya CarRig ke dims badalna' }));
    }
    if (Number.isFinite(d.wheelRadius)) n++;
    if (Number.isFinite(d.wheelRadius) && !inR(d.wheelRadius, R.R, TOL.tyre)) out.push(finding({ key: `vtyre:${v.type}`, area: 'vehicle', severity: 'low', title: `${name} ka tyre asli ${cls} jaisa nahi`, where, measured: `radius ${f2(d.wheelRadius)} m`, expected: `radius ${rng(R.R, ' m')}`, diff: d.wheelRadius < R.R[0] ? 'chhota' : 'bada', fix: 'pahiye ka radius theek karna' }));
    const vmax = v.tune ? v.tune.vmax : (v.rig && v.rig.vmax);
    if (Number.isFinite(vmax)) { n++; const kmh = vmax * KMH; if (!inR(kmh, R.top, TOL.speed)) out.push(finding({ key: `vspeed:${v.type}`, area: 'vehicle', severity: 'low', title: `${name} ki top speed asli ${cls} se alag`, where, measured: `${Math.round(kmh)} km/h`, expected: `${rng(R.top, ' km/h')}`, diff: kmh < R.top[0] ? `${Math.round(R.top[0] - kmh)} km/h kam` : `${Math.round(kmh - R.top[1])} km/h zyada`, fix: 'game ke liye jaan-boojh kar ho sakta hai; warna vmax badalna' })); }
  }

  // ---------------- guns: magazine, reload, accuracy vs the real class
  const W = window.__OZ_GUN_DATA;
  if (W) for (const g of Object.values(W)) {
    const R = REAL.gun[g.cls]; if (!R) continue;
    const chk = (nm, val, rg, u, fix) => { if (Number.isFinite(val)) n++; if (!Number.isFinite(val) || (rg[1] === 0 && val === 0) || inR(val, rg, TOL.gun)) return; out.push(finding({ key: `gun:${g.id}:${nm}`, area: 'weapon', severity: 'low', title: `${g.name}: ${nm} asli ${g.cls} jaisa nahi`, measured: `${f2(val)}${u}`, expected: `${rng(rg, u)}`, diff: val < rg[0] ? 'kam' : 'zyada', fix })); };
    chk('magazine', g.magSize, R.mag, ' goli', 'magSize badalna');
    if (g.reloadT != null) { chk('reload (tactical)', g.reloadT, R.reloadT, ' s', 'reloadT badalna'); chk('reload (khali)', g.reloadE, R.reloadE, ' s', 'reloadE badalna'); }
    if (g.spreadAim > 0) chk('nishane ka failao', g.spreadAim * MOA_PER_RAD, R.moa, ' MOA', 'spreadAim badalna');
  }

  // ---------------- speeds of people (live, only when the thing is really moving)
  if (app.townsfolk && app.townsfolk.npcs) {
    const mv = app.townsfolk.npcs.filter((q) => q.speed > 0.3 && !q.inside); const top = mv.reduce((m, q) => Math.max(m, q.speed), 0); n++;
    if (mv.length && top > REAL.sprint[1]) out.push(finding({ key: 'npc:speed', area: 'npc', severity: 'medium', title: 'Koi banda insaan ki hadd se tez chal raha hai', measured: `${f2(top)} m/s`, expected: `chalna ${rng(REAL.walk, ' m/s')}, daudna tak ${REAL.sprint[1]} m/s`, diff: `${f2(top - REAL.sprint[1])} m/s zyada`, fix: 'townsfolk speed clamp' }));
  }
  if (app.zombies && app.zombies.zombies) {
    const live = app.zombies.zombies.filter((z) => z.state !== 'dead' && !z.remove && z.speedMul); n += live.length ? 1 : 0;
    const slow = live.filter((z) => 1.15 * z.speedMul < 0.5).length, fast = live.filter((z) => 1.15 * z.speedMul > REAL.sprint[1]).length;
    if (fast) out.push(finding({ key: 'zombie:fast', area: 'zombie', severity: 'medium', title: 'Zombie insaan ki daud se tez hai', measured: `${fast} zombie > ${REAL.sprint[1]} m/s`, expected: `${rng(REAL.jog, ' m/s')} tak`, diff: 'tez', fix: 'speedMul ghatana' }));
    if (slow) out.push(finding({ key: 'zombie:slow', area: 'zombie', severity: 'low', title: 'Zombie bohot dheere', measured: `${slow} zombie < 0.5 m/s`, expected: `chalna ${rng(REAL.walk, ' m/s')}`, diff: 'dheere', fix: 'speedMul badhana' }));
  }

  // ---------------- day length
  if (app.weather && app.weather.hoursPerSecond) {
    const min = 24 / app.weather.hoursPerSecond / 60; n++;
    if (!inR(min, REAL.dayMinutes)) out.push(finding({ key: 'day:len', area: 'world', severity: 'low', title: 'Din ki lambai ajeeb hai', measured: `${f1(min)} real minute`, expected: `${rng(REAL.dayMinutes, ' minute')}`, diff: min < REAL.dayMinutes[0] ? 'bohot chhota' : 'bohot lamba', fix: 'hoursPerSecond badalna' }));
  }

  // ---------------- things that must not be where they are
  const city = app.getCity ? app.getCity() : (app.world && app.world.city) || null;
  if (city && city.hitsBuilding) {
    const stuckIn = []; n++;
    for (const q of (app.townsfolk && app.townsfolk.npcs) || []) if (!q.inside && q.group && q.group.visible && city.hitsBuilding(q.pos.x, q.pos.z)) stuckIn.push(q);
    if (stuckIn.length) out.push(finding({ key: 'npc:inwall', area: 'npc', severity: 'high', title: 'Log deewar ke andar khade hain', where: { x: +stuckIn[0].pos.x.toFixed(0), z: +stuckIn[0].pos.z.toFixed(0) }, measured: `${stuckIn.length} banda`, expected: '0', diff: `${stuckIn.length}`, fix: 'unko darwaze ke bahar rakhna, raasta dobara banana' }));
  }
  const wi = app.story && app.story.items && app.story.items.items;
  if (wi && app.story.items.groundAt) {
    n++;
    for (const it of wi) {
      if (it.kind === 'beacon' || !it.group) continue;
      const gy = app.story.items.groundAt(it.x, it.z, hero ? hero.position.y : 0), dy = it.group.position.y - gy;
      if (Number.isFinite(gy) && Math.abs(dy) > 1.2) { out.push(finding({ key: 'item:float:' + it.kind + ':' + Math.round(it.x) + ':' + Math.round(it.z), area: 'world', severity: 'medium', title: `${it.kind} hawa mein ya zameen ke andar`, where: { x: +it.x.toFixed(0), z: +it.z.toFixed(0) }, measured: `${f2(dy)} m zameen se`, expected: '< 1.2 m', diff: 'floating', fix: 'item ko zameen par rakhna' })); break; }
    }
  }
  // overlapping houses near the hero (uses the same measure the partner already uses)
  if (opts.talk && opts.talk.inspect) {
    const f = opts.talk.inspectAll ? opts.talk.inspectAll() : null; n++;
    if (f) for (const q of f) out.push(finding({ key: q.key, area: 'world', severity: q.text.includes('ghuse') ? 'high' : 'medium', title: q.text.replace(/\.$/, ''), where: { x: Math.round(q.x), z: Math.round(q.z) }, measured: q.detail, expected: 'ghar aapas mein na takrayen', diff: '', fix: 'ghar ki jagah ya naap badalna' }));
  }

  // ---------------- speed of the machine itself
  if (Number.isFinite(opts.fps) && opts.fps > 0) n++;
  if (Number.isFinite(opts.fps) && opts.fps > 0 && opts.fps < 24) out.push(finding({ key: 'perf:fps', area: 'performance', severity: opts.fps < 12 ? 'high' : 'medium', title: 'Game kam FPS par chal rahi hai', measured: `${Math.round(opts.fps)} FPS`, expected: '≥ 30 FPS', diff: `${Math.round(30 - opts.fps)} kam`, fix: 'kam log/zombie, kam shadow, ya halka model' }));

  const rank = { high: 0, medium: 1, low: 2 }; out.sort((a, b) => rank[a.severity] - rank[b.severity]);
  out.checked = n;
  return out;
}

/** one finding as text for the chat (one short block, same shape every time) */
export function formatFinding(f, id) {
  const where = f.where ? ` @ ${f.where.x}, ${f.where.z}` : '';
  return `BUG${id ? ' #' + id : ''} [${f.severity.toUpperCase()}] ${f.area}${where}\n${f.title}\nNaapa: ${f.measured}\nAsli duniya: ${f.expected}${f.diff ? `\nFarq: ${f.diff}` : ''}${f.fix ? `\nKaise theek: ${f.fix}` : ''}`;
}

/** one vehicle against its real class, as one line of text (for "dikhao") */
export function vehicleCompare(v) {
  const cls = REAL.vclass[v.type], R = cls && REAL.vehicle[cls], d = v.model && v.model.dims; if (!R || !d) return '';
  const ok = (val, rg, tol = TOL.dim) => (inR(val, rg, tol) ? '✓' : '✗');
  const vmax = v.tune ? v.tune.vmax * KMH : null;
  return `${(v.info && v.info.name) || v.type}: lambai ${f2(d.length)} m ${ok(d.length, R.L)} (asli ${cls} ${rng(R.L)}), chaudai ${f2(d.width)} m ${ok(d.width, R.W)} (${rng(R.W)}), unchai ${f2(d.height)} m ${ok(d.height, R.H)} (${rng(R.H)})${vmax ? `, top speed ${Math.round(vmax)} km/h ${ok(vmax, R.top, TOL.speed)} (${rng(R.top)})` : ''}.`;
}

/** a person (any root group) against a real adult, as one line */
export function personCompare(name, group) {
  if (!group) return '';
  group.updateMatrixWorld(true); const b = new THREE.Box3(), p = new THREE.Box3();
  group.traverse((o) => {
    if (!o.isMesh || o.isSprite || !o.geometry || !o.geometry.attributes.position) return;
    for (let q = o; q; q = q.parent) { if (!q.visible) return; if (q === group) break; }
    p.setFromObject(o, true); if (!p.isEmpty()) b.union(p);
  });
  if (b.isEmpty()) return '';
  const h = b.max.y - b.min.y; if (!(h > 0.2 && h < 6)) return '';
  return `${name}: qad ${f2(h)} m ${inR(h, REAL.human.h, TOL.human) ? '✓' : '✗'} (asli balig ${rng(REAL.human.h)} m).`;
}
