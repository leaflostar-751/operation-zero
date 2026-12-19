// PARTNER BRAIN: what GOKU and APEX do with a sentence typed into the chat.
// HONEST: this is NOT a live AI. It is a rule engine that understands Roman Urdu / Hindi / English keywords and
//   - answers from the REAL game state (time, day, zombies, people, cash, mission, antidote, where the lab is ...),
//   - for a bug report: opens a numbered ticket (with the hero's position), MEASURES what it can in the running game right now
//     (tyres on the road? people stuck? houses overlapping? frame rate ...), and says the measured numbers,
//   - for a task ("antidote nikalo", "shop banao"): puts it on the right partner's list or says plainly that it is not in the game yet,
//   - lets the two partners talk it over (GOKU = numbers first, APEX = people/field first),
//   - saves everything it cannot do itself in the inbox; the real GOKU (the QA agent / Claude) reads that and changes the code.
import * as THREE from 'three';
import { phaseOf } from '../world/DayPhase.js';
import { RECIPE, ING } from '../game/Story.js';
import { audit, formatFinding, vehicleCompare, personCompare } from './RealityCheck.js';

const K = 'oz_tickets_v1';
const DEV = { 'बग': 'bug', 'गेम': 'game', 'ज़ॉम्बी': 'zombie', 'जॉम्बी': 'zombie', 'ज़ोम्बी': 'zombie', 'गाड़ी': 'gaadi', 'सही': 'sahi', 'नहीं': 'nahi', 'ठीक': 'theek', 'कर': 'kar', 'क्या': 'kya', 'कैसे': 'kaise', 'चैट': 'chat', 'गन': 'gun', 'दिन': 'din', 'रात': 'raat', 'मिशन': 'mission', 'लैब': 'lab', 'एंटीडोट': 'antidote' };
const norm = (s) => { let t = String(s).toLowerCase(); for (const k in DEV) t = t.split(k).join(' ' + DEV[k] + ' '); return t.normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9?\s]/g, ' ').replace(/\s+/g, ' ').trim(); };
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const hhmm = (h) => `${String(Math.floor(h)).padStart(2, '0')}:${String(Math.floor((h % 1) * 60)).padStart(2, '0')}`;
const NAME = { goku: 'GOKU', apex: 'APEX' };

