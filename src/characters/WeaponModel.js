import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * Procedural assault rifle (about 0.85 m). Local frame: +Z = muzzle direction, +Y = up,
 * origin = centre of the pistol grip (where the firing hand holds it).
 * Returns { group, muzzle, gripR, gripL, magazine, stockPoint, sightPoint, length }.
 */
export function buildRifle() {
  const group = new THREE.Group();
  group.name = 'rifle';

  // Draw-call budget: the first version was 27 separate meshes (27 draw calls in the main pass AND again in the shadow pass).
  // Every part is now baked into one geometry per material (vertex colours carry the paint), so the rifle is 4 draw calls:
  // metal, polymer, glass and the magazine (separate because it moves on reload).
  const metalMat = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.41, metalness: 0.88 });
  const polyMat = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.76, metalness: 0.06 });
  const glass = new THREE.MeshStandardMaterial({
    color: 0x103040,
    roughness: 0.05,
    metalness: 0.2,
    emissive: 0x0a2a40,
    emissiveIntensity: 0.6
  });
  const METAL = 0x2a2d31, DARK = 0x15171a, POLY = 0x1b1c1e, TAN = 0x6b5a3e;

  const buckets = { metal: [], poly: [], glass: [], mag: [] };
  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3(1, 1, 1);
  const add = (geo, bucket, hex, x, y, z, rx = 0, ry = 0, rz = 0) => {
    if (geo.index) { const ni = geo.toNonIndexed(); geo.dispose(); geo = ni; } // RoundedBox is non-indexed, Cylinder/Plane are indexed: merging needs one kind
    _e.set(rx, ry, rz);
    geo.applyMatrix4(_m.compose(_p.set(x, y, z), _q.setFromEuler(_e), _s));
    if (hex !== null) {
      const c = new THREE.Color(hex), n = geo.attributes.position.count, a = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
      geo.setAttribute('color', new THREE.BufferAttribute(a, 3));
    }
    buckets[bucket].push(geo);
  };
  // rounded edges only matter on the big parts; on 1-2 cm parts one bevel segment is indistinguishable at game distance
  const rbox = (w, h, d, r = 0.006) => new RoundedBoxGeometry(w, h, d, Math.min(w, h, d) < 0.02 ? 1 : 2, r);
  const cyl = (rt, rb, len, seg = 20) => new THREE.CylinderGeometry(rt, rb, len, seg);

  // receiver (upper + lower)
  add(rbox(0.045, 0.062, 0.34), 'metal', METAL, 0, 0.075, 0.12);
  add(rbox(0.04, 0.052, 0.17), 'metal', DARK, 0, 0.018, 0.1);
  // top rail + ejection port detail
  add(rbox(0.026, 0.01, 0.36), 'metal', DARK, 0, 0.113, 0.12);
  add(rbox(0.006, 0.026, 0.07), 'metal', DARK, 0.023, 0.082, 0.14);
  // charging handle
  add(rbox(0.026, 0.012, 0.03), 'metal', DARK, 0, 0.12, -0.02);

  // handguard + barrel + muzzle device
  add(rbox(0.05, 0.056, 0.26), 'poly', POLY, 0, 0.066, 0.4);
  for (let i = 0; i < 5; i++) {
    add(rbox(0.054, 0.006, 0.012), 'metal', DARK, 0, 0.098, 0.3 + i * 0.045);
  }
  add(cyl(0.0085, 0.0085, 0.2, 12), 'metal', DARK, 0, 0.07, 0.62, Math.PI / 2, 0, 0);
  add(cyl(0.015, 0.015, 0.075, 16), 'metal', DARK, 0, 0.07, 0.72, Math.PI / 2, 0, 0); // suppressor
  // front sight
  add(rbox(0.008, 0.04, 0.012), 'metal', DARK, 0, 0.125, 0.52);

  // pistol grip + trigger guard
  add(rbox(0.032, 0.105, 0.045), 'poly', POLY, 0, -0.04, -0.012, 0.28, 0, 0);
  add(rbox(0.012, 0.01, 0.085), 'metal', DARK, 0, -0.012, 0.075);
  add(rbox(0.01, 0.034, 0.012), 'metal', DARK, 0, -0.026, 0.115);

  // stock
  add(rbox(0.04, 0.045, 0.16), 'poly', POLY, 0, 0.06, -0.15);
  add(rbox(0.045, 0.1, 0.03), 'poly', POLY, 0, 0.045, -0.245, -0.12, 0, 0);

  // foregrip
  add(rbox(0.026, 0.07, 0.03), 'poly', POLY, 0, -0.006, 0.34, 0.1, 0, 0);

  // red-dot / holo optic
  add(rbox(0.036, 0.012, 0.07), 'metal', DARK, 0, 0.125, 0.1);
  add(rbox(0.04, 0.05, 0.07), 'metal', DARK, 0, 0.158, 0.1);
  add(new THREE.PlaneGeometry(0.03, 0.034), 'glass', null, 0, 0.16, 0.136);
  add(new THREE.PlaneGeometry(0.03, 0.034), 'glass', null, 0, 0.16, 0.064, 0, Math.PI, 0);

  // sling swivel / tan accent
  add(rbox(0.02, 0.02, 0.05), 'poly', TAN, 0.027, 0.07, 0.3);

  // magazine (curved look via slight tilt) - its own group so the reload animation can move / hide it
  const magazine = new THREE.Group();
  magazine.position.set(0, -0.012, 0.16);
  group.add(magazine);
  add(rbox(0.032, 0.14, 0.05), 'mag', POLY, 0, -0.07, 0, 0.12, 0, 0);
  add(rbox(0.034, 0.012, 0.052), 'mag', DARK, 0, -0.145, -0.012, 0.12, 0, 0);

  const bake = (list, mat, parent, shadow) => {
    if (!list.length) return null;
    const g = mergeGeometries(list, false);
    if (!g) throw new Error('rifle: geometries could not be merged (attribute mismatch)');
    list.forEach((x) => x.dispose());
    const m = new THREE.Mesh(g, mat);
    m.castShadow = shadow;
    m.receiveShadow = true;
    m.name = 'rifle_' + (mat === metalMat ? 'metal' : mat === polyMat ? 'poly' : mat === glass ? 'glass' : 'part');
    parent.add(m);
    return m;
  };
  bake(buckets.metal, metalMat, group, true);
  bake(buckets.poly, polyMat, group, true);
  bake(buckets.glass, glass, group, false); // lens: no shadow
  bake(buckets.mag, polyMat, magazine, true);

  const muzzle = new THREE.Object3D();
  muzzle.position.set(0, 0.07, 0.765);
  group.add(muzzle);

  const gripR = new THREE.Object3D(); // palm of the firing hand
  gripR.position.set(0, -0.03, -0.01);
  group.add(gripR);

  const gripL = new THREE.Object3D(); // palm of the support hand
  gripL.position.set(0, 0.0, 0.36);
  group.add(gripL);

  const stockPoint = new THREE.Object3D(); // shoulder contact
  stockPoint.position.set(0, 0.04, -0.26);
  group.add(stockPoint);

  const sightPoint = new THREE.Object3D(); // where the eye lines up when aiming
  sightPoint.position.set(0, 0.16, -0.1);
  group.add(sightPoint);

  return { group, muzzle, gripR, gripL, magazine, stockPoint, sightPoint, length: 0.85 };
}
