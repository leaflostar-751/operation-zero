// PARTNER TASKS: what GOKU and APEX REALLY DO when the player types an order in the chat.
//   "10 pushups karo" / "pullups laga"      -> Workout (real poses, rep count, slow muscle growth)
//   "zombies mar do"                         -> GokuPartner hunt mode
//   "ye ghar bomb se uda do" / "redesign"    -> Demolition (walk to the house, plant the bomb, blast / pull down and rebuild)
//   "ruk jao" / "kya kar rahe ho" / "muscles kitne bane"
// Orders are queued per person and run one after another ("pehle zombies mar do phir 10 pushups").
// Every answer comes from the real game state (distances, zombie counts, time of day, rep counts); events (set done, zombie came,
// fuse lit, house rebuilt ...) are reported back into the chat when they happen. Not a live AI: the sentence is read by keyword rules (TaskParse.js).
import { parseTasks, resolveWho } from './TaskParse.js';
import { EXERCISES } from '../characters/Exercise.js';
import { phaseOf } from '../world/DayPhase.js';

const pick = (a) => a[Math.floor(Math.random() * a.length)];
const NAME = { goku: 'GOKU', apex: 'APEX', hero: 'Aap' };
const MUSCLE = { chest: 'seena', arms: 'bazu', shoulders: 'kandhe', back: 'peeth', legs: 'taangein', core: 'pet' };
const BLAST = 22;           // metres: the hero is hurt inside this (see Demolition.explode)
const COMPASS = ['uttar', 'uttar-purab', 'purab', 'dakkhin-purab', 'dakkhin', 'dakkhin-pachhim', 'pachhim', 'uttar-pachhim'];
const hhmm = (h) => `${String(Math.floor(h)).padStart(2, '0')}:${String(Math.floor((h % 1) * 60)).padStart(2, '0')}`;

export class PartnerTasks {
  constructor(d) {
    Object.assign(this, d);   // talk, goku, apex, hero, zombies, workout, demolition, getCity, cameraController, weather, vehicles
    this.q = { goku: [], apex: [], hero: [] };      // waiting orders per person
    this.cool = { goku: 0, apex: 0, hero: 0 };      // short pause between two orders
    this.cur = { goku: null, apex: null, hero: null };
    this.page = 'goku'; this.stats = { orders: 0, done: 0, interrupted: 0, bombs: 0, redesigns: 0, hunts: 0 };
  }

  /** connect to the systems that report back; call once after everything is built */
  attach() {
    if (this.workout) this.workout.onEvent = (ev) => this.onWorkout(ev);
    if (this.demolition) this.demolition.onEvent = (ev) => this.onDemolition(ev);
    for (const w of ['goku', 'apex']) { const p = this[w]; if (p) { p.onHuntEnd = (pp, kills, why) => this.onHuntEnd(pp, kills, why); } }
    return this;
  }

