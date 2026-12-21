// Shared geometry for the GOKU world tools (world_audit.mjs finds problems, world_fix.mjs repairs them with the SAME maths).
// collider convention used by the game (CityV2): lx = rx*c - rz*s, lz = rx*s + rz*c with c=cos(yaw), s=sin(yaw)
export const corners = (b, grow = 0) => {
  const c = Math.cos(b.yaw), s = Math.sin(b.yaw), hw = b.w / 2 + grow, hd = b.d / 2 + grow, out = [];
  for (const [lx, lz] of [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]]) out.push([b.x + c * lx + s * lz, b.z - s * lx + c * lz]);
  return out;
};
export const axes = (b) => { const c = Math.cos(b.yaw), s = Math.sin(b.yaw); return [[c, -s], [s, c]]; };
export function satDepth(a, b, shrink, wantPush = false) {   // penetration depth (m) of two oriented rectangles, 0 if apart; with wantPush returns {depth, nx, nz} = unit push that moves b away from a
  const A = corners({ ...a, w: a.w - shrink * 2, d: a.d - shrink * 2 }), Bc = corners({ ...b, w: b.w - shrink * 2, d: b.d - shrink * 2 });
  let best = Infinity, bax = null, bsign = 1;
  for (const ax of [...axes(a), ...axes(b)]) {
    let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;
    for (const p of A) { const v = p[0] * ax[0] + p[1] * ax[1]; if (v < a0) a0 = v; if (v > a1) a1 = v; }
    for (const p of Bc) { const v = p[0] * ax[0] + p[1] * ax[1]; if (v < b0) b0 = v; if (v > b1) b1 = v; }
    const o = Math.min(a1, b1) - Math.max(a0, b0); if (o <= 0) return wantPush ? { depth: 0, nx: 0, nz: 0 } : 0;
    if (o < best) { best = o; bax = ax; bsign = ((b.x - a.x) * ax[0] + (b.z - a.z) * ax[1]) >= 0 ? 1 : -1; }
  }
  return wantPush ? { depth: best, nx: bax[0] * bsign, nz: bax[1] * bsign } : best;
}
export function distPointRect(px, pz, b) {   // distance from a point to the oriented rectangle (0 inside)
  const rx = px - b.x, rz = pz - b.z, c = Math.cos(b.yaw), s = Math.sin(b.yaw);
  const lx = rx * c - rz * s, lz = rx * s + rz * c, dx = Math.max(Math.abs(lx) - b.w / 2, 0), dz = Math.max(Math.abs(lz) - b.d / 2, 0);
  return Math.hypot(dx, dz);
}
export const segDist = (px, pz, a, b) => {
  const vx = b[0] - a[0], vz = b[1] - a[1], L2 = vx * vx + vz * vz || 1e-9; let t = ((px - a[0]) * vx + (pz - a[1]) * vz) / L2; t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (a[0] + vx * t), pz - (a[1] + vz * t));
};
export const inPoly = (x, z, poly) => { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [xi, zi] = poly[i], [xj, zj] = poly[j]; if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c; } return c; };


// ---- compound (plot) wall: CityV2.compoundWall() puts a 1.9 m wall around crest_modern / crest_classic / bungalow houses.
// In the house's own frame it runs x = -w/2-0.9 .. w/2+0.9 and z = -d/2-0.4 .. d/2+2.4 (the front, with the gate, is +z).
// A tree whose trunk stands on that line is "in the wall" (found by GOKU on 2 trees: the ray test showed them 1.9-2.07 m below the wall top).
export const WALLED_TYPES = new Set(['crest_modern', 'crest_classic', 'bungalow']);
export const compoundRect = (b) => {   // oriented rectangle of the wall line, same yaw convention as corners()
  const c = Math.cos(b.yaw), s = Math.sin(b.yaw), cz = 1.0;   // local centre (0, +1.0): (2.4 - 0.4) / 2
  return { x: b.x + s * cz, z: b.z + c * cz, yaw: b.yaw, w: b.w + 1.8, d: b.d + 2.8 };
};
export function distPointOutline(px, pz, r) {   // distance from a point to the OUTLINE of an oriented rectangle (inside or outside)
  const rx = px - r.x, rz = pz - r.z, c = Math.cos(r.yaw), s = Math.sin(r.yaw);
  const lx = rx * c - rz * s, lz = rx * s + rz * c, hw = r.w / 2, hd = r.d / 2;
  const dx = Math.abs(lx) - hw, dz = Math.abs(lz) - hd;
  if (dx > 0 || dz > 0) return Math.hypot(Math.max(dx, 0), Math.max(dz, 0));
  return -Math.max(dx, dz);   // inside: distance to the nearest wall
}

