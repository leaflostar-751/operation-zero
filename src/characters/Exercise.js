// EXERCISE: pushups, pullups, squats, situps for any person that has the game skeleton (hero, GOKU, APEX).
//
// How it works: after the normal animation of the frame, this module overwrites the bones with the exercise pose. Legs and arms are solved
// with two-bone IK so that hands and feet stay ON the ground (or on the bar) while the body moves. All the numbers come from the skeleton
// itself (measured once with every bone at rest), so it fits the hero, the soldier and the girl alike.
// Frame: the person's group, +z forward, +y up, +x = the person's left. y = 0 is the ground under the person.
import * as THREE from 'three';
import { setBoneWorldQuaternion, rotateBoneWorld } from './TwoBoneIK.js';

const _w2 = new THREE.Vector3(), _X = new THREE.Vector3(1, 0, 0), _Z = new THREE.Vector3(0, 0, 1), _m = new THREE.Matrix4(), _qa = new THREE.Quaternion(), _qb = new THREE.Quaternion(), _qc = new THREE.Quaternion(), _t2 = new THREE.Quaternion(), _e = new THREE.Euler(), _q = new THREE.Quaternion(), _v = new THREE.Vector3(), _w = new THREE.Vector3(), _t = new THREE.Vector3();
const rot = (b, x = 0, y = 0, z = 0) => { if (b) b.quaternion.setFromEuler(_e.set(x, y, z)); };
const sm = (t) => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;

/** work = how much of every rep goes to each muscle group (see Fitness.js); period = seconds per rep (slow and clean) */
export const EXERCISES = {
  pushup: { label: 'Pushups', one: 'pushup', period: 2.4, work: { chest: 1, arms: 0.8, shoulders: 0.5, core: 0.3 } },
  pullup: { label: 'Pullups', one: 'pullup', period: 3.0, work: { back: 1, arms: 0.9, shoulders: 0.4, core: 0.2 }, needsBar: true },
  squat: { label: 'Squats', one: 'squat', period: 2.6, work: { legs: 1, core: 0.3 } },
  situp: { label: 'Situps', one: 'situp', period: 2.2, work: { core: 1, legs: 0.1 } }
};
const BONES = ['Hips', 'Spine', 'Spine1', 'Neck', 'Head', 'LeftArm', 'LeftForeArm', 'LeftHand', 'RightArm', 'RightForeArm', 'RightHand', 'LeftUpLeg', 'LeftLeg', 'LeftFoot', 'RightUpLeg', 'RightLeg', 'RightFoot'];

// The game skeleton drives the model through rotations only, and the model's bones are not exactly as long as the game's. So the exercise poses are solved
// ON THE MODEL'S OWN BONES (where its hands and feet really are) and the result is written into the game bones that drive it.
const PAT = {
  Hips: /Hips$/, Spine: /(Spine|Abdomen)$/, Spine1: /(Spine1|Torso)$/, Neck: /Neck$/, Head: /Head$/,
  LeftArm: /(LeftArm|UpperArmL)$/, LeftForeArm: /(LeftForeArm|LowerArmL)$/, LeftHand: /(LeftHand|HandL)$/,
  RightArm: /(RightArm|UpperArmR)$/, RightForeArm: /(RightForeArm|LowerArmR)$/, RightHand: /(RightHand|HandR)$/,
  LeftUpLeg: /(LeftUpLeg|UpperLegL)$/, LeftLeg: /(LeftLeg|LowerLegL)$/, LeftFoot: /(LeftFoot|FootL)$/,
  RightUpLeg: /(RightUpLeg|UpperLegR)$/, RightLeg: /(RightLeg|LowerLegR)$/, RightFoot: /(RightFoot|FootR)$/
};
const _P0 = new THREE.Vector3(), _P1 = new THREE.Vector3(), _P2 = new THREE.Vector3(), _D = new THREE.Vector3(), _PL = new THREE.Vector3(), _K = new THREE.Vector3(), _R = new THREE.Vector3(), _F = new THREE.Vector3(), _TT = new THREE.Vector3();
/** gameUpper/gameMid are rotated so that the MODEL chain mU-mM-mE (same bones when there is no model) reaches target; the group's matrices are refreshed in between */
function solveLimb(root, gameUpper, gameMid, mU, mM, mE, target, pole, weight) {
  if (weight <= 1e-4) return true;
  mU.getWorldPosition(_P0); mM.getWorldPosition(_P1); mE.getWorldPosition(_P2);
  const L1 = _P0.distanceTo(_P1), L2 = _P1.distanceTo(_P2); if (L1 < 1e-4 || L2 < 1e-4) return true;
  _R.copy(_P2).lerp(target, Math.min(1, weight));
  _D.subVectors(_R, _P0); const raw = _D.length(), max = (L1 + L2) * 0.999, dist = Math.min(max, Math.max(Math.abs(L1 - L2) + 0.02, raw)); _D.normalize();
  const a = (L1 * L1 - L2 * L2 + dist * dist) / (2 * dist), h = Math.sqrt(Math.max(0, L1 * L1 - a * a));
  _PL.copy(pole).addScaledVector(_D, -pole.dot(_D)); if (_PL.lengthSq() < 1e-6) _PL.set(0, -1, 0).addScaledVector(_D, _D.y); _PL.normalize();
  _K.copy(_P0).addScaledVector(_D, a).addScaledVector(_PL, h);
  _F.subVectors(_P1, _P0); _TT.subVectors(_K, _P0); rotateBoneWorld(gameUpper, _F, _TT);
  root.updateMatrixWorld(true);
  mM.getWorldPosition(_P1); mE.getWorldPosition(_P2);
  _TT.copy(_D).multiplyScalar(dist).add(_P0); _F.subVectors(_P2, _P1); _TT.sub(_P1); rotateBoneWorld(gameMid, _F, _TT);
  return raw <= max;
}

