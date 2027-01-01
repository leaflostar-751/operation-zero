/**
 * AUDIO MANAGER (OZ-053): 3D sound that comes from where the thing IS, and footsteps that change with the ground under the foot.
 *  - one AudioContext, HRTF panning (the ear can tell left/right/front/behind), distance roll-off, a little outdoor reverb, a limiter on the master
 *  - the listener follows the camera every frame
 *  - footsteps are synthesised per surface (asphalt, concrete, gravel, dirt, grass, wood, metal, puddle). Nothing to download, nothing to license.
 *    They fire on the real foot-plant events of FootLock, so the sound lands exactly when the heel does (hero, GOKU, APEX, townspeople, zombies)
 *  - bullet whizz-by / supersonic crack for shots that pass close to the player, plus a bullet impact tick
 * Browsers only allow sound after the first tap or key, so the context is created on that first gesture.
 */
const SURFACES = ['asphalt', 'concrete', 'gravel', 'dirt', 'grass', 'wood', 'metal', 'puddle'];
const LEVEL = { asphalt: 1, concrete: 1.1, gravel: 2.1, dirt: 1.25, grass: 2.3, wood: 1.2, metal: 2.6, puddle: 1.0 };
const rnd = (a, b) => a + Math.random() * (b - a);
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

export class AudioManager {
  constructor(listen = true) {
    this.muted = false; this.volume = 0.9;
    this.ctx = null; this.master = null; this.revSend = null; this.noise = null;
    this.camera = null; this.surfaceAt = null; this.wetness = () => 0;
    this.voices = 0; this.maxVoices = 14;
    this.stats = { steps: 0, bySurface: {}, whizz: 0, dropped: 0 };
    this.last = { surface: '', t: 0 };
    this._unlock = () => { this.ensure(); };
    if (listen && typeof window !== 'undefined') for (const ev of ['pointerdown', 'keydown', 'touchstart']) window.addEventListener(ev, this._unlock, { passive: true });
    this._fwd = { x: 0, y: 0, z: -1 }; this._lastSurfaceKey = '';
  }

