// In-game GOKU chat: a small pin (with a red dot when GOKU has something new) and a 2-page chat panel (page 1 GOKU, page 2 APEX).
// Open it by: typing C H A T while playing, tapping the pin (phones), or opening the game with ?chat=1.
//
// HONEST LIMITS (also written in the chat itself, so nobody is fooled):
//   - This is NOT a live AI. The partners understand a fixed list of commands (follow, hold, come, status, night, day, goto ...) and DO them in the game.
//   - Any other sentence is saved in an inbox (localStorage, and sent to the sign-in server when one is configured). The real GOKU
//     (the QA agent / Claude) reads that inbox when it is online and answers through the FEED (goku_feed.json): each entry there is a
//     real fix or report. New entries (and new glitches the in-game GOKU noted itself) light the red dot on the pin.
import { assetUrl } from '../utils/assetUrl.js';

const K_CHAT = 'oz_chat_v1', K_INBOX = 'oz_inbox_v1', K_SEEN = 'oz_feed_seen_v1', K_NOTES = 'oz_notes_seen_v1';
const lsGet = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v == null ? d : v; } catch (_) { return d; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (_) { /* storage may be blocked */ } };
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

const WHO = {
  goku: { name: 'GOKU', color: '#7cf0b4', blurb: 'Tester + partner. Sawal, masla, kaam likho: "report", "lab dikhao", "masle". Live AI nahi.' },
  apex: { name: 'APEX', color: '#ffb870', blurb: 'Lab + logon wali partner. GOKU ke saath baat karti hai, antidote banati hai. Live AI nahi.' }
};

export class GokuChat {
  /** @param {{goku, apex, weather, input, onOpen?, onClose?}} deps */
  constructor(deps) {
    Object.assign(this, deps);
    this.page = 0; this.open = false; this.feed = []; this.seen = new Set(lsGet(K_SEEN, []));
    this.chat = lsGet(K_CHAT, { goku: [], apex: [] }); this.inbox = lsGet(K_INBOX, []);
    this.notesSeen = lsGet(K_NOTES, null); if (this.notesSeen == null) { this.notesSeen = this.goku ? this.goku.notesList.length : 0; lsSet(K_NOTES, this.notesSeen); }
    this.typed = ''; this.typedAt = 0;
    this.build(); this.bindKeys(); this.pollNotes();
    this.loadFeed();
    window.__OZ_INBOX = Object.freeze({ list: () => this.inbox.map((m) => ({ ...m })), clear: () => { this.inbox = []; lsSet(K_INBOX, this.inbox); } });
    try { if (new URLSearchParams(location.search).get('chat') === '1') this.show(); } catch (_) { /* ignore */ }
  }

