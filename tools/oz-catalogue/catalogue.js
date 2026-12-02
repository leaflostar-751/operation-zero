// Contact-sheet viewer for procedural assets. Open  /tools/oz-catalogue/index.html?set=trees&cols=6&cell=300
//   set = trees | houses | cars       view = 0 (front 3/4) | 1 (back 3/4) | 2 (side)     ?only=neem,mango
// window.__done is set to true once the sheet is drawn (used by render.mjs).
import * as THREE from 'three';
import { makeTreeGeos, makeTreeMaterial } from '../../src/world/Trees.js';
import { SPECIES_META } from '../../src/world/TreeSpecies.js';

const Q = new URLSearchParams(location.search);
const SET = Q.get('set') || 'trees', COLS = +(Q.get('cols') || 6), CELL = +(Q.get('cell') || 300), VIEW = +(Q.get('view') || 0);
const only = Q.get('only') ? Q.get('only').split(',') : null;
const LOD = +(Q.get('lod') || 0);

const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(1);
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.0;
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0xa9c3d8);
scene.add(new THREE.HemisphereLight(0xdfeaff, 0x6b5f45, 1.15));
const sun = new THREE.DirectionalLight(0xfff0d8, 2.6);
sun.position.set(-30, 45, 28); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -26, right: 26, top: 26, bottom: -26, near: 1, far: 140 }); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.04;
scene.add(sun, sun.target);
const ground = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), new THREE.MeshStandardMaterial({ color: 0x8a8068, roughness: 1 }));
ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);
// 2 m grid ticks + human figure (1.75 m) for scale
const grid = new THREE.GridHelper(80, 40, 0x00000, 0x00000); grid.material.opacity = 0.12; grid.material.transparent = true; grid.position.y = 0.01; scene.add(grid);
const human = new THREE.Group();
{
  const m = new THREE.MeshStandardMaterial({ color: 0xd24a2f, roughness: 0.8 });
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.22, 1.0, 3, 8), m); body.position.y = 1.0; body.castShadow = true;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 8), new THREE.MeshStandardMaterial({ color: 0xc89870 })); head.position.y = 1.68; head.castShadow = true;
  human.add(body, head);
}

const items = [];   // {name, group, size, camDist}
async function collectItems() {
  if (SET === 'trees') {
    const t0 = performance.now(); const geos = makeTreeGeos(LOD), mat = makeTreeMaterial(); window.__treeBuildMs = Math.round(performance.now() - t0);
    const kinds = Object.keys(geos).filter((k) => !only || only.includes(k));
    for (const k of kinds) {
      const g = new THREE.Group(); const mesh = new THREE.Mesh(geos[k], mat); mesh.castShadow = true; g.add(mesh);
      const meta = SPECIES_META[k]; const tris = geos[k].attributes.position.count / 3;
      items.push({ name: (meta ? meta.name : k) + '  [' + k + ']', sub: Math.round(tris) + ' tris', group: g, size: meta ? Math.max(meta.h, meta.w * 0.8) : 9 });
    }
  } else if (SET === 'houses') {
    const mod = await import('../../src/world/HouseKit.js');
    for (const it of mod.catalogue(LOD)) if (!only || only.includes(it.id)) items.push({ name: it.name + '  [' + it.id + ']', sub: it.sub, group: it.group, size: it.size });
  } else if (SET === 'materials') {
    const { loadMaterialLibrary } = await import('../../src/world/Materials.js');
    const lib = await loadMaterialLibrary(Q.get('tex') || '/__tex/');
    for (const name of lib.names) {
      if (only && !only.includes(name)) continue;
      const info = lib.manifest[name], g = new THREE.Group();
      const slab = new THREE.Mesh(new THREE.BoxGeometry(5, 0.3, 5), lib.get(name, info.tint ? { tint: 0xd9c19a } : {}));
      const mt = lib.get(name, info.tint ? { tint: 0xd9c19a } : {}); const rep = 5 / info.tile; for (const t of [mt.map, mt.normalMap, mt.aoMap]) t.repeat.set(rep, rep);
      slab.position.y = 0.15; slab.castShadow = true; slab.receiveShadow = true;
      const ball = new THREE.Mesh(new THREE.SphereGeometry(1.0, 48, 32), lib.get(name, info.tint ? { tint: 0xd9c19a } : {})); ball.position.set(0, 1.4, 0); ball.castShadow = true;
      g.add(slab, ball);
      items.push({ name: name, sub: info.note + '  tile ' + info.tile + ' m', group: g, size: 5 });
    }
  } else if (SET === 'cars') {
    const mod = await import('../../src/vehicles/CarKit.js');
    for (const it of mod.catalogue(LOD)) if (!only || only.includes(it.id)) items.push({ name: it.name + '  [' + it.id + ']', sub: it.sub, group: it.group, size: it.size });
  }
}
await collectItems();

const rows = Math.ceil(items.length / COLS);
const W = COLS * CELL, H = rows * CELL;
renderer.setSize(W, H);
renderer.setScissorTest(true);
const cam = new THREE.PerspectiveCamera(30, 1, 0.5, 400);
const label = document.createElement('canvas'); label.width = W; label.height = H; label.style.cssText = 'position:fixed;left:0;top:0;pointer-events:none';
document.body.appendChild(label);
const lg = label.getContext('2d');
const hud = document.getElementById('hud'); hud.textContent = '';

renderer.render(scene, cam); // warm up
items.forEach((it, i) => {
  const col = i % COLS, row = Math.floor(i / COLS);
  const x = col * CELL, y = (rows - 1 - row) * CELL;
  scene.add(it.group);
  const box = new THREE.Box3().setFromObject(it.group), c = box.getCenter(new THREE.Vector3()), s = box.getSize(new THREE.Vector3());
  const R = Math.max(s.y * 1.05, Math.hypot(s.x, s.z) * 0.8, it.size * 0.6);
  const az = [0.62, 0.62 + Math.PI, Math.PI / 2][VIEW] ?? 0.62, el = [0.2, 0.2, 0.1][VIEW] ?? 0.2;
  const dist = R * 2.75;
  cam.position.set(c.x + Math.sin(az) * dist * Math.cos(el), c.y + dist * Math.sin(el) + s.y * 0.05, c.z + Math.cos(az) * dist * Math.cos(el));
  cam.lookAt(c.x, box.min.y + s.y * 0.42, c.z);
  cam.updateProjectionMatrix();
  const sa = Math.atan2(cam.position.x - c.x, cam.position.z - c.z) + 0.7; sun.target.position.set(c.x, 0, c.z); sun.position.set(c.x + Math.sin(sa) * 36, 46, c.z + Math.cos(sa) * 36);
  human.position.set(box.max.x + 1.5, 0, box.max.z * 0.2 + 1.2); scene.add(human);
  renderer.setViewport(x, y, CELL, CELL); renderer.setScissor(x, y, CELL, CELL);
  renderer.render(scene, cam);
  scene.remove(it.group); scene.remove(human);
  lg.fillStyle = 'rgba(10,20,30,.62)'; lg.fillRect(x, (row) * CELL, CELL, 34);
  lg.fillStyle = '#fff'; lg.font = 'bold 14px sans-serif'; lg.fillText(it.name, x + 8, row * CELL + 16);
  lg.fillStyle = '#cfe3f5'; lg.font = '12px sans-serif'; lg.fillText((it.sub || '') + '   (red = 1.75 m person)', x + 8, row * CELL + 30);
});
window.__done = true; window.__items = items.map((i) => i.name);
