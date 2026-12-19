// ModelSkin: shows a real skinned human model (GLB) on top of the game's own skeleton.
//
// The game already has a full human skeleton (Mixamo names, 17 bones) that every system drives: walking, running,
// aiming, IK feet, weapons, infection, ragdoll. Instead of rewriting all of that for a new model, the model FOLLOWS that
// skeleton: every frame the rotation of each game bone is copied onto the matching bone of the model in WORLD space
// (so it does not matter that the two rigs have different bone axes), after first bending the model's T-pose arms down so
// both rigs start from the same standing pose. The same layer takes a Mixamo model later: only the name table changes.
//
// Default: the 'real' kit (Mixamo / Ready Player Me people) whenever its files are present; if they are missing the game quietly uses
// the built-in people. ?chars=cc0 selects the stylised CC0 kit, ?chars=off forces the built-in people.
import * as THREE from 'three';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { assetUrl } from '../utils/assetUrl.js';

const FILES = {
  m_swat: '/assets/characters/cc0/m_swat.glb',
  m_suit: '/assets/characters/cc0/m_suit.glb',
  m_worker: '/assets/characters/cc0/m_worker.glb',
  m_casual: '/assets/characters/cc0/m_casual.glb',
  m_farmer: '/assets/characters/cc0/m_farmer.glb',
  w_casual: '/assets/characters/cc0/w_casual.glb'
};
// which model for which outfit; the rest (zombies, civilians) rotate through the list by seed
const BY_OUTFIT = { operator: 'm_swat', executive: 'm_suit', survivor: 'm_worker', racer: 'w_casual' };
const CROWD = ['m_casual', 'm_worker', 'm_farmer', 'm_suit', 'w_casual'];

// 'real' kit: professionally made, textured people (Mixamo rigs and a Ready Player Me avatar). The files are NOT in the repo
// (their licences allow use inside a game, not re-publishing the files): they are put in public/assets/characters/real/ by hand.
const FILES_REAL = {
  vanguard: '/assets/characters/real/vanguard.glb',   // armoured operator, Mixamo rig, faces -z in the file
  rpm_man: '/assets/characters/real/rpm_man.glb',     // man in a suit, Ready Player Me rig (no mixamorig prefix)
  michelle: '/assets/characters/real/michelle.glb'    // young woman, Mixamo rig
};
const KITS = {
  cc0: { files: FILES, byOutfit: BY_OUTFIT, crowd: CROWD },
  // hero = the man in the suit (his outfit key only picks another model when the player cycles outfits with N)
  real: { files: FILES_REAL, byOutfit: { operator: 'rpm_man', executive: 'rpm_man', survivor: 'vanguard', racer: 'michelle' }, crowd: ['rpm_man', 'vanguard', 'rpm_man', 'michelle', 'vanguard'] }
};
// fixed roles: the three characters the owner picked (hero / GOKU the partner / APEX the second partner)
const ROLE_MODEL = { real: { hero: 'rpm_man', goku: 'vanguard', apex: 'michelle' }, cc0: { hero: 'm_suit', goku: 'm_swat', apex: 'w_casual' } };
const FLIP = new Set(['vanguard']);                     // models that look down -z in the file; the game's people face +z
const CLOTH_TINTS = [0xffffff, 0xb8c4d8, 0xc9d4b8, 0xd8c4a8, 0x9a9aa4, 0xd0b0b0];

export const modelKit = { ready: false, scenes: {}, anims: {} };

export function modelKitName() {
  try { const v = new URLSearchParams(location.search).get('chars'); if (v === 'off' || v === 'none' || v === 'builtin') return null; return KITS[v] ? v : 'real'; } catch (_) { return 'real'; }
}
// LOW-tier devices keep the heavy real models for the named characters only; zombies and townsfolk stay light
let crowdModels = true;
export function setCrowdModels(on) { crowdModels = !!on; }
export const crowdModelsOn = () => crowdModels;
export function modelSkinWanted() { return !!modelKitName(); }

export async function loadModelKit(gltfLoader) {
  if (modelKit.ready || !modelSkinWanted()) return modelKit.ready;
  try {
    const kit = KITS[modelKitName()];
    const names = Object.keys(kit.files);
    const gl = await Promise.all(names.map((n) => gltfLoader.loadAsync(assetUrl(kit.files[n]))));
    names.forEach((n, i) => { modelKit.scenes[n] = gl[i].scene; modelKit.anims[n] = gl[i].animations || []; });
    modelKit.ready = true;
  } catch (e) {
    console.warn('[ModelSkin] could not load the character models, using the built-in people:', e && e.message);
  }
  return modelKit.ready;
}