  // ------------------------------------------------------------------ small helpers (real state)
  P(w) { return w === 'hero' ? null : this[w]; }
  g(w, m, f) { return this.speaker(w) === 'apex' ? f : m; }   // GOKU speaks as a man, APEX as a woman
  speaker(w) { return w === 'hero' ? this.page : w; }
  other(w) { return w === 'goku' ? 'apex' : 'goku'; }
  say(w, text) { if (this.talk) this.talk.say(this.speaker(w), text); }
  alive() { return ((this.zombies && this.zombies.zombies) || []).filter((z) => z.pos && z.state !== 'dead' && !z.remove); }
  zombiesNear(r, from) { const o = from || this.hero.position; let n = 0, best = 1e9; for (const z of this.alive()) { const d = Math.hypot(z.pos.x - o.x, z.pos.z - o.z); if (d <= r) n++; if (d < best) best = d; } return { n, nearest: best === 1e9 ? null : Math.round(best) }; }
  night() { return this.weather ? phaseOf(this.weather.hour) === 'night' : false; }
  busy(w) {
    if (w === 'hero') return !!(this.workout && this.workout.active('hero'));
    const p = this.P(w); if (!p) return false;
    return p.mode === 'exercise' || p.mode === 'hunt' || !!(this.workout && this.workout.active(w)) || !!(this.demolition && this.demolition.jobOf(w));
  }
  /** Story.js asks this so it does not send a partner somewhere else in the middle of an order */
  busyPartner(w) { return this.busy(w) || this.q[w].length > 0 || this.cool[w] > 0; }
  anyBusy() { return ['goku', 'apex', 'hero'].some((w) => this.busy(w) || this.q[w].length); }
  rel(h) {
    const o = this.hero.position, dx = h.x - o.x, dz = h.z - o.z, d = Math.round(Math.hypot(dx, dz));
    const yaw = this.cameraController ? this.cameraController.yaw : 0, fx = -Math.sin(yaw), fz = -Math.cos(yaw);
    const cos = (dx * fx + dz * fz) / (Math.hypot(dx, dz) || 1);
    const side = cos > 0.82 ? 'samne' : COMPASS[Math.round(((Math.atan2(dx, -dz) * 180 / Math.PI + 360) % 360) / 45) % 8];
    return `${d} m ${side}`;
  }
  houseName(h) { return `${this.rel(h)} wala ${h.floors} manzila ${String(h.type || 'ghar').replace(/_/g, ' ')}`; }
  planText(items) {
    const parts = []; let ex = [];
    const flush = () => { if (ex.length) { parts.push(ex.map((e) => `${e.reps} ${e.kind}`).join(' + ')); ex = []; } };
    for (const it of items) {
      if (it.type === 'exercise') ex.push(it);
      else { flush(); parts.push(it.type === 'hunt' ? `zombies ko dhoondh kar marna (${it.radius} m tak)` : `${this.houseName(it.house)} ko ${it.act === 'bomb' ? 'bomb se udana' : 'tod kar naya banana'}`); }
    }
    flush(); return parts.join(', phir ');
  }
  fitText(w, kind) {
    const f = this.workout && this.workout.fit[w]; if (!f) return '';
    const grp = Object.keys(EXERCISES[kind].work).filter((g) => EXERCISES[kind].work[g] >= 0.5);
    const total = Object.values(f.reps || {}).reduce((a, b) => a + b, 0);
    return `${grp.map((g) => `${MUSCLE[g]} +${(f.gain(g) * 100).toFixed(2)}%`).join(', ')} (kul ${Math.round(total)} rep)`;
  }

  // ------------------------------------------------------------------ the sentence
  /** returns true when the sentence was an order / question about orders and has been answered */
  handle(t, page, say, bug) {
    this.page = page;
    const p = parseTasks(t);
    if (p.stop && (this.anyBusy() || p.hasNoun || /\b(sab|sabhi|kaam|task)\b/.test(t))) { this.doStop(p, page, say, /\b(sab|sabhi|dono|donon|kaam|task)\b/.test(t)); return true; }
    if (p.ask) { this.doAsk(p, page, say); return true; }
    if (!p.steps.length) return false;
    if (!((p.imperative || !p.questionish) && !(bug && !p.imperative))) return false;   // a remark or a question, not an order
    this.doSteps(p, page, say); return true;
  }

  pickHouses(n) {
    const city = this.getCity && this.getCity();
    if (!city || !city.homesNear) return { list: [], why: 'Is map (v1) mein ghar todna / badalna bana hi nahi; naya map (v2) chahiye.' };
    const h = this.hero.position, yaw = this.cameraController ? this.cameraController.yaw : 0, fx = -Math.sin(yaw), fz = -Math.cos(yaw);
    const ax = h.x + fx * 12, az = h.z + fz * 12;
    const list = city.homesNear(ax, az, 60).filter((x) => !(this.demolition && this.demolition.busy(x.id)));
    for (const x of list) { const dx = x.x - h.x, dz = x.z - h.z, d = Math.hypot(dx, dz) || 1; x.score = Math.hypot(x.x - ax, x.z - az) + ((dx * fx + dz * fz) / d < 0 ? 30 : 0); }
    list.sort((a, b) => a.score - b.score);
    return { list: list.slice(0, n), why: list.length ? '' : 'Paas (60 m tak) koi ghar nahi mila.' };
  }

