import * as THREE from 'three';
import { loadMaterialLibrary } from './Materials.js';
import { buildHouse, WALL_PAL } from './HouseKit.js';
import { makeSpeciesGeos, SPECIES_META } from './TreeSpecies.js';
import { assetUrl } from '../utils/assetUrl.js';
import { Out, rgb, lin, makeLocal } from './OutBuilder.js';
import { PropPools, roadProps, parkPlan, waterDisc, waterPolygon, waterRibbon, CAR_SETS, CAR_DIMS } from './CityProps.js';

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

/** Greyscale sprig of leaves (alpha = leaf shape, red = shading with a darker midrib): the tint comes from the vertex colours. */
function makeLeafTexture(aniso = 4) {
  const N = 128, cv = document.createElement('canvas'); cv.width = cv.height = N; const g = cv.getContext('2d'); g.clearRect(0, 0, N, N);
  let sd = 13; const rnd = () => ((sd = (sd * 16807) % 2147483647) / 2147483647);
  const leaf = (x, y, ang, len, wid, shade) => {
    g.save(); g.translate(x, y); g.rotate(ang);
    g.fillStyle = `rgb(${shade | 0},${shade | 0},${shade | 0})`;
    g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(wid, -len * 0.5, 0, -len); g.quadraticCurveTo(-wid, -len * 0.5, 0, 0); g.fill();
    const m = (shade * 0.6) | 0; g.strokeStyle = `rgb(${m},${m},${m})`; g.lineWidth = 1.3; g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -len * 0.9); g.stroke();
    g.restore();
  };
  for (let ring = 0; ring < 2; ring++) for (let i = 0; i < (ring ? 12 : 9); i++) {
    const a = (i / (ring ? 12 : 9)) * 6.283 + rnd() * 0.5 + ring, r = ring ? N * 0.17 : N * 0.05;
    leaf(N / 2 + Math.cos(a) * r, N / 2 + Math.sin(a) * r, a + Math.PI / 2 + (rnd() - 0.5) * 0.4, N * (ring ? 0.3 : 0.36) * (0.8 + rnd() * 0.3), N * 0.085, 140 + rnd() * 100);
  }
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.NoColorSpace; t.anisotropy = aniso; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; return t;
}

