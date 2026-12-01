import * as THREE from 'three';
import { loadMaterialLibrary } from './Materials.js';
import { buildHouse, WALL_PAL } from './HouseKit.js';
import { makeSpeciesGeos, SPECIES_META } from './TreeSpecies.js';
import { assetUrl } from '../utils/assetUrl.js';

/**
 * Redwater City v2: the generated map (map_plan/v2) streamed in 250 m tiles. Enabled with ?map=v2 (the default game is unchanged).
 * Same outside surface as City.js (roads, canal, minor, roadClearance, blockersNear, hitsBuilding, chunks, update, prime) so the
 * minimap, vehicles, GOKU and the zombie system work unchanged.
 *   ground      one big plane, two tiling PBR textures (dirt / grass) mixed by world-space noise
 *   roads       baked per tile by map_plan/v2/road_mesh.py (real cross-sections + PBR materials), one mesh per material
 *   houses      per 62.5 m cell, merged, 3 levels: 0 = HouseKit full detail (<~50 m), 1 = windows+bands (<~200 m), 2 = box (<~460 m)
 *   trees       per-species InstancedMesh pool, near = full species geometry, far = light geometry
 */
const TILE = 250, CELLS = 4, CELL = TILE / CELLS;
const FLOOR_H = 3.3;
// view-distance table per quality tier (metres): house LOD0/LOD1/LOD2 reach (from the cell edge), tree near/far reach, road mesh reach, tile load/drop radius
const REACH = {
  LOW:    { l0: 22, l1: 85,  l2: 210, treeHi: 18, treeLo: 85,  road: 230, load: 330, drop: 520 },
  MEDIUM: { l0: 32, l1: 140, l2: 330, treeHi: 30, treeLo: 125, road: 330, load: 430, drop: 640 },
  HIGH:   { l0: 46, l1: 190, l2: 460, treeHi: 48, treeLo: 170, road: 430, load: 520, drop: 760 },
  ULTRA:  { l0: 70, l1: 280, l2: 650, treeHi: 70, treeLo: 240, road: 600, load: 720, drop: 980 },
};
const ROOF = [0x9b9588, 0x8b8272, 0xa39d90, 0x7f7a70, 0x9a8a70, 0x8a6f58];
const GLASS = 0x26343f;

const hashI = (n) => { n = (n ^ 61) ^ (n >>> 16); n = (n + (n << 3)) | 0; n ^= n >>> 4; n = Math.imul(n, 0x27d4eb2d); n ^= n >>> 15; return (n >>> 0) / 4294967296; };
const key = (ix, iz) => ix + '_' + iz;

function nearestOnPolyline(pts, x, z) {
  let best = 1e9, bx = 0, bz = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const ax = pts[i][0], az = pts[i][1], dx = pts[i + 1][0] - ax, dz = pts[i + 1][1] - az, l2 = dx * dx + dz * dz || 1;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2)), px = ax + dx * t, pz = az + dz * t, d = Math.hypot(x - px, z - pz);
    if (d < best) { best = d; bx = px; bz = pz; }
  }
  return { d: best, x: bx, z: bz };
}

/** vertex-coloured box/quad writers with a Y rotation applied: output goes straight into world arrays */
class Out {
  constructor() { this.P = []; this.N = []; this.C = []; }
  tri(a, b, c, n, col) { for (const v of [a, b, c]) { this.P.push(v[0], v[1], v[2]); this.N.push(n[0], n[1], n[2]); this.C.push(col[0], col[1], col[2]); } }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.P), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(this.N), 3));
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(this.C), 3));
    g.computeBoundingSphere(); return g;
  }
}
const rgb = (hex, k = 1) => [((hex >> 16) & 255) / 255 * k, ((hex >> 8) & 255) / 255 * k, (hex & 255) / 255 * k];
const lin = (c) => c.map((v) => Math.pow(v, 2.2));   // HouseKit colours go through THREE.Color (linear); mimic for the simple LODs

