// HUD for the story: toasts (what just happened), a small mission tracker, a context prompt ("E: ..."), and the Journal panel (J or the J pin):
// day/time/cash, current mission, antidote status, GOKU's and APEX's tasks for today, townsfolk jobs today, and the bug tickets.
import { RECIPE, ING } from '../game/Story.js';
import { phaseOf } from '../world/DayPhase.js';
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const hhmm = (h) => `${String(Math.floor(h)).padStart(2, '0')}:${String(Math.floor((h % 1) * 60)).padStart(2, '0')}`;

export class Journal {
  constructor({ story, wallet, weather, townsfolk, brain }) {
    Object.assign(this, { story, wallet, weather, townsfolk, brain }); this.open = false; this.acc = 0; this.toasts = [];
    const q = (h) => { const d = document.createElement('div'); d.innerHTML = h; const e = d.firstElementChild; document.body.appendChild(e); return e; };
    this.toastEl = q('<div id="oz-toasts" aria-live="polite"></div>');
    this.trackEl = q('<div id="oz-tracker" hidden></div>');
    this.promptEl = q('<div id="oz-prompt" hidden></div>');
    this.pin = q('<button id="oz-jpin" type="button" aria-label="Journal"><span>J</span></button>');
    this.panel = q('<div id="oz-journal" hidden><div class="oj-head"><b>Journal</b><button type="button" class="oj-x" aria-label="Band karo">&#10005;</button></div><div class="oj-body"></div></div>');
    this.body = this.panel.querySelector('.oj-body');
    this.pin.addEventListener('click', () => this.toggle()); this.pin.addEventListener('touchstart', (e) => e.stopPropagation(), { passive: true });
    this.panel.querySelector('.oj-x').addEventListener('click', () => this.toggle(false));
    window.addEventListener('keydown', (e) => { const t = e.target; if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return; if (e.code === 'KeyJ' && !e.ctrlKey && !e.metaKey && !e.altKey) this.toggle(); if (e.code === 'Escape' && this.open) this.toggle(false); }, true);
    if (wallet) wallet.onChange((c, d, r) => { if (d > 0 && r) this.toast(`+$${d} (${r})`, 'cash'); });
    this.render();
  }
  toggle(v) { this.open = v === undefined ? !this.open : !!v; this.panel.hidden = !this.open; this.pin.classList.toggle('on', this.open); if (this.open) { try { document.exitPointerLock && document.exitPointerLock(); } catch (_) { /* ignore */ } this.render(); } }
  toast(text, kind = 'info') {
    const el = document.createElement('div'); el.className = 'oz-toast ' + kind; el.textContent = text; this.toastEl.appendChild(el);
    while (this.toastEl.children.length > 3) this.toastEl.firstChild.remove();
    setTimeout(() => el.classList.add('out'), 4200); setTimeout(() => el.remove(), 4800);
  }
  update(dt) {
    this.acc += dt; if (this.acc < 0.4) return; this.acc = 0;
    const st = this.story, c = st.missions.current();
    if (c) { this.trackEl.hidden = false; this.trackEl.innerHTML = `<b>Mission ${c.index + 1}/${c.total}: ${esc(c.title)}</b>` + c.obj.map((o) => `<span class="${o.done ? 'ok' : ''}">${o.done ? '✓' : '•'} ${esc(o.label)}${o.n > 1 ? ` ${o.have}/${o.n}` : ''}</span>`).join(''); }
    else { this.trackEl.hidden = false; this.trackEl.innerHTML = '<b>Saari missions poori</b>'; }
    this.promptEl.hidden = !st.prompt; if (st.prompt) this.promptEl.textContent = st.prompt;
    if (this.open) this.render();
  }
  render() {
    const st = this.story, s = st.s, h = this.weather ? this.weather.hour : 12, c = st.missions.current(), hv = st.have();
    const mark = (ok) => (ok ? '<i class="ok">✓</i>' : '<i>✗</i>');
    const task = (t) => `<div class="oj-t ${t.done ? 'ok' : ''}">${t.done ? '✓' : '•'} ${esc(t.title)} <em>${Math.round(t.progress)}/${t.target} ${esc(t.unit)}</em></div>`;
    const roles = this.townsfolk && this.townsfolk.rolesToday ? this.townsfolk.rolesToday() : [];
    const tickets = this.brain ? this.brain.tickets.slice(-6).reverse() : [];
    this.body.innerHTML = `
      <div class="oj-top"><span>Din <b>${s.day}</b> · ${hhmm(h)} · ${phaseOf(h)}</span><span class="oj-cash">$${this.wallet ? this.wallet.cash : 0}</span></div>
      <h4>Mission</h4>${c ? `<div class="oj-m"><b>${c.index + 1}/${c.total} ${esc(c.title)}</b><p>${esc(c.brief)}</p>${c.obj.map((o) => `<div class="oj-t ${o.done ? 'ok' : ''}">${o.done ? '✓' : '•'} ${esc(o.label)} <em>${o.have}/${o.n}</em></div>`).join('')}</div>` : '<p>Saari missions poori.</p>'}
      <h4>Antidote</h4>
      <div class="oj-a">Namoone ${s.samples}/${RECIPE.samples} ${mark(hv.samples)} · ${ING.base.name} ${mark(hv.base)} · ${ING.catalyst.name} ${mark(hv.catalyst)} · ${ING.stabilizer.name} ${mark(hv.stabilizer)}</div>
      ${s.synth ? `<div class="oj-bar"><i style="width:${Math.round(100 * (1 - s.synth.left / RECIPE.hours))}%"></i></div><div class="oj-small">Lab: ban raha hai, ${s.synth.left.toFixed(1)} ghante baqi (APEX lab ke paas ho)</div>` : `<div class="oj-small">${st.canSynth() ? 'Lab mein E dabao: antidote shuru' : 'Lab ko chahiye: ' + (st.missingText() || '—')}</div>`}
      <div class="oj-a">Dose ${s.doses} · theek hue zombie ${s.cured}${st.lab ? ` · Lab (${Math.round(st.lab.x)}, ${Math.round(st.lab.z)})` : ''}</div>
      <h4>Aaj ka kaam</h4><div class="oj-w goku"><b>GOKU</b>${st.tasks.goku.map(task).join('')}</div><div class="oj-w apex"><b>APEX</b>${st.tasks.apex.map(task).join('')}</div>
      ${roles.length ? `<h4>Aaj logon ka kaam</h4><div class="oj-r">${roles.slice(0, 7).map((r) => `<div>${esc(r.role)} – ${esc(r.duty)}</div>`).join('')}</div>` : ''}
      ${tickets.length ? `<h4>Masle (tickets)</h4><div class="oj-r">${tickets.map((t) => `<div>#${t.id} ${esc(t.subject)} – ${esc(t.text.slice(0, 70))}</div>`).join('')}</div>` : ''}
      <div class="oj-small">Keys: E (lab / zombie ilaaj / baat), J journal, CHAT likho GOKU ke liye</div>`;
  }
}