const REACH = {
  LOW:    { l0: 22, l1: 85,  l2: 210, treeHi: 18, treeLo: 85,  road: 230, load: 330, drop: 520, lamp: 90,  car: 45 },
  MEDIUM: { l0: 32, l1: 140, l2: 330, treeHi: 30, treeLo: 125, road: 330, load: 430, drop: 640, lamp: 120, car: 60 },
  HIGH:   { l0: 46, l1: 190, l2: 460, treeHi: 48, treeLo: 170, road: 430, load: 520, drop: 760, lamp: 150, car: 75 },
  ULTRA:  { l0: 70, l1: 280, l2: 650, treeHi: 70, treeLo: 240, road: 600, load: 720, drop: 980, lamp: 220, car: 110 },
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

const PITCHED = new Set(['bungalow', 'crest_classic', 'farmhouse', 'farm_shed', 'old_haveli']);
const HEIGHT_FLOORS = (type, floors) => (type === 'farm_shed' ? 3.3 : type === 'farmhouse' ? 3.2 : floors * FLOOR_H + (type === 'crest_modern' || type === 'crest_classic' || type === 'bungalow' ? 1.2 : 0.4));


// wind: the crown moves, the foot stays (bend grows with the square of the height); phase differs per tree; amplitude grows with the weather's wind
const TREE_SWAY = `
  { float hh = max(transformed.y, 0.0), bd = clamp(hh / 7.0, 0.0, 1.6); bd *= bd;
    float ph = instanceMatrix[3].x * 0.37 + instanceMatrix[3].z * 0.23, a = uTime * (1.1 + uWind * 1.6) + ph, amp = (0.035 + 0.22 * uWind) * bd;
    transformed.x += sin(a) * amp + sin(a * 2.3 + ph) * amp * 0.3; transformed.z += cos(a * 0.81 + 1.7) * amp * 0.7; }`;
const MEDIAN_H = 0.16;   // median grass top: yo + 0.15 in map_plan/v2/road_mesh.py
const WALLED = { crest_modern: 2.6, crest_classic: 1.2, bungalow: 1.5 };   // plot compound wall + gate (x of the gate centre from the house's left edge)
/** flat-roof clutter that local roofs have: 1-2 black water tanks, stair head (mumty) on tall blocks */
function roofFeatures(L, b, type, w, d, H, nf, wall, pitched) {
  if (pitched || type === 'grey_structure') return;
  const seed = b[7], tk = lin(rgb(0x1f2733)), hw = w / 2, hd = d / 2, r = (k) => hashI(seed * 13 + k);
  const n = type === 'apartment' ? 3 : r(1) < 0.65 ? 2 : 1;
  for (let i = 0; i < n; i++) { const cx = -hw + 1.2 + i * 1.5, cz = -hd + 1.6; L.cyl(cx, H + 0.3, cz, 0.55, 0.55, 1.15, tk, 8); L.cyl(cx, H + 1.45, cz, 0.38, 0.1, 0.3, tk, 8); }
  if (nf >= 2 && r(2) < 0.85) { const mw = Math.min(2.4, w * 0.4), mc = lin(rgb(0xcfc8b6)); L.box(hw - mw - 0.4, H + 0.3, -hd + 0.4, hw - 0.4, H + 2.8, -hd + 0.4 + 2.5, wall, 15, true); L.box(hw - mw - 0.5, H + 2.8, -hd + 0.3, hw - 0.3, H + 2.92, -hd + 3.0, mc, 15, true); }
  if (r(3) < 0.45) { const sc = lin(rgb(0x2a3140)); L.quad([hw - 4.2, H + 0.45, hd - 0.8], [hw - 1.6, H + 0.45, hd - 0.8], [hw - 1.6, H + 1.0, hd - 2.0], [hw - 4.2, H + 1.0, hd - 2.0], [0, 0.9, 0.4], sc); }
}
function compoundWall(L, w, d, gate, wall) {
  const x0 = -w / 2 - 0.9, x1 = w / 2 + 0.9, z0 = -d / 2 - 0.4, z1 = d / 2 + 2.4, h = 1.9, t = 0.2, gw = 4.2, gu = -w / 2 + gate;
  const wc = lin(rgb(0xe4dccb)), cp = lin(rgb(0x9a958a)), gc = lin(rgb(0x2a3a2f)), ga = Math.max(x0, gu - gw / 2), gb = Math.min(x1, gu + gw / 2);
  L.box(x0, 0, z0, x1, h, z0 + t, wc, 15, true); L.box(x0, 0, z0 + t, x0 + t, h, z1, wc, 15, true); L.box(x1 - t, 0, z0 + t, x1, h, z1, wc, 15, true);
  L.box(x0, 0, z1 - t, ga, h, z1, wc, 15, true); L.box(gb, 0, z1 - t, x1, h, z1, wc, 15, true);
  for (const px of [ga - 0.1, gb - 0.3]) L.box(px, 0, z1 - 0.3, px + 0.4, h + 0.55, z1 + 0.1, cp, 15, true);
  L.box(ga, 0.15, z1 - 0.12, gb, h - 0.1, z1 - 0.06, gc, 3, false);   // gate leaf (front/back faces only)
}

/** The compound wall as PHYSICS (OZ-037, GOKU collider_audit: 0 of 332 wall rays were stopped). Same rectangle and gate gap as compoundWall() / HouseKit.boundary(); each piece is 0.5 m thick
 *  (the drawn wall is 0.2 m) starting at the OUTER face and going inward, so a fast car cannot step through it in one 60 Hz tick and the outer face stays where it is drawn. Returns [x,y,z,hw,hh,hd,rotY] boxes. */
export function wallSolids(b, type) {
  const g = WALLED[type]; if (g === undefined || b[8]) return [];
  const [x, z, rot, w, d] = b, c = Math.cos(rot), s = Math.sin(rot), T = 0.5, hh = 1.0;
  const x0 = -w / 2 - 0.9, x1 = w / 2 + 0.9, z0 = -d / 2 - 0.4, z1 = d / 2 + 2.4, gu = -w / 2 + g, ga = Math.max(x0, gu - 2.1), gb = Math.min(x1, gu + 2.1), out = [];
  const add = (ax, az, bx, bz) => { const lx = (ax + bx) / 2, lz = (az + bz) / 2; out.push([x + lx * c + lz * s, hh, z - lx * s + lz * c, (bx - ax) / 2, hh, (bz - az) / 2, rot]); };
  add(x0, z0, x1, z0 + T); add(x0, z0 + T, x0 + T, z1); add(x1 - T, z0 + T, x1, z1);   // back, left, right
  if (ga - (x0 + T) > 0.3) add(x0 + T, z1 - T, ga, z1);   // front, left of the gate
  if ((x1 - T) - gb > 0.3) add(gb, z1 - T, x1 - T, z1);   // front, right of the gate
  return out;
}

/** LOD1: massing + floor bands + window quads + roof (~100-200 tris). LOD2: box + roof slab. */
function simpleHouse(out, b, lod, type, wallHex, roofHex) {
  const [x, z, rot, w, d, floors] = b; const L = makeLocal(out, x, 0, z, rot);
  const H = HEIGHT_FLOORS(type, floors), wall = lin(rgb(wallHex)), roof = lin(rgb(roofHex)), dark = lin(rgb(wallHex, 0.7)), glass = lin(rgb(GLASS));
  const hw = w / 2, hd = d / 2;
  if (lod === 2) {
    L.box(-hw, 0, -hd, hw, H, hd, wall, 15, !PITCHED.has(type));
    if (PITCHED.has(type)) L.prism(-hw - 0.3, H, -hd - 0.3, hw + 0.3, H + 1.4, hd + 0.3, 1.5, roof, w >= d * 0.8);
    else if (type !== 'grey_structure') { const tk = lin(rgb(0x1f2733)); L.box(-hw + 0.6, H + 0.35, -hd + 0.9, -hw + 1.8, H + 1.6, -hd + 2.1, tk, 15, true); }   // roof water tank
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
  let wn = 0;   // each window gets its own switch-on threshold (1..255) for the night shader; own hash, so nothing else in the build changes
  const winsOn = (len, zOff, nrm, facing) => {
    const n = Math.max(1, Math.round(len / 3.2)), step = len / n;
    for (let f = 0; f < nf; f++) for (let i = 0; i < n; i++) {
      if (f === 0 && facing === 1 && i === Math.floor(n / 2)) continue; // door
      L.setTag(1 + Math.floor(hashI(b[7] * 977 + ++wn * 31) * 254));
      const c = -len / 2 + step * (i + 0.5), y0 = f * FLOOR_H + 0.95, y1 = y0 + 1.35, k = 0.5;
      if (facing === 1) L.quad([c - k, y0, zOff + 0.03], [c + k, y0, zOff + 0.03], [c + k, y1, zOff + 0.03], [c - k, y1, zOff + 0.03], nrm, glass);
      else if (facing === 2) L.quad([c + k, y0, zOff - 0.03], [c - k, y0, zOff - 0.03], [c - k, y1, zOff - 0.03], [c + k, y1, zOff - 0.03], nrm, glass);
      else if (facing === 4) L.quad([zOff + 0.03, y0, c + k], [zOff + 0.03, y0, c - k], [zOff + 0.03, y1, c - k], [zOff + 0.03, y1, c + k], nrm, glass);
      else L.quad([zOff - 0.03, y0, c - k], [zOff - 0.03, y0, c + k], [zOff - 0.03, y1, c + k], [zOff - 0.03, y1, c - k], nrm, glass);
    }
    L.setTag(0);
  };
  winsOn(w, hd, [0, 0, 1], 1); winsOn(w, -hd, [0, 0, -1], 2); winsOn(d, hw, [1, 0, 0], 4); winsOn(d, -hw, [-1, 0, 0], 8);
  roofFeatures(L, b, type, w, d, H, nf, wall, pitched);
  if (WALLED[type] && !b[8]) compoundWall(L, w, d, WALLED[type], wall);   // b[8] = 1: GOKU's world_fix found the wall would cut a neighbour or a road (open plot)
  const dc = lin(rgb(0x4a3322)); L.quad([-0.65, 0, hd + 0.035], [0.65, 0, hd + 0.035], [0.65, 2.2, hd + 0.035], [-0.65, 2.2, hd + 0.035], [0, 0, 1], dc);
}

function mergeGeos(list) {
  let n = 0; for (const g of list) n += g.attributes.position.count;
  const P = new Float32Array(n * 3), N = new Float32Array(n * 3), C = new Float32Array(n * 3), T = new Uint8Array(n); let o = 0, anyLit = false;
  for (const g of list) { P.set(g.attributes.position.array, o * 3); N.set(g.attributes.normal.array, o * 3); C.set(g.attributes.color.array, o * 3); if (g.attributes.aLit) { T.set(g.attributes.aLit.array, o); anyLit = true; } o += g.attributes.position.count; }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 3)); g.setAttribute('color', new THREE.BufferAttribute(C, 3));
  if (anyLit) g.setAttribute('aLit', new THREE.BufferAttribute(T, 1, true));   // per-window switch-on threshold for the night shader (0 = not a window)
  g.computeBoundingSphere(); return g;
}