  doSteps(p, page, say) {
    const who = resolveWho(p, page), plan = { goku: [], apex: [], hero: [] }, notes = [];
    const houseSteps = p.steps.filter((s) => s.type === 'house'), picked = houseSteps.length ? this.pickHouses(houseSteps.length) : { list: [] };
    let hi = 0;
    for (const s of p.steps) {
      if (s.type === 'exercise') { for (const w of who) plan[w].push({ ...s }); }
      else if (s.type === 'hunt') {
        const ps = who.filter((w) => w !== 'hero'); const targets = ps.length ? ps : [page];
        for (const w of targets) plan[w].push({ ...s });
      } else if (s.type === 'house') {
        const h = picked.list[hi++];
        const w = p.who.named.length === 1 ? p.who.named[0] : p.who.both ? (s.act === 'bomb' ? 'goku' : 'apex') : page;
        if (!h) { notes.push({ w, text: picked.why || 'Aur ghar nahi mila.' }); continue; }
        plan[w].push({ ...s, house: h });
      }
    }
    this.stats.orders++;
    const used = ['goku', 'apex', 'hero'].filter((w) => plan[w].length);
    for (const n of notes) say(n.w === 'hero' ? page : n.w, n.text);
    if (p.capped) say(page, 'Itne lambe set mein halat kharab hoti hai; ek exercise ke 60 rep tak hi karta hoon.');
    if (!used.length) return;
    for (const w of used) {
      this.q[w].push(...plan[w]);
      const speaker = this.speaker(w), items = plan[w], lines = [];
      const exs = items.filter((i) => i.type === 'exercise'), eta = Math.round(exs.reduce((a, e) => a + e.reps * EXERCISES[e.kind].period, 0));
      lines.push(`${pick(['Theek hai', 'Chalo', 'Ho jayega'])}: ${w === 'hero' ? 'aap ke liye ' : ''}${this.planText(items)}.`);
      if (exs.length) lines.push(`Ek ${exs[0].kind} ${EXERCISES[exs[0].kind].period} s ka hai; kul lagbhag ${eta} second.` + (exs.some((e) => e.kind === 'pullup') ? ' Pullup ke liye bar saamne lag jayega.' : ''));
      if (w === 'hero') lines.push('Chalne, kudne ya goli chalane par set ruk jayega.');
      const zn = this.zombiesNear(60, w === 'hero' ? this.hero.position : (this.P(w) && this.P(w).pos) || this.hero.position);
      if (exs.length && zn.n) lines.push(`Dhyan: ${zn.n} zombie ${zn.nearest} m tak paas hain. 11 m mein aaya to set rok kar pehle usse niptunga, phir bacha hua set poora.`);
      for (const l of lines) say(speaker, l);
      const bombs = items.filter((i) => i.type === 'house' && i.act === 'bomb');
      for (const b of bombs) {
        const d = Math.round(Math.hypot(b.house.x - this.hero.position.x, b.house.z - this.hero.position.z));
        say(this.other(speaker), d < BLAST + 8 ? `Ghar aap se ${d} m par hai: dhamaka ${BLAST} m tak chot karta hai. Fuse ke 8 second mein kam se kam 30 m door ho jana.` : `Ghar ${d} m door hai, dhamake ka asar (${BLAST} m) yahan nahi pahunchega.`);
      }
    }
    // the partner who was not given the job says something real about it
    if (used.length === 1 && used[0] !== 'hero') {
      const w = used[0], o = this.other(w), zn = this.zombiesNear(80), items = plan[w];
      if (items.some((i) => i.type === 'hunt')) say(o, zn.n ? `Abhi ${zn.n} zombie 80 m ke andar hain (sabse paas ${zn.nearest} m). Saath nahi ja ${this.g(o, 'raha', 'rahi')}, peeche se nazar rakh${this.g(o, 'ta', 'ti')} hoon.` : `Abhi 80 m mein koi zombie nahi. ${this.night() ? 'Raat hai, aate hi honge.' : `Din hai (${hhmm(this.weather ? this.weather.hour : 12)}), zombies raat 20:00 ke baad aate hain.`}`);
      else if (items.some((i) => i.type === 'exercise')) say(o, this.night() ? `Raat hai (${hhmm(this.weather.hour)}), ${this.alive().length} zombie zinda. Main pehre par hoon.` : `Din hai, ${this.alive().length} zombie zinda. Main dhyan rakh${this.g(o, 'ta', 'ti')} hoon, rukna pade to bata ${this.g(o, 'dunga', 'dungi')}.`);
    }
  }

