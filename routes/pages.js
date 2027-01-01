// Routes: pages (registered on import, see infoserver-node/server.js)
import { randomUUID } from 'node:crypto';
import { stat as fsStat, mkdir, writeFile, readFile } from 'node:fs/promises';
import path from 'node:path';
import * as wikipage from '../ct/wikipage.js';
import * as sitepage from '../ct/sitepage.js';
import { buildSidCookie, checkAccess } from '../lib/session.js';
import { rightsForNewPage, withoutPublic } from '../lib/docRights.js';
import { query, queryOne } from '../lib/db.js';
import { config } from '../lib/config.js';
import { localUrl } from '../lib/redirect.js';
import { ensureLocalDoc } from '../lib/localDoc.js';
import { error } from '../lib/log.js';
import { chownAsync, parseQuery, getSid, getSession, buildCtx, serveFile } from '../lib/http.js';
import { resolveInside, findShare, shareBits, fileAccess, inRoot } from '../lib/fileAccess.js';
import { app } from '../lib/app.js';

// ── Page handler ─────────────────────────────────────────────────────────────

async function handleRequest(req, reply, body = {}) {
   const { lang, docdir, docfile } = req.params;
   const qs      = req.url.includes('?') ? req.url.split('?').slice(1).join('?') : '';
   const sid     = getSid(req);
   const session = await getSession(req);
   const ip      = (req.headers['x-forwarded-for']?.split(',')[0]?.trim()) || req.ip;
   const ctx     = buildCtx(lang, docdir, docfile, qs, body, session, sid, ip);
   ctx.method    = req.method;   // lib/getActions.js: ändernde Aktionen nur per POST

   // Refresh browser cookie on every authenticated request to prevent
   // cookie expiry while the DB session is still valid (rolling window).
   if (session && sid) {
      reply.header('Set-Cookie', buildSidCookie(sid, config.thisDomain || undefined));
   }

   // Crawler bypass: ?noauth=<token> grants read-only access without a session
   const noauthParam = String(ctx.params.noauth ?? '');
   if (noauthParam && config.noauthToken && noauthParam === config.noauthToken) {
      ctx.crawlerNoauth = true;
   }

   // Page share: _ps cookie grants read (1) or read+contribute (5) access
   // (ein Ordner-Share öffnet die Seite nie; shareCreator: wer den Link angelegt hat, für TodoDashboard)
   if (!ctx.crawlerNoauth) {
      const share = await findShare(req, `works/${lang}/${docdir}`);
      if (share && !share.subpath) {
         ctx.shareGranted = shareBits(share);
         ctx.shareCreator = share.created_by ?? null;
      }
   }

   const stat = await wikipage.init(ctx);
   if (stat === 'nosession') {
      const back     = req.url;
      const loginUrl = `/coop/public/${lang}/pages/site/login.html?back=${encodeURIComponent(back)}`;
      return reply.redirect(loginUrl);
   }
   if (stat === 'nopermission') {
      return reply.redirect(`/coop/public/${lang}/pages/site/nopermission.html`);
   }

   const html = await wikipage.create(ctx);
   if (ctx.redirect) return reply.redirect(localUrl(ctx.redirect, ctx.url.split('?')[0]));
   return reply.type('text/html; charset=utf-8').send(html);
}

// ── Site pages (public + authenticated) ─────────────────────────────────────

// Pages that require a session
const SESSION_PAGES = new Set(['mydata.html', 'myportal.html']);

async function handleSitePage(req, reply, body = {}) {
   const { lang, docdir, docfile } = req.params;
   const qs      = req.url.includes('?') ? req.url.split('?').slice(1).join('?') : '';
   const sid     = getSid(req);
   const session = await getSession(req);

   if (session && sid) {
      reply.header('Set-Cookie', buildSidCookie(sid, config.thisDomain || undefined));
   }

   if (SESSION_PAGES.has(docfile) && !session) {
      const back = req.url;
      return reply.redirect(`/coop/public/${lang}/pages/site/login.html?back=${encodeURIComponent(back)}`);
   }

   const params = { ...parseQuery(qs), ...body };
   const base   = `/coop/public/${lang}/pages/${docdir}/${docfile}`;
   const ctx = {
      lang, docdir, docfile,
      suffix:    `/public/${lang}/pages/${docdir}/${docfile}`,
      url:       qs ? `${base}?${qs}` : base,
      ip:        (req.headers['x-forwarded-for']?.split(',')[0]?.trim()) || req.ip,
      params,
      body,      // POST fields only ({} for GET): state-changing processor actions read from here
      method:    req.method,   // lib/getActions.js: ändernde Aktionen nur per POST
      session,
      sid,
      title:     '',
      skin:      'skin.site',
      fragments: {},
   };

   await sitepage.init(ctx);
   const html = await sitepage.create(ctx);

   if (ctx.expireSid) {
      reply.header('Set-Cookie', 'sid=; Path=/; Expires=Thu, 01 Jan 1970 00:00:00 GMT; HttpOnly; Secure; SameSite=Lax');
   }
   if (ctx.redirect) return reply.redirect(localUrl(ctx.redirect, ctx.url.split('?')[0]));
   return reply.type('text/html; charset=utf-8').send(html);
}