export const modelSkinReady = () => modelKit.ready && modelSkinWanted();

export function pickModel({ outfit, zombie, seed, role }) {
  const kn = modelKitName();
  const kit = KITS[kn] || KITS.cc0;
  if (role && !zombie && ROLE_MODEL[kn] && ROLE_MODEL[kn][role]) {
    if (role === 'hero') return kit.byOutfit[outfit] || ROLE_MODEL[kn].hero;   // N cycles the hero through models
    return ROLE_MODEL[kn][role];
  }
  if (!zombie && kit.byOutfit[outfit] && seed <= 4) return kit.byOutfit[outfit];
  return kit.crowd[Math.abs(seed | 0) % kit.crowd.length];
}

// game bone key -> model bone name (GLTFLoader removes the dots: 'UpperArm.L' becomes 'UpperArmL')
const MAP = [
  ['Hips', 'Hips'], ['Spine', 'Abdomen'], ['Spine1', 'Torso'], ['Neck', 'Neck'], ['Head', 'Head'],
  ['LeftArm', 'UpperArmL'], ['LeftForeArm', 'LowerArmL'], ['LeftHand', 'HandL'],
  ['RightArm', 'UpperArmR'], ['RightForeArm', 'LowerArmR'], ['RightHand', 'HandR'],
  ['LeftUpLeg', 'UpperLegL'], ['LeftLeg', 'LowerLegL'], ['LeftFoot', 'FootL'],
  ['RightUpLeg', 'UpperLegR'], ['RightLeg', 'LowerLegR'], ['RightFoot', 'FootR']
];
// Mixamo rigs ('mixamorigHips', ...) and Ready Player Me rigs ('Hips', ...) share bone names, only the prefix differs
const STD = (pre) => ['Hips', 'Spine', 'Spine1', 'Neck', 'Head', 'LeftArm', 'LeftForeArm', 'LeftHand', 'RightArm', 'RightForeArm', 'RightHand',
  'LeftUpLeg', 'LeftLeg', 'LeftFoot', 'RightUpLeg', 'RightLeg', 'RightFoot'].map((k) => [k, pre + k]);
const ARM_CHAIN = new Set(['LeftArm', 'LeftForeArm', 'LeftHand', 'RightArm', 'RightForeArm', 'RightHand']);
const DOWN = new THREE.Vector3(0, -1, 0);
const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _v = new THREE.Vector3();

/**
 * @param group  the game's skeleton group (bones already built); the model is added to it
 * @param B      the game's bones by key
 * @returns the pieces buildHumanoid has to hand back (materials, tint, shadow switch)
 */