const RX = {
  greet: /\b(salam|salaam|aoa|assalam\w*|hello|hi|hey|hy|namaste|kya haal|kia haal|kaise ho|kaisi ho|kese ho|kaisay ho|kaisa hai|how are you)\b/,
  thanks: /\b(shukriya|shukria|thanks|thank you|thx|well done|zabardast|great job|good job|nice|kamal|shabash)\b/,
  identity: /(kaun ho|kon ho|tum kaun|aap kaun|who are you|apna naam|tum kya ho|kya kar sakte|kya kar sakti|what can you|kya kya kar|abilit|tum kaise kaam)/,
  status: /(kya kar rahe|kya kar rahi|kia kar rahe|kya chal raha|aaj ka kaam|kaam kya|task|plan|status|halat|progress|kitna hua|kahan tak|kya kiya)/,
  frustrated: /(bakwas|faltu|bekar|bekaar|time waste|useless|kuch nahi hua|kuch bhi nahi|kuch bhi sahi nahi|sab kharab|sab galat|pasand nahi|nahi acha|nahi achha|ghatiya|kaam nahi kar)/,
  bug: /(glitch|bug|masla|masle|problem|issue|atk|atak|atka|atki|stuck|nahi chal|nahi chalta|nahi chalti|nahi ho raha|nahi hota|nahi dikh|crash|hang|freeze|ghus|ghuss|hawa me|hawa mein|flicker|float|ajeeb|ajib|galat|kharab|toot|broken|error|bhag nahi|ulta|clip|through|phans|phasa|sahi nahi|theek nahi|thik nahi|weird|lag)/,
  assign: /(kar do|karo|kar de|bana do|banao|bana de|add kar|add karo|dhoondo|dhundo|nikalo|nikal|laga do|lagao|improve|behtar|behter|sahi kar|theek kar|thik kar|ready kar|shuru kar|start|implement|chahiye|chahie|chaiye|dena|de do|kaam do|assign)/,
  question: /(\?|\bkya\b|\bkyun\b|\bkyu\b|\bkaise\b|\bkese\b|\bkab\b|\bkahan\b|\bkaha\b|\bkidhar\b|\bkitne\b|\bkitna\b|\bkitni\b|\bkaun\b|\bkonsa\b|\bwhich\b|\bwhat\b|\bwhere\b|\bwhen\b|\bhow\b|\bwhy\b)/,
  antidote: /(antidote|ilaaj|ilaj|dawa\b|dawai|cure|vaccine|vaccin|normal kar|insaan ban|theek ho)/,
  where: /(kahan|kaha|kidhar|where|rasta|raasta|direction|taraf|location)/,
  time: /(kitne baje|waqt|\btime\b|baje|din kab|raat kab|kab tak|day number|kaun sa din)/,
  followup: /^(kyun|kyu|kaise|aur|phir|batao|bata|and|why|how|matlab|detail|tafseel)\b/,
  report: /(report|reality|asli duniya|asal duniya|real world|real life|muqabla|muqable|compare|comparison|audit|self ?test|poora check|sab check|check kar|jaanch|jach|naap kar|naapo|test kar|test karo|scan)/,
  tickets: /(masle|masail|tickets?|kitne bug|bugs? list|bug list|khule|pending|baqi masle|baaqi masle|kya kya bug)/,
  show: /(dikha|dikhao|dikhana|dikhaye|le chal|le chalo|leke chal|lekar chal|chalo.*(paas|taraf|jagah)|ja kar|jao|jaao|pahuncha|take me|show me|navigate|rasta dikha|mujhe .*le)/
};
const TARGET = [['lab', /\blab\b|laboratory/], ['armory', /armory|dukaan|dukan|gun shop|\bshop\b/], ['crate', /crate|saman|dawai|catalyst|stabilizer|ingredient/], ['vehicle', /gaadi|gadi|\bcars?\b|bike|vehicle|truck|jeep/], ['zombie', /zombie|zombi/], ['npc', /npc|ncp|banda|bande|aadmi|\blog\b|insaan|townsfolk/], ['house', /\bghar\b|house|imarat|imaarat|building/]];
const AREA = { vehicle: ['vehicle'], npc: ['npc'], zombie: ['zombie'], weapon: ['weapon'], character: ['character'], graphics: ['performance'], perf: ['performance'], building: ['world'], tree: ['world'], mission: ['world'], ui: ['performance'] };
const SUBJ = {
  vehicle: /(\bcar\b|cars|gaadi|gadi|gariyan|tyre|tire|wheel|pahiya|pahie|bike|motor|truck|jeep|steering|brake|engine|vehicle|nitro|drive|chala)/,
  npc: /(npc|ncp|mcp|\blog\b|logon|banda|bande|aadmi|insaan|townsfolk|public|citizen|admi|aam log)/,
  zombie: /(zombie|zombi|undead|mareez|infect)/,
  tree: /(tree|darakht|\bped\b|pedh|plant|jhaad)/,
  building: /(ghar|house|building|imarat|imaarat|wall|deewar|diwar|gate|darwaza|window|khidki|road|sadak|sarak|street|gali|bridge|pul|map)/,
  character: /(character|hero|player|\bbody\b|movement|chalna|bhagna|\bbhag|\brun\b|walk|jump|animation|anim|\bhath|haath|paon|\bpair\b|\bleg\b|\barm\b|face|chehra|kapde|cloth|model)/,
  graphics: /(graphic|texture|light|roshni|shadow|sky|aasman|asman|\bcolor|\bcolour|\brang\b|fog|blur|pixel|resolution|quality|realistic|natural|natural)/,
  weapon: /(\bgun\b|banduk|weapon|reload|bullet|goli|ammo|magazine|attachment|scope|shoot|fire\b|armory|shop)/,
  ui: /(\bui\b|\bhud\b|button|menu|chat|mobile|phone|touch|screen|joystick|minimap|panel|\bpin\b)/,
  perf: /(\blag|fps|slow|heavy|stutter|performance|smooth|hang|freeze)/,
  mission: /(mission|quest|objective|story|lab\b)/,
  sound: /(sound|awaaz|audio|music|volume)/
};
const SUBJECT_OWNER = { vehicle: 'goku', building: 'goku', ui: 'goku', graphics: 'goku', perf: 'goku', weapon: 'goku', character: 'goku', tree: 'goku', sound: 'goku', npc: 'apex', zombie: 'apex', mission: 'apex', general: 'goku' };
const OPINION = {
  vehicle: ['Gaadi ka masla aksar model ki shakl ka hota hai: tyre ke arch aur body dabbe jaisi. Asli model chahiye.', 'Gaadi mein baithte waqt kaisa laga? Speed ya turn?'],
  building: ['Ghar aapas mein ghuse hon to darwaza deewar ke andar jata hai aur log atakte hain.', 'Sadak aur ghar ka faasla bhi dekhna chahiye.'],
  character: ['Chalna theek lagta hai jab pair zameen par ruk kar chalein. Jahan dhakel lagta hai wo clip pakadni hogi.', 'Kaun si harkat par masla hai: daudna, kudna ya baithna?'],
  graphics: ['Roshni aur aasman se pehli nazar mein farq padta hai; asli texture ke bina natural nahi lagta.', 'Din ya raat, kis waqt par bura laga?'],
  npc: ['Log atak jaate hain jab raste mein deewar ya doosra ghar aa jaye. Unka raasta dobara banana padta hai.', 'Kaun sa banda aur kahan? Jagah ke saath batao.'],
  zombie: ['Zombies ki sankhya raat ke hisaab se badalti hai; shayad zyada ya kam lag rahe hon.', 'Din mein ya raat mein?'],
  weapon: ['Reload aur banduk ka ehsaas asal mein animation aur awaaz se banta hai.', 'Kaun sa hissa: goli, reload ya nishana?'],
  ui: ['Phone par buttons ek doosre ke upar aa jaate hain; screen ka size bata do.', 'Kaun sa button?'],
  perf: ['Lag zyada triangles ya zyada skinned log hone se aata hai.', 'Kamzor laptop par kam log aur kam zombies rakhte hain.'],
  tree: ['Darakht zameen se thoda upar dikhte hain to wo terrain ke height ka masla hai.', 'Kaun si jagah?'],
  mission: ['Mission mein kya atka hai: crate, lab ya zombie?', 'Journal (J) mein sab likha hai.'],
  sound: ['Awaaz abhi simple hai, asli awaazein baad mein.', 'Kaun si awaaz?'],
  general: ['Mujhe thoda aur batao, jagah aur cheez dono.', 'Likh liya, chaho to screenshot bhi bhej dena.']
};

