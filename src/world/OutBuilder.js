import * as THREE from 'three';

/** Vertex-coloured quad / box / prism / cylinder writers with a Y rotation applied: output goes straight into world arrays. */
export class Out {
  constructor() { this.P = []; this.N = []; this.C = []; this.T = []; this.tag = 0; this.hasTag = false; }   // tag 1..255 = "this triangle is a window that can light up at night" (the number is that window's own switch-on threshold)
  tri(a, b, c, n, col) { for (const v of [a, b, c]) { this.P.push(v[0], v[1], v[2]); this.N.push(n[0], n[1], n[2]); this.C.push(col[0], col[1], col[2]); this.T.push(this.tag); } if (this.tag) this.hasTag = true; }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.P), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(this.N), 3));
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(this.C), 3));
    if (this.hasTag) g.setAttribute('aLit', new THREE.BufferAttribute(new Uint8Array(this.T), 1, true));
    g.computeBoundingSphere(); return g;
  }
}
export const rgb = (hex, k = 1) => [((hex >> 16) & 255) / 255 * k, ((hex >> 8) & 255) / 255 * k, (hex & 255) / 255 * k];
export const lin = (c) => c.map((v) => Math.pow(v, 2.2));   // HouseKit colours go through THREE.Color (linear); mimic for the simple LODs

export function makeLocal(out, x0, y0, z0, rot) {
  const c = Math.cos(rot), s = Math.sin(rot);
  const W = (lx, ly, lz) => [x0 + lx * c + lz * s, y0 + ly, z0 - lx * s + lz * c];
  const Nn = (nx, ny, nz) => [nx * c + nz * s, ny, -nx * s + nz * c];
  const quad = (a, b, cc, d, n, col) => { const N = Nn(...n); out.tri(W(...a), W(...b), W(...cc), N, col); out.tri(W(...a), W(...cc), W(...d), N, col); };
  const facing = (a, b, cc, n) => {   // true when (a,b,cc) winds counter-clockwise seen from the side n points to
    const A = W(...a), B = W(...b), C = W(...cc), N = Nn(...n);
    const cx = (B[1] - A[1]) * (C[2] - A[2]) - (B[2] - A[2]) * (C[1] - A[1]), cy = (B[2] - A[2]) * (C[0] - A[0]) - (B[0] - A[0]) * (C[2] - A[2]), cz = (B[0] - A[0]) * (C[1] - A[1]) - (B[1] - A[1]) * (C[0] - A[0]);
    return cx * N[0] + cy * N[1] + cz * N[2] >= 0;
  };
  const quadO = (a, b, cc, d, n, col) => (facing(a, b, cc, n) ? quad(a, b, cc, d, n, col) : quad(a, d, cc, b, n, col));
  const triO = (a, b, cc, n, col) => { const N = Nn(...n); if (facing(a, b, cc, n)) out.tri(W(...a), W(...b), W(...cc), N, col); else out.tri(W(...a), W(...cc), W(...b), N, col); };
  const box = (ax, ay, az, bx, by, bz, col, sides = 15, top = true) => {
    if (bx - ax < 1e-4 || by - ay < 1e-4 || bz - az < 1e-4) return;
    // sides bitmask: 1 +z (front) 2 -z 4 +x 8 -x
    if (sides & 1) quad([ax, ay, bz], [bx, ay, bz], [bx, by, bz], [ax, by, bz], [0, 0, 1], col);
    if (sides & 2) quad([bx, ay, az], [ax, ay, az], [ax, by, az], [bx, by, az], [0, 0, -1], col);
    if (sides & 4) quad([bx, ay, bz], [bx, ay, az], [bx, by, az], [bx, by, bz], [1, 0, 0], col);
    if (sides & 8) quad([ax, ay, az], [ax, ay, bz], [ax, by, bz], [ax, by, az], [-1, 0, 0], col);
    if (top) quad([ax, by, bz], [bx, by, bz], [bx, by, az], [ax, by, az], [0, 1, 0], col);
  };
  /** n-sided prism / cone frustum (axis = local Y): r0 at the bottom, r1 at the top (r1 = 0 -> cone) */
  const cyl = (cx, y0, cz, r0, r1, h, col, seg = 8, cap = true) => {
    for (let i = 0; i < seg; i++) {
      const a0 = (i / seg) * Math.PI * 2, a1 = ((i + 1) / seg) * Math.PI * 2, am = (a0 + a1) / 2;
      const p0 = [cx + Math.cos(a0), cz + Math.sin(a0)], p1 = [cx + Math.cos(a1), cz + Math.sin(a1)];
      const n = [Math.cos(am), (r0 - r1) / Math.max(h, 1e-6) * 0.5, Math.sin(am)];
      quadO([cx + (p0[0] - cx) * r0, y0, cz + (p0[1] - cz) * r0], [cx + (p1[0] - cx) * r0, y0, cz + (p1[1] - cz) * r0], [cx + (p1[0] - cx) * r1, y0 + h, cz + (p1[1] - cz) * r1], [cx + (p0[0] - cx) * r1, y0 + h, cz + (p0[1] - cz) * r1], n, col);
      if (cap && r1 > 0) triO([cx, y0 + h, cz], [cx + (p0[0] - cx) * r1, y0 + h, cz + (p0[1] - cz) * r1], [cx + (p1[0] - cx) * r1, y0 + h, cz + (p1[1] - cz) * r1], [0, 1, 0], col);
    }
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
  const setTag = (t) => { out.tag = t; };   // following triangles carry this window tag (0 = none)
  return { quad, box, prism, cyl, setTag };
}