app.get('/coop/public/:lang/pages/:docdir/:docfile', (req, reply) =>
   handleSitePage(req, reply));

app.post('/coop/public/:lang/pages/:docdir/:docfile', (req, reply) =>
   handleSitePage(req, reply, req.body ?? {}));

// ── Wiki pages ───────────────────────────────────────────────────────────────

app.get('/coop/works/:lang/wikipage/:docdir/:docfile', (req, reply) =>
   handleRequest(req, reply));

app.post('/coop/works/:lang/wikipage/:docdir/:docfile', (req, reply) =>
   handleRequest(req, reply, req.body ?? {}));

// Wildcard: serve static files in doc subdirectories (e.g. files_1/document.pdf)
// Specific routes above take priority; this only matches paths with 2+ segments after :docdir
app.get('/coop/works/:lang/wikipage/:docdir/*', async (req, reply) => {
   const { lang, docdir } = req.params;
   const filepath = req.params['*'] ?? '';
   if (!filepath) return reply.status(404).send('Not found');

   // session rights, else a page share or (only below its folder) a folder share
   const acc = await fileAccess(req, lang, docdir, 1);
   if (!acc.ok) {
      if (acc.denied === 'forbidden') return reply.status(403).send('Forbidden');
      if (acc.denied === 'nosession')
         return reply.redirect(`/coop/public/${lang}/pages/site/login.html?back=${encodeURIComponent(req.url)}`);
      return reply.redirect(`/coop/public/${lang}/pages/site/nopermission.html`);
   }

   const filePath = resolveInside(acc.docRoot, decodeURIComponent(filepath));
   if (!inRoot(acc, filePath)) return reply.status(403).send('Forbidden');

   try {
      const info = await fsStat(filePath);
      if (!info.isFile()) return reply.status(404).send('Not found');
   } catch { return reply.status(404).send('Not found'); }

   return serveFile(req, reply, filePath);
});

// GET /node/docs/list?lang=de  → { docs: [{ name, title }] }
// All docs of the workbase (for the "Einfügen" pickers in the editor); login required.
app.get('/node/docs/list', async (req, reply) => {
   const { lang = 'de' } = req.query ?? {};
   if (!/^[a-z]{2}$/.test(lang)) return reply.status(400).send({ error: 'lang' });
   const session = await getSession(req);
   if (!session?.userid) return reply.status(401).send({ error: 'login' });

   const prefix = `works/${lang}/`;
   const rows = await query(
      `SELECT path, title FROM is_docs WHERE path LIKE $1 ORDER BY path`, [`${prefix}%`]);
   const docs = rows.map(r => ({ name: r.path.slice(prefix.length), title: r.title ?? '' }))
                    .filter(d => d.name && !d.name.includes('/'));
   return reply.send({ docs });
});

