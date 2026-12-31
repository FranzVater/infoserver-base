// Routes: files (registered on import, see infoserver-node/server.js)
import { randomUUID } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { stat as fsStat, lstat as fsLstat, mkdir, rmdir, rm as fsRm, cp as fsCp, writeFile, unlink, readFile, readdir, rename as fsRename, open as fsOpen } from 'node:fs/promises';
import path from 'node:path';
import { checkAccess, sessionMemorySet } from '../lib/session.js';
import { config } from '../lib/config.js';
import { UPLOAD_MAX, uploadLimit, formatSize } from '../lib/uploadLimits.js';
import { esc } from '../lib/formHelper.js';
import { localUrl } from '../lib/redirect.js';
import { zipStream, dirEntries, attachmentHeader } from '../lib/zip.js';
import { error } from '../lib/log.js';
import { chownAsync, getSid, getSession, serveFile } from '../lib/http.js';
import { resolveInside, docFolder, subdirIn, sanitizeFilename, fileAccess, writeAccess, inRoot, denyRedirect, moveShareSubpaths, pageFileDenied } from '../lib/fileAccess.js';
import { app } from '../lib/app.js';

// ── File operations (/node/files/*) ──────────────────────────────────────────







// POST /node/files/delete  body: { lang, docdir, subdir, file, back }
// War früher GET (zustandsändernde Aktion per Link) — per SameSite=Lax
// werden Cookies bei einer cross-site GET-Navigation trotzdem mitgeschickt,
// bei POST nicht mehr. Client-seitig via postAction()/askDeletePost() in
// wiki_helpers.js (baut ein verstecktes Formular statt location.href zu setzen).
// Folders: only empty ones, unless recursive=1 (caller has asked the user first).
app.post('/node/files/delete', async (req, reply) => {
   const { lang = 'de', docdir = '', subdir = '', file = '', back = '', recursive = '' } = req.body ?? {};
   const acc = await writeAccess(req, lang, docdir, 8);
   if (!acc.ok) return denyRedirect(reply, lang, acc);

   const docRoot   = acc.docRoot;
   const targetDir = subdirIn(acc, subdir);
   const filePath  = targetDir && resolveInside(targetDir, sanitizeFilename(file));
   if (!filePath || filePath === targetDir) return reply.status(403).send('Forbidden');

   // lstat: a symlink is removed itself, never its target
   let info = null;
   try { info = await fsLstat(filePath); } catch { /* missing: nothing to do */ }
   if (info?.isDirectory() && recursive === '1') {
      try { await fsRm(filePath, { recursive: true }); }
      catch { await sessionMemorySet(getSid(req), 'Message', `Der Ordner "${path.basename(filePath)}" konnte nicht vollständig gelöscht werden.`); }
   } else if (info?.isDirectory()) {
      try { await rmdir(filePath); }
      catch { await sessionMemorySet(getSid(req), 'Message', `Der Ordner "${path.basename(filePath)}" ist nicht leer und wurde nicht gelöscht.`); }
   } else if (info) {
      try { await unlink(filePath); } catch { /* ignore */ }
   }

   return reply.redirect(localUrl(back, `/coop/works/${lang}/wikipage/${docdir}/_wiki.html`));
});

// POST /node/files/delete-multi  body: { lang, docdir, subdir, back, file: string|string[] }
app.post('/node/files/delete-multi', async (req, reply) => {
   const { lang = 'de', docdir = '', subdir = '', back = '' } = req.body ?? {};
   const files = Array.isArray(req.body?.file) ? req.body.file : (req.body?.file ? [req.body.file] : []);

   const acc = await writeAccess(req, lang, docdir, 8);
   if (!acc.ok) return denyRedirect(reply, lang, acc);

   const docRoot   = acc.docRoot;
   const targetDir = subdirIn(acc, subdir);
   if (!targetDir) return reply.status(403).send('Forbidden');

   for (const file of files) {
      const filePath = resolveInside(targetDir, sanitizeFilename(file));
      if (!filePath || filePath === targetDir) continue;
      await unlink(filePath).catch(() => {});
   }

   return reply.redirect(localUrl(back, `/coop/works/${lang}/wikipage/${docdir}/_wiki.html`));
});

