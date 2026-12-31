// Page and folder shares, access to a doc's files (/node/files/*, wiki file route)
import { createHash, randomBytes, scryptSync, timingSafeEqual, createCipheriv, createDecipheriv } from 'node:crypto';
import path from 'node:path';
import { checkAccess } from './session.js';
import { query, queryOne } from './db.js';
import { config } from './config.js';
import { ensureLocalDoc } from './localDoc.js';
import { getSession } from './http.js';

// Resolve parts below baseDir; null if the result escapes baseDir (e.g. via
// '..' in subdir). A prefix check against config.workbase alone is not enough:
// access is checked per doc, so the path must stay inside that doc's folder.
export function resolveInside(baseDir, ...parts) {
   const base = path.resolve(baseDir);
   const p    = path.resolve(base, ...parts);
   return (p === base || p.startsWith(base + path.sep)) ? p : null;
}

// Folder of a doc (workbase/lang/docdir); null for empty or nested docdir.
export function docFolder(lang, docdir) {
   if (!/^[a-z]{2}$/.test(lang)) return null;
   if (!docdir || /[/\\]/.test(docdir) || docdir === '.' || docdir === '..') return null;
   return resolveInside(path.join(config.workbase, lang), docdir);
}

// subdir (relative to the doc) resolved, if it lies inside the accessible root
export function subdirIn(acc, subdir) {
   const dir = resolveInside(acc.docRoot, subdir);
   return inRoot(acc, dir) ? dir : null;
}

