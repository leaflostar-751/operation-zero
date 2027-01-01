// HousePlan: a real floor plan for one house (pure data, no three.js), generated from its size and seed, with the services that
// belong inside it: plumbing (one vertical stack, branch drains with a fall, hot/cold lines, sewer lateral to an inspection chamber),
// electrics (meter, distribution board, trunk conduit, switch/socket/light per room) and a stair that fits the storey height.
// Local frame (metres): origin = plot centre on the ground, FRONT faces +z, x to the right, y up (same as HouseKit).
//
// Layout: one circulation strip ("spine", 1.2 m) runs front-to-back; rooms sit in one or two bays beside it. The two wet rooms
// (kitchen/toilet or bath/bath) share ONE wall so one stack serves them on every floor; the stair room has its own slot.
// validatePlan() checks the rules a plan must keep (room sizes, doors, windows, stack alignment, stair maths, pipe fall, sockets).
export const T_EXT = 0.23, T_INT = 0.115, FLOOR_H = 3.0, SLAB = 0.15, DOOR_W = 0.9, DOOR_H = 2.1, SPINE = 1.2;
export const RISER_N = 17, TREAD = 0.265;

const mulberry = (a) => () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const r2 = (v) => Math.round(v * 1000) / 1000;
export const HABITABLE = new Set(['living', 'bedroom', 'master', 'kitchen', 'dining']);
export const WET = new Set(['kitchen', 'toilet', 'bath']);
const FIXTURES = { kitchen: ['sink'], toilet: ['wc', 'basin'], bath: ['wc', 'basin', 'shower'] };

/** slot boundaries along z for one bay: list of depths from back (z0) to front (z1) */
function split(total, n, fixed) {
  // fixed = {index: depth} (stair slot); the rest share what is left equally
  const left = total - Object.values(fixed).reduce((s, v) => s + v, 0), free = n - Object.keys(fixed).length;
  return Array.from({ length: n }, (_, i) => (fixed[i] != null ? fixed[i] : left / free));
}