export class PartnerBrain {
  constructor(d) {
    Object.assign(this, d);   // story, talk, goku, apex, hero, weather, zombies, townsfolk, vehicles, combat, getCity, getStats, features, onTicket
    this.tickets = []; try { this.tickets = JSON.parse(localStorage.getItem(K) || '[]'); } catch (_) { /* none */ }
    this.nextId = this.tickets.reduce((m, t) => Math.max(m, t.id), 0) + 1; this.last = null; this.fps = 0; this._c = new THREE.Vector3();
    this.selfT = 40; this.lastPhase = null; this.selfStats = { runs: 0, found: 0, healed: 0, lastChecked: 0, lastAt: null }; this._beacon = null; this.onSelfTicket = null;
  }
  update(dt) {
    if (dt > 0) this.fps = this.fps ? this.fps * 0.95 + (1 / dt) * 0.05 : 1 / dt;
    // self-test: ~40 s after the game starts, then at every dawn and dusk, then every ~4 game hours of play
    if (!(dt > 0) || !this.weather) return;
    const ph = this.phaseNow(); let why = null;
    if (this.lastPhase == null) this.lastPhase = ph;
    else if (ph !== this.lastPhase) { this.lastPhase = ph; if (ph === 'dawn' || ph === 'dusk') why = ph; }
    this.selfT -= dt; if (!why && this.selfT <= 0) why = this.selfStats.runs ? 'periodic' : 'start';
    if (why) { this.selfT = 200; try { this.selfTest(why); } catch (e) { this.selfStats.error = e && e.message; } }
  }
  saveTickets() { try { localStorage.setItem(K, JSON.stringify(this.tickets.slice(-60))); } catch (_) { /* ignore */ } }

  // ------------------------------------------------------------------ helpers (real state)
  zombieCount(r = 1e9) { const h = this.hero.position; return this.zombies.zombies.filter((z) => z.state !== 'dead' && !z.remove && z.pos && Math.hypot(z.pos.x - h.x, z.pos.z - h.z) <= r).length; }
  dirOf(x, z) { const h = this.hero.position, dx = x - h.x, dz = z - h.z; const a = (Math.atan2(dx, -dz) * 180 / Math.PI + 360) % 360; const names = ['uttar (north)', 'uttar-purab', 'purab (east)', 'dakkhin-purab', 'dakkhin (south)', 'dakkhin-pashchim', 'pashchim (west)', 'uttar-pashchim']; return `${Math.round(Math.hypot(dx, dz))} meter ${names[Math.round(a / 45) % 8]}`; }
  phaseNow() { return phaseOf(this.weather.hour); }
  realMinutes(gameHours) { return Math.max(0, gameHours / (this.weather.hoursPerSecond || 1 / 30) / 60); }
  where() { return { x: +this.hero.position.x.toFixed(0), z: +this.hero.position.z.toFixed(0) }; }

  // ------------------------------------------------------------------ measuring (the "work")
  diagnose(subject) {
    const out = []; const h = this.hero.position; let evidence = '';
    try {
      if (subject === 'vehicle') {
        const vs = (this.vehicles && this.vehicles.vehicles) || []; let best = null, bd = 1e9; for (const v of vs) { const d = Math.hypot(v.pos.x - h.x, v.pos.z - h.z); if (d < bd) { bd = d; best = v; } }
        if (!best) out.push('Paas koi gaadi nahi mili, naapne ke liye gaadi ke qareeb aao.');
        else {
          best.group.updateMatrixWorld(true); let worst = 0, n = 0; for (const w of best.model.wheels) { w.spin.getWorldPosition(this._c); worst = Math.max(worst, Math.abs(this._c.y - w.radius - (best.group.position.y || 0))); n++; }
          evidence = `${best.info.name}: ${n} tyre, sabse bada faasla zameen se ${(worst * 100).toFixed(1)} cm, ${Math.round(bd)} meter door`;
          out.push(`Naapa: ${evidence}.` + (worst > 0.08 ? ' Yeh galat hai.' : ' Tyre zameen par hain; masla shayad shakl ya handling ka hai.'));
        }
      } else if (subject === 'npc') {
        const st = this.townsfolk.status(); const stuck = this.townsfolk.npcs.filter((n) => (n.stuckEvents || 0) >= 3).length; const c = this.getCity && this.getCity();
        const inWall = c && c.hitsBuilding ? this.townsfolk.npcs.filter((n) => !n.inside && c.hitsBuilding(n.pos.x, n.pos.z)).length : 0;
        evidence = `${st.count} log, ${st.visible} bahar, ${st.inside} ghar mein, ${stuck} baar-baar atke, ${inWall} deewar ke andar`;
        out.push(`Naapa: ${evidence}.`);
      } else if (subject === 'zombie') {
        const c = this.getCity && this.getCity(); const inWall = c && c.hitsBuilding ? this.zombies.zombies.filter((z) => z.state !== 'dead' && z.pos && c.hitsBuilding(z.pos.x, z.pos.z)).length : 0;
        evidence = `${this.zombieCount()} zombie zinda, ${this.zombieCount(25)} 25 meter ke andar, ${inWall} deewar ke andar, waqt ${this.phaseNow()}`; out.push(`Naapa: ${evidence}.`);
      } else if (subject === 'building') {
        const f = this.talk && this.talk.inspect ? this.talk.inspect() : null; const c = this.getCity && this.getCity();
        if (f) { evidence = f.detail; out.push(`Naapa: ${f.text}`); } else { evidence = 'is jagah ke 70 m mein koi nayi overlap nahi mili'; out.push('Naapa: ' + evidence + '. Sadak/darwaze ka masla ho to jagah bata do.'); }
        void c;
      } else if (subject === 'character') {
        const a = this.hero.animController && this.hero.animController.currentState; evidence = `hero ka clip '${a || '?'}', asli motion ${this.hero.realMotion ? 'haan' : 'nahi'}, baithna ${this.hero.isCrouching ? 'haan' : 'nahi'}`; out.push(`Naapa: ${evidence}. Kaun si harkat par masla hai, batao to usi ki recording naapunga.`);
      } else if (subject === 'graphics' || subject === 'perf') {
        const s = this.getStats ? this.getStats() : null; evidence = `FPS ~${this.fps ? this.fps.toFixed(0) : '?'}${s ? `, draw calls ${s.calls}, triangles ${Math.round(s.triangles / 1000)}k, textures ${s.textures}` : ''}, waqt ${hhmm(this.weather.hour)}`; out.push(`Naapa: ${evidence}.`);
      } else if (subject === 'weapon') {
        const c = this.combat; evidence = c ? `goli ${c.ammo}/${c.reserve}, reload ${c.isReloading ? 'chal raha' : 'nahi'}` : 'combat system nahi mila'; out.push(`Naapa: ${evidence}.`);
      } else if (subject === 'ui') {
        evidence = `screen ${window.innerWidth}x${window.innerHeight}, touch ${'ontouchstart' in window ? 'haan' : 'nahi'}`; out.push(`Naapa: ${evidence}.`);
      } else if (subject === 'mission') {
        const m = this.story.missions.current(); evidence = m ? `mission ${m.index + 1}: ${m.title}, ${m.obj.map((o) => `${o.have}/${o.n}`).join(' ')}` : 'saari missions poori'; out.push(`Naapa: ${evidence}.`);
      } else if (subject === 'tree') { evidence = 'darakhton ka zameen-se-faasla live nahi naapa jata'; out.push('Darakht ka audit CI mein chalta hai (ground contact audit); yahan live naap nahi hai. Jagah ka ticket bana diya.'); }
    } catch (e) { out.push('Naapte waqt galti: ' + (e && e.message)); }
    return { lines: out, evidence };
  }

