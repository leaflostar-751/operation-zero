// Sign-in gate: when public/online.config.json says {"required": true} the game does not even start (no renderer, no physics, no assets)
// until the sign-in server (cloud/auth-server.mjs on a free host) confirms a valid session.
// Honest limit: this is a gate in the page. The game code is public, so someone who edits the JavaScript can skip it. It keeps the game
// "attached to the server" for normal use; real protection would mean serving the world files only to signed-in sessions (not built).
import { assetUrl } from '../utils/assetUrl.js';

const KEY = 'oz_session';
const store = () => { try { return window.localStorage; } catch (_) { return null; } };
const sess = () => { try { return window.sessionStorage; } catch (_) { return null; } };
const readToken = () => { try { return sess()?.getItem(KEY) || store()?.getItem(KEY) || ''; } catch (_) { return ''; } };
const writeToken = (t, remember) => { try { sess()?.setItem(KEY, t); if (remember) store()?.setItem(KEY, t); else store()?.removeItem(KEY); } catch (_) { /* private mode: token only lives in memory */ } };
const clearToken = () => { try { sess()?.removeItem(KEY); store()?.removeItem(KEY); } catch (_) { /* nothing to clear */ } };

async function getJson(url, opts = {}, ms = 25000) {   // free hosts sleep: the first call can take ~a minute, so the timeout is generous
  const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), ms);
  try { const r = await fetch(url, { ...opts, signal: ctl.signal, cache: 'no-store' }); let j = {}; try { j = await r.json(); } catch (_) { /* not json */ } return { status: r.status, json: j }; }
  finally { clearTimeout(t); }
}

export async function loadOnlineConfig() {
  try { const r = await fetch(assetUrl('online.config.json'), { cache: 'no-store' }); if (!r.ok) return { required: false }; return await r.json(); } catch (_) { return { required: false }; }
}

function overlay() {
  const el = document.createElement('div'); el.id = 'online-gate';
  el.innerHTML = `
  <style>
    #online-gate{position:fixed;inset:0;z-index:99999;background:radial-gradient(1200px 600px at 50% 0%,#14202b,#080a0c);display:flex;align-items:center;justify-content:center;font-family:'Segoe UI',Roboto,Arial,sans-serif;color:#e2e8f0;padding:16px}
    #online-gate .box{width:min(380px,100%);background:#10161dcc;border:1px solid #2a3947;border-radius:14px;padding:22px 20px;box-shadow:0 10px 40px #0009}
    #online-gate h1{font-size:20px;letter-spacing:.18em;margin-bottom:4px} #online-gate p.s{font-size:13px;color:#93a4b5;margin-bottom:14px;line-height:1.45}
    #online-gate .tabs{display:flex;gap:6px;margin-bottom:12px} #online-gate .tabs button{flex:1;padding:9px;border-radius:8px;border:1px solid #2a3947;background:#0b1117;color:#93a4b5;font-size:14px;cursor:pointer}
    #online-gate .tabs button.on{background:#1d6fa5;color:#fff;border-color:#1d6fa5}
    #online-gate input[type=text],#online-gate input[type=password]{width:100%;padding:11px;margin-bottom:9px;border-radius:8px;border:1px solid #2a3947;background:#0b1117;color:#e2e8f0;font-size:15px;user-select:text;-webkit-user-select:text}
    #online-gate label.r{display:flex;gap:8px;align-items:center;font-size:13px;color:#93a4b5;margin-bottom:12px}
    #online-gate button.go{width:100%;padding:12px;border:0;border-radius:8px;background:#2ea043;color:#fff;font-size:16px;font-weight:600;cursor:pointer} #online-gate button.go:disabled{opacity:.55}
    #online-gate .msg{min-height:20px;margin-top:10px;font-size:13px;color:#ff8f8f} #online-gate .msg.ok{color:#7ee2a8}
  </style>
  <div class="box">
    <h1>OPERATION ZERO</h1>
    <p class="s" id="og-sub">Game online server se judi hai. Sign in karne ke baad hi start hogi.</p>
    <div class="tabs"><button type="button" data-m="login" class="on">Sign in</button><button type="button" data-m="signup">Sign up</button></div>
    <form id="og-form" autocomplete="on">
      <input type="text" id="og-user" placeholder="username (3-20: a-z, 0-9, _)" autocomplete="username" autocapitalize="none" spellcheck="false" />
      <input type="password" id="og-pass" placeholder="password (8+ characters)" autocomplete="current-password" />
      <label class="r"><input type="checkbox" id="og-rem" /> Is device par yaad rakho</label>
      <button class="go" id="og-go" type="submit">Sign in</button>
    </form>
    <div class="msg" id="og-msg"></div>
  </div>`;
  document.body.appendChild(el);
  return el;
}

