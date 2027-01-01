// The gun shop screen: buy guns and ammo, fit attachments, see the stats change, look at the gun in 3D.
// Opened at the ARMORY (E / USE). Pauses the game while open.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { WEAPONS, WEAPON_ORDER, SLOTS, SLOT_LABEL, AMMO, ATTACH_BY_SLOT, attachFor, defaultAttach, statsFor, statBars } from '../game/Guns.js';
import { buildGun } from '../characters/GunModels.js';

const WELCOME_KEY = 'oz_armory_welcome_v1';
const WELCOME_CASH = 500;
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const AMMO_USERS = (type) => WEAPON_ORDER.filter((id) => WEAPONS[id].ammo === type).map((id) => WEAPONS[id].name.split(' ')[0]).join(', ');

export class GunShop {
  constructor({ loadout, wallet, combat, story }) {
    Object.assign(this, { loadout, wallet, combat, story });
    this.open = false; this.sel = loadout.current; this.tab = 'guns'; this.trial = {}; this.hov = null; this.msgText = ''; this.pv = null;
    const d = document.createElement('div');
    d.id = 'oz-shop'; d.hidden = true;
    d.innerHTML = `<div class="sh-wrap">
      <div class="sh-top"><b>ARMORY</b><span class="sh-cash"></span><button type="button" class="sh-x" data-act="close" aria-label="Band karo">&#10005; Band</button></div>
      <div class="sh-tabs"><button type="button" data-act="tab" data-v="guns">Bandooken</button><button type="button" data-act="tab" data-v="ammo">Goli</button></div>
      <div class="sh-body">
        <div class="sh-list"></div>
        <div class="sh-mid"><div class="sh-view"></div><div class="sh-name"></div><div class="sh-actions"></div><div class="sh-msg" aria-live="polite"></div></div>
        <div class="sh-right"><div class="sh-bars"></div><div class="sh-slots"></div></div>
      </div></div>`;
    document.body.appendChild(d);
    this.root = d;
    this.el = { cash: d.querySelector('.sh-cash'), list: d.querySelector('.sh-list'), view: d.querySelector('.sh-view'), name: d.querySelector('.sh-name'), actions: d.querySelector('.sh-actions'), msg: d.querySelector('.sh-msg'), bars: d.querySelector('.sh-bars'), slots: d.querySelector('.sh-slots'), tabs: d.querySelector('.sh-tabs') };
    d.addEventListener('click', (e) => this.onClick(e));
    d.addEventListener('pointerover', (e) => { const c = e.target.closest && e.target.closest('[data-slot]'); const h = c ? { slot: c.dataset.slot, id: c.dataset.id } : null; if (JSON.stringify(h) !== JSON.stringify(this.hov)) { this.hov = h; this.renderBars(); } });
    d.addEventListener('pointerleave', () => { if (this.hov) { this.hov = null; this.renderBars(); } });
    window.addEventListener('keydown', (e) => { if (this.open && e.code === 'Escape') { e.preventDefault(); this.hide(); } });
    wallet.onChange(() => { if (this.open) this.renderCash(); });
  }

  // ---------------------------------------------------------------- open / close
  show() {
    if (this.open) return;
    this.open = true; this.root.hidden = false; document.body.classList.add('shop-open');
    try { if (document.pointerLockElement) document.exitPointerLock(); } catch (_) { /* ignore */ }
    let first = false; try { first = !localStorage.getItem(WELCOME_KEY); if (first) localStorage.setItem(WELCOME_KEY, '1'); } catch (_) { /* private mode */ }
    if (first) { this.wallet.add(WELCOME_CASH, 'armory welcome'); this.say(`Armory ne pehli baar ke liye $${WELCOME_CASH} credit diya. Kharid lo!`, 'good'); }
    if (!this.loadout.has(this.sel)) this.sel = this.loadout.current;
    this.renderAll(); this.startPreview();
  }
  hide() {
    if (!this.open) return;
    this.open = false; this.root.hidden = true; document.body.classList.remove('shop-open');
    this.stopPreview(); this.combat.updateAmmoHUD(); this.combat.renderHudStatic();
  }

  // ---------------------------------------------------------------- rules
  unlocked(tier) { return !tier || tier <= 1 || !!(this.story && this.story.s && this.story.s.unlocks && this.story.s.unlocks.includes('armory_' + tier)); }
  att(id = this.sel) { return this.loadout.has(id) ? this.loadout.gun(id).att : (this.trial[id] || defaultAttach()); }
  say(t, kind = '') { this.msgText = t; this.msgKind = kind; if (this.el) { this.el.msg.textContent = t; this.el.msg.className = 'sh-msg ' + kind; } }
  count(key) { const s = this.story && this.story.s; if (s) { s.totals[key] = (s.totals[key] || 0) + 1; if (this.story.save) this.story.save(); } }