  ticket(text, subject, evidence, status, extra) {
    const t = { id: this.nextId++, text: text.slice(0, 200), subject, day: this.story.s.day, pos: this.where(), evidence: evidence || '', status: status || 'queued', ...(extra || {}) };
    this.tickets.push(t); this.saveTickets(); this.onTicket && this.onTicket(t); return t;
  }

  // ------------------------------------------------------------------ the conversation
  /** @returns {{lines:{w:'goku'|'apex',text:string}[], ticket?:object}} lines are spoken one after the other */
  handle(page, raw) {
    const t = norm(raw); const L = []; const say = (w, text) => L.push({ w, text });
    const me = page, other = page === 'goku' ? 'apex' : 'goku';
    const subj = Object.keys(SUBJ).filter((k) => SUBJ[k].test(t)); const has = (k) => RX[k].test(t);
    let ticket = null;

    if (RX.followup.test(t) && t.split(' ').length <= 4 && this.last) {
      const l = this.last; say(me, l.evidence ? `Pichli baat ka saboot: ${l.evidence}.` : `Pichli baat (${l.kind}) par aur kuch naapna ho to jagah ya cheez ka naam batao.`); say(other, pick(OPINION[l.subject] || OPINION.general)); return { lines: L };
    }
    if (has('greet') && t.split(' ').length <= 6) { this.greet(me, say); this.last = { kind: 'greet' }; return { lines: L }; }
    if (has('thanks') && t.split(' ').length <= 8) { say(me, pick(['Shukriya! Khule masle: ' + this.tickets.filter((x) => x.status !== 'done').length + '.', 'Khushi hui. Ab agla kaam batao.'])); say(other, pick(['Dhyaan rakhna, kaam abhi baaqi hai.', 'Hum jo naapte hain wo hi likhte hain, tareef nahi.'])); return { lines: L }; }
    if (has('identity')) { this.identity(me, say); return { lines: L }; }
    if (has('frustrated')) { return this.frustrated(me, other, say, L); }
    // things the partners can really DO in the game
    if (has('show')) { const r = this.showTarget(me, other, t, say, L, has('bug') || has('report')); if (r) return r; }
    if (has('report') && (!has('bug') || t.split(' ').length <= 4)) return this.realityReport(me, other, say, L, subj);
    if (has('tickets') && (has('question') || /list|dikha|batao|bata|kitne|kya|show/.test(t))) return this.listTickets(me, other, say, L);
    if (has('antidote') && !has('bug')) return this.antidoteTalk(me, other, t, say, L, has('assign'));
    if (has('time') && !has('bug')) { this.timeInfo(me, say); say(other, `Aaj ${this.story.s.day}wa din hai. Raat 20:00 se 05:30 tak, zombies raat ko aate hain.`); return { lines: L }; }
    if (has('status') && !has('bug')) { this.statusInfo(me, other, say); return { lines: L }; }
    if (has('where') && (SUBJ.mission.test(t) || /crate|saman|dawai|lab|base|catalyst|stabilizer/.test(t))) { this.whereInfo(me, other, say); return { lines: L }; }

    // bug reports: measure, compare with the real world, ticket (same BUG format every time), discuss
    if (has('bug') || (has('assign') && subj.length && /sahi|theek|thik|fix|improve|behtar/.test(t))) {
      const s = subj.find((x) => x !== 'mission') || subj[0] || 'general'; const d = this.diagnose(s);
      const all = audit(this, { talk: this.talk, fps: this.fps }), fs = all.filter((f) => (AREA[s] || []).includes(f.area)), f0 = fs[0];
      const extra = f0 ? { key: f0.key, area: f0.area, severity: f0.severity, measured: f0.measured, expected: f0.expected, diff: f0.diff, fix: f0.fix, where: f0.where }
        : { area: (AREA[s] || [s])[0], severity: 'unknown', measured: d.evidence || 'abhi naap nahi hua', expected: 'asli duniya ki range (is cheez mein range se bahar kuch nahi mila)', diff: '', fix: '' };
      ticket = this.ticket(raw, s, d.evidence, d.lines.length ? 'measured' : 'queued', extra);
      this.last = { kind: 'bug', subject: s, evidence: d.evidence, ticket: ticket.id };
      const owner = SUBJECT_OWNER[s] || 'goku', oth = owner === 'goku' ? 'apex' : 'goku';
      say(owner, `Ticket #${ticket.id} bana diya (${s}, jagah ${ticket.pos.x}, ${ticket.pos.z}).`);
      if (f0) fs.slice(0, 2).forEach((f, i) => say(owner, formatFinding(f, i === 0 ? ticket.id : null)));
      else { for (const l of d.lines) say(owner, l); say(owner, `Asli duniya se milaya: ${all.checked || 0} cheezein dekhin, ${s} mein range se bahar kuch nahi. Matlab masla ehsaas ya shakl ka ho sakta hai: kaun si cheez aur kahan? Likh do, wahi naapunga.`); }
      say(oth, pick(OPINION[s] || OPINION.general));
      say(owner, owner === 'goku' ? 'Code mein theek karna asli GOKU (Claude) ka kaam hai; yeh ticket (naap ke saath) uske inbox mein gaya.' : 'Code mein theek asli GOKU (Claude) karega; ticket us tak jata hai.');
      return { lines: L, ticket };
    }
    // tasks
    if (has('assign')) return this.assignTalk(me, other, t, raw, subj, say, L);
    // questions answered from state
    if (has('question') || subj.length) { const a = this.answer(me, other, t, subj, say); if (a) return { lines: L }; }
    // fallback: honest, keep the sentence, ask one thing
    ticket = this.ticket(raw, subj[0] || 'general', '', 'queued', { unclear: true, area: 'chat' }); this.last = { kind: 'note', subject: subj[0] || 'general', ticket: ticket.id };
    say(me, `Poori tarah samajh nahi paya, par likh liya (ticket #${ticket.id}). Asli GOKU (Claude) isse padhega.`);
    say(other, `Mujhe lagta hai tu ${subj.length ? subj.join('/') + ' ki baat kar raha hai' : 'kuch aur kehna chahta hai'}. Kya yeh masla hai, kaam hai ya sawal?`);
    return { lines: L, ticket };
  }