export function attachModelSkin(group, B, { outfit, zombie, seed, female, skinTone, role }) {
  const key = pickModel({ outfit, zombie, seed, role });
  const src = modelKit.scenes[key];
  const root = cloneSkinned(src);
  root.name = 'ModelSkin_' + key;
  if (FLIP.has(key)) root.rotation.y = Math.PI;
  group.add(root);                                   // added LAST: the game's bones update before the model follows them
  root.updateMatrixWorld(true);

  // size: the game's people are 1.80 m (women 1.70 m); a hat does not count as height
  const boxOf = () => { const b = new THREE.Box3(), t = new THREE.Box3(); root.traverse((o) => { if (o.isMesh && !/headwear/i.test(o.name)) { t.setFromObject(o); b.union(t); } }); return b; };
  const bb = boxOf();
  root.scale.multiplyScalar((female ? 1.7 : 1.8) / (bb.max.y - bb.min.y));
  root.updateMatrixWorld(true);
  const bb2 = boxOf();
  root.position.y -= bb2.min.y;
  root.updateMatrixWorld(true);

  const bones = {}; const order = [];
  root.traverse((o) => { if (o.isBone) { bones[o.name] = o; order.push(o); } });
  const pre = bones.mixamorigHips ? 'mixamorig' : (bones.Hips && bones.LeftUpLeg && !bones.UpperLegL ? '' : null);
  const MAPX = pre === null ? MAP : STD(pre);
  const missing = MAPX.filter(([, m]) => !bones[m]).map(([, m]) => m);
  if (missing.length) { console.warn('[ModelSkin] bones not found:', missing.join(',')); }

  // rest data in the group frame (so the yaw of the group at set-up time does not matter)
  group.updateMatrixWorld(true);
  const groupQ = new THREE.Quaternion(); group.matrixWorld.decompose(_p, groupQ, _s);
  const groupQinv = groupQ.clone().invert();
  const worldQ = (o, out) => { o.matrixWorld.decompose(_p, out, _s); return out.premultiply(groupQinv); };

  const info = new Map();                            // model bone -> { rest local, rest world(rel) }
  for (const b of order) {
    const w = new THREE.Quaternion(); worldQ(b, w);
    const e = { restLocal: b.quaternion.clone(), restWorld: w, parentRest: null };
    // a top bone hangs under a plain node ('Armature', 'Root'...) that may be rotated (Mixamo files are often Z-up): remember it
    if (!(b.parent && b.parent.isBone)) e.parentRest = b.parent ? worldQ(b.parent, new THREE.Quaternion()) : new THREE.Quaternion();
    info.set(b, e);
  }

  const pairs = [];
  for (const [gk, mn] of MAPX) {
    const mb = bones[mn]; if (!mb || !B[gk]) continue;
    // align: bend the T-pose arm so it hangs down like the game's rest pose
    let A = new THREE.Quaternion();
    if (ARM_CHAIN.has(gk)) {
      const child = mb.children.find((c) => c.isBone);
      const cp = new THREE.Vector3(); const bp = new THREE.Vector3();
      mb.getWorldPosition(bp);
      if (gk.endsWith('Hand') && mb.parent && mb.parent.isBone) mb.parent.getWorldPosition(cp), _v.copy(bp).sub(cp);   // hand: continue the forearm line (the first child is a thumb)
      else { (child || mb).getWorldPosition(cp); _v.copy(cp).sub(bp); }
      _v.applyQuaternion(groupQinv).normalize();
      if (_v.lengthSq() > 0.5) A.setFromUnitVectors(_v, DOWN);
    }
    pairs.push({ gk, game: B[gk], mb, parent: mb.parent, A, restWorld: info.get(mb).restWorld, restLocal: info.get(mb).restLocal });
  }
  // The model's bones carry the same names as the game's own bones ('Hips', 'Spine', ...). The animation mixer finds its targets BY NAME,
  // so without this rename the clips drove the model's copies instead of the game's skeleton: the game's spine and legs were never reset,
  // the weapon pose and foot IK piled up every frame and the hero curled forward like a ball (measured: spine 92 deg running, 159 deg sprinting).
  for (const b of order) b.name = 'ms_' + b.name;
  const hips = bones[MAPX[0][1]]; const hipsRestPos = hips ? hips.position.clone() : null;
  const hipsParentScale = hips ? (hips.parent.matrixWorld.decompose(_p, _q, _s), _s.x) : 1;
  const gameHipsRest = B.Hips ? B.Hips.position.clone() : new THREE.Vector3(0, 0.96, 0);

  // current world rotation (group frame) of every model bone for this frame
  const cur = new Map();
  const gq = {};                                     // game bone rotation in the group frame, built from the local rotations
  const chain = [['Hips', null], ['Spine', 'Hips'], ['Spine1', 'Spine'], ['Neck', 'Spine1'], ['Head', 'Neck'],
    ['LeftArm', 'Spine1'], ['LeftForeArm', 'LeftArm'], ['LeftHand', 'LeftForeArm'],
    ['RightArm', 'Spine1'], ['RightForeArm', 'RightArm'], ['RightHand', 'RightForeArm'],
    ['LeftUpLeg', 'Hips'], ['LeftLeg', 'LeftUpLeg'], ['LeftFoot', 'LeftLeg'],
    ['RightUpLeg', 'Hips'], ['RightLeg', 'RightUpLeg'], ['RightFoot', 'RightLeg']];
  for (const [k] of chain) gq[k] = new THREE.Quaternion();
  const mapped = new Map(pairs.map((p) => [p.mb, p]));
  const _w = new THREE.Quaternion();

  const sync = () => {
    for (const [k, par] of chain) { if (!B[k]) continue; gq[k].copy(B[k].quaternion); if (par) gq[k].premultiply(gq[par]); }
    for (const b of order) {
      const pr = mapped.get(b);
      const parentCur = (b.parent && cur.get(b.parent)) || info.get(b).parentRest;
      if (pr) {
        _w.copy(gq[pr.gk]).multiply(pr.A).multiply(pr.restWorld);          // game delta * pose alignment * model rest
        if (parentCur) { b.quaternion.copy(parentCur).invert().multiply(_w); } else { b.quaternion.copy(_w); }
        cur.set(b, (cur.get(b) || new THREE.Quaternion()).copy(_w));
      } else {
        const info1 = info.get(b);
        const c = cur.get(b) || new THREE.Quaternion(); cur.set(b, c);
        if (parentCur) c.copy(parentCur).multiply(info1.restLocal); else c.copy(info1.restWorld);
        b.quaternion.copy(info1.restLocal);
      }
    }
    if (hips && B.Hips) {                                // pelvis bob / crouch: move by the same distance as the game's hips
      _v.copy(B.Hips.position).sub(gameHipsRest);
      const pc = cur.get(hips.parent) || info.get(hips).parentRest;
      if (pc) _v.applyQuaternion(_q.copy(pc).invert());
      hips.position.copy(hipsRestPos).addScaledVector(_v, 1 / (hipsParentScale || 1));
    }
  };
  const orig = root.updateMatrixWorld.bind(root);
  root.updateMatrixWorld = (force) => { sync(); orig(force); };

  // materials: skin and clothes get their own copy so each person can be tinted (infection) without touching the others
  const skinMats = [], clothMats = []; const seen = new Map();
  const tone = new THREE.Color(skinTone ?? 0xd9a17c);
  const hero = !zombie && seed <= 4;
  const tint = new THREE.Color(hero ? 0xffffff : CLOTH_TINTS[Math.abs(seed | 0) % CLOTH_TINTS.length]);
  const toneK = THREE.MathUtils.clamp(0.35 + 0.9 * (0.2126 * tone.r + 0.7152 * tone.g + 0.0722 * tone.b) / 0.62, 0.6, 1.1);
  root.traverse((o) => {
    if (o.isMesh && /beard/i.test(o.name) && !hero && seed % 3 === 0) o.visible = false;
    if (!o.isMesh) return;
    o.frustumCulled = false; o.castShadow = true; o.receiveShadow = true;
    const arr = Array.isArray(o.material) ? o.material : [o.material];
    const out = arr.map((m) => {
      if (seen.has(m)) return seen.get(m);
      const c = m.clone(); c.roughness = Math.max(0.55, Math.min(0.9, m.roughness)); c.metalness = Math.min(0.15, m.metalness);
      const isSkin = /skin|wolf3d_body|(^|_)body|bodymat/i.test(m.name);
      if (isSkin) { if (!hero && /skin|wolf3d_body/i.test(m.name)) c.color.multiplyScalar(toneK); c.userData.base = c.color.clone(); skinMats.push(c); }
      else if (!/eye|visor|glass|teeth/i.test(m.name)) { if (!hero) c.color.multiply(tint); c.userData.base = c.color.clone(); clothMats.push(c); }
      seen.set(m, c); return c;
    });
    o.material = Array.isArray(o.material) ? out : out[0];
  });
  void tone;
  const jaw = new THREE.Object3D();                    // the old rig animated a jaw; the model has none yet, keep the calls harmless
  group.add(jaw);

  const sick = new THREE.Color(0x8fa17c), dead = new THREE.Color(0x4a4a44);
  const setInfection = function (t) {
    t = THREE.MathUtils.clamp(t, 0, 1); this.infection = t;
    for (const m of skinMats) { m.color.copy(m.userData.base).lerp(sick, t * 0.85); m.roughness = 0.6 + 0.2 * t; }
    for (const m of clothMats) { m.color.copy(m.userData.base).lerp(dead, t * 0.35).multiplyScalar(1 - 0.25 * t); }
  };
  const setShadow = (on) => { root.traverse((o) => { if (o.isMesh) o.castShadow = on; }); };
  return { root, key, jaw, setInfection, setShadow, skinMats, clothMats, triangles: (() => { let n = 0; root.traverse((o) => { if (o.isMesh && o.geometry.index) n += o.geometry.index.count / 3; }); return n; })() };
}