function makeLocal(out, x0, y0, z0, rot) {
  const c = Math.cos(rot), s = Math.sin(rot);
  const W = (lx, ly, lz) => [x0 + lx * c + lz * s, y0 + ly, z0 - lx * s + lz * c];
  const Nn = (nx, ny, nz) => [nx * c + nz * s, ny, -nx * s + nz * c];
  const quad = (a, b, cc, d, n, col) => { const N = Nn(...n); out.tri(W(...a), W(...b), W(...cc), N, col); out.tri(W(...a), W(...cc), W(...d), N, col); };
  const box = (ax, ay, az, bx, by, bz, col, sides = 15, top = true) => {
    // sides bitmask: 1 +z (front) 2 -z 4 +x 8 -x
    if (sides & 1) quad([ax, ay, bz], [bx, ay, bz], [bx, by, bz], [ax, by, bz], [0, 0, 1], col);
    if (sides & 2) quad([bx, ay, az], [ax, ay, az], [ax, by, az], [bx, by, az], [0, 0, -1], col);
    if (sides & 4) quad([bx, ay, bz], [bx, ay, az], [bx, by, az], [bx, by, bz], [1, 0, 0], col);
    if (sides & 8) quad([ax, ay, az], [ax, ay, bz], [ax, by, bz], [ax, by, az], [-1, 0, 0], col);
    if (top) quad([ax, by, bz], [bx, by, bz], [bx, by, az], [ax, by, az], [0, 1, 0], col);
  };
  const prism = (ax, ay, az, bx, by, bz, ridge, col, alongX = true) => {  // gable roof: eaves at ay, ridge at ay+ridge (ridge along local x if alongX)
    const rcol = col, mid = alongX ? (az + bz) / 2 : (ax + bx) / 2, ry = ay + ridge;
    if (alongX) {
      quad([ax, ay, bz], [bx, ay, bz], [bx, ry, mid], [ax, ry, mid], [0, 0.6, 0.8], rcol); quad([bx, ay, az], [ax, ay, az], [ax, ry, mid], [bx, ry, mid], [0, 0.6, -0.8], rcol);
      out.tri(W(bx, ay, bz), W(bx, ay, az), W(bx, ry, mid), Nn(1, 0, 0), rcol); out.tri(W(ax, ay, az), W(ax, ay, bz), W(ax, ry, mid), Nn(-1, 0, 0), rcol);
    } else {
      quad([bx, ay, bz], [bx, ay, az], [mid, ry, az], [mid, ry, bz], [0.8, 0.6, 0], rcol); quad([ax, ay, az], [ax, ay, bz], [mid, ry, bz], [mid, ry, az], [-0.8, 0.6, 0], rcol);
      out.tri(W(ax, ay, bz), W(bx, ay, bz), W(mid, ry, bz), Nn(0, 0, 1), rcol); out.tri(W(bx, ay, az), W(ax, ay, az), W(mid, ry, az), Nn(0, 0, -1), rcol);
    }
  };
  return { quad, box, prism };
}

const PITCHED = new Set(['bungalow', 'crest_classic', 'farmhouse', 'farm_shed', 'old_haveli']);
const HEIGHT_FLOORS = (type, floors) => (type === 'farm_shed' ? 3.3 : type === 'farmhouse' ? 3.2 : floors * FLOOR_H + (type === 'crest_modern' || type === 'crest_classic' || type === 'bungalow' ? 1.2 : 0.4));

