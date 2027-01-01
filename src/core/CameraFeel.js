import * as THREE from 'three';

/**
 * CAMERA FEEL (OZ-051): the camera stops being a rigid tripod.
 *  - trauma shake: every shot / hit / landing / crash / blast adds "trauma" (0..1). Shake = trauma^2, so small events are a flutter and big
 *    ones are violent; trauma drains by itself. Smooth noise (not white noise), rotation first, a little position.
 *  - FOV kick: sprinting widens the view a few degrees, a gunshot punches it, a blast punches it hard. Eases back on its own.
 *  - head bob: a small step-timed bounce, strongest in first person, a whisper in third person.
 * The effect is applied right before drawing and taken off right after, so it never fights the systems that place the camera
 * (spring arm, vehicle cam, weapon zoom) and never accumulates.
 * One shared object (`feel`) so any system can call feel.shot() / feel.hurt() / feel.blast() without wiring.
 */
const NOISE_F = [11.3, 13.7, 9.1, 15.9, 12.1, 10.3];   // Hz of the six noise channels (yaw, pitch, roll, x, y, z)
const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export class CameraFeel {
  constructor() {
    this.enabled = true;
    this.intensity = 1;          // 0..1.5 user slider (settings can set it)
    this.trauma = 0;
    this.fovKick = 0;            // degrees, impulse part (decays fast)
    this.fovSprint = 0;          // degrees, smooth part (follows sprinting)
    this.bobPhase = 0; this.bobAmp = 0;
    this._t = 0;
    this._seed = [0.13, 1.7, 3.1, 4.9, 6.3, 8.2];
    this._sp = new THREE.Vector3(); this._sq = new THREE.Quaternion(); this._sFov = 0; this._applied = false;
    this._e = new THREE.Euler(); this._q = new THREE.Quaternion(); this._v = new THREE.Vector3();
    this.last = { yaw: 0, pitch: 0, roll: 0, x: 0, y: 0, z: 0, fov: 0 };   // what was applied last frame (for tests / debug)
    this.stats = { shots: 0, hurts: 0, lands: 0, crashes: 0, blasts: 0, maxTrauma: 0 };
    this.aiming = false; this.firstPerson = false;
  }

  /** big events call these. amounts are 0..1 trauma */
  addTrauma(a) { if (!this.enabled) return; this.trauma = Math.min(1, this.trauma + a); if (this.trauma > this.stats.maxTrauma) this.stats.maxTrauma = this.trauma; }
  punchFov(deg) { if (this.enabled) this.fovKick = Math.min(9, this.fovKick + deg); }

  shot(st) {   // st = the weapon's stats (noise: 1 rifle, 0.25 suppressed, 1.3+ shotgun)
    this.stats.shots++;
    const n = st && st.noise ? Math.min(1.6, st.noise) : 1;
    const k = this.aiming ? 0.55 : 1;
    this.addTrauma((0.05 + 0.07 * n) * k);
    this.punchFov((0.35 + 0.5 * n) * k);
  }
  hurt(amount) { this.stats.hurts++; this.addTrauma(Math.min(0.75, 0.22 + amount / 70)); this.punchFov(Math.min(4, 1 + amount / 25)); }
  land(impact) { this.stats.lands++; this.addTrauma(Math.min(0.5, impact * 1.3)); }
  crash(speed) { this.stats.crashes++; this.addTrauma(Math.min(0.95, 0.25 + speed / 30)); this.punchFov(Math.min(6, 1 + speed / 8)); }
  /** distance in metres from the player, power ~1 for a house bomb */
  blast(dist, power = 1) { this.stats.blasts++; const f = power / (1 + (dist / 18) * (dist / 18)); this.addTrauma(Math.min(1, 1.05 * f)); this.punchFov(Math.min(9, 8 * f)); }

  /**
   * once per displayed frame, after the gameplay has moved the player.
   * s = { speed (m/s on foot), sprint, grounded, inVehicle, aim, firstPerson }
   */
  update(dt, s) {
    if (!this.enabled) { this.trauma = 0; this.fovKick = 0; this.fovSprint = 0; this.bobAmp = 0; return; }
    dt = Math.min(dt, 0.1);
    this._t += dt;
    this.aiming = !!s.aim; this.firstPerson = !!s.firstPerson;
    this.trauma = Math.max(0, this.trauma - dt * 1.25);
    this.fovKick *= Math.exp(-dt * 9);
    if (this.fovKick < 0.01) this.fovKick = 0;
    // sprint: the view opens up a little. Vehicles already have their own speed zoom, aiming holds the zoom steady.
    const wantSprint = (s.sprint && s.grounded && !s.inVehicle && !s.aim && s.speed > 3.5) ? 4.2 * sm(3.5, 6.5, s.speed) : 0;
    this.fovSprint += (wantSprint - this.fovSprint) * (1 - Math.exp(-dt * 5));
    // bob: step frequency follows speed (about 1.9 steps/s walking, 2.9 running)
    const moving = s.grounded && !s.inVehicle && s.speed > 0.4;
    const hz = 1.5 + s.speed * 0.28;
    if (moving) this.bobPhase += dt * hz * Math.PI * 2;
    const wantAmp = moving ? Math.min(1, s.speed / 6) : 0;
    this.bobAmp += (wantAmp - this.bobAmp) * (1 - Math.exp(-dt * 7));
  }

  _n(i) {   // smooth noise in -1..1: two incommensurate sines per channel
    const f = NOISE_F[i], t = this._t + this._seed[i] * 10;
    return 0.62 * Math.sin(t * f * 2 * Math.PI * 0.5 + this._seed[i]) + 0.38 * Math.sin(t * f * 1.618 * Math.PI + this._seed[i] * 3.7);
  }

  /** put the shake on the camera just before drawing */
  apply(camera) {
    if (this._applied) this.restore(camera);
    const k = this.enabled ? this.intensity : 0;
    if (k <= 0) { this.last.yaw = this.last.pitch = this.last.roll = this.last.x = this.last.y = this.last.z = this.last.fov = 0; return; }
    const sh = this.trauma * this.trauma * k;
    const bob = this.bobAmp * k * (this.firstPerson ? 1 : 0.28);
    const ph = this.bobPhase;
    // degrees -> radians; rotation shake max about 1.6 deg yaw/pitch, 2.4 deg roll at full trauma
    const yaw = sh * 0.028 * this._n(0), pitch = sh * 0.028 * this._n(1);
    const roll = sh * 0.042 * this._n(2) + bob * 0.0035 * Math.cos(ph * 0.5);
    const px = sh * 0.07 * this._n(3) + bob * 0.011 * Math.sin(ph * 0.5);
    const py = sh * 0.07 * this._n(4) + bob * 0.022 * Math.abs(Math.sin(ph * 0.5)) - bob * 0.011;
    const pz = sh * 0.05 * this._n(5);
    this._sp.copy(camera.position); this._sq.copy(camera.quaternion); this._sFov = camera.fov;
    this._e.set(pitch + bob * 0.0045 * Math.sin(ph), yaw, roll, 'YXZ');
    this._q.setFromEuler(this._e);
    camera.quaternion.multiply(this._q);
    this._v.set(px, py, pz).applyQuaternion(camera.quaternion);
    camera.position.add(this._v);
    const dFov = (this.fovKick + this.fovSprint) * k;
    if (Math.abs(dFov) > 0.001) { camera.fov = this._sFov + dFov; camera.updateProjectionMatrix(); }
    this._applied = true;
    const l = this.last; l.yaw = yaw; l.pitch = pitch; l.roll = roll; l.x = px; l.y = py; l.z = pz; l.fov = dFov;
  }

  /** take it off again (the next frame's camera update starts from the clean pose) */
  restore(camera) {
    if (!this._applied) return;
    camera.position.copy(this._sp); camera.quaternion.copy(this._sq);
    if (camera.fov !== this._sFov) { camera.fov = this._sFov; camera.updateProjectionMatrix(); }
    this._applied = false;
  }
}

export const feel = new CameraFeel();