const OZ_PERTURB = `
vec3 ozPerturb(vec3 vpos, vec3 N, vec2 uv, vec3 mn, float k) {
  vec3 q0 = dFdx(vpos), q1 = dFdy(vpos); vec2 s0 = dFdx(uv), s1 = dFdy(uv);
  vec3 q1p = cross(q1, N), q0p = cross(N, q0);
  vec3 T = q1p * s0.x + q0p * s1.x, B = q1p * s0.y + q0p * s1.y;
  float det = max(dot(T, T), dot(B, B)); float sc = det == 0.0 ? 0.0 : inversesqrt(det);
  return normalize(T * (mn.x * k * sc) + B * (mn.y * k * sc) + N * mn.z);
}`;

export class CityV2 {
  constructor(scene, physics, tierConfig, renderer) {
    this.scene = scene; this.physics = physics; this.tier = tierConfig; this.renderer = renderer;
    const qs = new URLSearchParams(location.search).get('reach'); this.L = REACH[(qs || tierConfig?.name || 'HIGH').toUpperCase()] || REACH.HIGH;
    this.group = new THREE.Group(); this.group.name = 'cityV2'; scene.add(this.group);
    this.tiles = new Map(); this.pending = new Set(); this.chunks = new Map(); this.jobs = []; this.queued = new Set();
    this.roads = []; this.canal = { w: 60, sp: [] }; this.minor = []; this.bounds = null; this.stats = { buildings: 0, solids: 0 };
    this.changes = new Map(); this.worldVersion = 0;   // demolished / redesigned houses (kept in the browser, so they stay changed after a reload)
    try { const o = JSON.parse(localStorage.getItem('oz_world_changes_v1') || '{}'); for (const k of Object.keys(o)) this.changes.set(k, o[k]); } catch (_) { /* storage may be blocked */ }
    this._t = 0; this._tt = 0; this._tf = { x: 1e9, z: 1e9 };
    // weather / temperature inputs shared with the shaders (set by WeatherSystem through setClimate): wind sways the trees, wetness darkens and glosses every surface
    this.env = { uTime: { value: 0 }, uWind: { value: 0.25 }, uWinOn: { value: 0 }, uWinGlow: { value: 1.25 }, uPbr: { value: ({ LOW: 0, MEDIUM: 0.7 })[tierConfig?.name] ?? 1 } }; this._wet = 0; this._wetMats = [];
    this.treeGeos = null;
  }