export class Exerciser {
  /** bones = the game skeleton (Hips, Spine ...), group = the person's group (its y = ground), scene = for the pullup bar */
  constructor({ bones, group, scene, onRep, onDone, label = 'person' }) {
    this.b = bones; this.group = group; this.scene = scene; this.onRep = onRep; this.onDone = onDone; this.label = label;
    this.handPitch = 0; this.handRollAdj = 0; this.cal = { hand: 0, foot: 0, back: 0, neck: 0, hang: 0 }; this._neckRef = null; this.regions = null; this.periodScale = 1; this.active = false; this.kind = null; this.phase = 0; this.reps = 0; this.target = 0; this.blend = 0; this.ending = false; this.bar = null; this.rig = null;
  }

  /** all bone lengths and heights, measured once with every bone at rest */
  /** the model's bones (names start with ms_), or the game bones themselves when the body is the built-in one */
  findModelBones() {
    const found = {}; this.group.traverse((o) => { if (o.isBone && o.name.startsWith('ms_')) for (const k of BONES) if (!found[k] && PAT[k].test(o.name)) found[k] = o; });
    this.M = {}; this.hasModel = BONES.every((k) => found[k]);
    for (const k of BONES) this.M[k] = this.hasModel ? found[k] : this.b[k];
    return this.M;
  }

  /** all bone lengths and heights, measured once with every bone at rest (on the MODEL's bones: that is where hands and feet really are) */
  measure() {
    const b = this.b, g = this.group, saved = BONES.map((k) => b[k] && b[k].quaternion.clone()), hp = b.Hips && b.Hips.position.clone();
    for (const k of BONES) if (b[k] && b[k].userData.rest) b[k].quaternion.copy(b[k].userData.rest);
    if (b.Hips && b.Hips.userData.restPos) b.Hips.position.copy(b.Hips.userData.restPos);
    this.findModelBones(); const M = this.M;
    g.updateMatrixWorld(true);
    const P = (k) => g.worldToLocal(M[k].getWorldPosition(new THREE.Vector3()));
    const hips = P('Hips'), la = P('LeftArm'), le = P('LeftForeArm'), lh = P('LeftHand'), lf = P('LeftFoot'), hd = P('Head'), ul = P('LeftUpLeg'), lk = P('LeftLeg');
    const gHips = g.worldToLocal(b.Hips.getWorldPosition(new THREE.Vector3()));
    const skin = this.skinDims(g, lf, hips), gq = g.getWorldQuaternion(new THREE.Quaternion()).invert(), qOf = (k) => gq.clone().multiply(b[k].getWorldQuaternion(new THREE.Quaternion()));
    this.rig = {
      sole: skin.sole, toe: skin.toe, backDepth: skin.backDepth, hipsShift: gHips.clone().sub(hips),   // game hips minus model hips (group frame): the model follows the game's hips by the same displacement
      footQ: qOf('LeftFoot'), handQ: { LeftHand: qOf('LeftHand'), RightHand: qOf('RightHand') },
      hipsY: hips.y, sUp: la.y - hips.y, sLat: Math.abs(la.x), sFwd: la.z - hips.z, armLen: la.distanceTo(le) + le.distanceTo(lh),
      legLen: ul.distanceTo(lk) + lk.distanceTo(lf), legA: hips.y - lf.y, hipX: Math.abs(lf.x), ankleY: Math.max(0.06, lf.y), headUp: hd.y - la.y, footLen: 0.14
    };
    BONES.forEach((k, i) => { if (b[k] && saved[i]) b[k].quaternion.copy(saved[i]); }); if (hp) b.Hips.position.copy(hp);
    g.updateMatrixWorld(true);
    return this.rig;
  }