  // ------------------------------------------------------------------ DOM
  build() {
    const pin = document.createElement('button');
    pin.id = 'gc-pin'; pin.type = 'button'; pin.setAttribute('aria-label', 'GOKU chat'); pin.innerHTML = '<span class="gc-pin-g">G</span><span class="gc-dot" hidden></span>';
    pin.addEventListener('click', () => (this.open ? this.hide() : this.show()));
    pin.addEventListener('touchstart', (e) => e.stopPropagation(), { passive: true });
    document.body.appendChild(pin); this.pin = pin; this.dot = pin.querySelector('.gc-dot');

    const p = document.createElement('div'); p.id = 'gc-panel'; p.hidden = true;
    p.innerHTML = `
      <div class="gc-head">
        <button type="button" class="gc-nav" data-nav="-1" aria-label="Pichla page">&#8249;</button>
        <div class="gc-title"><b id="gc-title">GOKU</b><span id="gc-dots"><i class="on"></i><i></i></span></div>
        <button type="button" class="gc-nav" data-nav="1" aria-label="Agla page">Next &#8250;</button>
        <button type="button" class="gc-x" aria-label="Band karo">&#10005;</button>
      </div>
      <div class="gc-view"><div class="gc-track">
        ${['goku', 'apex'].map((w) => `
        <section class="gc-page" data-who="${w}">
          <div class="gc-blurb" style="--c:${WHO[w].color}">${esc(WHO[w].blurb)}</div>
          ${w === 'goku' ? '<div class="gc-feed" id="gc-feed"></div>' : ''}
          <div class="gc-log" id="gc-log-${w}"></div>
          <div class="gc-chips">${(w === 'goku' ? ['report', 'masle', 'lab dikhao', 'gaadi dikhao', 'follow', 'explore', 'hold', 'come', 'kaam kya hai', 'antidote', 'night', 'day', 'export', 'help'] : ['report', 'zombie dikhao', 'banda dikhao', 'follow', 'hold', 'come', 'antidote', 'lab kahan hai', 'help']).map((c) => `<button type="button" data-cmd="${c}">${c}</button>`).join('')}</div>
          <form class="gc-form" data-who="${w}"><input type="text" autocomplete="off" autocapitalize="off" spellcheck="false" maxlength="240" placeholder="${WHO[w].name} ko likho..." enterkeyhint="send"><button type="submit">Bhejo</button></form>
        </section>`).join('')}
      </div></div>
      <div class="gc-export" hidden><div class="gc-export-note">Yeh poori chat + masle hain. "Copy" dabao aur Claude ke chat mein paste karo.</div><textarea readonly spellcheck="false"></textarea><div class="gc-export-btns"><button type="button" class="gc-copy">Copy</button><button type="button" class="gc-selall">Sab select</button><button type="button" class="gc-export-x">Band</button></div></div>`;
    document.body.appendChild(p); this.panel = p; this.track = p.querySelector('.gc-track');
    p.querySelector('.gc-x').addEventListener('click', () => this.hide());
    p.querySelector('.gc-export-x').addEventListener('click', () => { p.querySelector('.gc-export').hidden = true; });
    p.querySelector('.gc-copy').addEventListener('click', () => this.copyExport());
    p.querySelector('.gc-selall').addEventListener('click', () => this.selectExport());
    { const ta = p.querySelector('.gc-export textarea'); for (const ev of ['keydown', 'keyup', 'keypress']) ta.addEventListener(ev, (e) => e.stopPropagation()); ta.addEventListener('focus', () => { try { ta.setSelectionRange(0, ta.value.length); } catch (_) { /* ignore */ } }); }
    p.querySelectorAll('.gc-nav').forEach((b) => b.addEventListener('click', () => this.go(this.page + Number(b.dataset.nav))));
    p.querySelectorAll('.gc-chips button').forEach((b) => b.addEventListener('click', () => { const who = b.closest('.gc-page').dataset.who; this.submit(who, b.dataset.cmd); }));
    p.querySelectorAll('.gc-form').forEach((f) => {
      f.addEventListener('submit', (e) => { e.preventDefault(); const i = f.querySelector('input'); const v = i.value.trim(); i.value = ''; if (v) this.submit(f.dataset.who, v); });
      f.querySelector('input').addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Escape') this.hide(); });   // typing here must not move the hero
      f.querySelector('input').addEventListener('keyup', (e) => e.stopPropagation());
    });
    // swipe between the two pages
    let sx = null;
    p.querySelector('.gc-view').addEventListener('touchstart', (e) => { sx = e.touches[0].clientX; }, { passive: true });
    p.querySelector('.gc-view').addEventListener('touchend', (e) => { if (sx == null) return; const dx = e.changedTouches[0].clientX - sx; sx = null; if (Math.abs(dx) > 60) this.go(this.page + (dx < 0 ? 1 : -1)); }, { passive: true });
    for (const w of ['goku', 'apex']) { if (!this.chat[w] || !this.chat[w].length) this.say(w, 'them', this.intro(w), true); this.renderLog(w); }
    this.go(0, true);
  }

  intro(w) {
    return w === 'goku'
      ? 'Salaam! Main GOKU hoon. Sach: main live AI nahi, par Roman Urdu/Hindi/English samajhta hoon. Sawal poochho, masla batao (main naap kar asli duniya se milata hoon aur ticket banata hoon), ya kaam do: "lab dikhao", "gaadi dikhao" (main le chalta hoon), "report" (poori game ka muqabla), "masle" (khule masle). Jo main khud nahi kar sakta (code badalna) wo inbox mein jata hai jahan asli GOKU (Claude) padhta hai. "help" likho to commands.'
      : 'Main APEX hoon. Lab mein antidote banati hoon aur zombies scan karti hoon; GOKU aur main aapas mein baat bhi karte hain. "antidote" ya "lab kahan hai" likho.';
  }

