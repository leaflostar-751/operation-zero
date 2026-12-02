import * as THREE from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/** Shared helpers for procedural trees (Trees.js = original 4 kinds, TreeSpecies.js = regional species). */
export function rng(seed) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

export const hash3 = (x, y, z, k = 1) => { const h = Math.sin(x * 12.9898 + y * 78.233 + z * 37.719 + k * 4.1414) * 43758.5453; return h - Math.floor(h); };

/** Collects geometries with per-vertex colours and merges them into ONE non-indexed BufferGeometry. */
export function collect() {
  const parts = [];
  return {
    parts,
    push(geo, m4, colorFn, smooth = false) {
      let g;
      if (geo.userData && geo.userData.leaf) { // leaf cards: uv (u >= 2 marks a card) and the hand-made normals are kept
        g = geo.clone(); g.applyMatrix4(m4);
      } else if (smooth) { // welded vertices -> smooth normals
        const w = geo.clone(); w.deleteAttribute('uv'); w.deleteAttribute('normal');
        g = mergeVertices(w, 1e-3); g.computeVertexNormals(); g = g.toNonIndexed();
        g.applyMatrix4(m4);
      } else {
        g = geo.index ? geo.toNonIndexed() : geo.clone();
        g.applyMatrix4(m4);
        g.computeVertexNormals();
      }
      const p = g.attributes.position;
      const col = new Float32Array(p.count * 3);
      const c = new THREE.Color();
      for (let i = 0; i < p.count; i++) {
        colorFn(c, p.getX(i), p.getY(i), p.getZ(i), i);
        col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
      }
      g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      if (!(geo.userData && geo.userData.leaf)) g.deleteAttribute('uv');
      parts.push(g);
    },
    build() {
      const P = [], N = [], C = [], UV = []; let anyUv = false;
      for (const g of parts) {
        const p = g.attributes.position, n = g.attributes.normal, c = g.attributes.color, uv = g.attributes.uv; if (uv) anyUv = true;
        for (let i = 0; i < p.count; i++) {
          P.push(p.getX(i), p.getY(i), p.getZ(i));
          N.push(n.getX(i), n.getY(i), n.getZ(i));
          C.push(c.getX(i), c.getY(i), c.getZ(i));
          UV.push(uv ? uv.getX(i) : 0, uv ? uv.getY(i) : 0);
        }
      }
      const out = new THREE.BufferGeometry();
      out.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
      out.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
      out.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
      if (anyUv) out.setAttribute('uv', new THREE.Float32BufferAttribute(UV, 2));
      return out;
    }
  };
}

export const M4 = (x, y, z, sx = 1, sy = 1, sz = 1, rx = 0, ry = 0, rz = 0) =>
  new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx, sy, sz));

/** noise-displaced icosphere (unit radius) = one clump of leaves */
export function clump(detail, seed, big = 0.32, small = 0.22) {
  const g = new THREE.IcosahedronGeometry(1, detail);
  const p = g.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const q = v.clone().normalize();
    const b = hash3(Math.round(q.x * 2), Math.round(q.y * 2), Math.round(q.z * 2), seed) - 0.5;
    const s = hash3(q.x * 7, q.y * 7, q.z * 7, seed + 2) - 0.5;
    v.multiplyScalar(1 + b * big + s * small);
    p.setXYZ(i, v.x, v.y, v.z);
  }
  return g;
}

/** tapered branch from the origin towards `to` (cylinder rotated, base at origin) */
export function limb(to, r0, r1, radial = 7) {
  const len = Math.hypot(to[0], to[1], to[2]);
  const g = new THREE.CylinderGeometry(r1, r0, len, radial, 1).translate(0, len / 2, 0);
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(to[0], to[1], to[2]).normalize());
  return g.applyMatrix4(new THREE.Matrix4().makeRotationFromQuaternion(q));
}

