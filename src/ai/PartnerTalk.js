// PARTNER TALK: GOKU and APEX talk to each other (and sometimes disagree), and they INSPECT what is around the hero.
//   - speech bubbles above their heads + the same lines in the chat (both pages)
//   - scenes: dusk / night / dawn comments, zombie warnings, and a few argue-and-settle conversations
//   - inspection every ~20 s: houses that overlap each other (map data), townsfolk that cannot reach their door, tyres that do not touch
//     the road. A finding is spoken, written to GOKU's notes (red dot) once, with the position.
// Honest limits: the lines are written in advance (not a live AI); the findings are real measurements of the running game.
import { keepReadable } from '../ui/Tag3D.js';
import * as THREE from 'three';
import { phaseOf } from '../world/DayPhase.js';

const NAME = { goku: 'GOKU', apex: 'APEX' };
const COLOR = { goku: '#7cf0b4', apex: '#ffb870' };

// [who, text]; {x} {z} are filled by findings
const BANTER = [
  [['apex', 'Hum is gali se chalte hain.'], ['goku', 'Nahi, wo wali sadak seedhi hai. Tum hamesha lamba raasta lete ho.'], ['apex', 'Seedhi sadak par zombies zyada hote hain. Raat ko phansa to?'], ['goku', 'Theek hai. Aaj teri baat, kal meri.']],
  [['apex', 'Teri report mein har cheez "partial" kyun likhi hoti hai?'], ['goku', 'Kyunki asli phone/GPU par abhi maine dekha nahi. Jhooth likhna mujhe nahi aata.'], ['apex', 'Hmm. Fair. Phir bhi thoda khush hone ke liye "pass" bhi likh diya kar.']],
  [['goku', 'Tu bahut tez chalti hai. Hero peeche reh gaya.'], ['apex', 'Tu hi dheere chalta hai. Main to normal chal rahi hoon.'], ['goku', 'Normal 1.2 meter/second hota hai. Maine naapa hai.'], ['apex', 'Haan haan, professor sahab.']],
  [['apex', 'Gaadi ke tyre ki jagah theek lagti hai?'], ['goku', 'Maine naap liya: chaaron tyre zameen par hain. Par gaadi ka dhancha ab bhi dabbe jaisa hai.'], ['apex', 'Matlab asli model chahiye. Owner se maangte hain.']],
  [['goku', 'Aaj kitne log ghar gaye?'], ['apex', 'Main ginti nahi karti, main dekhti hoon. Teen ne darwaza band kiya, ek ruk gaya.'], ['goku', 'Wo ruka hua banda deewar mein atka hoga. Likh leta hoon.']],
  [['apex', 'Raat ko hero ko andhere mein akela mat chhodna.'], ['goku', 'Main aage chalta hoon, tu peeche rehna.'], ['apex', 'Nahi, main aage. Mere paas roshni wala torch hai.'], ['goku', '...Theek hai, tu aage.']]
];

function wrapText(g, text, maxW) {
  const words = text.split(' '), lines = []; let cur = '';
  for (const w of words) { const t = cur ? cur + ' ' + w : w; if (g.measureText(t).width > maxW && cur) { lines.push(cur); cur = w; } else cur = t; }
  if (cur) lines.push(cur); return lines;
}

export class PartnerTalk {
  constructor({ goku, apex, hero, weather, zombies, townsfolk, vehicles, getCity, chat }) {
    Object.assign(this, { goku, apex, hero, weather, zombies, townsfolk, vehicles, getCity, chat });
    this.queue = []; this.gap = 0; this.t = 0; this.lastPhase = phaseOf(weather ? weather.hour : 12);
    this.banterT = 25 + Math.random() * 20; this.zombieT = 0; this.inspectT = 8; this.reported = new Set(); this.bubbles = {}; this.banterIdx = Math.floor(Math.random() * BANTER.length);
    this.stats = { lines: 0, scenes: 0, inspections: 0, findings: 0 };
    this.log = [];
  }

  who(w) { return w === 'goku' ? this.goku : this.apex; }