  greet(me, say) {
    const s = this.story.s, c = this.story.missions.current(), z = this.zombieCount(40);
    say(me, `${pick(['Salaam!', 'Haan bhai, salaam!', 'Wa alaikum salaam!'])} Din ${s.day}, ${hhmm(this.weather.hour)} (${this.phaseNow()}). ${z ? z + ' zombie paas hain.' : 'Aas-paas khamoshi hai.'}`);
    say(me === 'goku' ? 'apex' : 'goku', c ? `Mission ${c.index + 1}: ${c.title}. ${c.obj.find((o) => !o.done) ? c.obj.find((o) => !o.done).label : 'Sab hissa poora'}.` : 'Saari missions poori hain.');
  }
  identity(me, say) {
    say('goku', 'Main GOKU hoon: game ka tester. Main asli duniya se muqabla karta hoon (insaan ka qad, gaadi ki lambai/speed, banduk ka reload/nishana), ticket banata hoon, "lab dikhao" par le chalta hoon, aur khud bhi waqt-waqt par jaanch karta hoon. "report" likho.');
    say('apex', 'Main APEX hoon: lab mein antidote banati hoon, zombies scan karti hoon.');
    say(me, 'Sach: hum live AI nahi, rules se samajhte hain (Roman Urdu/Hindi/English). Jo hum nahi kar sakte (code badalna) wo inbox mein jata hai jahan asli GOKU (Claude) padhta hai.');
  }
  timeInfo(me, say) {
    const h = this.weather.hour, ph = this.phaseNow(); const next = ph === 'day' ? 17.5 : ph === 'dusk' ? 20 : ph === 'night' ? (h >= 20 ? 24 + 5.5 : 5.5) : 6.5; const dh = ((next - h) + 24) % 24;
    say(me, `Abhi ${hhmm(h)} hai (${ph}), din ${this.story.s.day}. Agla badlaav ~${Math.max(1, Math.round(this.realMinutes(dh)))} minute mein (${hhmm(next % 24)} par).`);
  }
  statusInfo(me, other, say) {
    const st = this.story; st.updateTasks(); const f = (who) => st.tasks[who].map((t) => `${t.title} ${Math.round(t.progress)}/${t.target} ${t.unit}${t.done ? ' ✓' : ''}`).join('; ');
    say('goku', `GOKU ka aaj ka kaam: ${f('goku')}.`); say('apex', `APEX ka aaj ka kaam: ${f('apex')}.`);
    const c = st.missions.current(); say(me, c ? `Mission ${c.index + 1}/${c.total}: ${c.title} – ${c.obj.map((o) => `${o.label} ${o.have}/${o.n}`).join('; ')}.` : 'Saari missions poori.');
    void other;
  }
  whereInfo(me, other, say) {
    const st = this.story; const parts = []; if (st.lab) parts.push(`Lab: ${this.dirOf(st.lab.x, st.lab.z)}`); if (st.armory && st.armory.pos) parts.push(`Armory (gun shop): ${this.dirOf(st.armory.pos.x, st.armory.pos.z)}`);
    for (const it of st.items.items.filter((i) => i.kind === 'crate')) parts.push(`${it.label.split(' (')[0]}: ${this.dirOf(it.x, it.z)}`);
    say(me, parts.length ? parts.join('. ') + '. Hari/rangeen roshni ki lakeer dekho.' : 'Abhi koi crate zameen par nahi.'); say(other, 'Raat ko akele mat jana, zombies tez hote hain.');
  }