  async build() {
    const t0 = performance.now(), base = assetUrl('/assets/world/v2/');
    this.base = base; this.index = await (await fetch(base + 'index.json')).json();
    const I = this.index; this.types = I.types; this.species = I.species;
    this.roads = I.roads.map((r) => ({ id: r.id, name: r.name, type: r.type, w: r.w, sp: r.pts, bb: this._bb(r.pts, r.w) }));
    this.divided = this.roads.filter((r) => r.w >= 22);   // dual carriageways: 5 m planted median on the centre line (map_plan/v2/road_mesh.py)
    this.canal = { w: I.canal.w, sp: I.canal.pts }; this.minor = I.minor.map((m) => ({ w: m.w, sp: m.pts }));
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (const k of Object.keys(I.tiles)) { const [ix, iz] = k.split('_').map(Number); x0 = Math.min(x0, ix); x1 = Math.max(x1, ix + 1); z0 = Math.min(z0, iz); z1 = Math.max(z1, iz + 1); }
    this.bounds = { minX: x0 * TILE, maxX: x1 * TILE, minZ: z0 * TILE, maxZ: z1 * TILE };
    this.lib = await loadMaterialLibrary(assetUrl('/assets/materials/'), { anisotropy: Math.min(8, this.renderer.capabilities.getMaxAnisotropy()) });
    this._buildGround(); this._buildMaterials(); this._buildTreePool(); this.props = new PropPools(this.group); this._buildParks();
    this.houseMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0 });
    const plasterMat = this.lib.get('plaster'), plaster = plasterMat.map, plasterN = plasterMat.normalMap;   // world-space (triplanar) plaster grain over the vertex colours: walls stop looking like flat paint
    this.houseMat.onBeforeCompile = (sh) => {
      sh.uniforms.uPlaster = { value: plaster }; sh.uniforms.uPlasterN = { value: plasterN }; sh.uniforms.uPbr = this.env.uPbr; sh.uniforms.uWinOn = this.env.uWinOn; sh.uniforms.uWinGlow = this.env.uWinGlow;   // shared objects: WeatherSystem -> setWindows() moves them
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWp; varying vec3 vWn; attribute float aLit; varying float vLit;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvWp = position; vWn = normal; vLit = aLit;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
uniform sampler2D uPlaster; uniform sampler2D uPlasterN; uniform float uPbr; varying vec3 vWp; varying vec3 vWn; varying float vLit; uniform float uWinOn, uWinGlow;
${OZ_PERTURB}
float h21(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y); }`)
        .replace('#include <color_fragment>', `#include <color_fragment>
  vec3 bw = pow(abs(normalize(vWn)), vec3(4.0)); bw /= (bw.x + bw.y + bw.z);
  vec3 pl = texture2D(uPlaster, vWp.zy / 2.0).rgb * bw.x + texture2D(uPlaster, vWp.xz / 2.0).rgb * bw.y + texture2D(uPlaster, vWp.xy / 2.0).rgb * bw.z;
  float grain = clamp(1.0 + (dot(pl, vec3(0.2126, 0.7152, 0.0722)) / 0.696 - 1.0) * 3.0, 0.8, 1.14);
  // weathering on walls only: rain streaks, big damp stains, dirt splashed up the base (roofs stay clean)
  float wall = 1.0 - bw.y;
  float st = vn(vec2((vWp.x + vWp.z) * 2.3, vWp.y * 0.18)), st2 = vn(vec2((vWp.x - vWp.z) * 0.45, vWp.y * 0.5));
  float splash = 1.0 - 0.38 * smoothstep(1.2, 0.0, vWp.y);
  grain *= mix(1.0, (0.84 + 0.22 * st) * (0.88 + 0.16 * st2) * splash, wall);
  diffuseColor.rgb *= grain;
  // OZ-050 PBR: micro-relief from the plaster normal map (3 planes), cavity darkening and rougher cavities; fades out with distance
  float pk = uPbr * (1.0 - smoothstep(40.0, 110.0, length(vViewPosition)));
  vec3 nA = texture2D(uPlasterN, vWp.zy / 2.0).xyz * 2.0 - 1.0, nB = texture2D(uPlasterN, vWp.xz / 2.0).xyz * 2.0 - 1.0, nC = texture2D(uPlasterN, vWp.xy / 2.0).xyz * 2.0 - 1.0;
  float slope = length(nA.xy) * bw.x + length(nB.xy) * bw.y + length(nC.xy) * bw.z;
  diffuseColor.rgb *= 1.0 - pk * 0.20 * smoothstep(0.35, 1.0, slope) * wall;`)
        .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
  roughnessFactor = clamp(roughnessFactor - pk * (0.12 * (1.0 - smoothstep(0.35, 1.0, slope)) - 0.04), 0.45, 1.0);`)
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
  if (pk > 0.01) {
    vec3 vp = -vViewPosition;
    normal = normalize(ozPerturb(vp, normal, vWp.zy / 2.0, nA, 0.5 * pk) * bw.x + ozPerturb(vp, normal, vWp.xz / 2.0, nB, 0.5 * pk) * bw.y + ozPerturb(vp, normal, vWp.xy / 2.0, nC, 0.5 * pk) * bw.z);
  }`)
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
  { // night windows: each pane has its own switch-on threshold (vLit); it glows when the share of lit windows (uWinOn) has passed it. Colour: tungsten to warm white, per pane.
    float on = step(0.002, vLit) * step(vLit, uWinOn);
    vec3 wc = mix(vec3(1.0, 0.5, 0.18), vec3(1.0, 0.76, 0.4), fract(vLit * 53.0));
    totalEmissiveRadiance += wc * on * uWinGlow; }`);
    };
    this._registerWet();
    await this._streamTiles(this.index.spawn.x, this.index.spawn.z, true);
    this._cellLod(this.index.spawn.x, this.index.spawn.z, true); this._runJobs(1e9); this._updateTrees(this.index.spawn.x, this.index.spawn.z, true); this.props.update(this.tiles, this.index.spawn.x, this.index.spawn.z, this.L.lamp, this.L.car);
    this.stats.ms = Math.round(performance.now() - t0);
  }

  /** every big surface that should get darker and glossier in the rain: remembered with its dry values */
  _registerWet() {
    // how much each kind of surface changes when wet (darkening / roughness drop / reflection boost): roads shine, walls darken, grass hardly shines
    const KIND = { road: { dark: 0.30, rough: 0.50, env: 1.1 }, wall: { dark: 0.16, rough: 0.20, env: 0.30 }, grass: { dark: 0.30, rough: 0.08, env: 0.10 }, paint: { dark: 0.10, rough: 0.35, env: 0.8 } };
    const list = [[this.houseMat, KIND.wall], [this.groundMat, KIND.grass], [this.parkMat, KIND.grass], ...Object.values(this.roadMat).filter((m) => m && m.isMeshStandardMaterial && !m.polygonOffset).map((m) => [m, KIND.road]),
      [this.props.lampMat, KIND.paint], [this.props.carMat, KIND.paint]];   // lamp poles and the instanced parked cars get wet too
    for (const [m, k] of list) if (m && m.color) this._wetMats.push([m, { color: m.color.clone(), rough: m.roughness, env: m.envMapIntensity ?? 1 }, k]);
  }
  /** share of windows that are lit (0..1), called by WeatherSystem: dusk switches them on, late night most go dark again */
  setWindows(frac) { this.env.uWinOn.value = frac; }
  /** called every frame by WeatherSystem: wind drives the tree shader, wetness is applied only when it changed */
  setClimate({ wet = 0, wind = 0.25 } = {}) {
    this.env.uWind.value = wind;
    if (Math.abs(wet - this._wet) < 0.004) return;
    this._wet = wet;
    for (const [m, b, k] of this._wetMats) { m.color.copy(b.color).multiplyScalar(1 - k.dark * wet); m.roughness = b.rough * (1 - k.rough * wet); m.envMapIntensity = b.env * (1 + k.env * wet); }
  }

  _bb(pts, w) { let a = 1e9, b = 1e9, c = -1e9, d = -1e9; for (const p of pts) { a = Math.min(a, p[0]); c = Math.max(c, p[0]); b = Math.min(b, p[1]); d = Math.max(d, p[1]); } return [a - w, b - w, c + w, d + w]; }

  /* ------------------------------------------------------------ ground */
  _buildGround() {
    const dirt = this.lib.get('dirt'), grass = this.lib.get('grass'), I = this.index.splat;
    const splat = new THREE.TextureLoader().load(this.base + I.file);
    splat.flipY = false; splat.colorSpace = THREE.SRGBColorSpace; splat.generateMipmaps = false; splat.minFilter = THREE.LinearFilter; splat.magFilter = THREE.LinearFilter; splat.wrapS = splat.wrapT = THREE.ClampToEdgeWrapping;
    const mat = new THREE.MeshStandardMaterial({ map: dirt.map, roughness: 1, metalness: 0, color: 0xffffff });
    mat.userData.noShare = true; this.groundMat = mat;
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.uGrass = { value: grass.map }; sh.uniforms.uDirtN = { value: dirt.normalMap }; sh.uniforms.uGrassN = { value: grass.normalMap }; sh.uniforms.uPbr = this.env.uPbr; sh.uniforms.uSplat = { value: splat }; sh.uniforms.uSO = { value: new THREE.Vector4(I.x0, I.z0, I.w, I.h) };
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWp;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvWp = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
uniform sampler2D uGrass; uniform sampler2D uSplat; uniform vec4 uSO; varying vec3 vWp; uniform sampler2D uDirtN; uniform sampler2D uGrassN; uniform float uPbr;
${OZ_PERTURB}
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
  diffuseColor.rgb *= tint * clamp(luma / ref, 0.45, 2.2) * mott;
  // OZ-032: ground was one flat colour at eye level (GOKU audit). Add the scales a real lawn/field has: 3 m clumps, 80 cm tufts and
  // 15 cm grain, with warm dry patches and cool lush ones. The fine layers fade out with distance so they never shimmer.
  float fd = 1.0 - smoothstep(18.0, 70.0, distance(vWp, cameraPosition));
  float pa = vn(wp * 0.33) * 0.55 + vn(wp * 1.25 + 7.3) * 0.30 + (vn(wp * 6.1 + 3.1) * 0.6 + vn(wp * 13.0) * 0.4) * 0.15 * fd;
  vec3 lush = vec3(0.80, 0.96, 0.80), dry = vec3(1.10, 1.02, 0.82);
  vec3 vary = mix(lush, dry, smoothstep(0.34, 0.70, pa));
  diffuseColor.rgb *= mix(vec3(0.93 + 0.14 * pa), vary * (0.82 + 0.34 * pa), gr);
  diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722))), diffuseColor.rgb, 0.62) * vec3(1.04, 1.0, 0.88), gr);   // dusty lawn, not neon`)
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
  { // OZ-050 PBR: ground micro-relief (dirt / grass normal maps by the painted splat), fades out with distance
    float pkG = uPbr * (1.0 - smoothstep(30.0, 90.0, length(vViewPosition)));
    if (pkG > 0.01) { vec2 nuv = vWp.xz / 2.5; vec3 gn = mix(texture2D(uDirtN, nuv).xyz, texture2D(uGrassN, nuv).xyz, gr) * 2.0 - 1.0;
      normal = ozPerturb(-vViewPosition, normal, nuv, gn, 0.55 * pkG); }
  }`)
        .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
  roughnessFactor = clamp(roughnessFactor - 0.10 * (1.0 - gr) * (1.0 - smoothstep(30.0, 90.0, length(vViewPosition))), 0.6, 1.0);`);
    };
    // A single 14 km plane has huge triangles: their float32 depth interpolation error is centimetres, so the ground leaked over roads
    // (4 cm apart) at low camera angles. Use a 100 m grid patch that follows the camera instead (shader works in world coordinates).
    mat.polygonOffset = true; mat.polygonOffsetFactor = 1; mat.polygonOffsetUnits = 1;
    const g = new THREE.Mesh(new THREE.PlaneGeometry(3200, 3200, 32, 32), mat);
    g.rotation.x = -Math.PI / 2; g.position.set(0, -0.04, 0); g.receiveShadow = true; g.name = 'ground'; g.frustumCulled = false;
    this.groundMesh = g; this.group.add(g);
    this._splatPixels();   // read the painted colours now, so the first footsteps already know grass from dirt
  }

  _buildMaterials() {
    const L = (n, o = {}) => this.lib.get(n, o);
    this.roadMat = {
      asphalt_new: L('asphalt_new'), asphalt_worn: L('asphalt_worn'), concrete_pale: L('concrete_pale', { tint: 0xc6c4be }), gravel: L('gravel'), paving: L('paving', { tint: 0xc9b4a2 }), dirt: L('dirt'), grass: L('grass'),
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
    // trees planted in the raised (15 cm) median or on the raised paved footpath of a divided avenue stand on it, not 15 cm inside it (GOKU model_audit: 22 of 150 sampled trees sat 0.16 m low)
    t.treeY = new Float32Array(tj.t.length);
    for (let i = 0; i < tj.t.length; i++) { const x = tj.t[i][0], z = tj.t[i][1]; for (const r of this.divided) if (x > r.bb[0] && z > r.bb[1] && x < r.bb[2] && z < r.bb[3]) { const dd = nearestOnPolyline(r.sp, x, z).d, hw = r.w / 2; if (dd < 2.6 || (r.type !== 'highway' && dd > hw - 0.2 && dd < hw + 2.6)) { t.treeY[i] = MEDIAN_H; break; } } }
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
    t.props = roadProps(ix, iz, { roads: this.roads, tooClose: (x, z, self, m) => this._tooClose(x, z, self, m, hash) });
    const pc = t.props.cars;
    for (let i = 0; i < pc.length; i += 4) {   // parked cars are solid (physics + zombie/GOKU blockers), lamp poles are thin and only get a physics box
      const dm = CAR_DIMS[CAR_SETS[pc[i + 3]][0]], sd = [pc[i], 0.75, pc[i + 1], dm[0], 0.75, dm[1], pc[i + 2]]; solids.push(sd);
      const rad = dm[1] + 1; for (let a = Math.floor((pc[i] - rad) / 12); a <= Math.floor((pc[i] + rad) / 12); a++) for (let c = Math.floor((pc[i + 1] - rad) / 12); c <= Math.floor((pc[i + 1] + rad) / 12); c++) { const hk = a + ',' + c; let l = hash.get(hk); if (!l) hash.set(hk, (l = [])); l.push(sd); }
    }
    const pl = t.props.lamps; for (let i = 0; i < pl.length; i += 3) solids.push([pl[i], 1.5, pl[i + 1], 0.14, 1.5, 0.14, 0]);
    for (const pk of this.parkProps || []) {
      for (let i = 0; i < pk.lamps.length; i++) { const l = pk.lamps[i]; if (Math.floor(l[0] / TILE) === ix && Math.floor(l[1] / TILE) === iz) { pl.push(l[0], l[1], l[2]); solids.push([l[0], 1.5, l[1], 0.14, 1.5, 0.14, 0]); } }
      for (const sd of pk.solids) if (Math.floor(sd[0] / TILE) === ix && Math.floor(sd[2] / TILE) === iz) solids.push(sd);
    }
    // plot walls are solid (added AFTER the props were placed, so nothing that was laid out before moves); also in the blocker hash so zombies / GOKU / prop checks see them
    for (const b of tj.b) for (const sd of wallSolids(b, this.types[b[6]])) {
      solids.push(sd);
      const rad = Math.hypot(sd[3], sd[5]) + 1;
      for (let i = Math.floor((sd[0] - rad) / 12); i <= Math.floor((sd[0] + rad) / 12); i++) for (let j = Math.floor((sd[2] - rad) / 12); j <= Math.floor((sd[2] + rad) / 12); j++) { const hk = i + ',' + j; let l = hash.get(hk); if (!l) hash.set(hk, (l = [])); l.push(sd); }
    }
    this.stats.buildings += tj.b.length; this.stats.solids += solids.length;
    this.chunks.set(k, { solids, entries: null, cx: (ix + 0.5) * TILE, cz: (iz + 0.5) * TILE, hash });
    t.hash = hash;
    if (rb) t.road = this._roadMesh(rb);
    this.tiles.set(k, t); this._applyChanges(t);
    this._tf.x = this._tf.z = 1e9;   // a tile that arrives while the player stands still must get its trees / lamps / parked cars at once (found by GOKU: after a teleport the new tile stayed bare until the player moved 4 m)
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
        if (t.dead && t.dead.has(bi)) continue;
        const b = t.b[bi], type = this.types[b[6]];
        const g = buildHouse(type, { seed: b[7], lod: 0, w: b[3], d: b[4], floors: b[5], col: this._wall(type, b[7]), plot: !b[8] });
        m.compose(new THREE.Vector3(b[0], 0, b[1]), new THREE.Quaternion().setFromEuler(e.set(0, b[2], 0)), new THREE.Vector3(1, 1, 1)); g.applyMatrix4(m);
        if (!g.attributes.color) continue; list.push(g);
      }
      const g = list.length ? mergeGeos(list.map((q) => (q.index ? q.toNonIndexed() : q))) : null; for (const q of list) q.dispose();
      return g;
    }
    const out = new Out();
    for (const bi of cell.bs) { if (t.dead && t.dead.has(bi)) continue; const b = t.b[bi], type = this.types[b[6]]; simpleHouse(out, b, lod, type, this._wall(type, b[7]), this._roofHex(b[7])); }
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
    const hi = makeSpeciesGeos(0, { cards: true }), lo = makeSpeciesGeos(1);
    this.treeMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0, side: THREE.DoubleSide });
    // Leaves: near trees carry real leaf cards (small quads with a sprig texture, cut out in the shader) over a dark core, so the crown is made of
    // leaves with sky showing between them instead of a smooth ball. Far trees keep the plain clumps. Bark and blossom stay solid.
    const leafTex = makeLeafTexture(Math.min(8, this.renderer.capabilities.getMaxAnisotropy()));
    const leafCommon = `varying vec2 vLf; uniform sampler2D uLeaf;`;
    this.treeMat.onBeforeCompile = (sh) => {
      sh.uniforms.uLeaf = { value: leafTex };
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vTw; varying vec2 vLf;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvLf = uv; vTw = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;' + TREE_SWAY);
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime; uniform float uWind;');
      sh.uniforms.uTime = this.env.uTime; sh.uniforms.uWind = this.env.uWind;
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vTw; ${leafCommon}
float h31(vec3 p){ return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
float leafN(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(h31(i), h31(i + vec3(1, 0, 0)), f.x), mix(h31(i + vec3(0, 1, 0)), h31(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(h31(i + vec3(0, 0, 1)), h31(i + vec3(1, 0, 1)), f.x), mix(h31(i + vec3(0, 1, 1)), h31(i + vec3(1, 1, 1)), f.x), f.y), f.z); }`)
        .replace('#include <color_fragment>', `#include <color_fragment>
  if (vLf.x > 1.5) {
    vec4 lt = texture2D(uLeaf, vec2(vLf.x - 2.0, vLf.y));
    if (lt.a < 0.45) discard;
    diffuseColor.rgb *= 0.55 + 0.9 * lt.r;
  } else {
    float dV = length(vViewPosition);
    if (vColor.g > vColor.r * 1.04 && dV < 60.0) diffuseColor.rgb *= 0.78 + 0.34 * leafN(vTw * 6.0);   // core between the cards: mottled, darker
  }`);
    };
    // the sun's shadow map must cut the cards out too (otherwise every card casts a solid square)
    this.treeDepth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
    this.treeDepth.onBeforeCompile = (sh) => {
      sh.uniforms.uLeaf = { value: leafTex };
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vLf;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvLf = uv;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\n${leafCommon}`).replace('void main() {', 'void main() {\n  if (vLf.x > 1.5 && texture2D(uLeaf, vec2(vLf.x - 2.0, vLf.y)).a < 0.45) discard;');
    };
    this.pool = this.species.map((sp) => {
      const mk = (geo, cap, shadow) => { const m = new THREE.InstancedMesh(geo, this.treeMat, cap); m.count = 0; m.frustumCulled = false; m.castShadow = shadow; if (shadow && geo.attributes.uv) m.customDepthMaterial = this.treeDepth; m.name = 'trees_' + sp; this.group.add(m); return m; };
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
        m.compose(p.set(a[i], t.treeY[i / 5], a[i + 1]), q, s.set(sc, sc * (0.94 + ((i / 5) % 5) * 0.03), sc)); mesh.setMatrixAt(n, m);
        mesh.setColorAt(n, c.setHSL(0, 0, 0.84 + ((i / 5) % 9) * 0.02));
        if (near) nH[sp]++; else nL[sp]++;
      }
    }
    let th = 0, tl = 0;
    this.pool.forEach((P, i) => { P.hi.count = nH[i]; P.lo.count = nL[i]; P.hi.instanceMatrix.needsUpdate = true; P.lo.instanceMatrix.needsUpdate = true; if (P.hi.instanceColor) P.hi.instanceColor.needsUpdate = true; if (P.lo.instanceColor) P.lo.instanceColor.needsUpdate = true; th += nH[i]; tl += nL[i]; });
    this.stats.treesHi = th; this.stats.treesLo = tl;
  }

  /* ------------------------------------------------------------ parks, ponds, canal */
  _buildParks() {
    const I = this.index; this.parkProps = [];
    this.waterMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.06, metalness: 0.15, transparent: true, opacity: 0.88 });
    this.parkMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.94, metalness: 0 });
    // OZ-032: park paths/plaza were flat cream (vertex colour only). Paving joints + per-slab tone, only on the thin path layers (y < 12 cm).
    this.parkMat.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWp;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvWp = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vWp;