  // ------------------------------------------------------------------ speaking
  bubble(w, text) {
    const p = this.who(w); if (!p || !p.group) return;
    const old = this.bubbles[w]; if (old) { p.group.remove(old.sprite); old.sprite.material.map.dispose(); old.sprite.material.dispose(); }
    const c = document.createElement('canvas'); c.width = 512; c.height = 160; const g = c.getContext('2d');
    g.font = '600 26px system-ui, sans-serif'; const lines = wrapText(g, text, 440).slice(0, 3);
    const h = 28 + lines.length * 32;
    g.fillStyle = 'rgba(10,16,24,0.82)'; g.strokeStyle = COLOR[w]; g.lineWidth = 3;
    const r = 16, x0 = 20, y0 = 160 - h - 14, w0 = 472;
    g.beginPath(); g.moveTo(x0 + r, y0); g.arcTo(x0 + w0, y0, x0 + w0, y0 + h, r); g.arcTo(x0 + w0, y0 + h, x0, y0 + h, r); g.arcTo(x0, y0 + h, x0, y0, r); g.arcTo(x0, y0, x0 + w0, y0, r); g.closePath(); g.fill(); g.stroke();
    g.fillStyle = '#fff'; g.textBaseline = 'top'; lines.forEach((l, i) => g.fillText(l, x0 + 18, y0 + 12 + i * 32));
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true })); sprite.scale.set(2.6, 0.8125, 1); sprite.position.y = 2.95; sprite.renderOrder = 999; keepReadable(sprite);
    p.group.add(sprite); this.bubbles[w] = { sprite, t: 3.2 + text.length * 0.045 };
  }

  say(w, text, bubbleText) {
    this.bubble(w, bubbleText || String(text).replace(/\n+/g, ' · ')); this.stats.lines++;
    this.log.push({ w, text, hour: this.weather ? +this.weather.hour.toFixed(1) : null }); if (this.log.length > 60) this.log.shift();
    const line = `${NAME[w]}: ${text}`;
    if (this.chat) for (const page of ['goku', 'apex']) this.chat.say(page, 'them', page === w ? text : line);
  }

  scene(lines) { this.stats.scenes++; for (const l of lines) this.queue.push(l); }

  // ------------------------------------------------------------------ inspection (real measurements)
  /** do two house footprints overlap? returns the overlap depth in metres (SAT on two rotated rectangles) or 0 */
  overlap(a, b) {
    const ax = [[Math.cos(a.yaw), -Math.sin(a.yaw)], [Math.sin(a.yaw), Math.cos(a.yaw)]], bx = [[Math.cos(b.yaw), -Math.sin(b.yaw)], [Math.sin(b.yaw), Math.cos(b.yaw)]];
    const dx = b.x - a.x, dz = b.z - a.z; let min = Infinity;
    for (const ax_ of [...ax, ...bx]) {
      const pa = Math.abs(ax[0][0] * ax_[0] + ax[0][1] * ax_[1]) * a.w / 2 + Math.abs(ax[1][0] * ax_[0] + ax[1][1] * ax_[1]) * a.d / 2;
      const pb = Math.abs(bx[0][0] * ax_[0] + bx[0][1] * ax_[1]) * b.w / 2 + Math.abs(bx[1][0] * ax_[0] + bx[1][1] * ax_[1]) * b.d / 2;
      const o = pa + pb - Math.abs(dx * ax_[0] + dz * ax_[1]); if (o <= 0) return 0; if (o < min) min = o;
    }
    return min;
  }

  /** every problem measurable right now around the hero (does not mark anything as reported) */
  inspectAll() { return this.collect(); }

  inspect() {
    this.stats.inspections++;
    const findings = this.collect();
    const f = findings.find((q) => !this.reported.has(q.key));
    if (!f) return null;
    this.reported.add(f.key); this.stats.findings++;
    const pos = new THREE.Vector3(f.x, 0, f.z);
    this.goku.note && this.goku.note(f.type, f.detail, pos);
    this.scene([['goku', `${f.text} (x ${Math.round(f.x)}, z ${Math.round(f.z)})`], ['apex', 'Pakka? Dobara naap ke dekh.'], ['goku', 'Naap liya. Report mein likh diya, laal bindi wale pin mein dikhega.'], ['apex', 'Theek hai. Isko pehle theek karwana, baaki baad mein.']]);
    return f;
  }

  collect() {
    const findings = []; const city = this.getCity && this.getCity(); const h = this.hero.position;
    if (city && city.homesNear) {
      const homes = city.homesNear(h.x, h.z, 70);
      for (let i = 0; i < homes.length; i++) for (let j = i + 1; j < homes.length; j++) {
        if (Math.hypot(homes[i].x - homes[j].x, homes[i].z - homes[j].z) > 40) continue;
        const o = this.overlap(homes[i], homes[j]);
        if (o > 0.5) findings.push({ key: 'overlap:' + homes[i].id + '|' + homes[j].id, type: 'house_overlap', x: (homes[i].x + homes[j].x) / 2, z: (homes[i].z + homes[j].z) / 2, text: o >= 2 ? `Yahan do ghar ek doosre mein ghuse hain, taqreeban ${o.toFixed(1)} meter.` : `Yahan do ghar ek doosre se thoda takra rahe hain (${o.toFixed(1)} meter), chhota masla hai.`, detail: `two house footprints overlap by ${o.toFixed(2)} m (${homes[i].type} / ${homes[j].type}); one door ends up inside the neighbour` });
      }
    }
    if (this.townsfolk) for (const n of this.townsfolk.npcs) if ((n.stuckEvents || 0) >= 3 && n.state === 'goHome') findings.push({ key: 'npcstuck:' + n.id, type: 'npc_cannot_reach_door', x: n.pos.x, z: n.pos.z, text: 'Ek banda apne ghar ka darwaza dhoondh nahi pa raha, raste mein rukawat hai.', detail: `townsperson stuck ${n.stuckEvents}x on the way to the door of a ${n.home && n.home.type}` });
    if (this.vehicles) {
      const v = this.vehicles.nearest && this.vehicles.nearest(14);
      if (v && v.model && Math.abs(v.speed) < 0.5 && !v.driver) {
        v.group.updateMatrixWorld(true); const c = new THREE.Vector3(); let worst = 0;
        for (const wl of v.model.wheels) { wl.spin.getWorldPosition(c); worst = Math.max(worst, Math.abs(c.y - wl.radius - (v.group.position.y || 0))); }
        if (worst > 0.08) findings.push({ key: 'tyre:' + v.type, type: 'tyre_off_ground', x: v.pos.x, z: v.pos.z, text: `${v.info.name} ke tyre zameen se ${(worst * 100).toFixed(0)} cm door hain.`, detail: `${v.type}: a tyre bottom is ${worst.toFixed(3)} m from the road` });
      }
    }
    return findings;
  }

  // ------------------------------------------------------------------ per frame
  update(dt) {
    if (!this.goku || !this.goku.ready || !this.apex || !this.apex.ready) return;
    dt = Math.min(dt, 0.1); this.t += dt;
    for (const w of Object.keys(this.bubbles)) {
      const b = this.bubbles[w]; b.t -= dt; const p = this.who(w);
      if (b.t < 0.5) b.sprite.material.opacity = Math.max(0, b.t / 0.5);
      if (b.t <= 0) { p.group.remove(b.sprite); b.sprite.material.map.dispose(); b.sprite.material.dispose(); delete this.bubbles[w]; }
    }
    // queued lines, one every few seconds
    this.gap -= dt;
    if (this.queue.length && this.gap <= 0) { const [w, text] = this.queue.shift(); this.say(w, text); this.gap = 2.2 + text.length * 0.04; }
    const busy = this.queue.length > 0 || this.gap > 0;

    const hour = this.weather ? this.weather.hour : 12, ph = phaseOf(hour);
    if (ph !== this.lastPhase) {
      if (ph === 'dusk') this.scene([['goku', 'Shaam ho gayi. Log apne ghar ja rahe hain.'], ['apex', 'Raat ko zombies niklenge. Ammo check kar lo.']]);
      else if (ph === 'night') this.scene([['apex', 'Raat ho gayi. Andhera hai, paas paas rehna.'], ['goku', 'Main left sambhalta hoon, tu right. Hero beech mein.']]);
      else if (ph === 'dawn') this.scene([['goku', 'Subah hone wali hai. Zombies kam ho jayenge.'], ['apex', 'Log bhi darwaze kholne lage hain.']]);
      else if (ph === 'day') this.scene([['apex', 'Din nikal aaya. Chalo shehar ka muaina karte hain.']]);
      this.lastPhase = ph;
    }
    // zombie near the hero
    this.zombieT -= dt;
    if (!busy && this.zombieT <= 0 && this.zombies) {
      let near = null, nd = 14; const h = this.hero.position;
      for (const z of this.zombies.zombies) { if (z.state === 'dead' || z.remove) continue; const d = Math.hypot(z.pos.x - h.x, z.pos.z - h.z); if (d < nd) { nd = d; near = z; } }
      if (near) { this.zombieT = 22; const side = Math.atan2(near.pos.x - h.x, near.pos.z - h.z); this.scene(Math.random() < 0.5 ? [['goku', `Zombie ${Math.round(nd)} meter par!`], ['apex', 'Dekh liya. Tu hero ko cover kar, ye mera hai.']] : [['apex', `Wo dekho, zombie ${Math.round(nd)} meter par.`], ['goku', 'Main sambhalta hoon. Peeche mat hatna.']]); void side; }
    }
    // argue / chat when things are calm
    this.banterT -= dt;
    if (!busy && this.banterT <= 0) {
      this.banterT = 35 + Math.random() * 30;
      const gd = Math.hypot(this.goku.pos.x - this.apex.pos.x, this.goku.pos.z - this.apex.pos.z);
      if (gd < 15 && this.goku.enabled && this.apex.enabled) { this.scene(BANTER[this.banterIdx++ % BANTER.length]); }
    }
    // inspect
    this.inspectT -= dt;
    if (!busy && this.inspectT <= 0) { this.inspectT = 18 + Math.random() * 10; if (this.goku.enabled) this.inspect(); }
  }

  status() { return { ...this.stats, queued: this.queue.length, reported: [...this.reported], last: this.log.slice(-6) }; }
}