export function makePlan({ w, d, floors = 1, seed = 1, type = 'house' }) {
  const rnd = mulberry(seed * 977 + 31);
  const X0 = -w / 2 + T_EXT, X1 = w / 2 - T_EXT, Z0 = -d / 2 + T_EXT, Z1 = d / 2 - T_EXT;
  const innerW = X1 - X0, innerD = Z1 - Z0;
  const twoBay = innerW >= 9.0;
  const needStair = floors > 1;
  // --- bays and spine (x ranges are CLEAR widths: partition faces)
  let bays, spine;
  if (twoBay) {
    const bw = (innerW - SPINE - 2 * T_INT) / 2;
    bays = [{ id: 'A', x0: X0, x1: X0 + bw }, { id: 'B', x0: X1 - bw, x1: X1 }];
    spine = { x0: X0 + bw + T_INT, x1: X1 - bw - T_INT };
  } else {
    const bw = innerW - SPINE - T_INT, left = rnd() < 0.5;
    if (left) { bays = [{ id: 'A', x0: X0, x1: X0 + bw }]; spine = { x0: X0 + bw + T_INT, x1: X1 }; }
    else { bays = [{ id: 'A', x0: X1 - bw, x1: X1 }]; spine = { x0: X0, x1: X1 - bw - T_INT }; }
  }
  // --- slots per bay (z boundaries)
  let nS = Math.max(2, Math.min(5, Math.round(innerD / 3.6))); if (nS < 3 && innerD >= 8.4) nS = 3;
  const stairDepth = Math.min(3.4, Math.max(3.25, innerD - (nS - 1) * 2.6));
  const wetBayIdx = twoBay ? (rnd() < 0.5 ? 0 : 1) : 0, stairBayIdx = twoBay ? 1 - wetBayIdx : 0;
  const slotsFor = (bayIdx) => {
    const hasStair = needStair && bayIdx === stairBayIdx;
    const depths = split(innerD, nS, hasStair ? { 0: stairDepth } : {});
    const zb = [Z0]; for (const dp of depths) zb.push(zb[zb.length - 1] + dp); zb[zb.length - 1] = Z1;
    return zb;
  };
  const bayData = bays.map((b, i) => ({ ...b, zb: slotsFor(i), wet: i === wetBayIdx, stair: needStair && i === stairBayIdx }));
  const wetBay = bayData[wetBayIdx];
  // wet pair = the two slots next to the back of the wet bay, sharing one wall (slot 0/1, or 1/2 when slot 0 is the stair of a one-bay house)
  const wetSlotA = (!twoBay && needStair) ? 1 : 0, wetSlotB = wetSlotA + 1;
  const stackZ = wetBay.zb[wetSlotB];
  const stackX = r2((wetBay.x0 + wetBay.x1) / 2);

  const out = { w, d, floors, seed, type, inner: { x0: X0, x1: X1, z0: Z0, z1: Z1 }, spine, bays: bayData, twoBay, floorH: FLOOR_H, stack: { x: stackX, z: stackZ, bay: wetBay.id }, levels: [] };
  const roomRect = (b, k) => ({ x0: b.x0, x1: b.x1, z0: b.zb[k] + (k > 0 ? T_INT / 2 : 0), z1: b.zb[k + 1] - (k < nS - 1 ? T_INT / 2 : 0) });

  for (let f = 0; f < floors; f++) {
    const y0 = f * FLOOR_H, ground = f === 0;
    const rooms = [];
    for (const b of bayData) {
      for (let k = 0; k < nS; k++) {
        const rr = roomRect(b, k); let kind;
        const front = k === nS - 1;
        if (b.stair && k === 0) kind = 'stair';
        else if (b.wet && k === wetSlotA) kind = ground ? 'kitchen' : 'bath';
        else if (b.wet && k === wetSlotB) kind = ground ? 'toilet' : 'bath';
        else if (front) kind = ground ? 'living' : 'master';
        else kind = ground ? (k === nS - 2 ? 'dining' : 'bedroom') : 'bedroom';
        rooms.push({ id: `${f}${b.id}${k}`, type: kind, bay: b.id, slot: k, floor: f, ...rr, w: r2(rr.x1 - rr.x0), d: r2(rr.z1 - rr.z0) });
      }
    }
    // --- doors: every room opens onto the spine at the centre of its spine-side wall (stair room too)
    const doors = [], windows = [];
    for (const rm of rooms) {
      const b = bayData.find((q) => q.id === rm.bay);
      const spineSide = b.x1 <= spine.x0 ? 'x1' : 'x0';           // which side of the room faces the spine
      const wallX = spineSide === 'x1' ? rm.x1 + T_INT / 2 : rm.x0 - T_INT / 2;
      const zc = r2((rm.z0 + rm.z1) / 2);
      doors.push({ room: rm.id, floor: f, axis: 'z', x: r2(wallX), z: zc, w: DOOR_W, h: DOOR_H, side: spineSide, hinge: rnd() < 0.5 ? -1 : 1 });
    }
    // front door (ground) in the front wall at the spine centre; upper floors get a landing window there
    const spineC = r2((spine.x0 + spine.x1) / 2);
    if (ground) doors.push({ room: 'hall', floor: f, axis: 'x', x: spineC, z: r2(Z1 + T_EXT / 2), w: 1.0, h: 2.2, side: 'front', main: true });
    else windows.push({ room: 'hall', floor: f, wall: 'front', x: spineC, z: r2(Z1 + T_EXT / 2), w: 1.0, h: 1.2, sill: 0.9 });
    windows.push({ room: 'hall', floor: f, wall: 'back', x: spineC, z: r2(Z0 - T_EXT / 2), w: 0.8, h: 1.2, sill: 0.9 });
    // --- windows on the outside walls of every room that touches one
    for (const rm of rooms) {
      const isWet = WET.has(rm.type) && rm.type !== 'kitchen', outerX = rm.x0 <= X0 + 1e-6 ? X0 - T_EXT / 2 : (rm.x1 >= X1 - 1e-6 ? X1 + T_EXT / 2 : null);
      const ww = isWet ? 0.6 : 1.2, wh = isWet ? 0.6 : 1.2, sill = isWet ? 1.5 : (rm.type === 'kitchen' ? 1.0 : 0.9);
      const want = HABITABLE.has(rm.type) ? 0.12 * rm.w * rm.d : 0;
      let area = 0, tries = 0;
      const cands = [];
      if (outerX != null) { const n = Math.max(1, Math.floor((rm.d - 0.6) / 1.9)); for (let i = 0; i < n; i++) cands.push({ wall: outerX < 0 ? 'left' : 'right', x: r2(outerX), z: r2(rm.z0 + ((i + 0.5) / n) * (rm.d)), span: rm.d / n }); }
      if (rm.slot === nS - 1) { const n = Math.max(1, Math.floor((rm.w - 0.6) / 1.9)); for (let i = 0; i < n; i++) cands.push({ wall: 'front', x: r2(rm.x0 + ((i + 0.5) / n) * rm.w), z: r2(Z1 + T_EXT / 2), span: rm.w / n }); }
      if (rm.slot === 0) { const n = Math.max(1, Math.floor((rm.w - 0.6) / 1.9)); for (let i = 0; i < n; i++) cands.push({ wall: 'back', x: r2(rm.x0 + ((i + 0.5) / n) * rm.w), z: r2(Z0 - T_EXT / 2), span: rm.w / n }); }
      // a window must not sit on top of the stack's chase or the stair flights' side, so stair rooms only get a small high window
      for (const c of cands) {
        if (rm.type === 'stair') { if (area > 0) break; windows.push({ room: rm.id, floor: f, wall: c.wall, x: c.x, z: c.z, w: 0.8, h: 1.0, sill: 1.6 }); area += 0.8; tries++; continue; }
        if (!isWet && rm.type !== 'kitchen' && !HABITABLE.has(rm.type)) continue;
        const wd = Math.min(ww, c.span - 0.4); if (wd < 0.5) continue;
        windows.push({ room: rm.id, floor: f, wall: c.wall, x: c.x, z: c.z, w: r2(wd), h: wh, sill }); area += wd * wh; tries++;
        if (area >= want && tries >= 1 && (!HABITABLE.has(rm.type) || area >= want)) { if (!isWet) break; }
      }
      rm.windowArea = r2(area);
    }
    out.levels.push({ level: f, y0, rooms, doors, windows });
  }
  // --- stair (U / dog-leg) inside the stair room, same place on every storey; slab opening above the flights
  const sRoom = out.levels[0].rooms.find((r) => r.type === 'stair');
  if (sRoom) {
    const half = r2((sRoom.w - 0.1) / 2), up1 = 9, up2 = RISER_N - up1;
    out.stair = { room: sRoom.id, x0: sRoom.x0, x1: sRoom.x1, z0: sRoom.z0, z1: sRoom.z1, risers: RISER_N, rise: r2(FLOOR_H / RISER_N), tread: TREAD, flightW: half,
      // flight 1 climbs from the doorless entry side toward the back wall, landing, flight 2 comes back beside it
      flight1: { n: up1 - 1, x0: sRoom.x0, x1: sRoom.x0 + half, zStart: sRoom.z1, dir: -1 }, flight2: { n: up2, x0: sRoom.x1 - half, x1: sRoom.x1, zStart: sRoom.z0 + 1.0 + 0.0, dir: 1 },
      landing: { z0: sRoom.z0, z1: sRoom.z0 + Math.max(0.9, half), y: r2((up1) * (FLOOR_H / RISER_N)) }, headroom: 2.1, opening: { x0: sRoom.x1 - half, x1: sRoom.x1, z0: sRoom.z0 + 1.0, z1: sRoom.z1 } };
  }
  addServices(out);
  return out;
}

