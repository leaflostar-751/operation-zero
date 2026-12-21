// GOKU weather audit: every weather x every time of day (and the season / temperature) at one fixed place, measured.
//
//   node tools/goku-graphics/weather_audit.mjs --url "http://localhost:4195/?oz_debug=1&map=v2" --label "my change" [--out goku/analysis]
//
// Three questions, all answered with numbers:
//   1. LOOK     6 weather presets x 6 hours: luminance, contrast, saturation, entropy of the picture + visibility distance from the fog,
//               sun / sky light, and a contact sheet (weather_matrix.jpg) a person can judge at a glance.
//   2. TEMPERATURE  the air temperature the game computes for 5 seasons x 6 hours and for each weather; checked against physical sense
//               (coldest before sunrise, warmest mid-afternoon, rain cools, summer noon is hot, winter night is cold).
//   3. RESPONSE  which kinds of surface actually CHANGE when it rains (wet), blows (wind) or gets hot / cold: walls, roofs, roads, ground,
//               trees, vehicles, people, props. A kind of surface that never changes is a missing detail ("cars never get wet").
// What it cannot tell: whether the rain "feels" right. It finds what is missing, flat, too dark or physically wrong, with the numbers.
import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const URL_ = arg('url', 'http://localhost:4195/?oz_debug=1&map=v2'), OUT = arg('out', 'goku/analysis'), LABEL = arg('label', 'weather audit');
const HOURS = arg('hours', '6.5,9,12,15,18.5,22').split(',').map(Number);
const PRESETS = arg('presets', 'clear,cloudy,rain,storm,fog,dust').split(',');
let COMMIT = '-'; try { COMMIT = execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim(); } catch { /* not a repo */ }
fs.mkdirSync(path.join(OUT, 'weather'), { recursive: true });

const pw = await import(process.env.PW_PATH || 'playwright');
const browser = await pw.chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl'] });
const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e).slice(0, 200)));
page.on('console', (m) => { if (m.type() === 'error' && !/404|Failed to load resource/.test(m.text())) errors.push('console: ' + m.text().slice(0, 200)); });
await page.goto(URL_);
await page.waitForFunction(() => window.__opzero && window.__opzero.hero && window.__opzero.weather && window.__OZ_DEBUG, null, { timeout: 180000 });
await page.waitForTimeout(6000);

await page.evaluate(() => {
  window.__aud = {
    sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
    async pixels(dataUrl) {
      const img = new Image(); img.src = dataUrl; await img.decode();
      const W = 320, H = 180, c = document.createElement('canvas'); c.width = W; c.height = H;
      const g = c.getContext('2d'); g.drawImage(img, 0, 0, W, H);
      const d = g.getImageData(0, 0, W, H).data, n = W * H, lum = new Float32Array(n), hist = new Map();
      let sum = 0, sat = 0;
      for (let i = 0; i < n; i++) {
        const r = d[i * 4], gg = d[i * 4 + 1], b = d[i * 4 + 2], l = 0.2126 * r + 0.7152 * gg + 0.0722 * b;
        lum[i] = l; sum += l; const k = ((r >> 5) << 6) | ((gg >> 5) << 3) | (b >> 5); hist.set(k, (hist.get(k) || 0) + 1);
        const mx = Math.max(r, gg, b), mn = Math.min(r, gg, b); sat += mx ? (mx - mn) / mx : 0;
      }
      const mean = sum / n; let v = 0; for (let i = 0; i < n; i++) v += (lum[i] - mean) ** 2;
      let ent = 0; for (const c2 of hist.values()) { const p = c2 / n; ent -= p * Math.log2(p); }
      return { meanLuma: +mean.toFixed(1), contrast: +Math.sqrt(v / n).toFixed(1), saturation: +(sat / n).toFixed(3), entropyBits: +ent.toFixed(2) };
    },
    async sheet(items, cols) {
      const cw = 320, ch = 180, rows = Math.ceil(items.length / cols), c = document.createElement('canvas');
      c.width = cw * cols; c.height = ch * rows; const g = c.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, c.width, c.height);
      for (let i = 0; i < items.length; i++) {
        const img = new Image(); img.src = items[i].url; await img.decode();
        const x = (i % cols) * cw, y = Math.floor(i / cols) * ch; g.drawImage(img, x, y, cw, ch);
        g.fillStyle = 'rgba(0,0,0,.65)'; g.fillRect(x, y, 200, 18); g.fillStyle = '#fff'; g.font = '12px sans-serif'; g.fillText(items[i].name, x + 5, y + 13);
      }
      return c.toDataURL('image/jpeg', 0.8);
    },
    state() {
      const w = window.__opzero, wt = w.weather, sc = w.scene, f = sc.fog;
      return {
        temperatureC: +wt.temperature.toFixed(1), heat: +wt.heat.toFixed(2), cold: +wt.cold.toFixed(2), season: wt.season,
        fogDensity: f ? +f.density.toFixed(5) : null, visibilityM: f && f.density ? Math.round(1.73 / f.density) : null,
        sun: w.world.sunLight ? +w.world.sunLight.intensity.toFixed(2) : null, hemi: w.world.hemiLight ? +w.world.hemiLight.intensity.toFixed(2) : null,
        env: +sc.environmentIntensity.toFixed(2), sight: +wt.sense.sight.toFixed(2), hear: +wt.sense.hear.toFixed(2),
        wet: +wt.state.wet.toFixed(2), wind: +wt.state.wind.toFixed(2), rain: +wt.state.rain.toFixed(2)
      };
    }
  };
  const wt = window.__opzero.weather; wt.auto = false; wt.timeFlow = false;
});