  doStop(p, page, say, allWords) {
    const all = allWords || p.who.both;
    let who = p.who.heroOnly ? ['hero'] : p.who.named.length ? p.who.named : [page];
    if (all) who = ['goku', 'apex', 'hero'];
    let any = false;
    for (const w of who) {
      const had = this.q[w].length; this.q[w] = []; let did = false;
      if (this.workout && this.workout.active(w)) { const c = this.workout.current(w); this.workout.stop(w); did = true; say(this.speaker(w), w === 'hero' ? `Aap ka ${c ? `${c.kind} ${c.reps}/${c.target} par ` : ''}roka.` : `${c ? `${c.kind} ${c.reps}/${c.target} par ` : ''}ruk ${this.g(w, 'gaya', 'gayi')}.`); }
      const pp = this.P(w);
      if (pp && pp.mode === 'hunt') { pp.command({ type: 'follow' }); did = true; say(w, `Shikar band, aap ke paas wapas. ${pp.huntKills || 0} zombie mare.`); }
      if (this.demolition) { const j = this.demolition.jobOf(w); if (j) { if (this.demolition.cancel(w)) { did = true; say(this.speaker(w), 'Ghar ka kaam rok diya, kuch nahi toda.'); } else { did = true; say(this.speaker(w), j.kind === 'bomb' ? 'Bomb ka fuse jal chuka, ab nahi ruk sakta: door ho jao.' : 'Purana ghar gir chuka hai, naya ban kar hi rukega.'); } } }
      if (had && !did) { did = true; say(this.speaker(w), `Intezar mein ${had} kaam the, sab hata diye.`); }
      any = any || did;
    }
    if (!any) say(page, 'Abhi koi kaam chal nahi raha tha.');
  }

  describe(w) {
    const p = this.P(w), bits = [];
    const c = this.workout && this.workout.current(w); if (c) bits.push(`${c.kind}: ${c.reps}/${c.target}`);
    if (p && p.mode === 'hunt') bits.push(`zombie shikar: ${p.huntKills || 0} mare, ${this.zombiesNear(90, p.pos).n} baaqi 90 m mein`);
    const j = this.demolition && this.demolition.jobOf(w); if (j) bits.push(`${j.kind === 'bomb' ? 'bomb' : 'redesign'} (${j.phase}) ${this.houseName(j.house)}`);
    if (this.q[w].length) bits.push(`intezar mein: ${this.planText(this.q[w])}`);
    return bits.length ? bits.join('; ') : 'khali hoon';
  }

  doAsk(p, page, say) {
    if (p.ask === 'status') {
      const ws = p.who.named.length ? p.who.named : ['goku', 'apex'];
      for (const w of ws) say(w, `${NAME[w]}: ${this.describe(w)}.`);
      if (this.workout && this.workout.active('hero')) say(page, `Aap: ${this.describe('hero')}.`);
      const st = (this.goku && this.goku.stats) || {}; say(this.other(ws[0]), `Ab tak GOKU ne ${st.kills || 0} zombie mare${this.apex && this.apex.stats ? `, APEX ne ${this.apex.stats.kills || 0}` : ''}.`);
      return;
    }
    // muscles
    const ws = p.who.named.length ? p.who.named : p.who.heroOnly ? ['hero'] : ['hero', 'goku', 'apex'];
    for (const w of ws) {
      const f = this.workout && this.workout.fit[w]; if (!f) continue; const s = f.summary();
      const reps = Object.entries(s.reps || {}).filter(([, n]) => n > 0).map(([k, n]) => `${k} ${Math.round(n)}`).join(', ') || 'abhi koi rep nahi';
      say(w === 'hero' ? page : w, `${NAME[w]}: ${reps}. Badhat: ${s.grown}.`);
    }
    say(this.other(page), 'Muscles bahut dheere badhte hain: har group ki hadd hai aur ~600 rep par hadd ka 63% milta hai. Asar sirf asli model par dikhta hai, aur har 5 rep par update hota hai.');
  }

