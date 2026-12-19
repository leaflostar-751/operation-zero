import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { statsFor } from '../game/Guns.js';

/**
 * Procedural guns. Local frame: +Z = muzzle direction, +Y = up, origin = centre of the pistol grip.
 * Every gun is a handful of draw calls (parts are baked per material, vertex colours carry the paint):
 * metal, polymer, glass (lenses, laser), the magazine (moves on reload) and, for the shotgun, the pump.
 * buildGun(id, attachments) returns { group, muzzle, gripR, gripL, magazine, stockPoint, sightPoint, chargePoint,
 *   ejectPoint, loadPort, pump, magHome, holdForward, stats, dispose() }.
 */
const COL = { METAL: 0x5b6169, DARK: 0x34383d, POLY: 0x2f3136, TAN: 0x8a7650, WOOD: 0x7a5232, OLIVE: 0x59634a, RED: 0xa83232, STEEL: 0x9aa1a8 };

let MATS = null;
function mats() {
  if (MATS) return MATS;
  MATS = {
    metal: new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.46, metalness: 0.78 }),
    poly: new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.7, metalness: 0.08 }),
    glass: new THREE.MeshStandardMaterial({ color: 0x103040, roughness: 0.05, metalness: 0.2, emissive: 0x0a2a40, emissiveIntensity: 0.6 }),
    laser: new THREE.MeshStandardMaterial({ color: 0xff2020, emissive: 0xff2020, emissiveIntensity: 1.4, roughness: 0.4 })
  };
  return MATS;
}

function makeBuilder() {
  const buckets = { metal: [], poly: [], glass: [], laser: [], mag: [], pump: [] };
  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3(1, 1, 1);
  const add = (geo, bucket, hex, x, y, z, rx = 0, ry = 0, rz = 0) => {
    if (geo.index) { const ni = geo.toNonIndexed(); geo.dispose(); geo = ni; }
    _e.set(rx, ry, rz);
    geo.applyMatrix4(_m.compose(_p.set(x, y, z), _q.setFromEuler(_e), _s));
    if (hex !== null) {
      const c = new THREE.Color(hex), n = geo.attributes.position.count, a = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
      geo.setAttribute('color', new THREE.BufferAttribute(a, 3));
    }
    buckets[bucket].push(geo);
  };
  const rbox = (w, h, d, r = 0.006) => new RoundedBoxGeometry(w, h, d, Math.min(w, h, d) < 0.02 ? 1 : 2, r);
  const cyl = (rt, rb, len, seg = 16) => new THREE.CylinderGeometry(rt, rb, len, seg);
  // a cylinder lying along Z, centre at (x, y, z)
  const cylZ = (bucket, hex, r, len, x, y, z, seg = 16, r2 = r) => add(cyl(r, r2, len, seg), bucket, hex, x, y, z, Math.PI / 2, 0, 0);
  return { buckets, add, rbox, cyl, cylZ };
}

// ------------------------------------------------------------------------------------------------ magazines
// kind: std | ext | fast | drum. dims = standard magazine box [w, h, d]; tilt = forward lean of a curved mag
function addMag(b, kind, dims, tilt, hex = COL.POLY) {
  let [w, h, d] = dims;
  if (kind === 'drum') {
    b.add(b.cyl(0.07, 0.07, 0.05, 24), 'mag', COL.DARK, 0, -0.1, 0.0, 0, 0, Math.PI / 2);
    b.add(b.rbox(0.03, 0.06, 0.045), 'mag', hex, 0, -0.03, 0);
    b.add(b.cyl(0.03, 0.03, 0.054, 14), 'mag', COL.METAL, 0, -0.1, 0, 0, 0, Math.PI / 2);
    return 0.17;
  }
  if (kind === 'ext') h *= 1.45;
  b.add(b.rbox(w, h, d), 'mag', kind === 'fast' ? COL.OLIVE : hex, 0, -h / 2, 0, tilt, 0, 0);
  b.add(b.rbox(w + 0.002, 0.012, d + 0.002), 'mag', COL.DARK, 0, -h - 0.002, -0.012 * Math.sign(tilt || 1) * 0.5, tilt, 0, 0);
  if (kind === 'fast') b.add(b.rbox(0.012, 0.03, 0.01), 'mag', COL.TAN, 0, -h - 0.02, -0.022, tilt, 0, 0); // pull tab
  return h;
}