// ---- the fixed place: the middle of the first wide avenue, looking along it (same place every run)
const geo = await page.evaluate(() => {
  const c = window.__opzero.world.city, r = c.roads.find((q) => q.id === 'OV_D') || c.roads.find((q) => q.type === 'main');
  const i = Math.floor(r.sp.length / 2), a = r.sp[i], b = r.sp[Math.min(i + 3, r.sp.length - 1)], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  return { x: a[0], z: a[1], dx: (b[0] - a[0]) / L, dz: (b[1] - a[1]) / L };
});
await page.evaluate((g) => window.__opzero.hero.teleportTo(g.x, 0.1, g.z), geo);
await page.waitForTimeout(9000);
await page.evaluate((g) => {
  const w = window.__opzero; w.zombies.zombies.forEach((q) => { q.remove = true; }); if (w.goku && w.goku.group) w.goku.group.visible = false; w.hero.rootGroup.visible = false;
  const cx = g.x - g.dz * 6, cz = g.z + g.dx * 6;   // 6 m beside the centre line, so the median trees do not block the view
  window.__OZ_DEBUG.flyCamera(cx, 2.4, cz, Math.atan2(g.dx, g.dz) * 180 / Math.PI, -3);
}, geo);

const cells = [], thumbs = [];
const setWeather = (p, h, season) => page.evaluate(([p, h, season]) => { const wt = window.__opzero.weather; if (season) wt.setSeason(season); wt.setWeather(p, true); wt.setHour(h); }, [p, h, season || null]);
await page.evaluate(() => window.__opzero.weather.setSeason('spring'));
for (const p of PRESETS) for (const h of HOURS) {
  await setWeather(p, h); await page.waitForTimeout(1400);
  const buf = await page.screenshot(), url = 'data:image/png;base64,' + buf.toString('base64');
  const m = await page.evaluate((u) => window.__aud.pixels(u), url), st = await page.evaluate(() => window.__aud.state());
  const name = `${p}_${String(h).replace('.', '')}`;
  thumbs.push({ name: `${p} ${h}h ${st.temperatureC}C`, url });
  cells.push({ preset: p, hour: h, ...m, ...st });
}
const sheet = await page.evaluate(([t, cols]) => window.__aud.sheet(t, cols), [thumbs, HOURS.length]);
fs.writeFileSync(path.join(OUT, 'weather', 'weather_matrix.jpg'), Buffer.from(sheet.split(',')[1], 'base64'));

// ---- 2. temperature table: the game's own numbers for 5 seasons x hours, clear sky; and each weather at 15:00 in spring
const seasons = ['winter', 'spring', 'summer', 'monsoon', 'autumn'], temps = {};
for (const s of seasons) { temps[s] = {}; for (const h of [3, 5.5, 9, 12, 15, 18, 22]) { await setWeather('clear', h, s); temps[s][h] = await page.evaluate(() => +window.__opzero.weather.temperature.toFixed(1)); } }
const byWeather = {}; for (const p of PRESETS) { await setWeather(p, 15, 'spring'); byWeather[p] = await page.evaluate(() => +window.__opzero.weather.temperature.toFixed(1)); }
// what the temperature does to the picture: horizon colour, fog, light, at one hour in winter / spring / summer (clear)
const heatLook = {}; for (const s of ['winter', 'spring', 'summer']) { await setWeather('clear', s === 'winter' ? 7 : 14, s); await page.waitForTimeout(500); heatLook[s] = await page.evaluate(() => { const w = window.__opzero, f = w.scene.fog; return { T: +w.weather.temperature.toFixed(1), fogRGB: f.color.toArray().map((v) => +v.toFixed(3)), fogDensity: +f.density.toFixed(5), sun: +w.world.sunLight.intensity.toFixed(2) }; }); }