/** Resolves when the game may start. Never resolves while the server says no. */
export async function passGate() {
  const cfg = await loadOnlineConfig();
  if (!cfg.required) return { user: null, required: false };
  const api = String(cfg.apiBase || '').replace(/\/$/, '');
  const el = overlay(), $ = (id) => el.querySelector('#' + id), msg = (t, ok) => { $('og-msg').textContent = t; $('og-msg').className = 'msg' + (ok ? ' ok' : ''); };
  let mode = 'login';
  const setMode = (m) => { mode = m; el.querySelectorAll('.tabs button').forEach((b) => b.classList.toggle('on', b.dataset.m === m)); $('og-go').textContent = m === 'login' ? 'Sign in' : 'Sign up'; $('og-pass').autocomplete = m === 'login' ? 'current-password' : 'new-password'; msg(''); };
  el.querySelectorAll('.tabs button').forEach((b) => b.addEventListener('click', () => setMode(b.dataset.m)));
  if (!api) { el.querySelector('form').style.display = 'none'; el.querySelector('.tabs').style.display = 'none'; msg('Server ka address set nahi hai (public/online.config.json -> apiBase). Game start nahi ho sakti.'); return new Promise(() => {}); }

  const done = (user) => new Promise((res) => { el.remove(); res({ user, required: true }); });
  // 1) a saved session may already be valid (also wakes a sleeping free server)
  const tok = readToken();
  $('og-sub').textContent = 'Server se rabta ho raha hai... (free server ko jagne mein 1 minute lag sakta hai)';
  el.querySelector('form').style.opacity = '.5';
  let first = null;
  try { first = tok ? await getJson(api + '/session', { headers: { authorization: 'Bearer ' + tok } }) : await getJson(api + '/health'); } catch (_) { first = null; }
  if (tok && first && first.status === 200 && first.json.ok) return done(first.json.user);
  if (tok && first && first.status === 401) clearToken();
  el.querySelector('form').style.opacity = '';
  $('og-sub').textContent = first ? 'Game online server se judi hai. Sign in karne ke baad hi start hogi.' : 'Server se rabta nahi ho saka (soya ya band ho sakta hai). Sign in dabayen to dobara koshish hogi.';
  if (!first) msg('Server jawab nahi de raha.');

  return new Promise((resolve) => {
    el.querySelector('#og-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const username = $('og-user').value.trim(), password = $('og-pass').value;
      if (!username || !password) return msg('Username aur password likhein.');
      $('og-go').disabled = true; msg(mode === 'login' ? 'Sign in ho raha hai...' : 'Account ban raha hai...', true);
      try {
        const r = await getJson(api + (mode === 'login' ? '/login' : '/signup'), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username, password }) });
        if (r.status === 200 && r.json.ok && r.json.token) { writeToken(r.json.token, $('og-rem').checked); $('og-pass').value = ''; resolve(await done(r.json.user)); return; }
        msg(r.json.error || ('Server ne mana kiya (' + r.status + ')'));
      } catch (_) { msg('Server se rabta nahi ho saka. Thori der baad dobara koshish karein.'); }
      $('og-go').disabled = false;
    });
  });
}

export const signOut = () => { clearToken(); location.reload(); };
