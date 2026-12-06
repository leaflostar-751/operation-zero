// Rain on painted / plain surfaces: darker and glossier, reversible. Remembers each material's dry values the first time it sees it.
// Used for vehicles. (Characters are left out on purpose: the infection tint writes material.color at runtime and would be overwritten.)
const dry = new WeakMap();
export function applyWetness(root, wet, k = { dark: 0.10, rough: 0.35, env: 0.8 }) {
  root.traverse((o) => {
    if (!o.isMesh || !o.material) return;
    for (const m of [].concat(o.material)) {
      if (!m || !m.color || m.isMeshBasicMaterial || m.userData.noWet) continue;
      let d = dry.get(m);
      if (!d) { d = { c: m.color.clone(), r: m.roughness, e: m.envMapIntensity ?? 1 }; dry.set(m, d); }
      m.color.copy(d.c).multiplyScalar(1 - k.dark * wet);
      if (d.r !== undefined) m.roughness = d.r * (1 - k.rough * wet);
      m.envMapIntensity = d.e * (1 + k.env * wet);
    }
  });
}