// POST /node/files/rename  body: { lang, docdir, subdir, file, newname, back }
// War früher GET, siehe Kommentar bei /node/files/delete.
app.post('/node/files/rename', async (req, reply) => {
   const { lang = 'de', docdir = '', subdir = '', file = '', newname = '', back = '' } = req.body ?? {};
   const acc = await writeAccess(req, lang, docdir, 8);
   if (!acc.ok) return denyRedirect(reply, lang, acc);

   const sanitizedOld = sanitizeFilename(file);
   const sanitizedNew = sanitizeFilename(newname);
   const backUrl = localUrl(back, `/coop/works/${lang}/wikipage/${docdir}/_wiki.html`);

   if (!sanitizedOld || !sanitizedNew || sanitizedOld === sanitizedNew)
      return reply.redirect(backUrl);

   const docRoot   = acc.docRoot;
   const targetDir = subdirIn(acc, subdir);
   const oldPath   = targetDir && resolveInside(targetDir, sanitizedOld);
   const newPath   = targetDir && resolveInside(targetDir, sanitizedNew);

   if (!oldPath || !newPath || oldPath === targetDir || newPath === targetDir)
      return reply.status(403).send('Forbidden');
   // a folder is no page; a file renamed into the doc folder would be one
   if (pageFileDenied(acc, newPath) && !(await fsLstat(oldPath).catch(() => null))?.isDirectory())
      return reply.status(403).send('Forbidden');

   try { await fsStat(newPath); return reply.redirect(backUrl); } catch { /* target free */ }
   try {
      await fsRename(oldPath, newPath);
      await moveShareSubpaths(lang, docdir, docRoot, oldPath, newPath);   // folder shares follow
   } catch { /* ignore */ }

   return reply.redirect(backUrl);
});

// POST /node/files/copy  body: { lang, docdir, subdir, file, newname, back }
// Copies a file within the same subdirectory under a new name.
app.post('/node/files/copy', async (req, reply) => {
   const { lang = 'de', docdir = '', subdir = '', file = '', newname = '', back = '' } = req.body ?? {};
   const acc = await writeAccess(req, lang, docdir, 8);
   if (!acc.ok) return denyRedirect(reply, lang, acc);

   let sanitizedSrc = sanitizeFilename(file);
   let sanitizedDst = sanitizeFilename(newname);
   const backUrl = localUrl(back, `/coop/works/${lang}/wikipage/${docdir}/_wiki.html`);

   if (!sanitizedSrc || !sanitizedDst || sanitizedSrc === sanitizedDst)
      return reply.redirect(backUrl);

   const srcExt = path.extname(sanitizedSrc).toLowerCase();
   if (srcExt && !path.extname(sanitizedDst)) sanitizedDst += srcExt;

   const docRoot   = acc.docRoot;
   const targetDir = subdirIn(acc, subdir);
   const srcPath   = targetDir && resolveInside(targetDir, sanitizedSrc);
   const dstPath   = targetDir && resolveInside(targetDir, sanitizedDst);

   if (!srcPath || !dstPath || srcPath === targetDir || dstPath === targetDir || pageFileDenied(acc, dstPath))
      return reply.status(403).send('Forbidden');

   try { await fsStat(dstPath); return reply.redirect(backUrl); } catch { /* target free */ }
   try { await fsCp(srcPath, dstPath); chownAsync(dstPath); } catch { /* ignore */ }

   return reply.redirect(backUrl);
});