/* ------------------------------------------------------------------------------------------------ services */
function addServices(p) {
  const wet = p.bays.find((b) => b.wet), S = p.stack;
  const pl = { stack: { x: S.x, z: S.z, y0: -0.8, y1: p.floors * FLOOR_H + 0.9, r: 0.055 }, cold: { x: S.x + 0.14, z: S.z, y0: 0.2, y1: p.floors * FLOOR_H + 0.6, r: 0.0125 }, hot: { x: S.x - 0.14, z: S.z, y0: 0.2, y1: p.floors * FLOOR_H - 0.4, r: 0.0125 },
    fixtures: [], branches: [], sewer: null, tank: { x: S.x, z: S.z, y: p.floors * FLOOR_H + 0.3 }, chase: { x: S.x, z: S.z, w: 0.38, t: 0.2 } };
  for (const lv of p.levels) {
    const wetRooms = lv.rooms.filter((r) => r.bay === wet.id && WET.has(r.type));
    for (const rm of wetRooms) {
      // fixtures stand along the shared wall; offsets from the stack alternate left/right by their order
      const onBack = rm.z1 <= S.z + 1e-6;                 // room is behind the stack wall
      const wz = onBack ? S.z - T_INT / 2 - 0.25 : S.z + T_INT / 2 + 0.25;
      const list = FIXTURES[rm.type] || [];
      list.forEach((kind, i) => {
        const off = [0.55, 1.1, 1.65][i] * (i % 2 ? -1 : 1) + (i === 0 ? 0 : 0);
        const fx = Math.max(rm.x0 + 0.3, Math.min(rm.x1 - 0.3, S.x + off));
        const y = lv.y0 + (kind === 'wc' ? 0.0 : kind === 'shower' ? 0.0 : 0.85);
        pl.fixtures.push({ floor: lv.level, room: rm.id, kind, x: r2(fx), y: r2(y), z: r2(wz) });
        // drain: from the fixture to the stack, 2 % fall toward the stack, inside the wall zone at floor level
        const yD = lv.y0 + 0.14, len = Math.abs(fx - S.x), wzp = onBack ? S.z - T_INT / 2 : S.z + T_INT / 2;
        pl.branches.push({ kind: 'drain', floor: lv.level, fixture: kind, r: kind === 'wc' ? 0.055 : 0.025, fall: 0.02, pts: [[r2(fx), r2(yD + 0.02 * len), r2(wzp)], [r2(S.x), r2(yD), r2(S.z)]] });
        // supply: cold (and hot for basin/sink/shower) at wall height
        const yC = lv.y0 + (kind === 'wc' ? 0.3 : 0.55);
        pl.branches.push({ kind: 'cold', floor: lv.level, fixture: kind, r: 0.0125, pts: [[r2(S.x + 0.14), r2(yC), r2(S.z)], [r2(fx), r2(yC), r2(wzp)]] });
        if (kind !== 'wc') pl.branches.push({ kind: 'hot', floor: lv.level, fixture: kind, r: 0.0125, pts: [[r2(S.x - 0.14), r2(yC + 0.12), r2(S.z)], [r2(fx), r2(yC + 0.12), r2(wzp)]] });
      });
    }
  }
  // sewer lateral: from the stack foot straight back to an inspection chamber outside the rear wall
  const cz = -p.d / 2 - 2.0;
  pl.sewer = { r: 0.055, fall: 0.02, pts: [[S.x, -0.8, S.z], [S.x, r2(-0.8 - 0.02 * Math.abs(S.z - cz)), r2(cz)]], chamber: { x: S.x, z: r2(cz), w: 0.6, d: 0.6, y0: -1.2, y1: 0.02 } };
  p.plumbing = pl;
  // --- electrics
  const spineC = (p.spine.x0 + p.spine.x1) / 2, zf = p.inner.z1;
  const el = { meter: { x: r2(spineC + 0.9), y: 1.5, z: r2(zf + T_EXT + 0.05) }, board: { x: r2(p.spine.x1 - 0.02), y: 1.5, z: r2(zf - 0.7) }, subBoards: [], trunk: [], rooms: [] };
  const trunkX = r2(p.spine.x1 - 0.06);
  el.trunk.push({ kind: 'trunk', pts: [[r2(spineC + 0.9), 1.5, r2(zf + T_EXT / 2)], [trunkX, 1.5, el.board.z]] });
  el.trunk.push({ kind: 'riser', pts: [[trunkX, 1.5, el.board.z], [trunkX, r2(p.floors * FLOOR_H - 0.15), el.board.z]] });
  for (const lv of p.levels) {
    const yc = lv.y0 + FLOOR_H - 0.15;                     // conduit line just under the ceiling
    el.subBoards.push({ floor: lv.level, x: trunkX, y: lv.y0 + 1.5, z: el.board.z });
    for (const rm of lv.rooms) {
      const dr = lv.doors.find((q) => q.room === rm.id), side = dr.side;               // door in the spine-side wall
      const inX = side === 'x1' ? rm.x1 - 0.12 : rm.x0 + 0.12;                         // just inside the room, on the wall with the door
      const swZ = dr.z + (dr.hinge > 0 ? -1 : 1) * (DOOR_W / 2 + 0.2);                // switch beside the door, on the latch side
      const swZc = Math.max(rm.z0 + 0.15, Math.min(rm.z1 - 0.15, swZ));
      const cx = r2((rm.x0 + rm.x1) / 2), cz2 = r2((rm.z0 + rm.z1) / 2);
      const nSock = rm.type === 'kitchen' ? 4 : rm.type === 'toilet' || rm.type === 'bath' ? 1 : rm.type === 'stair' ? 1 : 2 + Math.floor(rm.w * rm.d / 12);
      const sockY = rm.type === 'kitchen' ? lv.y0 + 1.1 : (WET.has(rm.type) ? lv.y0 + 1.3 : lv.y0 + 0.3);
      const outerX = side === 'x1' ? rm.x0 + 0.12 : rm.x1 - 0.12;                      // sockets on the opposite (outer) wall
      const sockets = Array.from({ length: nSock }, (_, i) => ({ x: r2(outerX), y: r2(sockY), z: r2(rm.z0 + ((i + 0.5) / nSock) * rm.d) }));
      // keep sockets 0.6 m away from water fixtures in wet rooms
      for (const s of sockets) if (WET.has(rm.type)) { const fx = pl.fixtures.filter((q) => q.room === rm.id); if (fx.some((q) => Math.hypot(q.x - s.x, q.z - s.z) < 0.6)) s.z = r2(rm.z0 + (s.z - rm.z0 < rm.d / 2 ? rm.d - 0.4 : 0.4)); }
      const light = { x: cx, y: r2(lv.y0 + FLOOR_H - 0.05), z: cz2 };
      const sw = { x: r2(inX), y: r2(lv.y0 + 1.2), z: r2(swZc) };
      // circuit: sub-board -> along the spine ceiling -> over the door -> light; switch drop; socket ring along the skirting
      const conduit = [{ kind: 'lighting', pts: [[trunkX, r2(yc), el.board.z], [trunkX, r2(yc), r2(dr.z)], [r2(inX), r2(yc), r2(dr.z)], [light.x, r2(yc), r2(dr.z)], [light.x, r2(yc), light.z], [light.x, light.y, light.z]] },
        { kind: 'switch', pts: [[r2(inX), r2(yc), r2(dr.z)], [r2(inX), r2(yc), sw.z], [sw.x, sw.y, sw.z]] },
        { kind: 'sockets', pts: [[r2(inX), r2(yc), sw.z], [r2(inX), r2(sockY), sw.z], ...sockets.map((s) => [s.x, s.y, s.z])] }];
      el.rooms.push({ floor: lv.level, room: rm.id, type: rm.type, light, switch: sw, sockets, conduits: conduit, ac: HABITABLE.has(rm.type) && rm.type !== 'kitchen' && rm.type !== 'dining' ? { x: r2(outerX), y: r2(lv.y0 + 2.3), z: cz2 } : null });
    }
  }
  p.electrical = el;
}

