// TOWNSFOLK: ordinary people of the town (the "NPCs"). They are NOT zombies and not partners.
//   day   : walk around the streets near the player, stop and look around now and then, keep clear of the hero and of walls
//   dusk  : (17:30) go to the front door of the nearest house (through the gate of a walled yard)
//   night : (20:00 - 06:00) they are INSIDE, the door is locked (the person is hidden); the street belongs to the zombies
//   dawn  : (06:15+) they come out of their door again
//   danger: a zombie within 9 m makes them run away from it
// People use the same real models and the same real (motion-captured) walk as the hero. Honest limits: they do not talk, do not
// drive, cannot be hurt, and "inside the house" means hidden (no interiors). Door = middle of the +z face of the house (where
// CityV2 draws the door). Needs CityV2 (homesNear); on the old test arena they simply wander away at dusk.
import * as THREE from 'three';
import { buildHumanoid } from '../characters/CharacterBuilder.js';
import { AnimationController } from '../characters/AnimationController.js';
import { realLocomotionClips } from '../characters/ModelSkin.js';
import { phaseOf, nightLevel } from '../world/DayPhase.js';
import { NavGrid } from './NavGrid.js';
import { roleFor, dutyFor, lineFor } from '../game/Roles.js';
import { makeTag, disposeTag } from '../ui/Tag3D.js';
import { audio } from '../audio/AudioManager.js';

const STATES = [['idle', false], ['walk', false], ['run', false], ['sprint', false], ['jump', true], ['fall', false], ['land', true], ['crouch', false], ['crouch-walk', false], ['turn', false]];
const OUTFITS = ['executive', 'survivor', 'racer'];
const MAP = { minX: -1000, maxX: 1250, minZ: -480, maxZ: 740 };
const TAU = Math.PI * 2;
const wrap = (a) => { while (a > Math.PI) a -= TAU; while (a < -Math.PI) a += TAU; return a; };
const clamp = THREE.MathUtils.clamp;

export { phaseOf, nightLevel };

export class Townsfolk {
  constructor({ scene, physics, hero, weather, zombies, getCity, assetLoader, max = 6 }) {
    Object.assign(this, { scene, physics, hero, weather, zombies, getCity, assetLoader, max });
    this.nav = new NavGrid(getCity, { cell: 1.5, radius: 0.4 });   // same A* the partners use: walls, fences and compound walls are routed around
    this.npcs = []; this.spawnT = 0.5; this.t = 0; this.enabled = true; this.seq = 0;
    this._o = new THREE.Vector3(); this._down = new THREE.Vector3(0, -1, 0);
    this.stats = { spawned: 0, wentHome: 0, cameOut: 0, fled: 0, blockedTurns: 0, despawned: 0 };
  }

  get hour() { return this.weather ? this.weather.hour : 12; }
  get phase() { return phaseOf(this.hour); }
  city() { return this.getCity && this.getCity(); }

  setEnabled(v) { this.enabled = !!v; for (const n of this.npcs) n.group.visible = this.enabled && !n.inside; }

  // ------------------------------------------------------------------ spawn / remove
  groundAt(x, z, y0 = 3) {
    this._o.set(x, y0 + 2.5, z); const hit = this.physics.castRay(this._o, this._down, 9);
    return hit ? hit.point.y : null;
  }

  freeSpot(x, z) {
    const city = this.city();
    if (x < MAP.minX + 10 || x > MAP.maxX - 10 || z < MAP.minZ + 10 || z > MAP.maxZ - 10) return false;
    if (city && city.hitsBuilding && city.hitsBuilding(x, z)) return false;
    if (city && city.canalClearance && city.canalClearance(x, z) < 4) return false;
    return true;
  }

  makeNpc(x, z, y, opts = {}) {
    const seed = 100 + this.seq++ * 7 + Math.floor(Math.random() * 5);
    const outfit = OUTFITS[seed % OUTFITS.length];
    const built = buildHumanoid({ outfit, seed });
    this.assetLoader.applyCharacterPBRMaterials(built.group);
    const group = new THREE.Group(); group.add(built.group); this.scene.add(group);
    const anim = new AnimationController(built.group, built.bones);
    anim.onFootstep = (side, p, v) => audio.step('npc', p, v);
    AnimationController.registerAll(anim, built.bones, STATES.map(([state, once]) => ({ state, once })), realLocomotionClips(built.bones));
    anim.transitionTo('idle', 0.01);
    const n = {
      id: seed, human: built, bones: built.bones, group, anim, pos: new THREE.Vector3(x, y, z), yaw: Math.random() * TAU, speed: 0, yawRate: 0,
      state: 'pause', waitT: 1 + Math.random() * 3, target: null, home: null, inside: false, outT: 0, walkSpeed: 1.05 + Math.random() * 0.35,
      stuckT: 0, lastX: x, lastZ: z, fleeT: 0, noHomeT: 0, groundT: Math.random() * 0.3, ...opts
    };
    group.position.copy(n.pos); group.rotation.y = n.yaw;
    this.assignRole(n);
    this.npcs.push(n); this.stats.spawned++;
    return n;
  }

