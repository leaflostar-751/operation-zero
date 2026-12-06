import * as THREE from 'three';
import { Out, rgb, lin, makeLocal } from './OutBuilder.js';
import { buildCar, PAINTS } from '../vehicles/CarKit.js';

/**
 * Street life for the generated map (CityV2): lamp posts along the avenues/streets, parked cars at the kerb (CarKit, instanced),
 * and park furniture (paths, benches, lamps, fountains, ponds). Everything is derived from the road polylines / park polygons that
 * the exporter already writes, so no extra data is needed per tile.
 */
const TILE = 250;
const hashI = (n) => { n = (n ^ 61) ^ (n >>> 16); n = (n + (n << 3)) | 0; n ^= n >>> 4; n = Math.imul(n, 0x27d4eb2d); n ^= n >>> 15; return (n >>> 0) / 4294967296; };

/* ------------------------------------------------------------------ geometry */
export function lampGeometry() {
  const o = new Out(), L = makeLocal(o, 0, 0, 0, 0), pole = lin(rgb(0x5a5e63)), head = lin(rgb(0x2d3034)), lens = lin(rgb(0xfff0c4));
  L.cyl(0, 0, 0, 0.17, 0.17, 0.35, pole, 8); L.cyl(0, 0.35, 0, 0.09, 0.055, 7.0, pole, 8);
  L.box(-0.04, 7.1, 0, 0.04, 7.22, 1.9, pole, 15, true);                       // arm (towards +z = the road)
  L.box(-0.2, 7.0, 1.6, 0.2, 7.2, 2.4, head, 15, true);                        // lamp head
  L.quad([-0.17, 6.998, 1.65], [0.17, 6.998, 1.65], [0.17, 6.998, 2.35], [-0.17, 6.998, 2.35], [0, -1, 0], lens);
  return o.geometry();
}

function benchAt(L) {
  const wood = lin(rgb(0x7a5a3a)), iron = lin(rgb(0x2a2c2f));
  L.box(-0.8, 0.43, -0.22, 0.8, 0.49, 0.22, wood, 15, true);                   // seat
  L.box(-0.8, 0.52, -0.25, 0.8, 0.92, -0.2, wood, 15, true);                   // back
  for (const sx of [-0.72, 0.72]) { L.box(sx - 0.04, 0, -0.22, sx + 0.04, 0.43, 0.22, iron, 15, true); L.box(sx - 0.04, 0.43, -0.27, sx + 0.04, 0.92, -0.2, iron, 15, true); }
}

function ribbon(out, pts, width, y, col, closed = false) {
  const n = pts.length, hw = width / 2, up = [0, 1, 0];
  const edge = (i) => { const a = pts[(i - 1 + n) % n], b = pts[(i + 1) % n], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1; return [-dz / l * hw, dx / l * hw]; };
  const m = closed ? n : n - 1;
  for (let i = 0; i < m; i++) {
    const j = (i + 1) % n, e0 = edge(i), e1 = edge(j);
    const A = [pts[i][0] + e0[0], y, pts[i][1] + e0[1]], B = [pts[i][0] - e0[0], y, pts[i][1] - e0[1]], C = [pts[j][0] - e1[0], y, pts[j][1] - e1[1]], D = [pts[j][0] + e1[0], y, pts[j][1] + e1[1]];
    const cr = (B[1] - A[1]) * (C[2] - A[2]) - (B[2] - A[2]) * (C[1] - A[1]), cy = (B[2] - A[2]) * (C[0] - A[0]) - (B[0] - A[0]) * (C[2] - A[2]);
    if (cy >= 0) { out.tri(A, B, C, up, col); out.tri(A, C, D, up, col); } else { out.tri(A, C, B, up, col); out.tri(A, D, C, up, col); }
    void cr;
  }
}