// street lamps: dark by day, glowing with a light pool at night (the v2 lamps were dead at night until GOKU measured it)
const lampAt = async (h) => { await setWeather('clear', h, 'spring'); await page.waitForTimeout(400); return page.evaluate(() => { const c = window.__opzero.world.city, bm = c.props && c.props.bulbMat ? c.props.bulbMat : c.lampMat, pl = c.props && c.props.pool ? c.props.pool : c.lampPool; return { glow: bm ? +bm.emissiveIntensity.toFixed(2) : null, poolVisible: pl ? !!pl.visible : null }; }); };
const lampDay = await lampAt(12), lampNight = await lampAt(22);

// lit windows: how many window panes are tagged to light up (aLit on the house meshes), and what share is on at noon / dusk / 22:00 / 03:00 (v2 houses had NO lit window until GOKU measured it)
const winAt = async (h) => { await setWeather('clear', h, 'spring'); await page.waitForTimeout(400); return page.evaluate(() => { const c = window.__opzero.world.city; let tagged = 0, verts = 0, meshes = 0; if (c && c.group) c.group.traverse((o) => { if (o.isMesh && /^houses_L/.test(o.name) && o.geometry) { meshes++; const a = o.geometry.attributes.aLit, n = o.geometry.attributes.position.count; verts += n; if (a) for (let i = 0; i < n; i++) if (a.array[i] > 0) tagged++; } }); return { on: c && c.env && c.env.uWinOn ? +c.env.uWinOn.value.toFixed(2) : null, tagged, verts, meshes }; }); };
const winNoon = await winAt(12), winDusk = await winAt(19), winNight = await winAt(22), winLate = await winAt(3);

// ---- 3. which kinds of surface respond: snapshot every material by kind at dry/calm and at storm (wet 1, wind 1)
const snapshot = () => page.evaluate(() => {
  const w = window.__opzero, c = w.world.city, kinds = {}, seen = new Set();
  const known = new Map(); const add = (m, k) => { if (m) known.set(m, k); };
  add(c.houseMat, 'walls+roofs'); add(c.groundMat, 'ground'); add(c.parkMat, 'park ground'); add(c.treeMat, 'trees');
  for (const [k, m] of Object.entries(c.roadMat || {})) add(m, /paint|decal/.test(k) ? 'road paint' : 'roads');
  const kindOf = (o, m) => {
    if (known.has(m)) return known.get(m);
    if (o.isSkinnedMesh) return 'people';
    for (let p = o; p; p = p.parent) { if (p.userData && (p.userData.vehicle || p.userData.isVehicle)) return 'vehicles'; if (/vehicle|car_|bike|truck|sedan|suv/i.test(p.name || '')) return 'vehicles'; }
    return 'props/other';
  };
  w.scene.traverse((o) => {
    if (!o.isMesh || !o.material) return;
    for (const m of [].concat(o.material)) {
      if (!m || seen.has(m.uuid)) continue; seen.add(m.uuid);
      const k = kindOf(o, m), a = (kinds[k] ||= []);
      a.push({ c: m.color ? m.color.getHex() : 0, r: m.roughness ?? -1, e: m.envMapIntensity ?? -1 });
    }
  });
  return { kinds, uWind: c.env ? c.env.uWind.value : null };
});
await setWeather('clear', 12, 'spring'); await page.waitForTimeout(800); const dry = await snapshot();
await setWeather('storm', 12); await page.waitForTimeout(800); const wetS = await snapshot();
const resp = {};
for (const k of Object.keys(dry.kinds)) {
  const a = dry.kinds[k], b = wetS.kinds[k] || []; let changed = 0;
  for (let i = 0; i < a.length && i < b.length; i++) if (a[i].c !== b[i].c || Math.abs(a[i].r - b[i].r) > 0.01 || Math.abs(a[i].e - b[i].e) > 0.01) changed++;
  resp[k] = { materials: a.length, changedWithRain: changed };
}
resp.trees = { ...(resp.trees || {}), windUniformCalm: dry.uWind, windUniformStorm: wetS.uWind, swayShader: dry.uWind !== null && wetS.uWind !== null && dry.uWind !== wetS.uWind };
await page.evaluate(() => { const w = window.__opzero; w.hero.rootGroup.visible = true; if (w.goku && w.goku.group) w.goku.group.visible = true; w.weather.setWeather('clear', true); w.weather.setSeason('spring'); w.weather.setHour(10); });
await browser.close();

