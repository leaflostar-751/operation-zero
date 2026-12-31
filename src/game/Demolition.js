// DEMOLITION: a partner walks to a house, plants a bomb and the house is blown up; or the house is pulled down and rebuilt with a new design.
//   request('bomb' | 'redesign', house, who)  -> job
//   phases (bomb)    : walk -> plant -> fuse (8 s, beeps, everybody leaves) -> boom (flash, shockwave, debris, smoke, rubble; the house leaves the world)
//   phases (redesign): walk -> pull down (dust) -> build (fence + rising frame + progress sign, 24 s) -> done (dust, new house)
// The world change is real: CityV2.demolish()/redesign() remove or replace the house mesh AND its collision, and are kept in the browser.
import { feel } from '../core/CameraFeel.js';
import * as THREE from 'three';

const FUSE = 8, BUILD = 24;
let _tex = null;
function smokeTex() {
  if (_tex) return _tex; const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 2, 32, 32, 31);
  gr.addColorStop(0, 'rgba(255,255,255,0.95)'); gr.addColorStop(0.5, 'rgba(255,255,255,0.45)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  _tex = new THREE.CanvasTexture(c); _tex.colorSpace = THREE.SRGBColorSpace; return _tex;
}
function textSprite(text, color = '#ffd24a') {
  const c = document.createElement('canvas'); c.width = 256; c.height = 96; const g = c.getContext('2d'); g.font = '700 54px system-ui, sans-serif'; g.textAlign = 'center'; g.fillStyle = 'rgba(8,10,14,0.7)'; g.fillRect(10, 8, 236, 80); g.fillStyle = color; g.fillText(text, 128, 66);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true })); sp.scale.set(2.6, 0.97, 1); sp.renderOrder = 999; sp.userData.set = (t, col) => { g.clearRect(0, 0, 256, 96); g.fillStyle = 'rgba(8,10,14,0.7)'; g.fillRect(10, 8, 236, 80); g.fillStyle = col || color; g.fillText(t, 128, 66); tex.needsUpdate = true; }; return sp;
}

export class Demolition {
  constructor({ scene, getCity, ground, hero, goku, apex, zombies, cameraController, townsfolk, onEvent }) {
    Object.assign(this, { scene, getCity, hero, goku, apex, zombies, cameraController, townsfolk, onEvent }); this.ground = ground || (() => 0);
    this.jobs = []; this.puffs = []; this.debris = []; this.rings = []; this.flashes = []; this.rubble = new Map(); this.sites = new Map(); this.audio = null; this.stats = { bombs: 0, redesigns: 0 };
  }
  emit(ev) { try { this.onEvent && this.onEvent(ev); } catch (e) { console.warn('[Demolition]', e); } }
  partner(who) { return who === 'apex' ? this.apex : this.goku; }
  busy(id) { return this.jobs.some((j) => j.house.id === id); }
  /** a partner's job can still be called off before the fuse is lit / the old house is pulled down; returns how many were cancelled */
  cancel(who) { let n = 0; for (const j of this.jobs.slice()) { if (j.who === who && (j.phase === 'walk' || j.phase === 'plant')) { this.finish(j); n++; } } return n; }
  jobOf(who) { return this.jobs.find((j) => j.who === who) || null; }

  request(kind, house, who = 'goku') {
    if (!house || this.busy(house.id)) return null;
    const j = { kind, house, who, phase: 'walk', t: 0, wait: 0, bomb: null, info: null, site: null };
    this.jobs.push(j); const p = this.partner(who);
    // walk to the footpath in front of the door (the first point of the house's own route)
    const r = house.route && house.route.length ? house.route[0] : { x: house.doorX, z: house.doorZ };
    j.stand = { x: r.x, z: r.z };
    if (p && p.ready) p.command({ type: 'goto', x: j.stand.x, z: j.stand.z });
    this.emit({ type: 'start', kind, house, who });
    return j;
  }

  // ---------------------------------------------------------------------------------------------------------- per frame
  update(dt) {
    dt = Math.min(dt, 0.1);
    for (const j of this.jobs.slice()) this.step(j, dt);
    this.fx(dt);
  }

