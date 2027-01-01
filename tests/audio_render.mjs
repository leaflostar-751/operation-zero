// AUDIO RENDER (OZ-053): writes the game's synthesised sounds to WAV files you can LISTEN to, plus raw samples for a spectrogram picture.
//   walk_surfaces.wav  : 5 walking steps on each of 8 surfaces (asphalt, concrete, gravel, dirt, grass, wood, metal, puddle), walking left -> right in front of you
//   bullet_whizz.wav   : 3 supersonic bullets from 900 m passing 1-3 m away (crack now), their rifle reports arrive 2.6 s later; then one from 300 m
// Usage: node tests/audio_render.mjs <url> <outDir>
import { chromium } from 'playwright';
import fs from 'node:fs';
const base = process.argv[2] || 'http://localhost:5173/', outDir = process.argv[3] || '.';
fs.mkdirSync(outDir, { recursive: true });
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl'] });
const p = await b.newPage({ viewport: { width: 320, height: 240 } });
await p.goto(base + (base.includes('?') ? '&' : '?') + 'oz_debug=1');
await p.waitForFunction(() => window.__opzero && window.__opzero.audio, null, { timeout: 280000 });
await p.waitForTimeout(1500);
const SURF = ['asphalt', 'concrete', 'gravel', 'dirt', 'grass', 'wood', 'metal', 'puddle'];

const enc = (r) => { // {sr,L,R} -> wav bytes
  const n = r.L.length; let peak = 0; for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(r.L[i]), Math.abs(r.R[i]));
  const g = peak > 0.95 ? 0.95 / peak : 1; const buf = Buffer.alloc(44 + n * 4);
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + n * 4, 4); buf.write('WAVEfmt ', 8); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(2, 22); buf.writeUInt32LE(r.sr, 24); buf.writeUInt32LE(r.sr * 4, 28); buf.writeUInt16LE(4, 32); buf.writeUInt16LE(16, 34); buf.write('data', 36); buf.writeUInt32LE(n * 4, 40);
  for (let i = 0; i < n; i++) { buf.writeInt16LE(Math.round(Math.max(-1, Math.min(1, r.L[i] * g)) * 32767), 44 + i * 4); buf.writeInt16LE(Math.round(Math.max(-1, Math.min(1, r.R[i] * g)) * 32767), 46 + i * 4); }
  return { buf, peak, gain: g };
};

const walk = await p.evaluate(async (SURF) => {
  const AudioManager = window.__opzero.audio.constructor;
  return AudioManager.render(SURF.length * 3.3 + 0.5, (m) => {
    SURF.forEach((s, si) => { for (let k = 0; k < 5; k++) { const x = -4 + k * 2, at = 0.2 + si * 3.3 + k * 0.55; m.step('npc', { x, y: 0, z: -3 }, 1.7, s, at); } });
  });
}, SURF);
const w1 = enc(walk); fs.writeFileSync(outDir + '/walk_surfaces.wav', w1.buf);
fs.writeFileSync(outDir + '/walk_surfaces.json', JSON.stringify({ sr: walk.sr, L: walk.L.filter((_, i) => i % 1 === 0), surfaces: SURF, stepSeconds: 3.3 }));

const bul = await p.evaluate(async () => {
  const AudioManager = window.__opzero.audio.constructor;
  return AudioManager.render(10, (m) => {
    m.whizz(2.0, { x: 2.0, y: 1.6, z: 0 }, 900, 0.2);
    m.whizz(1.2, { x: -1.2, y: 1.6, z: 0 }, 900, 0.7);
    m.whizz(3.0, { x: 3.0, y: 1.2, z: 0 }, 900, 1.2);
    m.whizz(1.0, { x: 1.0, y: 1.6, z: 0 }, 300, 6.0);
  });
});
const w2 = enc(bul); fs.writeFileSync(outDir + '/bullet_whizz.wav', w2.buf);
fs.writeFileSync(outDir + '/bullet_whizz.json', JSON.stringify({ sr: bul.sr, L: bul.L, R: bul.R }));
console.log(JSON.stringify({ walk: { seconds: (walk.L.length / walk.sr).toFixed(1), peak: +w1.peak.toFixed(3), gain: +w1.gain.toFixed(2) }, bullet: { seconds: (bul.L.length / bul.sr).toFixed(1), peak: +w2.peak.toFixed(3), gain: +w2.gain.toFixed(2) } }));
await b.close();