  // ------------------------------------------------------------------ show / hide / pages
  show() {
    this.open = true; this.panel.hidden = false; this.pin.classList.add('on');
    try { if (document.pointerLockElement) document.exitPointerLock(); } catch (_) { /* ignore */ }
    this.input?.keys?.clear?.();
    this.markSeen();
    this.renderFeed();
    setTimeout(() => this.panel.querySelectorAll('.gc-page')[this.page].querySelector('input')?.focus({ preventScroll: true }), 60);
    this.onOpen && this.onOpen();
  }
  hide() { this.open = false; this.panel.hidden = true; this.pin.classList.remove('on'); document.activeElement?.blur?.(); this.onClose && this.onClose(); }
  go(i, instant = false) {
    this.page = Math.max(0, Math.min(1, i));
    this.track.style.transition = instant ? 'none' : '';
    this.track.style.transform = `translateX(${-50 * this.page}%)`;
    const w = this.page ? 'apex' : 'goku';
    this.panel.querySelector('#gc-title').textContent = WHO[w].name; this.panel.querySelector('#gc-title').style.color = WHO[w].color;
    this.panel.querySelectorAll('#gc-dots i').forEach((d, k) => d.classList.toggle('on', k === this.page));
    this.panel.querySelector('[data-nav="-1"]').style.visibility = this.page ? 'visible' : 'hidden';
    this.panel.querySelector('[data-nav="1"]').style.visibility = this.page ? 'hidden' : 'visible';
    const log = this.panel.querySelector('#gc-log-' + w); if (log) log.scrollTop = log.scrollHeight;
  }

  // ------------------------------------------------------------------ keys: type C H A T
  bindKeys() {
    window.addEventListener('keydown', (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const t = e.target; if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
      if (this.open && e.code === 'Escape') { this.hide(); return; }
      const now = e.timeStamp;   // when the key was pressed, not when this handler ran (a slow frame can delay the handler by seconds)
      if (now - this.typedAt > 2500) this.typed = '';
      this.typedAt = now;
      if (e.code.startsWith('Key')) {
        // C = crouch and H = holster are game keys: remember how things were before the first letter, and put them back once CHAT is complete
        if (e.code === 'KeyC' && !this.typed) this.before = { crouch: this.hero ? this.hero.isCrouching : null, equipped: this.combat ? this.combat.equipped : null };
        this.typed = (this.typed + e.code.slice(3)).slice(-4);
      }
      if (this.typed === 'CHAT' && !this.open) {
        this.typed = '';
        const b = this.before; this.before = null;
        const restore = () => {
          if (!b) return;
          try { if (this.hero && b.crouch != null && this.hero.isCrouching !== b.crouch) this.hero.setCrouchState(b.crouch); } catch (_) { /* ignore */ }
          if (this.combat && b.equipped != null) this.combat.equipped = b.equipped;
        };
        restore();                                                      // now, and again after the game has used up the key presses it may still hold
        requestAnimationFrame(() => requestAnimationFrame(() => { restore(); }));
        this.show();
      }
    }, true);
  }

  // ------------------------------------------------------------------ messages
  say(w, from, text, silent = false) {
    (this.chat[w] || (this.chat[w] = [])).push({ from, text, t: Date.now() });
    if (this.chat[w].length > 80) this.chat[w].shift();
    lsSet(K_CHAT, this.chat);
    if (!silent) this.renderLog(w);
  }
  renderLog(w) {
    const el = this.panel.querySelector('#gc-log-' + w); if (!el) return;
    el.innerHTML = this.chat[w].map((m) => `<div class="gc-msg ${m.from === 'me' ? 'me' : 'them'}${/^(GOKU: |APEX: )?BUG\b/.test(m.text) ? ' bug' : ''}" style="--c:${WHO[w].color}">${esc(m.text).replace(/\n/g, '<br>')}</div>`).join('');
    el.scrollTop = el.scrollHeight;
  }

