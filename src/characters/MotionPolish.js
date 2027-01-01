import * as THREE from 'three';

/**
 * MOTION POLISH (OZ-052): the layer that sits on top of whatever clip is playing (real motion capture or the built-in gait) and adds the
 * things a clip cannot know about, because they depend on what the body is doing RIGHT NOW:
 *   - lean into a turn (and a little into a speed change): the body tips towards the inside of the curve, like a real runner
 *   - landing absorb: every landing (not only a hard one, not only a standing one) bends the knees and drops the pelvis, then springs back
 *   - jump anticipation: before take-off the knees bend and the pelvis drops (driven by info.jumpPrep 0..1 from the controller)
 * It is purely additive: it runs after the mixer + clean-pose capture, so the next frame starts again from the clip pose and nothing piles up.
 * Same rig for the hero, GOKU, APEX and every townsperson, so all of them get it.
 */
const AX = new THREE.Vector3(1, 0, 0), AZ = new THREE.Vector3(0, 0, 1);
const _q = new THREE.Quaternion();
const rot = (bone, axis, ang) => { if (!bone || Math.abs(ang) < 1e-5) return; _q.setFromAxisAngle(axis, ang); bone.quaternion.multiply(_q); };
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

class Spring {
  constructor(x = 0) { this.x = x; this.v = 0; }
  step(dt, target, w0, z) {   // semi-implicit, stable for dt up to ~1/20 s at these stiffnesses
    const n = Math.max(1, Math.ceil(dt / 0.008)), h = dt / n;
    for (let i = 0; i < n; i++) { this.v += (w0 * w0 * (target - this.x) - 2 * z * w0 * this.v) * h; this.x += this.v * h; }
    return this.x;
  }
}

export class MotionPolish {
  constructor(bones) {
    this.b = bones;
    this.enabled = MotionPolish.enabled;
    this.roll = new Spring(); this.pitch = new Spring(); this.dip = new Spring();
    this.prevSpeed = 0; this.accel = 0; this.air = false;
    // thigh / shank length from the rig itself (works for every body size)
    const len = (bone, fallback) => (bone && bone.position ? bone.position.length() : fallback);
    this.L = Math.max(0.25, 0.5 * (len(bones.LeftLeg, 0.43) + len(bones.LeftFoot, 0.42)));
    this.debug = { roll: 0, pitch: 0, dip: 0 };
  }

  /** a landing: fallSpeed in m/s (positive down). Bigger fall = deeper dip. */
  land(fallSpeed, moving = false) {
    if (!this.enabled || fallSpeed < 1.8) return;
    const d = clamp(0.05 + 0.028 * fallSpeed, 0.08, 0.30) * (moving ? 0.85 : 1);   // the fall pose has the legs stretched (+11 cm), so this has to go well past standing height
    this.dip.x = Math.max(this.dip.x, d);
    this.dip.v = Math.min(this.dip.v, 0);
  }

  /**
   * info: { speed m/s, yawRate rad/s (positive = turning towards the character's left), grounded, jumpPrep 0..1, crouching }
   * Call right after the mixer has written the pose and the clean pose was captured.
   */
  apply(dt, info) {
    this.enabled = MotionPolish.enabled;
    const b = this.b;
    if (!this.enabled || !b.Hips) { this.dip.x = this.dip.v = this.roll.x = this.roll.v = this.pitch.x = this.pitch.v = 0; return; }
    dt = Math.min(dt, 0.05);
    const speed = info.speed || 0, grounded = info.grounded !== false;
    // ---- lean into the turn: bank angle of a body going round a curve is atan(v*w/g); a runner shows about a third of it
    const yr = clamp(info.yawRate || 0, -3.5, 3.5);
    const moving = smooth(0.8, 2.6, speed) * (grounded ? 1 : 0) * (info.crouching ? 0.3 : 1);
    const wantRoll = -clamp(0.34 * Math.atan(speed * yr / 9.81), -0.24, 0.24) * moving;   // negative about +z tips the top towards +x (the character's left)
    // ---- lean with speed changes: forward when speeding up, back a little when braking
    const a = dt > 1e-4 ? (speed - this.prevSpeed) / dt : 0; this.prevSpeed = speed;
    this.accel += (clamp(a, -25, 25) - this.accel) * Math.min(1, dt * 8);
    const wantPitch = clamp(this.accel * 0.0065, -0.075, 0.1) * (grounded ? 1 : 0.3);
    this.roll.step(dt, wantRoll, 11, 0.8); this.pitch.step(dt, wantPitch, 10, 0.85);
    // ---- knees: landing spring plus jump prep
    const prep = clamp(info.jumpPrep || 0, 0, 1);
    const prepTarget = 0.15 * prep * prep * (3 - 2 * prep);
    this.dip.step(dt, prepTarget, prepTarget > 0.01 ? 28 : 14, prepTarget > 0.01 ? 0.9 : 0.42);
    if (this.dip.x < -0.02) { this.dip.x = -0.02; if (this.dip.v < 0) this.dip.v = 0; }
    const d = Math.max(0, this.dip.x);

    const r = this.roll.x, p = this.pitch.x;
    if (Math.abs(r) > 1e-4 || Math.abs(p) > 1e-4) {
      // spread over the chest so the feet are not dragged sideways
      rot(b.Hips, AZ, r * 0.25); rot(b.Spine, AZ, r * 0.4); rot(b.Spine1, AZ, r * 0.35);
      rot(b.Spine, AX, p * 0.5); rot(b.Spine1, AX, p * 0.5);
    }
    if (d > 0.002) {
      // symmetric squat: thigh forward t, knee 2t, ankle -t keeps the foot flat and under the pelvis; pelvis drops 2L(1-cos t)
      const t = Math.acos(clamp(1 - d / (2 * this.L), 0.5, 1));
      b.Hips.position.y -= d;
      for (const s of ['Left', 'Right']) { rot(b[s + 'UpLeg'], AX, -t); rot(b[s + 'Leg'], AX, 2 * t); rot(b[s + 'Foot'], AX, -t); }
      rot(b.Spine, AX, 0.35 * t); rot(b.Spine1, AX, 0.2 * t);
    }
    this.debug.roll = r; this.debug.pitch = p; this.debug.dip = d;
  }
}
MotionPolish.enabled = true;

/**
 * KINETIC CHAIN: a punch or kick starts in the legs and the pelvis, travels up the spine and leaves through the fist.
 * Returns how much each link has turned at time u (0..1 of the move). Each link is a bell that peaks a little later than the one below it,
 * and the fist is fully out at the strike time (0.38 punch, 0.5 kick), so the chest is already coming back when the hand lands.
 */
const bellAt = (u, c, w) => Math.exp(-(((u - c) / w) ** 2));
export function meleeChain(type, u) {
  if (type === 'punch') return { hips: 0.26 * bellAt(u, 0.15, 0.12), spine: 0.34 * bellAt(u, 0.24, 0.12), spine1: 0.32 * bellAt(u, 0.31, 0.11), neck: 0.10 * bellAt(u, 0.36, 0.1), pitch: 0.1 * bellAt(u, 0.32, 0.14) };
  return { hips: 0.2 * bellAt(u, 0.22, 0.13), spine: 0, spine1: 0, neck: 0, pitch: 0, lean: -0.3 * bellAt(u, 0.40, 0.14), lean1: -0.2 * bellAt(u, 0.46, 0.14) };
}
