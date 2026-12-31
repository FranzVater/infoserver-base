// Routes: static (registered on import, see infoserver-node/server.js)
import { resolveStaticFile } from '../lib/skin.js';
import { sessionMemorySet, sessionMemoryGet } from '../lib/session.js';
import { getSid, SESSION_KEYS, serveFile } from '../lib/http.js';
import { app } from '../lib/app.js';

// ── Static files (skin, images, JS, fonts) ───────────────────────────────────

// ── Photostock session control (ct_photostock equivalent) ─────────────────────
// URL: /coop/works/:lang/wikipage/photostock/control.html
// Stores/retrieves session vars; sends cache-clearing headers.

app.get('/coop/works/:lang/wikipage/photostock/control.html', async (req, reply) => {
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

   reply.header('Cache-Control', 'no-cache');
   reply.header('Clear-Site-Data', '"cache"');
   return reply.type('text/plain; charset=utf-8').send(result);
});

async function serveStaticWikiFile(req, reply) {
   const { lang } = req.params;
   const subpath  = req.params['*'];
   const filePath = await resolveStaticFile(lang, subpath);
   if (!filePath) return reply.status(404).send('Not found');
   return serveFile(req, reply, filePath);
}

app.get('/coop/works/:lang/wikipage/*',   serveStaticWikiFile);
app.get('/coop/public/:lang/wikipage/*',  serveStaticWikiFile);
app.get('/coop/public/:lang/pages/*',     serveStaticWikiFile);