/** LOD1: massing + floor bands + window quads + roof (~100-200 tris). LOD2: box + roof slab. */
function simpleHouse(out, b, lod, type, wallHex, roofHex) {
  const [x, z, rot, w, d, floors] = b; const L = makeLocal(out, x, 0, z, rot);
  const H = HEIGHT_FLOORS(type, floors), wall = lin(rgb(wallHex)), roof = lin(rgb(roofHex)), dark = lin(rgb(wallHex, 0.7)), glass = lin(rgb(GLASS));
  const hw = w / 2, hd = d / 2;
  if (lod === 2) {
    L.box(-hw, 0, -hd, hw, H, hd, wall, 15, !PITCHED.has(type));
    if (PITCHED.has(type)) L.prism(-hw - 0.3, H, -hd - 0.3, hw + 0.3, H + 1.4, hd + 0.3, 1.5, roof, w >= d * 0.8);
    return;
  }
  L.box(-hw, 0, -hd, hw, H, hd, wall, 15, !PITCHED.has(type));
  const pitched = PITCHED.has(type);
  if (pitched) L.prism(-hw - 0.4, H, -hd - 0.4, hw + 0.4, H + 1.6, hd + 0.4, 1.6, roof, w >= d * 0.8);
  else { L.box(-hw - 0.1, H, -hd - 0.1, hw + 0.1, H + 0.35, hd + 0.1, dark, 15, true); L.box(-hw + 0.1, H + 0.25, -hd + 0.1, hw - 0.1, H + 0.3, hd - 0.1, roof, 0, true); }
  const plinth = lin(rgb(0x8a857b)); L.box(-hw - 0.05, 0, -hd - 0.05, hw + 0.05, 0.4, hd + 0.05, plinth, 15, false);
  const nf = type === 'farm_shed' ? 1 : Math.max(1, Math.round((H - 0.4) / FLOOR_H));
  for (let f = 1; f < nf; f++) L.box(-hw - 0.06, f * FLOOR_H - 0.12, -hd - 0.06, hw + 0.06, f * FLOOR_H + 0.12, hd + 0.06, dark, 15, false);
  // windows: front/back get nW, sides get nS, one door on the front
  const winsOn = (len, zOff, nrm, facing) => {
    const n = Math.max(1, Math.round(len / 3.2)), step = len / n;
    for (let f = 0; f < nf; f++) for (let i = 0; i < n; i++) {
      if (f === 0 && facing === 1 && i === Math.floor(n / 2)) continue; // door
      const c = -len / 2 + step * (i + 0.5), y0 = f * FLOOR_H + 0.95, y1 = y0 + 1.35, k = 0.5;
      if (facing === 1) L.quad([c - k, y0, zOff + 0.03], [c + k, y0, zOff + 0.03], [c + k, y1, zOff + 0.03], [c - k, y1, zOff + 0.03], nrm, glass);
      else if (facing === 2) L.quad([c + k, y0, zOff - 0.03], [c - k, y0, zOff - 0.03], [c - k, y1, zOff - 0.03], [c + k, y1, zOff - 0.03], nrm, glass);
      else if (facing === 4) L.quad([zOff + 0.03, y0, c + k], [zOff + 0.03, y0, c - k], [zOff + 0.03, y1, c - k], [zOff + 0.03, y1, c + k], nrm, glass);
      else L.quad([zOff - 0.03, y0, c - k], [zOff - 0.03, y0, c + k], [zOff - 0.03, y1, c + k], [zOff - 0.03, y1, c - k], nrm, glass);
    }
  };
  winsOn(w, hd, [0, 0, 1], 1); winsOn(w, -hd, [0, 0, -1], 2); winsOn(d, hw, [1, 0, 0], 4); winsOn(d, -hw, [-1, 0, 0], 8);
  const dc = lin(rgb(0x4a3322)); L.quad([-0.65, 0, hd + 0.035], [0.65, 0, hd + 0.035], [0.65, 2.2, hd + 0.035], [-0.65, 2.2, hd + 0.035], [0, 0, 1], dc);
}

function mergeGeos(list) {
  let n = 0; for (const g of list) n += g.attributes.position.count;
  const P = new Float32Array(n * 3), N = new Float32Array(n * 3), C = new Float32Array(n * 3); let o = 0;
  for (const g of list) { P.set(g.attributes.position.array, o * 3); N.set(g.attributes.normal.array, o * 3); C.set(g.attributes.color.array, o * 3); o += g.attributes.position.count; }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 3)); g.setAttribute('color', new THREE.BufferAttribute(C, 3));
  g.computeBoundingSphere(); return g;
}

export class CityV2 {
  constructor(scene, physics, tierConfig, renderer) {
    this.scene = scene; this.physics = physics; this.tier = tierConfig; this.renderer = renderer;
    const qs = new URLSearchParams(location.search).get('reach'); this.L = REACH[(qs || tierConfig?.name || 'HIGH').toUpperCase()] || REACH.HIGH;
    this.group = new THREE.Group(); this.group.name = 'cityV2'; scene.add(this.group);
    this.tiles = new Map(); this.pending = new Set(); this.chunks = new Map(); this.jobs = []; this.queued = new Set();
    this.roads = []; this.canal = { w: 60, sp: [] }; this.minor = []; this.bounds = null; this.stats = { buildings: 0, solids: 0 };
    this._t = 0; this._tt = 0; this._tf = { x: 1e9, z: 1e9 };
    this.treeGeos = null;
  }

