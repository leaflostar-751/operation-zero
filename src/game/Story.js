// STORY LOOP (zombie antidote) + daily work for GOKU and APEX + the day counter.
//   zombie dies -> sample vial drops -> hero/partner walks over it -> sample
//   3 supply crates (Base / Catalyst / Stabilizer) stand at real houses -> hero walks over them -> ingredient
//   at the LAB (E): recipe 3 samples + 1 of each ingredient starts the synthesis; it only runs while APEX is at the lab
//   when it is done: 2 doses. E next to a zombie with a dose = cure: the zombie becomes a townsperson again.
// Everything is measured from the running game (nothing is faked): the daily task progress comes from real distances, kills and pickups.
import * as THREE from 'three';
import { phaseOf } from '../world/DayPhase.js';
import { makeTag } from '../ui/Tag3D.js';
import { hash } from './Roles.js';
import { Missions } from './Missions.js';

const K = 'oz_story_v1';
export const RECIPE = { samples: 3, base: 1, catalyst: 1, stabilizer: 1, hours: 3, doses: 2 };
export const ING = { base: { name: 'Antiviral Base', shop: 'Green Cross Dawakhana', types: ['shop_row', 'apartment'], color: 0x6ad0ff }, catalyst: { name: 'Catalyst Fluid', shop: 'Highway Petrol Store', types: ['farm_shed', 'grey_structure', 'shop_row'], color: 0xffc04a }, stabilizer: { name: 'Stabilizer Salt', shop: 'Model School Store', types: ['apartment', 'crest_modern', 'west_row'], color: 0xc08cff } };
const rnd = (seed) => { let s = seed >>> 0 || 1; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; };

const GOKU_POOL = [
  { id: 'patrol', title: 'Mohalle ka gasht', unit: 'm', min: 250, max: 600, kind: 'meters' },
  { id: 'inspect', title: 'Jagahon ko inspect karna', unit: 'jagah', min: 2, max: 3, kind: 'inspections' },
  { id: 'guard', title: 'Zombies par waar', unit: 'waar', min: 5, max: 12, kind: 'zhits' },
  { id: 'vials', title: 'Namoone (vials) jama karna', unit: 'vial', min: 1, max: 2, kind: 'vials' }
];
const APEX_POOL = [
  { id: 'research', title: 'Lab mein antidote par kaam', unit: 'ghanta', min: 1, max: 3, kind: 'synthHours' },
  { id: 'scan', title: 'Zombies ko scan karna', unit: 'scan', min: 2, max: 3, kind: 'scans' },
  { id: 'vials', title: 'Namoone (vials) jama karna', unit: 'vial', min: 1, max: 2, kind: 'vials' },
  { id: 'cure', title: 'Zombie ko theek karne mein madad', unit: 'ilaaj', min: 1, max: 1, kind: 'cures' }
];

export class Story {
  constructor(d) {
    Object.assign(this, d);   // scene, physics, hero, weather, zombies, townsfolk, goku, apex, wallet, items, getCity, ui
    this.s = { day: 1, samples: 0, base: 0, catalyst: 0, stabilizer: 0, doses: 0, cured: 0, synth: null, unlocks: [], totals: { samples: 0, ing: 0, synthStarted: 0, doses: 0, nightKills: 0, kills: 0, talks: 0, nights: 0 }, mission: 0, missionDone: [] };
    try { const v = JSON.parse(localStorage.getItem(K)); if (v && v.s && v.s.day) this.s = { ...this.s, ...v.s, totals: { ...this.s.totals, ...(v.s.totals || {}) } }; } catch (_) { /* fresh start */ }
    this.armory = null; this.lab = null; this.labGroup = null; this.labBeacon = null; this.tasks = { goku: [], apex: [] }; this.base = {}; this.lastHour = this.weather ? this.weather.hour : 10; this.crateDay = -1;
    this.partnerVials = { goku: 0, apex: 0 }; this.scans = 0; this.cures = 0; this.scanT = 0; this.gokuPatrolT = 0; this.heroIdleT = 0; this._hp = new THREE.Vector3(); this.prompt = ''; this.saveT = 0; this.userTasks = [];
    this.log = [];
    this.missions = new Missions(this);
    this.newTasks(true);
  }