  buyGun(id) {
    const w = WEAPONS[id];
    if (this.loadout.has(id)) return;
    if (!this.unlocked(w.tier)) return this.say(`${w.name} abhi locked hai: mission se armory_${w.tier} unlock hota hai.`, 'bad');
    if (!this.wallet.spend(w.price, 'gun ' + id)) return this.say(`Paise kam hain (chahiye $${w.price}, tere paas $${this.wallet.cash}).`, 'bad');
    this.loadout.giveWeapon(id);
    const trial = this.trial[id];
    if (trial) for (const slot of SLOTS) if (trial[slot] && this.loadout.ownsAtt(slot, trial[slot])) this.loadout.setAttach(id, slot, trial[slot]);
    delete this.trial[id];
    this.count('gunsBought');
    this.combat.renderHudStatic();
    this.say(`${w.name} kharid li. Slot ${this.loadout.order.indexOf(id) + 1} par hai (key ${this.loadout.order.indexOf(id) + 1}).`, 'good');
    this.renderAll(); this.rebuildPreview();
  }
  equip(id) {
    if (!this.loadout.has(id)) return;
    this.combat.equipped = true; this.combat.cancelReload(); this.combat.activate(id);
    this.say(`${WEAPONS[id].name} haath mein.`, 'good'); this.renderAll();
  }
  pickAttach(slot, aid) {
    const id = this.sel, a = attachFor(slot, aid); if (!a) return;
    if (!WEAPONS[id].allow[slot].includes(aid)) return;
    if (!this.loadout.has(id)) { this.trial[id] = { ...this.att(id), [slot]: aid }; this.say('Sirf dekhne ke liye. Pehle bandook kharido, phir attachment lagao.'); this.renderAll(); this.rebuildPreview(); return; }
    const key = slot + ':' + aid;
    if (!this.loadout.ownsAtt(slot, aid)) {
      if (!this.unlocked(a.tier)) return this.say(`${a.name} locked hai: mission se armory_${a.tier} unlock hota hai.`, 'bad');
      if (!this.wallet.spend(a.price, 'attachment ' + key)) return this.say(`Paise kam hain (chahiye $${a.price}).`, 'bad');
      this.loadout.attOwned[key] = true; this.count('attachBought');
    }
    this.loadout.setAttach(id, slot, aid);
    this.combat.refreshModel(id);
    this.say(`${a.name} laga diya.`, 'good'); this.renderAll(); this.rebuildPreview();
  }
  buyAmmo(type) {
    const A = AMMO[type]; const have = this.loadout.reserve[type] || 0;
    if (have >= A.cap) return this.say(`${A.name} ka pura stock hai (${A.cap}).`, 'bad');
    if (!this.wallet.spend(A.price, 'ammo ' + type)) return this.say(`Paise kam hain (chahiye $${A.price}).`, 'bad');
    const got = this.loadout.addReserve(type, A.pack); this.loadout.save();
    this.say(`+${got} ${A.name} goliyan.`, 'good'); this.combat.updateAmmoHUD(); this.renderAll();
  }

  onClick(e) {
    const t = e.target.closest && e.target.closest('[data-act]'); if (!t) return;
    const act = t.dataset.act;
    if (act === 'close') this.hide();
    else if (act === 'tab') { this.tab = t.dataset.v; this.renderAll(); }
    else if (act === 'sel') { this.sel = t.dataset.id; this.tab = 'guns'; this.renderAll(); this.rebuildPreview(); }
    else if (act === 'buy') this.buyGun(this.sel);
    else if (act === 'equip') this.equip(this.sel);
    else if (act === 'att') this.pickAttach(t.dataset.slot, t.dataset.id);
    else if (act === 'ammo') this.buyAmmo(t.dataset.type);
  }