  step(j, dt) {
    const p = this.partner(j.who), city = this.getCity && this.getCity(), h = j.house; j.t += dt;
    if (j.phase === 'walk') {
      const d = p ? Math.hypot(p.pos.x - j.stand.x, p.pos.z - j.stand.z) : 0;
      if (!p || !p.ready || d < 3.2 || j.t > 45) {
        if (j.t > 45 && p && Math.hypot(p.pos.x - h.x, p.pos.z - h.z) > 60) { this.fail(j, 'ghar tak pahunch nahi paya (raasta band)'); return; }
        j.phase = j.kind === 'bomb' ? 'plant' : 'pull'; j.t = 0; if (p && p.ready) p.command({ type: 'hold' });
        this.emit({ type: j.kind === 'bomb' ? 'plant' : 'pull', house: h, who: j.who });
      }
    } else if (j.phase === 'plant') {
      if (j.t > 1.4) {
        const b = this.makeBomb(h); j.bomb = b; j.phase = 'fuse'; j.t = 0; this.stats.bombs++;
        this.retreat(j); this.emit({ type: 'fuse', house: h, who: j.who, seconds: FUSE });
      }
    } else if (j.phase === 'fuse') {
      const left = Math.max(0, FUSE - j.t), b = j.bomb; const sec = Math.ceil(left);
      if (b) { b.sprite.userData.set(String(sec), left < 3 ? '#ff5a4a' : '#ffd24a'); b.led.material.color.setHex(Math.floor(j.t * (left < 3 ? 8 : 3)) % 2 ? 0xff2200 : 0x330000); if (sec !== b.lastSec) { b.lastSec = sec; this.beep(left < 3 ? 1200 : 880); } }
      if (left <= 0) this.explode(j);
    } else if (j.phase === 'pull') {
      if (j.t > 1.6) {
        const info = city && city.demolish ? city.demolish(h.id) : null; j.info = info || h; this.dust(h, 1.4); this.rumble(h, 0.25); this.townsfolk && this.townsfolk.onHouseLost && this.townsfolk.onHouseLost(h.id);
        this.clearNav(); j.site = this.makeSite(j.info); this.sites.set(h.id, j.site); j.phase = 'build'; j.t = 0; this.stats.redesigns++;
        const p2 = this.partner(j.who); if (p2 && p2.ready) p2.command({ type: 'follow' });
        this.emit({ type: 'build', house: h, who: j.who, seconds: BUILD });
      }
    } else if (j.phase === 'build') {
      const k = Math.min(1, j.t / BUILD), s = j.site; if (s) { s.frame.scale.y = Math.max(0.02, k); s.sign.userData.set(Math.round(k * 100) + '%', '#9be28a'); if (Math.floor(j.t * 2) !== s.lastDust) { s.lastDust = Math.floor(j.t * 2); if (Math.random() < 0.5) this.dust(j.info, 0.25); } }
      if (k >= 1) {
        const out = city && city.redesign ? city.redesign(h.id) : null; this.dropSite(h.id); this.dropRubble(h.id); this.dust(j.info, 1.2); this.clearNav();
        this.finish(j); this.emit({ type: 'redesigned', house: h, who: j.who, result: out });
      }
    }
  }
  fail(j, why) { this.finish(j); this.emit({ type: 'failed', house: j.house, who: j.who, why }); }
  finish(j) { const i = this.jobs.indexOf(j); if (i >= 0) this.jobs.splice(i, 1); if (j.bomb) { this.scene.remove(j.bomb.group); j.bomb.group.traverse((o) => { if (o.geometry) o.geometry.dispose(); }); j.bomb = null; } }
  clearNav() { for (const p of [this.goku, this.apex]) if (p && p.nav && p.nav.cache) p.nav.cache.clear(); if (this.townsfolk && this.townsfolk.nav && this.townsfolk.nav.cache) this.townsfolk.nav.cache.clear(); }

