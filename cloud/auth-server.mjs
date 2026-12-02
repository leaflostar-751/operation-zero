#!/usr/bin/env node
// OPERATION ZERO sign-in server (free-host friendly: Node 18+, NO dependencies, one file).
// What it does: sign up / sign in / "is this session valid". The game (src/online/OnlineGate.js) does not start until this says yes.
// What it is NOT: it does not render or stream the game (that needs a paid GPU) and it is not a bank-grade identity provider.
//
// Config = environment variables only (nothing secret is ever written to the repo):
//   PORT            default 8787
//   AUTH_SECRET     long random text used to sign session tokens. REQUIRED on a real host. If missing a random one is made on every start
//                   (then everybody is logged out whenever the server restarts) and a warning is printed.
//   ALLOW_ORIGIN    comma list of game addresses allowed to call this server, e.g. https://leaflostar-751.github.io  (default: none = same-origin only)
//   DATA_FILE       where accounts are saved (default cloud/auth-data.json, git-ignored). Free hosts often have a disk that is wiped on restart:
//                   use USERS_ENV (below) so your account survives.
//   USERS_ENV       optional: JSON object {"name":"scrypt$salt$hash"} of permanent accounts (make a line with: node cloud/auth-server.mjs hash)
//   SIGNUP_OPEN     1 (default) lets new people sign up, 0 closes sign-up (set 0 after you made your own account)
//   MAX_USERS       default 20 accounts through sign-up
//   TOKEN_DAYS      default 7
// Commands:  node cloud/auth-server.mjs            -> start
//            node cloud/auth-server.mjs hash        -> type a password, get a USERS_ENV value (password is never saved or printed back)
import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const env = process.env;
const PORT = +env.PORT || 8787;
const DATA_FILE = env.DATA_FILE || path.join(HERE, 'auth-data.json');
const SIGNUP_OPEN = env.SIGNUP_OPEN !== '0';
const MAX_USERS = +env.MAX_USERS || 20;
const TOKEN_MS = (+env.TOKEN_DAYS || 7) * 86400000;
const ORIGINS = (env.ALLOW_ORIGIN || '').split(',').map((s) => s.trim()).filter(Boolean);
let SECRET = env.AUTH_SECRET;
if (!SECRET || SECRET.length < 16) { SECRET = crypto.randomBytes(32).toString('hex'); console.warn('[auth] AUTH_SECRET missing/short: using a random one (everybody is logged out on restart). Set AUTH_SECRET on the host.'); }

// ---------- passwords: scrypt, random salt, constant-time compare
const hashPw = (pw) => { const salt = crypto.randomBytes(16); return 'scrypt$' + salt.toString('base64') + '$' + crypto.scryptSync(pw, salt, 32, { N: 16384, r: 8, p: 1 }).toString('base64'); };
const checkPw = (pw, stored) => {
  const [alg, s, h] = String(stored).split('$'); if (alg !== 'scrypt' || !s || !h) return false;
  const a = crypto.scryptSync(pw, Buffer.from(s, 'base64'), 32, { N: 16384, r: 8, p: 1 }), b = Buffer.from(h, 'base64');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
};
const DUMMY = hashPw('dummy-password-for-timing');   // unknown users cost the same time as wrong passwords

if (process.argv[2] === 'hash') {
  const rl = readline.createInterface({ input: process.stdin, output: process.stderr });
  rl.question('Password (8+ characters): ', (pw) => { rl.close(); if (pw.length < 8) { console.error('too short'); process.exit(1); } console.log(hashPw(pw)); });
} else main();

