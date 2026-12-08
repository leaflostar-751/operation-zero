// ModelSkin: shows a real skinned human model (GLB) on top of the game's own skeleton.
//
// The game already has a full human skeleton (Mixamo names, 17 bones) that every system drives: walking, running,
// aiming, IK feet, weapons, infection, ragdoll. Instead of rewriting all of that for a new model, the model FOLLOWS that
// skeleton: every frame the rotation of each game bone is copied onto the matching bone of the model in WORLD space
// (so it does not matter that the two rigs have different bone axes), after first bending the model's T-pose arms down so
// both rigs start from the same standing pose. The same layer takes a Mixamo model later: only the name table changes.
//
// Off by default. Switch on with ?chars=cc0 until the owner approves it.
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

export const modelKit = { ready: false, scenes: {} };

export function modelSkinWanted() {
  try { return new URLSearchParams(location.search).get('chars') === 'cc0'; } catch (_) { return false; }
}

export async function loadModelKit(gltfLoader) {
  if (modelKit.ready || !modelSkinWanted()) return modelKit.ready;
  try {
    const names = Object.keys(FILES);
    const gl = await Promise.all(names.map((n) => gltfLoader.loadAsync(assetUrl(FILES[n]))));
    names.forEach((n, i) => { modelKit.scenes[n] = gl[i].scene; });
    modelKit.ready = true;
  } catch (e) {
    console.warn('[ModelSkin] could not load the character models, using the built-in people:', e && e.message);
  }
  return modelKit.ready;
}

export const modelSkinReady = () => modelKit.ready && modelSkinWanted();

export function pickModel({ outfit, zombie, seed }) {
  if (!zombie && BY_OUTFIT[outfit] && seed <= 4) return BY_OUTFIT[outfit];
  return CROWD[Math.abs(seed | 0) % CROWD.length];
}

// game bone key -> model bone name (GLTFLoader removes the dots: 'UpperArm.L' becomes 'UpperArmL')
const MAP = [
  ['Hips', 'Hips'], ['Spine', 'Abdomen'], ['Spine1', 'Torso'], ['Neck', 'Neck'], ['Head', 'Head'],
  ['LeftArm', 'UpperArmL'], ['LeftForeArm', 'LowerArmL'], ['LeftHand', 'HandL'],
  ['RightArm', 'UpperArmR'], ['RightForeArm', 'LowerArmR'], ['RightHand', 'HandR'],
  ['LeftUpLeg', 'UpperLegL'], ['LeftLeg', 'LowerLegL'], ['LeftFoot', 'FootL'],
  ['RightUpLeg', 'UpperLegR'], ['RightLeg', 'LowerLegR'], ['RightFoot', 'FootR']
];
const ARM_CHAIN = new Set(['LeftArm', 'LeftForeArm', 'LeftHand', 'RightArm', 'RightForeArm', 'RightHand']);
const DOWN = new THREE.Vector3(0, -1, 0);
const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _v = new THREE.Vector3();

/**
 * @param group  the game's skeleton group (bones already built); the model is added to it
 * @param B      the game's bones by key
 * @returns the pieces buildHumanoid has to hand back (materials, tint, shadow switch)
 */
export function attachModelSkin(group, B, { outfit, zombie, seed, female, skinTone }) {
  const key = pickModel({ outfit, zombie, seed });
  const src = modelKit.scenes[key];
  const root = cloneSkinned(src);
  root.name = 'ModelSkin_' + key;
  group.add(root);                                   // added LAST: the game's bones update before the model follows them
  root.updateMatrixWorld(true);

  // size: the game's people are 1.80 m (women 1.70 m)
  const bb = new THREE.Box3().setFromObject(root);
  root.scale.multiplyScalar((female ? 1.7 : 1.8) / (bb.max.y - bb.min.y));
  root.updateMatrixWorld(true);
  const bb2 = new THREE.Box3().setFromObject(root);
  root.position.y -= bb2.min.y;
  root.updateMatrixWorld(true);

  const bones = {}; const order = [];
  root.traverse((o) => { if (o.isBone) { bones[o.name] = o; order.push(o); } });
  const missing = MAP.filter(([, m]) => !bones[m]).map(([, m]) => m);
  if (missing.length) { console.warn('[ModelSkin] bones not found:', missing.join(',')); }

  // rest data in the group frame (so the yaw of the group at set-up time does not matter)
  group.updateMatrixWorld(true);
  const groupQ = new THREE.Quaternion(); group.matrixWorld.decompose(_p, groupQ, _s);
  const groupQinv = groupQ.clone().invert();
  const worldQ = (o, out) => { o.matrixWorld.decompose(_p, out, _s); return out.premultiply(groupQinv); };

  const info = new Map();                            // model bone -> { rest local, rest world(rel) }
  for (const b of order) { const w = new THREE.Quaternion(); worldQ(b, w); info.set(b, { restLocal: b.quaternion.clone(), restWorld: w }); }

  const pairs = [];
  for (const [gk, mn] of MAP) {
    const mb = bones[mn]; if (!mb || !B[gk]) continue;
    // align: bend the T-pose arm so it hangs down like the game's rest pose
    let A = new THREE.Quaternion();
    if (ARM_CHAIN.has(gk)) {
      const child = mb.children.find((c) => c.isBone);
      const cp = new THREE.Vector3(); const bp = new THREE.Vector3();
      mb.getWorldPosition(bp); (child || mb).getWorldPosition(cp);
      _v.copy(cp).sub(bp).applyQuaternion(groupQinv).normalize();
      if (_v.lengthSq() > 0.5) A.setFromUnitVectors(_v, DOWN);
    }
    pairs.push({ gk, game: B[gk], mb, parent: mb.parent, A, restWorld: info.get(mb).restWorld, restLocal: info.get(mb).restLocal });
  }
  const hips = bones.Hips; const hipsRestPos = hips ? hips.position.clone() : null;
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
      const parentCur = b.parent && cur.get(b.parent);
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
      const pc = cur.get(hips.parent);
      if (pc) _v.applyQuaternion(_q.copy(pc).invert());
      hips.position.copy(hipsRestPos).addScaledVector(_v, 1 / (hipsParentScale || 1));
    }
  };
  const orig = root.updateMatrixWorld.bind(root);
  root.updateMatrixWorld = (force) => { sync(); orig(force); };

  // materials: skin and clothes get their own copy so each person can be tinted (infection) without touching the others
  const skinMats = [], clothMats = []; const seen = new Map();
  const tone = new THREE.Color(skinTone ?? 0xd9a17c);
  root.traverse((o) => {
    if (!o.isMesh) return;
    o.frustumCulled = false; o.castShadow = true; o.receiveShadow = true;
    const arr = Array.isArray(o.material) ? o.material : [o.material];
    const out = arr.map((m) => {
      if (seen.has(m)) return seen.get(m);
      const c = m.clone(); c.roughness = Math.max(0.55, Math.min(0.9, m.roughness)); c.metalness = Math.min(0.15, m.metalness);
      const isSkin = /^skin/i.test(m.name);
      if (isSkin) { c.userData.base = c.color.clone(); skinMats.push(c); } else if (!/eye|visor|glass/i.test(m.name)) { c.userData.base = c.color.clone(); clothMats.push(c); }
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