  antidoteTalk(me, other, t, say, L, assign) {
    const st = this.story, s = st.s, h = st.have();
    if (assign) {
      for (const who of ['goku', 'apex']) st.userTasks.push({ who, text: 'antidote', day: s.day });
      say(me, 'Theek hai, antidote sabse pehla kaam. Meri list mein "namoone + gasht", APEX ki list mein "lab".'); say(other, 'Main lab sambhalti/sambhalta hoon. Hero ko 3 cheezein laani hain, nakshe mein roshni ki lakeer hai.');
    }
    const need = st.missingText(); const dose = s.doses;
    if (s.synth) say(me, `Antidote ban raha hai: ${(RECIPE.hours - s.synth.left).toFixed(1)}/${RECIPE.hours} ghante, ~${Math.max(1, Math.round(this.realMinutes(s.synth.left)))} real minute baqi. APEX lab ke paas rahe.`);
    else if (dose) say(me, `${dose} dose tayyar hain. Zombie ke 3 meter paas jao aur E dabao: wo wapas insaan ban jayega.`);
    else if (st.canSynth()) say(me, 'Sab saaman jama hai. Lab mein jao aur E dabao.');
    else say(me, `Antidote ke liye abhi chahiye: ${need}. Zombies se namoone milte hain, baaqi 3 cheezein crates mein hain (roshni ki lakeer). Phir lab mein E.`);
    say(other, `Recipe: ${RECIPE.samples} namoone + ${ING.base.name} + ${ING.catalyst.name} + ${ING.stabilizer.name} = ${RECIPE.doses} dose, ${RECIPE.hours} ghante.`);
    this.last = { kind: 'antidote', subject: 'mission', evidence: `namoone ${s.samples}/${RECIPE.samples}, base ${h.base ? 'ok' : 'nahi'}, catalyst ${h.catalyst ? 'ok' : 'nahi'}, stabilizer ${h.stabilizer ? 'ok' : 'nahi'}, dose ${dose}, theek hue ${s.cured}` };
    return { lines: L };
  }

  assignTalk(me, other, t, raw, subj, say, L) {
    const F = this.features || {};
    let topic = /garage|modif|car part|manufactur|paint|tune/.test(t) ? 'garage' : /\b(gun|banduk|weapon|attachment|shop|armory|reload)\b/.test(t) ? 'gun' : /mission|quest/.test(t) ? 'mission' : /din|raat|day|night|lamba|lambi/.test(t) ? 'daylen' : /npc|ncp|log|role|zimmedari/.test(t) ? 'roles' : 'other';
    if (topic === 'gun') { if (F.gunShop) { say(me, 'Gun shop game mein hai: armory (narangi roshni wali imaarat) ke counter par E dabao (phone par USE). Cash missions aur zombies se milta hai.'); say(other, 'Attachment lagane ke baad banduk ke numbers badalte hain.'); this.last = { kind: 'gun', subject: 'weapon' }; return { lines: L }; } }
    if (topic === 'garage') { if (F.garage) { say(me, 'Garage game mein hai: apni gaadi ke paas garage tile par jao.'); this.last = { kind: 'garage', subject: 'vehicle' }; return { lines: L }; } }
    if (topic === 'mission') return { lines: (this.statusInfo(me, other, say), L) };
    if (topic === 'daylen') { say(me, `Din/raat ab lambe hain: ek poora din ${Math.round(24 * 50 / 60)} real minute ka hai (1 game ghanta = 50 second). Raat 20:00 se 05:30 tak.`); say(other, 'Din ko log kaam karte hain, raat ko zombies. Lambi raat mein lab ki hifazat mushkil hogi.'); return { lines: L }; }
    if (topic === 'roles') { say(me, 'Har din har banda alag kaam karta hai (dukaandar, kisaan, chowkidar, doctor ...). Journal (J) mein aaj ka kaam likha hota hai, aur baat karne (E) par wo apna kaam batata hai.'); say(other, 'Kal sab ke kaam badal jayenge.'); return { lines: L }; }
    const s = subj.find((x) => x !== 'mission') || 'general'; const tk = this.ticket(raw, s, '', 'queued'); this.last = { kind: 'task', subject: s, ticket: tk.id };
    const owner = SUBJECT_OWNER[s] || 'goku', oth = owner === 'goku' ? 'apex' : 'goku';
    say(owner, `Kaam ticket #${tk.id} ke naam se likh liya (${s}). Yeh abhi game mein nahi bana; code asli GOKU (Claude) likhta hai, isliye yeh inbox mein gaya.`);
    say(oth, pick(['Jab wo ban jaye to hum dono isse naap kar dekhenge.', 'Mujhe lagta hai pehle chhota hissa banana theek rahega.', 'Kam se kam likh liya, ab bhoolega nahi.']));
    return { lines: L, ticket: tk };
  }

  // ------------------------------------------------------------------ real tasks
  ownerOf(area) { return area === 'npc' || area === 'zombie' ? 'apex' : 'goku'; }
  openTicket(key) { return key ? this.tickets.find((x) => x.key === key && x.status !== 'done' && x.status !== 'fixed-live') : null; }
  extraOf(f) { return { key: f.key, area: f.area, severity: f.severity, measured: f.measured, expected: f.expected, diff: f.diff, fix: f.fix, where: f.where }; }

  /** "report": measure the running game against real-world numbers and say what is outside, in the same BUG format every time */
  realityReport(me, other, say, L, subj) {
    const all = audit(this, { talk: this.talk, fps: this.fps }); const want = [...new Set(subj.flatMap((k) => AREA[k] || []))];
    const fs = want.length ? all.filter((f) => want.includes(f.area)) : all; const scope = want.length ? `${subj.join('/')} ka muqabla` : 'Poori game ka muqabla';
    this.last = { kind: 'report', subject: subj[0] || 'general', evidence: `${all.checked || 0} cheezein, ${fs.length} range se bahar` };
    if (!fs.length) {
      say(me, `${scope}: ${all.checked || 0} cheezein asli duniya ke naap se milayin (insaan ka qad, gaadi ki lambai/chaudai/tyre/top speed, banduk ki magazine/reload/nishana, log aur zombie ki raftaar, din ki lambai, deewar/hawa/FPS). Sab asli range ke andar hain.`);
      say(other, 'Range ke andar hone ka matlab "asli jaisa dikhta hai" nahi, sirf "mumkin hai". Jo ajeeb lage uski jagah batao, alag se naapunga.');
      return { lines: L };
    }
    const top = fs.slice(0, 3); let first = null;
    say(me, `${scope}: ${all.checked || 0} cheezein dekhin, ${fs.length} asli duniya ki range se bahar. Sabse zaroori ${top.length}:`);
    for (const f of top) {
      let tk = this.openTicket(f.key);
      if (!tk) { tk = this.ticket(f.title, f.area, `${f.measured} (asli ${f.expected})`, 'measured', this.extraOf(f)); if (!first) first = tk; else if (this.onSelfTicket) this.onSelfTicket(tk); }
      say(this.ownerOf(f.area), formatFinding(f, tk.id));
    }
    if (fs.length > top.length) say(me, `Baaqi ${fs.length - top.length} masle Journal (J) mein ticket ban gaye hain; "masle" likho to list.`);
    say(other, 'Jo gaadi ya banduk jaan-boojh kar tez/halki rakhi ho wo "game ke liye theek" ho sakti hai; tum batao kaun sa asli jaisa chahiye.');
    return first ? { lines: L, ticket: first } : { lines: L };
  }

