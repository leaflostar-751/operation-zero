// GOKU rule scan (owner rules 2026-11-28): no mosque-type building/shape and no real names in the game.
// Static part: reads the source files. Runtime part: tests/no_religious_runtime.mjs (scene + city data).
// Usage: node scripts/no_religious_scan.mjs [repoDir]     exit code 1 = at least one violation
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url));
export const RULES = JSON.parse(fs.readFileSync(path.join(HERE, '..', 'goku_knowledge', 'banned_names.json'), 'utf8'));
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const relRe = new RegExp('(?<![a-z])(' + RULES.religious.map(esc).join('|') + ')(?:s|es)?(?![a-z])', 'i');
const realRe = new RegExp('(' + RULES.realNames.map(esc).join('|') + ')', 'i');

export function scanText(text, file = 'text') {
  const out = [];
  text.split(/\r?\n/).forEach((line, i) => {
    let l = line;
    for (const ok of RULES.domeAllowedPhrases) l = l.replace(new RegExp(esc(ok), 'ig'), ' ');
    const m1 = l.match(relRe); if (m1) out.push({ file, line: i + 1, rule: 'religious', hit: m1[1], text: line.trim().slice(0, 120) });
    const m2 = l.match(realRe); if (m2) out.push({ file, line: i + 1, rule: 'real-name', hit: m2[1], text: line.trim().slice(0, 120) });
  });
  return out;
}
function walk(dir, exts, acc = []) {
  if (!fs.existsSync(dir)) return acc;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name === 'node_modules' || e.name === 'dist' || e.name.startsWith('.git')) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, exts, acc); else if (exts.includes(path.extname(e.name))) acc.push(p);
  }
  return acc;
}
export function scanRepo(root) {
  const files = [...walk(path.join(root, 'src'), ['.js', '.css', '.json']), path.join(root, 'index.html'), ...walk(path.join(root, 'public'), ['.json']),
    path.join(root, 'tools/oz-explorer/turntable.mjs')].filter((f) => fs.existsSync(f));
  const hits = []; for (const f of files) hits.push(...scanText(fs.readFileSync(f, 'utf8'), path.relative(root, f)));
  return { files: files.length, hits };
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = path.resolve(process.argv[2] || path.join(HERE, '..'));
  const r = scanRepo(root);
  for (const h of r.hits) console.log(`FAIL ${h.rule}: "${h.hit}" in ${h.file}:${h.line}  ${h.text}`);
  console.log(r.hits.length ? `no-religious/real-name static scan: FAIL (${r.hits.length} hits in ${r.files} files)` : `no-religious/real-name static scan: PASS (0 hits in ${r.files} files)`);
  process.exit(r.hits.length ? 1 : 0);
}