/** smooth tube through points with a radius per point (parallel-transport frames, closed rings, no gaps at bends) */
export function tube(pts, radii, radial = 8) {
  const n = pts.length, P = [], I = [];
  const t0 = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  let nrm = new THREE.Vector3(), bin = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)];
    t0.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize();
    if (i === 0) { nrm.crossVectors(t0, Math.abs(t0.y) > 0.95 ? new THREE.Vector3(1, 0, 0) : up).normalize(); }
    else { nrm.sub(t0.clone().multiplyScalar(nrm.dot(t0))).normalize(); }
    bin.crossVectors(t0, nrm).normalize();
    for (let k = 0; k < radial; k++) {
      const a2 = (k / radial) * Math.PI * 2, cs = Math.cos(a2), sn = Math.sin(a2);
      P.push(pts[i][0] + (nrm.x * cs + bin.x * sn) * radii[i], pts[i][1] + (nrm.y * cs + bin.y * sn) * radii[i], pts[i][2] + (nrm.z * cs + bin.z * sn) * radii[i]);
    }
  }
  for (let i = 0; i < n - 1; i++) for (let k = 0; k < radial; k++) {
    const a = i * radial + k, b = i * radial + (k + 1) % radial, c = (i + 1) * radial + k, d = (i + 1) * radial + (k + 1) % radial;
    I.push(a, c, b, b, c, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setIndex(I);
  return g;
}

/**
 * Leaf cards over an ellipsoid: n small quads lying roughly tangent to the surface (tilted a little at random), carrying
 * uv.x in [2,3] so the tree shader knows to cut them out with the sprig texture. Normals are the card normals (soft, varied light).
 */
export function leafCards(seed, cx, cy, cz, rx, ry, rz, n, size) {
  const P = [], N = [], UV = [], X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0);
  const d = new THREE.Vector3(), nm = new THREE.Vector3(), t1 = new THREE.Vector3(), t2 = new THREE.Vector3(), c = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    const u = hash3(seed, i, 1, 11) * 2 - 1, th = hash3(seed, i, 2, 11) * 6.2832, sq = Math.sqrt(1 - u * u), k = 0.93 + hash3(seed, i, 3, 11) * 0.2;
    d.set(sq * Math.cos(th), u, sq * Math.sin(th));
    c.set(cx + d.x * rx * k, cy + d.y * ry * k, cz + d.z * rz * k);
    nm.set(d.x / rx + (hash3(seed, i, 5, 11) - 0.5) * 0.9 / rx, d.y / ry + (hash3(seed, i, 6, 11) - 0.3) * 0.9 / ry, d.z / rz + (hash3(seed, i, 7, 11) - 0.5) * 0.9 / rz).normalize();
    t1.crossVectors(nm, Math.abs(nm.y) > 0.9 ? X : Y).normalize(); t2.crossVectors(nm, t1);
    const roll = hash3(seed, i, 4, 11) * 6.2832, cr = Math.cos(roll), sr = Math.sin(roll), sz = size * (0.8 + hash3(seed, i, 8, 11) * 0.5);
    const ax = t1.clone().multiplyScalar(cr).addScaledVector(t2, sr).multiplyScalar(sz), ay = t2.clone().multiplyScalar(cr).addScaledVector(t1, -sr).multiplyScalar(sz);
    const q = [[-1, -1, 0, 0], [1, -1, 1, 0], [1, 1, 1, 1], [-1, 1, 0, 1]];
    for (const tri of [[0, 1, 2], [0, 2, 3]]) for (const j of tri) {
      const [qx, qy, qu, qv] = q[j];
      P.push(c.x + ax.x * qx + ay.x * qy, c.y + ax.y * qx + ay.y * qy, c.z + ax.z * qx + ay.z * qy);
      N.push(nm.x, nm.y, nm.z); UV.push(2 + qu, qv);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(UV, 2));
  g.userData.leaf = true; return g;
}
