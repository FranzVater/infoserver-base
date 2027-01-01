// Routes: shares (registered on import, see infoserver-node/server.js)
import { createHash, randomBytes } from 'node:crypto';
import { stat as fsStat } from 'node:fs/promises';
import path from 'node:path';
import { checkAccess } from '../lib/session.js';
import { query, queryOne } from '../lib/db.js';
import { config } from '../lib/config.js';
import { esc } from '../lib/formHelper.js';
import CloudDocTree from '../processors/CloudDocTree.js';
import { getSession } from '../lib/http.js';
import { resolveInside, docFolder, hashSharePassword, verifySharePassword, encShare, decShare, shareUrlOf, sharePasswordForm, findShare, shareBits, shareFolder } from '../lib/fileAccess.js';
import { app } from '../lib/app.js';

// ── Page shares ──────────────────────────────────────────────────────────────

// Landing page of a share: the page, or the folder view of a folder share
function shareTarget(share) {
   if (share.subpath) return '/node/share/folder';
   const parts = share.doc_path.split('/'); // ['works','de','docdir']
   return `/coop/${parts[0]}/${parts[1]}/wikipage/${parts[2]}/_wiki.html`;
}

// GET /s/:token  → redirect or show password form
app.get('/s/:token', async (req, reply) => {
   const token = String(req.params.token ?? '');
   if (!/^[A-Za-z0-9_-]{22,43}$/.test(token))
      return reply.status(404).type('text/plain').send('Not found');
   const hash  = createHash('sha256').update(token).digest('hex');
   const share = await queryOne(
      `SELECT doc_path, subpath, password_hash FROM is_page_shares
       WHERE token_hash = $1 AND NOT revoked AND (expires_at IS NULL OR expires_at > now())`,
      [hash]);
   if (!share) {
      return reply.status(410).type('text/html; charset=utf-8').send(
         '<p style="font-family:sans-serif;padding:2em">Dieser Freigabelink ist nicht mehr gültig.</p>');
   }
   if (share.password_hash) {
      return reply.type('text/html; charset=utf-8').send(sharePasswordForm(false));
   }
   const redirectUrl = shareTarget(share);
   const secure = config.thisDomain ? '; Secure' : '';
   reply.header('Set-Cookie', `_ps=${token}; Path=/; HttpOnly; SameSite=Lax${secure}`);
   reply.header('X-Robots-Tag', 'noindex, nofollow');
   return reply.redirect(redirectUrl);
});

// POST /s/:token  → verify password, then set cookie and redirect
app.post('/s/:token', async (req, reply) => {
   const token = String(req.params.token ?? '');
   if (!/^[A-Za-z0-9_-]{22,43}$/.test(token))
      return reply.status(404).type('text/plain').send('Not found');
   const hash  = createHash('sha256').update(token).digest('hex');
   const share = await queryOne(
      `SELECT doc_path, subpath, password_hash FROM is_page_shares
       WHERE token_hash = $1 AND NOT revoked AND (expires_at IS NULL OR expires_at > now())`,
      [hash]);
   if (!share) {
      return reply.status(410).type('text/html; charset=utf-8').send(
         '<p style="font-family:sans-serif;padding:2em">Dieser Freigabelink ist nicht mehr gültig.</p>');
   }
   const pw = String(req.body?.pw ?? '');
   if (share.password_hash && !verifySharePassword(pw, share.password_hash)) {
      return reply.type('text/html; charset=utf-8').send(sharePasswordForm(true));
   }
   const redirectUrl = shareTarget(share);
   const secure = config.thisDomain ? '; Secure' : '';
   reply.header('Set-Cookie', `_ps=${token}; Path=/; HttpOnly; SameSite=Lax${secure}`);
   reply.header('X-Robots-Tag', 'noindex, nofollow');
   return reply.redirect(redirectUrl);
});

