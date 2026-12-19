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

// ---- people in the rain (GOKU weather_audit: "wet:people 0 of 41 materials change" was the last FAIL) -----------------------------------
// Clothes and hair darken a little and get glossier; skin only gets a stronger reflection. Skin colour / roughness are NOT touched on purpose:
// Humanoid.setInfection() writes them (lesson L14), so a second writer would fight it. Dry values are remembered per material (shared materials are fine: the
// result is always computed from the dry values, so applying it twice changes nothing).
const dryPeople = new WeakMap();
const SKINISH = /skin|eye|iris|lip|teeth|tongue|vein|wound|bone|blood/i;
export function applyPeopleWetness(root, wet) {
  if (!root) return;
  root.traverse((o) => {
    if (!o.isMesh || !o.material) return;
    for (const m of [].concat(o.material)) {
      if (!m || !m.color || m.isMeshBasicMaterial || m.userData.noWet) continue;
      let d = dryPeople.get(m);
      if (!d) { d = { c: m.color.clone(), r: m.roughness, e: m.envMapIntensity ?? 1 }; dryPeople.set(m, d); }
      if (SKINISH.test(m.name || '')) { m.envMapIntensity = d.e * (1 + 0.7 * wet); continue; }
      m.color.copy(d.c).multiplyScalar(1 - 0.16 * wet);
      if (d.r !== undefined) m.roughness = d.r * (1 - 0.3 * wet);
      m.envMapIntensity = d.e * (1 + 0.6 * wet);
    }
  });
}