// ------------------------------------------------------------------------------------------------ weapons
function pistolGrip(b, y = -0.04) {
  b.add(b.rbox(0.032, 0.105, 0.045), 'poly', COL.POLY, 0, y, -0.012, 0.28, 0, 0);
  b.add(b.rbox(0.012, 0.01, 0.085), 'metal', COL.DARK, 0, -0.012, 0.075);
  b.add(b.rbox(0.01, 0.034, 0.012), 'metal', COL.DARK, 0, -0.026, 0.115);
}

const WEAPON_BUILDERS = {
  // ---- P-9 pistol ----
  p9(b, o) {
    const ironOnly = o.optic === 'iron';
    b.add(b.rbox(0.03, 0.036, 0.2 + o.lenAdd * 0.5), 'metal', COL.METAL, 0, 0.048, 0.04 + o.lenAdd * 0.25);        // slide
    b.add(b.rbox(0.032, 0.012, 0.03), 'metal', COL.DARK, 0, 0.068, -0.045);                                          // rear serrations block
    b.add(b.rbox(0.03, 0.03, 0.15), 'poly', COL.POLY, 0, 0.012, 0.03);                                               // frame
    b.add(b.rbox(0.032, 0.1, 0.044), 'poly', COL.POLY, 0, -0.048, -0.022, 0.2, 0, 0);                                // grip
    b.add(b.rbox(0.012, 0.01, 0.07), 'metal', COL.DARK, 0, -0.004, 0.06);                                            // trigger guard bottom
    b.add(b.rbox(0.01, 0.034, 0.012), 'metal', COL.DARK, 0, -0.018, 0.092);                                          // trigger guard front
    b.add(b.rbox(0.008, 0.022, 0.01), 'metal', COL.DARK, 0, -0.004, 0.035);                                          // trigger
    if (ironOnly) {
      b.add(b.rbox(0.006, 0.012, 0.008), 'metal', COL.DARK, 0, 0.074, 0.125 + o.lenAdd * 0.5);                      // front sight
      b.add(b.rbox(0.018, 0.012, 0.008), 'metal', COL.DARK, 0, 0.074, -0.045);                                       // rear sight
    }
    return {
      barrelEnd: 0.14 + o.lenAdd * 0.5, muzzleY: 0.048, railY: 0.068, opticZ: 0.02, ironY: 0.078,
      underY: 0.0, underZ: 0.08, magPos: [0, -0.01, -0.005], magDims: [0.026, 0.1, 0.036], magTilt: 0.2,
      gripL: [-0.012, -0.055, 0.03], stockPoint: [0, 0.035, -0.075], chargePoint: [0, 0.058, -0.04], ejectPoint: [-0.02, 0.05, 0.02], holdForward: 0.42
    };
  },
  // ---- SM-5 SMG ----
  sm5(b, o) {
    b.add(b.rbox(0.042, 0.058, 0.3), 'metal', COL.METAL, 0, 0.058, 0.09);
    b.add(b.rbox(0.038, 0.04, 0.14), 'metal', COL.DARK, 0, 0.02, 0.07);
    b.add(b.rbox(0.024, 0.008, 0.28), 'metal', COL.DARK, 0, 0.092, 0.09);
    b.add(b.rbox(0.044, 0.05, 0.14 + o.lenAdd * 0.6), 'poly', COL.POLY, 0, 0.058, 0.31 + o.lenAdd * 0.3);
    for (let i = 0; i < 4; i++) b.add(b.rbox(0.046, 0.006, 0.01), 'metal', COL.DARK, 0, 0.086, 0.26 + i * 0.03);
    const end = 0.45 + o.lenAdd;
    b.cylZ('metal', COL.DARK, 0.0075, 0.1 + Math.max(0, o.lenAdd), 0, 0.058, end - 0.05 - Math.max(0, o.lenAdd) * 0.5);
    pistolGrip(b);
    b.add(b.rbox(0.012, 0.012, 0.17), 'metal', COL.DARK, 0.017, 0.07, -0.15);                                         // folding stock rails
    b.add(b.rbox(0.012, 0.012, 0.17), 'metal', COL.DARK, -0.017, 0.07, -0.15);
    b.add(b.rbox(0.042, 0.075, 0.012), 'poly', COL.POLY, 0, 0.06, -0.235);
    if (o.optic === 'iron') { b.add(b.rbox(0.008, 0.035, 0.01), 'metal', COL.DARK, 0, 0.11, 0.38); b.add(b.rbox(0.022, 0.02, 0.01), 'metal', COL.DARK, 0, 0.1, -0.03); }
    b.add(b.rbox(0.014, 0.012, 0.03), 'metal', COL.TAN, 0.025, 0.07, 0.03);                                          // cocking handle
    return {
      barrelEnd: end, muzzleY: 0.058, railY: 0.096, opticZ: 0.1, ironY: 0.118,
      underY: 0.032, underZ: 0.33, magPos: [0, -0.01, 0.125], magDims: [0.026, 0.15, 0.044], magTilt: 0,
      gripL: [0, 0.0, 0.31], stockPoint: [0, 0.05, -0.235], chargePoint: [0.03, 0.07, 0.03], ejectPoint: [-0.025, 0.07, 0.08], holdForward: 0
    };
  },
  // ---- AR-7 carbine ----
  ar7(b, o) {
    b.add(b.rbox(0.045, 0.062, 0.34), 'metal', COL.METAL, 0, 0.075, 0.12);
    b.add(b.rbox(0.04, 0.052, 0.17), 'metal', COL.DARK, 0, 0.018, 0.1);
    b.add(b.rbox(0.026, 0.01, 0.36), 'metal', COL.DARK, 0, 0.113, 0.12);
    b.add(b.rbox(0.006, 0.026, 0.07), 'metal', COL.DARK, 0.023, 0.082, 0.14);
    b.add(b.rbox(0.026, 0.012, 0.03), 'metal', COL.DARK, 0, 0.12, -0.02);                                             // charging handle
    b.add(b.rbox(0.05, 0.056, 0.26 + o.lenAdd * 0.6), 'poly', COL.POLY, 0, 0.066, 0.4 + o.lenAdd * 0.3);
    for (let i = 0; i < 5; i++) b.add(b.rbox(0.054, 0.006, 0.012), 'metal', COL.DARK, 0, 0.098, 0.3 + i * 0.045);
    const end = 0.72 + o.lenAdd;
    b.cylZ('metal', COL.DARK, 0.0085, 0.2 + o.lenAdd, 0, 0.07, 0.62 + o.lenAdd / 2, 12);
    b.cylZ('metal', COL.STEEL, 0.012, 0.03, 0, 0.07, end - 0.015, 14);                                               // muzzle nut
    pistolGrip(b);
    b.add(b.rbox(0.04, 0.045, 0.16), 'poly', COL.POLY, 0, 0.06, -0.15);
    b.add(b.rbox(0.045, 0.1, 0.03), 'poly', COL.POLY, 0, 0.045, -0.245, -0.12, 0, 0);
    b.add(b.rbox(0.02, 0.02, 0.05), 'poly', COL.TAN, 0.027, 0.07, 0.3);
    if (o.optic === 'iron') { b.add(b.rbox(0.008, 0.04, 0.012), 'metal', COL.DARK, 0, 0.125, 0.52 + o.lenAdd * 0.3); b.add(b.rbox(0.022, 0.024, 0.012), 'metal', COL.DARK, 0, 0.125, 0.0); }
    return {
      barrelEnd: end, muzzleY: 0.07, railY: 0.118, opticZ: 0.1, ironY: 0.14,
      underY: 0.036, underZ: 0.36 + o.lenAdd * 0.3, magPos: [0, -0.012, 0.16], magDims: [0.032, 0.14, 0.05], magTilt: 0.12,
      gripL: [0, 0.0, 0.36], stockPoint: [0, 0.04, -0.26], chargePoint: [0, 0.12, -0.02], ejectPoint: [-0.025, 0.085, 0.14], holdForward: 0
    };
  },
  // ---- KR-12 pump shotgun ----
  kr12(b, o) {
    b.add(b.rbox(0.04, 0.06, 0.26), 'metal', COL.METAL, 0, 0.055, 0.06);
    b.add(b.rbox(0.022, 0.008, 0.22), 'metal', COL.DARK, 0, 0.092, 0.08);
    const end = 0.79 + o.lenAdd;
    b.cylZ('metal', COL.DARK, 0.0125, 0.6 + o.lenAdd, 0, 0.075, 0.19 + (0.6 + o.lenAdd) / 2);                         // barrel
    b.cylZ('metal', COL.METAL, 0.011, 0.5 + (o.mag === 'ext' ? 0.09 : 0) + Math.min(0, o.lenAdd), 0, 0.04, 0.44 + (o.mag === 'ext' ? 0.045 : 0) + Math.min(0, o.lenAdd) / 2); // tube
    b.add(b.rbox(0.01, 0.014, 0.01), 'metal', COL.DARK, 0, 0.095, end - 0.015);                                       // bead
    pistolGrip(b);
    b.add(b.rbox(0.04, 0.05, 0.2), 'poly', COL.WOOD, 0, 0.055, -0.17);
    b.add(b.rbox(0.045, 0.1, 0.03), 'poly', COL.WOOD, 0, 0.03, -0.28, -0.1, 0, 0);
    // pump forend (slides back and forth when cycled)
    b.add(b.rbox(0.044, 0.05, 0.16), 'pump', COL.WOOD, 0, 0.04, 0.34);
    b.add(b.rbox(0.048, 0.006, 0.01), 'pump', COL.DARK, 0, 0.066, 0.3);
    b.add(b.rbox(0.048, 0.006, 0.01), 'pump', COL.DARK, 0, 0.066, 0.38);
    return {
      barrelEnd: end, muzzleY: 0.075, railY: 0.096, opticZ: 0.06, ironY: 0.105,
      underY: 0.02, underZ: 0.12, magPos: [0, 0, 0], magDims: null, magTilt: 0,
      gripL: [0, -0.012, 0.34], stockPoint: [0, 0.04, -0.28], chargePoint: [0, 0.04, 0.34], ejectPoint: [-0.022, 0.07, 0.1], loadPort: [0, 0.0, 0.1], holdForward: 0, hasPump: true
    };
  },
  // ---- DM-308 marksman rifle ----
  dm308(b, o) {
    b.add(b.rbox(0.046, 0.066, 0.36), 'metal', COL.METAL, 0, 0.075, 0.12);
    b.add(b.rbox(0.04, 0.05, 0.16), 'metal', COL.DARK, 0, 0.02, 0.12);
    b.add(b.rbox(0.026, 0.01, 0.52), 'metal', COL.DARK, 0, 0.116, 0.22);
    b.add(b.rbox(0.048, 0.054, 0.34 + o.lenAdd * 0.6), 'poly', COL.OLIVE, 0, 0.066, 0.47 + o.lenAdd * 0.3);
    for (let i = 0; i < 6; i++) b.add(b.rbox(0.052, 0.006, 0.012), 'metal', COL.DARK, 0, 0.097, 0.34 + i * 0.05);
    const end = 0.94 + o.lenAdd;
    b.cylZ('metal', COL.DARK, 0.0095, 0.34 + o.lenAdd, 0, 0.07, 0.77 + o.lenAdd / 2);
    b.cylZ('metal', COL.STEEL, 0.013, 0.03, 0, 0.07, end - 0.015, 14);
    pistolGrip(b);
    b.add(b.rbox(0.042, 0.065, 0.2), 'poly', COL.OLIVE, 0, 0.06, -0.17);
    b.add(b.rbox(0.036, 0.028, 0.12), 'poly', COL.OLIVE, 0, 0.105, -0.19);                                           // cheek riser
    b.add(b.rbox(0.046, 0.11, 0.035), 'poly', COL.POLY, 0, 0.04, -0.28, -0.1, 0, 0);
    if (o.optic === 'iron') { b.add(b.rbox(0.008, 0.04, 0.012), 'metal', COL.DARK, 0, 0.125, 0.65 + o.lenAdd * 0.3); b.add(b.rbox(0.022, 0.026, 0.012), 'metal', COL.DARK, 0, 0.128, 0.0); }
    return {
      barrelEnd: end, muzzleY: 0.07, railY: 0.121, opticZ: 0.13, ironY: 0.145,
      underY: 0.038, underZ: 0.46, magPos: [0, -0.015, 0.15], magDims: [0.034, 0.1, 0.06], magTilt: 0.08,
      gripL: [0, 0.0, 0.46], stockPoint: [0, 0.04, -0.29], chargePoint: [0.03, 0.09, 0.0], ejectPoint: [-0.026, 0.085, 0.12], holdForward: 0
    };
  },
  // ---- LM-7 light machine gun ----
  lm7(b, o) {
    b.add(b.rbox(0.05, 0.075, 0.4), 'metal', COL.METAL, 0, 0.07, 0.1);
    b.add(b.rbox(0.07, 0.03, 0.14), 'metal', COL.DARK, 0, 0.018, 0.1);                                                // feed tray
    b.add(b.rbox(0.06, 0.065, 0.34), 'poly', COL.POLY, 0, 0.07, 0.47);
    for (let i = 0; i < 5; i++) { b.add(b.rbox(0.064, 0.012, 0.02), 'metal', COL.DARK, 0, 0.1, 0.36 + i * 0.05); }
    const end = 0.97;
    b.cylZ('metal', COL.DARK, 0.011, 0.37, 0, 0.07, 0.785);
    b.cylZ('metal', COL.STEEL, 0.014, 0.05, 0, 0.07, end - 0.025, 14);
    b.add(b.rbox(0.012, 0.05, 0.02), 'metal', COL.DARK, 0, 0.14, 0.12);                                                // carry handle
    b.add(b.rbox(0.012, 0.012, 0.18), 'metal', COL.DARK, 0, 0.17, 0.2);
    b.add(b.rbox(0.012, 0.05, 0.02), 'metal', COL.DARK, 0, 0.14, 0.28);
    b.cylZ('metal', COL.STEEL, 0.005, 0.22, 0.026, 0.02, 0.52, 8);                                                    // folded bipod legs
    b.cylZ('metal', COL.STEEL, 0.005, 0.22, -0.026, 0.02, 0.52, 8);
    pistolGrip(b);
    b.add(b.rbox(0.045, 0.07, 0.2), 'poly', COL.POLY, 0, 0.055, -0.17);
    b.add(b.rbox(0.05, 0.11, 0.035), 'poly', COL.POLY, 0, 0.03, -0.275, -0.1, 0, 0);
    b.add(b.rbox(0.03, 0.04, 0.05), 'metal', COL.DARK, 0.04, 0.0, 0.1);                                               // belt feed link
    if (o.optic === 'iron') { b.add(b.rbox(0.008, 0.04, 0.012), 'metal', COL.DARK, 0, 0.12, 0.62); b.add(b.rbox(0.022, 0.022, 0.012), 'metal', COL.DARK, 0, 0.115, 0.0); }
    return {
      barrelEnd: end, muzzleY: 0.07, railY: 0.108, opticZ: 0.05, ironY: 0.13,
      underY: 0.03, underZ: 0.5, magPos: [0, -0.01, 0.1], magDims: [0.08, 0.11, 0.11], magTilt: 0,
      gripL: [0, 0.0, 0.52], stockPoint: [0, 0.04, -0.28], chargePoint: [0.035, 0.09, 0.0], ejectPoint: [-0.03, 0.08, 0.1], holdForward: 0
    };
  }
};