// GET /node/files/folders?lang&docdir&root  → { folders: ["", "a", "a/b", ...] }
// All folders below <docdir>/<root> (relative to root, "" = root) as move targets.
app.get('/node/files/folders', async (req, reply) => {
   const { lang = 'de', docdir = '', root = '' } = req.query ?? {};
   const acc = await fileAccess(req, lang, docdir, 8);
   if (!acc.ok) return reply.status(acc.denied === 'nosession' ? 401 : 403).send({ error: acc.denied === 'nosession' ? 'login' : 'forbidden' });

   const docRoot = acc.docRoot;
   const rootDir = root && resolveInside(docRoot, root);
   if (!rootDir || rootDir === docRoot || !inRoot(acc, rootDir)) return reply.status(403).send({ error: 'forbidden' });

   const folders = [''];
   const walk = async (rel, depth) => {
      if (depth > 8 || folders.length > 2000) return;
      let entries = [];
      try { entries = await readdir(path.join(rootDir, rel), { withFileTypes: true }); } catch { return; }
      const subdirs = entries
         .filter(e => !e.name.startsWith('.') && e.isDirectory())
         .sort((a, b) => a.name.localeCompare(b.name));
      for (const e of subdirs) {
         const r = rel ? `${rel}/${e.name}` : e.name;
         folders.push(r);
         await walk(r, depth + 1);
      }
   };
   await walk('', 0);
   return reply.send({ folders });
});

// POST /node/files/move  body: { lang, docdir, root, subdir, file, dest, back }
// subdir = current folder (relative to the doc), dest = target folder relative to root.
// Stays inside <docdir>/<root>; never overwrites; a folder cannot go into itself.
app.post('/node/files/move', async (req, reply) => {
   const { lang = 'de', docdir = '', root = '', subdir = '', file = '', dest = '', back = '' } = req.body ?? {};
   const acc = await writeAccess(req, lang, docdir, 8);
   if (!acc.ok) return denyRedirect(reply, lang, acc);

   const docRoot = acc.docRoot;
   const rootDir = root && resolveInside(docRoot, root);
   const srcDir  = inRoot(acc, rootDir) && resolveInside(docRoot, subdir);
   const dstDir  = rootDir && resolveInside(rootDir, dest);
   const name    = sanitizeFilename(file);
   const inTree  = p => p && (p === rootDir || p.startsWith(rootDir + path.sep));
   if (!rootDir || rootDir === docRoot || !inTree(srcDir) || !inTree(dstDir) || !name)
      return reply.status(403).send('Forbidden');

   const backUrl = localUrl(back, `/coop/works/${lang}/wikipage/${docdir}/_wiki.html`);
   const from    = path.join(srcDir, name);
   const to      = path.join(dstDir, name);
   const msg     = async m => sessionMemorySet(getSid(req), 'Message', m);

   if (from === to) return reply.redirect(backUrl);
   if (to === from || to.startsWith(from + path.sep)) {
      await msg(`"${name}" kann nicht in sich selbst verschoben werden.`);
      return reply.redirect(backUrl);
   }
   try { await fsLstat(from); } catch { return reply.redirect(backUrl); }
   try { await fsLstat(to); await msg(`Im Zielordner gibt es bereits "${name}".`); return reply.redirect(backUrl); } catch { /* target free */ }

   try {
      try { await fsRename(from, to); }
      catch (e) {
         if (e.code !== 'EXDEV') throw e;
         await fsCp(from, to, { recursive: true, errorOnExist: true, force: false });
         await fsRm(from, { recursive: true });
      }
      await moveShareSubpaths(lang, docdir, docRoot, from, to);   // folder shares follow
   } catch {
      await msg(`"${name}" konnte nicht verschoben werden.`);
   }
   return reply.redirect(backUrl);
});