  /** the real skin of the person (every vertex of the visible model, in the rest pose): how far the sole is below the ankle, how long the foot is, how thick the pelvis is */
  skinDims(g, lf, hips) {
    const inv = new THREE.Matrix4().copy(g.matrixWorld).invert(), v = new THREE.Vector3(); let minY = 1e9, toeZ = -1e9, backZ = 1e9, n0 = 0;
    g.traverse((o) => {
      if (!o.isSkinnedMesh || !o.skeleton) return; for (let q = o; q && q !== g.parent; q = q.parent) if (q.visible === false) return;
      o.skeleton.update(); const n = o.geometry.attributes.position.count; n0 += n;
      for (let i = 0; i < n; i++) {
        o.getVertexPosition(i, v); v.applyMatrix4(o.matrixWorld).applyMatrix4(inv);
        if (v.y < minY) minY = v.y;
        if (v.y < lf.y + 0.04 && Math.abs(v.x - lf.x) < 0.13 && v.z > toeZ) toeZ = v.z;
        if (Math.abs(v.y - hips.y) < 0.12 && Math.abs(v.x) < 0.2 && v.z < backZ) backZ = v.z;
      }
    });
    if (!n0) return { sole: Math.max(0.05, lf.y), toe: 0.17, backDepth: 0.14 };      // no skinned model (built-in body): typical values
    return { sole: Math.max(0.03, lf.y - minY), toe: Math.min(0.3, Math.max(0.1, toeZ - lf.z)), backDepth: Math.min(0.3, Math.max(0.08, hips.z - backZ)) };
  }

