// HousePlan rules: 320 generated houses must be valid AND ten deliberately broken plans must be caught (proves the validator is not blind).
import { makePlan, validatePlan } from '../src/world/HousePlan.js';
const TYPES = { west_row: [[5.5, 8], [11, 15], [3, 4]], old_haveli: [[4.8, 6.4], [9, 13], [2, 3]], shop_row: [[13, 15], [10, 12], [2, 3]], crest_modern: [[10, 14], [15, 19], [2, 2]], crest_classic: [[12, 15], [16, 20], [2, 2]], bungalow: [[10, 12], [13, 16], [2, 2]], apartment: [[14, 18], [12, 15], [5, 6]], farmhouse: [[10, 13], [7, 9], [1, 1]] };
let n = 0, fails = 0; const rules = {}; const byType = {};
for (const [t, [W, D, F]] of Object.entries(TYPES)) for (let s = 1; s <= 40; s++) {
  const r = (a, b) => a + ((s * 7919 + t.length * 31) % 1000) / 1000 * (b - a);
  const p = makePlan({ w: r(...W), d: r(...D), floors: Math.round(r(...F)), seed: s, type: t }); const v = validatePlan(p); n++;
  if (!v.ok) { fails++; byType[t] = (byType[t] || 0) + 1; for (const m of v.problems) { const k = m.split(':')[0]; rules[k] = (rules[k] || 0) + 1; if (rules[k] <= 2) console.log(t, s, m); } }
}
console.log(JSON.stringify({ houses: n, failing: fails, rules, byType }));
let exitCode = fails ? 1 : 0;
const base = () => makePlan({ w: 12, d: 17, floors: 2, seed: 5, type: 'crest_modern' });
const cases = {
  'no door': (p) => { p.levels[0].doors = p.levels[0].doors.filter((d) => d.room !== p.levels[0].rooms[0].id); },
  'stack moved': (p) => { p.stack.z += 0.5; },
  'flat drain': (p) => { const b = p.plumbing.branches.find((q) => q.kind === 'drain'); b.pts[0][1] = b.pts[1][1]; },
  'steep riser': (p) => { p.stair.risers = 14; },
  'overlap rooms': (p) => { p.levels[1].rooms[1].x0 = p.levels[1].rooms[0].x0; p.levels[1].rooms[1].z0 = p.levels[1].rooms[0].z0; p.levels[1].rooms[1].x1 = p.levels[1].rooms[0].x1; p.levels[1].rooms[1].z1 = p.levels[1].rooms[0].z1; },
  'no socket': (p) => { p.electrical.rooms[2].sockets = []; },
  'socket by sink': (p) => { const r = p.electrical.rooms.find((q) => q.type === 'bath' || q.type === 'toilet'); const fx = p.plumbing.fixtures.find((q) => q.room === r.room); r.sockets[0] = { x: fx.x, y: 1.3, z: fx.z }; },
  'window removed': (p) => { p.levels[0].windows = p.levels[0].windows.filter((w) => w.room !== p.levels[0].rooms.find((r) => r.type === 'living').id); },
  'sewer uphill': (p) => { p.plumbing.sewer.pts[1][1] = 0; },
  'pipe through door': (p) => { const d = p.levels[0].doors[0]; p.plumbing.branches.push({ kind: 'cold', floor: 0, fixture: 'x', pts: [[d.x - 0.5, 0.5, d.z], [d.x + 0.5, 0.5, d.z]] }); },
};
const ok = validatePlan(base()); console.log('baseline', ok.ok, JSON.stringify(ok.stats)); if (!ok.ok) exitCode = 1;
for (const [name, f] of Object.entries(cases)) { const p = base(); f(p); const v = validatePlan(p); if (v.ok) exitCode = 1; console.log(name.padEnd(18), v.ok ? 'NOT CAUGHT' : 'caught ->', v.problems.slice(0, 1).join('').slice(0, 90)); }
console.log(exitCode ? 'RESULT FAIL' : 'RESULT PASS: 320 generated houses valid, 10/10 deliberate mistakes caught');
process.exit(exitCode);