  // ------------------------------------------------------------------ helpers
  say(who, text) { if (this.talk) this.talk.say(who, text); }
  scene2(lines) { if (this.talk) this.talk.scene(lines); }
  toast(text, kind = 'info') { this.ui && this.ui.toast && this.ui.toast(text, kind); this.log.push({ day: this.s.day, text }); if (this.log.length > 80) this.log.shift(); }
  save() { try { localStorage.setItem(K, JSON.stringify({ s: this.s })); } catch (_) { /* storage may be blocked */ } }
  city() { return this.getCity && this.getCity(); }
  have() { const s = this.s; return { samples: s.samples >= RECIPE.samples, base: s.base >= RECIPE.base, catalyst: s.catalyst >= RECIPE.catalyst, stabilizer: s.stabilizer >= RECIPE.stabilizer }; }
  canSynth() { const h = this.have(); return !this.s.synth && h.samples && h.base && h.catalyst && h.stabilizer; }
  dist2lab(p) { return this.lab ? Math.hypot(p.x - this.lab.x, p.z - this.lab.z) : 1e9; }

  // ------------------------------------------------------------------ lab (a small cabin near the spawn)
  placeLab() {
    const city = this.city(); if (this.lab || !city) return;
    const cx = this.spawn ? this.spawn.x : 0, cz = this.spawn ? this.spawn.z : 4;
    for (let r = 16; r <= 40; r += 4) for (let k = 0; k < 16; k++) {
      const a = (k / 16) * Math.PI * 2 + r * 0.3, x = cx + Math.sin(a) * r, z = cz + Math.cos(a) * r;
      if (city.hitsBuilding && city.hitsBuilding(x, z)) continue;
      if (city.canalClearance && city.canalClearance(x, z) < 8) continue;
      if (city.blockersNear && city.blockersNear(x, z, 7).length) continue;
      if (city.roadClearance && city.roadClearance(x, z) < 6) continue;
      this.buildLab(x, z, Math.atan2(cx - x, cz - z)); return;
    }
    this.buildLab(cx + 14, cz + 10, Math.PI);   // nothing better found: beside the spawn
  }
  buildLab(x, z, yaw) {
    const y = this.items.groundAt(x, z, this.hero.position.y);
    const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = yaw;
    const wall = new THREE.MeshStandardMaterial({ color: 0xdfe6ea, roughness: 0.8 }), roof = new THREE.MeshStandardMaterial({ color: 0x3b4a55, roughness: 0.7 }), glass = new THREE.MeshStandardMaterial({ color: 0x78d6ff, emissive: 0x2aa8e0, emissiveIntensity: 0.8, roughness: 0.2 });
    const box = (w, h, d, m, px, py, pz) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(px, py, pz); o.castShadow = true; o.receiveShadow = true; g.add(o); return o; };
    box(5.2, 2.6, 3.4, wall, 0, 1.3, 0); box(5.6, 0.25, 3.8, roof, 0, 2.72, 0);
    box(1.0, 2.0, 0.08, glass, 0, 1.05, 1.72); box(1.6, 0.9, 0.08, glass, -1.7, 1.5, 1.72); box(1.6, 0.9, 0.08, glass, 1.7, 1.5, 1.72);
    box(0.12, 2.2, 0.12, roof, 2.4, 3.8, -1.2); box(0.5, 0.5, 0.5, new THREE.MeshStandardMaterial({ color: 0xff5050, emissive: 0xff2020, emissiveIntensity: 1.6 }), 2.4, 5.0, -1.2);
    const tag = makeTag('ANTIDOTE LAB', { color: '#9ff5c8', border: '#55ff9a', width: 2.6, font: 30, maxLines: 1 }); tag.position.set(0, 4.2, 0); g.add(tag);
    this.scene.add(g); this.labGroup = g;
    const c = Math.cos(yaw), s = Math.sin(yaw);
    this.lab = { x, z, y, yaw, doorX: x + s * 2.6, doorZ: z + c * 2.6 };
    if (this.physics && this.physics.createFixedBox) this.physics.createFixedBox(x, y + 1.4, z, 2.8, 1.4, 1.8, new THREE.Euler(0, yaw, 0));
    this.labBeacon = this.items.add({ kind: 'beacon', x: x, z: z, beamH: 60, color: 0x55ff9a });   // no onPickup: only a marker
  }

  // ------------------------------------------------------------------ crates (the three ingredients) at real houses
  ensureCrates() {
    if (this.crateDay === this.s.day) return; const city = this.city(); if (!city || !city.homesNear || !this.lab) return;
    this.crateDay = this.s.day; const R = rnd(hash(this.s.day, 77)); const used = new Set();
    for (const key of ['base', 'catalyst', 'stabilizer']) {
      if (this.s[key] >= RECIPE[key]) continue;
      if (this.items.items.some((i) => i.kind === 'crate' && i.data === key)) continue;
      const homes = city.homesNear(this.lab.x, this.lab.z, 260).filter((h) => h.dist > 45 && h.route && h.route.length && !used.has(h.id));
      if (!homes.length) continue;
      const pref = homes.filter((h) => ING[key].types.includes(h.type)); const pool = pref.length > 3 ? pref : homes;
      const h = pool[Math.floor(R() * pool.length)]; used.add(h.id); const p = h.route[0];
      const it = this.items.add({ kind: 'crate', x: p.x, z: p.z, label: `${ING[key].name} (${ING[key].shop})`, color: ING[key].color, data: key, radius: 1.8, onPickup: (who) => { if (who !== 'hero') return true; this.gotIngredient(key); return false; } });
      it.home = { x: h.x, z: h.z, type: h.type };
    }
  }
  gotIngredient(key) {
    this.s[key] += 1; this.s.totals.ing += 1; this.toast(`${ING[key].name} mil gaya (${ING[key].shop})`, 'good'); this.save();
    this.scene2([['apex', `${ING[key].name} mil gaya. Ab ${this.missingText() || 'sab kuch lab le chalo'}.`], ['goku', 'Naqsha yaad rakh: lab ki taraf wapas.']]);
  }
  missingText() { const h = this.have(); const m = []; if (!h.samples) m.push(`${RECIPE.samples - this.s.samples} aur namoone`); for (const k of ['base', 'catalyst', 'stabilizer']) if (!h[k]) m.push(ING[k].name); return m.join(', '); }

  // ------------------------------------------------------------------ zombies: samples, cash
  onZombieDeath(z) {
    this.s.totals.kills++; const ph = this.weather ? phaseOf(this.weather.hour) : 'day'; if (ph === 'night') this.s.totals.nightKills++;
    this.wallet && this.wallet.add(8, 'zombie');
    const R = Math.random(); if (R < 0.6 && z && z.pos) this.items.add({ kind: 'vial', x: z.pos.x, z: z.pos.z, label: 'Namoona', ttl: 180, radius: 1.7, onPickup: (who) => { this.gotSample(who); return false; } });
  }
  gotSample(who) {
    if (who === 'goku' || who === 'apex') this.partnerVials[who]++;
    if (this.s.samples >= 12) return; this.s.samples++; this.s.totals.samples++; this.toast(`Namoona mila (${this.s.samples}/${RECIPE.samples}) – ${who === 'hero' ? 'tu ne' : who.toUpperCase() + ' ne'} uthaya`, 'good'); this.save();
  }

  // ------------------------------------------------------------------ interaction (E): lab, cure, talk. returns true when it used the press
  nearestZombie(r) { let b = null, bd = r; for (const z of this.zombies.zombies) { if (z.state === 'dead' || z.remove || !z.pos) continue; const d = Math.hypot(z.pos.x - this.hero.position.x, z.pos.z - this.hero.position.z); if (d < bd) { bd = d; b = z; } } return b; }
  nearestNpc(r) { let b = null, bd = r; if (!this.townsfolk) return null; for (const n of this.townsfolk.npcs) { if (n.inside) continue; const d = Math.hypot(n.pos.x - this.hero.position.x, n.pos.z - this.hero.position.z); if (d < bd) { bd = d; b = n; } } return b; }
  computePrompt() {
    const h = this.hero.position; this.prompt = '';
    if (this.lab && this.dist2lab(h) < 5) {
      if (this.s.synth) this.prompt = `LAB: antidote ban raha hai (${(RECIPE.hours - this.s.synth.left).toFixed(1)}/${RECIPE.hours} ghante) – APEX ko paas rakho`;
      else if (this.canSynth()) this.prompt = 'E: antidote banana shuru karo';
      else this.prompt = `LAB: abhi chahiye – ${this.missingText() || 'kuch nahi'}`;
    } else if (this.s.doses > 0 && this.nearestZombie(3.4)) this.prompt = `E: zombie ko antidote do (${this.s.doses} dose)`;
    else if (this.nearestNpc(2.6)) this.prompt = 'E: baat karo';
    if (!this.prompt && this.armory && this.armory.prompt) this.prompt = this.armory.prompt;
  }
  interact() {
    const IS = this.interactionSystem; if (IS && (IS.focusedItem || IS.heldObject)) return false;
    const h = this.hero.position;
    if (this.armory && this.armory.interact()) return true;   // the gun shop gets the press first when the hero stands at its counter
    if (this.lab && this.dist2lab(h) < 5) {
      if (this.canSynth()) { this.startSynth(); return true; }
      this.toast(this.s.synth ? 'Antidote ban raha hai…' : `Lab ko chahiye: ${this.missingText()}`, 'info'); return true;
    }
    const z = this.s.doses > 0 ? this.nearestZombie(3.4) : null; if (z) { this.cure(z); return true; }
    const n = this.nearestNpc(2.6); if (n) { this.talkTo(n); return true; }
    return false;
  }
  startSynth() {
    this.s.samples -= RECIPE.samples; this.s.base -= RECIPE.base; this.s.catalyst -= RECIPE.catalyst; this.s.stabilizer -= RECIPE.stabilizer;
    this.s.synth = { left: RECIPE.hours }; this.s.totals.synthStarted++; this.save(); this.toast('Antidote banana shuru. APEX ko lab ke paas rehna hoga.', 'good');
    this.scene2([['apex', 'Recipe daal di. Teen ghante lagenge. Main yahin rehti hoon.'], ['goku', 'Main lab ke aas-paas pehra deta hoon. Zombies aaye to maar dunga.']]);
  }
  cure(z) {
    this.s.doses--; this.s.cured++; this.cures++; this.save(); z.remove = true;
    const p = z.pos; this.wallet && this.wallet.add(60, 'cure');
    if (this.townsfolk && this.townsfolk.spawnCured) this.townsfolk.spawnCured(p.x, p.z);
    this.ringFx(p.x, p.z);
    this.toast(`Zombie theek ho gaya! (${this.s.cured} ilaaj, ${this.s.doses} dose bache)`, 'good');
    this.scene2([['apex', 'Ho gaya! Wapas insaan ban gaya. Mujhe yaqeen nahi aa raha.'], ['goku', 'Naapa hua: ilaaj kaam karta hai. Is jagah ko note kar liya.']]);
  }
  ringFx(x, z) {
    const m = new THREE.Mesh(new THREE.RingGeometry(0.4, 0.7, 32), new THREE.MeshBasicMaterial({ color: 0x55ff9a, transparent: true, opacity: 0.9, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false }));
    m.rotation.x = -Math.PI / 2; m.position.set(x, this.items.groundAt(x, z, this.hero.position.y) + 0.1, z); this.scene.add(m); (this.fx || (this.fx = [])).push({ m, t: 0 });
  }
  talkTo(n) {
    const lines = this.townsfolk.talk ? this.townsfolk.talk(n) : null; if (lines) this.toast(`${lines.role}: ${lines.text}`, 'info');
    this.s.totals.talks++; this.save();
  }

  // ------------------------------------------------------------------ day / daily tasks
  newTasks(first) {
    const R = rnd(hash(this.s.day, 4242)); const pick = (pool) => { const a = [...pool]; const out = []; for (let i = 0; i < 2 && a.length; i++) { const t = a.splice(Math.floor(R() * a.length), 1)[0]; out.push({ id: t.id, title: t.title, unit: t.unit, kind: t.kind, target: Math.round(t.min + R() * (t.max - t.min)), progress: 0, done: false }); } return out; };
    this.tasks = { goku: pick(GOKU_POOL), apex: pick(APEX_POOL) };
    this.base = { meters: this.goku ? this.goku.status().stats.metersWalked : 0, zhits: this.goku ? this.goku.status().stats.zombieHits : 0, inspections: this.talk ? this.talk.stats.inspections : 0, synthHours: 0, scans: this.scans, vials: { goku: this.partnerVials.goku, apex: this.partnerVials.apex }, cures: this.cures };
    this.synthToday = 0;
  }
  measure(who, t) {
    const b = this.base, gs = this.goku ? this.goku.status().stats : {};
    switch (t.kind) {
      case 'meters': return Math.max(0, (gs.metersWalked || 0) - b.meters);
      case 'zhits': return Math.max(0, (gs.zombieHits || 0) - b.zhits);
      case 'inspections': return Math.max(0, (this.talk ? this.talk.stats.inspections : 0) - b.inspections);
      case 'vials': return this.partnerVials[who] - b.vials[who];
      case 'synthHours': return this.synthToday;
      case 'scans': return this.scans - b.scans;
      case 'cures': return this.cures - b.cures;
      default: return 0;
    }
  }
  updateTasks() { for (const who of ['goku', 'apex']) for (const t of this.tasks[who]) { t.progress = Math.min(t.target, Math.round(this.measure(who, t) * 10) / 10); t.done = t.progress >= t.target; } }
  dayReport() {
    this.updateTasks(); const fmt = (who) => this.tasks[who].map((t) => `${t.title} ${Math.round(t.progress)}/${t.target} ${t.unit} ${t.done ? '✓' : '✗'}`).join('; ');
    const gd = this.tasks.goku.every((t) => t.done), ad = this.tasks.apex.every((t) => t.done);
    const lines = [['goku', `Din ${this.s.day} ki report. GOKU: ${fmt('goku')}.`], ['apex', `APEX: ${fmt('apex')}.`]];
    if (gd && !ad) lines.push(['goku', 'Mera kaam poora. APEX ka adhoora reh gaya.'], ['apex', 'Mera kaam lab ka hai, gasht nahi. Kal poora karungi.']);
    else if (!gd && ad) lines.push(['apex', 'Mera kaam poora. GOKU ne gasht adhoora chhoda.'], ['goku', 'Naapa tha: raste mein zombies aaye. Kal poora.']);
    else if (!gd && !ad) lines.push(['goku', 'Aaj dono ka kaam adhoora raha.'], ['apex', 'Kal subah se jaldi shuru karte hain.']);
    else lines.push(['apex', 'Dono ka kaam poora. Achha din raha.'], ['goku', 'Hum ne jo likha tha wo naapa bhi.']);
    this.scene2(lines); this.lastReport = { day: this.s.day, goku: gd, apex: ad, text: lines.map((l) => `${l[0].toUpperCase()}: ${l[1]}`) };
  }
  newDay() {
    this.dayReport(); if (this.hero && (this.hero.health ?? this.hero.hp ?? 1) > 0) this.s.totals.nights++;
    this.s.day++; this.newTasks(); this.crateDay = -1; this.save();
    if (this.townsfolk && this.townsfolk.rerollRoles) this.townsfolk.rerollRoles(this.s.day);
    this.toast(`Din ${this.s.day} shuru`, 'info');
  }

  // ------------------------------------------------------------------ partners: real behaviour that makes the tasks happen
  steerPartners(dt) {
    const hp = this.hero.position, z = this.nearestZombie(14);
    // APEX: goes to the lab while the antidote is cooking (and nothing is attacking)
    if (this.apex && this.apex.ready && this.apex.enabled) {
      const want = this.s.synth && this.lab && !z && this.apex.mode !== 'exercise' && this.apex.mode !== 'hunt' && !(this.busyPartner && this.busyPartner('apex'));
      if (want && this.dist2lab(this.apex.pos) > 6 && this.apex.mode !== 'goto') this.apex.command({ type: 'goto', x: this.lab.doorX, z: this.lab.doorZ });
      else if (!want && this.apex.mode === 'goto' && this._apexLab) this.apex.command({ type: 'follow' });
      this._apexLab = want;
      // scan a zombie for 3 s when close
      this.scanT += dt; const zs = this.nearestZombieTo(this.apex.pos, 14);
      if (zs && this.scanT > 22) { this.scanT = 0; this.scans++; const cls = zs.runner ? 'tez (runner)' : 'aam'; this.say('apex', `Scan: ${cls} zombie, ${Math.round(zs.hp ?? 0)} hp baqi. Namoona abhi tak kaam ka lagta hai.`); }
    }
    // GOKU: when the hero stands still he walks a short patrol nearby (that is what "gasht" measures)
    if (this.goku && this.goku.ready && this.goku.enabled) {
      const moving = this.hero.speed > 0.3 || (this.hero.velocity && Math.hypot(this.hero.velocity.x || 0, this.hero.velocity.z || 0) > 0.3);
      this.heroIdleT = moving || z ? 0 : this.heroIdleT + dt;
      const needs = this.tasks.goku.some((t) => !t.done && (t.kind === 'meters' || t.kind === 'inspections'));
      if (this.gokuPatrolT > 0) { this.gokuPatrolT -= dt; if (this.gokuPatrolT <= 0 || z || Math.hypot(this.goku.pos.x - (this._patrol?.x ?? 0), this.goku.pos.z - (this._patrol?.z ?? 0)) < 3) { this.gokuPatrolT = 0; this.goku.command({ type: 'follow' }); } }
      else if (needs && this.heroIdleT > 8 && this.goku.mode === 'follow' && !(this.busyPartner && this.busyPartner('goku'))) {
        const a = Math.random() * Math.PI * 2, d = 25 + Math.random() * 25, c = this.city(); const x = hp.x + Math.sin(a) * d, zz = hp.z + Math.cos(a) * d;
        if (!(c && c.hitsBuilding && c.hitsBuilding(x, zz))) { this._patrol = { x, z: zz }; this.gokuPatrolT = 40; this.goku.command({ type: 'goto', x, z: zz }); this.heroIdleT = 0; }
      }
    }
  }
  nearestZombieTo(p, r) { let b = null, bd = r; for (const z of this.zombies.zombies) { if (z.state === 'dead' || z.remove || !z.pos) continue; const d = Math.hypot(z.pos.x - p.x, z.pos.z - p.z); if (d < bd) { bd = d; b = z; } } return b; }

  // ------------------------------------------------------------------ per frame
  update(dt) {
    dt = Math.min(dt, 0.1); if (!this.weather) return;
    // day tick: forward over 06:00
    const h = this.weather.hour; if ((this.lastHour < 6 && h >= 6) || (this.lastHour > h + 12 && h >= 6)) this.newDay(); this.lastHour = h;
    if (!this.lab) this.placeLab();
    if (this.armory && this.lab) this.armory.update();
    this.ensureCrates();
    // synthesis: runs only while APEX (or disabled-APEX: the hero) stands at the lab
    if (this.s.synth && this.lab) {
      const at = this.apex && this.apex.enabled ? this.dist2lab(this.apex.pos) < 14 : this.dist2lab(this.hero.position) < 14;
      if (at) { const dh = dt * (this.weather.hoursPerSecond || 1 / 30); this.s.synth.left -= dh; this.synthToday += dh; if (this.s.synth.left <= 0) { this.s.synth = null; this.s.doses += RECIPE.doses; this.s.totals.doses += RECIPE.doses; this.save(); this.toast(`Antidote tayyar! ${RECIPE.doses} dose mile. Zombie ke paas E dabao.`, 'good'); this.scene2([['apex', `Tayyar! ${RECIPE.doses} dose. Pehle ek zombie par aazmao.`], ['goku', 'Main peeche se cover karta hoon.']]); } }
    }
    this.steerPartners(dt);
    const pickers = [{ who: 'hero', pos: this.hero.position }]; if (this.goku && this.goku.enabled && this.goku.ready) pickers.push({ who: 'goku', pos: this.goku.pos }); if (this.apex && this.apex.enabled && this.apex.ready) pickers.push({ who: 'apex', pos: this.apex.pos });
    this.items.update(dt, pickers);
    if (this.fx) for (let i = this.fx.length - 1; i >= 0; i--) { const f = this.fx[i]; f.t += dt; f.m.scale.setScalar(1 + f.t * 5); f.m.material.opacity = Math.max(0, 0.9 - f.t * 0.9); if (f.t > 1) { this.scene.remove(f.m); f.m.geometry.dispose(); f.m.material.dispose(); this.fx.splice(i, 1); } }
    this.updateTasks(); this.computePrompt(); this.missions.update(dt);
    this.saveT += dt; if (this.saveT > 10) { this.saveT = 0; this.save(); }
  }

  status() {
    const s = this.s; return { day: s.day, samples: s.samples, base: s.base, catalyst: s.catalyst, stabilizer: s.stabilizer, doses: s.doses, cured: s.cured, synth: s.synth && +s.synth.left.toFixed(2), lab: this.lab && { x: Math.round(this.lab.x), z: Math.round(this.lab.z) }, crates: this.items.items.filter((i) => i.kind === 'crate').length, vials: this.items.items.filter((i) => i.kind === 'vial').length, mission: this.missions.current() && this.missions.current().id, totals: { ...s.totals }, tasks: { goku: this.tasks.goku.map((t) => `${t.id} ${Math.round(t.progress)}/${t.target}`), apex: this.tasks.apex.map((t) => `${t.id} ${Math.round(t.progress)}/${t.target}`) } };
  }
}