  async build() {
    const t0 = performance.now(), base = assetUrl('/assets/world/v2/');
    this.base = base; this.index = await (await fetch(base + 'index.json')).json();
    const I = this.index; this.types = I.types; this.species = I.species;
    this.roads = I.roads.map((r) => ({ id: r.id, name: r.name, type: r.type, w: r.w, sp: r.pts, bb: this._bb(r.pts, r.w) }));
    this.canal = { w: I.canal.w, sp: I.canal.pts }; this.minor = I.minor.map((m) => ({ w: m.w, sp: m.pts }));
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (const k of Object.keys(I.tiles)) { const [ix, iz] = k.split('_').map(Number); x0 = Math.min(x0, ix); x1 = Math.max(x1, ix + 1); z0 = Math.min(z0, iz); z1 = Math.max(z1, iz + 1); }
    this.bounds = { minX: x0 * TILE, maxX: x1 * TILE, minZ: z0 * TILE, maxZ: z1 * TILE };
    this.lib = await loadMaterialLibrary(assetUrl('/assets/materials/'), { anisotropy: Math.min(8, this.renderer.capabilities.getMaxAnisotropy()) });
    this._buildGround(); this._buildMaterials(); this._buildTreePool();
    this.houseMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0 });
    const plaster = this.lib.get('plaster').map;   // world-space (triplanar) plaster grain over the vertex colours: walls stop looking like flat paint
    this.houseMat.onBeforeCompile = (sh) => {
      sh.uniforms.uPlaster = { value: plaster };
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWp; varying vec3 vWn;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvWp = position; vWn = normal;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D uPlaster; varying vec3 vWp; varying vec3 vWn;')
        .replace('#include <color_fragment>', `#include <color_fragment>
  vec3 bw = pow(abs(normalize(vWn)), vec3(4.0)); bw /= (bw.x + bw.y + bw.z);
  vec3 pl = texture2D(uPlaster, vWp.zy / 2.0).rgb * bw.x + texture2D(uPlaster, vWp.xz / 2.0).rgb * bw.y + texture2D(uPlaster, vWp.xy / 2.0).rgb * bw.z;
  float grain = clamp(1.0 + (dot(pl, vec3(0.2126, 0.7152, 0.0722)) / 0.696 - 1.0) * 3.0, 0.8, 1.14);
  diffuseColor.rgb *= grain;`);
    };
    await this._streamTiles(this.index.spawn.x, this.index.spawn.z, true);
    this._cellLod(this.index.spawn.x, this.index.spawn.z, true); this._runJobs(1e9); this._updateTrees(this.index.spawn.x, this.index.spawn.z, true);
    this.stats.ms = Math.round(performance.now() - t0);
  }

  _bb(pts, w) { let a = 1e9, b = 1e9, c = -1e9, d = -1e9; for (const p of pts) { a = Math.min(a, p[0]); c = Math.max(c, p[0]); b = Math.min(b, p[1]); d = Math.max(d, p[1]); } return [a - w, b - w, c + w, d + w]; }

  /* ------------------------------------------------------------ ground */
  _buildGround() {
    const dirt = this.lib.get('dirt'), grass = this.lib.get('grass'), I = this.index.splat;
    const splat = new THREE.TextureLoader().load(this.base + I.file);
    splat.flipY = false; splat.colorSpace = THREE.SRGBColorSpace; splat.generateMipmaps = false; splat.minFilter = THREE.LinearFilter; splat.magFilter = THREE.LinearFilter; splat.wrapS = splat.wrapT = THREE.ClampToEdgeWrapping;
    const mat = new THREE.MeshStandardMaterial({ map: dirt.map, roughness: 1, metalness: 0, color: 0xffffff });
    mat.userData.noShare = true;
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.uGrass = { value: grass.map }; sh.uniforms.uSplat = { value: splat }; sh.uniforms.uSO = { value: new THREE.Vector4(I.x0, I.z0, I.w, I.h) };
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWp;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvWp = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
uniform sampler2D uGrass; uniform sampler2D uSplat; uniform vec4 uSO; varying vec3 vWp;
float h21(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y); }`)
        .replace('#include <map_fragment>', `
  vec2 wp = vWp.xz;
  vec3 tint = texture2D(uSplat, (wp - uSO.xy) / uSO.zw).rgb;                       // colour of this ground, painted from the plan (parks, fields, plots)
  vec4 dA = mix(texture2D(map, wp / 3.0), texture2D(map, wp / 11.3 + 0.37), 0.45);   // two scales of each detail texture hide the tiling
  vec4 gA = mix(texture2D(uGrass, wp / 2.0), texture2D(uGrass, wp / 7.1 + 0.11), 0.45);
  float gr = smoothstep(0.0, 0.03, tint.g - tint.r);
  float luma = dot(mix(dA.rgb, gA.rgb, gr), vec3(0.2126, 0.7152, 0.0722)), ref = mix(0.0994, 0.1439, gr);
  float mott = 0.84 + 0.32 * (vn(wp * 0.011) * 0.6 + vn(wp * 0.07) * 0.4);
  diffuseColor.rgb *= tint * clamp(luma / ref, 0.45, 2.2) * mott;`);
    };
    const g = new THREE.Mesh(new THREE.PlaneGeometry(14000, 7000), mat);
    g.rotation.x = -Math.PI / 2; g.position.set((this.bounds.minX + this.bounds.maxX) / 2, -0.04, (this.bounds.minZ + this.bounds.maxZ) / 2); g.receiveShadow = true; g.name = 'ground';
    this.group.add(g);
  }

  _buildMaterials() {
    const L = (n, o = {}) => this.lib.get(n, o);
    this.roadMat = {
      asphalt_new: L('asphalt_new'), asphalt_worn: L('asphalt_worn'), concrete_pale: L('concrete_pale'), gravel: L('gravel'), paving: L('paving', { tint: 0xc9b4a2 }), dirt: L('dirt'), grass: L('grass'),
      paint_white: new THREE.MeshStandardMaterial({ color: 0xcdcdc6, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }),
      paint_yellow: new THREE.MeshStandardMaterial({ color: 0xc79a1c, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }),
      paint_metal: new THREE.MeshStandardMaterial({ color: 0x1b1b1d, roughness: 0.5, metalness: 0.6, polygonOffset: true, polygonOffsetFactor: -5, polygonOffsetUnits: -5 }),
      decal_dark: new THREE.MeshStandardMaterial({ color: 0x131315, roughness: 1, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, transparent: false }),
    };
    // road UVs are in tile units already (metres / tileM): textures use plain repeat
    for (const k of ['asphalt_new', 'asphalt_worn', 'concrete_pale', 'gravel', 'dirt', 'grass', 'paving']) { const m = this.roadMat[k]; m.userData.noShare = true; if (m.normalScale) m.normalScale.set(0.55, 0.55); m.aoMapIntensity = 0.6; }
  }

  /* ------------------------------------------------------------ tiles */
  async _streamTiles(fx, fz, wait = false) {
    const I = this.index, want = [];
    const r = Math.ceil(this.L.load / TILE) + 1, cx = Math.floor(fx / TILE), cz = Math.floor(fz / TILE);
    for (let ix = cx - r; ix <= cx + r; ix++) for (let iz = cz - r; iz <= cz + r; iz++) {
      const k = key(ix, iz); if (!I.tiles[k]) continue;
      const d = Math.hypot((ix + 0.5) * TILE - fx, (iz + 0.5) * TILE - fz) - TILE * 0.7;
      if (d < this.L.load && !this.tiles.has(k) && !this.pending.has(k)) want.push([d, ix, iz, k]);
    }
    want.sort((a, b) => a[0] - b[0]);
    const jobs = want.slice(0, wait ? 64 : 3).map(([, ix, iz, k]) => { this.pending.add(k); return this._loadTile(ix, iz, k).finally(() => this.pending.delete(k)); });
    if (wait) await Promise.all(jobs);
    for (const [k, t] of this.tiles) {   // unload far tiles
      const d = Math.hypot((t.ix + 0.5) * TILE - fx, (t.iz + 0.5) * TILE - fz);
      if (d > this.L.drop) this._unloadTile(k, t);
    }
  }

  async _loadTile(ix, iz, k) {
    const meta = this.index.tiles[k]; const base = this.base;
    const [tj, rb] = await Promise.all([fetch(`${base}t_${k}.json`).then((r) => r.json()), meta[2] ? fetch(`${base}r_${k}.bin`).then((r) => r.arrayBuffer()) : null]);
    if (this.tiles.has(k)) return;
    const t = { ix, iz, k, b: tj.b, t: tj.t, cells: new Map(), road: null, trees: new Float32Array(tj.t.length * 5), roadVisible: true };
    tj.t.forEach((q, i) => t.trees.set(q, i * 5));
    // buildings per cell + collision solids
    const solids = [], hash = new Map();
    tj.b.forEach((b, bi) => {
      const ci = Math.min(CELLS - 1, Math.floor((b[0] - ix * TILE) / CELL)), cj = Math.min(CELLS - 1, Math.floor((b[1] - iz * TILE) / CELL)), ck = ci + ',' + cj;
      let cell = t.cells.get(ck); if (!cell) { cell = { bs: [], lod: -1, mesh: null, cx: ix * TILE + (ci + 0.5) * CELL, cz: iz * TILE + (cj + 0.5) * CELL, want: -1 }; t.cells.set(ck, cell); }
      cell.bs.push(bi);
      const type = this.types[b[6]], H = HEIGHT_FLOORS(type, b[5]) + (PITCHED.has(type) ? 1.6 : 0);
      const sd = [b[0], H / 2, b[1], b[3] / 2, H / 2, b[4] / 2, b[2]]; solids.push(sd);
      const rad = Math.hypot(b[3], b[4]) / 2 + 2.6;
      for (let i = Math.floor((b[0] - rad) / 12); i <= Math.floor((b[0] + rad) / 12); i++) for (let j = Math.floor((b[1] - rad) / 12); j <= Math.floor((b[1] + rad) / 12); j++) { const hk = i + ',' + j; let l = hash.get(hk); if (!l) hash.set(hk, (l = [])); l.push(sd); }
    });
    for (let i = 0; i < tj.t.length; i++) {   // tree trunks (only species with a solid radius) so nobody walks through a trunk
      const q = tj.t[i], sp = this.species[q[2]], m = SPECIES_META[sp]; if (!m || m.noSolid || !m.solidR) continue;
      const r = m.solidR * q[3]; solids.push([q[0], 1.5, q[1], r, 1.5, r, 0]);
    }
    this.stats.buildings += tj.b.length; this.stats.solids += solids.length;
    this.chunks.set(k, { solids, entries: null, cx: (ix + 0.5) * TILE, cz: (iz + 0.5) * TILE, hash });
    t.hash = hash;
    if (rb) t.road = this._roadMesh(rb);
    this.tiles.set(k, t);
  }

  _unloadTile(k, t) {
    for (const c of t.cells.values()) if (c.mesh) { this.group.remove(c.mesh); c.mesh.geometry.dispose(); }
    if (t.road) { this.group.remove(t.road); t.road.traverse((o) => o.geometry && o.geometry.dispose()); }
    const ch = this.chunks.get(k); if (ch && ch.entries) for (const e of ch.entries) this.physics.removeEntry(e);
    this.chunks.delete(k); this.tiles.delete(k); this.stats.buildings -= t.b.length;
  }

  _roadMesh(buf) {
    const dv = new DataView(buf); const hl = dv.getUint32(4, true); const hdr = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 8, hl)).replace(/\0/g, '').trim());
    let off = 8 + hl; const grp = new THREE.Group();
    const arr = (T, n) => { const a = new T(buf, off, n); off += a.byteLength; return a; };
    const pad4 = (n) => (n + 3) & ~3;
    for (const m of hdr.mats) {
      const P = arr(Float32Array, m.v * 3); const N8 = new Int8Array(buf, off, m.v * 3); off += pad4(m.v * 3); const UV = arr(Float32Array, m.v * 2);
      const I = m.wide ? arr(Uint32Array, m.i) : new Uint16Array(buf, off, m.i); if (!m.wide) off += pad4(m.i * 2);
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3));
      const N = new Float32Array(m.v * 3); for (let i = 0; i < N.length; i++) N[i] = N8[i] / 127;
      g.setAttribute('normal', new THREE.BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.BufferAttribute(UV, 2)); g.setIndex(new THREE.BufferAttribute(I, 1));
      g.computeBoundingSphere();
      const mesh = new THREE.Mesh(g, this.roadMat[m.n]); mesh.receiveShadow = true; mesh.name = 'road_' + m.n; grp.add(mesh);
    }
    this.group.add(grp); return grp;
  }

  /* ------------------------------------------------------------ houses */
  _wall(type, seed) { const pal = WALL_PAL[type] || WALL_PAL.west_row; return pal[Math.floor(hashI(seed * 31 + 7) * pal.length) % pal.length]; }
  _roofHex(seed) { return ROOF[Math.floor(hashI(seed * 17 + 3) * ROOF.length) % ROOF.length]; }

  _buildCell(t, cell, lod) {
    if (lod === 0) {
      const list = [], m = new THREE.Matrix4(), e = new THREE.Euler();
      for (const bi of cell.bs) {
        const b = t.b[bi], type = this.types[b[6]];
        const g = buildHouse(type, { seed: b[7], lod: 0, w: b[3], d: b[4], floors: b[5], col: this._wall(type, b[7]) });
        m.compose(new THREE.Vector3(b[0], 0, b[1]), new THREE.Quaternion().setFromEuler(e.set(0, b[2], 0)), new THREE.Vector3(1, 1, 1)); g.applyMatrix4(m);
        if (!g.attributes.color) continue; list.push(g);
      }
      const g = list.length ? mergeGeos(list.map((q) => (q.index ? q.toNonIndexed() : q))) : null; for (const q of list) q.dispose();
      return g;
    }
    const out = new Out();
    for (const bi of cell.bs) { const b = t.b[bi], type = this.types[b[6]]; simpleHouse(out, b, lod, type, this._wall(type, b[7]), this._roofHex(b[7])); }
    return out.P.length ? out.geometry() : null;
  }

  _cellLod(fx, fz, instant = false) {
    for (const t of this.tiles.values()) for (const cell of t.cells.values()) {
      const d = Math.hypot(cell.cx - fx, cell.cz - fz) - CELL * 0.72;
      const h = cell.lod < 0 ? 0 : 10;   // hysteresis against flicker
      let want = d < this.L.l0 + (cell.lod === 0 ? h : 0) ? 0 : d < this.L.l1 + (cell.lod === 1 ? h : 0) ? 1 : d < this.L.l2 + (cell.lod === 2 ? h : 0) ? 2 : -1;
      if (want === cell.lod) continue;
      if (want === -1) { if (cell.mesh) { this.group.remove(cell.mesh); cell.mesh.geometry.dispose(); cell.mesh = null; } cell.lod = -1; continue; }
      const jk = t.k + '|' + cell.cx + '|' + cell.cz + '|' + want; if (this.queued.has(jk)) continue;
      this.queued.add(jk); this.jobs.push({ t, cell, lod: want, jk, d });
    }
    this.jobs.sort((a, b) => a.d - b.d);
  }

  _runJobs(budgetMs) {
    const t0 = performance.now();
    while (this.jobs.length && performance.now() - t0 < budgetMs) {
      const j = this.jobs.shift(); this.queued.delete(j.jk);
      if (!this.tiles.has(j.t.k)) continue;
      const g = this._buildCell(j.t, j.cell, j.lod);
      if (j.cell.mesh) { this.group.remove(j.cell.mesh); j.cell.mesh.geometry.dispose(); j.cell.mesh = null; }
      j.cell.lod = j.lod; if (!g) continue;
      const m = new THREE.Mesh(g, this.houseMat); m.castShadow = j.lod === 0; m.receiveShadow = j.lod <= 1; m.name = 'houses_L' + j.lod; this.group.add(m); j.cell.mesh = m;
    }
  }

  /* ------------------------------------------------------------ trees */
  _buildTreePool() {
    const hi = makeSpeciesGeos(0), lo = makeSpeciesGeos(1);
    this.treeMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0, side: THREE.DoubleSide });
    this.pool = this.species.map((sp) => {
      const mk = (geo, cap, shadow) => { const m = new THREE.InstancedMesh(geo, this.treeMat, cap); m.count = 0; m.frustumCulled = false; m.castShadow = shadow; m.name = 'trees_' + sp; this.group.add(m); return m; };
      const small = sp === 'hedge' || sp.startsWith('bougain');
      return { sp, hi: mk(hi[sp], 900, !small), lo: mk(lo[sp] || hi[sp], 2200, false) };
    });
    this._m = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._e = new THREE.Euler(); this._p = new THREE.Vector3(); this._s = new THREE.Vector3(); this._c = new THREE.Color();
  }

  _updateTrees(fx, fz) {
    const nH = this.pool.map(() => 0), nL = this.pool.map(() => 0); const m = this._m, q = this._q, e = this._e, p = this._p, s = this._s, c = this._c;
    const R = this.L.treeLo + 8, HI = this.L.treeHi;
    for (const t of this.tiles.values()) {
      if (Math.abs((t.ix + 0.5) * TILE - fx) > TILE * 0.71 + R || Math.abs((t.iz + 0.5) * TILE - fz) > TILE * 0.71 + R) continue;
      const a = t.trees;
      for (let i = 0; i < a.length; i += 5) {
        const dx = a[i] - fx, dz = a[i + 1] - fz, d2 = dx * dx + dz * dz; if (d2 > R * R) continue;
        const sp = a[i + 2] | 0, P = this.pool[sp], near = d2 < HI * HI, mesh = near ? P.hi : P.lo, n = near ? nH[sp] : nL[sp];
        if (n >= (near ? 900 : 2200)) continue;
        const sc = a[i + 3]; e.set(0, a[i + 4], 0); q.setFromEuler(e);
        m.compose(p.set(a[i], 0, a[i + 1]), q, s.set(sc, sc * (0.94 + ((i / 5) % 5) * 0.03), sc)); mesh.setMatrixAt(n, m);
        mesh.setColorAt(n, c.setHSL(0, 0, 0.84 + ((i / 5) % 9) * 0.02));
        if (near) nH[sp]++; else nL[sp]++;
      }
    }
    let th = 0, tl = 0;
    this.pool.forEach((P, i) => { P.hi.count = nH[i]; P.lo.count = nL[i]; P.hi.instanceMatrix.needsUpdate = true; P.lo.instanceMatrix.needsUpdate = true; if (P.hi.instanceColor) P.hi.instanceColor.needsUpdate = true; if (P.lo.instanceColor) P.lo.instanceColor.needsUpdate = true; th += nH[i]; tl += nL[i]; });
    this.stats.treesHi = th; this.stats.treesLo = tl;
  }

  /* ------------------------------------------------------------ queries used by other systems */
  roadClearance(x, z) {
    let best = 1e9, which = null, np = null;
    for (const r of this.roads) {
      const b = r.bb; if (x < b[0] - 30 || x > b[2] + 30 || z < b[1] - 30 || z > b[3] + 30) continue;
      const n = nearestOnPolyline(r.sp, x, z), c = n.d - r.w / 2; if (c < best) { best = c; which = r; np = n; }
    }
    return { c: best, road: which, np };
  }
  canalClearance(x, z) { return nearestOnPolyline(this.canal.sp, x, z).d - this.canal.w / 2; }

  blockersNear(x, z, r) {
    const ix = Math.floor(x / TILE), iz = Math.floor(z / TILE), out = [], k0 = Math.floor(x / 12) + ',' + Math.floor(z / 12);
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
      const t = this.tiles.get(key(ix + a, iz + b)); if (!t) continue;
      const l = t.hash.get(k0); if (!l) continue;
      for (const sd of l) { if (sd[1] + sd[4] < 0.35 || sd[1] - sd[4] > 1.1) continue; if (out.indexOf(sd) < 0) out.push(sd); }
    }
    return out;
  }
  hitsBuilding(x, z) {
    const ix = Math.floor(x / TILE), iz = Math.floor(z / TILE), k0 = Math.floor(x / 12) + ',' + Math.floor(z / 12);
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
      const t = this.tiles.get(key(ix + a, iz + b)); if (!t) continue; const l = t.hash.get(k0); if (!l) continue;
      for (const [sx, , sz, hw, , hd, ry] of l) {
        const dx = x - sx, dz = z - sz, c = Math.cos(ry), s = Math.sin(ry), lx = dx * c - dz * s, lz = dx * s + dz * c;
        if (Math.abs(lx) < hw + 1.5 && Math.abs(lz) < hd + 1.5) return true;
      }
    }
    return false;
  }

  /* ------------------------------------------------------------ per frame */
  update(dt, focus) {
    if (!focus) return;
    this._t -= dt; this._tt -= dt;
    if (this._t <= 0) {
      this._t = 0.3; this._streamTiles(focus.x, focus.z).catch((e) => console.warn('[CityV2] stream', e));
      if (Math.hypot(focus.x - this._tf.x, focus.z - this._tf.z) > 3 || this.jobs.length === 0) { this._cellLod(focus.x, focus.z); }
      // roads of far tiles are hidden (less overdraw / draw calls)
      for (const t of this.tiles.values()) if (t.road) { const d = Math.hypot((t.ix + 0.5) * TILE - focus.x, (t.iz + 0.5) * TILE - focus.z) - TILE * 0.7; const v = d < this.L.road; if (v !== t.roadVisible) { t.roadVisible = v; t.road.visible = v; } }
    }
    if (this._tt <= 0 && Math.hypot(focus.x - this._tf.x, focus.z - this._tf.z) > 4) { this._tt = 0.35; this._tf.x = focus.x; this._tf.z = focus.z; this._updateTrees(focus.x, focus.z); }
    this._runJobs(4);
    if (!this.physics.ready) return;
    for (const [, ch] of this.chunks) {   // Rapier colliders only near the player (same rule as City.js)
      const d = Math.hypot(ch.cx - focus.x, ch.cz - focus.z);
      if (!ch.entries && d < TILE * 1.25) ch.entries = ch.solids.map(([x, y, z, hw, hh, hd, ry]) => this.physics.createFixedBox(x, y, z, hw, hh, hd, ry ? new THREE.Euler(0, ry, 0) : null)).filter(Boolean);
      else if (ch.entries && d > TILE * 1.9) { for (const e of ch.entries) this.physics.removeEntry(e); ch.entries = null; }
    }
  }
  prime(x, z) { this.update(0, { x, z }); }

  debugStats() {
    let l = [0, 0, 0]; for (const t of this.tiles.values()) for (const c of t.cells.values()) if (c.lod >= 0) l[c.lod]++;
    return { tier: this.tier?.name, tiles: this.tiles.size, cellsLod: l, jobs: this.jobs.length, treesHi: this.stats.treesHi, treesLo: this.stats.treesLo, buildings: this.stats.buildings, solids: this.stats.solids, buildMs: this.stats.ms };
  }
}