  removeNpc(n) {
    if (n.tag) { disposeTag(n.tag); n.tag = null; }
    this.scene.remove(n.group);
    n.group.traverse((o) => { if (o.isMesh && o.geometry && o.geometry.userData && o.geometry.userData.own) o.geometry.dispose(); });
    const i = this.npcs.indexOf(n); if (i >= 0) this.npcs.splice(i, 1); this.stats.despawned++;
  }

  trySpawn() {
    if (this.npcs.length >= this.max) return;
    const ph = this.phase; if (ph === 'night' || (ph === 'dusk' && this.hour > 18.2)) return;
    const h = this.hero.position, city = this.city();
    // prefer stepping out of a real front door 25-60 m from the hero (looks like a person leaving home), else a free spot on a ring
    const homes = city && city.homesNear ? city.homesNear(h.x, h.z, 60).filter((q) => q.dist > 25 && this.doorUsable(q) && !this.npcs.some((n) => n.home && n.home.id === q.id)) : [];
    if (homes.length) {
      const q = homes[Math.floor(Math.random() * homes.length)];
      const y = this.groundAt(q.doorX, q.doorZ, h.y); if (y === null) return;
      const n = this.makeNpc(q.doorX, q.doorZ, y, { home: q }); n.yaw = q.yaw; this.startExit(n); return;
    }
    for (let k = 0; k < 8; k++) {
      const a = Math.random() * TAU, d = 28 + Math.random() * 25; const x = h.x + Math.sin(a) * d, z = h.z + Math.cos(a) * d;
      if (!this.freeSpot(x, z)) continue; if (this.npcs.some((n) => Math.hypot(n.pos.x - x, n.pos.z - z) < 8)) continue;
      const y = this.groundAt(x, z, h.y); if (y === null) continue; this.makeNpc(x, z, y); return;
    }
  }

  // ------------------------------------------------------------------ behaviour
  /** walk from the door out to the street (reverse of the way in), then roam */
  startExit(n) { n.route = [...n.home.route].reverse().slice(1); n.ri = 0; n.state = n.route.length ? 'exit' : 'pause'; n.waitT = 0.5; n.target = n.route.length ? n.route[0] : null; }
  startHome(n, home) { n.home = home; n.route = home.route; n.ri = 0; n.state = 'goHome'; n.target = n.route[0]; n.fails = 0; n.pathDone = false; n.path = this.planTo(n, n.target); }
  planTo(n, tg) { const r = this.nav.findPath(n.pos.x, n.pos.z, tg.x, tg.z, 4500); return r ? r.pts : []; }
  pickRoamTarget(n) {
    if (n.role && Math.random() < 0.75) { const t = this.pickRoleTarget(n); if (t) return t; }
    for (let i = 0; i < 10; i++) {
      const a = Math.random() * TAU, d = 8 + Math.random() * 22; const x = n.pos.x + Math.sin(a) * d, z = n.pos.z + Math.cos(a) * d;
      if (!this.freeSpot(x, z)) continue;
      let clear = true; const city = this.city();
      if (city && city.hitsBuilding) for (let s = 1; s < d; s += 2) if (city.hitsBuilding(n.pos.x + Math.sin(a) * s, n.pos.z + Math.cos(a) * s)) { clear = false; break; }
      if (clear) return { x, z };
    }
    return null;
  }

  chooseHome(n) {
    const city = this.city(); if (!city || !city.homesNear) return null;
    if (n.home) return n.home;
    const list = city.homesNear(n.pos.x, n.pos.z, 70);
    // only houses whose door (and gate) can really be stood on: the map has a few overlapping houses whose door sits inside the neighbour
    const hp = this.hero.position;
    return list.find((q) => Math.hypot(q.x - hp.x, q.z - hp.z) < 100 && this.doorUsable(q) && !this.npcs.some((o) => o !== n && o.home && o.home.id === q.id)) || null;
  }