// POST /node/files/mkdir  body: { lang, docdir, subdir, name, back }
app.post('/node/files/mkdir', async (req, reply) => {
   const { lang = 'de', docdir = '', subdir = '', name = '', back = '' } = req.body ?? {};
   const acc = await writeAccess(req, lang, docdir, 8);
   if (!acc.ok) return denyRedirect(reply, lang, acc);

   const docRoot   = acc.docRoot;
   const targetDir = subdirIn(acc, subdir);
   const newDir    = targetDir && resolveInside(targetDir, sanitizeFilename(name));
   if (!newDir || newDir === targetDir) return reply.status(403).send('Forbidden');

   try {
      // The cloud root (subdir) of a doc may not exist yet (new doc); upload creates it too.
      await mkdir(targetDir, { recursive: true, mode: 0o2770 });
      await mkdir(newDir, { mode: 0o2770 });
      chownAsync(targetDir);
      chownAsync(newDir);
   } catch {
      await sessionMemorySet(getSid(req), 'Message', `Der Ordner "${path.basename(newDir)}" konnte nicht angelegt werden (existiert er schon?).`);
   }

   return reply.redirect(localUrl(back, `/coop/works/${lang}/wikipage/${docdir}/_wiki.html`));
});

// POST /node/files/touch  body: { lang, docdir, subdir, name, back }
app.post('/node/files/touch', async (req, reply) => {
   const { lang = 'de', docdir = '', subdir = '', name = '', back = '' } = req.body ?? {};
   const acc = await writeAccess(req, lang, docdir, 8);
   if (!acc.ok) return denyRedirect(reply, lang, acc);

   const docRoot   = acc.docRoot;
   const targetDir = subdirIn(acc, subdir);
   const filePath  = targetDir && resolveInside(targetDir, sanitizeFilename(name));
   if (!filePath || filePath === targetDir || pageFileDenied(acc, filePath)) return reply.status(403).send('Forbidden');

   try {
      await mkdir(targetDir, { recursive: true, mode: 0o2770 });
      // wx: fail if file already exists
      const fh = await fsOpen(filePath, 'wx');
      await fh.close();
      chownAsync(targetDir);
      chownAsync(filePath);
   } catch {
      await sessionMemorySet(getSid(req), 'Message', `"${path.basename(filePath)}" konnte nicht angelegt werden (existiert sie schon?).`);
   }

   return reply.redirect(localUrl(back, `/coop/works/${lang}/wikipage/${docdir}/_wiki.html`));
});

