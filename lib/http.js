// Request helpers shared by infoserver-node/server.js and the route files in ../routes/
import { createHash, createHmac } from 'node:crypto';
import { execFile } from 'node:child_process';
import { createReadStream } from 'node:fs';
import { stat as fsStat } from 'node:fs/promises';
import path from 'node:path';
import { readSession, parseSidCookie, checkAccess } from './session.js';
import { config } from './config.js';

export const PORT = 3001;

// Stabiler HMAC-Schlüssel für permanente Bild-URLs (/node/imgserve) und WOPI-Dokument-IDs.
// Aus dem Server-Secret (lib/config.js) — ändert sich nicht bei Server-Neustart.
export const imgSignKey = createHash('sha256').update(config.serverSecret + '|imgserve').digest();

// chown auf einen Zielpfad — Argumente als Array, kein Shell beteiligt (im
// Gegensatz zu exec()+String-Interpolation strukturell nicht injizierbar,
// selbst wenn der Pfad Sonderzeichen aus einem Datei-Upload enthält).
export function chownAsync(target, recursive = false) {
   const args = recursive ? ['-R', 'portal:www-data', target] : ['portal:www-data', target];
   execFile('chown', args, () => {});
}

export function parseQuery(qs) {
   const sp = new URLSearchParams(qs ?? '');
   const params = {};
   for (const key of new Set(sp.keys())) {
      const vals = sp.getAll(key);
      params[key] = vals.length === 1 ? vals[0] : vals;
   }
   return params;
}

export function getSid(req) {
   return parseSidCookie(req.headers.cookie ?? '');
}

export async function getSession(req) {
   return readSession(getSid(req));
}

export function buildCtx(lang, docdir, docfile, qs, body = {}, session = null, sid = null, ip = null) {
   const params = { ...parseQuery(qs), ...body };
   const base   = `/coop/works/${lang}/wikipage/${docdir}/${docfile}`;
   return {
      lang, docdir, docfile,
      suffix:    `/works/${lang}/wikipage/${docdir}/${docfile}`,
      url:       qs ? `${base}?${qs}` : base,
      ip,
      params,
      body,      // POST fields only ({} for GET): state-changing processor actions read from here
      session,
      sid,
      title:     '',
      skin:      'skin.site',
      fragments: {},
   };
}

// ?lang= goes into HTML and redirect URLs: only a two-letter code
export const queryLang = req => /^[a-z]{2}$/.test(String(req.query?.lang ?? '')) ? req.query.lang : 'de';

export const SESSION_KEYS = ['ScreenWidth','ScreenHeight','WindowOuterWidth','WindowOuterHeight','WindowInnerWidth','WindowInnerHeight'];

export async function ajaxGate(req, reply, gatePath) {
   const session = await getSession(req);
   if (!session) {
      reply.send({ Result: 'ERROR', Message: 'Nicht angemeldet' });
      return null;
   }
   const perm = await checkAccess(gatePath, session);
   if (perm === 'nosession' || perm === 'nopermission') {
      reply.send({ Result: 'ERROR', Message: 'Keine Berechtigung' });
      return null;
   }
   return { session, perm: typeof perm === 'number' ? perm : 0 };
}

export const MIME = {
   '.css':   'text/css',
   '.js':    'application/javascript',
   '.mjs':   'application/javascript',
   '.svg':   'image/svg+xml',
   '.png':   'image/png',
   '.jpg':   'image/jpeg',
   '.jpeg':  'image/jpeg',
   '.gif':   'image/gif',
   '.webp':  'image/webp',
   '.ico':   'image/x-icon',
   '.woff':  'font/woff',
   '.woff2': 'font/woff2',
   '.ttf':   'font/ttf',
   '.eot':   'application/vnd.ms-fontobject',
   '.html':  'text/html; charset=utf-8',
   '.htm':   'text/html; charset=utf-8',
   '.txt':   'text/plain; charset=utf-8',
   '.pdf':   'application/pdf',
   '.zip':   'application/zip',
   '.odt':   'application/vnd.oasis.opendocument.text',
   '.ods':   'application/vnd.oasis.opendocument.spreadsheet',
   '.odp':   'application/vnd.oasis.opendocument.presentation',
   '.docx':  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
   '.xlsx':  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
   '.json':  'application/json',
   '.xml':   'application/xml',
   '.mp4':   'video/mp4',
   '.mov':   'video/quicktime',
   '.webm':  'video/webm',
   '.avi':   'video/x-msvideo',
   '.mkv':   'video/x-matroska',
   '.mp3':   'audio/mpeg',
   '.m4a':   'audio/mp4',
   '.ogg':   'audio/ogg',
   '.wav':   'audio/wav',
};

// Serve a file with Range-request support (RFC 7233).
// Sets Accept-Ranges: bytes on every response; returns 206 for partial requests.
// reply headers (e.g. Content-Disposition) set before this call are preserved.
export async function serveFile(req, reply, filePath) {
   const mime = MIME[path.extname(filePath).toLowerCase()] ?? 'application/octet-stream';
   reply.header('Accept-Ranges', 'bytes');
   const rangeHeader = req.headers['range'];
   if (rangeHeader) {
      let size;
      try { size = (await fsStat(filePath)).size; } catch { return reply.status(404).send('Not found'); }
      const m = rangeHeader.match(/^bytes=(\d+)?-(\d+)?$/);
      if (!m || (m[1] === undefined && m[2] === undefined))
         return reply.status(416).header('Content-Range', `bytes */${size}`).send();
      let start, end;
      if (m[1] === undefined) {
         const n = parseInt(m[2], 10);
         start = Math.max(0, size - n);
         end   = size - 1;
      } else {
         start = parseInt(m[1], 10);
         end   = m[2] !== undefined ? Math.min(parseInt(m[2], 10), size - 1) : size - 1;
      }
      if (isNaN(start) || isNaN(end) || start > end || start >= size)
         return reply.status(416).header('Content-Range', `bytes */${size}`).send();
      return reply
         .status(206)
         .header('Content-Range', `bytes ${start}-${end}/${size}`)
         .header('Content-Length', String(end - start + 1))
         .type(mime)
         .send(createReadStream(filePath, { start, end }));
   }
   return reply.type(mime).send(createReadStream(filePath));
}

export function signImgPath(lang, docdir, relpath) {
   return createHmac('sha256', imgSignKey).update(`${lang}:${docdir}:${relpath}`).digest('hex').slice(0, 32);
}

// Stabiler WOPI-Dokument-Bezeichner — gleiche Datei → gleiche ID → Collabora teilt die Editing-Session.
export function signDocId(lang, docdir, subdir, filename) {
   const data = 'docid:' + JSON.stringify([lang, docdir, subdir || '', filename]);
   return createHmac('sha256', imgSignKey).update(data).digest('base64url').slice(0, 32);
}