// ---------------------------------------------------------------------------------------------------------------------------------
// REAL LOCOMOTION. The game's own walk/run clips are procedural: the hero ran as a deep squat with a low pelvis and that is what
// the owner kept seeing as "the body reacts abnormally on every movement". The Mixamo soldier file carries real Idle / Walk / Run
// motion-captured clips. They cannot be played on the game skeleton directly (Mixamo bones have their own rest rotations and the
// game's rest pose has the arms down), so they are BAKED once: the clip is played on a hidden copy of the soldier, the world rotation
// of every mapped bone is read every 1/30 s, converted to the game's frame with the same pose alignment the skin layer uses
// (G = (W * restW^-1) * A^-1, the exact inverse of sync() above) and written out as ordinary local-rotation tracks of the game bones.
// Weapon / aim / foot IK keep working on top of them because they only ever see the game skeleton.
const GAME_CHAIN = [['Hips', null], ['Spine', 'Hips'], ['Spine1', 'Spine'], ['Neck', 'Spine1'], ['Head', 'Neck'],
  ['LeftArm', 'Spine1'], ['LeftForeArm', 'LeftArm'], ['LeftHand', 'LeftForeArm'],
  ['RightArm', 'Spine1'], ['RightForeArm', 'RightArm'], ['RightHand', 'RightForeArm'],
  ['LeftUpLeg', 'Hips'], ['LeftLeg', 'LeftUpLeg'], ['LeftFoot', 'LeftLeg'],
  ['RightUpLeg', 'Hips'], ['RightLeg', 'RightUpLeg'], ['RightFoot', 'RightLeg']];