// ---- verdicts
const v = []; const add = (id, status, text) => v.push({ id, status, text });
const day = cells.filter((c) => c.hour >= 9 && c.hour <= 15), night = cells.filter((c) => c.hour >= 22);
const dark = day.filter((c) => c.meanLuma < 30), flat = day.filter((c) => c.contrast < 20), black = night.filter((c) => c.meanLuma < 20), thick = cells.filter((c) => c.visibilityM !== null && c.visibilityM < 60);
add('daylightBrightness', dark.length === 0 ? 'PASS' : 'WARN', dark.length ? `${dark.length} daytime cells darker than mean luma 30: ${dark.map((c) => c.preset + '@' + c.hour).join(', ')}` : 'every daytime cell is bright enough (mean luma >= 30)');
add('daylightContrast', flat.length === 0 ? 'PASS' : 'WARN', flat.length ? `${flat.length} daytime cells flatter than contrast 20: ${flat.map((c) => c.preset + '@' + c.hour).join(', ')}` : 'every daytime cell has contrast >= 20');
const veryBlack = night.filter((c) => c.meanLuma < 8);
add('nightPlayable', veryBlack.length ? 'FAIL' : black.length === 0 ? 'PASS' : 'WARN', black.length ? `${black.length} of ${night.length} night cells very dark (mean luma < 20; < 8 is unplayable): ${black.map((c) => c.preset + '@' + c.hour + '=' + c.meanLuma).join(', ')}` : 'night is readable (mean luma >= 20 everywhere)');
add('visibility', thick.length === 0 ? 'PASS' : 'WARN', thick.length ? `${thick.length} cells with fog visibility under 60 m: ${[...new Set(thick.map((c) => c.preset))].join(', ')}` : 'visibility >= 60 m everywhere');
const spread = (p) => { const a = cells.filter((c) => c.preset === p && c.hour >= 9 && c.hour <= 15).map((c) => c.meanLuma); return a.length ? Math.max(...a) : 0; };
add('weatherDiffersFromClear', PRESETS.filter((p) => p !== 'clear').every((p) => Math.abs(spread(p) - spread('clear')) > 4 || p === 'cloudy') ? 'PASS' : 'WARN', `peak daytime luma per preset: ${PRESETS.map((p) => p + ' ' + spread(p)).join(', ')}`);
const t = temps; const cold = Math.min(...Object.values(t.winter)), warm = Math.max(...Object.values(t.summer));
add('tempRange', cold < 8 && warm > 38 ? 'PASS' : 'FAIL', `winter coldest ${cold} C, summer warmest ${warm} C (Gujranwala: winter nights ~5 C, summer afternoons ~42 C)`);
add('tempDailyCycle', Object.values(t).every((s) => s[5.5] < s[3] + 0.1 && s[15] >= s[12] && s[15] > s[22] && s[5.5] < s[9]) ? 'PASS' : 'FAIL', 'coldest around 05:30, warmest around 15:00, cooler at night, in every season');
add('rainCools', byWeather.rain < byWeather.clear - 2 && byWeather.storm < byWeather.clear - 2 ? 'PASS' : 'FAIL', `15:00 spring: clear ${byWeather.clear}, rain ${byWeather.rain}, storm ${byWeather.storm}, dust ${byWeather.dust} C`);
const hasHeatLook = JSON.stringify(heatLook.summer.fogRGB) !== JSON.stringify(heatLook.spring.fogRGB) || heatLook.summer.fogDensity !== heatLook.spring.fogDensity;
add('temperatureChangesLook', hasHeatLook ? 'PASS' : 'FAIL', `summer vs spring afternoon: fog ${heatLook.spring.fogRGB.join('/')} d=${heatLook.spring.fogDensity} -> ${heatLook.summer.fogRGB.join('/')} d=${heatLook.summer.fogDensity}; winter dawn fog ${heatLook.winter.fogRGB.join('/')} d=${heatLook.winter.fogDensity}`);
add('nightWindows', winNight.meshes === 0 ? 'WARN' : winNight.tagged === 0 ? 'FAIL' : winNoon.on === 0 && winNight.on >= 0.3 && winLate.on < winNight.on ? 'PASS' : 'FAIL', winNight.meshes === 0 ? 'no house mesh is built here, window lighting not measured' : `${winNight.tagged} of ${winNight.verts} house vertices are window panes that can light (${(100 * winNight.tagged / Math.max(1, winNight.verts)).toFixed(1)}%); share of windows on: noon ${winNoon.on}, 19:00 ${winDusk.on}, 22:00 ${winNight.on}, 03:00 ${winLate.on}`);
add('nightLamps', lampNight.glow > 1 && lampNight.poolVisible && !(lampDay.glow > 0.05) ? 'PASS' : 'FAIL', `lamp glow day ${lampDay.glow} / night ${lampNight.glow}, light pools visible at night: ${lampNight.poolVisible}`);
const surfaces = ['walls+roofs', 'roads', 'ground', 'vehicles', 'people', 'props/other'].filter((k) => resp[k]);
for (const k of surfaces) { const r = resp[k], pc = r.materials ? Math.round((100 * r.changedWithRain) / r.materials) : 0; add('wet:' + k, pc >= 50 ? 'PASS' : pc > 0 ? 'WARN' : 'FAIL', `${r.changedWithRain} of ${r.materials} materials change in the rain (${pc}%)`); }
add('wind:trees', resp.trees.swayShader ? 'PASS' : 'FAIL', resp.trees.swayShader ? `tree shader reads the wind (uWind ${resp.trees.windUniformCalm} -> ${resp.trees.windUniformStorm})` : 'trees never react to the wind');
add('consoleErrors', errors.length === 0 ? 'PASS' : 'FAIL', `${errors.length} page errors` + (errors.length ? ': ' + errors.slice(0, 2).join(' | ') : ''));

