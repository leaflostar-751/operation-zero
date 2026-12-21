import * as THREE from 'three';
import { buildCarParts, CAR_TYPES, PAINTS, PART_COLORS } from './CarKit.js';
import { MeshBuilder } from '../world/HouseKit.js';

/**
 * CarRig: turns the procedural CarKit vehicles into DRIVABLE game vehicles (same contract as VehicleModels.buildVehicle):
 * group / bodyGroup / wheels[{pivot, spin, steer, radius, side, z}] / seat / handL / handR / pedalPoints / steeringWheel /
 * brakeLights / headlights / doorPoint / dims.
 * - wheels are separate meshes (spin + Ackermann steer), tyres + rims + discs
 * - glass is a real transparent material, so the interior (seats, dashboard, steering wheel) is visible through the windows
 * - tail lamps / headlamps are their own emissive materials (brake light + headlight glow)
 * - right-hand drive (local traffic rule): driver on the vehicle's right (-x), door on the right.
 */
export const RIG_INFO = {
  hatch: { name: 'City Hatch', kind: 'car', blurb: 'Small family hatchback' },
  sedan: { name: 'Compact Sedan', kind: 'car', blurb: 'Everyday 4-door saloon' },
  suv: { name: 'Mid-size SUV', kind: 'car', blurb: 'High-riding family 4x4' },
  pickup: { name: 'Double-cab Pickup', kind: 'car', blurb: 'Work pickup with load bed' },
  van: { name: 'Passenger Van', kind: 'car', blurb: 'High-roof 12-seater van' },
  bike70: { name: '70cc Bike', kind: 'bike', blurb: 'Everyday commuter motorbike' }
};
export const RIG_TUNE = {
  hatch: { vmax: 36, accel: 7.5, grip: 5.6, steerMax: 0.55, mass: 0.8, bodyRoll: 0.12, brake: 8, mu: 0.8 },
  sedan: { vmax: 42, accel: 8, grip: 5.6, steerMax: 0.5, mass: 1.0, bodyRoll: 0.09, brake: 8.5, mu: 0.85 },
  suv: { vmax: 40, accel: 7.5, grip: 5.0, steerMax: 0.5, mass: 1.4, bodyRoll: 0.12, brake: 8, mu: 0.8 },
  pickup: { vmax: 38, accel: 7, grip: 4.8, steerMax: 0.5, mass: 1.5, bodyRoll: 0.12, brake: 7.5, mu: 0.78 },
  van: { vmax: 34, accel: 5.5, grip: 4.4, steerMax: 0.5, mass: 1.7, bodyRoll: 0.14, brake: 7, mu: 0.75 },
  bike70: { vmax: 30, accel: 5.5, grip: 6.0, steerMax: 0.62, mass: 0.3, bodyRoll: 0, brake: 8, mu: 1.0 }
};
const DEFAULT_PAINT = { hatch: PAINTS.silver, sedan: PAINTS.white, suv: PAINTS.maroon, pickup: PAINTS.beige, van: PAINTS.white, bike70: PAINTS.red };
const SEAT_COL = { hatch: 0x5a5d62, sedan: 0xb9aa88, suv: 0x232326, pickup: 0x4c4f54, van: 0x55585d };

const near = (c, ref) => Math.abs(c[0] - ref.r) <= 0.07 * ref.r + 0.004 && Math.abs(c[1] - ref.g) <= 0.07 * ref.g + 0.004 && Math.abs(c[2] - ref.b) <= 0.07 * ref.b + 0.004;

