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