export function sanitizeFilename(name) {
   return (name ?? '').replace(/[/\\:*?"<>|]/g, '_').replace(/^\.+/, '').trim().slice(0, 255);
}


export function hashSharePassword(pw) {
   const salt = randomBytes(16).toString('hex');
   const hash = scryptSync(pw, salt, 32).toString('hex');
   return `${salt}:${hash}`;
}

export function verifySharePassword(pw, stored) {
   try {
      const [salt, hash] = stored.split(':');
      const attempt = scryptSync(pw, salt, 32);
      return timingSafeEqual(Buffer.from(hash, 'hex'), attempt);
   } catch { return false; }
}

// Token and password of a share are also kept encrypted, so publishers can look
// them up again (AES-256-GCM, key derived from the server secret like imgSignKey).
export const shareKey = createHash('sha256').update(config.serverSecret + '|pageshare').digest();

export function encShare(text) {
   if (!text) return null;
   const iv  = randomBytes(12);
   const c   = createCipheriv('aes-256-gcm', shareKey, iv);
   const enc = Buffer.concat([c.update(String(text), 'utf8'), c.final()]);
   return [iv, c.getAuthTag(), enc].map(b => b.toString('base64url')).join('.');
}

export function decShare(stored) {
   try {
      const [iv, tag, enc] = String(stored).split('.').map(x => Buffer.from(x, 'base64url'));
      const d = createDecipheriv('aes-256-gcm', shareKey, iv);
      d.setAuthTag(tag);
      return Buffer.concat([d.update(enc), d.final()]).toString('utf8');
   } catch { return null; }
}

export const shareUrlOf = token => `https://${config.thisDomain}/s/${token}`;

export function sharePasswordForm(error = false) {
   const errHtml = error
      ? '<p class="error">Falsches Passwort.</p>' : '';
   return `<!DOCTYPE html>
<html lang="de"><head>
<meta charset="utf-8"><title>Freigabelink</title>
<style>body{font-family:sans-serif;display:flex;justify-content:center;align-items:center;min-height:100vh;margin:0;background:#f4f4f4}
.box{background:#fff;padding:2rem 2.5rem;border-radius:8px;box-shadow:0 2px 12px rgba(0,0,0,.15);min-width:280px}
h2{margin-top:0}label{display:block;margin:.5rem 0 .2rem}
input[type=password]{width:100%;box-sizing:border-box;padding:.4rem .6rem;font-size:1rem;border:1px solid #bbb;border-radius:4px}
.btn{margin-top:1rem;width:100%;padding:.5rem;font-size:1rem;background:#3073c3;color:#fff;border:none;border-radius:4px;cursor:pointer}
.error{color:#c00;margin-top:.5rem}</style>
</head><body>
<div class="box">
<h2>🔒 Freigabelink</h2>
${errHtml}
<form method="post">
  <label for="pw">Passwort</label>
  <input id="pw" type="password" name="pw" autofocus required>
  <button type="submit" class="btn">Bestätigen</button>
</form>
</div></body></html>`;
}

export function parsePsCookie(req) {
   const m = (req.headers.cookie ?? '').match(/(?:^|;\s*)_ps=([A-Za-z0-9_-]{22,43})/);
   return m ? m[1] : null;
}

// Valid share of the _ps cookie (optionally only for docPath) -> { id, doc_path, writable, subpath, created_by } | null
export async function findShare(req, docPath = null) {
   const token = parsePsCookie(req);
   if (!token) return null;
   const hash  = createHash('sha256').update(token).digest('hex');
   const share = await queryOne(
      `SELECT id, doc_path, writable, subpath, created_by FROM is_page_shares
       WHERE token_hash = $1 AND NOT revoked AND ($2::text IS NULL OR doc_path = $2)
         AND (expires_at IS NULL OR expires_at > now())`,
      [hash, docPath]);
   if (!share) return null;
   query(`UPDATE is_page_shares SET last_access = now(), access_count = access_count + 1 WHERE id = $1`, [share.id]).catch(() => {});
   return share;
}

// Permission bits of a share: read (1), or read + contribute (4) + upload/file actions (8)
export const shareBits = share => share.writable ? 13 : 1;

// Folder of a folder share, or null if it is missing / outside the doc
export function shareFolder(share) {
   const [, lang, docdir] = share.doc_path.split('/');
   const docRoot = docFolder(lang, docdir);
   const dir = docRoot && share.subpath && resolveInside(docRoot, share.subpath);
   return dir && dir !== docRoot ? dir : null;
}

// Rights on a doc's files for /node/files/* and the file route: the session's
// rights if they include `need`, else those of a page or folder share (_ps cookie).
// -> { ok, docRoot, root } — every path must stay inside root (see inRoot):
// the doc folder, or the shared folder of a folder share.
export async function fileAccess(req, lang, docdir, need) {
   const docRoot = docFolder(lang, docdir);
   if (!docRoot) return { ok: false, denied: 'forbidden' };
   const session = await getSession(req);
   const access  = await checkAccess(`works/${lang}/${docdir}`, session);
   if (typeof access === 'number' && (access & need)) return { ok: true, docRoot, root: docRoot, bits: access };
   const share = await findShare(req, `works/${lang}/${docdir}`);
   if (share && (shareBits(share) & need)) {
      const root = share.subpath ? shareFolder(share) : docRoot;
      if (root) return { ok: true, docRoot, root, share, bits: shareBits(share) };
   }
   return { ok: false, denied: typeof access === 'number' ? 'nopermission' : access };
}

// fileAccess for actions that write into the doc folder: a doc still shared from
// infoserver-base (symlink) is first replaced by a local copy (lib/localDoc.js)
export async function writeAccess(req, lang, docdir, need) {
   const acc = await fileAccess(req, lang, docdir, need);
   if (acc.ok) await ensureLocalDoc(lang, docdir);
   return acc;
}

// Files directly in the doc folder are rendered as pages, processor calls included
// (/coop/works/:lang/wikipage/:docdir/:docfile). Creating or replacing one needs
// write permission (publisher 2 or contribute 4) like the editor; upload (8) is
// enough only for subfolders.
export const pageFileDenied = (acc, p) => !!p && path.dirname(p) === acc.docRoot && !((acc.bits ?? 0) & 6);

export const inRoot = (acc, p) => !!p && (p === acc.root || p.startsWith(acc.root + path.sep));

// Answer to a denied form action: login page without session, else "no permission"
export function denyRedirect(reply, lang, acc) {
   if (acc.denied === 'forbidden') return reply.status(403).send('Forbidden');
   return reply.redirect(acc.denied === 'nosession'
      ? `/coop/public/${lang}/pages/site/login.html`
      : `/coop/public/${lang}/pages/site/nopermission.html`);
}

// After renaming/moving a folder: keep folder shares inside it pointing at it
export async function moveShareSubpaths(lang, docdir, docRoot, fromAbs, toAbs) {
   const from = path.relative(docRoot, fromAbs).split(path.sep).join('/');
   const to   = path.relative(docRoot, toAbs).split(path.sep).join('/');
   if (!from || !to || from.startsWith('..') || to.startsWith('..')) return;
   await query(
      `UPDATE is_page_shares SET subpath = $3 || substr(subpath, length($2) + 1)
       WHERE doc_path = $1 AND (subpath = $2 OR subpath LIKE $4)`,
      [`works/${lang}/${docdir}`, from, to, from.replace(/[\\%_]/g, '\\$&') + '/%']).catch(() => {});
}