  /** which skin vertices belong to the feet, hands and trunk (by the bone each vertex follows most); built once */
  buildRegions() {
    this.regions = [];
    const FOOT = /Foot|Toe/i, HAND = /Hand|Thumb|Index|Middle|Ring|Pinky/i, TRUNK = /Hips|Spine|Chest|Torso|Abdomen|Pelvis/i, HEAD = /Head|Neck|Eye|Jaw|Hair|Hat/i;
    this.group.traverse((o) => {
      if (!o.isSkinnedMesh || !o.skeleton) return; const a = o.geometry.attributes, si = a.skinIndex, sw = a.skinWeight; if (!si || !sw) return;
      const bones = o.skeleton.bones, kind = bones.map((bn) => (FOOT.test(bn.name) ? 1 : HAND.test(bn.name) ? 2 : TRUNK.test(bn.name) ? 3 : HEAD.test(bn.name) ? 4 : 0)), f = [], h = [], t = [], hd = [];
      for (let i = 0; i < si.count; i++) {
        let best = 0, bw = -1; for (let j = 0; j < 4; j++) { const w = [sw.getX(i), sw.getY(i), sw.getZ(i), sw.getW(i)][j]; if (w > bw) { bw = w; best = [si.getX(i), si.getY(i), si.getZ(i), si.getW(i)][j]; } }
        const k = kind[best]; if (k === 1) f.push(i); else if (k === 2) h.push(i); else if (k === 3) t.push(i); else if (k === 4) hd.push(i);
      }
      this.regions.push({ mesh: o, feet: Int32Array.from(f), hands: Int32Array.from(h), trunk: Int32Array.from(t), head: Int32Array.from(hd) });
    });
    return this.regions.length > 0;
  }
  /** lowest point (person frame, y = floor) of the feet, hands and trunk SKIN right now; null when there is no skinned model */
  lows() {
    if (!this.regions) this.buildRegions();
    if (!this.regions.length) return null;
    const g = this.group, inv = _m.copy(g.matrixWorld).invert(), v = _v, out = { foot: 1e9, hand: 1e9, trunk: 1e9, head: 1e9 };
    for (const r of this.regions) {
      r.mesh.skeleton.update();
      for (const [list, key] of [[r.feet, 'foot'], [r.hands, 'hand'], [r.trunk, 'trunk'], [r.head, 'head']]) for (let i = 0; i < list.length; i++) { r.mesh.getVertexPosition(list[i], v); v.applyMatrix4(r.mesh.matrixWorld).applyMatrix4(inv); if (v.y < out[key]) out[key] = v.y; }
    }
    return out;
  }
  /** closed loop: the model's limbs are not exactly the game skeleton's, so look at the real skin and move the targets until hands / feet / back just touch the floor */
  feedback() {
    if (this.blend < 0.98 || !this.kind) return;
    if (this.kind === 'pullup') {                           // the hands must stay on the bar: when the model's arms are shorter than the skeleton's, lift the whole body
      this.group.updateMatrixWorld(true);
      const hy = (this.group.worldToLocal(this.M.LeftHand.getWorldPosition(_v)).y + this.group.worldToLocal(this.M.RightHand.getWorldPosition(_w2)).y) / 2;
      this.cal.hang = Math.max(-0.2, Math.min(0.2, this.cal.hang + 0.6 * ((this.barH - 0.04) - hy)));
      return;
    }
    const lw = this.lows(); if (!lw) return; const k = 0.6, c = this.cal, lim = (x) => Math.max(-0.14, Math.min(0.14, x)), TOUCH = 0.004;
    if (this.kind === 'pushup') { if (lw.hand < 1e8) c.hand = lim(c.hand - k * (lw.hand - TOUCH)); if (lw.foot < 1e8) c.foot = lim(c.foot - k * (lw.foot - TOUCH)); }
    else if (this.kind === 'squat') { if (lw.foot < 1e8) c.foot = lim(c.foot - k * (lw.foot - TOUCH)); }
    else if (this.kind === 'situp') {
      if (lw.foot < 1e8) c.foot = lim(c.foot - k * (lw.foot - TOUCH)); if (lw.trunk < 1e8) c.back = lim(c.back - k * (lw.trunk - TOUCH));
      // the head must not sink into the floor: nod the neck until it clears (secant steps, so it works whichever way the rig's axis points)
      const err = Math.min(0, lw.head - TOUCH), r = this._neckRef;
      if (lw.head < 1e8) {
        if (r && Math.abs(c.neck - r.n) > 1e-4) { const slope = (lw.head - r.h) / (c.neck - r.n); this._slope = Math.abs(slope) > 0.02 ? slope : (this._slope || 0.25); }
        this._neckRef = { n: c.neck, h: lw.head };
        if (err < -0.004) { const sl = this._slope || 0, step = sl ? 0.8 * (-err) / sl : 0.06; c.neck = Math.max(-0.8, Math.min(0.8, c.neck + Math.max(-0.25, Math.min(0.25, step)))); } else c.neck *= 0.9;
      }
    }
    this.lastLows = lw;
  }
  /** run the pose + feedback a few times at once (tests, and the first frames after a start) */
  settle(n = 8) { for (let i = 0; i < n; i++) this.apply(); }

  start(kind, reps = 10) {
    if (!EXERCISES[kind]) return false;
    if (!this.rig) this.measure();
    this.cal = { hand: 0, foot: 0, back: 0, neck: 0, hang: 0 }; this._neckRef = null; this._slope = 0; this.kind = kind; this.target = reps; this.reps = 0; this.phase = 0; this.active = true; this.ending = false; this.blend = this.blend > 0.99 ? this.blend : 0;
    if (EXERCISES[kind].needsBar) this.makeBar(); else this.dropBar();
    return true;
  }
  stop() { if (this.active) this.ending = true; }
  get exerciseName() { return this.kind && EXERCISES[this.kind].label; }