/** one park: ring path + cross paths, benches, lamp positions, fountains. Returns {out, lamps:[x,z,rot], solids, water:[[x,z,r]]} */
export function parkPlan(park, seed = 1) {
  const pts = park.pts, out = new Out(), lamps = [], solids = [], water = [];
  let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (const p of pts) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); z0 = Math.min(z0, p[1]); z1 = Math.max(z1, p[1]); }
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, a = (x1 - x0) / 2, b = (z1 - z0) / 2;
  if (Math.min(a, b) < 18) return { out, lamps, solids, water };
  const path = lin(rgb(0x9d917a)), edge = lin(rgb(0x6f695d));
  const S = 0.78, ring = []; const N = 64;
  for (let i = 0; i < N; i++) { const t = (i / N) * Math.PI * 2; ring.push([cx + Math.cos(t) * a * S, cz + Math.sin(t) * b * S]); }
  ribbon(out, ring, 3.4, 0.05, edge, true); ribbon(out, ring, 2.6, 0.065, path, true);
  const big = Math.min(a, b) > 38;
  if (big) {
    ribbon(out, [[cx - a * S, cz], [cx + a * S, cz]], 2.6, 0.065, path); ribbon(out, [[cx, cz - b * S], [cx, cz + b * S]], 2.6, 0.065, path);
    const plaza = []; for (let i = 0; i < 24; i++) { const t = (i / 24) * Math.PI * 2; plaza.push([cx + Math.cos(t) * 5.2, cz + Math.sin(t) * 5.2]); }
    for (let i = 0; i < 24; i++) { const j = (i + 1) % 24; out.tri([cx, 0.07, cz], [plaza[j][0], 0.07, plaza[j][1]], [plaza[i][0], 0.07, plaza[i][1]], [0, 1, 0], path); }
  }
  // benches + lamps along the ring (arc length)
  const per = Math.PI * (3 * (a * S + b * S) - Math.sqrt((3 * a * S + b * S) * (a * S + 3 * b * S))), nb = Math.max(6, Math.round(per / 20));
  for (let i = 0; i < nb; i++) {
    const t = ((i + 0.5) / nb) * Math.PI * 2, px = cx + Math.cos(t) * a * S, pz = cz + Math.sin(t) * b * S;
    const nx = Math.cos(t) / a, nz = Math.sin(t) / b, nl = Math.hypot(nx, nz) || 1;       // outward normal of the ellipse
    const ox = nx / nl, oz = nz / nl;
    if (i % 2 === 0) { const L = makeLocal(out, px - ox * 2.3, 0, pz - oz * 2.3, Math.atan2(ox, oz)); benchAt(L); }     // bench on the lawn side, facing the path
    else { lamps.push([px - ox * 1.9, pz - oz * 1.9, Math.atan2(ox, oz)]); }                                          // lamp arm points to the path
  }
  // fountains on the long axis
  const stone = lin(rgb(0xb9b4a8)), dark = lin(rgb(0x8f8a7e));
  const fountain = (fx, fz) => {
    const L = makeLocal(out, fx, 0, fz, 0);
    L.cyl(0, 0, 0, 3.5, 3.5, 0.6, dark, 20); L.cyl(0, 0.6, 0, 3.3, 3.3, 0.05, stone, 20);
    L.cyl(0, 0.62, 0, 0.55, 0.4, 1.5, stone, 10); L.cyl(0, 2.1, 0, 0.5, 1.3, 0.35, stone, 14); L.cyl(0, 2.45, 0, 0.2, 0.2, 0.9, stone, 8); L.cyl(0, 3.3, 0, 0.1, 0.55, 0.25, stone, 10);
    solids.push([fx, 0.4, fz, 2.9, 0.4, 2.9, 0]); water.push([fx, fz, 3.0]);
  };
  if (big) { const k = b > a ? [0, 1] : [1, 0]; fountain(cx + k[0] * a * 0.45, cz + k[1] * b * 0.45); fountain(cx - k[0] * a * 0.45, cz - k[1] * b * 0.45); }
  return { out, lamps, solids, water };
}

export function waterDisc(list, y = 0.66, seg = 24) {
  const out = new Out(), c = [0.2, 0.42, 0.5];
  for (const [x, z, r] of list) for (let i = 0; i < seg; i++) { const a0 = (i / seg) * Math.PI * 2, a1 = ((i + 1) / seg) * Math.PI * 2; out.tri([x, y, z], [x + Math.cos(a1) * r, y, z + Math.sin(a1) * r], [x + Math.cos(a0) * r, y, z + Math.sin(a0) * r], [0, 1, 0], c); }
  return out.P.length ? out.geometry() : null;
}
export function waterPolygon(pts, y = 0.03) {
  const out = new Out(), c = [0.18, 0.34, 0.36]; let cx = 0, cz = 0; for (const p of pts) { cx += p[0]; cz += p[1]; } cx /= pts.length; cz /= pts.length;
  for (let i = 0; i < pts.length; i++) { const j = (i + 1) % pts.length; const A = [cx, y, cz], B = [pts[j][0], y, pts[j][1]], C = [pts[i][0], y, pts[i][1]]; const cy = (B[2] - A[2]) * (C[0] - A[0]) - (B[0] - A[0]) * (C[2] - A[2]); if (cy >= 0) out.tri(A, B, C, [0, 1, 0], c); else out.tri(A, C, B, [0, 1, 0], c); }
  return out.geometry();
}