  listTickets(me, other, say, L) {
    const open = this.tickets.filter((x) => x.status !== 'done'); const fixed = this.tickets.filter((x) => x.status === 'fixed-live').length;
    if (!open.length) { say(me, 'Abhi koi khula masla nahi.'); return { lines: L }; }
    const sevRank = { high: 0, medium: 1, low: 2 }; const shown = open.slice().sort((a, b) => (sevRank[a.severity] ?? 3) - (sevRank[b.severity] ?? 3) || b.id - a.id).slice(0, 5);
    say(me, `${open.length} khule masle${fixed ? `, ${fixed} maine khud theek kiye` : ''}. Sabse zaroori ${shown.length}:`);
    for (const x of shown) say(me, `#${x.id} [${(x.severity || '?').toUpperCase()}] ${x.area || x.subject}: ${x.text}${x.measured ? ` | naapa ${x.measured}` : ''}${x.expected ? ` | asli ${x.expected}` : ''} | ${x.status}${x.pos ? ` @ ${x.pos.x}, ${x.pos.z}` : ''}`);
    say(other, `Khud-jaanch ${this.selfStats.runs} baar chali (aakhri baar ${this.selfStats.lastChecked} cheezein). Naya masla milte hi pin par laal bindi aati hai.`);
    this.last = { kind: 'tickets', subject: 'general', evidence: `${open.length} khule` };
    return { lines: L };
  }

  /** "lab dikhao" / "gaadi ke paas le chalo": a beacon marks the real spot and (for things that stay still) the partner walks there */
  showTarget(me, other, t, say, L, measure) {
    const hit = TARGET.find(([, rx]) => rx.test(t)); if (!hit) return null;
    const kind = hit[0], h = this.hero.position, st = this.story; let pos = null, label = '', extra = '', moving = false, subject = 'general';
    const nearest = (arr, get) => { let b = null, bd = 1e9; for (const o of arr) { const p = get(o); if (!p) continue; const d = Math.hypot(p.x - h.x, p.z - h.z); if (d < bd) { bd = d; b = o; } } return b; };
    if (kind === 'lab') { if (st.lab) pos = st.lab; label = 'Lab'; subject = 'mission'; }
    else if (kind === 'armory') { if (st.armory && st.armory.pos) pos = st.armory.pos; label = 'Armory (gun shop)'; subject = 'weapon'; }
    else if (kind === 'crate') { const c = nearest(st.items.items.filter((i) => i.kind === 'crate'), (i) => i); if (c) { pos = c; label = String(c.label || 'Crate').split(' (')[0]; } else label = 'Crate'; subject = 'mission'; }
    else if (kind === 'vehicle') { const v = nearest((this.vehicles && this.vehicles.vehicles) || [], (o) => o.pos); if (v) { pos = v.pos; label = (v.info && v.info.name) || v.type; extra = vehicleCompare(v); } else label = 'Gaadi'; subject = 'vehicle'; }
    else if (kind === 'zombie') { const z = nearest(this.zombies.zombies.filter((q) => q.state !== 'dead' && !q.remove && q.pos), (o) => o.pos); if (z) { pos = z.pos; label = 'Sabse paas zombie'; extra = personCompare('Zombie', z.root); moving = true; } else label = 'Zombie'; subject = 'zombie'; }
    else if (kind === 'npc') { const n = nearest(this.townsfolk.npcs.filter((q) => !q.inside && q.group && q.group.visible), (o) => o.pos); if (n) { pos = n.pos; label = `Banda (${n.role || 'log'})`; extra = personCompare('Banda', n.group); moving = true; } else label = 'Banda'; subject = 'npc'; }
    else if (kind === 'house') { const c = this.getCity && this.getCity(); const hs = c && c.homesNear ? c.homesNear(h.x, h.z, 90) : []; const q = nearest(hs, (o) => o); if (q) { pos = q; label = `Ghar (${q.type || 'ghar'})`; } else label = 'Ghar'; subject = 'building'; }
    if (!pos) { say(me, `${label} abhi paas mein nahi mila (ya level mein nahi hai). Thoda ghoom kar dobara poochho.`); this.last = { kind: 'show', subject }; return { lines: L }; }
    const P = me === 'apex' ? this.apex : this.goku;
    if (this._beacon) { try { this.story.items.remove(this._beacon); } catch (_) { /* already gone */ } this._beacon = null; }
    this._beacon = this.story.items.add({ kind: 'beacon', x: pos.x, z: pos.z, label, ttl: moving ? 25 : 60, radius: 3, beamH: 45, color: 0x6ad0ff });
    const going = !moving && P && P.ready && P.command && P.command({ type: 'goto', x: pos.x, z: pos.z });
    say(me, `${label}: ${this.dirOf(pos.x, pos.z)}. ${moving ? 'Yeh chalta rehta hai, neeli roshni abhi wali jagah par hai.' : going ? 'Main aage chal raha/rahi hoon, neeli roshni ki lakeer follow karo.' : 'Neeli roshni ki lakeer dekho.'}`);
    if (extra) say(me, `Asli duniya se: ${extra}`);
    if (measure && (subject === 'vehicle' || subject === 'npc' || subject === 'zombie' || subject === 'building')) { const d = this.diagnose(subject); for (const l of d.lines.slice(0, 1)) say(other, l); }
    else say(other, kind === 'zombie' ? 'Door se dekho, paas mat jao jab tak ready na ho.' : 'Chalo, saath chalte hain.');
    this.last = { kind: 'show', subject, evidence: extra || `${label} ${this.dirOf(pos.x, pos.z)}` };
    return { lines: L };
  }