// GET /node/share/folder[?path=...]  Folder view of a folder share (_ps cookie):
// only the file tree, with the shared folder as root — never the page around it.
function sharePage(title, body, status = 200) {
   return `<!doctype html><html lang="de"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow">
<title>${esc(title)}</title>
<style>
body { font-family: sans-serif; max-width: 60em; margin: 1.5em auto; padding: 0 1em; color: #222; }
h2 { margin: 0 0 .2em; } .share_info { color: #666; margin: 0 0 1.2em; }
li.folder, li.file { list-style: none; padding-left: 24px; position: relative; }
li.folder::before, li.file::before { content: ""; position: absolute; left: 0; top: 2px; width: 20px; height: 20px;
   background-size: contain; background-repeat: no-repeat; }
li.folder::before { background-image: url("/coop/works/de/wikipage/skin.site/skin/list_folder.svg"); }
li.file::before   { background-image: url("/coop/works/de/wikipage/skin.site/skin/list_file.svg"); }
.clouddoctree ul { padding-left: 1.2em; }
</style></head><body>${body}</body></html>`;
}

app.get('/node/share/folder', async (req, reply) => {
   reply.header('X-Robots-Tag', 'noindex, nofollow');
   const share = await findShare(req);
   const dir   = share?.subpath ? shareFolder(share) : null;
   let isDir = false;
   try { isDir = !!dir && (await fsStat(dir)).isDirectory(); } catch {}
   if (!isDir) {
      const msg = share?.subpath ? 'Der freigegebene Ordner existiert nicht mehr.' : 'Dieser Freigabelink ist nicht mehr gültig.';
      return reply.status(410).type('text/html; charset=utf-8').send(sharePage('Freigabe', `<p>${msg}</p>`));
   }
   const [, lang, docdir] = share.doc_path.split('/');
   const name = share.subpath.split('/').pop();
   const doc  = await queryOne(`SELECT title FROM is_docs WHERE path = $1`, [share.doc_path]).catch(() => null);
   const ctx  = {
      lang, docdir, docfile: '_wiki.html',
      params: { path: String(req.query?.path ?? '') },
      permissions: shareBits(share),
      cloudView: { url: '/node/share/folder', subdir: share.subpath, rootLabel: name },
   };
   const tree = await CloudDocTree(ctx, '');
   const info = `Freigegeben aus „${esc(doc?.title || docdir)}“ · ${share.writable ? 'Lesen und Ändern' : 'Nur lesen'}`;
   return reply.type('text/html; charset=utf-8').send(
      sharePage(name, `<h2>📁 ${esc(name)}</h2><p class="share_info">${info}</p>\n${tree}`));
});

