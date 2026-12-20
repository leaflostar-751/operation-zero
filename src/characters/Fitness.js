// FITNESS: slow body building. Every clean rep adds work to the muscle groups it trains; the muscles grow a little, never more than a cap.
// Saved in the browser (key per person). 600 weighted reps = ~63% of the maximum growth, so it takes real, regular training.
// Shown on the model by scaling its bones (the game skeleton drives the pose, the model's scale is its own).
import * as THREE from 'three';

export const GROUPS = ['chest', 'arms', 'shoulders', 'back', 'legs', 'core'];
const CAP = { chest: 0.26, arms: 0.30, shoulders: 0.22, back: 0.20, legs: 0.24, core: 0.12 };   // maximum extra width (fraction)
const MAX_OUT = 0.05;   // the surface never moves more than 5 cm out, whatever the numbers say
const K = 600;                                                                                      // weighted reps for 63% of the cap
const KEY = 'oz_fitness_v1_';

export class Fitness {
  constructor(owner = 'hero') {
    this.owner = owner; this.xp = Object.fromEntries(GROUPS.map((g) => [g, 0])); this.reps = {}; this.total = 0; this.dirty = false; this.t = 0;
    try { const d = JSON.parse(localStorage.getItem(KEY + owner) || 'null'); if (d) { Object.assign(this.xp, d.xp || {}); this.reps = d.reps || {}; this.total = d.total || 0; } } catch (_) { /* storage may be blocked */ }
  }
  /** one finished rep of an exercise (work = how much of the rep goes to each group) */
  addRep(kind, work) { this.reps[kind] = (this.reps[kind] || 0) + 1; this.total++; for (const g of GROUPS) this.xp[g] += (work[g] || 0); this.dirty = true; }
  /** 0..1: how far this group is toward its cap */
  level(g) { return 1 - Math.exp(-(this.xp[g] || 0) / K); }
  /** extra width of the group as a fraction (0 .. CAP) */
  gain(g) { return CAP[g] * this.level(g); }
  save() { if (!this.dirty) return; this.dirty = false; try { localStorage.setItem(KEY + this.owner, JSON.stringify({ xp: this.xp, reps: this.reps, total: this.total })); } catch (_) { /* ignore */ } }
  reset() { for (const g of GROUPS) this.xp[g] = 0; this.reps = {}; this.total = 0; this.dirty = true; this.save(); }
  summary() {
    const lv = GROUPS.map((g) => `${g} ${Math.round(this.level(g) * 100)}%`).join(', ');
    return { total: this.total, reps: { ...this.reps }, levels: lv, grown: GROUPS.map((g) => `${g} +${(this.gain(g) * 100).toFixed(1)}%`).join(', ') };
  }

  /**
   * Show the muscles on the model: the skin and cloth materials push every vertex a little way out along its normal, weighted by the bones
   * it follows (arms, chest, legs ...). No bone is scaled, so hands, feet and the head keep their size and nothing shears when a limb bends.
   * `model` = the object attachModelSkin returned ({ root, skinMats, clothMats }). Returns false on the procedural body (no model).
   */
  applyTo(model) {
    if (!model || !model.root) return false;
    if (!this._patched) this._patch(model);
    const M = new THREE.Matrix4(), sc = new THREE.Vector3();
    for (const e of this._entries) {
      const arr = e.mat.userData.muscle; if (!arr) continue; const mesh = e.mesh, sk = mesh.skeleton;
      mesh.updateWorldMatrix(true, true);
      for (let i = 0; i < arr.length; i++) arr[i] = 0;
      sk.bones.forEach((b, i) => {
        if (i >= arr.length) return;
        const want = Math.min(MAX_OUT, this.amountFor(b.name)); if (want <= 0) return;
        // metres of the world per ONE unit of the vertex data of this mesh, for this bone. Models differ (one is in metres, one in centimetres, the
        // skeleton can carry the scale ...), so it is read from the real skinning matrices: world = meshWorld * bindInverse * boneWorld * boneInverse * bind
        M.copy(mesh.matrixWorld).multiply(mesh.bindMatrixInverse).multiply(b.matrixWorld).multiply(sk.boneInverses[i]).multiply(mesh.bindMatrix);
        sc.setFromMatrixScale(M); const k = Math.max(1e-6, (sc.x + sc.y + sc.z) / 3);
        arr[i] = want / k; e.k = k;
      });
    }
    return true;
  }
  /** how far (metres) the surface around this bone moves out at the current training level */
  amountFor(name) {
    const n = name.replace(/^ms_/, '').replace(/^mixamorig/, '');
    if (/^(Spine1|Spine2|Chest|Torso)$/.test(n)) return this.gain('chest') * 0.11 + this.gain('back') * 0.05;
    if (/^(Spine|Abdomen)$/.test(n)) return this.gain('core') * 0.12;
    if (/Shoulder|Clavicle/.test(n)) return this.gain('shoulders') * 0.09;
    if (/UpperArm|^(Left|Right)Arm$/.test(n)) return this.gain('arms') * 0.085 + this.gain('shoulders') * 0.04;
    if (/ForeArm|LowerArm/.test(n)) return this.gain('arms') * 0.06;
    if (/UpLeg|UpperLeg/.test(n)) return this.gain('legs') * 0.14;
    if (/^(Left|Right)Leg$|LowerLeg/.test(n)) return this.gain('legs') * 0.08;
    return 0;
  }
  _patch(model) {
    this._patched = true; this._entries = []; const mats = new Set([...(model.skinMats || []), ...(model.clothMats || [])]); const ws = new THREE.Vector3();
    model.root.updateMatrixWorld(true);
    model.root.traverse((o) => {
      if (!o.isSkinnedMesh || !o.skeleton) return;
      const arr = Array.isArray(o.material) ? o.material : [o.material]; o.getWorldScale(ws);
      for (const m of arr) {
        if (!mats.has(m) || m.userData.muscle) continue;
        const muscle = new Float32Array(96); m.userData.muscle = muscle;
        const prev = m.onBeforeCompile, prevKey = m.customProgramCacheKey;
        m.onBeforeCompile = (sh, r) => {
          prev && prev.call(m, sh, r);
          sh.uniforms.uMuscle = { value: muscle };
          sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uMuscle[96];')
            .replace('#include <begin_vertex>', '#include <begin_vertex>\n#ifdef USE_SKINNING\n float mInf = uMuscle[int(skinIndex.x)] * skinWeight.x + uMuscle[int(skinIndex.y)] * skinWeight.y + uMuscle[int(skinIndex.z)] * skinWeight.z + uMuscle[int(skinIndex.w)] * skinWeight.w;\n transformed += normalize(normal) * mInf;\n#endif');
        };
        m.customProgramCacheKey = () => (prevKey ? prevKey.call(m) : '') + '|muscle1';
        m.needsUpdate = true;
        this._entries.push({ mesh: o, mat: m, k: 1 });
      }
    });
  }
}