  // ------------------------------------------------------------------ running the queue
  tick(dt) {
    for (const w of ['goku', 'apex', 'hero']) {
      if (this.cool[w] > 0) { this.cool[w] -= dt; continue; }
      if (!this.q[w].length || this.busy(w)) continue;
      this.startNext(w);
    }
  }

  startNext(w) {
    const it = this.q[w][0], p = this.P(w);
    if (p && !(p.ready && p.enabled)) { this.cool[w] = 2; return; }
    if (it.type === 'exercise') {
      const r = this.workout.start(w, it.kind, it.reps);
      if (r.ok) { this.q[w].shift(); this.cur[w] = { kind: it.kind, target: it.reps, resumes: it.resumes || 0 }; return; }
      if (/vehicle|car/.test(r.why || '')) { if (!it.warned) { it.warned = true; this.say(w, w === 'hero' ? 'Aap gaadi mein hain: utarte hi shuru karunga.' : 'Gaadi mein hoon: utarte hi shuru karta hoon.'); } this.cool[w] = 3; return; }
      if (/air/.test(r.why || '')) { this.cool[w] = 1; return; }
      this.q[w].shift(); this.say(w, `${it.kind} nahi ho paya (${r.why}).`); return;
    }
    if (it.type === 'hunt') {
      this.q[w].shift();
      const zn = this.zombiesNear(it.radius, p.pos);
      if (!zn.n) { this.say(w, `${it.radius} m mein koi zombie nahi mila. ${this.night() ? 'Raat hai, abhi aaye nahi.' : `Din hai (${hhmm(this.weather.hour)}), zombies raat 20:00 ke baad aate hain.`}`); this.cool[w] = 0.3; return; }
      p.command({ type: 'hunt', radius: it.radius, seconds: it.auto ? 40 : 150 }); this.stats.hunts++;
      this.say(w, `${zn.n} zombie mile (sabse paas ${zn.nearest} m). Ja ${this.g(w, 'raha', 'rahi')} hoon.`);
      return;
    }
    if (it.type === 'house') {
      this.q[w].shift();
      const city = this.getCity && this.getCity();
      const still = city && city.homesNear ? city.homesNear(it.house.x, it.house.z, 3).find((x) => x.id === it.house.id) : null;
      if (!still) { this.say(w, 'Ye ghar ab nahi raha (pehle hi gir chuka).'); return; }
      const j = this.demolition.request(it.act, it.house, w);
      if (!j) this.say(w, 'Is ghar par pehle se kaam chal raha hai.');
      else this.say(w, `${this.houseName(it.house)} ki taraf ja ${this.g(w, 'raha', 'rahi')} hoon.`);
    }
  }