// POST /node/ajax/page-share  body: { docPath, expiresInDays? }
app.post('/node/ajax/page-share', async (req, reply) => {
   const session = await getSession(req);
   if (!session) return reply.send({ Result: 'ERROR', Message: 'Nicht angemeldet' });
   const { docPath = '', expiresInDays = null, writable = false, password = '', subpath = '', label = '' } = req.body ?? {};
   if (!docPath) return reply.send({ Result: 'ERROR', Message: 'docPath fehlt' });
   // A share link opens content without login: privilege may_share plus the page right
   if (!session.privileges?.includes('may_share'))
      return reply.send({ Result: 'ERROR', Message: 'Freigabe-Links darf nur anlegen, wer das Recht may_share hat' });
   const access = await checkAccess(docPath, session);
   if (typeof access !== 'number' || !(access & 2))
      return reply.send({ Result: 'ERROR', Message: 'Keine Berechtigung' });
   // Folder share: subpath relative to the doc folder, must be an existing folder inside it
   let sub = null;
   if (subpath) {
      const [, lang, docdir] = String(docPath).split('/');
      const docRoot = docFolder(lang, docdir);
      const dir     = docRoot && resolveInside(docRoot, String(subpath));
      let isDir = false;
      try { isDir = !!dir && dir !== docRoot && (await fsStat(dir)).isDirectory(); } catch {}
      if (!isDir) return reply.send({ Result: 'ERROR', Message: 'Ordner nicht gefunden' });
      sub = path.relative(docRoot, dir).split(path.sep).join('/');
   }
   const token      = randomBytes(16).toString('base64url');
   const hash       = createHash('sha256').update(token).digest('hex');
   const expiresAt  = expiresInDays ? new Date(Date.now() + Number(expiresInDays) * 86400000) : null;
   const pwHash     = password ? hashSharePassword(String(password)) : null;
   const name       = String(label ?? '').replace(/\s+/g, ' ').trim().slice(0, 200) || null;
   await query(
      `INSERT INTO is_page_shares (doc_path, token_hash, created_by, expires_at, writable, password_hash, subpath, label, token_enc, password_enc)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
      [docPath, hash, session.userid ?? null, expiresAt, !!writable, pwHash, sub, name, encShare(token), password ? encShare(String(password)) : null]);
   return reply.send({ Result: 'OK', Records: { shareUrl: shareUrlOf(token) } });
});

// GET /node/ajax/page-share?docPath=...[&subpath=...]  (subpath: only the shares of that folder)
app.get('/node/ajax/page-share', async (req, reply) => {
   const session = await getSession(req);
   if (!session) return reply.send({ Result: 'ERROR', Message: 'Nicht angemeldet' });
   const docPath = String(req.query?.docPath ?? '');
   if (!docPath) return reply.send({ Result: 'ERROR', Message: 'docPath fehlt' });
   const access = await checkAccess(docPath, session);
   if (typeof access !== 'number' || !(access & 2))
      return reply.send({ Result: 'ERROR', Message: 'Keine Berechtigung' });
   const subpath = req.query?.subpath ? String(req.query.subpath) : null;
   const rows = await query(
      `SELECT id, created_at, expires_at, access_count, writable, subpath, label,
              (password_hash IS NOT NULL) AS has_password, (token_enc IS NOT NULL) AS has_url
       FROM is_page_shares WHERE doc_path = $1 AND NOT revoked AND ($2::text IS NULL OR subpath = $2)
       ORDER BY created_at DESC`,
      [docPath, subpath]);
   return reply.send({ Result: 'OK', Records: rows });
});

// Active share :id if the session may manage it (publisher of its doc) -> row | null
async function managedShare(req, id) {
   const session = await getSession(req);
   if (!session || !/^\d+$/.test(String(id))) return null;
   const share = await queryOne(`SELECT id, doc_path, token_enc, password_enc FROM is_page_shares WHERE id = $1 AND NOT revoked`, [id]);
   if (!share) return null;
   const access = await checkAccess(share.doc_path, session);
   return typeof access === 'number' && (access & 2) ? share : null;
}

// GET /node/ajax/page-share/:id/secret  → { url, password } (null if made before they were stored)
app.get('/node/ajax/page-share/:id/secret', async (req, reply) => {
   const share = await managedShare(req, req.params.id);
   if (!share) return reply.send({ Result: 'ERROR', Message: 'Keine Berechtigung' });
   const token = share.token_enc ? decShare(share.token_enc) : null;
   return reply.send({ Result: 'OK', Records: {
      url:      token ? shareUrlOf(token) : null,
      password: share.password_enc ? decShare(share.password_enc) : null,
   } });
});

// PATCH /node/ajax/page-share/:id  body: { label }
app.patch('/node/ajax/page-share/:id', async (req, reply) => {
   const share = await managedShare(req, req.params.id);
   if (!share) return reply.send({ Result: 'ERROR', Message: 'Keine Berechtigung' });
   const name = String(req.body?.label ?? '').replace(/\s+/g, ' ').trim().slice(0, 200) || null;
   await query(`UPDATE is_page_shares SET label = $2 WHERE id = $1`, [share.id, name]);
   return reply.send({ Result: 'OK' });
});

// DELETE /node/ajax/page-share/:id
app.delete('/node/ajax/page-share/:id', async (req, reply) => {
   const session = await getSession(req);
   if (!session) return reply.send({ Result: 'ERROR', Message: 'Nicht angemeldet' });
   const id = parseInt(req.params.id, 10);
   if (!id || isNaN(id)) return reply.send({ Result: 'ERROR', Message: 'Ungültige ID' });
   const share = await queryOne(`SELECT doc_path FROM is_page_shares WHERE id = $1 AND NOT revoked`, [id]);
   if (!share) return reply.send({ Result: 'ERROR', Message: 'Nicht gefunden' });
   const access = await checkAccess(share.doc_path, session);
   if (typeof access !== 'number' || !(access & 2))
      return reply.send({ Result: 'ERROR', Message: 'Keine Berechtigung' });
   await query(`UPDATE is_page_shares SET revoked = true WHERE id = $1`, [id]);
   return reply.send({ Result: 'OK' });
});
