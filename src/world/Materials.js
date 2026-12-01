import * as THREE from 'three';

/**
 * Material library: tileable PBR texture sets made by tools/oz-materials/gen_materials.py
 *   <name>_a.jpg albedo (sRGB) | <name>_n.jpg normal (OpenGL) | <name>_orm.jpg  R=AO G=roughness B=metalness
 * materials.json holds the real-world size (metres) one texture tile covers, so roads / walls can compute UVs in metres.
 *   const lib = await loadMaterialLibrary('/tex/');  const m = lib.get('asphalt_worn');  m.userData.tileM  // metres per tile
 *   lib.get('plaster', { tint: 0xd8b88a })   // neutral textures can be tinted per house
 */
export async function loadMaterialLibrary(base = './tex/', opts = {}) {
  const manifest = await (await fetch(base + 'materials.json')).json();
  const loader = new THREE.TextureLoader(), cache = new Map(), aniso = opts.anisotropy ?? 4;
  const tex = (url, srgb) => new Promise((res, rej) => loader.load(url, (t) => {
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = aniso; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; res(t);
  }, undefined, rej));
  const sets = {};
  await Promise.all(Object.keys(manifest.materials).map(async (name) => {
    const [a, n, orm] = await Promise.all([tex(`${base}${name}_a.jpg`, true), tex(`${base}${name}_n.jpg`, false), tex(`${base}${name}_orm.jpg`, false)]);
    sets[name] = { a, n, orm };
  }));
  return {
    names: Object.keys(manifest.materials), manifest: manifest.materials,
    get(name, o = {}) {
      const key = name + '|' + (o.tint ?? '') + '|' + (o.normalScale ?? 1);
      if (cache.has(key)) return cache.get(key);
      const s = sets[name], info = manifest.materials[name];
      if (!s) throw new Error('unknown material ' + name);
      const m = new THREE.MeshStandardMaterial({ map: s.a, normalMap: s.n, aoMap: s.orm, roughnessMap: s.orm, metalnessMap: s.orm, roughness: 1, metalness: info.metal ? 1 : 0 });
      m.normalScale.set(o.normalScale ?? 1, o.normalScale ?? 1);
      if (o.tint !== undefined) m.color.set(o.tint);
      m.userData.tileM = info.tile; m.userData.name = name; cache.set(key, m); return m;
    },
  };
}