// POST /node/files/upload  (multipart/form-data)
// Fields: lang, docdir, subdir, back  |  File field: the_file (one or more)
// Optional field relpath directly before a file part: relative path for that
// file (folder upload, e.g. "Urlaub/Tag1/bild.jpg"); folders are created.
// The fields must come before the files. Each file is streamed to a temporary
// file next to its target, so large videos never sit in memory; size limits
// per file type come from lib/uploadLimits.js ([Upload] in server.ini).
app.post('/node/files/upload', async (req, reply) => {
   let lang = 'de', docdir = '', subdir = '', back = '', relpath = '';
   let targetDir = null, denied = null, uploadAcc = null;
   const rejected = [];

   // resolved once, at the first file part (all fields are known by then)
   async function target() {
      if (targetDir || denied) return targetDir;
      const acc = await writeAccess(req, lang, docdir, 8);
      if (!acc.ok) {
         denied = acc.denied === 'forbidden' ? 'forbidden'
                : acc.denied === 'nosession' ? `/coop/public/${lang}/pages/site/login.html`
                : `/coop/public/${lang}/pages/site/nopermission.html`;
         return null;
      }
      uploadAcc = acc;
      targetDir = subdirIn(acc, subdir);
      if (!targetDir) { denied = 'forbidden'; return null; }
      await mkdir(targetDir, { recursive: true });
      return targetDir;
   }

   for await (const part of req.parts({ limits: { fileSize: UPLOAD_MAX + 1 }, throwFileSizeLimit: false })) {
      if (part.type === 'field') {
         if (part.fieldname === 'lang')    lang    = part.value;
         if (part.fieldname === 'docdir')  docdir  = part.value;
         if (part.fieldname === 'subdir')  subdir  = part.value;
         if (part.fieldname === 'back')    back    = part.value;
         if (part.fieldname === 'relpath') relpath = part.value;
         continue;
      }

      const name = relpath || part.filename;
      relpath = '';
      const dir  = await target();
      const segs = String(name ?? '').split(/[/\\]/).map(sanitizeFilename).filter(Boolean);
      const dest = dir && segs.length && resolveInside(dir, ...segs);
      if (!dest || dest === dir) { part.file.resume(); continue; }
      if (pageFileDenied(uploadAcc, dest)) {
         part.file.resume();
         rejected.push(`${path.basename(dest)} (nur in Unterordner)`);
         continue;
      }

      // Read the part to its end in every case: abandoning it would stall the
      // following parts. A file over its limit is drained and discarded.
      const max = uploadLimit(dest);
      const tmp = path.join(path.dirname(dest), `.upload-${randomUUID()}.part`);
      let size = 0, tooLarge = false, writeError = null, ws = null;
      try {
         if (segs.length > 1) await mkdir(path.dirname(dest), { recursive: true, mode: 0o2770 });
         ws = createWriteStream(tmp);
         ws.on('error', e => { writeError = e; });
      } catch (e) { writeError = e; }

      for await (const chunk of part.file) {
         if (tooLarge || writeError) continue;
         size += chunk.length;
         if (size > max) { tooLarge = true; continue; }
         if (!ws.write(chunk)) await new Promise(r => {
            // beide Listener wieder abmelden, sonst sammeln sich bei großen
            // Dateien 'error'-Listener an (MaxListenersExceededWarning)
            const done = () => { ws.off('drain', done); ws.off('error', done); r(); };
            ws.on('drain', done); ws.on('error', done);
         });
      }
      if (ws && !ws.closed) await new Promise(r => { ws.once('close', r); ws.end(); });

      if (!tooLarge && !writeError) {
         try { await fsRename(tmp, dest); chownAsync(dest); continue; } catch (e) { writeError = e; }
      }
      await unlink(tmp).catch(() => {});
      rejected.push(tooLarge ? `${path.basename(dest)} (> ${formatSize(max)})` : path.basename(dest));
      if (writeError) error(`upload ${dest}: ${writeError.message}`);
   }

   if (denied === 'forbidden') return reply.status(403).send('Forbidden');
   if (denied) return reply.redirect(denied);
   if (rejected.length)
      await sessionMemorySet(getSid(req), 'Message',
         esc(`Nicht hochgeladen: ${rejected.join(', ')}`));

   return reply.redirect(localUrl(back, `/coop/works/${lang}/wikipage/${docdir}/_wiki.html`));
});

// GET /node/files/read?lang=&docdir=&subdir=&file=
// Returns { content: string } or 403/404. Used by CloudDocTree inline viewer/editor.
app.get('/node/files/read', async (req, reply) => {
   const { lang = 'de', docdir = '', subdir = '', file = '' } = req.query ?? {};
   const acc = await fileAccess(req, lang, docdir, 1);
   if (!acc.ok) return reply.status(403).send('Forbidden');

   const targetDir = subdirIn(acc, subdir);
   const filePath  = targetDir && resolveInside(targetDir, sanitizeFilename(file));
   if (!filePath || filePath === targetDir) return reply.status(403).send('Forbidden');

   try {
      const content = await readFile(filePath, 'utf8');
      return reply.send({ content });
   } catch {
      return reply.status(404).send('Not found');
   }
});