  // ---------------------------------------------------------------- render
  renderAll() { this.renderCash(); this.renderTabs(); this.renderList(); this.renderMid(); this.renderBars(); this.renderSlots(); this.el.msg.textContent = this.msgText || ''; }
  renderCash() { this.el.cash.textContent = `Cash $${this.wallet.cash}`; }
  renderTabs() { for (const b of this.el.tabs.querySelectorAll('button')) b.classList.toggle('on', b.dataset.v === this.tab); }
  renderList() {
    if (this.tab === 'ammo') {
      this.el.list.innerHTML = Object.entries(AMMO).map(([type, A]) => {
        const have = this.loadout.reserve[type] || 0;
        return `<div class="sh-ammo"><div><b>${esc(A.name)}</b><small>${esc(AMMO_USERS(type))}</small></div><div class="sh-have">${have} / ${A.cap}</div><button type="button" data-act="ammo" data-type="${type}" ${this.wallet.cash < A.price || have >= A.cap ? 'disabled' : ''}>+${A.pack} · $${A.price}</button></div>`;
      }).join('');
      return;
    }
    this.el.list.innerHTML = WEAPON_ORDER.map((id) => {
      const w = WEAPONS[id], owned = this.loadout.has(id), locked = !owned && !this.unlocked(w.tier);
      const tag = owned ? (id === this.loadout.current ? 'IN HAND' : 'OWNED') : locked ? `LOCKED (armory_${w.tier})` : `$${w.price}`;
      return `<button type="button" class="sh-gun ${id === this.sel ? 'on' : ''} ${owned ? 'owned' : ''} ${locked ? 'locked' : ''}" data-act="sel" data-id="${id}"><span><b>${esc(w.name)}</b><small>${esc(w.cls)} · ${AMMO[w.ammo].name}</small></span><em>${tag}</em></button>`;
    }).join('');
  }
  renderMid() {
    const id = this.sel, w = WEAPONS[id], owned = this.loadout.has(id);
    this.el.name.innerHTML = `<b>${esc(w.name)}</b><small>${esc(w.cls)} · ${AMMO[w.ammo].name} · mag ${statsFor(id, this.att(id)).magSize}</small>`;
    let btn;
    if (!owned) {
      const locked = !this.unlocked(w.tier);
      btn = `<button type="button" class="sh-buy" data-act="buy" ${locked || this.wallet.cash < w.price ? 'disabled' : ''}>${locked ? 'LOCKED' : `KHARIDO · $${w.price}`}</button>`;
    } else if (id === this.loadout.current) btn = `<button type="button" disabled>HAATH MEIN</button>`;
    else btn = `<button type="button" class="sh-buy" data-act="equip">HAATH MEIN LO</button>`;
    this.el.actions.innerHTML = btn;
  }
  renderBars() {
    const id = this.sel, att = this.att(id), cur = statBars(id, att);
    const nxt = this.hov && WEAPONS[id].allow[this.hov.slot] && WEAPONS[id].allow[this.hov.slot].includes(this.hov.id) ? statBars(id, { ...att, [this.hov.slot]: this.hov.id }) : null;
    this.el.bars.innerHTML = Object.entries(cur).map(([k, v]) => {
      const d = nxt ? nxt[k] - v : 0;
      const dh = d ? `<i class="${d > 0 ? 'up' : 'dn'}">${d > 0 ? '+' : ''}${d}</i>` : '';
      const w = nxt ? Math.max(v, nxt[k]) : v;
      return `<div class="sh-bar"><span>${k}</span><div class="sh-track"><div class="sh-fill" style="width:${v}%"></div>${d > 0 ? `<div class="sh-gain" style="left:${v}%;width:${d}%"></div>` : ''}${d < 0 ? `<div class="sh-loss" style="left:${nxt[k]}%;width:${-d}%"></div>` : ''}</div>${dh}</div>`;
      void w;
    }).join('');
  }
  renderSlots() {
    const id = this.sel, w = WEAPONS[id], att = this.att(id), owned = this.loadout.has(id);
    this.el.slots.innerHTML = SLOTS.map((slot) => {
      const opts = w.allow[slot]; if (!opts || opts.length < 2) return '';
      const chips = opts.map((aid) => {
        const a = attachFor(slot, aid);
        const fitted = att[slot] === aid, has = owned && this.loadout.ownsAtt(slot, aid), locked = !has && !this.unlocked(a.tier);
        const note = fitted ? 'LAGA HAI' : has || a.price === 0 ? (owned ? 'OWNED' : '') : locked ? `LOCK ${a.tier}` : `$${a.price}`;
        return `<button type="button" class="sh-chip ${fitted ? 'on' : ''} ${locked ? 'locked' : ''}" data-act="att" data-slot="${slot}" data-id="${aid}" title="${esc(a.desc || '')}"><span>${esc(a.name)}</span><em>${note}</em></button>`;
      }).join('');
      return `<div class="sh-slot"><h4>${SLOT_LABEL[slot]}</h4><div class="sh-chips">${chips}</div></div>`;
    }).join('') + (owned ? '' : '<p class="sh-note">Bandook kharidne se pehle attachments sirf dekh sakte ho.</p>');
  }