  /** a house was blown up / pulled down: whoever lived there is outside again and looks for another home */
  onHouseLost(id) {
    for (const n of this.npcs) {
      if (!n.home || n.home.id !== id) continue;
      const h = n.home; n.home = null; n.route = null; n.path = null;
      if (n.inside) { n.inside = false; n.group.visible = this.enabled; n.pos.x = h.doorX; n.pos.z = h.doorZ; }
      n.state = 'pause'; n.waitT = 1.5;
    }
  }
  doorUsable(q) { if (q._ok === undefined) q._ok = q.route.every((p) => this.nav.freeAt(p.x, p.z, 0.4)); return q._ok; }

  nearestZombie(n) {
    let best = null, bd = 9; const zs = this.zombies && this.zombies.zombies; if (!zs) return null;
    for (const z of zs) { if (z.state === 'dead' || z.remove) continue; const d = Math.hypot(z.pos.x - n.pos.x, z.pos.z - n.pos.z); if (d < bd) { bd = d; best = z; } }
    return best;
  }

  /** push the person out of fences / walls (same maths as the partners) */
  resolveStatic(n, free) {
    const city = this.city(); if (!city || !city.blockersNear || free) return;
    const rad = 0.34;
    for (const [sx, sy, sz, hw, hh, hd, ry] of city.blockersNear(n.pos.x, n.pos.z, rad)) {
      if (sy + hh < n.pos.y + 0.3 || sy - hh > n.pos.y + 1.6) continue;
      const cs = Math.cos(ry || 0), sn = Math.sin(ry || 0), rx = n.pos.x - sx, rz = n.pos.z - sz;
      const lx = rx * cs - rz * sn, lz = rx * sn + rz * cs, qx = Math.max(-hw, Math.min(hw, lx)), qz = Math.max(-hd, Math.min(hd, lz));
      let nx = lx - qx, nz = lz - qz, d = Math.hypot(nx, nz), pen;
      if (d > 1e-6) { if (d >= rad) continue; pen = rad - d; nx /= d; nz /= d; }
      else { const ex = hw - Math.abs(lx), ez = hd - Math.abs(lz); if (ex < ez) { nx = Math.sign(lx) || 1; nz = 0; pen = ex + rad; } else { nx = 0; nz = Math.sign(lz) || 1; pen = ez + rad; } }
      n.pos.x += (nx * cs + nz * sn) * pen; n.pos.z += (-nx * sn + nz * cs) * pen;
    }
  }

  /** one decision step per person */
  think(n, dt) {
    const ph = this.phase, hero = this.hero.position;
    // zombies first: run
    const zb = this.nearestZombie(n);
    if (zb && !n.inside && n.state !== 'enter') {
      if (n.state !== 'flee') this.stats.fled++;
      n.state = 'flee'; n.fleeT = 3.5; n.target = { x: n.pos.x + (n.pos.x - zb.pos.x) * 6, z: n.pos.z + (n.pos.z - zb.pos.z) * 6 };
    }
    if (n.state === 'flee') { n.fleeT -= dt; if (n.fleeT <= 0 || !zb) { n.state = 'pause'; n.waitT = 1.5; n.target = null; } }

    if (n.inside) {
      // wait for daylight, then step out of the same door
      if ((ph === 'day' || (ph === 'dawn' && this.hour > n.wakeAt)) && !this.zombieNear(n.home, 14)) {
        n.inside = false; n.group.visible = this.enabled; n.hurry = 1; n.yaw = n.home.yaw; n.pos.x = n.home.doorX; n.pos.z = n.home.doorZ; this.startExit(n); this.stats.cameOut++;
      }
      return;
    }
    if ((ph === 'dusk' || ph === 'night') && n.state !== 'goHome' && n.state !== 'enter' && n.state !== 'flee') {
      const home = this.chooseHome(n);
      if (home) { this.startHome(n, home); n.wakeAt = 6.2 + Math.random() * 0.6; n.hurry = ph === 'night' ? 1.9 : 1.25; }
      else { n.state = 'leave'; n.target = { x: n.pos.x + (n.pos.x - hero.x) * 9, z: n.pos.z + (n.pos.z - hero.z) * 9 }; }
    }
    if (n.state === 'pause') {
      n.waitT -= dt;
      if (n.waitT <= 0) { const t = this.pickRoamTarget(n); if (t) { n.target = t; n.state = 'roam'; } else n.waitT = 2; }
    }
  }