/* ------------------------------------------------------------------ road side props (per tile, at load time) */
export const CAR_SETS = [['hatch', PAINTS.silver], ['sedan', PAINTS.white], ['sedan', PAINTS.grey], ['suv', PAINTS.black], ['suv', PAINTS.maroon], ['pickup', PAINTS.beige], ['van', PAINTS.white], ['hatch', PAINTS.red]];
export const CAR_DIMS = { hatch: [0.74, 1.73], sedan: [0.9, 2.25], suv: [0.93, 2.4], pickup: [0.93, 2.65], van: [0.94, 2.65] };

/** returns {lamps: [x,z,rot,...], cars: [x,z,rot,set,...]} for the tile; `ctx.roads` are the city roads, `ctx.tooClose(x,z,self,margin)` tells if another road/canal is near. */
export function roadProps(ix, iz, ctx) {
  const lamps = [], cars = [], X0 = ix * TILE, Z0 = iz * TILE;
  for (const r of ctx.roads) {
    const bb = r.bb; if (bb[2] < X0 - 4 || bb[0] > X0 + TILE + 4 || bb[3] < Z0 - 4 || bb[1] > Z0 + TILE + 4) continue;
    if (r.type === 'highway' || r.w < 5.5) continue;
    const pts = r.sp, main = r.type === 'main', hw = r.w / 2, step = main ? 34 : 46, cstep = 29;
    let acc = 0, nextL = (hashI(r.id.length * 91 + ix * 7 + iz * 13) * step) % step, nextC = hashI(r.id.length * 53 + ix) * cstep, side = 1, k = 0;
    for (let i = 0; i < pts.length - 1; i++) {
      const ax = pts[i][0], az = pts[i][1], dx = pts[i + 1][0] - ax, dz = pts[i + 1][1] - az, len = Math.hypot(dx, dz); if (len < 1e-6) continue;
      const tx = dx / len, tz = dz / len, nx = tz, nz = -tx;                       // right-hand normal
      while (nextL < acc + len || nextC < acc + len) {
        const isLamp = nextL <= nextC, s = (isLamp ? nextL : nextC) - acc, x = ax + tx * s, z = az + tz * s;
        if (isLamp) nextL += step; else nextC += cstep;
        if (x < X0 || x >= X0 + TILE || z < Z0 || z >= Z0 + TILE) continue;
        if (isLamp) {
          side = -side; const off = hw + 0.7, px = x + nx * off * side, pz = z + nz * off * side;
          if (ctx.tooClose(px, pz, r, 2.2)) continue;
          lamps.push(px, pz, Math.atan2(-nx * side, -nz * side));                    // arm points back at the road
        } else {
          const h = hashI(Math.floor(x * 3.1) * 7 + Math.floor(z * 2.3) * 11 + k++);
          if (h > 0.34 || (main && h > 0.12)) continue;
          const sd = h < 0.17 ? 1 : -1, off = hw - 1.35, px = x + nx * off * sd, pz = z + nz * off * sd;
          if (ctx.tooClose(px, pz, r, hw + 9)) continue;
          const rev = hashI(Math.floor(px * 5.7) + Math.floor(pz * 3.9)) < 0.5, ang = Math.atan2(tx, tz) + (rev ? Math.PI : 0);
          cars.push(px, pz, ang, Math.floor(hashI(Math.floor(px * 1.3) * 5 + Math.floor(pz * 1.7)) * CAR_SETS.length) % CAR_SETS.length);
        }
      }
      acc += len;
    }
  }
  return { lamps, cars };
}

