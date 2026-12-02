# Game ko free online servers se jodna — sign-in ke baghair game start nahi hogi

Status (honest, 2026-12-03): gate + auth server **BANE aur local TEST hue (30/30 PASS, SIMULATED = meri sandbox mein)**.
Asli free hosts (GitHub Pages, Render) par **UNVERIFIED** — meri sandbox in sites tak nahi pahunch sakti aur aap ke accounts mere paas nahi hain.

## 3 alag cheezein (sach)
| # | Kya | Free mein? | Status |
|---|---|---|---|
| 1 | Game ka link (static host: GitHub Pages / Cloudflare Pages) | Haan, card nahi | workflow tayyar (`.github/workflows/deploy-pages.yml`), aap ke 4 click baqi |
| 2 | Sign-in gate + auth server (`src/online/OnlineGate.js`, `cloud/auth-server.mjs`) | Haan (Render free web service, card nahi) | BANA + local TEST PASS |
| 3 | Game ki processing server par (cloud render, video aap tak) | **Nahi** — free GPU par game stream karna allowed/practical nahi | NOT_POSSIBLE free |

Teesri cheez ka saboot:
- Google Colab FAQ: free runtimes par "file hosting, media serving, or other web service offerings not related to interactive compute" mana hai, aur "remote control such as SSH shells, remote desktops" bhi (jab tak compute units na hon). Game stream karna isi mein aata hai.
- GeForce NOW free sirf aap ki apni library ki games chalata hai (1 ghanta session); apni game wahan nahi chal sakti.
- CPU-only server par hamara cloud prototype ~1 fps tha (`cloud/README.md`); GPU machine paid hai.
Isliye game aap ke phone/PC ki GPU par chalti hai (Android pehle). 4 GB laptop par `LOW` quality khud lag jati hai.

## Aap ko kya karna hai (sign-up aap khud karein; password mujhe ya kisi ko na dein; card kabhi nahi)
**Step A — game ka link (GitHub Pages)**
1. github.com par login (aap ka account `leaflostar-751` pehle se hai).
2. Repo `operation-zero` -> Settings -> Pages -> Source: **GitHub Actions**. (Yeh main API se nahi kar sakta: proxy block karta hai.)
3. `main` par code push/merge hone par Actions `deploy-pages` chalta hai; link: `https://leaflostar-751.github.io/operation-zero/`.

**Step B — sign-in server (Render, free)**
1. render.com par sign up (GitHub se). Agar card maange to **ruk jayein** (aap ka rule).
2. New -> Web Service -> repo `operation-zero` -> Runtime Node -> Build command khali -> Start command: `node cloud/auth-server.mjs` -> Instance type **Free**.
3. Environment variables (Render ke dashboard mein, repo mein nahi):
   - `AUTH_SECRET` = lamba random text (30+ characters)
   - `ALLOW_ORIGIN` = `https://leaflostar-751.github.io`
   - `USERS_ENV` = apne PC par `node cloud/auth-server.mjs hash` chala kar jo line mile (Render free ki disk restart par saaf ho jati hai, is liye aap ka account yahan se permanent rehta hai)
   - `SIGNUP_OPEN` = `0` (apna account banane ke baad; warna koi bhi sign up kar sakta hai)
4. Render ka URL (jaise `https://xxxx.onrender.com`) copy karein.

**Step C — gate on karna**
`public/online.config.json` mein: `{ "required": true, "apiBase": "https://xxxx.onrender.com" }` -> push. Ab game page khulte hi sign-in maangegi; sign-in ke baghair renderer, physics, assets kuch load nahi hota (test se saabit).

## Free server ki hadein (sach)
- Render free web service 15 minute idle par so jata hai; pehli sign-in mein ~1 minute lag sakta hai (gate message dikhata hai). Render khud kehta hai production ke liye nahi.
- Free tier ki hadein badalti rehti hain: sign-up se pehle unka page dekh lein.
- Gate page ke andar hai. Game ka code public hai, to JavaScript badalne wala ise bypass kar sakta hai. Asli rok ke liye world files sirf sign-in walon ko dene honge (abhi nahi bana).
- Password scrypt se hash hota hai, 10 koshish / 10 minute ki limit hai, token HMAC se signed hai (7 din). Koi secret repo mein nahi.
- Apna asli password (email/bank wala) is game mein kabhi na rakhein.

## GOKU (naya version) ka isse rishta
GOKU F28 ka `accounts` board bhi yahi usool rakhta hai: aap khud login karte hain, GOKU password nahi likhta, captcha/2FA par ruk kar aap ko batata hai.

## Test chalana
`node tests/online_gate.mjs http://localhost:4173/` (game serve ho rahi ho). Yeh apna auth server :8788 par chalata hai, `public/online.config.json` temporarily badalta hai aur akhir mein wapas rakhta hai.