  update(dt) {
    if (!this.active) return;
    dt = Math.min(dt, 0.1); const ex = EXERCISES[this.kind];
    if (this.ending) { this.blend -= dt / 0.8; if (this.blend <= 0) { this.blend = 0; this.active = false; this.dropBar(); const k = this.kind; this.kind = null; this.ending = false; this.onDone && this.onDone(k, this.reps); } return; }
    this.blend = Math.min(1, this.blend + dt / 0.8);
    if (this.blend < 1) return;              // first ease into the start position, then count
    const before = this.phase; this.phase += dt / (ex.period * this.periodScale);
    if (Math.floor(this.phase) > Math.floor(before)) { this.reps++; this.onRep && this.onRep(this.kind, this.reps); if (this.reps >= this.target) this.ending = true; }
  }

  // ------------------------------------------------------------------------------------------------------------ bar
  makeBar() {
    if (!this.scene) return; this.dropBar();
    const g = new THREE.Group(); g.name = 'pullup_bar';
    const mat = new THREE.MeshStandardMaterial({ color: 0x5b6470, metalness: 0.7, roughness: 0.4 }), H = 2.35, W = 1.0;
    const post = (x) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.05, H + 0.1, 10), mat); m.position.set(x, (H + 0.1) / 2, 0); g.add(m); const base = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.04, 0.9), mat); base.position.set(x, 0.02, 0); g.add(base); };
    post(-W); post(W);
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, W * 2 + 0.1, 10), new THREE.MeshStandardMaterial({ color: 0xc9ced6, metalness: 0.85, roughness: 0.25 })); bar.rotation.z = Math.PI / 2; bar.position.set(0, H, 0); g.add(bar);
    this.group.updateMatrixWorld(true);
    const p = this.group.localToWorld(new THREE.Vector3(0, 0, 0.2)); g.position.set(p.x, this.group.position.y, p.z); g.rotation.y = this.group.rotation.y;
    this.scene.add(g); this.bar = g; this.barH = H;
  }
  dropBar() { if (this.bar) { this.scene && this.scene.remove(this.bar); this.bar.traverse((o) => { if (o.geometry) o.geometry.dispose(); }); this.bar = null; } }

  // ------------------------------------------------------------------------------------------------------------ pose
  /** call AFTER the frame's normal animation (and after anything else that poses the bones) */
  apply() {
    if (!this.active || !this.kind || !this.rig) return;
    const w = sm(this.blend), b = this.b, R = this.rig, g = this.group;
    const p = this.phase % 1, d = 0.5 - 0.5 * Math.cos(p * Math.PI * 2);   // 0 at the start of a rep, 1 half way
    const T = this[this.kind](p, d, R); if (!T) return;
    // blend from the animation's pose to the exercise pose: rotations by slerp, hips position by lerp, IK by weight
    for (const k of BONES) { const bone = b[k]; if (!bone) continue; const tq = T.q[k]; if (!tq) continue; bone.quaternion.slerp(tq, w); }
    if (T.hips) {                                       // the pose is written in the person's frame; Hips.position is in its parent's frame
      g.updateMatrixWorld(true);
      const par = b.Hips.parent; _w.copy(T.hips).add(R.hipsShift); g.localToWorld(_w); if (par) { par.updateWorldMatrix(true, false); par.worldToLocal(_w); }
      b.Hips.position.lerp(_w, w);
    }
    g.updateMatrixWorld(true);
    if (T.legs) this.ik(T.legs, w, 'leg');
    if (T.flatFeet) {                                     // soles flat on the floor like in the bind pose (IK alone would tilt the feet with the shins)
      g.updateMatrixWorld(true); g.getWorldQuaternion(_qa); _qb.copy(_qa).multiply(R.footQ);
      for (const k of ['LeftFoot', 'RightFoot']) { b[k].getWorldQuaternion(_qc); _qc.slerp(_qb, w); setBoneWorldQuaternion(b[k], _qc); }
    }
    if (T.arms) { g.updateMatrixWorld(true); this.ik(typeof T.arms === 'function' ? T.arms() : T.arms, w, 'arm'); }
    if (T.handFlat) {                                      // palms flat on the floor, fingers forward, whatever way the forearm points
      g.updateMatrixWorld(true); g.getWorldQuaternion(_qa);
      for (const [k, sd] of [['LeftHand', 1], ['RightHand', -1]]) {
        _qb.setFromAxisAngle(_X, -Math.PI / 2 + this.handPitch); _qc.setFromAxisAngle(_Z, sd * (Math.PI / 2 + this.handRollAdj)); _qb.premultiply(_qc).multiply(R.handQ[k]); _qb.premultiply(_qa);
        b[k].getWorldQuaternion(_qc); _qc.slerp(_qb, w); setBoneWorldQuaternion(b[k], _qc);
      }
    }
    if (T.hands) for (const k of ['LeftHand', 'RightHand']) { const rest = b[k].userData.rest || b[k].quaternion; _t2.copy(rest).multiply(_q.setFromEuler(_e.set(T.hands[0], 0, T.hands[1] * (k === 'LeftHand' ? 1 : -1)))); b[k].quaternion.slerp(_t2, w); }
    g.updateMatrixWorld(true);
    this.feedback();
  }

  /** T = {L:{target(world), pole(world dir)}, R:{...}}; solved on the model's own chain */
  ik(T, w, what) {
    const b = this.b, M = this.M;
    for (const s of ['L', 'R']) {
      const t = T[s]; if (!t) continue;
      const names = what === 'leg' ? [`${s === 'L' ? 'Left' : 'Right'}UpLeg`, `${s === 'L' ? 'Left' : 'Right'}Leg`, `${s === 'L' ? 'Left' : 'Right'}Foot`] : [`${s === 'L' ? 'Left' : 'Right'}Arm`, `${s === 'L' ? 'Left' : 'Right'}ForeArm`, `${s === 'L' ? 'Left' : 'Right'}Hand`];
      solveLimb(this.group, b[names[0]], b[names[1]], M[names[0]], M[names[1]], M[names[2]], t.target, t.pole, w);
    }
  }
  W(x, y, z) { return this.group.localToWorld(new THREE.Vector3(x, y, z)); }                 // person frame -> world
  D(x, y, z) { return new THREE.Vector3(x, y, z).applyQuaternion(this.group.getWorldQuaternion(new THREE.Quaternion())); }   // direction

  quats(o) { const q = {}; for (const k of BONES) { const bone = this.b[k]; if (!bone) continue; const rest = bone.userData.rest || bone.quaternion; q[k] = rest.clone().multiply(_q.setFromEuler(_e.set(...(o[k] || [0, 0, 0])))); } return q; }

  // ---- PUSHUP: body one straight line from the toes to the head; the hands stay under the shoulders on the ground
  pushup(p, d, R) {
    const handY = 0.05 + this.cal.hand, top = handY + R.armLen * 0.985, bot = 0.27, Hs = lerp(top, bot, d);
    let ankleY = R.toe + 0.01, sinT = 0.1, th = 0.1, cosT = 1;
    for (let i = 0; i < 4; i++) {                                    // the toes touch the floor: the ankle height depends on how steep the body is
      sinT = Math.min(0.95, Math.max(0.05, (Hs - ankleY) / (R.legA + R.sUp))); th = Math.asin(sinT); cosT = Math.cos(th);
      ankleY = R.sole * sinT + R.toe * cosT + 0.008 + this.cal.foot;
    }
    const phi = Math.PI / 2 - th;
    const hips = new THREE.Vector3(0, ankleY + R.legA * sinT, R.legA * cosT);
    const q = this.quats({ Hips: [phi, 0, 0], Neck: [-0.55 * phi, 0, 0], Head: [-0.4 * phi, 0, 0] });
    const hx = R.hipX, back = this.D(0, 0.6, -1), self = this;
    return {
      q, hips,
      legs: { L: { target: this.W(hx, ankleY, 0), pole: this.D(0, 1, 0) }, R: { target: this.W(-hx, ankleY, 0), pole: this.D(0, 1, 0) } },
      // the shoulders exist only after the hips are placed, so the hand targets are computed after that (arms is a function)
      arms: () => { const out = {}; for (const [s, k, sg] of [['L', 'LeftArm', 1], ['R', 'RightArm', -1]]) { const sh = self.M[k].getWorldPosition(new THREE.Vector3()); const l = self.group.worldToLocal(sh.clone()); out[s] = { target: self.W(l.x + sg * 0.015, handY, l.z + 0.02), pole: self.D(sg * 0.9, 0.4, -0.9) }; } return out; },
      handFlat: true
    };
  }

  // ---- PULLUP: hands on the bar, shoulders pull up until the chin is over it; legs hang with the knees a little bent
  pullup(p, d, R) {
    const H = this.barH || 2.35, handX = R.sLat + 0.08, u = d;
    const Sy = lerp(H - R.armLen * 0.985, H - 0.17, u), hipsY = Sy - R.sUp + this.cal.hang, hipsZ = -0.04 - 0.03 * Math.sin(u * Math.PI);
    const q = this.quats({ Hips: [0.04, 0, 0], Spine: [-0.1, 0, 0], Spine1: [-0.06, 0, 0], Neck: [-0.18 - 0.3 * u, 0, 0], Head: [-0.1, 0, 0] });
    const ankleY = hipsY - R.legA * 0.9;
    return {
      q, hips: new THREE.Vector3(0, hipsY, hipsZ),
      legs: { L: { target: this.W(0.07, ankleY, hipsZ - 0.28), pole: this.D(0, 0.1, 1) }, R: { target: this.W(-0.07, ankleY, hipsZ - 0.3), pole: this.D(0, 0.1, 1) } },
      arms: { L: { target: this.W(handX, H, 0.18 + 0.0), pole: this.D(0.3, -0.3, -1) }, R: { target: this.W(-handX, H, 0.18), pole: this.D(-0.3, -0.3, -1) } },
      hands: [0.0, 0.0]
    };
  }

  // ---- SQUAT: sit back and down with the feet planted, chest forward, arms held out in front
  squat(p, d, R) {
    const hy = lerp(R.hipsY, R.hipsY * 0.62, d), back = (R.hipsY - hy) * 0.62, lean = 0.5 * d;
    const q = this.quats({ Hips: [0.22 * d, 0, 0], Spine: [0.14 * d, 0, 0], Spine1: [0.14 * d, 0, 0], Neck: [-0.2 * d, 0, 0], Head: [-0.12 * d, 0, 0] });
    const fx = R.hipX;
    return {
      q, hips: new THREE.Vector3(0, hy, -back),
      legs: { L: { target: this.W(fx, R.sole + 0.004 + this.cal.foot, 0.02), pole: this.D(0.25, 0.3, 1) }, R: { target: this.W(-fx, R.sole + 0.004 + this.cal.foot, 0.02), pole: this.D(-0.25, 0.3, 1) } }, flatFeet: true,
      arms: () => { const k = sm(Math.min(1, d * 1.6)); const sh = this.group.worldToLocal(this.M.LeftArm.getWorldPosition(new THREE.Vector3())); return { L: { target: this.W(R.sLat * 0.6, sh.y - 0.05 + 0.05 * k, sh.z + 0.18 + 0.28 * k), pole: this.D(0.4, -1, 0) }, R: { target: this.W(-R.sLat * 0.6, sh.y - 0.05 + 0.05 * k, sh.z + 0.18 + 0.28 * k), pole: this.D(-0.4, -1, 0) } }; },
      hands: [0.0, 0.0]
    };
  }

  // ---- SITUP: lying on the back, knees up, feet flat; the upper body curls up, hands beside the head
  situp(p, d, R) {
    const up = d * 1.3, hipsY = R.backDepth + 0.005 + this.cal.back;
    const q = this.quats({ Hips: [-Math.PI / 2, 0, 0], Spine: [up * 0.4, 0, 0], Spine1: [up * 0.4, 0, 0], Neck: [up * 0.12 + 0.15 + this.cal.neck, 0, 0], Head: [up * 0.1, 0, 0] });
    return {
      q, hips: new THREE.Vector3(0, hipsY, 0),
      legs: { L: { target: this.W(R.hipX, R.sole + 0.004 + this.cal.foot, 0.5), pole: this.D(0, 1, 0.2) }, R: { target: this.W(-R.hipX, R.sole + 0.004 + this.cal.foot, 0.5), pole: this.D(0, 1, 0.2) } }, flatFeet: true,
      arms: () => { const hd = this.group.worldToLocal(this.M.Head.getWorldPosition(new THREE.Vector3())); return { L: { target: this.W(0.13, hd.y + 0.02, hd.z - 0.03), pole: this.D(1, 0.3, 0) }, R: { target: this.W(-0.13, hd.y + 0.02, hd.z - 0.03), pole: this.D(-1, 0.3, 0) } }; },
      hands: [0.0, 0.0]
    };
  }
}