float ph(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }`)
        .replace('#include <color_fragment>', `#include <color_fragment>
  if (vWp.y < 0.12) {
    vec2 q = vWp.xz / 0.55; vec2 f = abs(fract(q) - 0.5); float j = smoothstep(0.455, 0.5, max(f.x, f.y));
    float fdp = 1.0 - smoothstep(14.0, 55.0, distance(vWp, cameraPosition));
    diffuseColor.rgb *= (0.90 + 0.20 * ph(floor(q))) * (1.0 - 0.34 * j * fdp) * (0.94 + 0.12 * ph(floor(vWp.xz * 9.0)) * fdp);
  }`);
    };
    const addMesh = (g, mat, name, shadow = false) => { if (!g) return; const m = new THREE.Mesh(g, mat); m.receiveShadow = true; m.castShadow = shadow; m.name = name; this.group.add(m); };
    for (const pk of I.parks || []) {
      if (pk.kind === 'water') { addMesh(waterPolygon(pk.pts, 0.0), this.waterMat, 'water_' + pk.id); continue; }
      const plan = parkPlan(pk); this.parkProps.push(plan);
      if (plan.out.P.length) addMesh(plan.out.geometry(), this.parkMat, 'park_' + pk.id, true);
      addMesh(waterDisc(plan.water, 0.67), this.waterMat, 'fountain_water_' + pk.id);
    }
    if (I.canal && I.canal.pts.length > 1) addMesh(waterRibbon(I.canal.pts, I.canal.w * 0.62, -0.012), this.waterMat, 'canal_water');
  }

  /** true when (x,z) is on another road, near the canal, or inside a building footprint (used to keep lamps and parked cars off them) */
  _tooClose(x, z, self, margin, hash) {
    for (const r of this.roads) {
      if (r === self) continue; const b = r.bb; if (x < b[0] - margin || x > b[2] + margin || z < b[1] - margin || z > b[3] + margin) continue;
      if (nearestOnPolyline(r.sp, x, z).d - r.w / 2 < margin) return true;
    }
    if (this.canalClearance(x, z) < 3) return true;
    const l = hash.get(Math.floor(x / 12) + ',' + Math.floor(z / 12));
    if (l) for (const [sx, , sz, hw, , hd, ry] of l) { const dx = x - sx, dz = z - sz, c = Math.cos(ry), s = Math.sin(ry), lx = dx * c - dz * s, lz = dx * s + dz * c; if (Math.abs(lx) < hw + 1.2 && Math.abs(lz) < hd + 1.2) return true; }
    return false;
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

  /**
   * OZ-053: what is under a foot at (x,z)? 'asphalt' | 'concrete' | 'gravel' | 'dirt' | 'grass' | 'puddle' | 'wood'.
   * Order: water (canal, ponds) -> road surface -> pavement edge of a road -> park lawn -> the painted ground colour (grass or dirt).
   * Used by the footstep sounds, and by anything that wants to leave marks that depend on the ground (tyre tracks, dust).
   */
  surfaceAt(x, z, y = 0) {
    if (y > 1.6) return 'concrete';                                    // on a roof or an upper floor
    const I = this.index;
    const rc = this.roadClearance(x, z);
    if (rc.road && rc.c < 0) return 'asphalt';                        // the road itself (also a bridge over the canal)
    if (this.canal.sp.length > 1 && this.canalClearance(x, z) < 0) return 'puddle';
    if (!this._parkBB) {
      this._parkBB = (I.parks || []).map((pk) => { let a = 1e9, b = 1e9, c = -1e9, d = -1e9; for (const p of pk.pts) { a = Math.min(a, p[0]); c = Math.max(c, p[0]); b = Math.min(b, p[1]); d = Math.max(d, p[1]); } return [a, b, c, d]; });
    }
    for (let i = 0; i < this._parkBB.length; i++) {
      const bb = this._parkBB[i]; if (x < bb[0] || x > bb[2] || z < bb[1] || z > bb[3]) continue;
      const pts = I.parks[i].pts; let inside = false;
      for (let a = 0, b = pts.length - 1; a < pts.length; b = a++) { const xi = pts[a][0], zi = pts[a][1], xj = pts[b][0], zj = pts[b][1]; if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) inside = !inside; }
      if (inside) return I.parks[i].kind === 'water' ? 'puddle' : 'grass';
    }
    if (rc.road && rc.c < 2.4) return rc.road.type === 'main' ? 'concrete' : 'gravel';   // the verge / pavement beside a road
    const px = this._splatPixels();
    if (px) {
      const S = I.splat, u = (x - S.x0) / S.w, v = (z - S.z0) / S.h;
      if (u >= 0 && u < 1 && v >= 0 && v < 1) { const k = (Math.floor(v * px.h) * px.w + Math.floor(u * px.w)) * 4; return px.d[k + 1] - px.d[k] > 8 ? 'grass' : 'dirt'; }
    }
    return 'grass';
  }
  /** the painted ground colours as plain pixels (read once, lazily; null where there is no canvas, e.g. in node tests) */
  _splatPixels() {
    if (this._splatPx !== undefined) return this._splatPx;
    this._splatPx = null;
    if (typeof document === 'undefined') return null;
    const img = new Image(); img.crossOrigin = 'anonymous';
    img.onload = () => {
      try { const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0); this._splatPx = { w: c.width, h: c.height, d: g.getImageData(0, 0, c.width, c.height).data }; } catch (e) { this._splatPx = null; this._splatFailed = true; }
    };
    img.src = this.base + this.index.splat.file; this._splatLoading = true;
    return null;
  }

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

  /** Houses within r metres of (x,z) with the way to the front door: `route` = points from the street to the door (through the gate of a
   *  walled compound: gate outside, gate inside, door); doorX/doorZ = the last point. The door is drawn in the middle window slot of the
   *  +z face (see simpleHouse). Used by the townsfolk: at night they walk to their door and go inside. Only loaded tiles are searched. */
  homesNear(x, z, r) {
    const ix = Math.floor(x / TILE), iz = Math.floor(z / TILE), out = [];
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
      const t = this.tiles.get(key(ix + a, iz + b)); if (!t) continue;
      for (let i = 0; i < t.b.length; i++) {
        if (t.dead && t.dead.has(i)) continue;
        const q = t.b[i], type = this.types[q[6]]; if (type === 'farm_shed' || type === 'grey_structure') continue;
        const d = Math.hypot(q[0] - x, q[1] - z); if (d > r) continue;
        const ry = q[2], w = q[3], dd = q[4], hd = dd / 2, sn = Math.sin(ry), cs = Math.cos(ry);
        const world = (lx, lz) => ({ x: q[0] + lx * cs + lz * sn, z: q[1] - lx * sn + lz * cs });
        const nWin = Math.max(1, Math.round(w / 3.2)), step = w / nWin, doorLX = -w / 2 + step * (Math.floor(nWin / 2) + 0.5);
        const door = world(doorLX, hd + 1.2), route = [];
        const g = WALLED[type];
        if (g !== undefined && !q[8]) { const gu = -w / 2 + g, z1 = hd + 2.4; route.push(world(gu, z1 + 1.8), world(gu, z1 - 0.9)); }
        route.push(door);
        out.push({ id: t.k + ':' + i, x: q[0], z: q[1], yaw: ry, w, d: dd, floors: q[5], type, doorX: door.x, doorZ: door.z, route, walled: route.length > 1, dist: d });
      }
    }
    return out.sort((p, q) => p.dist - q.dist);
  }

  /* ------------------------------------------------------------ demolish / redesign (a house can be blown up or rebuilt while the game runs) */
  _house(id) { const [k, i] = String(id).split(':'); const t = this.tiles.get(k); if (!t) return null; const bi = +i, b = t.b[bi]; return b ? { t, bi, b } : null; }
  _heightOf(b) { const type = this.types[b[6]]; return HEIGHT_FLOORS(type, b[5]) + (PITCHED.has(type) ? 1.6 : 0); }
  _findBodySolid(t, b) { const ch = this.chunks.get(t.k); return ch ? ch.solids.find((sd) => Math.abs(sd[0] - b[0]) < 1e-6 && Math.abs(sd[2] - b[1]) < 1e-6 && Math.abs(sd[3] - b[3] / 2) < 1e-6 && Math.abs(sd[5] - b[4] / 2) < 1e-6 && sd[1] > 0.5) : null; }
  _dropBodySolid(t, b) {
    const ch = this.chunks.get(t.k), sd = this._findBodySolid(t, b); if (!ch || !sd) return false;
    ch.solids.splice(ch.solids.indexOf(sd), 1); for (const l of t.hash.values()) { const i = l.indexOf(sd); if (i >= 0) l.splice(i, 1); }
    if (ch.entries) { for (const e of ch.entries) this.physics.removeEntry(e); ch.entries = null; }     // update() makes the colliders again from the shorter list
    return true;
  }
  _addBodySolid(t, b) {
    const ch = this.chunks.get(t.k); if (!ch) return; const H = this._heightOf(b), sd = [b[0], H / 2, b[1], b[3] / 2, H / 2, b[4] / 2, b[2]]; ch.solids.push(sd);
    const rad = Math.hypot(b[3], b[4]) / 2 + 2.6;
    for (let i = Math.floor((b[0] - rad) / 12); i <= Math.floor((b[0] + rad) / 12); i++) for (let j = Math.floor((b[1] - rad) / 12); j <= Math.floor((b[1] + rad) / 12); j++) { const hk = i + ',' + j; let l = t.hash.get(hk); if (!l) t.hash.set(hk, (l = [])); l.push(sd); }
    if (ch.entries) { for (const e of ch.entries) this.physics.removeEntry(e); ch.entries = null; }
  }
  _rebuildCellOf(t, bi) {
    for (const c of t.cells.values()) if (c.bs.includes(bi)) {
      if (c.lod < 0) return; this._demN = (this._demN || 0) + 1; const jk = t.k + '|dem' + this._demN; this.queued.add(jk); this.jobs.unshift({ t, cell: c, lod: c.lod, jk, d: 0 }); return;
    }
  }
  /** blow a house up: it leaves the picture and the collision list at once; returns what the effects need (centre, size, height) */
  demolish(id) {
    const h = this._house(id); if (!h || (h.t.dead && h.t.dead.has(h.bi))) return null; const { t, bi, b } = h;
    const info = { id, x: b[0], z: b[1], yaw: b[2], w: b[3], d: b[4], floors: b[5], type: this.types[b[6]], height: this._heightOf(b) };
    (t.dead || (t.dead = new Set())).add(bi); this._dropBodySolid(t, b); this._rebuildCellOf(t, bi); this.worldVersion = (this.worldVersion || 0) + 1;
    this.changes.set(id, { dead: true }); this._saveChanges();
    return info;
  }
  /** give a destroyed (or standing) house a new look: other floor count, colour and roof */
  redesign(id) {
    const h = this._house(id); if (!h) return null; const { t, bi, b } = h, wasDead = !!(t.dead && t.dead.has(bi));
    if (!wasDead) this._dropBodySolid(t, b);
    const old = { floors: b[5], seed: b[7] }, r = Math.random();
    b[5] = Math.max(1, Math.min(4, b[5] + (r < 0.4 ? 1 : r < 0.75 ? -1 : 0))); b[7] = (Math.imul(b[7] | 0, 7919) + 104729 + Math.floor(Math.random() * 90000)) % 1000003;
    if (t.dead) t.dead.delete(bi); this._addBodySolid(t, b); this._rebuildCellOf(t, bi); this.worldVersion = (this.worldVersion || 0) + 1;
    this.changes.set(id, { floors: b[5], seed: b[7] }); this._saveChanges();
    return { id, x: b[0], z: b[1], yaw: b[2], w: b[3], d: b[4], floors: b[5], type: this.types[b[6]], height: this._heightOf(b), was: old };
  }
  _saveChanges() { try { const o = {}; for (const [k, v] of this.changes) o[k] = v; localStorage.setItem('oz_world_changes_v1', JSON.stringify(o)); } catch (_) { /* ignore */ } }
  /** a tile that streams in again gets its earlier changes back */
  _applyChanges(t) {
    if (!this.changes.size) return; const pre = t.k + ':';
    for (const [id, c] of this.changes) {
      if (!id.startsWith(pre)) continue; const bi = +id.slice(pre.length), b = t.b[bi]; if (!b) continue;
      this._dropBodySolid(t, b);
      if (c.dead) { (t.dead || (t.dead = new Set())).add(bi); continue; }
      if (c.floors) b[5] = c.floors; if (c.seed) b[7] = c.seed; this._addBodySolid(t, b);
    }
  }
  isDestroyed(id) { const h = this._house(id); return !!(h && h.t.dead && h.t.dead.has(h.bi)); }

  /* ------------------------------------------------------------ per frame */
  /** Flat ground/road surfaces mirror the sky at grazing angles (asphalt looked like the tan horizon). Give them their own, weaker
   *  environment response: material.envMap + envMapIntensity follow scene.environmentIntensity (weather/night) * 0.35. */
  _tuneEnv() {
    const sc = this.scene; if (!sc.environment) return; const k = (sc.environmentIntensity ?? 1) * (0.35 + 0.5 * (sc.userData.twilightGlow || 0));
    const list = [this.groundMat, ...Object.values(this.roadMat || {})];
    for (const m of list) { if (!m) continue; if (m.envMap !== sc.environment) { m.envMap = sc.environment; m.needsUpdate = true; } m.envMapIntensity = k; }
  }

  update(dt, focus) {
    if (!focus) return;
    if (this.groundMesh) { this.groundMesh.position.x = Math.round(focus.x / 100) * 100; this.groundMesh.position.z = Math.round(focus.z / 100) * 100; }
    this._t -= dt; this._tt -= dt; this.env.uTime.value += dt;
    if (this._t <= 0) {
      this._t = 0.3; this._streamTiles(focus.x, focus.z).catch((e) => console.warn('[CityV2] stream', e)); this._tuneEnv();
      if (Math.hypot(focus.x - this._tf.x, focus.z - this._tf.z) > 3 || this.jobs.length === 0) { this._cellLod(focus.x, focus.z); }
      // roads of far tiles are hidden (less overdraw / draw calls)
      for (const t of this.tiles.values()) if (t.road) { const d = Math.hypot((t.ix + 0.5) * TILE - focus.x, (t.iz + 0.5) * TILE - focus.z) - TILE * 0.7; const v = d < this.L.road; if (v !== t.roadVisible) { t.roadVisible = v; t.road.visible = v; } }
    }
    if (this._tt <= 0 && Math.hypot(focus.x - this._tf.x, focus.z - this._tf.z) > 4) { this._tt = 0.35; this._tf.x = focus.x; this._tf.z = focus.z; this._updateTrees(focus.x, focus.z); const pr = this.props.update(this.tiles, focus.x, focus.z, this.L.lamp, this.L.car); this.stats.lamps = pr.lamps; this.stats.parked = pr.cars; }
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
    return { tier: this.tier?.name, tiles: this.tiles.size, cellsLod: l, jobs: this.jobs.length, treesHi: this.stats.treesHi, treesLo: this.stats.treesLo, lamps: this.stats.lamps, parked: this.stats.parked, buildings: this.stats.buildings, solids: this.stats.solids, buildMs: this.stats.ms };
  }
}
