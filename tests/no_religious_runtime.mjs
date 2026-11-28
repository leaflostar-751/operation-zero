// GOKU rule check at RUNTIME (owner rules 2026-11-28): no mosque-type building and no real names in the running game.
// Reads the city data the game really built + every named object in the scene + the visible HUD text.
// Usage: node tests/no_religious_runtime.mjs <url>
import { chromium } from 'playwright';
import { RULES, scanText } from '../scripts/no_religious_scan.mjs';
const url = process.argv[2]; if (!url) { console.error('usage: no_religious_runtime.mjs <url>'); process.exit(2); }
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: 640, height: 360 } });
await p.goto(url); await p.waitForFunction(() => window.__opzero && window.__opzero.world && window.__opzero.world.city, null, { timeout: 240000 });
await p.waitForTimeout(1500);
const data = await p.evaluate(() => {
  const a = window.__opzero, c = a.world.city, names = [];
  const add = (kind, v) => { if (v) names.push(kind + ': ' + v); };
  (c.landmarks || []).forEach((l) => { add('landmark id', l.def.id); add('landmark name', l.def.name); add('landmark kind', l.def.kind); });
  (c.roads || []).forEach((r) => add('road', r.name));
  let objs = 0; a.scene.traverse((o) => { objs++; if (o.name) names.push('object: ' + o.name); if (o.userData && o.userData.name) names.push('userData: ' + o.userData.name); });
  names.push('hud: ' + document.body.innerText.replace(/\s+/g, ' ').slice(0, 2000));
  return { names, landmarks: (c.landmarks || []).length, roads: (c.roads || []).length, objs, kinds: [...new Set((c.landmarks || []).map((l) => l.def.kind))] };
});
await b.close();
const hits = []; for (const n of data.names) hits.push(...scanText(n, 'runtime'));
const kindBad = data.kinds.filter((k) => /mosque|masjid|temple|shrine/i.test(k));
console.log(`runtime scan: ${data.landmarks} landmarks, ${data.roads} roads, ${data.objs} scene objects, kinds: ${data.kinds.join(',')}`);
for (const h of hits.slice(0, 10)) console.log(`FAIL ${h.rule}: "${h.hit}"  ${h.text}`);
const ok = hits.length === 0 && kindBad.length === 0 && data.landmarks >= 20;
console.log(ok ? 'PASS: no religious building kind, no banned word, no real name at runtime' : `FAIL: ${hits.length} banned hits, bad kinds: ${kindBad.join(',') || 'none'}`);
process.exit(ok ? 0 : 1);
