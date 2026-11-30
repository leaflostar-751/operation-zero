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
      if (smooth) { // welded vertices -> smooth normals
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
      g.deleteAttribute('uv');
      parts.push(g);
    },
    build() {
      const P = [], N = [], C = [];
      for (const g of parts) {
        const p = g.attributes.position, n = g.attributes.normal, c = g.attributes.color;
        for (let i = 0; i < p.count; i++) {
          P.push(p.getX(i), p.getY(i), p.getZ(i));
          N.push(n.getX(i), n.getY(i), n.getZ(i));
          C.push(c.getX(i), c.getY(i), c.getZ(i));
        }
      }
      const out = new THREE.BufferGeometry();
      out.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
      out.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
      out.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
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