  // ---------------------------------------------------------------- 3D preview (its own small renderer, only while the shop is open)
  startPreview() {
    this.stopPreview();
    try {
      const cv = document.createElement('canvas'); cv.className = 'sh-canvas';
      this.el.view.innerHTML = ''; this.el.view.appendChild(cv);
      const renderer = new THREE.WebGLRenderer({ canvas: cv, antialias: true, alpha: true });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
      renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.outputColorSpace = THREE.SRGBColorSpace;
      const scene = new THREE.Scene();
      const pm = new THREE.PMREMGenerator(renderer); const envRT = pm.fromScene(new RoomEnvironment(), 0.04); scene.environment = envRT.texture;
      const key = new THREE.DirectionalLight(0xfff0dd, 2.4); key.position.set(-2, 3, 3); scene.add(key);
      const rim = new THREE.DirectionalLight(0x8fb8ff, 1.2); rim.position.set(3, 1, -2); scene.add(rim);
      const cam = new THREE.PerspectiveCamera(22, 2, 0.05, 20);
      this.pv = { renderer, scene, cam, group: null, gun: null, key: '', t: 0, drag: 0, dragging: false, last: performance.now(), raf: 0, env: envRT, pm };
      cv.addEventListener('pointerdown', (e) => { this.pv.dragging = true; this.pv.lx = e.clientX; try { cv.setPointerCapture(e.pointerId); } catch (_) { /* ignore */ } });
      cv.addEventListener('pointermove', (e) => { if (this.pv && this.pv.dragging) { this.pv.drag += (e.clientX - this.pv.lx) * 0.01; this.pv.lx = e.clientX; } });
      const up = () => { if (this.pv) this.pv.dragging = false; };
      cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
      this.rebuildPreview();
      const loop = (now) => {
        const pv = this.pv; if (!pv || !this.open) return;
        pv.raf = requestAnimationFrame(loop);
        if (now - pv.last < 50) return;   // ~20 fps is plenty for a turntable
        const dt = (now - pv.last) / 1000; pv.last = now; pv.t += dt;
        this.drawPreview();
      };
      this.pv.raf = requestAnimationFrame(loop);
    } catch (err) {
      this.pv = null; this.el.view.innerHTML = '<div class="sh-nogl">3D preview is device par nahi chal raha (WebGL nahi mila). Baaqi shop kaam karta hai.</div>';
    }
  }
  rebuildPreview() {
    const pv = this.pv; if (!pv) return;
    const att = this.att(), key = this.sel + JSON.stringify(att);
    if (pv.key === key) return; pv.key = key;
    if (pv.group) { pv.scene.remove(pv.group); pv.gun.dispose(); }
    const gun = buildGun(this.sel, att); pv.gun = gun;
    const holder = new THREE.Group(); holder.add(gun.group); pv.group = holder; pv.scene.add(holder);
    const box = new THREE.Box3().setFromObject(gun.group); const c = box.getCenter(new THREE.Vector3()), sz = box.getSize(new THREE.Vector3());
    gun.group.position.sub(c);
    pv.hx = sz.z * 0.5 + sz.x * 0.3 + 0.04; pv.hy = sz.y * 0.5 + 0.04; pv.hz = sz.x * 0.5;   // half sizes on screen: length (turned side-on, with its swing), height, depth
    this.drawPreview();
  }
  drawPreview() {
    const pv = this.pv; if (!pv || !pv.group) return;
    const cv = pv.renderer.domElement, w = cv.clientWidth || 520, h = cv.clientHeight || 260;
    if (pv.w !== w || pv.h !== h) { pv.w = w; pv.h = h; pv.renderer.setSize(w, h, false); pv.cam.aspect = w / h; pv.cam.updateProjectionMatrix(); }
    const th = Math.tan(pv.cam.fov * Math.PI / 360);   // the whole gun must fit both ways: height by the vertical view, length by the horizontal view
    const dist = Math.max(pv.hy / th, pv.hx / (th * pv.cam.aspect)) * 1.1 + pv.hz + 0.1;
    pv.cam.position.set(0, 0.05, dist); pv.cam.lookAt(0, 0, 0);
    pv.group.rotation.y = Math.PI / 2 + Math.sin(pv.t * 0.5) * 0.45 + pv.drag;
    pv.renderer.render(pv.scene, pv.cam);
  }
  stopPreview() {
    const pv = this.pv; if (!pv) return;
    cancelAnimationFrame(pv.raf);
    try { if (pv.gun) pv.gun.dispose(); pv.env.dispose(); pv.pm.dispose(); pv.renderer.dispose(); pv.renderer.forceContextLoss(); } catch (_) { /* ignore */ }
    this.pv = null; this.el.view.innerHTML = '';
  }
}
