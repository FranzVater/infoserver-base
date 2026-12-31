// Routes: pdf (registered on import, see infoserver-node/server.js)
import { checkAccess } from '../lib/session.js';
import { queryOne } from '../lib/db.js';
import { config } from '../lib/config.js';
import { renderPdf } from '../lib/pdfExport.js';
import { error } from '../lib/log.js';
import { PORT, getSession } from '../lib/http.js';
import { app } from '../lib/app.js';

// ── PDF-Export (/node/pdf/export) ─────────────────────────────────────────────
// Rendert eine bereits existierende Wiki-Seite (typischerweise eine
// BookRenderer-Seite mit eigenem @media-print-Stylesheet) via wkhtmltopdf
// zu PDF. Parameter (Ränder, Kopf-/Fußzeile, Bild-DPI, ...) kommen aus
// config_pdfdoc.ini des jeweiligen Skins.
app.get('/node/pdf/export', async (req, reply) => {
   const { lang = 'de', docdir = '', docfile = '_wiki.html' } = req.query ?? {};
   if (!docdir) return reply.status(400).send('docdir fehlt');

   const session = await getSession(req);
   const docPath = `works/${lang}/${docdir}`;
   const access  = await checkAccess(docPath, session);
   if (access === 'nosession') {
      return reply.redirect(`/coop/public/${lang}/pages/site/login.html?back=${encodeURIComponent(req.url)}`);
   }
   if (access === 'nopermission') {
      return reply.redirect(`/coop/public/${lang}/pages/site/nopermission.html`);
   }

   const docRow = await queryOne('SELECT title, skin FROM is_docs WHERE path = $1', [docPath]);
   const skin   = docRow?.skin ?? 'skin.site';
   const title  = docRow?.title || docdir;

   const url = `http://127.0.0.1:${PORT}/coop/works/${lang}/wikipage/${encodeURIComponent(docdir)}/${encodeURIComponent(docfile)}?noauth=${config.noauthToken}`;

   try {
      const pdf      = await renderPdf({ url, lang, skin });
      const filename = String(title).replace(/[/\\:*?"<>|]/g, '_') + '.pdf';
      reply.header('Content-Type', 'application/pdf');
      reply.header('Content-Disposition', `attachment; filename="${filename}"`);
      return reply.send(pdf);
   } catch (e) {
      error(`PDF-Export fehlgeschlagen (${docPath}): ${e.message}`);
      return reply.status(500).send('PDF-Erzeugung fehlgeschlagen.');
   }
});