// ------------------------------------------------------------------------------------------------ attachments
function addOptic(b, kind, lay) {
  const y = lay.railY, z = lay.opticZ;
  if (kind === 'reddot') {
    b.add(b.rbox(0.03, 0.01, 0.05), 'metal', COL.DARK, 0, y + 0.005, z);
    b.add(b.rbox(0.036, 0.036, 0.04), 'metal', COL.DARK, 0, y + 0.028, z);
    b.add(new THREE.PlaneGeometry(0.026, 0.026), 'glass', null, 0, y + 0.03, z + 0.021);
    b.add(new THREE.PlaneGeometry(0.026, 0.026), 'glass', null, 0, y + 0.03, z - 0.021, 0, Math.PI, 0);
    return y + 0.032;
  }
  if (kind === 'holo') {
    b.add(b.rbox(0.034, 0.01, 0.07), 'metal', COL.DARK, 0, y + 0.005, z);
    b.add(b.rbox(0.042, 0.05, 0.07), 'metal', COL.DARK, 0, y + 0.034, z);
    b.add(new THREE.PlaneGeometry(0.034, 0.036), 'glass', null, 0, y + 0.038, z + 0.036);
    b.add(new THREE.PlaneGeometry(0.034, 0.036), 'glass', null, 0, y + 0.038, z - 0.036, 0, Math.PI, 0);
    return y + 0.038;
  }
  if (kind === 'acog') {
    b.add(b.rbox(0.03, 0.014, 0.1), 'metal', COL.DARK, 0, y + 0.007, z);
    b.cylZ('metal', COL.DARK, 0.017, 0.13, 0, y + 0.034, z, 16);
    b.cylZ('metal', COL.DARK, 0.022, 0.035, 0, y + 0.034, z + 0.075, 16);
    b.cylZ('metal', COL.DARK, 0.019, 0.03, 0, y + 0.034, z - 0.075, 16);
    b.add(new THREE.CircleGeometry(0.019, 16), 'glass', null, 0, y + 0.034, z + 0.0935);
    b.add(new THREE.CircleGeometry(0.015, 16), 'glass', null, 0, y + 0.034, z - 0.0915, 0, Math.PI, 0);
    return y + 0.036;
  }
  if (kind === 'scope6') {
    b.add(b.rbox(0.03, 0.016, 0.06), 'metal', COL.DARK, 0, y + 0.008, z - 0.07);
    b.add(b.rbox(0.03, 0.016, 0.06), 'metal', COL.DARK, 0, y + 0.008, z + 0.1);
    b.cylZ('metal', COL.DARK, 0.017, 0.3, 0, y + 0.04, z + 0.02, 18);
    b.cylZ('metal', COL.DARK, 0.029, 0.06, 0, y + 0.04, z + 0.19, 18);
    b.cylZ('metal', COL.DARK, 0.022, 0.04, 0, y + 0.04, z - 0.14, 18);
    b.add(b.rbox(0.014, 0.014, 0.02), 'metal', COL.DARK, 0, y + 0.075, z + 0.02);                                     // turret
    b.add(new THREE.CircleGeometry(0.027, 18), 'glass', null, 0, y + 0.04, z + 0.2205);
    b.add(new THREE.CircleGeometry(0.02, 18), 'glass', null, 0, y + 0.04, z - 0.1605, 0, Math.PI, 0);
    return y + 0.045;
  }
  return lay.ironY;
}