  /** @returns {string|null} the reply, or null when the text is not a command (then it goes to the inbox) */
  runCommand(w, raw) {
    const text = raw.trim().toLowerCase(), [c0, ...args] = text.split(/\s+/);
    const P = w === 'goku' ? this.goku : this.apex; if (!P) return 'Main abhi game mein load nahi hui.';
    const alias = { saath: 'follow', follow: 'follow', ruk: 'hold', hold: 'hold', ghoom: 'explore', explore: 'explore', aao: 'come', come: 'come', halat: 'status', status: 'status', raat: 'night', night: 'night', din: 'day', day: 'day', help: 'help', madad: 'help', goto: 'goto', notes: 'notes', time: 'time', waqt: 'time' };
    const c = alias[c0]; if (!c) return null;
    if (c === 'help') return w === 'goku'
      ? 'Commands: follow, explore, hold, come, status, notes, night / day, time, goto X Z. Baaqi likh kar bolo: "lab dikhao", "gaadi dikhao", "report", "masle", ya masla batao (jagah ke saath).'
      : 'Commands: follow, hold, come, status.';
    if (c === 'follow' || c === 'hold' || (c === 'explore' && w === 'goku')) { P.command({ type: c }); return c === 'follow' ? 'Theek hai, saath chal rahi/raha hoon.' : c === 'hold' ? 'Ruk gaya/gayi.' : 'Ghoom kar dekhta hoon, glitch mile to note karunga.'; }
    if (c === 'explore') return 'Main ghoom nahi sakti abhi, sirf GOKU ghoomta hai. Follow/hold kar sakti hoon.';
    if (c === 'come') { P.placeNearHero(); return 'Aa gayi/gaya.'; }
    if (c === 'status') { const s = P.status(); return `${WHO[w].name}: mode ${s.mode}, ${Math.round(s.stats.metersWalked)} m chala, zombie hits ${s.stats.zombieHits}, atka ${s.stats.stuckEvents} baar${w === 'goku' ? `, notes ${s.notes}` : ''}.`; }
    if (w === 'apex') return null;
    if (c === 'notes') { const n = this.goku.notesList.slice(-5); return n.length ? 'Aakhri notes:\n' + n.map((x) => `• ${x.type} (${x.x}, ${x.z}) ${x.detail}`).join('\n') : 'Abhi tak koi glitch note nahi kiya.'; }
    if (c === 'night' || c === 'day') { if (!this.weather) return 'Mausam system abhi nahi mila.'; this.weather.setHour(c === 'night' ? 22 : 11); return c === 'night' ? 'Raat kar di (22:00).' : 'Din kar diya (11:00).'; }
    if (c === 'time') { const h = this.weather ? this.weather.hour : null; return h == null ? 'Waqt nahi pata.' : `Abhi game mein ${String(Math.floor(h)).padStart(2, '0')}:${String(Math.floor((h % 1) * 60)).padStart(2, '0')} hai.`; }
    if (c === 'goto') { const x = Number(args[0]), z = Number(args[1]); if (!Number.isFinite(x) || !Number.isFinite(z)) return 'Aise likho: goto 120 -40'; this.goku.command({ type: 'goto', x, z }); return `Ja raha hoon (${x}, ${z}).`; }
    return null;
  }

  submit(w, text) {
    if (/^(export|copy|nakal|chat copy|chat export|save chat)$/i.test(text.trim())) { this.showExport(); return; }
    this.say(w, 'me', text);
    let reply = null;
    try { reply = this.runCommand(w, text); } catch (e) { reply = 'Command chalate waqt galti: ' + (e && e.message); }
    if (reply != null) { this.say(w, 'them', reply); return; }
    if (this.brain) {
      let out = null;
      try { out = this.brain.handle(w, text); } catch (e) { out = { lines: [{ w, text: 'Samajhne mein galti: ' + (e && e.message) }] }; }
      if (out.ticket) this.queueInbox(w, text, out.ticket);
      this.deliver(out.lines); return;
    }
    this.queueInbox(w, text, null);
    this.say(w, 'them', `Likh liya (inbox #${this.inbox.length}). Yeh command nahi hai; asli GOKU online hone par padhega.`);
  }

