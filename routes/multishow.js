// Routes: multishow (registered on import, see infoserver-node/server.js)
import { randomUUID } from 'node:crypto';
import { mkdir, cp as fsCp, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { checkAccess } from '../lib/session.js';
import { query, queryOne } from '../lib/db.js';
import * as multishow from '../lib/multishow.js';
import { error } from '../lib/log.js';
import { chownAsync, getSession } from '../lib/http.js';
import { docFolder, fileAccess, writeAccess } from '../lib/fileAccess.js';
import { app } from '../lib/app.js';

// ── MultiShow ────────────────────────────────────────────────────────────────
// Shows are docs "multishow.<name>": show.json + images below files/ (lib/multishow.js).

const isShowDoc = docdir => typeof docdir === 'string' && docdir.startsWith(multishow.DOC_PREFIX) && !!docFolder('de', docdir);

// GET /node/ajax/multishow/version?lang=&docdir=  → { version } (running shows reload on change)
app.get('/node/ajax/multishow/version', async (req, reply) => {
   const { lang = 'de', docdir = '' } = req.query ?? {};
   if (!isShowDoc(docdir)) return reply.status(404).send({ Result: 'ERROR', Message: 'Keine Show' });
   const acc = await fileAccess(req, lang, docdir, 1);
   if (!acc.ok) return reply.status(403).send({ Result: 'ERROR', Message: 'Keine Berechtigung' });
   reply.header('Cache-Control', 'no-store');
   return reply.send({ Result: 'OK', Records: { version: await multishow.configVersion(lang, docdir) } });
});

// GET /node/ajax/multishow/images?lang=&docdir=  → [{ file, thumb }] (editor; Contribute)
app.get('/node/ajax/multishow/images', async (req, reply) => {
   const { lang = 'de', docdir = '' } = req.query ?? {};
   if (!isShowDoc(docdir)) return reply.send({ Result: 'ERROR', Message: 'Keine Show' });
   const acc = await fileAccess(req, lang, docdir, 4);
   if (!acc.ok) return reply.send({ Result: 'ERROR', Message: 'Keine Berechtigung' });
   reply.header('Cache-Control', 'no-store');
   return reply.send({ Result: 'OK', Records: await multishow.listImagesWithThumbs(lang, docdir) });
});

// POST /node/ajax/multishow/save  body: { lang, docdir, config }  (Contribute)
app.post('/node/ajax/multishow/save', async (req, reply) => {
   const { lang = 'de', docdir = '', config: cfg = null } = req.body ?? {};
   if (!isShowDoc(docdir)) return reply.send({ Result: 'ERROR', Message: 'Keine Show' });
   const acc = await writeAccess(req, lang, docdir, 4);
   if (!acc.ok) return reply.send({ Result: 'ERROR', Message: 'Keine Berechtigung' });
   if (!cfg || typeof cfg !== 'object') return reply.send({ Result: 'ERROR', Message: 'Konfiguration fehlt' });
   try {
      const version = await multishow.writeConfig(lang, docdir, cfg);
      return reply.send({ Result: 'OK', Records: { version, config: await multishow.readConfig(lang, docdir) } });
   } catch (e) {
      error(`multishow save ${docdir}: ${e.message}`);
      return reply.send({ Result: 'ERROR', Message: 'Speichern fehlgeschlagen' });
   }
});

// POST /node/ajax/multishow/create  body: { lang, title, name, copyFrom? }
// Needs Contribute on the overview doc "multishow". Rights come from the copied
// show, else from the overview doc; Upload goes to the Contribute group, so
// editors can also manage the images.
app.post('/node/ajax/multishow/create', async (req, reply) => {
   const session = await getSession(req);
   if (!session) return reply.send({ Result: 'ERROR', Message: 'Nicht angemeldet' });
   const { lang = 'de', title = '', name = '', copyFrom = '' } = req.body ?? {};
   if (!/^[a-z]{2}$/.test(lang)) return reply.send({ Result: 'ERROR', Message: 'Ungültige Sprache' });
   const indexPath = `works/${lang}/multishow`;
   const access = await checkAccess(indexPath, session);
   if (typeof access !== 'number' || !(access & 4)) return reply.send({ Result: 'ERROR', Message: 'Keine Berechtigung' });

   const cleanTitle = String(title).replace(/\s+/g, ' ').trim().slice(0, 200);
   const short      = String(name).trim();
   if (!cleanTitle) return reply.send({ Result: 'ERROR', Message: 'Titel fehlt' });
   if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,59}$/.test(short) || short.includes('..'))
      return reply.send({ Result: 'ERROR', Message: 'Ungültiger Kurzname (Buchstaben, Ziffern, Punkt, Bindestrich, Unterstrich)' });
   const docdir  = multishow.DOC_PREFIX + short;
   const docPath = `works/${lang}/${docdir}`;
   const dir     = docFolder(lang, docdir);
   if (!dir) return reply.send({ Result: 'ERROR', Message: 'Ungültiger Kurzname' });
   if (await queryOne('SELECT 1 FROM is_docs WHERE path = $1', [docPath]) || multishow.showExists(lang, docdir))
      return reply.send({ Result: 'ERROR', Message: `„${docdir}“ gibt es schon` });

   let src = null;
   if (copyFrom) {
      if (!isShowDoc(String(copyFrom))) return reply.send({ Result: 'ERROR', Message: 'Vorlage ist keine Show' });
      const srcAccess = await checkAccess(`works/${lang}/${copyFrom}`, session);
      if (typeof srcAccess !== 'number') return reply.send({ Result: 'ERROR', Message: 'Keine Berechtigung für die Vorlage' });
      src = String(copyFrom);
   }
   const rights = await queryOne(
      'SELECT audience, contribute, upload, publisher, owner FROM is_docs WHERE path = $1',
      [src ? `works/${lang}/${src}` : indexPath]) ?? {};

   try {
      await mkdir(path.join(dir, multishow.IMAGE_DIR), { recursive: true });
      if (src) {
         const srcDir = docFolder(lang, src);
         await fsCp(path.join(srcDir, multishow.IMAGE_DIR), path.join(dir, multishow.IMAGE_DIR), { recursive: true, force: false }).catch(() => {});
      }
      await writeFile(path.join(dir, '_wiki.html'), '#[MultiShow]#\n', 'utf8');
      const cfg = src ? await multishow.readConfig(lang, src) : null;
      await multishow.writeConfig(lang, docdir, cfg ?? multishow.defaultConfig());
      chownAsync(dir, true);

      await query(
         `INSERT INTO is_docs (path, doctype, uuid, title, audience, contribute, upload, publisher, owner, pagetemplate, skin)
          VALUES ($1, 'info', $2, $3, $4, $5, $6, $7, $8, 'pt_multishow_1', 'skin.multishow')`,
         [docPath, randomUUID().replace(/-/g, ''), cleanTitle,
          rights.audience ?? null, rights.contribute ?? null, rights.upload ?? rights.contribute ?? null,
          rights.publisher ?? null, rights.owner ?? null]);
   } catch (e) {
      error(`multishow create ${docdir}: ${e.message}`);
      return reply.send({ Result: 'ERROR', Message: 'Anlegen fehlgeschlagen: ' + e.message });
   }
   return reply.send({ Result: 'OK', Records: { docdir, editUrl: `/coop/works/${lang}/wikipage/${docdir}/_wiki.html?edit=1` } });
});