function addMuzzle(b, kind, lay) {
  const z = lay.barrelEnd, y = lay.muzzleY;
  if (kind === 'supp') { b.cylZ('metal', COL.DARK, 0.0185, 0.15, 0, y, z - 0.015 + 0.075, 18); b.cylZ('metal', COL.STEEL, 0.0195, 0.012, 0, y, z + 0.14, 18); }
  else if (kind === 'comp') { b.cylZ('metal', COL.STEEL, 0.0135, 0.055, 0, y, z + 0.0, 14); for (const s of [-1, 1]) b.add(b.rbox(0.004, 0.02, 0.012), 'metal', COL.DARK, s * 0.014, y, z + 0.015); }
  else if (kind === 'flash') { b.cylZ('metal', COL.STEEL, 0.0135, 0.06, 0, y, z + 0.005, 12, 0.017); for (const a of [0, 1, 2]) b.add(b.rbox(0.004, 0.016, 0.03), 'metal', COL.DARK, Math.sin(a * 2.1) * 0.014, y + Math.cos(a * 2.1) * 0.014, z + 0.02, 0, 0, -a * 2.1); }
  else if (kind === 'choke') { b.cylZ('metal', COL.STEEL, 0.0165, 0.045, 0, y, z + 0.005, 14); b.cylZ('metal', COL.DARK, 0.0175, 0.008, 0, y, z - 0.012, 14); }
}