const run = { date: new Date().toISOString(), label: LABEL, commit: COMMIT, hours: HOURS, presets: PRESETS, lamps: { day: lampDay, night: lampNight }, cells, temps, byWeather, heatLook, response: resp, verdicts: v, errors };
fs.writeFileSync(path.join(OUT, 'weather_audit.json'), JSON.stringify(run, null, 1));
const ledgerPath = path.join(OUT, 'weather_ledger.json'); let ledger = { about: 'GOKU weather-audit memory: one entry per run, never rewritten.', runs: [] };
try { ledger = JSON.parse(fs.readFileSync(ledgerPath, 'utf8')); } catch { /* first run */ }
const prev = ledger.runs[ledger.runs.length - 1];
ledger.runs.push({ date: run.date, label: LABEL, commit: COMMIT, verdicts: Object.fromEntries(v.map((x) => [x.id, x.status])), key: { cells: cells.length, minDayLuma: Math.min(...day.map((c) => c.meanLuma)), minNightLuma: Math.min(...night.map((c) => c.meanLuma)), minVisibilityM: Math.min(...cells.map((c) => c.visibilityM ?? 1e9)) } });
fs.writeFileSync(ledgerPath, JSON.stringify(ledger, null, 1));

const L = [`# GOKU weather audit: ${LABEL}`, '', `${cells.length} pictures (${PRESETS.length} weathers x ${HOURS.length} hours) at one fixed place, commit ${COMMIT}, ${run.date}. Contact sheet: goku/analysis/weather/weather_matrix.jpg`, '', '| check | status | numbers |', '|---|---|---|'];
for (const x of v) L.push(`| ${x.id} | ${x.status} | ${x.text} |`);
if (prev) { L.push('', 'Versus previous run:'); const was = prev.verdicts || {}; for (const x of v) if (was[x.id] && was[x.id] !== x.status) L.push(`- ${x.id}: ${was[x.id]} -> ${x.status}`); }
L.push('', '## Temperature the game computes (C, clear sky)', '', '| season | 03h | 05:30 | 09h | 12h | 15h | 18h | 22h |', '|---|---|---|---|---|---|---|---|');
for (const s of seasons) L.push(`| ${s} | ${[3, 5.5, 9, 12, 15, 18, 22].map((h) => temps[s][h]).join(' | ')} |`);
L.push('', 'Weather at 15:00 in spring: ' + PRESETS.map((p) => `${p} ${byWeather[p]} C`).join(', '));
L.push('', '## Picture numbers (mean luma / contrast / visibility m)', '', '| weather | ' + HOURS.map((h) => h + 'h').join(' | ') + ' |', '|---|' + HOURS.map(() => '---').join('|') + '|');
for (const p of PRESETS) L.push(`| ${p} | ` + HOURS.map((h) => { const c = cells.find((q) => q.preset === p && q.hour === h); return `${c.meanLuma} / ${c.contrast} / ${c.visibilityM}`; }).join(' | ') + ' |');
L.push('', 'Not measured: whether it feels like real weather; LOW tier has no weather colour grade (post pass is off), so only sky, fog and light respond there.');
fs.writeFileSync(path.join(OUT, 'weather_audit.md'), L.join('\n'));
console.log(L.join('\n'));