/* ------------------------------------------------------------------ instanced pools */
export class PropPools {
  constructor(group) {
    this.group = group;
    const lg = lampGeometry();
    this.lampMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.5 });
    this.lamp = new THREE.InstancedMesh(lg, this.lampMat, 420); this.lamp.count = 0; this.lamp.frustumCulled = false; this.lamp.castShadow = false; this.lamp.name = 'lamps'; group.add(this.lamp);
    // night look (GOKU found v2 lamps dead at night: nothing glowed, nights were near black): glowing lens + soft light pool on the ground.
    // No real lights (too costly on a phone); WeatherSystem drives setNight(0..1).
    this.bulbMat = new THREE.MeshStandardMaterial({ color: 0xfff2d0, emissive: 0xffd49a, emissiveIntensity: 0 });
    this.bulb = new THREE.InstancedMesh(new THREE.BoxGeometry(0.4, 0.05, 0.7).translate(0, 6.97, 2.0), this.bulbMat, 420); this.bulb.count = 0; this.bulb.frustumCulled = false; this.bulb.visible = false; this.bulb.name = 'lamp_bulbs'; group.add(this.bulb);
    const pc = document.createElement('canvas'); pc.width = pc.height = 128;
    const px = pc.getContext('2d'), gr = px.createRadialGradient(64, 64, 2, 64, 64, 64);
    gr.addColorStop(0, 'rgba(255,214,150,0.85)'); gr.addColorStop(0.45, 'rgba(255,190,110,0.30)'); gr.addColorStop(1, 'rgba(255,170,90,0)');
    px.fillStyle = gr; px.fillRect(0, 0, 128, 128);
    const poolTex = new THREE.CanvasTexture(pc); poolTex.colorSpace = THREE.SRGBColorSpace;
    this.poolMat = new THREE.MeshBasicMaterial({ map: poolTex, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    this.pool = new THREE.InstancedMesh(new THREE.PlaneGeometry(15, 15).rotateX(-Math.PI / 2).translate(0, 0.2, 2.0), this.poolMat, 420); this.pool.count = 0; this.pool.frustumCulled = false; this.pool.visible = false; this.pool.renderOrder = 5; this.pool.name = 'lamp_pools'; group.add(this.pool);
    this.carMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4, metalness: 0.3 });
    this.cars = CAR_SETS.map(([type, paint]) => { const m = new THREE.InstancedMesh(buildCar(type, { paint, lod: 1 }), this.carMat, 40); m.count = 0; m.frustumCulled = false; m.castShadow = false; m.receiveShadow = true; m.name = 'parked_' + type; group.add(m); return { type, mesh: m }; });
    this._m = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._e = new THREE.Euler(); this._p = new THREE.Vector3(); this._s = new THREE.Vector3(1, 1, 1);
  }
  /** 0 = day, 1 = dark: lens glows and the light pools fade in; both meshes are hidden (no draw calls) in daylight */
  setNight(L) { this.bulbMat.emissiveIntensity = L * 3.2; this.poolMat.opacity = L * 0.75; this.bulb.visible = this.pool.visible = L > 0.02; }
  update(tiles, fx, fz, lampR, carR) {
    const m = this._m, q = this._q, e = this._e, p = this._p, s = this._s; let nl = 0; const nc = this.cars.map(() => 0);
    for (const t of tiles.values()) {
      const pr = t.props; if (!pr) continue;
      if (Math.abs((t.ix + 0.5) * TILE - fx) > TILE * 0.71 + lampR || Math.abs((t.iz + 0.5) * TILE - fz) > TILE * 0.71 + lampR) continue;
      const L = pr.lamps;
      for (let i = 0; i < L.length && nl < 420; i += 3) { const dx = L[i] - fx, dz = L[i + 1] - fz; if (dx * dx + dz * dz > lampR * lampR) continue; q.setFromEuler(e.set(0, L[i + 2], 0)); m.compose(p.set(L[i], 0, L[i + 1]), q, s); this.lamp.setMatrixAt(nl++, m); }
      const C = pr.cars;
      for (let i = 0; i < C.length; i += 4) { const dx = C[i] - fx, dz = C[i + 1] - fz, k = C[i + 3]; if (dx * dx + dz * dz > carR * carR || nc[k] >= 40) continue; q.setFromEuler(e.set(0, C[i + 2], 0)); m.compose(p.set(C[i], 0, C[i + 1]), q, s); this.cars[k].mesh.setMatrixAt(nc[k]++, m); }
    }
    this.lamp.count = nl; this.lamp.instanceMatrix.needsUpdate = true;
    this.bulb.count = this.pool.count = nl; for (let i = 0; i < nl; i++) { this.lamp.getMatrixAt(i, m); this.bulb.setMatrixAt(i, m); this.pool.setMatrixAt(i, m); } this.bulb.instanceMatrix.needsUpdate = this.pool.instanceMatrix.needsUpdate = true;
    this.cars.forEach((c, i) => { c.mesh.count = nc[i]; c.mesh.instanceMatrix.needsUpdate = true; c.mesh.visible = nc[i] > 0; });
    return { lamps: nl, cars: nc.reduce((a, b) => a + b, 0) };
  }
}

export function waterRibbon(pts, width, y = -0.01) {
  const out = new Out(); ribbon(out, pts, width, y, [0.16, 0.3, 0.33], false); return out.P.length ? out.geometry() : null;
}