  // ------------------------------------------------------------------ reports from the game
  onWorkout(ev) {
    const w = ev.who, c = this.cur[w] || {};
    if (ev.type === 'rep') {
      if (ev.target >= 6 && ev.n === Math.ceil(ev.target / 2)) this.say(w, `${ev.n}/${ev.target} ${ev.kind} ho gaye.`);
    } else if (ev.type === 'done') {
      this.stats.done++; this.cool[w] = 1;
      this.say(w, `${ev.n} ${ev.kind} poore. ${this.fitText(w, ev.kind)}.`);
      this.cur[w] = null;
      if (!this.q[w].length) { const o = this.other(this.speaker(w)); const z = this.zombiesNear(60); this.say(o, z.n ? `Set khatam. ${z.n} zombie ${z.nearest} m tak paas hain, taiyar raho.` : 'Set khatam. Aas-paas saaf hai.'); }
    } else if (ev.type === 'interrupted') {
      this.stats.interrupted++; const rem = Math.max(0, (c.target || ev.n) - ev.n), z = this.zombiesNear(14, this.P(w) ? this.P(w).pos : this.hero.position);
      this.cool[w] = 0.3; this.cur[w] = null;
      if (rem > 0 && (c.resumes || 0) < 3) {
        this.q[w].unshift({ type: 'hunt', radius: 40, auto: true }, { type: 'exercise', kind: ev.kind, reps: rem, resumes: (c.resumes || 0) + 1 });
        this.say(w, `Zombie ${z.nearest ?? '<11'} m par aa gaya: ${ev.kind} ${ev.n}/${ev.n + rem} par roka. Pehle usse niptata hoon, phir ${rem} rep poore karunga.`);
      } else this.say(w, `Zombie aa gaya, ${ev.kind} ${ev.n} rep par chhod diya${rem ? ' (baar baar zombie aa rahe hain)' : ''}.`);
    } else if (ev.type === 'stop' && ev.who === 'hero') {
      this.say('hero', `${ev.n} ${ev.kind} ke baad ruke.`);
    }
  }

  onHuntEnd(p, kills, why) {
    const w = p.role; this.cool[w] = 0.5;
    const left = this.zombiesNear(90, p.pos).n;
    this.say(w, kills ? `${kills} zombie khatam (ab tak kul ${(p.stats && p.stats.kills) || kills}).${left ? ` ${left} aur 90 m mein hain.` : ' Aas-paas saaf.'}` : why === 'none' ? 'Koi zombie nahi mila.' : `Waqt khatam: ${kills} mare, ${left} baaqi.`);
  }

  onDemolition(ev) {
    const w = ev.who, o = this.other(w), h = ev.house, d = h ? Math.round(Math.hypot(h.x - this.hero.position.x, h.z - this.hero.position.z)) : 0;
    if (ev.type === 'plant') this.say(w, 'Bomb laga raha hoon.');
    else if (ev.type === 'fuse') {
      this.stats.bombs++;
      const hurt = d < BLAST ? Math.round(70 * Math.pow(1 - d / BLAST, 1.2)) : 0;
      this.say(w, `Fuse chalu: ${ev.seconds} second. ${d < 30 ? `Aap ${d} m par ho${hurt ? ` (abhi ${hurt} chot lagti)` : ''}: 30 m se zyada door ho jao!` : `Aap ${d} m door ho, theek hai.`}`);
      this.say(o, `Main bhi peeche hat ${this.g(o, 'gaya', 'gayi')}; log bhi hat rahe hain.`);
    } else if (ev.type === 'boom') {
      this.say(w, `Dhamaka! ${ev.destroyed ? 'Ghar gir gaya.' : 'Ghar map se nahi hata (pehle hi gira hua tha).'} Zombie mare: ${ev.killed}. ${ev.hurt ? `Aap ko ${ev.hurt} chot lagi (aap ${ev.heroDist} m par the).` : `Aap ko chot nahi (${ev.heroDist} m door).`}`);
      this.say(o, 'Malba wahan pada hai aur raasta dobara naapa gaya; ghar ke andar wale log bahar nikal aaye.');
    } else if (ev.type === 'pull') this.say(w, 'Purana ghar gira raha hoon (dhool udegi).');
    else if (ev.type === 'build') this.say(w, `Naya ghar bana raha hoon: ${ev.seconds} second (frame aur fence, board par % dikhega).`);
    else if (ev.type === 'redesigned') {
      this.stats.redesigns++; const r = ev.result;
      this.say(w, r ? `Naya ghar tayyar: ${r.was ? r.was.floors : '?'} manzil se ${r.floors} manzil, nayi shakal.` : 'Naya ghar tayyar.');
      this.say(o, 'Naya collider bhi lag gaya: ab is ghar mein ghus nahi sakte.');
    } else if (ev.type === 'failed') this.say(w, `Ghar ka kaam nahi ho paya: ${ev.why}.`);
    if (ev.type === 'boom' || ev.type === 'redesigned' || ev.type === 'failed') this.cool[w] = 1;
  }
}