  // ---------------------------------------------------------------------------------------------------------- the bomb
  makeBomb(h) {
    const g = new THREE.Group(); g.name = 'oz_bomb'; const body = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.22, 0.28), new THREE.MeshStandardMaterial({ color: 0x3b4a3a, roughness: 0.7 }));
    body.position.y = 0.12; g.add(body); const led = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 8), new THREE.MeshBasicMaterial({ color: 0xff2200 })); led.position.set(0.12, 0.26, 0); g.add(led);
    for (let i = 0; i < 3; i++) { const s = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.2, 8), new THREE.MeshStandardMaterial({ color: 0xb02a1a })); s.position.set(-0.12 + i * 0.12, 0.3, -0.05); g.add(s); }
    const sprite = textSprite(String(FUSE)); sprite.position.y = 1.5; sprite.material.sizeAttenuation = false; sprite.scale.set(0.2, 0.075, 1); g.add(sprite);   // constant size on screen: the number must be readable from 40 m away
    const door = { x: h.doorX ?? h.x, z: h.doorZ ?? h.z }; const y = this.ground(door.x, door.z);
    g.position.set(door.x, y || 0, door.z); this.scene.add(g);
    return { group: g, led, sprite, lastSec: -1, pos: g.position };
  }
  /** everyone leaves: the planter and the other partner run 38 m away from the house; the hero is told */
  retreat(j) {
    const h = j.house, hp = this.hero.position;
    for (const who of ['goku', 'apex']) {
      const p = this.partner(who); if (!p || !p.ready || !p.enabled) continue;
      let dx = p.pos.x - h.x, dz = p.pos.z - h.z; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
      p.command({ type: 'goto', x: h.x + dx * 38, z: h.z + dz * 38 });
    }
    void hp;
  }

  // ---------------------------------------------------------------------------------------------------------- the blast
  explode(j) {
    const h = j.house, city = this.getCity && this.getCity(), b = j.bomb; const x = h.x, z = h.z;
    const info = city && city.demolish ? city.demolish(h.id) : null; j.info = info || h; const H = (info && info.height) || 8, y = b ? b.pos.y : 0;
    this.finish(j); this.townsfolk && this.townsfolk.onHouseLost && this.townsfolk.onHouseLost(h.id); this.clearNav();
    this.boom(x, y, z, H, Math.max(h.w || 8, h.d || 8));
    this.makeRubble(j.info);
    // damage: zombies near are destroyed, the hero is hurt by distance, partners are safe (they are far)
    let killed = 0;
    for (const zb of (this.zombies && this.zombies.zombies) || []) { if (!zb.pos || zb.state === 'dead') continue; const d = Math.hypot(zb.pos.x - x, zb.pos.z - z); if (d < 20 && zb.onHit) { zb.onHit(400, new THREE.Vector3(zb.pos.x - x, 0.4, zb.pos.z - z).normalize(), new THREE.Vector3(zb.pos.x, 1.2, zb.pos.z), 'blast'); if (zb.state === 'dead') killed++; } }
    const hd = Math.hypot(this.hero.position.x - x, this.hero.position.z - z); let hurt = 0;
    if (hd < 22 && this.zombies && this.zombies.hurtHero) { hurt = Math.round(70 * Math.pow(1 - hd / 22, 1.2)); if (hurt > 0) this.zombies.hurtHero(hurt, null); }
    if (this.cameraController) this.cameraController.kick = Math.max(this.cameraController.kick || 0, 0.9 * Math.max(0, 1 - hd / 45));
    feel.blast(hd, 1);
    this.emit({ type: 'boom', house: h, who: j.who, killed, hurt, heroDist: Math.round(hd), destroyed: !!info });
  }
  boom(x, y, z, H, size) {
    // flash + light
    const light = new THREE.PointLight(0xffa040, 260, 90, 1.6); light.position.set(x, y + 5, z); this.scene.add(light); this.flashes.push({ light, t: 0, life: 0.7 });
    const fl = new THREE.Sprite(new THREE.SpriteMaterial({ map: smokeTex(), color: 0xffcc66, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })); fl.position.set(x, y + H * 0.4, z); fl.scale.set(24, 24, 1); this.scene.add(fl); this.flashes.push({ sprite: fl, t: 0, life: 0.55, s0: 24 });
    // shockwave ring
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.85, 1, 48), new THREE.MeshBasicMaterial({ color: 0xffe6b0, transparent: true, opacity: 0.8, side: THREE.DoubleSide, depthWrite: false })); ring.rotation.x = -Math.PI / 2; ring.position.set(x, y + 0.25, z); this.scene.add(ring); this.rings.push({ ring, t: 0, life: 0.9 });
    // smoke column: dark at first, then lighter, drifting up and spreading
    for (let i = 0; i < 26; i++) {
      const m = new THREE.SpriteMaterial({ map: smokeTex(), color: new THREE.Color().setHSL(0.07, 0.15, 0.12 + Math.random() * 0.1), transparent: true, opacity: 0.0, depthWrite: false }), sp = new THREE.Sprite(m);
      const a = Math.random() * Math.PI * 2, r = Math.random() * size * 0.45; sp.position.set(x + Math.cos(a) * r, y + 0.5 + Math.random() * H * 0.5, z + Math.sin(a) * r);
      const s0 = 4 + Math.random() * 5; sp.scale.set(s0, s0, 1); this.scene.add(sp);
      this.puffs.push({ sp, t: -Math.random() * 0.35, life: 6 + Math.random() * 4, vy: 3 + Math.random() * 3.5, vx: (Math.random() - 0.5) * 2.2, vz: (Math.random() - 0.5) * 2.2, s0, s1: s0 * (2.6 + Math.random() * 1.8), o: 0.5 + Math.random() * 0.25 });
    }
    // debris (wall pieces, roof tiles, planks)
    const n = 80, geo = new THREE.BoxGeometry(0.5, 0.35, 0.5), mat = new THREE.MeshStandardMaterial({ color: 0x9a8f7e, roughness: 0.95 }), im = new THREE.InstancedMesh(geo, mat, n); im.castShadow = true; im.frustumCulled = false;
    const d = { im, n, p: new Float32Array(n * 3), v: new Float32Array(n * 3), w: new Float32Array(n * 3), r: new Float32Array(n * 3), s: new Float32Array(n), t: 0, life: 9 }; const col = new THREE.Color();
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, sp = 4 + Math.random() * 13, r = Math.random() * size * 0.4;
      d.p.set([x + Math.cos(a) * r, y + 1 + Math.random() * H * 0.7, z + Math.sin(a) * r], i * 3); d.v.set([Math.cos(a) * sp * 0.6, 7 + Math.random() * 13, Math.sin(a) * sp * 0.6], i * 3);
      d.w.set([(Math.random() - 0.5) * 12, (Math.random() - 0.5) * 12, (Math.random() - 0.5) * 12], i * 3); d.s[i] = 0.4 + Math.random() * 1.3; d.y0 = y;
      im.setColorAt(i, col.setHSL(0.08 + Math.random() * 0.05, 0.12 + Math.random() * 0.1, 0.35 + Math.random() * 0.3));
    }
    this.scene.add(im); this.debris.push(d);
    this.beepBoom();
  }
  makeRubble(info) {
    const g = new THREE.Group(); g.name = 'rubble'; const w = info.w || 10, dd = info.d || 10, mat = [new THREE.MeshStandardMaterial({ color: 0x77706a, roughness: 1 }), new THREE.MeshStandardMaterial({ color: 0x5a4f46, roughness: 1 }), new THREE.MeshStandardMaterial({ color: 0x8c8479, roughness: 1 })];
    const n = 26; for (let i = 0; i < n; i++) {
      const sx = 0.6 + Math.random() * 1.9, sy = 0.2 + Math.random() * 0.7, sz = 0.6 + Math.random() * 1.9; const m = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), mat[i % 3]);
      const lx = (Math.random() - 0.5) * w * 0.86, lz = (Math.random() - 0.5) * dd * 0.86, mid = 1 - Math.hypot(lx / w, lz / dd) * 1.4;
      m.position.set(lx, sy / 2 + Math.max(0, mid) * 0.7, lz); m.rotation.set((Math.random() - 0.5) * 0.5, Math.random() * Math.PI, (Math.random() - 0.5) * 0.5); m.castShadow = m.receiveShadow = true; g.add(m);
    }
    const gy = this.ground(info.x, info.z);
    g.position.set(info.x, gy || 0, info.z); g.rotation.y = info.yaw || 0; this.scene.add(g); this.rubble.set(info.id, g);
  }
  dropRubble(id) { const g = this.rubble.get(id); if (g) { this.scene.remove(g); g.traverse((o) => { if (o.geometry) o.geometry.dispose(); }); this.rubble.delete(id); } }

  // ---------------------------------------------------------------------------------------------------------- the building site
  makeSite(info) {
    const g = new THREE.Group(); g.name = 'site'; const w = info.w || 10, d = info.d || 10, H = info.height || 7;
    const fence = new THREE.MeshStandardMaterial({ color: 0xff8a1f, roughness: 0.6 }), steel = new THREE.MeshStandardMaterial({ color: 0x4a5058, roughness: 0.5, metalness: 0.5 });
    const px = w / 2 + 1.2, pz = d / 2 + 1.2;
    for (const [sx, sz] of [[-px, -pz], [px, -pz], [px, pz], [-px, pz], [0, -pz], [0, pz], [-px, 0], [px, 0]]) { const p = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 1.8, 6), steel); p.position.set(sx, 0.9, sz); g.add(p); }
    for (const [lx, lz, len, ry] of [[0, -pz, px * 2, 0], [0, pz, px * 2, 0], [-px, 0, pz * 2, Math.PI / 2], [px, 0, pz * 2, Math.PI / 2]]) { const t = new THREE.Mesh(new THREE.BoxGeometry(len, 0.35, 0.04), fence); t.position.set(lx, 1.4, lz); t.rotation.y = ry; g.add(t); const t2 = t.clone(); t2.position.y = 0.8; g.add(t2); }
    const frame = new THREE.Mesh(new THREE.BoxGeometry(w * 0.92, H, d * 0.92), new THREE.MeshStandardMaterial({ color: 0xcdb48f, roughness: 0.9, transparent: true, opacity: 0.5 })); frame.geometry.translate(0, H / 2, 0); frame.position.y = 0; frame.scale.y = 0.02; g.add(frame);      // the frame grows from the ground up
    const sign = textSprite('0%', '#9be28a'); sign.position.set(0, 3.2, pz + 0.3); g.add(sign);
    const gy = this.ground(info.x, info.z);
    g.position.set(info.x, gy || 0, info.z); g.rotation.y = info.yaw || 0; this.scene.add(g);
    return { group: g, frame, sign, lastDust: -1 };
  }
  dropSite(id) { const s = this.sites.get(id); if (s) { this.scene.remove(s.group); s.group.traverse((o) => { if (o.geometry) o.geometry.dispose(); }); this.sites.delete(id); } }

  // ---------------------------------------------------------------------------------------------------------- dust
  dust(info, strength = 1) {
    const w = info.w || 10, d = info.d || 10, n = Math.round(8 * strength);
    for (let i = 0; i < n; i++) {
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: smokeTex(), color: 0xb8ab98, transparent: true, opacity: 0, depthWrite: false })), s0 = 2.5 + Math.random() * 2.5;
      sp.position.set(info.x + (Math.random() - 0.5) * w, 0.8 + Math.random() * 2.5, info.z + (Math.random() - 0.5) * d); sp.scale.set(s0, s0, 1); this.scene.add(sp);
      this.puffs.push({ sp, t: 0, life: 2.5 + Math.random() * 2, vy: 0.8 + Math.random(), vx: (Math.random() - 0.5), vz: (Math.random() - 0.5), s0, s1: s0 * 2.2, o: 0.35 });
    }
  }
  rumble(info, k) { if (this.cameraController) { const d = Math.hypot(this.hero.position.x - info.x, this.hero.position.z - info.z); this.cameraController.kick = Math.max(this.cameraController.kick || 0, k * Math.max(0, 1 - d / 40)); } }

  fx(dt) {
    for (let i = this.puffs.length - 1; i >= 0; i--) {
      const p = this.puffs[i]; p.t += dt; if (p.t < 0) continue; const k = p.t / p.life; if (k >= 1) { this.scene.remove(p.sp); p.sp.material.dispose(); this.puffs.splice(i, 1); continue; }
      p.sp.position.x += p.vx * dt; p.sp.position.y += p.vy * dt * (1 - k * 0.7); p.sp.position.z += p.vz * dt; const s = p.s0 + (p.s1 - p.s0) * Math.sqrt(k); p.sp.scale.set(s, s, 1);
      p.sp.material.opacity = p.o * Math.min(1, p.t / 0.35) * (1 - k); if (p.sp.material.color.r < 0.55) p.sp.material.color.offsetHSL(0, 0, dt * 0.04);
    }
    for (let i = this.flashes.length - 1; i >= 0; i--) {
      const f = this.flashes[i]; f.t += dt; const k = f.t / f.life; if (k >= 1) { if (f.light) { this.scene.remove(f.light); f.light.dispose && f.light.dispose(); } if (f.sprite) { this.scene.remove(f.sprite); f.sprite.material.dispose(); } this.flashes.splice(i, 1); continue; }
      if (f.light) f.light.intensity = 260 * (1 - k) * (1 - k); if (f.sprite) { f.sprite.material.opacity = 1 - k; const s = f.s0 * (1 + k * 1.2); f.sprite.scale.set(s, s, 1); }
    }
    for (let i = this.rings.length - 1; i >= 0; i--) { const r = this.rings[i]; r.t += dt; const k = r.t / r.life; if (k >= 1) { this.scene.remove(r.ring); r.ring.geometry.dispose(); r.ring.material.dispose(); this.rings.splice(i, 1); continue; } const s = 1 + 30 * Math.sqrt(k); r.ring.scale.set(s, s, s); r.ring.material.opacity = 0.8 * (1 - k); }
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), sc = new THREE.Vector3();
    for (let i = this.debris.length - 1; i >= 0; i--) {
      const d = this.debris[i]; d.t += dt; if (d.t > d.life) { this.scene.remove(d.im); d.im.geometry.dispose(); d.im.material.dispose(); d.im.dispose(); this.debris.splice(i, 1); continue; }
      const fade = d.t > d.life - 2 ? Math.max(0.01, (d.life - d.t) / 2) : 1;
      for (let j = 0; j < d.n; j++) {
        const o = j * 3; if (d.p[o + 1] > d.y0 + 0.2 || d.v[o + 1] > 0) { d.v[o + 1] -= 22 * dt; d.p[o] += d.v[o] * dt; d.p[o + 1] += d.v[o + 1] * dt; d.p[o + 2] += d.v[o + 2] * dt; d.r[o] += d.w[o] * dt; d.r[o + 1] += d.w[o + 1] * dt; d.r[o + 2] += d.w[o + 2] * dt; }
        if (d.p[o + 1] <= d.y0 + 0.2) { d.p[o + 1] = d.y0 + 0.2; d.v[o] *= 0.3; d.v[o + 2] *= 0.3; d.v[o + 1] = Math.abs(d.v[o + 1]) > 3 ? -d.v[o + 1] * 0.3 : 0; d.w[o] *= 0.4; d.w[o + 1] *= 0.4; d.w[o + 2] *= 0.4; }
        q.setFromEuler(e.set(d.r[o], d.r[o + 1], d.r[o + 2])); v.set(d.p[o], d.p[o + 1], d.p[o + 2]); sc.setScalar(d.s[j] * fade); m.compose(v, q, sc); d.im.setMatrixAt(j, m);
      }
      d.im.instanceMatrix.needsUpdate = true;
    }
  }

  // ---------------------------------------------------------------------------------------------------------- sound (made with the browser's audio; silent if it is not allowed yet)
  ctx() { try { if (!this.audio) { const A = window.AudioContext || window.webkitAudioContext; if (A) this.audio = new A(); } if (this.audio && this.audio.state === 'suspended') this.audio.resume().catch(() => {}); return this.audio && this.audio.state === 'running' ? this.audio : null; } catch (_) { return null; } }
  beep(freq = 880) { const a = this.ctx(); if (!a) return; try { const o = a.createOscillator(), g = a.createGain(); o.type = 'square'; o.frequency.value = freq; g.gain.setValueAtTime(0.06, a.currentTime); g.gain.exponentialRampToValueAtTime(0.0001, a.currentTime + 0.12); o.connect(g).connect(a.destination); o.start(); o.stop(a.currentTime + 0.14); } catch (_) { /* ignore */ } }
  beepBoom() {
    const a = this.ctx(); if (!a) return;
    try {
      const len = Math.floor(a.sampleRate * 2.2), buf = a.createBuffer(1, len, a.sampleRate), ch = buf.getChannelData(0); for (let i = 0; i < len; i++) ch[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.2);
      const src = a.createBufferSource(); src.buffer = buf; const lp = a.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.setValueAtTime(900, a.currentTime); lp.frequency.exponentialRampToValueAtTime(90, a.currentTime + 1.8);
      const g = a.createGain(); g.gain.value = 0.9; src.connect(lp).connect(g).connect(a.destination); src.start();
      const o = a.createOscillator(), og = a.createGain(); o.frequency.setValueAtTime(70, a.currentTime); o.frequency.exponentialRampToValueAtTime(28, a.currentTime + 1.2); og.gain.setValueAtTime(0.8, a.currentTime); og.gain.exponentialRampToValueAtTime(0.0001, a.currentTime + 1.3); o.connect(og).connect(a.destination); o.start(); o.stop(a.currentTime + 1.4);
    } catch (_) { /* ignore */ }
  }
}