  zombieNear(home, r) {
    const zs = this.zombies && this.zombies.zombies; if (!zs || !home) return false;
    return zs.some((z) => z.state !== 'dead' && !z.remove && Math.hypot(z.pos.x - home.doorX, z.pos.z - home.doorZ) < r);
  }

  step(n, dt) {
    let want = 0;
    if (n.target && (n.state === 'roam' || n.state === 'goHome' || n.state === 'exit' || n.state === 'flee' || n.state === 'leave')) {
      if (n.path && n.path.length && Math.hypot(n.path[0].x - n.pos.x, n.path[0].z - n.pos.z) < 0.9) { n.path.shift(); if (!n.path.length) n.pathDone = true; }
      const viaPath = !!(n.path && n.path.length);
      const tg = viaPath ? n.path[0] : n.target;
      const dx = tg.x - n.pos.x, dz = tg.z - n.pos.z, dist = Math.hypot(dx, dz);
      const routed = n.state === 'goHome' || n.state === 'exit';
      const last = routed && n.ri >= n.route.length - 1;
      const arrive = routed ? (last ? 0.7 : 1.0) : 1.2;
      // the A* path ends at the closest free cell: a gate/door point that is itself blocked by a prop still counts as reached from a few metres
      if (!viaPath && (dist < arrive || (routed && n.pathDone && dist < (last ? 3.0 : 4.5)))) {
        if (routed && !last) { n.ri++; n.target = n.route[n.ri]; n.path = []; n.pathDone = false; }
        else if (n.state === 'goHome') { n.state = 'enter'; n.outT = 0.9; n.target = null; }
        else { n.state = 'pause'; n.atWork = !!(n.target && n.target.role); n.waitT = n.atWork ? 14 + Math.random() * 20 : 2 + Math.random() * 5; n.target = null; }
      } else {
        const wantYaw = Math.atan2(dx, dz); const diff = wrap(wantYaw - n.yaw); n.yawRate = diff * Math.min(1, dt * 5); n.yaw += n.yawRate;
        const turnPenalty = Math.abs(diff) > 1.1 ? 0.1 : 1;
        want = (n.state === 'flee' ? 3.4 : n.walkSpeed * (n.hurry || 1)) * turnPenalty;
        // keep clear of the hero (stop 1.3 m away)
        const hd = Math.hypot(this.hero.position.x - n.pos.x, this.hero.position.z - n.pos.z);
        if (hd < 1.3 && n.state !== 'flee') want = 0;
      }
    } else if (n.state === 'enter') {
      n.outT -= dt; want = 0;
      if (n.outT <= 0) { n.inside = true; n.group.visible = false; n.state = 'inside'; this.stats.wentHome++; }
    }
    n.speed += (want - n.speed) * Math.min(1, dt * 4);
    if (n.speed > 0.02 && n.state !== 'enter') {
      const sx = n.pos.x, sz = n.pos.z; const nx = sx + Math.sin(n.yaw) * n.speed * dt, nz = sz + Math.cos(n.yaw) * n.speed * dt;
      const city = this.city(); const nearDoor = n.state === 'goHome' || n.state === 'exit';
      if (!nearDoor && city && city.hitsBuilding && city.hitsBuilding(nx, nz) && !city.hitsBuilding(sx, sz)) {
        // a wall ahead: turn around and choose something else
        this.stats.blockedTurns++; n.state = 'pause'; n.waitT = 0.4; n.target = null; n.speed = 0; n.yaw += Math.PI * (0.5 + Math.random() * 0.5);
      } else { n.pos.x = clamp(nx, MAP.minX + 4, MAP.maxX - 4); n.pos.z = clamp(nz, MAP.minZ + 4, MAP.maxZ - 4); }
      this.resolveStatic(n, nearDoor && n.home && Math.hypot(n.pos.x - n.home.doorX, n.pos.z - n.home.doorZ) < 3.0);
      // stuck detector: no progress for 3 s while walking -> new target
      n.stuckT += dt; if (n.stuckT > 3) { if (Math.hypot(n.pos.x - n.lastX, n.pos.z - n.lastZ) < 0.5) {
          if (n.state === 'goHome' || n.state === 'exit') { n.stuckEvents = (n.stuckEvents || 0) + 1; n.fails = (n.fails || 0) + 1; if (n.fails > 2 && n.state === 'goHome' && Math.hypot(n.pos.x - this.hero.position.x, n.pos.z - this.hero.position.z) > 30) { n.inside = true; n.group.visible = false; n.state = 'inside'; this.stats.wentHome++; this.stats.hiddenFar = (this.stats.hiddenFar || 0) + 1; }
          else if (n.fails > 4 && n.state === 'goHome') { n.state = 'leave'; n.target = { x: n.pos.x + (n.pos.x - this.hero.position.x) * 9, z: n.pos.z + (n.pos.z - this.hero.position.z) * 9 }; n.path = []; } else { n.pathDone = false; n.path = this.planTo(n, n.target); } }
          else { n.state = 'pause'; n.waitT = 0.5; n.target = null; }
        } n.stuckT = 0; n.lastX = n.pos.x; n.lastZ = n.pos.z; }
    }
  }