// GET /node/files/zip?lang=&docdir=&subdir=
// The folder subdir (relative to the doc) with all subfolders as a ZIP download,
// streamed (nothing is stored). Read permission or a page/folder share suffices.
app.get('/node/files/zip', async (req, reply) => {
   const { lang = 'de', docdir = '', subdir = '' } = req.query ?? {};
   const acc = await fileAccess(req, lang, docdir, 1);
   if (!acc.ok) return denyRedirect(reply, lang, acc);

   const dir = subdirIn(acc, subdir);
   if (!dir || dir === acc.docRoot) return reply.status(403).send('Forbidden');
   try {
      if (!(await fsStat(dir)).isDirectory()) return reply.status(404).send('Not found');
   } catch { return reply.status(404).send('Not found'); }

   const name = path.basename(dir);
   return reply.type('application/zip')
      .header('Content-Disposition', attachmentHeader(`${name}.zip`))
      .send(zipStream(dirEntries(dir, name)));
});

// POST /node/files/write  body: { lang, docdir, subdir, file, content }
// Saves a text file. Returns { ok: true } or error.
app.post('/node/files/write', async (req, reply) => {
   const { lang = 'de', docdir = '', subdir = '', file = '', content = '' } = req.body ?? {};
   const acc = await writeAccess(req, lang, docdir, 8);
   if (!acc.ok) return reply.status(403).send('Forbidden');

   const docRoot   = acc.docRoot;
   const targetDir = subdirIn(acc, subdir);
   const filePath  = targetDir && resolveInside(targetDir, sanitizeFilename(file));
   if (!filePath || filePath === targetDir || pageFileDenied(acc, filePath)) return reply.status(403).send('Forbidden');

   try {
      await writeFile(filePath, String(content), 'utf8');
      chownAsync(filePath);
      return reply.send({ ok: true });
   } catch (e) {
      return reply.status(500).send({ error: String(e.message) });
   }
});

// ── NC share files (ct_ncfile equivalent) ────────────────────────────────────
// URL:  /coop/nc/:lang/share/:sharename/...
// File: workbase/{lang}/{sharename}/{filepath}
// Auth: is_docs path nc/{lang}/{sharename}

app.get('/coop/nc/:lang/share/:sharename/*', async (req, reply) => {
   const { lang, sharename } = req.params;
   const filepath = req.params['*'] ?? '';
   const session  = await getSession(req);

   const docPath = `nc/${lang}/${sharename}`;
   const access  = await checkAccess(docPath, session);
   if (access === 'nosession') {
      return reply.redirect(`/coop/public/${lang}/pages/site/login.html?back=${encodeURIComponent(req.url)}`);
   }
   if (access === 'nopermission') {
      return reply.redirect(`/coop/public/${lang}/pages/site/nopermission.html`);
   }

   const shareRoot = docFolder(lang, sharename);
   const filePath  = shareRoot && resolveInside(shareRoot, decodeURIComponent(filepath));
   if (!filePath) return reply.status(403).send('Forbidden');
   try {
      const info = await fsStat(filePath);
      if (!info.isFile()) return reply.status(404).send('Not found');
   } catch { return reply.status(404).send('Not found'); }

   return serveFile(req, reply, filePath);
});

// ── User temp files (ct_tempfile equivalent) ──────────────────────────────────
// URL:  /coop/members/:lang/temp/...
// File: instanceDir/temp/{userid}/{filepath}
// Auth: valid session required (no is_docs entry)

const TEMP_BASE = path.join(config.instanceDir, 'temp');

app.get('/coop/members/:lang/temp/*', async (req, reply) => {
   const { lang } = req.params;
   const filepath  = req.params['*'] ?? '';
   const session   = await getSession(req);

   if (!session?.userid) {
      return reply.redirect(`/coop/public/${lang}/pages/site/login.html?back=${encodeURIComponent(req.url)}`);
   }

   const filePath = resolveInside(path.join(TEMP_BASE, String(session.userid)), decodeURIComponent(filepath));
   if (!filePath) return reply.status(403).send('Forbidden');
   try {
      const info = await fsStat(filePath);
      if (!info.isFile()) return reply.status(404).send('Not found');
   } catch { return reply.status(404).send('Not found'); }

   return serveFile(req, reply, filePath);
});