// ---- entrance keep-outs: GOKU found 3 trees standing under a classic kothi's portico balcony (ray: slab top 3.58 m above the tree foot).
// The door path, the garage forecourt and the gate must stay clear of trees. Local frame as in HouseKit (front = +z).
export function entranceZones(b) {
  if (!WALLED_TYPES.has(b.type)) return [];
  const hd = b.d / 2, hw = b.w / 2, z = [];
  const gu = { crest_classic: -hw + 1.2, crest_modern: -hw + 2.4, bungalow: -hw + 1.5 }[b.type];
  if (!b.noWall) z.push({ x0: gu - 2.4, x1: gu + 2.4, z0: hd + 1.8, z1: hd + 5.2 });              // street -> gate
  if (b.type === 'crest_classic') z.push({ x0: -3.1, x1: 3.1, z0: hd - 0.2, z1: hd + 2.7 });      // portico + balcony above
  if (b.type === 'crest_modern') z.push({ x0: -hw - 0.5, x1: hw + 0.5, z0: hd - 2.0, z1: hd + 2.4 });   // garage forecourt, porch, cantilevered upper floor
  if (b.type === 'bungalow') z.push({ x0: -2.1, x1: 2.1, z0: hd - 0.2, z1: hd + 2.0 });           // porch
  return z;
}
export function inEntrance(b, px, pz) {
  const zs = entranceZones(b); if (!zs.length) return false;
  const rx = px - b.x, rz = pz - b.z, c = Math.cos(b.yaw), s = Math.sin(b.yaw), lx = rx * c - rz * s, lz = rx * s + rz * c;
  return zs.some((q) => lx >= q.x0 && lx <= q.x1 && lz >= q.z0 && lz <= q.z1);
}

// ---- what the GAME builds inside a park (CityProps.parkPlan): a ring path, two cross paths, a central plaza, two fountains, benches and lamps.
// The tile data does not know about them, so a data-only audit lets trees stand in a fountain or in the middle of a path (found by GOKU: a mango
// standing 0.67 m "below" its own foot because the ray hit the fountain basin). Keep this in step with parkPlan().
export function parkFeatures(park) {
  const pts = park.pts; let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
  for (const p of pts) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); z0 = Math.min(z0, p[1]); z1 = Math.max(z1, p[1]); }
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, a = (x1 - x0) / 2, b = (z1 - z0) / 2;
  if (Math.min(a, b) < 18) return null;                           // parkPlan builds nothing for small parks
  const S = 0.78, big = Math.min(a, b) > 38, N = 64, ring = [];
  for (let i = 0; i < N; i++) { const t = (i / N) * Math.PI * 2; ring.push([cx + Math.cos(t) * a * S, cz + Math.sin(t) * b * S]); }
  const crosses = big ? [[[cx - a * S, cz], [cx + a * S, cz]], [[cx, cz - b * S], [cx, cz + b * S]]] : [];
  const fountains = [];
  if (big) { const k = b > a ? [0, 1] : [1, 0]; fountains.push([cx + k[0] * a * 0.45, cz + k[1] * b * 0.45, 3.5], [cx - k[0] * a * 0.45, cz - k[1] * b * 0.45, 3.5]); }
  const per = Math.PI * (3 * (a * S + b * S) - Math.sqrt((3 * a * S + b * S) * (a * S + 3 * b * S))), nb = Math.max(6, Math.round(per / 20)), props = [];
  for (let i = 0; i < nb; i++) {
    const t = ((i + 0.5) / nb) * Math.PI * 2, px = cx + Math.cos(t) * a * S, pz = cz + Math.sin(t) * b * S;
    const nx = Math.cos(t) / a, nz = Math.sin(t) / b, nl = Math.hypot(nx, nz) || 1, ox = nx / nl, oz = nz / nl;
    props.push(i % 2 === 0 ? [px - ox * 2.3, pz - oz * 2.3, 1.1, 'bench'] : [px - ox * 1.9, pz - oz * 1.9, 0.5, 'lamp']);
  }
  return { cx, cz, a, b, big, ring, crosses, fountains, plaza: big ? [cx, cz, 5.2] : null, props };
}
/** '' when (x,z) is clear, else what the point stands in. Trunk clearance 0.3 m on paths, 0.6 m at fountains. */
export function inParkFeature(pf, x, z) {
  if (!pf || x < pf.cx - pf.a - 8 || x > pf.cx + pf.a + 8 || z < pf.cz - pf.b - 8 || z > pf.cz + pf.b + 8) return '';
  for (const [fx, fz, r] of pf.fountains) if (Math.hypot(x - fx, z - fz) < r + 0.6) return 'in fountain';
  if (pf.plaza && Math.hypot(x - pf.plaza[0], z - pf.plaza[1]) < pf.plaza[2] + 0.3) return 'on plaza';
  for (const [px, pz, r] of pf.props) if (Math.hypot(x - px, z - pz) < r) return 'on bench/lamp';
  for (let i = 0; i < pf.ring.length; i++) if (segDist(x, z, pf.ring[i], pf.ring[(i + 1) % pf.ring.length]) < 1.7 + 0.3) return 'on park path';
  for (const [p, q] of pf.crosses) if (segDist(x, z, p, q) < 1.3 + 0.3) return 'on park path';
  return '';
}