  // ------------------------------------------------------------------ per frame
  update(dt) {
    if (!this.enabled) return;
    dt = Math.min(dt, 0.1); this.t += dt;
    const hero = this.hero.position;
    this.spawnT -= dt; if (this.spawnT <= 0) { this.spawnT = 1.2; this.trySpawn(); }
    for (let i = this.npcs.length - 1; i >= 0; i--) {
      const n = this.npcs[i];
      const far = Math.hypot(n.pos.x - hero.x, n.pos.z - hero.z);
      if (far > (n.state === 'goHome' ? 220 : 120) && !n.inside && n.state !== 'enter') { this.removeNpc(n); continue; }
      if (n.state === 'leave' && far > 70) { this.removeNpc(n); continue; }
      this.think(n, dt);
      if (n.inside) continue;
      this.step(n, dt);
      // ground (a ray every few frames is plenty at walking speed)
      n.groundT -= dt; if (n.groundT <= 0) { n.groundT = 0.15; const y = this.groundAt(n.pos.x, n.pos.z, n.pos.y); if (y !== null) n.pos.y += clamp(y - n.pos.y, -0.4, 0.4); }
      n.group.position.copy(n.pos); n.group.rotation.y = n.yaw;
      if (n.say) { n.say.t -= dt; if (n.say.t <= 0) { disposeTag(n.say.sprite); n.say = null; n.tag = null; n.tagText = ''; } }
      this.updateTag(n, far);
      const sp = n.speed;
      n.anim.update(dt, { horizontalSpeed: sp, airTime: 0, verticalVelocity: 0, isCrouching: false, isSprinting: sp > 5.2, justJumped: false, yawRate: n.yawRate / Math.max(dt, 1e-4), yawDelta: n.yawRate, forwardSpeed: sp });
    }
  }