// ── AJAX: neue Seite anlegen (/node/ajax/pages, /ajax/v1.0/pages/pages) ──────
// Beide Routen sind Aliase derselben Funktion. sourcebranch ("works"|"public")
// kommt vom aufrufenden PageFunctions.js-Dialog und muss zur tatsächlichen
// Branch der Quellseite passen — sonst wird gegen den falschen is_docs-
// Eintrag geprüft (works/de/X existiert nicht zwingend, wenn die Seite unter
// public/de/X lief, oder hat abweichende Rechte).
async function createPageFromSource(req, reply) {
   try {
   const session = await getSession(req);
   if (!session) return reply.send({ Result: 'ERROR', Message: 'Nicht angemeldet' });

   const { title = '', docname = '', sourcedoc = '', sourcebranch = '', lang = 'de',
           doctype = 'info', insertlink = true } = req.body ?? {};
   const branch = sourcebranch === 'public' ? 'public' : 'works';

   if (!title.trim())
      return reply.send({ Result: 'ERROR', Message: 'Titel ist erforderlich' });
   if (!docname.trim() || !/^[a-zA-Z][a-zA-Z0-9._-]*$/.test(docname.trim()))
      return reply.send({ Result: 'ERROR', Message: 'Ungültiger Seitenname (Buchstaben, Ziffern, Punkt, Bindestrich)' });
   if (!sourcedoc.trim())
      return reply.send({ Result: 'ERROR', Message: 'Quelldokument fehlt' });

   // Doctype gegen is_doctypes validieren
   const validDt = await queryOne('SELECT doctype, with_template FROM is_doctypes WHERE doctype = $1 AND active = true', [String(doctype).trim()]);
   const docTypeToUse = validDt ? String(doctype).trim() : 'info';
   const withTemplate = validDt?.with_template ?? false;

   // Contribute-Recht auf dem Quelldokument nötig (in dessen eigener Branch)
   const srcPath = `${branch}/${lang}/${sourcedoc}`;
   const access  = await checkAccess(srcPath, session);
   if (typeof access !== 'number' || !(access & 4))
      return reply.send({ Result: 'ERROR', Message: 'Keine Berechtigung' });

   // Ziel darf noch nicht existieren — neue Seite lebt in derselben Branch wie die Quelle
   const docPath = `${branch}/${lang}/${docname}`;
   const docDir  = path.join(config.workbase, lang, docname);
   if (await queryOne('SELECT 1 FROM is_docs WHERE path = $1', [docPath]))
      return reply.send({ Result: 'ERROR', Message: `"${docname}" existiert bereits` });
   try { await fsStat(docDir); return reply.send({ Result: 'ERROR', Message: `"${docname}" existiert bereits` }); }
   catch { /* Verzeichnis existiert noch nicht — OK */ }

   // Berechtigungen vom Quelldokument erben
   const srcRow = await queryOne(
      'SELECT audience, contribute, upload, publisher, owner, observer, pagetemplate, skin FROM is_docs WHERE path = $1',
      [srcPath]) ?? {};
   const rights = withoutPublic(rightsForNewPage(srcRow, session), session);

   // Verzeichnis + Dateien anlegen
   await mkdir(docDir, { recursive: true });
   await mkdir(path.join(docDir, 'files'), { recursive: true });

   const tmplDir  = withTemplate ? `template.${docTypeToUse}` : 'template.info';
   const tmplFile = path.join(config.workbase, lang, tmplDir, '_wiki.html');
   let wikiContent;
   try { wikiContent = await readFile(tmplFile, 'utf8'); } catch {
      const t = title.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
      wikiContent = `<h3>${t}</h3>\n`;
   }
   await writeFile(path.join(docDir, '_wiki.html'), wikiContent, 'utf8');
   chownAsync(docDir, true);

   // is_docs Eintrag anlegen
   const uuid = randomUUID().replace(/-/g, '');
   await query(
      `INSERT INTO is_docs (path, doctype, uuid, title, audience, contribute, publisher, owner, pagetemplate, skin, upload, observer)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
       ON CONFLICT (path) DO NOTHING`,
      [docPath, docTypeToUse, uuid, title,
       rights.audience, rights.contribute,
       rights.publisher, rights.owner,
       srcRow.pagetemplate ?? null, srcRow.skin ?? null,
       rights.upload, rights.observer]);

   // DocLink in Quelldokument einfügen (optional, per insertlink-Flag)
   const doInsertLink = insertlink === true || insertlink === 'true' || insertlink === 1;
   if (doInsertLink) {
      const srcWiki = path.join(config.workbase, lang, sourcedoc, '_wiki.html');
      try {
         await ensureLocalDoc(lang, sourcedoc);
         let content = await readFile(srcWiki, 'utf8');
         const safeTitle = title.replace(/"/g, "'").replace(/\\/g, '\\\\');
         const link = `#[DocLink -class doclink -href "../${docname}/_wiki.html" -title "${safeTitle}"]#\n`;
         const pos  = content.lastIndexOf('#[NavigationItems');
         content    = pos >= 0
            ? content.slice(0, pos) + '\n' + link + '\n' + content.slice(pos)
            : content + '\n' + link;
         await writeFile(srcWiki, content, 'utf8');
         chownAsync(srcWiki);
      } catch { /* kein _wiki.html im Quelldokument — ignorieren */ }
   }

   const url = branch === 'public'
      ? `/coop/public/${lang}/pages/${docname}/_wiki.html`
      : `/coop/works/${lang}/wikipage/${docname}/_wiki.html`;
   // Eigenschaften der neuen Seite: für die Verwaltung das volle Formular, sonst das für Besitzer
   const propsPage = session.privileges?.includes('content_admin')
      ? 'portal.admin.pages/properties.html' : 'portal.page.properties/_wiki.html';
   const propsUrl = `/coop/works/${lang}/wikipage/${propsPage}`
      + `?action=editPage&uuid=${encodeURIComponent(uuid)}&backto=${encodeURIComponent(url)}`;
   return reply.send({ Result: 'OK', Records: { url, propsUrl, title } });
   } catch (e) {
      error(`createPage: ${e.message}`);
      return reply.send({ Result: 'ERROR', Message: e.message });
   }
}

// PUT /node/ajax/pages  body: { title, docname, sourcedoc, sourcebranch, lang }
app.put('/node/ajax/pages', (req, reply) => createPageFromSource(req, reply));

// ── AJAX v1.0: pages (alias for /node/ajax/pages) ────────────────────────────

app.put('/ajax/v1.0/pages/pages', (req, reply) => createPageFromSource(req, reply));

// ── AJAX v1.0 ────────────────────────────────────────────────────────────────
// Shared helper: check session + global gate permission for an AJAX resource