const CLIP_SOURCE = { idle: /^idle$/i, walk: /^walk$/i, run: /^run$/i };
const bakedCache = new Map();

function bakeLocomotion(gameHipsY) {
  const key = 'vanguard';
  const src = modelKit.scenes[key]; const anims = modelKit.anims[key] || [];
  if (!src || !anims.length) return null;
  const root = cloneSkinned(src);
  if (FLIP.has(key)) root.rotation.y = Math.PI;
  const holder = new THREE.Group(); holder.add(root); holder.updateMatrixWorld(true);
  const bones = {}; root.traverse((o) => { if (o.isBone) bones[o.name] = o; });
  const MAPX = STD('mixamorig');
  if (MAPX.some(([, m]) => !bones[m])) return null;

  // rest data: world rotation of every mapped bone and the arm alignment, exactly as attachModelSkin computes them
  const pairs = MAPX.map(([gk, mn]) => {
    const mb = bones[mn]; mb.matrixWorld.decompose(_p, _q, _s);
    const restWorld = _q.clone();
    const A = new THREE.Quaternion();
    if (ARM_CHAIN.has(gk)) {
      const child = mb.children.find((c) => c.isBone);
      const cp = new THREE.Vector3(); const bp = new THREE.Vector3();
      mb.getWorldPosition(bp);
      if (gk.endsWith('Hand') && mb.parent && mb.parent.isBone) { mb.parent.getWorldPosition(cp); _v.copy(bp).sub(cp); }
      else { (child || mb).getWorldPosition(cp); _v.copy(cp).sub(bp); }
      _v.normalize();
      if (_v.lengthSq() > 0.5) A.setFromUnitVectors(_v, DOWN);
    }
    return { gk, mb, restWorld, A, Ainv: A.clone().invert(), restInv: restWorld.clone().invert() };
  });
  const byKey = Object.fromEntries(pairs.map((p) => [p.gk, p]));
  const hips = byKey.Hips.mb;
  // metres per model unit: the model's pelvis (rest) sits gameHipsY above its lowest bone
  let floorY = Infinity; root.traverse((o) => { if (o.isBone) { o.getWorldPosition(_p); floorY = Math.min(floorY, _p.y); } });
  hips.getWorldPosition(_p);
  const restHipsH = Math.max(1e-6, _p.y - floorY);
  const mPerUnit = gameHipsY / restHipsH;

  const mixer = new THREE.AnimationMixer(root);
  const G = {}; for (const [k] of GAME_CHAIN) G[k] = new THREE.Quaternion();
  const out = { clips: {}, speeds: {} };
  const FPS = 30;
  for (const [state, rx] of Object.entries(CLIP_SOURCE)) {
    const clip = anims.find((c) => rx.test(c.name));
    if (!clip) continue;
    const n = Math.max(4, Math.round(clip.duration * FPS));
    const times = []; const rot = {}; const hipsPos = [];
    for (const [k] of GAME_CHAIN) rot[k] = [];
    const footZ = { l: [], r: [] }, footY = { l: [], r: [] };
    const action = mixer.clipAction(clip); action.reset().play();
    for (let i = 0; i <= n; i++) {
      const t = (i / n) * clip.duration; times.push(t);
      mixer.setTime(t);
      holder.updateMatrixWorld(true);
      for (const [k, par] of GAME_CHAIN) {
        const p = byKey[k]; p.mb.matrixWorld.decompose(_p, _q, _s);
        G[k].copy(_q).multiply(p.restInv).multiply(p.Ainv);
      }
      for (const [k, par] of GAME_CHAIN) {
        const l = par ? _q2.copy(G[par]).invert().multiply(G[k]) : _q2.copy(G[k]);
        const arr = rot[k]; const prev = arr.length ? arr.slice(-4) : null;
        if (prev && (prev[0] * l.x + prev[1] * l.y + prev[2] * l.z + prev[3] * l.w) < 0) { l.x = -l.x; l.y = -l.y; l.z = -l.z; l.w = -l.w; }
        arr.push(l.x, l.y, l.z, l.w);
      }
      // pelvis height from its WORLD position (the Mixamo hips bone has its own rotated axes: its local 'up' is not y)
      const hp = new THREE.Vector3(); hips.getWorldPosition(hp);
      hipsPos.push((hp.y - floorY) * mPerUnit);
      // feet, relative to the pelvis, in metres: used to find the ground speed the clip was captured at
      for (const [side, fk] of [['l', 'LeftFoot'], ['r', 'RightFoot']]) { byKey[fk].mb.getWorldPosition(_p); footZ[side].push((_p.z - hp.z) * mPerUnit); footY[side].push(_p.y * mPerUnit); }
    }
    action.stop();
    // the loop must close: if the file's last pose is (nearly) its first, make it exactly the first
    const first = (k) => rot[k].slice(0, 4), last = (k) => rot[k].slice(-4);
    let closes = true;
    for (const [k] of GAME_CHAIN) { const a = first(k), b = last(k); const d = Math.abs(a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3]); if (d < Math.cos(Math.PI / 30)) closes = false; }   // < 6 deg
    const dur = clip.duration;
    const tracks = [];
    const tt = Float32Array.from(times);
    for (const [k] of GAME_CHAIN) {
      const v = rot[k]; if (closes) for (let j = 0; j < 4; j++) v[v.length - 4 + j] = v[j];
      tracks.push(new THREE.QuaternionKeyframeTrack(`mixamorig${k}.quaternion`, tt, Float32Array.from(v)));
    }
    const hp3 = []; hipsPos.forEach((y, i) => { hp3.push(0, closes && i === n ? hipsPos[0] : y, 0); });
    tracks.push(new THREE.VectorKeyframeTrack('mixamorigHips.position', tt, Float32Array.from(hp3)));
    out.clips[state] = new THREE.AnimationClip(state, dur, tracks);
    out.clips[state].userData = { closes };
    if (state !== 'idle') {
      // stance foot (lowest part of its cycle) travels backwards under the pelvis at the speed the character was moving
      let sum = 0, cnt = 0;
      for (const side of ['l', 'r']) {
        const y = footY[side], z = footZ[side]; const ymin = Math.min(...y);
        for (let i = 0; i < n; i++) { if (y[i] < ymin + 0.05 && y[i + 1] < ymin + 0.05) { sum += -(z[i + 1] - z[i]) / (dur / n); cnt++; } }
      }
      if (cnt > 3) out.speeds[state] = Math.abs(sum / cnt);
    }
  }
  return Object.keys(out.clips).length ? out : null;
}

/** Real Idle/Walk/Run (+ Sprint) as clips of the GAME skeleton, or null when the soldier file is not there. */
export function realLocomotionClips(B) {
  try {
    if (!modelKit.ready || modelKitName() !== 'real' || !B || !B.Hips) return null;
    const y = B.Hips.position.y; const k = y.toFixed(3);
    if (!bakedCache.has(k)) bakedCache.set(k, bakeLocomotion(y));
    const set = bakedCache.get(k); if (!set) return null;
    const clips = {};
    for (const [s, c] of Object.entries(set.clips)) clips[s] = c.clone();
    if (clips.run) { clips.sprint = clips.run.clone(); clips.sprint.name = 'sprint'; }
    const speeds = { ...set.speeds }; if (speeds.run) speeds.sprint = speeds.run;
    return { clips, speeds };
  } catch (e) { console.warn('[ModelSkin] real locomotion clips failed, using the built-in motion:', e && e.message); return null; }
}