function addUnder(b, kind, lay) {
  const y = lay.underY, z = lay.underZ;
  if (kind === 'vgrip') b.add(b.rbox(0.026, 0.075, 0.032), 'poly', COL.POLY, 0, y - 0.04, z, 0.06, 0, 0);
  else if (kind === 'angled') { b.add(b.rbox(0.026, 0.03, 0.07), 'poly', COL.POLY, 0, y - 0.018, z, 0.0, 0, 0); b.add(b.rbox(0.024, 0.03, 0.04), 'poly', COL.POLY, 0, y - 0.03, z + 0.02, -0.5, 0, 0); }
  else if (kind === 'laser') { b.add(b.rbox(0.03, 0.026, 0.055), 'metal', COL.DARK, 0, y - 0.008, z); b.add(b.rbox(0.01, 0.01, 0.01), 'laser', null, 0, y - 0.008, z + 0.031); }
}

// ------------------------------------------------------------------------------------------------ assembly
export function buildGun(id, att) {
  const st = statsFor(id, att);
  if (!st) throw new Error('unknown gun ' + id);
  const a = st.att;
  const M = mats();
  const b = makeBuilder();
  const lay = WEAPON_BUILDERS[id](b, { lenAdd: st.lenAdd || 0, optic: a.optic, mag: a.mag });
  const sightY = addOptic(b, a.optic, lay);
  addMuzzle(b, a.muzzle, lay);
  addUnder(b, a.under, lay);
  const magH = lay.magDims ? addMag(b, a.mag, lay.magDims, lay.magTilt) : 0;

  const group = new THREE.Group();
  group.name = 'gun_' + id;
  const magazine = new THREE.Group();
  magazine.position.set(...lay.magPos);
  group.add(magazine);
  const pump = new THREE.Group();
  group.add(pump);

  const geos = [];
  const bake = (list, mat, parent, shadow, name) => {
    if (!list.length) return null;
    const g = mergeGeometries(list, false);
    if (!g) throw new Error('gun ' + id + ': geometries could not be merged (' + name + ')');
    list.forEach((x) => x.dispose());
    const m = new THREE.Mesh(g, mat);
    m.castShadow = shadow; m.receiveShadow = true; m.name = 'gun_' + name;
    parent.add(m); geos.push(g);
    return m;
  };
  bake(b.buckets.metal, M.metal, group, true, 'metal');
  bake(b.buckets.poly, M.poly, group, true, 'poly');
  bake(b.buckets.glass, M.glass, group, false, 'glass');
  bake(b.buckets.laser, M.laser, group, false, 'laser');
  bake(b.buckets.mag, M.poly, magazine, true, 'mag');
  bake(b.buckets.pump, M.poly, pump, true, 'pump');

  const mk = (p) => { const o = new THREE.Object3D(); o.position.set(...p); group.add(o); return o; };
  const muzzle = mk([0, lay.muzzleY, lay.barrelEnd + (st.len || 0)]);
  const gripR = mk([0, -0.03, -0.01]);
  const gripL = mk(lay.gripL);
  const stockPoint = mk(lay.stockPoint);
  const sightPoint = mk([0, sightY, -0.1]);
  const chargePoint = mk(lay.chargePoint);
  const ejectPoint = mk(lay.ejectPoint);
  const loadPort = mk(lay.loadPort || [0, 0.0, 0.1]);

  // under-barrel grip moves the support hand
  if (a.under === 'vgrip' || a.under === 'angled') gripL.position.set(0, lay.underY - 0.035, lay.underZ);

  return {
    id, group, muzzle, gripR, gripL, magazine, stockPoint, sightPoint, chargePoint, ejectPoint, loadPort,
    pump: lay.hasPump ? pump : null, pumpHome: pump.position.clone(),
    magHome: magazine.position.clone(), magHeight: magH, holdForward: lay.holdForward || 0,
    length: lay.barrelEnd + 0.3, stats: st,
    dispose() { for (const g of geos) g.dispose(); }
  };
}
