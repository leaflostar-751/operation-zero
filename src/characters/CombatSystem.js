import { meleeChain } from './MotionPolish.js';
import { feel } from '../core/CameraFeel.js';
import { audio } from '../audio/AudioManager.js';
import * as THREE from 'three';
import { buildGun } from './GunModels.js';
import { Loadout, WEAPONS, falloff } from '../game/Guns.js';
import { solveTwoBone, rotateBoneAboutAxis } from './TwoBoneIK.js';

const UP = new THREE.Vector3(0, 1, 0);
const TAU = Math.PI * 2;

const wrapAngle = (a) => {
  while (a > Math.PI) a -= TAU;
  while (a < -Math.PI) a += TAU;
  return a;
};
const smooth = (x) => x * x * (3 - 2 * x);
const damp = (cur, target, rate, dt) => cur + (target - cur) * (1 - Math.exp(-rate * dt));

// ---- tiny WebAudio synth so shooting has sound without any asset files -------------
class GunAudio {
  constructor() {
    this.ctx = null;
    this.noise = null;
    this.master = null;
  }
  ensure() {
    if (this.ctx) return this.ctx.state !== 'closed';
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.5;
      this.master.connect(this.ctx.destination);
      const len = this.ctx.sampleRate * 0.5;
      this.noise = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = this.noise.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      return true;
    } catch (_) {
      this.ctx = null;
      return false;
    }
  }
  _burst({ dur, gain, lp, hp = 0, type = 'noise', f0 = 120, f1 = 40 }) {
    if (!this.ensure()) return;
    const t = this.ctx.currentTime;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    let src;
    if (type === 'noise') {
      src = this.ctx.createBufferSource();
      src.buffer = this.noise;
      src.playbackRate.value = 0.8 + Math.random() * 0.4;
    } else {
      src = this.ctx.createOscillator();
      src.frequency.setValueAtTime(f0, t);
      src.frequency.exponentialRampToValueAtTime(f1, t + dur);
    }
    const lpf = this.ctx.createBiquadFilter();
    lpf.type = 'lowpass';
    lpf.frequency.value = lp;
    src.connect(lpf);
    let last = lpf;
    if (hp) {
      const hpf = this.ctx.createBiquadFilter();
      hpf.type = 'highpass';
      hpf.frequency.value = hp;
      lpf.connect(hpf);
      last = hpf;
    }
    last.connect(g);
    g.connect(this.master);
    src.start(t);
    src.stop(t + dur + 0.02);
  }
  /** st = the gun's stats: noise 1 = a rifle, 0.25 = suppressed, 1.3+ = shotgun / marksman. cls picks the body of the sound. */
  shot(st) {
    const n = st ? st.noise : 1, cls = st ? st.cls : '';
    const deep = cls === 'Shotgun' ? 0.7 : cls === 'Marksman rifle' ? 0.8 : cls === 'Pistol' || cls === 'SMG' ? 1.35 : cls === 'Light machine gun' ? 0.9 : 1;
    this._burst({ dur: 0.16 * (n > 1.2 ? 1.5 : 1), gain: 0.55 * Math.min(1.3, n), lp: 3200 * (n < 0.5 ? 0.35 : 1) * deep, hp: 300 });
    this._burst({ dur: 0.12 * (n > 1.2 ? 1.6 : 1), gain: 0.7 * Math.min(1.3, n), lp: 400, type: 'osc', f0: 140 * deep, f1: 38 });
    if (cls === 'Marksman rifle') this._burst({ dur: 0.3, gain: 0.25, lp: 1400, hp: 500 });   // supersonic crack tail
  }
  rack() { this._burst({ dur: 0.05, gain: 0.32, lp: 3500, hp: 900 }); this._burst({ dur: 0.07, gain: 0.3, lp: 1800, type: 'osc', f0: 900, f1: 500 }); }
  pump() { this._burst({ dur: 0.09, gain: 0.4, lp: 2200, hp: 400 }); this._burst({ dur: 0.1, gain: 0.3, lp: 600, type: 'osc', f0: 220, f1: 120 }); }
  clack() { this._burst({ dur: 0.05, gain: 0.25, lp: 3000, hp: 1500 }); }
  dry() {
    this._burst({ dur: 0.04, gain: 0.25, lp: 5000, hp: 2000 });
  }
  click() {
    this._burst({ dur: 0.05, gain: 0.3, lp: 4000, hp: 1200 });
  }
  hit() {
    this._burst({ dur: 0.07, gain: 0.35, lp: 2500, hp: 700 });
  }
  thud() {
    this._burst({ dur: 0.12, gain: 0.5, lp: 300, type: 'osc', f0: 90, f1: 40 });
  }
}

/**
 * Weapons, shooting, reloading and melee for the hero.
 * - update()  : fixed step (state machines, firing)
 * - applyPose(): after animation + foot IK: torso aim, weapon placement, arm/leg IK
 * - updateFrame(): per displayed frame (camera zoom, recoil, effects)
 */
export class CombatSystem {
  constructor(scene, physics, camera, hero, cameraController, loadout = null) {
    this.scene = scene;
    this.physics = physics;
    this.camera = camera;
    this.hero = hero;
    this.cameraController = cameraController;
    this.audio = new GunAudio();

    // state
    this.equipped = true;
    this.aiming = false;
    this.aimBlend = 0;
    this.facingAim = false;
    this.facingBlend = 0;
    this.sprintBlend = 0;
    this.lastCombatTime = -99;
    this.time = 0;

    this.loadout = loadout || new Loadout();
    this.models = {};
    this.rifle = null;
    this.wid = this.loadout.current;
    this.stats = null;
    this.reload = null; // { kind: 'tactical' | 'empty' | 'shell', t, dur, first }
    this.swap = null; // { to, t, dur, switched }
    this.pendingSwap = null;
    this.prevFire = false;
    this.burstLeft = 0;
    this.pumpAfter = 0;
    this.pumpKick = 0;
    this.cooldown = 0;
    this.reloadT = -1; // -1 = not reloading, else 0..1
    this.bloom = 0;
    this.bladeAngle = -0.55;   // chest turned a little away from the target, like a real shooting stance
    this.kick = 0; // weapon kick 0..1 (decays)
    this.recoilPitch = 0;
    this.recoilYaw = 0;
    this.hitMarkerTimer = 0;
    this.melee = null; // { type, t, dur, hand, hit }
    this.meleeCooldown = 0;
    this.nextPunchHand = 0;
    this.weaponHideTimer = 0;
    this.kills = 0;
    this.shotsFired = 0;

    this.targets = new Map(); // collider key -> target
    this.targetList = [];

    // weapon (built from data: see game/Guns.js, characters/GunModels.js)
    this.hero.combat = this;
    this.activate(this.wid);

    this._tmp = {
      v1: new THREE.Vector3(),
      v2: new THREE.Vector3(),
      v3: new THREE.Vector3(),
      v4: new THREE.Vector3(),
      v5: new THREE.Vector3(),
      q1: new THREE.Quaternion(),
      q2: new THREE.Quaternion(),
      m1: new THREE.Matrix4(),
      camPos: new THREE.Vector3(),
      camDir: new THREE.Vector3(),
      aimPoint: new THREE.Vector3(),
      muzzle: new THREE.Vector3(),
      shotDir: new THREE.Vector3(),
      baseDir: new THREE.Vector3(),
      dkR: new THREE.Vector3(),
      dkU: new THREE.Vector3(),
      pole: new THREE.Vector3(),
      side: new THREE.Vector3(),
      fwd: new THREE.Vector3(),
      hand: new THREE.Vector3()
    };

    this.buildEffects();
    this.buildDebris();
    this.buildHUDHooks();
    this.activate(this.wid); // re-parent the muzzle flash now that it exists
  }