function main() {
  // ---------- accounts
  let users = {};
  try { users = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8')); } catch (_) { /* first run */ }
  let seeded = {};
  try { seeded = env.USERS_ENV ? JSON.parse(env.USERS_ENV) : {}; } catch (_) { console.warn('[auth] USERS_ENV is not valid JSON, ignored'); }
  const all = () => ({ ...users, ...seeded });
  const save = () => { const tmp = DATA_FILE + '.tmp'; fs.writeFileSync(tmp, JSON.stringify(users), { mode: 0o600 }); fs.renameSync(tmp, DATA_FILE); };

  // ---------- tokens: base64url(payload).hmac
  const b64 = (b) => Buffer.from(b).toString('base64url');
  const sign = (u) => { const p = b64(JSON.stringify({ u, exp: Date.now() + TOKEN_MS })); return p + '.' + crypto.createHmac('sha256', SECRET).update(p).digest('base64url'); };
  const verify = (t) => {
    const [p, m] = String(t || '').split('.'); if (!p || !m) return null;
    const good = crypto.createHmac('sha256', SECRET).update(p).digest(); const got = Buffer.from(m, 'base64url');
    if (good.length !== got.length || !crypto.timingSafeEqual(good, got)) return null;
    let o; try { o = JSON.parse(Buffer.from(p, 'base64url').toString()); } catch (_) { return null; }
    return o && o.exp > Date.now() && all()[o.u] ? o.u : null;
  };

  // ---------- tiny rate limit: 10 tries / 10 min / address for sign-in and sign-up
  const hits = new Map();
  const limited = (ip) => { const now = Date.now(), a = (hits.get(ip) || []).filter((t) => now - t < 600000); a.push(now); hits.set(ip, a); return a.length > 10; };

  const send = (res, code, obj, origin) => {
    const h = { 'content-type': 'application/json', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' };
    if (origin && (ORIGINS.includes(origin) || ORIGINS.includes('*'))) { h['access-control-allow-origin'] = origin; h['vary'] = 'Origin'; h['access-control-allow-headers'] = 'content-type, authorization'; h['access-control-allow-methods'] = 'GET, POST, OPTIONS'; }
    res.writeHead(code, h); res.end(JSON.stringify(obj));
  };
  const body = (req) => new Promise((ok, no) => { let n = 0; const c = []; req.on('data', (d) => { n += d.length; if (n > 4096) { no(new Error('big')); req.destroy(); } else c.push(d); }); req.on('end', () => { try { ok(JSON.parse(Buffer.concat(c).toString() || '{}')); } catch (e) { no(e); } }); req.on('error', no); });
  const NAME = /^[a-z0-9_]{3,20}$/;

  http.createServer(async (req, res) => {
    const origin = req.headers.origin, ip = (req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').toString().split(',')[0].trim();
    const url = new URL(req.url, 'http://x');
    if (req.method === 'OPTIONS') return send(res, 204, {}, origin);
    try {
      if (req.method === 'GET' && url.pathname === '/health') return send(res, 200, { ok: true, signup: SIGNUP_OPEN && Object.keys(users).length < MAX_USERS }, origin);
      if (req.method === 'GET' && url.pathname === '/session') {
        const u = verify((req.headers.authorization || '').replace(/^Bearer /, ''));
        return u ? send(res, 200, { ok: true, user: u }, origin) : send(res, 401, { ok: false, error: 'not signed in' }, origin);
      }
      if (req.method === 'POST' && (url.pathname === '/signup' || url.pathname === '/login')) {
        if (limited(ip)) return send(res, 429, { ok: false, error: 'too many tries, wait 10 minutes' }, origin);
        const b = await body(req); const name = String(b.username || '').toLowerCase(), pw = String(b.password || '');
        if (url.pathname === '/signup') {
          if (!SIGNUP_OPEN) return send(res, 403, { ok: false, error: 'sign-up is closed' }, origin);
          if (!NAME.test(name)) return send(res, 400, { ok: false, error: 'username: 3-20 letters, digits or _' }, origin);
          if (pw.length < 8 || pw.length > 72) return send(res, 400, { ok: false, error: 'password: 8-72 characters' }, origin);
          if (all()[name]) return send(res, 409, { ok: false, error: 'this username is taken' }, origin);
          if (Object.keys(users).length >= MAX_USERS) return send(res, 403, { ok: false, error: 'server is full' }, origin);
          users[name] = hashPw(pw); save();
          return send(res, 200, { ok: true, user: name, token: sign(name) }, origin);
        }
        const stored = all()[name]; const okPw = checkPw(pw, stored || DUMMY);
        return stored && okPw ? send(res, 200, { ok: true, user: name, token: sign(name) }, origin) : send(res, 401, { ok: false, error: 'wrong username or password' }, origin);
      }
      return send(res, 404, { ok: false, error: 'not found' }, origin);
    } catch (e) { return send(res, 400, { ok: false, error: 'bad request' }, origin); }
  }).listen(PORT, () => console.log(`[auth] listening on :${PORT} | sign-up ${SIGNUP_OPEN ? 'OPEN' : 'closed'} | accounts ${Object.keys(all()).length} | origins ${ORIGINS.join(', ') || '(same-origin only)'}`));
}