  /** everything the player asked + what came back + open tickets, as plain text to paste to the real GOKU (Claude).
   *  The chat lives only in this browser, so this is the way it reaches Claude. */
  buildExport() {
    const L = []; const cut = (t, n) => { t = String(t).replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n - 1) + '…' : t; };
    const when = this.weather ? `${String(Math.floor(this.weather.hour)).padStart(2, '0')}:${String(Math.floor((this.weather.hour % 1) * 60)).padStart(2, '0')}` : '?';
    L.push(`OPERATION ZERO chat export | game time ${when} | ${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC`);
    let unclear = 0, nQ = 0;
    for (const w of ['goku', 'apex']) {
      const log = this.chat[w] || []; L.push('', `== ${WHO[w].name} page: tumhare sawal aur jawab ==`);
      for (let i = 0; i < log.length; i++) {
        if (log[i].from !== 'me') continue; nQ++;
        const a = []; for (let j = i + 1; j < log.length && log[j].from !== 'me' && a.length < 3; j++) a.push(cut(log[j].text, 180));
        const bad = a.some((x) => /Poori tarah samajh nahi paya|samajh nahi/i.test(x)); if (bad) unclear++;
        L.push(`Q${bad ? ' [SAMAJH NAHI AAYA]' : ''}: ${cut(log[i].text, 240)}`); for (const x of a) L.push('   A: ' + x);
      }
    }
    L.push('', `== Kul ${nQ} sawal, ${unclear} samajh nahi aaye ==`);
    const tk = (this.brain && this.brain.tickets) || [];
    L.push('', `== Masle / tickets (${tk.length}) ==`);
    for (const t of tk.slice(-40)) L.push(`#${t.id} [${(t.severity || '-').toUpperCase()}] ${t.area || t.subject}${t.unclear ? ' [samajh nahi aaya]' : ''} ${t.status}: ${cut(t.text, 160)}${t.measured ? ` | naapa ${cut(t.measured, 80)}` : ''}${t.expected ? ` | asli ${cut(t.expected, 60)}` : ''}${t.pos ? ` @ ${t.pos.x},${t.pos.z}` : ''}`);
    const st = this.brain && this.brain.selfStats; if (st) L.push('', `== Khud-jaanch: ${st.runs} baar, ${st.found} masle mile, ${st.healed} khud theek, aakhri baar ${st.lastChecked} cheezein ==`);
    return L.join('\n');
  }
  showExport() {
    const box = this.panel.querySelector('.gc-export'); const ta = box.querySelector('textarea'); ta.value = this.buildExport(); box.hidden = false; ta.scrollTop = 0;
    box.querySelector('.gc-export-note').textContent = 'Yeh poori chat + masle hain. "Copy" dabao aur Claude ke chat mein paste karo.';
  }
  selectExport() {
    const box = this.panel.querySelector('.gc-export'), ta = box.querySelector('textarea'), note = box.querySelector('.gc-export-note');
    ta.readOnly = false; ta.focus(); try { ta.setSelectionRange(0, ta.value.length); ta.select(); } catch (_) { /* ignore */ } ta.readOnly = true;
    note.textContent = 'Sab select ho gaya. Ab text par dabaye rakho (phone) ya Ctrl+C dabao, phir "Copy" / "Paste" chuno.';
  }
  copyExport() {
    const box = this.panel.querySelector('.gc-export'), ta = box.querySelector('textarea'), note = box.querySelector('.gc-export-note');
    const done = (ok) => { note.textContent = ok ? 'Copy ho gaya. Ab Claude ke chat mein paste karo.' : 'Copy nahi hua: text par dabao, sab select karo aur khud copy karo.'; };
    const fallback = () => { try { ta.readOnly = false; ta.focus(); ta.setSelectionRange(0, ta.value.length); ta.select(); const ok = document.execCommand('copy'); ta.readOnly = true; done(ok); } catch (_) { ta.readOnly = true; done(false); } };
    try { if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(ta.value).then(() => done(true), fallback); else fallback(); } catch (_) { fallback(); }
  }

  /** the partners speak one after another (bubble above their head + both chat pages) */
  deliver(lines) {
    lines.forEach((l, i) => setTimeout(() => { if (this.talk && this.talk.say && this.talk.goku && this.talk.goku.ready) this.talk.say(l.w, l.text); else { for (const page of ['goku', 'apex']) this.say(page, 'them', page === l.w ? l.text : `${WHO[l.w].name}: ${l.text}`); } }, 250 + i * 1400));
  }

  queueInbox(w, text, ticket) {
    const m = { id: Date.now().toString(36), t: new Date().toISOString(), to: w, text: ticket ? `[ticket #${ticket.id} ${ticket.subject} @ ${ticket.pos.x},${ticket.pos.z} day ${ticket.day}${ticket.evidence ? ' | measured: ' + ticket.evidence : ''}${ticket.expected ? ' | real-world: ' + ticket.expected : ''}${ticket.diff ? ' | diff: ' + ticket.diff : ''}${ticket.severity ? ' | severity: ' + ticket.severity : ''}${ticket.fix ? ' | suggested fix: ' + ticket.fix : ''}${ticket.source ? ' | source: ' + ticket.source : ''}] ${text}` : text, status: 'queued' };
    this.inbox.push(m); if (this.inbox.length > 200) this.inbox.shift(); lsSet(K_INBOX, this.inbox);
    this.sendToServer(m);
  }

  /** best effort: when a server address is configured the message also goes there (the server stores it for the real GOKU) */
  async sendToServer(m) {
    try {
      const cfg = await fetch(assetUrl('/online.config.json')).then((r) => r.json()).catch(() => null);
      if (!cfg || !cfg.apiBase) return;
      const token = (() => { try { return localStorage.getItem('oz_token') || ''; } catch (_) { return ''; } })();
      const r = await fetch(cfg.apiBase.replace(/\/$/, '') + '/inbox', { method: 'POST', headers: { 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}) }, body: JSON.stringify(m) });
      if (r.ok) { m.status = 'sent'; lsSet(K_INBOX, this.inbox); }
    } catch (_) { /* offline: stays queued */ }
  }

  // ------------------------------------------------------------------ feed + red dot
  async loadFeed() {
    try {
      const r = await fetch(assetUrl('/goku_feed.json')); if (!r.ok) throw new Error(String(r.status));
      const j = await r.json(); this.feed = Array.isArray(j.entries) ? j.entries : [];
    } catch (_) { this.feed = []; }
    this.renderFeed(); this.updateDot();
  }
  unseenFeed() { return this.feed.filter((e) => !this.seen.has(e.id)); }
  renderFeed() {
    const el = this.panel.querySelector('#gc-feed'); if (!el) return;
    if (!this.feed.length) { el.innerHTML = '<div class="gc-feed-empty">Abhi koi naya kaam nahi.</div>'; return; }
    const un = this.unseenFeed().length;
    el.innerHTML = `<details ${un ? 'open' : ''}><summary>Naye kaam (${this.feed.length})${un ? ` · <b>${un} naye</b>` : ''}</summary>` +
      this.feed.slice(0, 12).map((e) => `<div class="gc-fe${this.seen.has(e.id) ? '' : ' new'}"><b>${esc(e.title)}</b><span>${esc(e.date || '')} · ${esc(e.status || '')}</span><p>${esc(e.detail || '')}</p></div>`).join('') + '</details>';
  }
  markSeen() {
    this.feed.forEach((e) => this.seen.add(e.id)); lsSet(K_SEEN, [...this.seen]);
    this.notesSeen = this.goku ? this.goku.notesList.length : 0; lsSet(K_NOTES, this.notesSeen);
    this.updateDot();
  }
  newNotes() { return this.goku ? Math.max(0, this.goku.notesList.length - this.notesSeen) : 0; }
  updateDot() {
    const n = this.unseenFeed().length + this.newNotes();
    this.dot.hidden = n === 0; this.dot.textContent = n > 9 ? '9+' : String(n || '');
    this.pin.classList.toggle('has-new', n > 0);
  }
  pollNotes() { this._poll = setInterval(() => { if (!this.open) this.updateDot(); }, 4000); }
}