  // ------------------------------------------------------------------ jobs (a different one every game day), talking, cured people
  day() { return this.story ? this.story.s.day : 1; }
  assignRole(n) { n.role = roleFor(this.day(), n.id); n.duty = dutyFor(n.role, this.day(), n.id); }
  rerollRoles(day) { for (const n of this.npcs) { this.assignRole(n); n.atWork = false; if (!n.inside && n.state === 'roam') { n.state = 'pause'; n.waitT = 1; n.target = null; } if (n.tag) { disposeTag(n.tag); n.tag = null; n.tagText = ''; } } void day; }
  rolesToday() { return this.npcs.filter((n) => n.role).map((n) => ({ role: n.role.name, duty: n.duty, state: n.state, inside: n.inside })); }
  /** a place the job asks for, within ~60 m of the person: shop door, farm, lab post, park, another house ... (straight-line reachable) */
  anchorFor(n) {
    const city = this.city(); const key = n.role.anchor; const p = n.pos;
    if (key === 'lab') { const l = this.story && this.story.lab; if (l && Math.hypot(l.x - p.x, l.z - p.z) < 110) { const a = Math.random() * TAU; return { x: l.x + Math.sin(a) * (4 + Math.random() * 5), z: l.z + Math.cos(a) * (4 + Math.random() * 5) }; } return null; }
    if (key === 'park') { const parks = city && city.index && city.index.parks; if (!parks) return null; let best = null, bd = 120; for (const pk of parks) { const c = pk.pts.reduce((a, q) => ({ x: a.x + q[0] / pk.pts.length, z: a.z + q[1] / pk.pts.length }), { x: 0, z: 0 }); const d = Math.hypot(c.x - p.x, c.z - p.z); if (d < bd) { bd = d; best = c; } } return best ? { x: best.x + (Math.random() - 0.5) * 12, z: best.z + (Math.random() - 0.5) * 12 } : null; }
    if (!city || !city.homesNear) return null;
    const homes = city.homesNear(p.x, p.z, key === 'far_home' ? 95 : 65).filter((h) => h.route && h.route.length && this.doorUsable(h));
    const types = { shop: ['shop_row'], farm: ['farmhouse', 'farm_shed'], apartment: ['apartment'] }[key];
    let pool = types ? homes.filter((h) => types.includes(h.type)) : homes; if (key === 'far_home') pool = homes.filter((h) => h.dist > 40); if (!pool.length) pool = homes;
    if (!pool.length) return null; const h = pool[Math.floor(Math.random() * pool.length)]; const q = h.route[0]; return { x: q.x + (Math.random() - 0.5) * 1.5, z: q.z + (Math.random() - 0.5) * 1.5 };
  }
  pickRoleTarget(n) {
    const a = this.anchorFor(n); if (!a || !this.freeSpot(a.x, a.z)) return null;
    const city = this.city(), d = Math.hypot(a.x - n.pos.x, a.z - n.pos.z); if (d < 3) return null;
    const ux = (a.x - n.pos.x) / d, uz = (a.z - n.pos.z) / d;
    if (city && city.hitsBuilding) for (let s = 1.5; s < d; s += 1.5) if (city.hitsBuilding(n.pos.x + ux * s, n.pos.z + uz * s)) return null;
    return { x: a.x, z: a.z, role: true };
  }
  updateTag(n, far) {
    const want = far < 9 && !n.inside && n.role; const text = n.cured ? 'Theek hua insaan' : (want ? `${n.role.name}: ${n.duty}` : '');
    if (!want) { if (n.tag) { disposeTag(n.tag); n.tag = null; n.tagText = ''; } return; }
    if (n.say && n.say.t > 0) return;
    if (n.tagText !== text) { if (n.tag) disposeTag(n.tag); n.tag = makeTag(text, { color: '#ffffff', border: '#8fd0ff', width: 2.2, font: 24, maxLines: 2 }); n.tag.position.y = 2.15; n.group.add(n.tag); n.tagText = text; }
  }
  /** E next to a person: they turn to the hero and tell what their job is today (+ a hint when the story needs it) */
  talk(n) {
    if (!n.role) return null; const hp = this.hero.position; n.yaw = Math.atan2(hp.x - n.pos.x, hp.z - n.pos.z); n.state = 'pause'; n.waitT = 4; n.target = null; n.speed = 0;
    let text = n.cured ? 'Mujhe… sab yaad nahi. Shukriya, tum ne mujhe bacha liya.' : lineFor(n.role, this.day(), n.id);
    const st = this.story; if (st && !n.cured) {
      if (n.role.key === 'doctor') { const s = st.s; text += ` Tumhare paas ${s.samples}/3 namoone, ${s.doses} dose hain.`; }
      else if (n.role.key === 'forager' || n.role.key === 'courier') { const cr = st.items.items.find((i) => i.kind === 'crate'); if (cr) { const dx = cr.x - hp.x, dz = cr.z - hp.z; text += ` Ek crate (${cr.label.split(' (')[0]}) ${Math.round(Math.hypot(dx, dz))} meter door hai.`; } }
    }
    if (n.tag) { disposeTag(n.tag); n.tag = null; n.tagText = ''; }
    const b = makeTag(text, { color: '#fff', border: '#ffd060', width: 3.0, font: 22, maxLines: 3 }); b.position.y = 2.3; n.group.add(b); n.say = { sprite: b, t: 5 }; n.tag = b; n.tagText = '__say';
    return { role: n.cured ? 'Theek hua insaan' : n.role.name, text };
  }
  spawnCured(x, z) {
    const y = this.groundAt(x, z, this.hero.position.y); const n = this.makeNpc(x, z, y == null ? this.hero.position.y : y, { cured: true }); n.state = 'pause'; n.waitT = 5; n.hurry = 1;
    const b = makeTag('Main… theek hoon? Shukriya!', { color: '#fff', border: '#55ff9a', width: 2.6, font: 24, maxLines: 2 }); b.position.y = 2.3; n.group.add(b); n.say = { sprite: b, t: 5 }; n.tag = b; n.tagText = '__say';
    this.stats.cured = (this.stats.cured || 0) + 1; return n;
  }

  status() {
    const by = {}; for (const n of this.npcs) by[n.state] = (by[n.state] || 0) + 1;
    return { enabled: this.enabled, hour: +this.hour.toFixed(2), phase: this.phase, count: this.npcs.length, visible: this.npcs.filter((n) => !n.inside).length, inside: this.npcs.filter((n) => n.inside).length, states: by, stats: { ...this.stats } };
  }
}