  /** runs by itself (start, dawn, dusk, every few game hours): measure, heal what is safe, open tickets for the rest, light the red dot */
  selfTest(why) {
    const fs = audit(this, { talk: this.talk, fps: this.fps }); const st = this.selfStats; st.runs++; st.lastChecked = fs.checked || 0; st.lastAt = { day: this.story.s.day, hour: +this.weather.hour.toFixed(1), why };
    const fresh = []; let healed = 0;
    for (const f of fs) {
      if (f.key.startsWith('item:float:')) {   // safe self-heal: put the item back on the ground
        const it = this.story.items.items.find((i) => f.where && Math.round(i.x) === f.where.x && Math.round(i.z) === f.where.z && i.kind !== 'beacon');
        if (it && it.group && this.story.items.groundAt) { it.group.position.y = this.story.items.groundAt(it.x, it.z, this.hero.position.y); healed++; st.healed++; this.ticket(`${f.title} (khud theek kiya)`, 'world', `${f.measured}`, 'fixed-live', { ...this.extraOf(f), expected: f.expected }); continue; }
      }
      if (this.openTicket(f.key)) continue;
      if (fresh.length >= 8) continue;
      const tk = this.ticket(f.title, f.area, `${f.measured} (asli ${f.expected})`, 'found', { ...this.extraOf(f), source: 'self-test' }); fresh.push(tk); st.found++;
      if (this.onSelfTicket) this.onSelfTicket(tk);
      const at = f.where ? new THREE.Vector3(f.where.x, 0, f.where.z) : this.hero.position.clone();
      if (this.goku && this.goku.note) this.goku.note('reality_' + f.area, `${f.title} | naapa ${f.measured} | asli ${f.expected}`, at);   // this is what lights the red dot on the pin
    }
    if ((fresh.length || healed) && this.talk && this.talk.scene) {
      const bits = []; if (fresh.length) bits.push(`${fresh.length} naya masla (${fresh[0].text})`); if (healed) bits.push(`${healed} cheez maine khud zameen par rakhi`);
      this.talk.scene([['goku', `Khud-jaanch (${why === 'start' ? 'game shuru' : why === 'dawn' ? 'subah' : why === 'dusk' ? 'shaam' : 'baari'}): ${st.lastChecked} cheezein asli duniya se milayin, ${bits.join(', ')}.`], ['apex', 'Pin par laal bindi dekho; chat mein "report" ya "masle" likho.']]);
    }
    return { findings: fs, fresh, healed };
  }

  frustrated(me, other, say, L) {
    const open = this.tickets.filter((x) => x.status !== 'done'); const top = open[open.length - 1];
    say(me, `Samajh gaya, sabr. Abhi ${open.length} khule masle hain${top ? `; sabse naya #${top.id} (${top.subject})` : ''}.`);
    say(other, 'Hum ne jo naapa wo sach likha. Jo galat dikhe uska jagah ke saath bata do, wahi pehle theek hoga.');
    say(me, 'Sabse pehle kaun sa theek karun: gaadi, log, ya graphics?'); this.last = { kind: 'frustrated', subject: 'general' };
    return { lines: L };
  }

  answer(me, other, t, subj, say) {
    const st = this.story, s = st.s;
    if (/zombie|zombi/.test(t) && /(kitne|kitna|how many|count)/.test(t)) { say(me, `${this.zombieCount()} zombie zinda hain, ${this.zombieCount(30)} 30 meter ke andar.`); say(other, `Raat ko ye ginti badh jati hai (abhi ${this.phaseNow()}).`); return true; }
    if (/(log|npc|ncp|banda|aadmi)/.test(t) && /(kitne|kahan|kya kar|kaam)/.test(t)) { const r = this.townsfolk.rolesToday ? this.townsfolk.rolesToday() : []; say(me, `${this.townsfolk.npcs.length} log hain. ${r.slice(0, 4).map((x) => `${x.role} (${x.duty})`).join('; ') || 'abhi koi nahi'}.`); say(other, 'Kal sab ke kaam badal jayenge.'); return true; }
    if (/(paise|cash|dollar|\$|paisa)/.test(t)) { say(me, `Tere paas $${this.wallet ? this.wallet.cash : 0} hain. Zombie ke baad +$8, ilaaj ke baad +$60, mission ke baad zyada.`); return true; }
    if (/(gaadi|car|vehicle|bike)/.test(t)) { const vs = (this.vehicles && this.vehicles.vehicles) || []; const by = {}; vs.forEach((v) => { by[v.info.name] = (by[v.info.name] || 0) + 1; }); say(me, `${vs.length} gaadiyan hain: ${Object.entries(by).map(([k, v]) => `${k} x${v}`).join(', ')}.`); say(other, 'Gaadi ke paas jao aur CAR/Y dabao.'); return true; }
    if (/(din|raat|night|day)/.test(t)) { this.timeInfo(me, say); return true; }
    if (/(lab|crate|saman|dawai|armory|dukaan|shop)/.test(t)) { this.whereInfo(me, other, say); return true; }
    if (/(mission|quest)/.test(t)) { this.statusInfo(me, other, say); return true; }
    if (subj.length) { const k = subj[0]; const d = this.diagnose(k); if (d.lines.length) { say(me, d.lines[0]); say(other, pick(OPINION[k] || OPINION.general)); this.last = { kind: 'info', subject: k, evidence: d.evidence }; return true; } }
    void s; return false;
  }
}