  // ---------------------------------------------------------------- effects
  buildEffects() {
    // muzzle flash: two crossed additive quads + one pre-created point light (no shader recompiles)
    const flashMat = new THREE.MeshBasicMaterial({
      color: 0xffc27a,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      fog: false
    });
    this.flash = new THREE.Group();
    const q1 = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.34), flashMat);
    const q2 = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.34), flashMat);
    q2.rotation.z = Math.PI / 4;
    const q3 = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.34), flashMat);
    q3.rotation.y = Math.PI / 2;
    q3.position.z = 0.1;
    this.flash.add(q1, q2, q3);
    this.flashMat = flashMat;
    this.flash.visible = false;
    this.rifle.muzzle.add(this.flash);

    this.flashLight = new THREE.PointLight(0xffb060, 0, 9, 2);
    this.flashLight.castShadow = false;
    this.rifle.muzzle.add(this.flashLight);
    this.flashTimer = 0;

    // tracers
    this.tracers = [];
    const tracerGeo = new THREE.BoxGeometry(0.012, 0.012, 1);
    tracerGeo.translate(0, 0, 0.5);
    for (let i = 0; i < 14; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xffd9a0,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        fog: false
      });
      const m = new THREE.Mesh(tracerGeo, mat);
      m.visible = false;
      m.frustumCulled = false;
      this.scene.add(m);
      this.tracers.push({ mesh: m, life: 0 });
    }
    this.tracerIdx = 0;

    // sparks (one Points object)
    this.sparkCount = 320;
    const sg = new THREE.BufferGeometry();
    this.sparkPos = new Float32Array(this.sparkCount * 3).fill(-9999);
    sg.setAttribute('position', new THREE.BufferAttribute(this.sparkPos, 3));
    this.sparkVel = new Float32Array(this.sparkCount * 3);
    this.sparkLife = new Float32Array(this.sparkCount);
    this.sparkMat = new THREE.PointsMaterial({
      color: 0xffc070,
      size: 0.045,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      sizeAttenuation: true,
      fog: false
    });
    this.sparks = new THREE.Points(sg, this.sparkMat);
    this.sparks.frustumCulled = false;
    this.scene.add(this.sparks);
    this.sparkIdx = 0;

    // bullet-hole decals
    this.decals = [];
    const decalGeo = new THREE.CircleGeometry(0.045, 10);
    const decalMat = new THREE.MeshBasicMaterial({
      color: 0x0a0a0a,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4
    });
    for (let i = 0; i < 28; i++) {
      const d = new THREE.Mesh(decalGeo, decalMat);
      d.visible = false;
      this.scene.add(d);
      this.decals.push({ mesh: d, life: 0 });
    }
    this.decalIdx = 0;
  }

  buildHUDHooks() {
    this.ammoEl = document.getElementById('hud-ammo');
    this.ammoResEl = document.getElementById('hud-ammo-reserve');
    this.weaponNameEl = document.getElementById('hud-weapon-name');
    this.hitMarkerEl = document.getElementById('hitmarker');
    this.reloadEl = document.getElementById('hud-reload');
    this.reticleEl = document.getElementById('reticle');
    // extra HUD: fire mode, attachment line, weapon slots, scope overlay (created here, so index.html stays as it was)
    const box = document.getElementById('ammo-hud');
    if (box && !document.getElementById('hud-firemode')) {
      const fm = document.createElement('div'); fm.id = 'hud-firemode'; box.insertBefore(fm, document.getElementById('hud-reload'));
      const sl = document.createElement('div'); sl.id = 'hud-slots'; box.appendChild(sl);
    }
    this.fireModeEl = document.getElementById('hud-firemode');
    this.slotsEl = document.getElementById('hud-slots');
    if (!document.getElementById('scope-ov')) { const o = document.createElement('div'); o.id = 'scope-ov'; document.body.appendChild(o); }
    this.scopeEl = document.getElementById('scope-ov');
    this.renderHudStatic();
  }

  renderHudStatic() {
    const st = this.stats; if (!st) return;
    if (this.weaponNameEl) this.weaponNameEl.textContent = st.name;
    const g = this.loadout.gun(this.wid);
    if (this.fireModeEl) {
      const fitted = Object.entries(g.att).filter(([slot, id]) => id !== 'iron' && id !== 'none' && id !== 'std').length;
      this.fireModeEl.textContent = `${g.fireMode.toUpperCase()} · ${st.ammo === '556' ? '5.56' : st.ammo === '762' ? '7.62' : st.ammo === '12g' ? '12 GA' : '9 MM'}${fitted ? ` · ${fitted} ATTACH` : ''}`;
    }
    if (this.slotsEl) {
      this.slotsEl.innerHTML = this.loadout.order.map((id, i) => `<span class="${id === this.wid ? 'on' : ''}">${i + 1} ${WEAPONS[id].name.split(' ')[0]}</span>`).join('');
    }
  }

  updateAmmoHUD() {
    const g = this.loadout.gun(this.wid); if (!g) return;
    if (this.ammoEl) this.ammoEl.innerHTML = String(g.mag).padStart(2, '0') + (g.chambered ? '<small class="chm">+1</small>' : '');
    if (this.ammoResEl) this.ammoResEl.textContent = String(this.reserve);
    if (this.reloadEl) {
      this.reloadEl.classList.toggle('hidden', this.reloadT < 0 && !this.swap);
      if (this.reload) this.reloadEl.textContent = this.reload.kind === 'empty' ? 'EMPTY RELOAD' : this.reload.kind === 'shell' ? 'LOADING SHELLS' : 'RELOADING';
      else if (this.swap) this.reloadEl.textContent = 'SWITCHING';
    }
  }

  // ------------------------------------------------------------ weapons: build, switch, attachments
  /** Make `id` the weapon in the hands (no animation). */
  activate(id) {
    const g = this.loadout.gun(id); if (!g) return;
    if (this.rifle) this.rifle.group.visible = false;
    let m = this.models[id];
    if (!m) { m = buildGun(id, g.att); this.models[id] = m; this.hero.rootGroup.add(m.group); }
    this.rifle = m; this.wid = id; this.loadout.current = id; this.stats = this.loadout.stats(id);
    this.magHome = m.magHome; this.gripLHome = m.gripL.position.clone();
    if (this.flash) { m.muzzle.add(this.flash); m.muzzle.add(this.flashLight); }
    this.loadout.save();
    this.renderHudStatic(); this.updateAmmoHUD();
  }

  /** Attachments changed in the shop: rebuild that gun's model. */
  refreshModel(id) {
    const old = this.models[id];
    if (old) { this.hero.rootGroup.remove(old.group); old.dispose(); delete this.models[id]; }
    if (id === this.wid) { this.rifle = null; this.activate(id); }
  }

  requestSlot(i) { const id = this.loadout.order[i]; if (id && id !== this.wid) this.pendingSwap = id; }
  cycleWeapon(dir = 1) { const o = this.loadout.order; if (o.length < 2) return; this.pendingSwap = o[(o.indexOf(this.wid) + dir + o.length) % o.length]; }
  cycleFireMode() { const m = this.loadout.cycleFireMode(this.wid); this.audio.click(); this.renderHudStatic(); return m; }

  beginSwap(to) {
    if (this.melee || this.swap || !this.loadout.gun(to) || to === this.wid) return;
    this.cancelReload(); this.burstLeft = 0;
    if (!this.equipped) { this.equipped = true; this.activate(to); return; }
    const st = this.loadout.stats(to);
    this.swap = { to, t: 0, dur: 0.24 + st.drawTime, switched: false };
    this.audio.clack();
  }
  updateSwap(dt) {
    const w = this.swap; if (!w) return;
    w.t += dt;
    if (!w.switched && w.t >= 0.24) { w.switched = true; this.activate(w.to); this.audio.click(); }
    if (w.t >= w.dur) { this.swap = null; this.updateAmmoHUD(); }
  }

  // ------------------------------------------------------------ reloading
  tryReload() {
    if (this.reload || this.swap || this.melee) return false;
    const kind = this.loadout.reloadKind(this.wid); if (!kind) return false;
    this.reload = { kind, t: 0, dur: kind === 'shell' ? 0 : this.loadout.reloadTime(this.wid, kind), first: true, magOut: false, racked: false };
    this.reloadT = 0; this.audio.click(); this.updateAmmoHUD(); return true;
  }
  cancelReload() { if (this.reload || this.reloadT >= 0) { this.reload = null; this.reloadT = -1; this.updateAmmoHUD(); } }
  /** animation phase of the mag swap 0..1 (an empty reload spends its last 20% on the charging handle) */
  magPhase() { const r = this.reload; if (!r || r.kind === 'shell') return -1; return r.kind === 'empty' ? Math.min(1, this.reloadT / 0.8) : this.reloadT; }
  rackPhase() { const r = this.reload; if (!r || r.kind !== 'empty' || this.reloadT < 0.8) return -1; return (this.reloadT - 0.8) / 0.2; }

  updateReload(dt) {
    const r = this.reload; if (!r) { this.reloadT = -1; return; }
    const st = this.stats;
    if (r.kind === 'shell') {
      const dur = r.first ? st.reloadStart + st.shellTime : st.shellTime;
      r.t += dt; this.reloadT = Math.min(0.999, r.t / dur);
      if (r.t >= dur) {
        r.t = 0; r.first = false;
        if (this.loadout.loadShell(this.wid)) this.audio.click();
        this.updateAmmoHUD();
        const g = this.loadout.gun(this.wid);
        if (g.mag >= st.magSize || this.loadout.reserveOf(this.wid) <= 0) { this.loadout.save(); this.cancelReload(); }
      }
      return;
    }
    const prevU = this.magPhase();
    r.t += dt; this.reloadT = Math.min(1, r.t / r.dur);
    const u = this.magPhase();
    if (prevU < 0.28 && u >= 0.28) {
      this.audio.click();
      if (r.kind === 'empty') this.dropMag();   // an empty mag is thrown away; a tactical reload stows it
    }
    if (prevU < 0.74 && u >= 0.74) this.audio.click();
    if (r.kind === 'empty' && !r.racked && this.reloadT >= 0.86) { r.racked = true; this.audio.rack(); }
    if (this.reloadT >= 1) { this.loadout.finishMagReload(this.wid, r.kind); this.cancelReload(); }
  }

  /** Register something shootable / punchable. */
  addTarget(collider, target) {
    this.targets.set(collider.handle ?? collider, target);
    if (!this.targetList.includes(target)) this.targetList.push(target);
  }

  /** Unregister a target (dead zombie, converted civilian). */
  removeTarget(target) {
    for (const [k, v] of this.targets) if (v === target) this.targets.delete(k);
    const i = this.targetList.indexOf(target);
    if (i >= 0) this.targetList.splice(i, 1);
  }

  // ----------------------------------------------------------------- helpers
  get isReloading() {
    return this.reloadT >= 0;
  }
  // legacy accessors (tests / respawn code): rounds ready to fire and loose rounds of the gun in hand
  get ammo() { return this.loadout.loaded(this.wid); }
  set ammo(v) { const g = this.loadout.gun(this.wid); if (g) { g.mag = Math.max(0, v - g.chambered); this.updateAmmoHUD(); } }
  get reserve() { return this.loadout.reserveOf(this.wid); }
  set reserve(v) { const w = WEAPONS[this.wid]; if (w) { this.loadout.reserve[w.ammo] = v; } }
  refillAll() { this.loadout.refillAll(); this.cancelReload(); this.updateAmmoHUD(); }

  /** Aim ray from the displayed camera. */
  readCamera() {
    const t = this._tmp;
    this.camera.getWorldPosition(t.camPos);
    this.camera.getWorldDirection(t.camDir);
  }

  aimYawModel() {
    // model forward is atan2(x, z); camera forward is yaw + PI
    return this.cameraController.yaw + Math.PI;
  }

  // ------------------------------------------------------------- fixed step
  update(dt, step) {
    this.time += dt;
    const hero = this.hero;
    if (hero.externalControl) {
      // driving / scripted: weapon away, no shooting
      this.rifle.group.visible = false;
      this.aiming = false;
      this.facingAim = false;
      this.cancelReload();
      this.swap = null;
      return;
    }

    if (step.weaponToggleJustPressed && !this.melee) {
      this.equipped = !this.equipped;
      this.cancelReload();
      this.swap = null;
      this.audio.click();
    }
    if (this.pendingSwap) { const to = this.pendingSwap; this.pendingSwap = null; this.beginSwap(to); }
    this.updateSwap(dt);
    const swapping = !!this.swap;

    const armed = this.equipped;
    const alive = hero.health > 0; // a dead hero cannot shoot or punch
    this.cooldown = Math.max(0, this.cooldown - dt);
    this.pumpKick = Math.max(0, this.pumpKick - dt / Math.max(0.3, (this.stats.fireInterval > 0.5 ? this.stats.fireInterval * 0.85 : 0.5)));
    if (this.pumpAfter > 0) { this.pumpAfter -= dt; if (this.pumpAfter <= 0) { this.ejectCasing('shell'); this.audio.pump(); } }
    this.meleeCooldown = Math.max(0, this.meleeCooldown - dt);
    this.bloom = Math.max(0, this.bloom - dt * 0.012);
    this.kick = Math.max(0, this.kick - dt * 9);
    this.weaponHideTimer = Math.max(0, this.weaponHideTimer - dt);

    const canAct = !this.melee && !hero.isSprinting;
    this.aiming = armed && step.aim && !hero.isSprinting && !this.melee && this.weaponHideTimer <= 0;

    // melee
    if (alive && !this.melee && this.meleeCooldown <= 0) {
      if (step.punchJustPressed) this.startMelee('punch');
      else if (step.kickJustPressed && hero.isGrounded && !hero.isCrouching) this.startMelee('kick');
    }
    if (this.melee) this.updateMelee(dt);

    // reload
    if (armed && !this.melee && !swapping) {
      if (step.reloadJustPressed) this.tryReload();
      this.updateReload(dt);
    } else if (this.melee || swapping) {
      this.cancelReload();
    }

    // fire: auto repeats while held, semi / burst need a fresh press, pump and bolt repeat after their cycle time
    const trigger = !!(alive && armed && step.fire && canAct && this.weaponHideTimer <= 0 && !swapping);
    const edge = trigger && !this.prevFire;
    this.prevFire = trigger;
    this.handleTrigger(trigger, edge);

    this.facingAim =
      armed && (this.aiming || this.time - this.lastCombatTime < 3.0 || (step.fire && canAct)) && !this.melee;
  }

  handleTrigger(trigger, edge) {
    const g = this.loadout.gun(this.wid), st = this.stats, mode = g.fireMode;
    // burst: the remaining rounds of the burst come out by themselves
    if (this.burstLeft > 0) {
      if (this.cooldown <= 0 && !this.isReloading) {
        if (this.loadout.readiness(this.wid) === 'ready') { this.shootOnce(); this.burstLeft--; } else this.burstLeft = 0;
      }
      return;
    }
    if (!trigger) return;
    // a shotgun reload stops the moment you pull the trigger (if a shell is chambered)
    if (this.reload && this.reload.kind === 'shell' && g.chambered) this.cancelReload();
    if (this.isReloading || this.cooldown > 0) return;
    if (!(mode === 'auto' || mode === 'pump' || edge)) return;
    const ready = this.loadout.readiness(this.wid);
    if (ready === 'ready') {
      this.shootOnce();
      if (mode === 'burst') this.burstLeft = 2;
    } else if (ready === 'rack') {
      // shells in the tube but nothing chambered: work the pump
      this.loadout.rack(this.wid); this.cooldown = 0.6; this.pumpKick = 1; this.audio.pump(); this.updateAmmoHUD();
    } else if (edge || mode === 'auto') {
      this.cooldown = 0.25;
      this.audio.dry();
      this.tryReload(); // auto reload on empty (if there is anything to load)
    }
  }

  // Total aim error right now, in radians (radius of the cone the bullet can leave in).
  // gun's own accuracy + shooter error (hip is loose, ADS is tight) + moving + a little heat from rapid fire.
  currentCone() {
    const st = this.stats, hero = this.hero, a = this.aimBlend;
    let c = st.spreadAim + (1 - a) * st.spreadHip;
    if (hero.smoothedSpeed > 0.6) c += st.spreadMove * (1 - 0.5 * a);
    if (hero.isCrouching) c *= 0.8;
    return c + this.bloom;
  }

  // Random direction inside a round cone (uniform over the disc, not a box) around `axis`.
  sampleCone(axis, radius, out) {
    const t = this._tmp;
    const r = radius * Math.sqrt(Math.random());
    const th = Math.random() * TAU;
    t.dkR.set(0, 1, 0).cross(axis);
    if (t.dkR.lengthSq() < 1e-8) t.dkR.set(1, 0, 0);
    t.dkR.normalize();
    t.dkU.crossVectors(axis, t.dkR);
    return out.copy(axis).addScaledVector(t.dkR, r * Math.cos(th)).addScaledVector(t.dkU, r * Math.sin(th)).normalize();
  }

  shootOnce() {
    const t = this._tmp;
    this.readCamera();
    const hero = this.hero, st = this.stats;
    if (!this.loadout.fireOne(this.wid)) return;
    const shell = st.mode === 'shell';
    if (shell) { this.loadout.rack(this.wid); this.pumpKick = 1; this.pumpAfter = 0.32; }   // the pump chambers the next shell during the cooldown
    this.shotsFired += 1;
    this.cooldown = st.fireInterval;
    this.lastCombatTime = this.time;
    this.kick = Math.min(1.7, 0.45 + st.recoilPitch / 0.0075 * 0.55);

    const aimed = this.aimBlend > 0.5;
    const cone = this.currentCone();
    this.lastCone = cone;
    this.bloom = Math.min(st.bloomMax, this.bloom + st.bloom);
    // one shooter error per trigger pull (all shotgun pellets share it), then the gun's own scatter
    this.sampleCone(t.camDir, cone, t.baseDir);
    const pellets = st.pellets || 1;
    let firstEnd = null;
    this.rifle.muzzle.getWorldPosition(t.muzzle);
    const muzzle = t.muzzle.clone();
    // the aim ray starts level with the muzzle, never behind the shoulder, so a wall beside the camera can't send the bullet backwards
    const behind = Math.max(0, t.v2.subVectors(muzzle, t.camPos).dot(t.camDir));
    if (!t.rayStart) t.rayStart = new THREE.Vector3();
    t.rayStart.copy(t.camPos).addScaledVector(t.camDir, behind);
    for (let p = 0; p < pellets; p++) {
      const dir = pellets > 1 ? this.sampleCone(t.baseDir, st.pelletCone, t.shotDir) : t.shotDir.copy(t.baseDir);
      const camHit = this.physics.castRay(t.rayStart, dir, st.range, hero.collider);
      if (camHit) t.aimPoint.copy(camHit.point);
      else t.aimPoint.copy(t.rayStart).addScaledVector(dir, st.range);
      // bullet leaves the muzzle towards that point (so the muzzle behind cover can't shoot through it)
      const toAim = t.v1.subVectors(t.aimPoint, muzzle);
      const dist = toAim.length();
      toAim.normalize();
      const hit = this.physics.castRay(muzzle, toAim, Math.max(0.01, dist + 0.5), hero.collider);
      const endPoint = hit ? hit.point.clone() : t.aimPoint.clone();
      if (p < 3 && !st.suppressed) this.spawnTracer(muzzle, endPoint);
      else if (p < 1) this.spawnTracer(muzzle, endPoint, 0.35);
      if (!firstEnd) firstEnd = endPoint;
      if (hit) {
        const d = muzzle.distanceTo(hit.point);
        this.applyHit(hit, toAim.clone(), st.damage * falloff(d, st.range), 'bullet');
      }
    }

    if (st.flash > 0.05) {
      this.flashTimer = 0.05;
      this.flash.rotation.z = Math.random() * TAU;
      this.flash.scale.setScalar(st.flash * (shell ? 1.7 : 1));
      this.flashMat.opacity = 0.9;
      this.flash.visible = true;
      this.flashLight.intensity = 14 * st.flash;
    }
    this.audio.shot(st);
    feel.shot(st);
    if (!shell) this.ejectCasing('brass');

    // recoil
    this.recoilPitch += st.recoilPitch * (aimed ? 0.8 : 1);
    this.recoilYaw += (Math.random() - 0.5) * 2 * st.recoilYaw;

    this.updateAmmoHUD();
  }

  // ------------------------------------------------------- brass, shells and dropped magazines
  buildDebris() {
    this.debrisGeo = {
      brass: new THREE.BoxGeometry(0.009, 0.009, 0.03),
      shell: new THREE.CylinderGeometry(0.009, 0.009, 0.05, 8),
      mag: new THREE.BoxGeometry(0.03, 0.12, 0.05)
    };
    this.debrisMat = {
      brass: new THREE.MeshStandardMaterial({ color: 0xd1a84c, metalness: 0.85, roughness: 0.32 }),
      shell: new THREE.MeshStandardMaterial({ color: 0xb03030, metalness: 0.1, roughness: 0.6 }),
      mag: new THREE.MeshStandardMaterial({ color: 0x2f3136, metalness: 0.2, roughness: 0.7 })
    };
    this.debris = [];
    for (let i = 0; i < 28; i++) {
      const m = new THREE.Mesh(this.debrisGeo.brass, this.debrisMat.brass);
      m.visible = false; m.castShadow = false; m.frustumCulled = false;
      this.scene.add(m);
      this.debris.push({ mesh: m, vel: new THREE.Vector3(), spin: new THREE.Vector3(), life: 0, y0: 0, kind: 'brass', bounced: false });
    }
    this.debrisIdx = 0;
  }
  spawnDebris(kind, pos, vel, life = 4) {
    const d = this.debris[this.debrisIdx++ % this.debris.length];
    d.kind = kind; d.mesh.geometry = this.debrisGeo[kind]; d.mesh.material = this.debrisMat[kind];
    d.mesh.position.copy(pos); d.mesh.scale.setScalar(1); d.mesh.visible = true;
    d.mesh.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
    d.vel.copy(vel); d.spin.set((Math.random() - 0.5) * 18, (Math.random() - 0.5) * 18, (Math.random() - 0.5) * 18);
    d.life = life; d.life0 = life; d.y0 = this.hero.position.y + (kind === 'mag' ? 0.06 : 0.01); d.bounced = false;
  }
  ejectCasing(kind) {
    if (this.hero.externalControl || !this.rifle) return;
    const pos = new THREE.Vector3();
    this.rifle.ejectPoint.getWorldPosition(pos);
    // to the weapon's right and a little up / back
    const q = new THREE.Quaternion(); this.rifle.group.getWorldQuaternion(q);
    const v = new THREE.Vector3(-(1.6 + Math.random() * 0.8), 1.2 + Math.random() * 0.7, -0.5 - Math.random() * 0.6).applyQuaternion(q);
    this.spawnDebris(kind, pos, v, 3.5);
  }
  dropMag() {
    if (!this.rifle) return;
    const pos = new THREE.Vector3(); this.rifle.magazine.getWorldPosition(pos);
    this.spawnDebris('mag', pos, new THREE.Vector3((Math.random() - 0.5) * 0.4, -0.5, (Math.random() - 0.5) * 0.4), 9);
  }
  updateDebris(dt) {
    for (const d of this.debris) {
      if (d.life <= 0) continue;
      d.life -= dt;
      if (d.life <= 0) { d.mesh.visible = false; continue; }
      d.vel.y -= 9.8 * dt;
      d.mesh.position.addScaledVector(d.vel, dt);
      if (d.mesh.position.y <= d.y0) {
        d.mesh.position.y = d.y0;
        if (!d.bounced && d.vel.y < -1) { d.bounced = true; d.vel.y *= -0.28; d.vel.x *= 0.5; d.vel.z *= 0.5; this.audio.clack(); }
        else { d.vel.set(0, 0, 0); d.spin.multiplyScalar(0.0); }
      }
      d.mesh.rotation.x += d.spin.x * dt; d.mesh.rotation.y += d.spin.y * dt; d.mesh.rotation.z += d.spin.z * dt;
      if (d.life < 0.6) d.mesh.scale.setScalar(Math.max(0.01, d.life / 0.6));
    }
  }

  applyHit(hit, dir, damage, kind) {
    const key = hit.collider.handle ?? hit.collider;
    const target = this.targets.get(key);
    if (target) {
      if (target.onHit) target.onHit(damage, dir, hit.point, kind);
      this.hitMarkerTimer = 0.18;
      this.audio.hit();
    } else {
      // dynamic rigid bodies get pushed
      const entry = this.physics.dynamicSyncList.find((e) => e.collider === hit.collider);
      if (entry && entry.body && !entry.isHeld) {
        const imp = kind === 'bullet' ? 7 : 20;
        try {
          entry.body.applyImpulseAtPoint(
            { x: dir.x * imp, y: dir.y * imp * 0.4, z: dir.z * imp },
            { x: hit.point.x, y: hit.point.y, z: hit.point.z },
            true
          );
        } catch (_) {
          entry.body.applyImpulse({ x: dir.x * imp, y: dir.y * imp * 0.4, z: dir.z * imp }, true);
        }
      }
    }
    if (kind === 'bullet') { this.spawnImpact(hit.point, hit.normal, !!target); audio.impact(hit.point, target ? 'flesh' : 'wall'); }
  }

  /** someone else fired from `from` to `to`: plays the supersonic whizz if it passes close to the player (no enemy gunmen yet; GOKU/tests call it) */
  incomingShot(from, to) { return audio.flyby(from, to); }

  spawnTracer(from, to, strength = 0.75) {
    const tr = this.tracers[this.tracerIdx++ % this.tracers.length];
    const len = from.distanceTo(to);
    tr.mesh.position.copy(from);
    tr.mesh.lookAt(to);
    tr.mesh.scale.set(1, 1, Math.max(0.1, len));
    tr.strength = strength;
    tr.mesh.material.opacity = strength;
    tr.mesh.visible = true;
    tr.life = 0.07;
  }

  spawnImpact(point, normal, flesh) {
    // sparks
    for (let i = 0; i < 9; i++) {
      const k = this.sparkIdx++ % this.sparkCount;
      const sp = 1.5 + Math.random() * 4;
      this.sparkPos[k * 3] = point.x + normal.x * 0.02;
      this.sparkPos[k * 3 + 1] = point.y + normal.y * 0.02;
      this.sparkPos[k * 3 + 2] = point.z + normal.z * 0.02;
      this.sparkVel[k * 3] = (normal.x + (Math.random() - 0.5) * 1.2) * sp;
      this.sparkVel[k * 3 + 1] = (normal.y + (Math.random() - 0.5) * 1.2 + 0.3) * sp;
      this.sparkVel[k * 3 + 2] = (normal.z + (Math.random() - 0.5) * 1.2) * sp;
      this.sparkLife[k] = 0.25 + Math.random() * 0.25;
    }
    if (flesh) return;
    const d = this.decals[this.decalIdx++ % this.decals.length];
    d.mesh.position.copy(point).addScaledVector(normal, 0.004);
    d.mesh.lookAt(point.x + normal.x, point.y + normal.y, point.z + normal.z);
    d.mesh.rotation.z += Math.random() * TAU;
    d.mesh.visible = true;
    d.life = 14;
  }

  // ------------------------------------------------------------------ melee
  startMelee(type) {
    this.lastCombatTime = this.time;
    this.cancelReload();
    this.burstLeft = 0;
    const hand = type === 'punch' ? this.nextPunchHand : 0;
    if (type === 'punch') this.nextPunchHand ^= 1;
    this.melee = { type, t: 0, dur: type === 'punch' ? 0.42 : 0.66, hand, hit: false };
    this.meleeCooldown = 0.12;
    this.audio.click();
  }

  updateMelee(dt) {
    const m = this.melee;
    m.t += dt;
    const u = m.t / m.dur;
    if (!m.hit && u >= (m.type === 'punch' ? 0.38 : 0.5)) {
      m.hit = true;
      this.meleeStrike(m);
    }
    if (m.t >= m.dur) {
      this.melee = null;
      this.weaponHideTimer = 0.0;
    }
  }

  meleeStrike(m) {
    const hero = this.hero;
    const yaw = hero.yaw;
    const f = this._tmp.fwd.set(Math.sin(yaw), 0, Math.cos(yaw));
    const center = hero.position.clone().addScaledVector(f, m.type === 'punch' ? 0.85 : 1.0);
    center.y += m.type === 'punch' ? 1.3 : 0.95;
    const radius = m.type === 'punch' ? 0.65 : 0.8;
    const dmg = m.type === 'punch' ? 14 : 28;
    let any = false;

    for (const target of this.targetList) {
      if (!target.getCenter || target.state === 'dead' || target.removed) continue;
      const c = target.getCenter();
      if (c.distanceTo(center) <= radius + (target.radius ?? 0.4)) {
        // line of sight: a wall / car between the fist and the target blocks the hit
        const eye = this._tmp.v2.set(hero.position.x, hero.position.y + 1.2, hero.position.z);
        const dirV = this._tmp.v3.subVectors(c, eye);
        const dd = dirV.length();
        if (dd > 0.05) {
          dirV.multiplyScalar(1 / dd);
          const block = this.physics.castRay(eye, dirV, dd, hero.collider);
          if (block && !this.targets.has(block.collider.handle ?? block.collider)) continue;
        }
        target.onHit?.(dmg, f, c, 'melee');
        any = true;
      }
    }
    for (const e of this.physics.dynamicSyncList) {
      if (e.isHeld || !e.body) continue;
      const p = e.body.translation();
      const d = Math.hypot(p.x - center.x, p.y - center.y, p.z - center.z);
      if (d < radius + 0.55) {
        const imp = m.type === 'punch' ? 18 : 55;
        e.body.applyImpulse({ x: f.x * imp, y: imp * 0.25, z: f.z * imp }, true);
        any = true;
      }
    }
    if (any) {
      this.hitMarkerTimer = 0.2;
      this.audio.thud();
    }
  }

  // --------------------------------------------------------------- pose / IK
  /** After animation and foot IK, in the simulation pose of the root group. */
  applyPose(dt) {
    const hero = this.hero;
    const b = hero.bones;
    const t = this._tmp;
    const fp = this.cameraController.mode === 'FIRST_PERSON';

    // smooth blends
    const wantAim = this.aiming ? 1 : 0;
    this.aimBlend = damp(this.aimBlend, wantAim, 14, dt);
    this.facingBlend = damp(this.facingBlend, this.facingAim ? 1 : 0, 9, dt);
    this.sprintBlend = damp(this.sprintBlend, hero.isSprinting && !this.melee ? 1 : 0, 10, dt);

    hero.rootGroup.updateMatrixWorld(true);

    const showWeapon = this.equipped && !(this.melee && this.melee.t < this.melee.dur) && this.weaponHideTimer <= 0;
    this.rifle.group.visible = showWeapon;
    for (const k in this.models) if (this.models[k] !== this.rifle) this.models[k].group.visible = false;
    const mph = this.magPhase();
    this.rifle.magazine.visible = !(mph > 0.3 && mph < 0.62);

    // forward/side vectors of the body
    const yaw = hero.yaw;
    t.fwd.set(Math.sin(yaw), 0, Math.cos(yaw));
    t.side.crossVectors(t.fwd, UP).normalize(); // character's right

    // Spine1/Neck have no animation tracks, so the mixer never resets them: reset here or the
    // torso twist/pitch below accumulates every frame (this was the hunched-over hero).
    if (b.Spine1) b.Spine1.quaternion.identity();
    if (b.Neck) b.Neck.quaternion.identity();
    hero.rootGroup.updateMatrixWorld(true);

    // ---- torso twist & pitch so the upper body follows the camera
    if (this.equipped && !this.melee && b.Spine && b.Spine1) {
      const camPitch = this.cameraController.pitch; // positive = looking down
      let twist = wrapAngle(this.aimYawModel() - yaw);
      twist = THREE.MathUtils.clamp(twist, -1.4, 1.4) * this.facingBlend;
      const pitch = THREE.MathUtils.clamp(camPitch, -0.7, 0.55) * (0.4 + 0.6 * this.facingBlend);

      rotateBoneAboutAxis(b.Spine, UP, twist * 0.35);
      rotateBoneAboutAxis(b.Spine1, UP, twist * 0.4);
      if (b.Neck) rotateBoneAboutAxis(b.Neck, UP, twist * 0.25);
      // bladed stance: a real shooter turns the chest a little away from the target, so the support arm is not at full stretch
      const blade = (this.bladeAngle ?? 0) * (0.55 + 0.45 * this.facingBlend) * (1 - 0.5 * this.sprintBlend);
      if (blade) {
        rotateBoneAboutAxis(b.Spine, UP, blade * 0.5);
        rotateBoneAboutAxis(b.Spine1, UP, blade * 0.5);
        if (b.Neck) rotateBoneAboutAxis(b.Neck, UP, -blade * 0.8);
      }

      // pitch about the character's left axis (positive = nose down)
      t.v1.copy(t.side).negate();
      rotateBoneAboutAxis(b.Spine, t.v1, pitch * 0.2);
      rotateBoneAboutAxis(b.Spine1, t.v1, pitch * 0.2);
      // keep the head level-ish: cancel most of the torso fold so the chin never tucks into the chest
      if (b.Neck) rotateBoneAboutAxis(b.Neck, t.v1, -pitch * 0.25);
      // sprint: lean forward slightly
      rotateBoneAboutAxis(b.Spine1, t.v1, 0.12 * this.sprintBlend);
    } else if (this.melee && b.Spine && b.Spine1) {
      this.applyMeleeTorso();
    }

    // ---- weapon placement
    if (this.rifle.group.visible) {
      this.placeWeapon(dt, fp);
    }

    // ---- arms
    if (!fp) {
      if (this.rifle.group.visible) this.solveArmsOnWeapon();
      else if (this.melee) this.solveMeleeLimbs();
    } else if (this.melee) {
      // first person: legs/arms are hidden, nothing to pose
    }
  }

  applyMeleeTorso() {
    const m = this.melee;
    const b = this.hero.bones;
    const t = this._tmp;
    const u = m.t / m.dur;
    const bell = Math.sin(Math.PI * Math.min(1, u));
    t.v1.copy(t.side).negate();
    const ch = meleeChain(m.type, u);
    const dirSign = m.hand === 0 ? 1 : -1; // right punch twists left-to-right
    // pelvis first; the legs counter-turn so the feet stay planted (the push comes from the ground)
    if (b.Hips && ch.hips) {
      rotateBoneAboutAxis(b.Hips, UP, ch.hips * dirSign);
      if (b.LeftUpLeg) rotateBoneAboutAxis(b.LeftUpLeg, UP, -ch.hips * dirSign);
      if (b.RightUpLeg) rotateBoneAboutAxis(b.RightUpLeg, UP, -ch.hips * dirSign);
    }
    if (m.type === 'punch') {
      rotateBoneAboutAxis(b.Spine, UP, ch.spine * dirSign);
      rotateBoneAboutAxis(b.Spine1, UP, ch.spine1 * dirSign);
      if (b.Neck) rotateBoneAboutAxis(b.Neck, UP, ch.neck * dirSign);
      rotateBoneAboutAxis(b.Spine1, t.v1, ch.pitch);
    } else {
      rotateBoneAboutAxis(b.Spine, t.v1, ch.lean);
      rotateBoneAboutAxis(b.Spine1, t.v1, ch.lean1);
    }
  }

  /**
   * Keeps both arms inside their real reach. gripPos (world, the gun origin) is moved in place; returns how far the support hand
   * slid back along the handguard (metres). The arms are shorter than a soldier's, so long guns would otherwise float ahead of the hand.
   */
  limitReach(gripPos, q, pumpOff) {
    const b = this.hero.bones, rifle = this.rifle, t = this._tmp;
    if (!b.LeftArm || !b.RightArm) return 0;
    const lsP = new THREE.Vector3(), rsP = new THREE.Vector3(), a = new THREE.Vector3(), c = new THREE.Vector3();
    b.LeftArm.getWorldPosition(lsP); b.RightArm.getWorldPosition(rsP);
    const chain = (u, m, h) => { u.getWorldPosition(a); m.getWorldPosition(c); const l1 = a.distanceTo(c); h.getWorldPosition(a); return l1 + c.distanceTo(a); };
    const lmax = chain(b.LeftArm, b.LeftForeArm, b.LeftHand) * 0.92, rmax = chain(b.RightArm, b.RightForeArm, b.RightHand) * 0.94;
    const home = this.gripLHome ? this.gripLHome.z : rifle.gripL.position.z;
    const gl = rifle.gripL.position, gr = rifle.gripR.position;
    const offL = (z) => new THREE.Vector3(gl.x, gl.y, z).applyQuaternion(q);
    const offR = new THREE.Vector3(gr.x, gr.y, gr.z).applyQuaternion(q);
    // 1. slide the support hand back along the handguard (rifles/SMGs; a pump forend cannot move)
    let slide = 0;
    const maxSlide = rifle.pump ? 0.03 : Math.min(0.2, Math.max(0, home - 0.14));
    let tl = gripPos.clone().add(offL(home + pumpOff));
    let over = tl.distanceTo(lsP) - lmax;
    if (over > 0 && maxSlide > 0) slide = Math.min(maxSlide, over / 0.85);
    // 2. bring the whole gun towards whichever shoulder is out of reach (alternating, so both end up satisfied)
    const start = gripPos.clone();
    for (let i = 0; i < 6; i++) {
      tl.copy(gripPos).add(offL(home + pumpOff - slide));
      const eL = tl.distanceTo(lsP) - lmax;
      if (eL > 0) gripPos.addScaledVector(c.subVectors(lsP, tl).normalize(), eL);
      const tr = c.copy(gripPos).add(offR);
      const eR = tr.distanceTo(rsP) - rmax;
      if (eR > 0) gripPos.addScaledVector(a.subVectors(rsP, tr).normalize(), eR);
    }
    // never pull the gun further than a believable amount
    const moved = gripPos.distanceTo(start);
    if (moved > 0.3) gripPos.lerpVectors(start, gripPos, 0.3 / moved);
    return slide;
  }

  placeWeapon(dt, fp) {
    const hero = this.hero;
    const b = hero.bones;
    const t = this._tmp;
    const rifle = this.rifle;
    this.readCamera();

    const aimYaw = this.aimYawModel();
    const pitch = this.cameraController.pitch;

    // weapon direction: low-ready -> raised -> aim
    const aimDir = t.v1.set(
      -Math.sin(this.cameraController.yaw) * Math.cos(pitch),
      -Math.sin(pitch),
      -Math.cos(this.cameraController.yaw) * Math.cos(pitch)
    );
    // when not facing the aim direction (idle, hip) keep the weapon along the body
    const bodyDir = t.v2.set(Math.sin(hero.yaw), 0, Math.cos(hero.yaw));
    const base = t.v3.copy(bodyDir).lerp(aimDir, this.facingBlend).normalize();
    // low ready and sprint pitch the muzzle down
    const lowAmount = (1 - this.aimBlend) * (0.42 + 0.5 * this.sprintBlend);
    base.y = THREE.MathUtils.clamp(base.y - lowAmount, -0.95, 0.9);
    const dir = base.normalize().clone();

    // idle sway / movement bob / recoil
    const speed = hero.smoothedSpeed;
    const bobAmp = Math.min(1, speed / 4.5) * (1 - this.aimBlend * 0.7);
    const ph = this.time * (hero.isSprinting ? 12 : 8.5);
    const sway =
      Math.sin(this.time * 1.4) * 0.004 * (1 - this.aimBlend * 0.6) + Math.sin(ph) * 0.012 * bobAmp;
    const swayY = Math.sin(this.time * 1.9) * 0.003 + Math.abs(Math.cos(ph)) * 0.014 * bobAmp;

    // reload tilt / weapon switch (lower, swap, raise)
    let roll = 0;
    let dropY = 0;
    if (this.isReloading) {
      const r = this.reloadT;
      const shell = this.reload && this.reload.kind === 'shell';
      const w = shell ? 1 : r < 0.15 ? r / 0.15 : r > 0.85 ? (1 - r) / 0.15 : 1;
      roll = (shell ? 0.4 : 0.55) * smooth(THREE.MathUtils.clamp(w, 0, 1));
      dropY = -0.05 * smooth(THREE.MathUtils.clamp(w, 0, 1));
    }
    if (this.swap) {
      const w = this.swap;
      const k = !w.switched ? smooth(THREE.MathUtils.clamp(w.t / 0.24, 0, 1)) : 1 - smooth(THREE.MathUtils.clamp((w.t - 0.24) / Math.max(0.05, w.dur - 0.24), 0, 1));
      dropY -= 0.22 * k;
      roll += 0.5 * k;
    }

    // orientation from direction (z), keep up = world up
    const z = dir;
    const x = t.v4.crossVectors(UP, z).normalize();
    const y = t.v5.crossVectors(z, x).normalize();
    t.m1.makeBasis(x, y, z);
    t.q1.setFromRotationMatrix(t.m1);
    // kick: pitch up a bit; roll for reload
    t.q2.setFromAxisAngle(new THREE.Vector3(1, 0, 0), -this.kick * 0.045 + 0);
    t.q1.multiply(t.q2);
    t.q2.setFromAxisAngle(new THREE.Vector3(0, 0, 1), roll);
    t.q1.multiply(t.q2);

    // grip world position
    const gripPos = new THREE.Vector3();
    if (fp) {
      const camRight = new THREE.Vector3().crossVectors(t.camDir, UP).normalize();
      const camUp = new THREE.Vector3().crossVectors(camRight, t.camDir).normalize();
      const hip = new THREE.Vector3()
        .copy(t.camPos)
        .addScaledVector(camRight, 0.17 + sway)
        .addScaledVector(camUp, -0.24 + swayY + dropY)
        .addScaledVector(t.camDir, 0.36 - this.kick * 0.04);
      // aim: line the sight up with the eye
      const sight = rifle.sightPoint.position.clone().applyQuaternion(t.q1);
      const ads = new THREE.Vector3()
        .copy(t.camPos)
        .addScaledVector(t.camDir, 0.42 - this.kick * 0.035)
        .sub(sight);
      gripPos.lerpVectors(hip, ads, this.aimBlend);
    } else {
      b.RightArm.getWorldPosition(gripPos);
      // stock rests into the right shoulder pocket
      const stockLocal = rifle.stockPoint.position.clone().applyQuaternion(t.q1);
      const shoulder = new THREE.Vector3();
      b.RightArm.getWorldPosition(shoulder);
      shoulder.addScaledVector(t.side, -0.07 + sway); // towards the chest
      shoulder.y += -0.06 + swayY + dropY;
      shoulder.addScaledVector(dir, -0.02 - this.kick * 0.045 + (rifle.holdForward || 0) * (1 - 0.15 * this.aimBlend));
      gripPos.copy(shoulder).sub(stockLocal);
    }

    // the pump forend (and the hand on it) slides back and forth
    let pumpOff = 0;
    if (rifle.pump) {
      const p = 1 - this.pumpKick;
      pumpOff = this.pumpKick > 0 ? -0.1 * Math.sin(Math.PI * THREE.MathUtils.clamp((p - 0.1) / 0.8, 0, 1)) : 0;
    }
    // both hands must be able to reach their grips: slide the support hand back along the handguard, then bring the gun in
    const slide = fp ? 0 : this.limitReach(gripPos, t.q1, pumpOff);

    // set weapon transform in root-local space
    const root = hero.rootGroup;
    rifle.group.position.copy(root.worldToLocal(gripPos.clone()));
    root.getWorldQuaternion(t.q2).invert();
    rifle.group.quaternion.copy(t.q2.multiply(t.q1));

    // magazine animation (drop + insert); an empty reload ends with the hand working the charging handle
    const mag = rifle.magazine;
    mag.position.copy(this.magHome);
    mag.rotation.set(0, 0, 0);
    const mp = this.magPhase();
    if (mp >= 0) {
      const r = mp;
      const dropLen = 0.18 * Math.max(0.8, (rifle.magHeight || 0.14) / 0.14);
      if (r >= 0.15 && r < 0.3) {
        mag.position.y -= dropLen * smooth((r - 0.15) / 0.15);
      } else if (r >= 0.62 && r < 0.78) {
        mag.position.y -= dropLen * 0.78 * (1 - smooth((r - 0.62) / 0.16));
      }
    }
    // pump forend slides back and forth (shotgun) and carries the support hand with it
    if (rifle.pump) rifle.pump.position.z = rifle.pumpHome.z + pumpOff;
    rifle.gripL.position.z = (this.gripLHome ? this.gripLHome.z : rifle.gripL.position.z) + pumpOff - slide;
    rifle.group.updateMatrixWorld(true);
  }

  solveArmsOnWeapon() {
    const hero = this.hero;
    const b = hero.bones;
    const t = this._tmp;
    const rifle = this.rifle;
    if (!b.RightHand || !b.LeftHand) return;

    const root = hero.rootGroup;
    root.updateMatrixWorld(true);

    // elbow pole vectors: down and outwards
    const poleR = t.pole.copy(t.side).multiplyScalar(0.9).addScaledVector(UP, -1);
    const handTarget = t.hand;

    // right hand: pistol grip
    rifle.gripR.getWorldPosition(handTarget);
    solveTwoBone(b.RightArm, b.RightForeArm, b.RightHand, handTarget, poleR, 1);

    // left hand: foregrip, or the magazine during a reload
    const poleL = t.v1.copy(t.side).multiplyScalar(-0.9).addScaledVector(UP, -1);
    rifle.gripL.getWorldPosition(handTarget);

    if (this.isReloading && this.reload && this.reload.kind === 'shell') {
      // shotgun: hand to the shell pouch, then to the loading port under the receiver, once per shell
      const r = this.reloadT;
      const pouch = new THREE.Vector3();
      b.Spine1.getWorldPosition(pouch);
      pouch.addScaledVector(t.side, -0.16).addScaledVector(UP, -0.18).addScaledVector(t.fwd, 0.16);
      const port = new THREE.Vector3(); rifle.loadPort.getWorldPosition(port); port.y -= 0.03;
      const grip = handTarget.clone();
      let target;
      if (this.reload.first && r < 0.5) target = grip.lerp(pouch, smooth(r / 0.5));
      else if (r < 0.35) target = pouch.clone();
      else if (r < 0.7) target = pouch.clone().lerp(port, smooth((r - 0.35) / 0.35));
      else target = port.clone();
      handTarget.copy(target);
    } else if (this.isReloading && this.reload) {
      const r = this.magPhase();
      const rk = this.rackPhase();
      const magWorld = new THREE.Vector3();
      rifle.group.localToWorld(magWorld.set(this.magHome.x, this.magHome.y - 0.08, this.magHome.z));
      const pouch = new THREE.Vector3();
      b.Spine1.getWorldPosition(pouch);
      pouch.addScaledVector(t.side, -0.16).addScaledVector(UP, -0.18).addScaledVector(t.fwd, 0.16);
      const grip = handTarget.clone();
      let target;
      if (rk >= 0) {
        const chg = new THREE.Vector3(); rifle.chargePoint.getWorldPosition(chg);
        const k = rk < 0.5 ? smooth(rk / 0.5) : 1 - smooth((rk - 0.5) / 0.5);
        target = grip.clone().lerp(chg, k);
      } else if (r < 0.15) target = grip.lerp(magWorld, smooth(r / 0.15));
      else if (r < 0.3) target = magWorld.clone().add(new THREE.Vector3(0, -0.12 * smooth((r - 0.15) / 0.15), 0));
      else if (r < 0.5) {
        const k = smooth((r - 0.3) / 0.2);
        target = magWorld.clone().add(new THREE.Vector3(0, -0.12, 0)).lerp(pouch, k);
      } else if (r < 0.62) target = pouch.clone();
      else if (r < 0.78) target = pouch.clone().lerp(magWorld, smooth((r - 0.62) / 0.16));
      else target = magWorld.clone().lerp(grip, smooth((r - 0.78) / 0.22));
      handTarget.copy(target);
    }
    // never ask the support arm for more than it has (the hand would stop short of the target and the arm lock straight)
    (this._leftWanted || (this._leftWanted = new THREE.Vector3())).copy(handTarget);
    {
      const ls = t.v2; b.LeftArm.getWorldPosition(ls);
      const m = t.v3; b.LeftForeArm.getWorldPosition(m);
      const hh = t.v4; b.LeftHand.getWorldPosition(hh);
      const maxReach = (ls.distanceTo(m) + m.distanceTo(hh)) * 0.975;
      const d = t.v5.subVectors(handTarget, ls);
      if (d.length() > maxReach) handTarget.copy(ls).addScaledVector(d.normalize(), maxReach);
    }
    solveTwoBone(b.LeftArm, b.LeftForeArm, b.LeftHand, handTarget, poleL, 1);
  }

  solveMeleeLimbs() {
    const hero = this.hero;
    const b = hero.bones;
    const m = this.melee;
    const t = this._tmp;
    const u = THREE.MathUtils.clamp(m.t / m.dur, 0, 1);

    if (m.type === 'punch') {
      // guard pose for both hands, one hand extends
      const chest = new THREE.Vector3();
      b.Spine1.getWorldPosition(chest);
      const mk = (side, extend) => {
        const target = chest
          .clone()
          .addScaledVector(t.side, side * 0.16)
          .addScaledVector(t.fwd, 0.26 + 0.52 * extend)
          .add(new THREE.Vector3(0, 0.02 + 0.0 * extend, 0));
        return target;
      };
      // extension envelope: fast out, slower back
      const ext = u < 0.38 ? smooth(u / 0.38) : 1 - smooth((u - 0.38) / 0.62);
      const rightExt = m.hand === 0 ? ext : 0;
      const leftExt = m.hand === 1 ? ext : 0;
      if (b.RightHand) {
        const pole = t.pole.copy(t.side).multiplyScalar(1).addScaledVector(UP, -0.6);
        solveTwoBone(b.RightArm, b.RightForeArm, b.RightHand, mk(1, rightExt), pole, 1);
      }
      if (b.LeftHand) {
        const pole = t.v1.copy(t.side).multiplyScalar(-1).addScaledVector(UP, -0.6);
        solveTwoBone(b.LeftArm, b.LeftForeArm, b.LeftHand, mk(-1, leftExt), pole, 1);
      }
    } else {
      // guard hands + right leg front kick
      const chest = new THREE.Vector3();
      b.Spine1.getWorldPosition(chest);
      const guard = (side) =>
        chest.clone().addScaledVector(t.side, side * 0.2).addScaledVector(t.fwd, 0.3).add(new THREE.Vector3(0, -0.05, 0));
      if (b.RightHand) {
        solveTwoBone(
          b.RightArm,
          b.RightForeArm,
          b.RightHand,
          guard(1),
          new THREE.Vector3().copy(t.side).addScaledVector(UP, -0.7),
          1
        );
      }
      if (b.LeftHand) {
        solveTwoBone(
          b.LeftArm,
          b.LeftForeArm,
          b.LeftHand,
          guard(-1),
          new THREE.Vector3().copy(t.side).negate().addScaledVector(UP, -0.7),
          1
        );
      }

      // kick: chamber (0..0.35) -> extend (0.35..0.55) -> retract
      let k;
      if (u < 0.35) k = smooth(u / 0.35) * 0.55;
      else if (u < 0.55) k = 0.55 + 0.45 * smooth((u - 0.35) / 0.2);
      else k = 1 - smooth((u - 0.55) / 0.45);
      const hip = new THREE.Vector3();
      b.RightUpLeg.getWorldPosition(hip);
      const foot = new THREE.Vector3();
      b.RightFoot.getWorldPosition(foot);
      const kickTarget = hip.clone().addScaledVector(t.fwd, 0.82).add(new THREE.Vector3(0, -0.2, 0));
      const target = foot.clone().lerp(kickTarget, k);
      const pole = new THREE.Vector3().copy(t.fwd).addScaledVector(UP, 0.35);
      solveTwoBone(b.RightUpLeg, b.RightLeg, b.RightFoot, target, pole, 1);
    }
  }

  // ------------------------------------------------------------ per frame
  updateFrame(dt) {
    // camera feel: zoom & shoulder swap when aiming
    const cc = this.cameraController;
    const fp = cc.mode === 'FIRST_PERSON';
    const baseFov = 65;
    const aimFov = fp ? this.stats.adsFov * 0.92 : this.stats.adsFov;
    const targetFov = baseFov + (aimFov - baseFov) * this.aimBlend;
    if (!this.hero.externalControl && Math.abs(this.camera.fov - targetFov) > 0.01) {
      this.camera.fov = targetFov;
      this.camera.updateProjectionMatrix();
    }
    cc.shoulderOffset = 0.32 + 0.2 * this.aimBlend;
    cc.targetDistance = 3.2 - 1.0 * this.aimBlend;

    // natural hand sway while aiming: the crosshair really moves, so a bullet goes where the crosshair is at that moment
    {
      const a = this.aimBlend, moving = this.hero.smoothedSpeed > 0.6;
      const amp = this.equipped && !this.hero.externalControl
        ? 0.0022 * a * (this.hero.isCrouching ? 0.55 : 1) * (moving ? 1.8 : 1) * (this.stats.sway || 1) : 0;
      const tt = this.time;
      const sy = amp * (Math.sin(tt * 1.7) + 0.5 * Math.sin(tt * 3.1 + 1.3));
      const sp = amp * (Math.sin(tt * 1.3 + 0.7) + 0.5 * Math.sin(tt * 2.6 + 2.1));
      cc.yaw += sy - (this._swayY || 0);
      cc.pitch += sp - (this._swayP || 0);
      this._swayY = sy; this._swayP = sp;
    }

    // recoil: feed into the camera angles smoothly
    if (this.recoilPitch !== 0 || this.recoilYaw !== 0) {
      const k = 1 - Math.exp(-dt * 28);
      const dp = this.recoilPitch * k;
      const dy = this.recoilYaw * k;
      cc.pitch -= dp;
      cc.yaw += dy;
      this.recoilPitch -= dp;
      this.recoilYaw -= dy;
      if (Math.abs(this.recoilPitch) < 1e-5) this.recoilPitch = 0;
      if (Math.abs(this.recoilYaw) < 1e-5) this.recoilYaw = 0;
    }

    // muzzle flash fade
    if (this.flashTimer > 0) {
      this.flashTimer -= dt;
      const f = Math.max(0, this.flashTimer / 0.05);
      this.flashMat.opacity = 0.9 * f;
      this.flashLight.intensity = 14 * f * (this.stats.flash || 1);
      if (this.flashTimer <= 0) {
        this.flash.visible = false;
        this.flashLight.intensity = 0;
      }
    }

    // tracers
    for (const tr of this.tracers) {
      if (tr.life > 0) {
        tr.life -= dt;
        tr.mesh.material.opacity = Math.max(0, (tr.life / 0.07) * (tr.strength ?? 0.75));
        if (tr.life <= 0) tr.mesh.visible = false;
      }
    }

    // sparks
    for (let i = 0; i < this.sparkCount; i++) {
      if (this.sparkLife[i] > 0) {
        this.sparkLife[i] -= dt;
        if (this.sparkLife[i] <= 0) {
          this.sparkPos[i * 3 + 1] = -9999;
          continue;
        }
        this.sparkVel[i * 3 + 1] -= 9.8 * dt;
        this.sparkPos[i * 3] += this.sparkVel[i * 3] * dt;
        this.sparkPos[i * 3 + 1] += this.sparkVel[i * 3 + 1] * dt;
        this.sparkPos[i * 3 + 2] += this.sparkVel[i * 3 + 2] * dt;
      }
    }
    this.sparks.geometry.attributes.position.needsUpdate = true;

    // decals
    for (const d of this.decals) {
      if (d.life > 0) {
        d.life -= dt;
        if (d.life <= 0) d.mesh.visible = false;
      }
    }

    this.updateDebris(dt);

    // scope overlay for 3x / 6x optics, and a quieter crosshair while scoped
    const scoped = this.stats.zoom >= 2 && this.equipped && !this.hero.externalControl;
    if (this.scopeEl) {
      const o = scoped ? THREE.MathUtils.clamp((this.aimBlend - 0.7) / 0.25, 0, 1) : 0;
      const op = o.toFixed(2);
      if (this._scopeOp !== op) { this._scopeOp = op; this.scopeEl.style.opacity = op; }
    }

    // hit marker
    if (this.hitMarkerEl) {
      if (this.hitMarkerTimer > 0) {
        this.hitMarkerTimer -= dt;
        this.hitMarkerEl.style.opacity = String(Math.min(1, this.hitMarkerTimer / 0.12));
      } else if (this.hitMarkerEl.style.opacity !== '0') {
        this.hitMarkerEl.style.opacity = '0';
      }
    }

    // reticle breathes with spread
    if (this.reticleEl) {
      // the gap is the real cone: where a bullet can land, in pixels at the screen centre
      const cone = this.currentCone() + (this.stats.pellets > 1 ? this.stats.pelletCone : 0);
      const px = Math.tan(cone) / Math.tan(THREE.MathUtils.degToRad(this.camera.fov) / 2) * (window.innerHeight / 2);
      this._retPx = (this._retPx ?? px) + (px - (this._retPx ?? px)) * (1 - Math.exp(-dt * 20));
      this.reticleEl.style.setProperty('--spread', `${Math.max(2, this._retPx).toFixed(1)}px`);
      this.reticleEl.style.opacity = scoped && this.aimBlend > 0.7 ? '0' : this.equipped ? '1' : '0.6';
    }

    // keep the ammo HUD in sync (cheap)
    this._hudTick = (this._hudTick || 0) + dt;
    if (this._hudTick > 0.1) {
      this._hudTick = 0;
      this.updateAmmoHUD();
    }
  }
}
