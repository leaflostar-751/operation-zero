import * as THREE from 'three';
import { solveTwoBone, setBoneWorldQuaternion } from './TwoBoneIK.js';

/**
 * FOOT LOCK (OZ-052): a foot that is on the ground stays EXACTLY where it landed until the body lifts it again.
 * A clip played at the right speed still slides a little (heel-to-toe roll, speed changes, blends), and a clip played at the wrong speed
 * slides a lot. This pins the planted foot in world space with a two-bone leg solve, fades the pin out when the animated foot starts to
 * leave the ground (or drifts too far from the pin), and keeps the foot's own orientation. Same code for the hero, GOKU, APEX and every
 * townsperson (they all share one rig).
 * Runs after the mixer + MotionPolish, before the hero's terrain foot-IK (which then works on the locked foot).
 */
const LOCO = new Set(['walk', 'run', 'sprint', 'crouch-walk']);
const _p = new THREE.Vector3(), _rp = new THREE.Vector3(), _hp = new THREE.Vector3(), _t = new THREE.Vector3(), _fq = new THREE.Quaternion();
const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export class FootLock {
  constructor(root, bones) {
    this.root = root; this.bones = bones; this.enabled = FootLock.enabled;
    this.legs = ['Left', 'Right'].map((side) => ({
      side, lastPlant: -9, up: bones[side + 'UpLeg'], knee: bones[side + 'Leg'], foot: bones[side + 'Foot'],
      locked: false, lx: 0, lz: 0, w: 0, base: null, prev: new THREE.Vector3(), havePrev: false
    }));
    this.hipsPrev = new THREE.Vector3(); this.havePrev = false; this.rootPrev = new THREE.Vector3();
    this.stats = { locks: 0, plants: 0, maxCorrection: 0 }; this.clock = 0; this.onPlant = null;
    this.valid = this.legs.every((l) => l.up && l.knee && l.foot) && !!bones.Hips;
  }

  /** state: current animation state, speed: ground speed m/s, grounded: bool */
  apply(dt, state, speed, grounded) {
    this.enabled = FootLock.enabled;
    if (!this.valid) return;
    dt = Math.max(dt, 1e-4); this.clock += dt;
    this.root.updateMatrixWorld(true);
    this.root.getWorldPosition(_rp);
    this.bones.Hips.getWorldPosition(_hp);
    const teleported = this.havePrev && _rp.distanceTo(this.rootPrev) > 1.5;
    // pelvis speed over the ground (what a planted foot must NOT share)
    const vp = this.havePrev && !teleported ? Math.hypot(_hp.x - this.hipsPrev.x, _hp.z - this.hipsPrev.z) / dt : 0;
    const active = grounded && LOCO.has(state) && speed > 0.35 && !teleported;   // plant detection runs even when the IK pin is switched off (footstep sounds need it)
    for (const leg of this.legs) {
      leg.foot.getWorldPosition(_p);
      const h = _p.y - _rp.y;
      leg.base = leg.base === null || teleported ? h : Math.min(h, leg.base + dt * 0.03);   // lowest the ankle gets (the ground), forgets slowly so slopes work
      const fs = leg.havePrev && !teleported ? Math.hypot(_p.x - leg.prev.x, _p.z - leg.prev.z) / dt : 99;   // animated foot speed over the ground
      leg.prev.copy(_p); leg.havePrev = true;
      const ref = Math.max(vp, 0.3), low = h < leg.base + 0.04;
      if (!active) { leg.locked = false; }
      else if (!leg.locked) {
        if (low && fs < 0.4 * ref) {
          leg.locked = true; leg.lx = _p.x; leg.lz = _p.z; this.stats.locks++;
          if (this.onPlant && this.clock - leg.lastPlant > 0.16) { leg.lastPlant = this.clock; this.stats.plants++; this.onPlant(leg.side, _p, vp); }   // heel strike: the footstep sound fires here
        }
      } else if (h > leg.base + 0.07 || fs > 0.8 * ref || Math.hypot(_p.x - leg.lx, _p.z - leg.lz) > 0.24) {
        leg.locked = false;
      }
      const drift = Math.hypot(_p.x - leg.lx, _p.z - leg.lz);
      const tw = leg.locked && this.enabled ? (1 - sm(0.09, 0.2, drift)) * (1 - sm(leg.base + 0.04, leg.base + 0.07, h)) : 0;
      leg.w += (tw - leg.w) * Math.min(1, dt * 30);
      if (leg.w > 0.02) {
        leg.foot.getWorldQuaternion(_fq);
        _t.set(leg.lx, _p.y, leg.lz);
        solveTwoBone(leg.up, leg.knee, leg.foot, _t, null, leg.w);
        setBoneWorldQuaternion(leg.foot, _fq);
        if (drift > this.stats.maxCorrection) this.stats.maxCorrection = drift;
      }
    }
    this.hipsPrev.copy(_hp); this.rootPrev.copy(_rp); this.havePrev = true;
  }
}
FootLock.enabled = true;