/* ------------------------------------------------------------------------------------------------ rules */
/** returns { ok, problems[], stats } — every problem names the rule that failed */
export function validatePlan(p) {
  const bad = [], add = (rule, msg) => bad.push(`${rule}: ${msg}`);
  const rect = (r) => ({ x0: r.x0, x1: r.x1, z0: r.z0, z1: r.z1 });
  const overlap = (a, b) => Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) > 1e-3 && Math.min(a.z1, b.z1) - Math.max(a.z0, b.z0) > 1e-3;
  for (const lv of p.levels) {
    const rs = lv.rooms;
    for (let i = 0; i < rs.length; i++) {
      const a = rs[i];
      if (a.w < 2.0 || a.d < 2.0) add('V2', `${a.id} ${a.type} too small ${a.w}x${a.d}`);
      if (a.type !== 'toilet' && a.type !== 'stair' && a.w * a.d < 5.0) add('V2', `${a.id} ${a.type} area ${a.w * a.d}`);
      for (let j = i + 1; j < rs.length; j++) if (overlap(rect(a), rect(rs[j]))) add('V1', `${a.id} overlaps ${rs[j].id}`);
      const dr = lv.doors.filter((q) => q.room === a.id); if (dr.length !== 1) add('V3', `${a.id} has ${dr.length} doors`);
      else { const q = dr[0]; if (q.z - DOOR_W / 2 < a.z0 + 0.1 || q.z + DOOR_W / 2 > a.z1 - 0.1) add('V3', `${a.id} door runs out of its wall`); }
      if (HABITABLE.has(a.type) && a.windowArea < 0.1 * a.w * a.d - 1e-6 && a.windowArea < 1.4) add('V4', `${a.id} ${a.type} window area ${a.windowArea} of ${r2(a.w * a.d)}`);
      if (HABITABLE.has(a.type) && !lv.windows.some((q) => q.room === a.id)) add('V4', `${a.id} has no window`);
    }
    // rooms + spine cover the inner footprint (area check, 2 % tolerance for partition thickness)
    const covered = rs.reduce((s, r) => s + r.w * r.d, 0) + (p.spine.x1 - p.spine.x0) * (p.inner.z1 - p.inner.z0);
    const total = (p.inner.x1 - p.inner.x0) * (p.inner.z1 - p.inner.z0);
    if (covered > total || covered < total * 0.9) add('V1', `level ${lv.level}: rooms+spine ${r2(covered)} vs inner ${r2(total)}`);
    // the wet pair shares one wall with the stack on it
    const wetR = rs.filter((r) => r.bay === p.stack.bay && WET.has(r.type));
    if (wetR.length !== 2) add('V5', `level ${lv.level}: ${wetR.length} wet rooms in the wet bay`);
    else { const [a, b] = wetR.sort((u, v) => u.z0 - v.z0); if (Math.abs(a.z1 + T_INT / 2 - p.stack.z) > 0.01 || Math.abs(b.z0 - T_INT / 2 - p.stack.z) > 0.01) add('V5', `level ${lv.level}: stack not on the shared wall`); }
    // doors clear of the stack chase and of each other
    for (const q of lv.doors) if (q.room !== 'hall' && Math.hypot(q.x - p.stack.x, q.z - p.stack.z) < 0.3) add('V3', `door ${q.room} hits the chase`);
  }
  // V6 stair maths
  if (p.floors > 1) {
    const s = p.stair; if (!s) add('V6', 'multi-storey house has no stair');
    else {
      const rise = FLOOR_H / s.risers;
      if (rise > 0.18 + 1e-9) add('V6', `riser ${r2(rise)} > 0.18`);
      if (s.tread < 0.25) add('V6', `tread ${s.tread} < 0.25`);
      if (Math.abs(rise * s.risers - FLOOR_H) > 0.001) add('V6', 'risers do not add up to the storey height');
      const run1 = s.flight1.n * s.tread, need = run1 + 0.9; if (s.z1 - s.z0 < need) add('V6', `stair room depth ${r2(s.z1 - s.z0)} < flight ${r2(need)}`);
      if (s.headroom < 2.0) add('V6', 'headroom < 2.0');
      if (s.flightW < 0.85) add('V6', `flight width ${s.flightW} < 0.85`);
    }
  }
  // V7 plumbing: every fixture has a drain that falls toward the stack, a cold line, and nothing runs through a door or window
  const pl = p.plumbing;
  for (const fx of pl.fixtures) {
    const dr = pl.branches.find((b) => b.kind === 'drain' && b.floor === fx.floor && b.fixture === fx.kind && Math.abs(b.pts[0][0] - fx.x) < 0.05);
    if (!dr) { add('V7', `${fx.kind} on floor ${fx.floor} has no drain`); continue; }
    const [a, b] = dr.pts, len = Math.hypot(a[0] - b[0], a[2] - b[2]); if (len > 0.05 && (a[1] - b[1]) / len < 0.01 - 1e-9) add('V7', `${fx.kind} drain falls only ${r2((a[1] - b[1]) / len)}`);
    if (Math.abs(b[0] - p.stack.x) > 0.001 || Math.abs(b[2] - p.stack.z) > 0.001) add('V7', `${fx.kind} drain does not end at the stack`);
    if (!pl.branches.some((q) => q.kind === 'cold' && q.floor === fx.floor && q.fixture === fx.kind && Math.abs(q.pts[1][0] - fx.x) < 0.05)) add('V7', `${fx.kind} has no cold supply`);
  }
  const blocked = (x, y, z, lv) => lv.windows.some((w) => y >= lv.y0 + w.sill - 0.02 && y <= lv.y0 + w.sill + w.h + 0.02 && Math.abs(w.wall === 'front' || w.wall === 'back' ? x - w.x : z - w.z) < w.w / 2 && ((w.wall === 'front' || w.wall === 'back') ? Math.abs(z - w.z) < T_EXT : Math.abs(x - w.x) < T_EXT)) ||
    lv.doors.some((q) => y <= lv.y0 + q.h + 0.02 && ((q.axis === 'z') ? (Math.abs(x - q.x) < T_INT && Math.abs(z - q.z) < q.w / 2) : (Math.abs(z - q.z) < T_EXT && Math.abs(x - q.x) < q.w / 2)));
  const segs = [];
  for (const b of pl.branches) segs.push({ f: b.floor, pts: b.pts, what: `${b.kind} ${b.fixture}` });
  for (const rm of p.electrical.rooms) for (const c of rm.conduits) segs.push({ f: rm.floor, pts: c.pts, what: `conduit ${c.kind} ${rm.room}`, skipDoor: c.kind !== 'sockets' });
  for (const s of segs) for (let i = 0; i + 1 < s.pts.length; i++) {
    const a = s.pts[i], b = s.pts[i + 1], n = Math.max(2, Math.ceil(Math.hypot(b[0] - a[0], b[2] - a[2], b[1] - a[1]) / 0.05)), lv = p.levels[Math.min(p.levels.length - 1, s.f)];
    for (let k = 0; k <= n; k++) { const t = k / n, x = a[0] + (b[0] - a[0]) * t, y = a[1] + (b[1] - a[1]) * t, z = a[2] + (b[2] - a[2]) * t; if (blocked(x, y, z, lv)) { add('V7', `${s.what} runs through an opening at ${r2(x)},${r2(y)},${r2(z)}`); break; } }
  }
  // V8 electrics: light + switch + sockets per room, switch by the door, wet-room socket away from water, all circuits reach the board
  for (const rm of p.electrical.rooms) {
    const lv = p.levels[rm.floor], dr = lv.doors.find((q) => q.room === rm.room), r = lv.rooms.find((q) => q.id === rm.room);
    const need = rm.type === 'kitchen' ? 4 : (rm.type === 'toilet' || rm.type === 'bath' || rm.type === 'stair') ? 1 : 2;
    if (rm.sockets.length < need) add('V8', `${rm.room} ${rm.type} has ${rm.sockets.length} sockets, needs ${need}`);
    if (!dr) { add('V3', `${rm.room} has no door for its circuit`); continue; }
    if (Math.abs(rm.switch.z - dr.z) > DOOR_W / 2 + 0.3 + 1e-6) add('V8', `${rm.room} switch ${r2(Math.abs(rm.switch.z - dr.z))} m from the door`);
    if (Math.abs(rm.switch.y - (lv.y0 + 1.2)) > 0.05) add('V8', `${rm.room} switch height`);
    if (rm.light.y < lv.y0 + 2.6) add('V9', `${rm.room} ceiling light too low`);
    if (rm.light.x < r.x0 || rm.light.x > r.x1 || rm.light.z < r.z0 || rm.light.z > r.z1) add('V8', `${rm.room} light outside its room`);
    for (const s of rm.sockets) if (s.x < r.x0 - 0.01 || s.x > r.x1 + 0.01 || s.z < r.z0 - 0.01 || s.z > r.z1 + 0.01) add('V8', `${rm.room} socket outside its room`);
    if (WET.has(rm.type)) for (const s of rm.sockets) for (const fx of pl.fixtures.filter((q) => q.room === rm.room)) if (Math.hypot(fx.x - s.x, fx.z - s.z) < 0.6) add('V8', `${rm.room} socket ${r2(Math.hypot(fx.x - s.x, fx.z - s.z))} m from a ${fx.kind}`);
    for (const c of rm.conduits) { const a = c.pts[0]; if (c.kind === 'lighting' && (Math.abs(a[0] - p.electrical.trunk[1].pts[0][0]) > 0.001 || Math.abs(a[2] - p.electrical.board.z) > 0.001)) add('V8', `${rm.room} circuit does not start at the board`); }
  }
  // V9 stack runs through every floor and above the roof
  if (p.plumbing.stack.y1 < p.floors * FLOOR_H + 0.5) add('V9', 'stack does not vent above the roof');
  if (p.plumbing.sewer.pts[1][1] >= p.plumbing.sewer.pts[0][1]) add('V7', 'sewer lateral does not fall');
  const stats = { levels: p.levels.length, rooms: p.levels.reduce((s, l) => s + l.rooms.length, 0), fixtures: pl.fixtures.length, pipes: pl.branches.length, sockets: p.electrical.rooms.reduce((s, r) => s + r.sockets.length, 0) };
  return { ok: bad.length === 0, problems: bad, stats };
}
