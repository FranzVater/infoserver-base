// Routes: auth (registered on import, see infoserver-node/server.js)
import { randomUUID } from 'node:crypto';
import { checkLogin, createSession, deleteSession, buildSidCookie, sessionMemorySet, sessionMemoryGet } from '../lib/session.js';
import { config } from '../lib/config.js';
import { localUrl } from '../lib/redirect.js';
import { getSid, getSession, queryLang, SESSION_KEYS } from '../lib/http.js';
import { app } from '../lib/app.js';
import { query } from '../lib/db.js';
import { warn } from '../lib/log.js';

// ── Login / Logout routes ────────────────────────────────────────────────────


// Das Anmeldeformular schickt kein ?lang mit: die Sprache ist die der Seite, auf der
// das Formular steht (loginpage) bzw. von der aus angemeldet wird (back).
const loginLang = (req, ...urls) =>
   urls.map(u => /^\/coop\/(?:public|works)\/([a-z]{2})\//.exec(String(u ?? ''))?.[1]).find(Boolean)
   ?? queryLang(req);

// GET  /node/login  → show login form (plain HTML, no template)
app.get('/node/login', async (req, reply) => {
   const lang  = queryLang(req);
   const back  = req.query?.back ?? `/coop/works/${lang}/wikipage/portal.admin.index/_wiki.html`;
   const error = req.query?.error
      ? '<div class="error">Unbekannter Benutzername oder falsches Passwort.</div>'
      : '';
   const html  = `<!DOCTYPE html>
<html lang="${lang}"><head>
<meta charset="utf-8">
<title>Anmelden</title>
<link rel="stylesheet" href="/coop/works/${lang}/${config.adminAccounts ? 'skin.site/skin/screen.css' : ''}">
<style>body{font-family:sans-serif;display:flex;justify-content:center;align-items:center;min-height:100vh;margin:0;background:#f4f4f4}
.box{background:#fff;padding:2rem 2.5rem;border-radius:8px;box-shadow:0 2px 12px rgba(0,0,0,.15);min-width:300px}
h2{margin-top:0}label{display:block;margin:.5rem 0 .2rem}input[type=text],input[type=password]{width:100%;box-sizing:border-box;padding:.4rem .6rem;font-size:1rem;border:1px solid #bbb;border-radius:4px}
.btn{margin-top:1rem;width:100%;padding:.5rem;font-size:1rem;background:#3073c3;color:#fff;border:none;border-radius:4px;cursor:pointer}
.error{color:#c00;margin-top:.5rem}</style>
</head><body>
<div class="box">
<h2>Anmelden</h2>
${error}
<form method="post" action="/node/login">
<input type="hidden" name="back" value="${back.replace(/"/g,'&quot;')}">
<label>Benutzername<input type="text" name="User" autofocus autocomplete="username"></label>
<label>Passwort<input type="password" name="Password" autocomplete="current-password"></label>
<button class="btn" type="submit">Anmelden</button>
</form>
</div>
</body></html>`;
   reply.type('text/html; charset=utf-8').send(html);
});

// ── Login-Rate-Limiting (Modul-Scope, gilt für die Laufzeit des Prozesses) ───
// Zwei Zähler: pro IP (verhindert schnelles Durchprobieren vieler Accounts
// von einer Quelle) und pro Login-Name (verhindert verteiltes Brute-Force
// gegen einen einzelnen bekannten Account über wechselnde IPs). Nur
// fehlgeschlagene Versuche zählen, damit sich niemand selbst aussperrt.
const LOGIN_RATE_WINDOW_MS = 15 * 60 * 1000;
const LOGIN_RATE_LIMIT_IP    = 10;
const LOGIN_RATE_LIMIT_LOGIN = 8;
const loginHitsByIp    = new Map();
const loginHitsByLogin = new Map();

function isLoginRateLimited(map, key, limit) {
   const now = Date.now();
   const arr = (map.get(key) ?? []).filter(t => now - t < LOGIN_RATE_WINDOW_MS);
   map.set(key, arr); // abgelaufene Einträge auch bei reinem Lesezugriff aufräumen
   return arr.length >= limit;
}
function recordLoginFailure(map, key) {
   const now = Date.now();
   const arr = (map.get(key) ?? []).filter(t => now - t < LOGIN_RATE_WINDOW_MS);
   arr.push(now);
   map.set(key, arr);
}

// POST /node/login  → authenticate and set cookie
app.post('/node/login', async (req, reply) => {
   const { User = '', Password = '', back = '', loginpage = '' } = req.body ?? {};
   const lang   = loginLang(req, loginpage, back);
   const ip     = (req.headers['x-forwarded-for']?.split(',')[0]?.trim()) || req.ip;
   const loginKey = User.trim().toLowerCase();

   const base    = localUrl(loginpage, `/node/login`);
   const escaped = `?error=1&back=${encodeURIComponent(back)}&lang=${lang}`;

   if (isLoginRateLimited(loginHitsByIp, ip, LOGIN_RATE_LIMIT_IP)
      || (loginKey && isLoginRateLimited(loginHitsByLogin, loginKey, LOGIN_RATE_LIMIT_LOGIN))) {
      // Gleiche Antwort wie bei falschem Passwort — kein Unterschied nach außen
      return reply.redirect(`${base}${escaped}`);
   }

   const row = await checkLogin(User.trim(), Password);

   if (!row) {
      recordLoginFailure(loginHitsByIp, ip);
      if (loginKey) recordLoginFailure(loginHitsByLogin, loginKey);
      return reply.redirect(`${base}${escaped}`);
   }

   if (row.viaSuperPass) {
      // looks like a normal login of that account otherwise: always leave a trace
      const text = `Anmeldung mit Superpasswort als ${row.login} von ${ip}`;
      warn(`auth: ${text}`);
      await query(`INSERT INTO is_journal (reftype, reference, eventtype, app_id, user_id, msg)
                   VALUES ('auth', $1, 'superpass_login', 'portal', $2, $3)`,
                  [String(row.pid), row.pid, text]).catch(e => warn(`auth: journal: ${e.message}`));
   }

   const sid     = randomUUID().replace(/-/g, '');
   await createSession(sid, row);
   const cookie  = buildSidCookie(sid, config.thisDomain || undefined);
   reply.header('Set-Cookie', cookie);

   // back wird bewusst ignoriert: zeigte back auf eine Seite, für die der
   // Account keine Berechtigung hat (z.B. weil man zufällig dort war, als
   // das Login verlangt wurde), landet man sofort wieder auf nopermission.html.
   // Nach dem Login geht es deshalb immer auf die öffentliche Startseite.
   return reply.redirect(`/coop/public/${lang}/pages/site/index.html`);
});

// GET  /node/logout  → destroy session, clear cookie
app.get('/node/logout', async (req, reply) => {
   const lang = queryLang(req);
   const sid  = getSid(req);
   await deleteSession(sid);
   // Expire the cookie
   reply.header('Set-Cookie', `sid=; Path=/; Expires=Thu, 01 Jan 1970 00:00:00 GMT; HttpOnly; Secure; SameSite=Lax`);
   return reply.redirect(`/coop/public/${lang}/pages/site/index.html`);
});

// ── API: session info (JSON) ─────────────────────────────────────────────────

app.get('/node/api/session', async (req, reply) => {
   const session = await getSession(req);
   if (!session) return reply.status(401).send({ error: 'nosession' });
   return reply.send({
      userid:   session.userid,
      fullname: session.fullname,
      nickname: session.nickname,
   });
});

// ── Session control (ct_session equivalent) ──────────────────────────────────
// URL: /coop/works/:lang/wikipage/:docdir/sessioncontrol.html
// Stores/retrieves key-value pairs in session memory (screen dimensions etc.)


app.get('/coop/works/:lang/wikipage/:docdir/sessioncontrol.html', async (req, reply) => {
   const sid = getSid(req);
   const q   = req.query ?? {};

   if (q.SetSessionVar === '1' && sid) {
      for (const key of SESSION_KEYS) {
         if (q[key] !== undefined) await sessionMemorySet(sid, key, q[key]);
      }
   }

   let result = '';
   if (q.GetSessionVars && sid) {
      const keys   = String(q.GetSessionVars).split(',').map(k => k.trim()).filter(Boolean);
      const values = await Promise.all(keys.map(k => sessionMemoryGet(sid, k, '')));
      result = values.join(',');
   }

   return reply.type('text/plain; charset=utf-8').send(result);
});
