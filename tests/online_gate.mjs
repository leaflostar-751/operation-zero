// Sign-in gate test (server API + browser). Usage: node tests/online_gate.mjs http://localhost:4195/   (game must be served there)
// It starts its own cloud/auth-server.mjs on :8788 with a throw-away data file, temporarily sets public/online.config.json to
// {"required":true}, and puts the original file back at the end (even if a check fails).
import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const GAME = (process.argv[2] || 'http://localhost:4195/').replace(/\/?$/, '/');
const ORIGIN = new URL(GAME).origin, PORT = 8788, API = 'http://localhost:' + PORT;
const CFG = path.resolve('public/online.config.json'), CFG_ORIG = fs.readFileSync(CFG, 'utf8');
const dataFile = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'oz-auth-')), 'data.json');
const results = []; const ok = (name, cond, extra = '') => { results.push({ name, pass: !!cond, extra }); console.log((cond ? 'PASS ' : 'FAIL ') + name + (extra ? ' ' + extra : '')); };
const startServer = (extra = {}) => new Promise((res) => {
  const p = spawn('node', ['cloud/auth-server.mjs'], { env: { ...process.env, PORT, AUTH_SECRET: 'test-secret-test-secret-123456', ALLOW_ORIGIN: ORIGIN, DATA_FILE: dataFile, ...extra } });
  p.stdout.on('data', (d) => { if (String(d).includes('listening')) res(p); }); p.stderr.on('data', () => {});
});
const call = async (p, body, headers = {}, origin) => { const r = await fetch(API + p, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json', ...(origin ? { origin } : {}), ...headers }, body: body ? JSON.stringify(body) : undefined }); let j = {}; try { j = await r.json(); } catch (_) {} return { s: r.status, j, h: r.headers }; };

let srv, browser;
try {
  // ---------------- 1) server API
  srv = await startServer();
  ok('health answers', (await call('/health')).j.ok === true);
  ok('short password refused', (await call('/signup', { username: 'ali_khan', password: 'abc' })).s === 400);
  ok('bad username refused', (await call('/signup', { username: 'a b', password: 'longenough1' })).s === 400);
  const su = await call('/signup', { username: 'Ali_Khan', password: 'correct horse 77' });
  ok('sign-up works and returns a token', su.s === 200 && su.j.token && su.j.user === 'ali_khan');
  ok('duplicate username refused', (await call('/signup', { username: 'ali_khan', password: 'another-pass-1' })).s === 409);
  ok('wrong password refused', (await call('/login', { username: 'ali_khan', password: 'wrong-pass-1' })).s === 401);
  ok('unknown user refused with the same message', (await call('/login', { username: 'nobody1', password: 'wrong-pass-1' })).j.error === 'wrong username or password');
  const li = await call('/login', { username: 'ali_khan', password: 'correct horse 77' });
  ok('sign-in works', li.s === 200 && li.j.token);
  ok('session without token = 401', (await call('/session')).s === 401);
  ok('session with token = 200', (await call('/session', null, { authorization: 'Bearer ' + li.j.token })).j.user === 'ali_khan');
  const bad = li.j.token.slice(0, -2) + (li.j.token.endsWith('AA') ? 'BB' : 'AA');
  ok('tampered token refused', (await call('/session', null, { authorization: 'Bearer ' + bad })).s === 401);
  const forged = Buffer.from(JSON.stringify({ u: 'ali_khan', exp: Date.now() + 1e9 })).toString('base64url') + '.' + 'x'.repeat(43);
  ok('forged token refused', (await call('/session', null, { authorization: 'Bearer ' + forged })).s === 401);
  ok('CORS: allowed origin is echoed', (await call('/health', null, {}, ORIGIN)).h.get('access-control-allow-origin') === ORIGIN);
  ok('CORS: other origin gets no permission', !(await call('/health', null, {}, 'https://evil.example')).h.get('access-control-allow-origin'));
  ok('password is not stored in plain text', !fs.readFileSync(dataFile, 'utf8').includes('correct horse') && fs.readFileSync(dataFile, 'utf8').includes('scrypt$'));
  let last = 0; for (let i = 0; i < 12; i++) last = (await call('/login', { username: 'ali_khan', password: 'wrong-pass-' + i })).s;
  ok('too many tries -> 429', last === 429);
  srv.kill(); await new Promise((r) => setTimeout(r, 300));
  srv = await startServer({ SIGNUP_OPEN: '0' });
  ok('sign-up can be closed', (await call('/signup', { username: 'new_guy1', password: 'longenough1' })).s === 403);
  ok('existing account still signs in when sign-up is closed', (await call('/login', { username: 'ali_khan', password: 'correct horse 77' })).s === 200);
  srv.kill(); await new Promise((r) => setTimeout(r, 300));
  srv = await startServer();

  // ---------------- 2) browser: the game must not start before sign-in
  fs.writeFileSync(CFG, JSON.stringify({ required: true, apiBase: API }));
  browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl'] });
  const ctx = await browser.newContext({ viewport: { width: 900, height: 600 } });
  const page = await ctx.newPage(); const errs = []; page.on('pageerror', (e) => errs.push(String(e)));
  const reqs = []; page.on('request', (r) => reqs.push(r.url()));
  await page.goto(GAME); await page.waitForSelector('#online-gate', { timeout: 30000 });
  await page.waitForTimeout(2500);
  ok('gate is shown', await page.isVisible('#online-gate'));
  ok('game object does NOT exist before sign-in', await page.evaluate(() => window.__opzero === undefined));
  ok('no 3D canvas before sign-in', await page.evaluate(() => !document.querySelector('canvas')));
  ok('no world/model files were requested before sign-in', !reqs.some((u) => /\/assets\/|\.glb|\.bin/.test(u)), reqs.filter((u) => /\/assets\//.test(u)).slice(0, 2).join(','));
  await page.screenshot({ path: 'tests/online_gate_before.png' });
  await page.fill('#og-user', 'ali_khan'); await page.fill('#og-pass', 'wrong-password-9'); await page.click('#og-go');
  await page.waitForFunction(() => /wrong username/.test(document.querySelector('#og-msg')?.textContent || ''), null, { timeout: 15000 });
  ok('wrong password shows an error and the game stays shut', await page.evaluate(() => window.__opzero === undefined && !!document.querySelector('#online-gate')));
  await page.fill('#og-pass', 'correct horse 77'); await page.click('#og-go');
  await page.waitForFunction(() => window.__opzero && window.__opzero.hero && window.__opzero.hero.position, null, { timeout: 170000 });
  ok('after sign-in the gate is gone and the game boots', await page.evaluate(() => !document.querySelector('#online-gate') && !!document.querySelector('canvas')));
  ok('page knows who signed in', await page.evaluate(() => window.__ozOnline && window.__ozOnline.user === 'ali_khan'));
  ok('token is kept for this tab only (not "remember")', await page.evaluate(() => !!sessionStorage.getItem('oz_session') && !localStorage.getItem('oz_session')));
  // reload: the saved session lets the game start without asking again
  await page.reload(); await page.waitForFunction(() => window.__opzero && window.__opzero.hero && window.__opzero.hero.position, null, { timeout: 170000 });
  ok('reload with a valid session skips the gate', await page.evaluate(() => !document.querySelector('#online-gate')));
  // forged token in storage + reload: back to the gate
  await page.evaluate(() => sessionStorage.setItem('oz_session', 'abc.def'));
  await page.reload(); await page.waitForSelector('#online-gate', { timeout: 30000 }); await page.waitForTimeout(2500);
  ok('forged saved token -> gate again, game shut', await page.evaluate(() => window.__opzero === undefined && !!document.querySelector('#online-gate') && !sessionStorage.getItem('oz_session')));
  // server gone: the game must not start
  srv.kill(); await new Promise((r) => setTimeout(r, 500));
  const p2 = await ctx.newPage(); await p2.goto(GAME); await p2.waitForSelector('#online-gate', { timeout: 30000 });
  await p2.waitForFunction(() => /jawab nahi|rabta nahi/.test(document.querySelector('#og-msg')?.textContent + document.querySelector('#og-sub')?.textContent), null, { timeout: 60000 });
  ok('server down -> game does not start, says why', await p2.evaluate(() => window.__opzero === undefined));
  ok('no page errors', errs.length === 0, JSON.stringify(errs).slice(0, 200));
} catch (e) { ok('test run itself', false, String(e).slice(0, 300)); }
finally {
  fs.writeFileSync(CFG, CFG_ORIG);                       // always restore the real config
  try { srv && srv.kill(); } catch (_) {} try { await browser?.close(); } catch (_) {}
}
const failed = results.filter((r) => !r.pass).length;
console.log(JSON.stringify({ status: failed ? 'FAIL' : 'PASS', checks: results.length, failed }));
process.exit(failed ? 1 : 0);