  /** create the context (needs a user gesture in browsers). Safe to call every frame. */
  ensure() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {}); return this.ctx; }
    const AC = typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext);
    if (!AC) return null;
    try { this.ctx = new AC({ latencyHint: 'interactive' }); } catch (e) { return null; }
    this._build(this.ctx);
    return this.ctx;
  }

  /** master volume, limiter, outdoor reverb and the noise buffer on any context (live or offline) */
  _build(c) {
    this.master = c.createGain(); this.master.gain.value = this.muted ? 0 : this.volume;
    const lim = c.createDynamicsCompressor(); lim.threshold.value = -10; lim.knee.value = 8; lim.ratio.value = 10; lim.attack.value = 0.002; lim.release.value = 0.12;
    this.master.connect(lim); lim.connect(c.destination);
    // outdoor air: a short noisy tail, only a little of it
    const rv = c.createConvolver(), len = Math.floor(c.sampleRate * 1.1), ir = c.createBuffer(2, len, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.2); }
    rv.buffer = ir; this.revSend = c.createGain(); this.revSend.gain.value = 0.16; this.revSend.connect(rv); rv.connect(this.master);
    // one second of white noise to cut every burst from
    const nb = c.createBuffer(1, c.sampleRate, c.sampleRate), nd = nb.getChannelData(0); for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1; this.noise = nb;
  }

  /**
   * Render sound to samples without speakers (tests, and the WAV files you can listen to). `script(m, t0)` schedules sounds on a
   * throw-away manager; the listener sits at the origin looking down -z. Returns { sr, L, R }.
   */
  static async render(seconds, script, sr = 32000) {
    const OC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    const oc = new OC(2, Math.floor(sr * seconds), sr);
    const m = new AudioManager(false); m.ctx = oc; m._build(oc); m.muted = false; m.offline = true;
    script(m);
    const buf = await oc.startRendering();
    return { sr, L: Array.from(buf.getChannelData(0)), R: Array.from(buf.getChannelData(1)) };
  }

  setMuted(m) { this.muted = !!m; if (this.master) this.master.gain.value = m ? 0 : this.volume; }

  /** call once a frame with the camera (the listener is the camera) */
  update(dt, camera) {
    this.camera = camera || this.camera;
    const c = this.ctx; if (!c || !this.camera) return;
    const L = c.listener, cam = this.camera; cam.updateMatrixWorld();
    const e = cam.matrixWorld.elements; const fx = -e[8], fy = -e[9], fz = -e[10], ux = e[4], uy = e[5], uz = e[6];
    if (L.positionX) { L.positionX.value = e[12]; L.positionY.value = e[13]; L.positionZ.value = e[14]; L.forwardX.value = fx; L.forwardY.value = fy; L.forwardZ.value = fz; L.upX.value = ux; L.upY.value = uy; L.upZ.value = uz; }
    else if (L.setPosition) { L.setPosition(e[12], e[13], e[14]); L.setOrientation(fx, fy, fz, ux, uy, uz); }
  }

  /* ----------------------------------------------------------- building blocks */
  _out(pos, gain, near = 1.5) {
    // returns the node a sound should connect to; positional if pos is given
    const c = this.ctx; const g = c.createGain(); g.gain.value = gain;
    if (pos) {
      const p = c.createPanner(); p.panningModel = 'HRTF'; p.distanceModel = 'inverse'; p.refDistance = near; p.maxDistance = 90; p.rolloffFactor = 1.3;
      p.coneInnerAngle = 360;
      if (p.positionX) { p.positionX.value = pos.x; p.positionY.value = pos.y; p.positionZ.value = pos.z; } else p.setPosition(pos.x, pos.y, pos.z);
      g.connect(p); p.connect(this.master); const s = c.createGain(); s.gain.value = 0.5; p.connect(s); s.connect(this.revSend);
    } else { g.connect(this.master); const s = c.createGain(); s.gain.value = 0.5; g.connect(s); s.connect(this.revSend); }
    return g;
  }
  _burst(t, out, { dur = 0.08, f = 1500, q = 1, type = 'bandpass', gain = 0.5, attack = 0.002, off = 0 }) {
    const c = this.ctx, src = c.createBufferSource(); src.buffer = this.noise; src.loop = false;
    const flt = c.createBiquadFilter(); flt.type = type; flt.frequency.value = f; flt.Q.value = q;
    const g = c.createGain(); const t0 = t + off;
    g.gain.setValueAtTime(0.0001, t0); g.gain.linearRampToValueAtTime(gain, t0 + attack); g.gain.exponentialRampToValueAtTime(0.0001, t0 + attack + dur);
    src.connect(flt); flt.connect(g); g.connect(out); src.start(t0, Math.random() * 0.8); src.stop(t0 + attack + dur + 0.02);
  }
  _tone(t, out, { f0 = 100, f1 = 60, dur = 0.1, gain = 0.3, type = 'sine', off = 0 }) {
    const c = this.ctx, o = c.createOscillator(), g = c.createGain(), t0 = t + off;
    o.type = type; o.frequency.setValueAtTime(f0, t0); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t0 + dur);
    g.gain.setValueAtTime(gain, t0); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g); g.connect(out); o.start(t0); o.stop(t0 + dur + 0.02);
  }

  /* ----------------------------------------------------------- footsteps */
  /** the synth recipe of one surface. `v` = random variation 0.88..1.12, `k` = loudness 0..1 */
  _stepRecipe(surface, t, out, v, k, heavy) {
    k *= LEVEL[surface] || 1;   // the soft surfaces are quiet by nature; trim them so every ground is about equally loud to the ear
    const B = (o) => this._burst(t, out, o), T = (o) => this._tone(t, out, o);
    switch (surface) {
      case 'asphalt':
        B({ dur: 0.07, f: 1400 * v, q: 0.8, gain: 0.55 * k }); T({ f0: 90 * v, f1: 55, dur: 0.09, gain: 0.34 * k }); B({ type: 'highpass', f: 4500, dur: 0.02, gain: 0.12 * k, off: 0.004 }); break;
      case 'concrete':
        B({ dur: 0.06, f: 2200 * v, q: 1.2, gain: 0.55 * k }); T({ f0: 115 * v, f1: 70, dur: 0.07, gain: 0.24 * k }); B({ type: 'highpass', f: 5500, dur: 0.015, gain: 0.2 * k }); break;
      case 'gravel': {
        B({ type: 'lowpass', f: 650, dur: 0.08, gain: 0.26 * k });
        const n = 5 + Math.floor(Math.random() * 3); for (let i = 0; i < n; i++) B({ dur: 0.02, f: rnd(2200, 5200), q: 2, gain: rnd(0.12, 0.24) * k, off: rnd(0, 0.09) }); break; }
      case 'dirt':
        B({ type: 'lowpass', f: 900 * v, dur: 0.09, gain: 0.5 * k }); T({ f0: 72 * v, f1: 48, dur: 0.1, gain: 0.3 * k }); B({ dur: 0.02, f: 1800, q: 1.5, gain: 0.1 * k, off: 0.015 }); B({ dur: 0.02, f: 2400, q: 1.5, gain: 0.08 * k, off: 0.04 }); break;
      case 'grass':
        B({ dur: 0.14, f: 3200 * v, q: 0.6, gain: 0.26 * k, attack: 0.02 }); B({ type: 'lowpass', f: 500, dur: 0.09, gain: 0.2 * k }); break;
      case 'wood':
        T({ f0: 190 * v, f1: 120, dur: 0.1, gain: 0.36 * k, type: 'triangle' }); B({ dur: 0.05, f: 1500, q: 3, gain: 0.3 * k }); B({ dur: 0.15, f: 320 * v, q: 8, gain: 0.2 * k }); break;
      case 'metal':
        for (const [f, g] of [[780, 0.28], [1930, 0.22], [3100, 0.14]]) B({ dur: 0.28, f: f * v, q: 18, gain: g * k }); B({ type: 'highpass', f: 5000, dur: 0.012, gain: 0.2 * k }); break;
      case 'puddle':
        B({ dur: 0.18, f: 2600 * v, q: 0.7, gain: 0.46 * k, attack: 0.015 }); T({ f0: 500, f1: 1300, dur: 0.06, gain: 0.14 * k, off: 0.02 }); T({ f0: 160, f1: 90, dur: 0.1, gain: 0.22 * k }); break;
      default:
        B({ dur: 0.07, f: 1500, q: 1, gain: 0.45 * k });
    }
    if (heavy) T({ f0: 60, f1: 38, dur: 0.14, gain: 0.3 * k });
  }

  /**
   * one footstep. who: 'hero' | 'npc' | 'partner' | 'zombie'. pos: {x,y,z} world. speed: m/s. surface: name (or null = look it up).
   * Returns the surface that was used (tests read it).
   */
  step(who, pos, speed, surface, at = 0) {
    if (who !== 'hero' && this.camera) { const e = this.camera.matrixWorld.elements, dx = pos.x - e[12], dz = pos.z - e[14]; if (dx * dx + dz * dz > 2500) { this.stats.culled = (this.stats.culled || 0) + 1; return null; } }   // too far to hear: do not even look up the ground
    const c = this.ensure(); if (!c || this.muted || !this.noise) return null;
    const s = surface || (this.surfaceAt ? this.surfaceAt(pos.x, pos.z, pos.y) : 'concrete') || 'concrete';
    // rain-soaked hard ground sounds wet, and sometimes you land in a puddle
    let surf = s;
    const wet = this.wetness();
    if (wet > 0.35 && (s === 'asphalt' || s === 'concrete') && Math.random() < wet * 0.45) surf = 'puddle';
    this.stats.steps++; this.stats.bySurface[surf] = (this.stats.bySurface[surf] || 0) + 1; this.last.surface = surf; this.last.t = c.currentTime; this.last.who = who;
    if (c.state !== 'running' && !this.offline) { this.stats.silent = (this.stats.silent || 0) + 1; return surf; }   // before the first tap the browser keeps sound off: count the step, play nothing (nothing piles up)
    if (this.voices >= this.maxVoices && !this.offline) { this.stats.dropped++; return surf; }
    const k = clamp(0.45 + 0.55 * speed / 6, 0.35, 1.1) * (who === 'zombie' ? 0.8 : 1) * (who === 'hero' ? 1.35 : 1);
    const out = this._out(pos, who === 'hero' ? 2.6 : 2.2, who === 'hero' ? 3 : 1.5);
    this.voices++; setTimeout(() => { this.voices--; }, 450);
    this._stepRecipe(surf, c.currentTime + 0.005 + at, out, rnd(0.88, 1.12), k, who === 'zombie' || speed > 5.5);
    return surf;
  }

  /* ----------------------------------------------------------- bullets */
  /**
   * A bullet went past the player. dist = closest distance in metres, from = where it came from {x,y,z}, passing = the point of closest approach.
   * Supersonic rounds make a sharp crack as they pass and the shot itself arrives LATER (distance / 343 s): at 900 m that is 2.6 s.
   */
  whizz(dist, passing, shooterDist = 100, at = 0) {
    const c = this.ensure(); if (!c || this.muted || !this.noise || (this.voices >= this.maxVoices && !this.offline)) return;
    this.stats.whizz++; const t = c.currentTime + 0.002 + at; const out = this._out(passing, clamp(2.6 - dist * 0.12, 0.5, 2.6), 4);
    // the crack: a very short broadband snap, then a descending "zip" as the bullet moves away
    this._burst(t, out, { type: 'highpass', f: 2500, dur: 0.03, gain: 0.7, attack: 0.0008 });
    this._burst(t, out, { dur: 0.16, f: 3800, q: 1.2, gain: 0.35, attack: 0.004 });
    this._tone(t, out, { f0: 3200, f1: 900, dur: 0.18, gain: 0.12, type: 'sawtooth' });
    // the report of the rifle, late and dull because it is far away (speed of sound)
    const delay = shooterDist / 343;
    if (delay < 8) { const o2 = this._out(passing, clamp(1.4 - shooterDist * 0.0012, 0.25, 1.4), 12); this._burst(t, o2, { type: 'lowpass', f: 900, dur: 0.35, gain: 0.5, attack: 0.004, off: delay }); this._tone(t, o2, { f0: 120, f1: 45, dur: 0.3, gain: 0.35, off: delay }); }
  }

  /**
   * A shot was fired from `from` to `to` (world points). If the bullet passes close to the listener, it whizzes and cracks.
   * `ear` defaults to the camera. Returns the closest distance in metres (tests read it).
   */
  flyby(from, to, ear) {
    if (!ear && this.camera) { const e = this.camera.matrixWorld.elements; ear = { x: e[12], y: e[13], z: e[14] }; }
    if (!ear) return Infinity;
    const dx = to.x - from.x, dy = to.y - from.y, dz = to.z - from.z, L2 = dx * dx + dy * dy + dz * dz || 1e-9;
    const t = clamp(((ear.x - from.x) * dx + (ear.y - from.y) * dy + (ear.z - from.z) * dz) / L2, 0, 1);
    const p = { x: from.x + dx * t, y: from.y + dy * t, z: from.z + dz * t };
    const dist = Math.hypot(p.x - ear.x, p.y - ear.y, p.z - ear.z);
    const shooter = Math.hypot(from.x - ear.x, from.y - ear.y, from.z - ear.z);
    this.last.flyby = { dist: +dist.toFixed(2), t: +t.toFixed(3), shooter: +shooter.toFixed(1), crackDelay: +(shooter / 343).toFixed(2) };
    if (dist < 7 && t > 0.02 && t < 0.999 && shooter > 8) this.whizz(dist, p, shooter);
    return dist;
  }

  /** a bullet hitting something near (wall / ground / body) */
  impact(pos, kind = 'wall') {
    const c = this.ensure(); if (!c || this.muted || !this.noise || this.voices >= this.maxVoices) return;
    const out = this._out(pos, 1.1, 2); const t = c.currentTime + 0.002;
    if (kind === 'flesh') { this._burst(t, out, { type: 'lowpass', f: 700, dur: 0.1, gain: 0.5 }); this._tone(t, out, { f0: 110, f1: 55, dur: 0.12, gain: 0.3 }); }
    else if (kind === 'metal') { for (const f of [1200, 2700, 4300]) this._burst(t, out, { f, q: 20, dur: 0.22, gain: 0.25 }); }
    else { this._burst(t, out, { dur: 0.05, f: 2800, q: 1, gain: 0.45 }); this._burst(t, out, { type: 'lowpass', f: 500, dur: 0.08, gain: 0.3 }); }
  }

  /** render one footstep offline (no speakers needed) and return basic numbers: used by tests/audio_audit */
  async renderStep(surface, seconds = 0.5) {
    const OC = window.OfflineAudioContext || window.webkitOfflineAudioContext; const sr = 22050;
    const oc = new OC(1, Math.floor(sr * seconds), sr);
    const fake = Object.create(AudioManager.prototype); fake.ctx = oc; fake.noise = (() => { const b = oc.createBuffer(1, sr, sr), d = b.getChannelData(0); for (let i = 0; i < sr; i++) d[i] = Math.random() * 2 - 1; return b; })();
    const out = oc.createGain(); out.connect(oc.destination);
    fake._stepRecipe(surface, 0.01, out, 1, 0.9, false);
    const buf = await oc.startRendering(); const d = buf.getChannelData(0);
    let peak = 0, e = 0, zc = 0, last = 0, tEnd = 0; for (let i = 0; i < d.length; i++) { const a = Math.abs(d[i]); if (a > peak) peak = a; e += d[i] * d[i]; if (i && (d[i] > 0) !== (last > 0)) zc++; last = d[i]; if (a > peak * 0.05) tEnd = i / sr; }
    // spectral centroid with a plain DFT on the first 2048 samples after the peak
    let i0 = 0; for (let i = 0; i < d.length; i++) if (Math.abs(d[i]) === peak) { i0 = i; break; }
    const N = 1024, st = Math.max(0, i0 - 64); let num = 0, den = 0; for (let k = 1; k < N / 2; k += 2) { let re = 0, im = 0; for (let n = 0; n < N; n++) { const x = (d[st + n] || 0) * (0.5 - 0.5 * Math.cos(2 * Math.PI * n / N)); re += x * Math.cos(2 * Math.PI * k * n / N); im -= x * Math.sin(2 * Math.PI * k * n / N); } const m = Math.hypot(re, im); num += m * k * sr / N; den += m; }
    return { surface, peak: +peak.toFixed(3), rms: +Math.sqrt(e / d.length).toFixed(4), centroid_hz: Math.round(num / Math.max(den, 1e-9)), length_s: +tEnd.toFixed(3), zero_cross_rate: Math.round(zc / seconds) };
  }
}

export const audio = new AudioManager();
export { SURFACES };