/** split a non-indexed vertex-coloured geometry into body / glass / tail / lamp by the baked colour of each triangle */
function splitByColor(geo) {
  const P = geo.attributes.position, N = geo.attributes.normal, C = geo.attributes.color;
  const refs = { glass: new THREE.Color(PART_COLORS.GLASS), tail: new THREE.Color(PART_COLORS.TAIL), lamp: new THREE.Color(PART_COLORS.LAMP) };
  const out = { body: { p: [], n: [], c: [] }, glass: { p: [], n: [], c: [] }, tail: { p: [], n: [], c: [] }, lamp: { p: [], n: [], c: [] } };
  for (let i = 0; i < P.count; i += 3) {
    const col = [(C.getX(i) + C.getX(i + 1) + C.getX(i + 2)) / 3, (C.getY(i) + C.getY(i + 1) + C.getY(i + 2)) / 3, (C.getZ(i) + C.getZ(i + 1) + C.getZ(i + 2)) / 3];
    let k = 'body';
    if (near(col, refs.glass)) k = 'glass'; else if (near(col, refs.tail)) k = 'tail'; else if (near(col, refs.lamp)) k = 'lamp';
    const o = out[k];
    for (let v = 0; v < 3; v++) { o.p.push(P.getX(i + v), P.getY(i + v), P.getZ(i + v)); o.n.push(N.getX(i + v), N.getY(i + v), N.getZ(i + v)); o.c.push(C.getX(i + v), C.getY(i + v), C.getZ(i + v)); }
  }
  const mk = (o) => {
    if (!o.p.length) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(o.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(o.n, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(o.c, 3));
    g.computeBoundingBox(); g.computeBoundingSphere();
    return g;
  };
  return { body: mk(out.body), glass: mk(out.glass), tail: mk(out.tail), lamp: mk(out.lamp) };
}

/** seats, dashboard, console, floor and headliner of a lofted car (right-hand drive); returns the geometry */
function buildInterior(type, p, seatCol, lod) {
  const b = new MeshBuilder(500 + type.length, lod), hw = p.W / 2, S = seatCol;
  const DASH = 0x2a2b2e, FLOOR = 0x232326, LINER = 0xcfc8b8, sz = p.zrf - 0.28, sx = -Math.min(0.4, p.W * 0.22);
  const top = p.g + 0.38, hwc = hw * p.cab * 0.9;
  b.box(-hw + 0.12, p.g + 0.05, p.zt + 0.25, hw - 0.12, p.g + 0.1, p.zc - 0.1, FLOOR);
  const seat = (x, z, wide, tall = 0.56) => {
    b.box(x - wide / 2, top - 0.15, z - 0.22, x + wide / 2, top, z + 0.26, S);                              // cushion
    b.boxR(x, top + tall / 2 - 0.02, z - 0.27, wide, tall, 0.12, -0.2, 0, 0, S);                           // back rest (reclined)
    b.box(x - 0.11, top + tall - 0.02, z - 0.33, x + 0.11, top + tall + 0.17, z - 0.24, S);                  // head rest
  };
  seat(sx, sz, 0.48); seat(-sx, sz, 0.48);
  const rows = type === 'van' ? 3 : 1;
  for (let r = 0; r < rows; r++) {
    const rz = sz - 0.95 - r * 0.85;
    if (rz < p.zt + 0.35) break;
    const n = type === 'van' ? 3 : 3, w = (hw - 0.22) * 2 / n;
    if (type === 'pickup' || type === 'van' || true) for (let i = 0; i < n; i++) seat(-hw + 0.22 + w * (i + 0.5), rz, w - 0.04, 0.5);
  }
  // dashboard + instrument hood + centre console
  const d0 = sz + 0.6, d1 = p.zc - 0.02;
  b.box(-hw + 0.08, p.belt - 0.42, d0, hw - 0.08, p.belt - 0.04, d1, DASH);
  b.box(sx - 0.3, p.belt - 0.04, d0, sx + 0.3, p.belt + 0.07, d0 + 0.26, DASH);
  b.box(-0.09, p.g + 0.1, sz - 0.1, 0.09, p.g + 0.42, d0 + 0.05, DASH);
  b.box(-0.3, p.belt - 0.3, d0 - 0.02, -0.0 + 0.3, p.belt - 0.14, d0 + 0.0, 0x151516);                       // centre stack
  // door cards (inner side panels) and headliner
  for (const sd of [1, -1]) b.box(sd * (hw - 0.17), p.g + 0.22, p.zrr - 0.15, sd * (hw - 0.12), p.belt - 0.06, p.zrf + 0.25, 0x3a3b3e);
  b.box(-hwc * 0.66, p.H - 0.115, p.zrr + 0.12, hwc * 0.66, p.H - 0.08, p.zrf - 0.1, LINER);   // sits fully inside the roof shell (roof is H-0.01 flat, falls to H-0.06 at the edges)
  const g = b.build(); g.userData = { seat: { x: sx, y: top, z: sz }, wheelZ: sz + 0.5, wheelY: p.belt - 0.14 };
  return g;
}

function steeringWheelGeo() {
  const b = new MeshBuilder(77, 0);
  b.geo(new THREE.TorusGeometry(0.185, 0.017, 6, 20), new THREE.Matrix4(), 0x1b1c1e, { j: 0 });
  b.geo(new THREE.CylinderGeometry(0.05, 0.05, 0.05, 10), new THREE.Matrix4().makeRotationX(Math.PI / 2), 0x232326, { j: 0 });
  for (const a of [0, 2.1, 4.2]) b.boxR(Math.cos(a) * 0.09, Math.sin(a) * 0.09, 0, 0.18, 0.018, 0.016, 0, 0, a, 0x232326);
  return b.build();
}

export function buildRigVehicle(type, color) {
  const info = RIG_INFO[type], ct = CAR_TYPES[type];
  const paint = color ?? DEFAULT_PAINT[type];
  const parts = buildCarParts(type, { paint });
  const bike = info.kind === 'bike';
  const group = new THREE.Group(); group.name = 'vehicle_' + type;
  const bodyGroup = new THREE.Group(); group.add(bodyGroup);

  const bodyMat = new THREE.MeshStandardMaterial({ name: 'car_paint', vertexColors: true, roughness: 0.34, metalness: 0.38, side: THREE.DoubleSide });
  const glassMat = new THREE.MeshStandardMaterial({ name: 'glass', color: 0x0d1a22, roughness: 0.05, metalness: 0.0, transparent: true, opacity: 0.36, depthWrite: false });
  const brakeMat = new THREE.MeshStandardMaterial({ name: 'brake_light', color: 0x8a1010, emissive: new THREE.Color(0xff1010), emissiveIntensity: 0.5, roughness: 0.3 });
  const headMat = new THREE.MeshStandardMaterial({ name: 'head_light', color: 0xe8e4d2, emissive: new THREE.Color(0xfff2d0), emissiveIntensity: 0.6, roughness: 0.2 });
  const wheelMat = new THREE.MeshStandardMaterial({ name: 'wheel', vertexColors: true, roughness: 0.62, metalness: 0.2 });
  const trimMat = new THREE.MeshStandardMaterial({ name: 'interior', vertexColors: true, roughness: 0.88, metalness: 0.0 });
  const add = (geo, mat, parent = bodyGroup, shadow = true) => { if (!geo) return null; const m = new THREE.Mesh(geo, mat); m.castShadow = shadow; m.receiveShadow = true; parent.add(m); return m; };

  const sp = splitByColor(parts.body);
  add(sp.body, bodyMat); add(sp.glass, glassMat, bodyGroup, false); add(sp.tail, brakeMat); add(sp.lamp, headMat);

  const wheels = [];
  const mkWheel = (w, parent, front) => {
    const pivot = new THREE.Group(), spin = new THREE.Group();
    pivot.position.set(w.x, w.y, w.z); pivot.add(spin); parent.add(pivot);
    add(w.geo, wheelMat, spin);
    wheels.push({ pivot, spin, steer: !!front, radius: w.R, side: w.x >= 0 ? 1 : -1, z: w.z });
    return { pivot, spin };
  };

  let seat, handL, handR, pedalPoints, pegs, steeringWheel = { rotation: { z: 0 } }, doorX, seatXs, seatZs;
  const mk = (x, y, z, parent = bodyGroup) => { const o = new THREE.Object3D(); o.position.set(x, y, z); parent.add(o); return o; };
  let dims;
  if (!bike) {
    const p = parts.spec;
    const interior = buildInterior(type, p, SEAT_COL[type] ?? 0x4c4f54, 0);
    add(interior, trimMat);
    const u = interior.userData;
    for (const w of parts.wheels) mkWheel(w, bodyGroup, w.z > 0);
    // steering wheel: outer group tilts the column, inner group is what the game rotates
    const outer = new THREE.Group(); outer.position.set(u.seat.x, u.wheelY, u.wheelZ); outer.rotation.x = 0.5; bodyGroup.add(outer);
    const inner = new THREE.Group(); outer.add(inner);
    add(steeringWheelGeo(), trimMat, inner, false);
    steeringWheel = inner;
    seat = mk(u.seat.x, u.seat.y, u.seat.z);
    handL = mk(u.seat.x + 0.17, u.wheelY + 0.07, u.wheelZ - 0.07); handR = mk(u.seat.x - 0.17, u.wheelY + 0.07, u.wheelZ - 0.07);
    pedalPoints = { accel: mk(u.seat.x - 0.06, p.g + 0.11, u.seat.z + 0.74), brake: mk(u.seat.x + 0.09, p.g + 0.11, u.seat.z + 0.74), rest: mk(u.seat.x + 0.3, p.g + 0.09, u.seat.z + 0.62) };
    doorX = -(ct.W / 2 + 0.85); seatZs = u.seat.z;
    dims = { length: ct.L, width: ct.W, height: ct.H, wheelRadius: p.R, wheelbase: ct.wheelbase, zCenter: 0, halfExtents: { x: ct.W / 2 - 0.02, y: ct.H / 2, z: ct.L / 2 - 0.05 } };
  } else {
    const rear = parts.wheels.find((w) => w.z < 0), front = parts.wheels.find((w) => w.z > 0);
    mkWheel(rear, bodyGroup, false);
    const piv = parts.front.pivot, fp = new THREE.Group(); fp.position.set(piv[0], piv[1], piv[2]); bodyGroup.add(fp);
    add(parts.front.geo, bodyMat, fp);
    const sw = { x: 0, y: front.y - piv[1], z: front.z - piv[2] };
    const spin = new THREE.Group(); spin.position.set(sw.x, sw.y, sw.z); fp.add(spin); add(front.geo, wheelMat, spin);
    wheels.push({ pivot: fp, spin, steer: true, radius: front.R, side: 1, z: front.z });
    seat = mk(0, 0.88, -0.32);
    const zb = 0.62 - 0.2, yb = 1.02;
    handL = mk(0.3 - piv[0], yb + 0.03 - piv[1], zb - 0.02 - piv[2], fp); handR = mk(-0.3 - piv[0], yb + 0.03 - piv[1], zb - 0.02 - piv[2], fp);
    pedalPoints = { accel: mk(0, 0.2, 0.2), brake: mk(0.05, 0.2, 0.2), rest: mk(0.3, 0.2, 0.1) };
    pegs = { L: mk(0.24, 0.36, -0.22), R: mk(-0.24, 0.36, -0.22) };
    doorX = ct.W / 2 + 0.85; seatZs = -0.32;
    dims = { length: ct.L, width: ct.W, height: ct.H, wheelRadius: 0.3, wheelbase: ct.wheelbase, zCenter: 0, halfExtents: { x: ct.W / 2 - 0.02, y: ct.H / 2, z: ct.L / 2 - 0.05 } };
  }
  group.traverse((o) => { if (o.isMesh) o.frustumCulled = true; });
  const out = {
    group, bodyGroup, wheels, info, seat, handL, handR, pedalPoints, pegs, steeringWheel,
    brakeLights: [brakeMat], headlights: [headMat],
    doorPoint: new THREE.Vector3(doorX, 0, seatZs), cameraHeight: ct.H + 0.45, dims, rig: true
  };
  if (bike) out.handlebar = { L: handL, R: handR };
  return out;
}
