#!/usr/bin/env node
/**
 * Full-text search crawler: fills is_search_index.
 *
 * Run from /home/portal/infoserver-node/ so that config.js finds instance.conf:
 *   node --preserve-symlinks ../infoserver-base/tools/crawler.js [--full] [--dry-run] [--verbose] [--max <n>]
 *
 *   --full     Re-extract every linked file (pdftotext, OCR, Office) instead of using the text cache.
 *   --dry-run  Crawl and extract, but do not write is_search_index. Prints the dropped URL parameters.
 *   --verbose  Print every URL.
 *   --max <n>  Stop after n pages (default 5000).
 *
 * Pages are crawled like the original Tcl crawler: the server renders them, so processor output
 * and URL parameters such as context= are part of the indexed text. Seeds are the start pages
 * (_wiki.html) of all searchable docs; from there the crawler follows links inside /coop/works/
 * and /coop/public/. Only the parameters in KEEP_PARAMS survive, everything else (action=, id=,
 * editor=, backto= …) is cut off, because some processors change data on a GET with action=.
 *
 * Every page is rendered as the crawler account (is_users.nickname = 'crawler', no login) with a
 * session that holds exactly the groups of the doc's readers (audience, else owner) and no
 * privileges. The index therefore only contains what those readers see, and SearchResults shows
 * a hit only to users who may read the doc. Public docs (audience 1) are rendered without session.
 *
 * Linked files are read from disk: PDF (pdftotext, OCR with tesseract when there is no text layer),
 * OpenDocument and Office Open XML (XML from the zip), txt/md/csv. Extracted text is cached in
 * <instance>/tmp/searchcache/ by path, size and mtime, so OCR runs once per file.
 *
 * Minutes and comlogs are rendered in the browser and issues have per-item rights; these three are
 * indexed from the database as before, including the text of their chunk attachments.
 * Belege come from bb_documents with the rights of the Belegliste (doc with #[BelegListeZentral]#).
 */
import { readFile, writeFile, readdir, stat, mkdir, mkdtemp, rm } from 'node:fs/promises';
import path                         from 'node:path';
import { createHash, randomBytes }  from 'node:crypto';
import { execFile }                 from 'node:child_process';
import { promisify }                from 'node:util';
import { pathToFileURL }            from 'node:url';

// Load lib/ via the cwd symlink (infoserver-node/lib) so that 'pg' resolves from infoserver-node/node_modules.
const lib = f => import(pathToFileURL(path.join(process.cwd(), 'lib', f)).href);
const { default: pool, query } = await lib('db.js');
const { config }               = await lib('config.js');

const execFileP = promisify(execFile);
const argv      = process.argv.slice(2);
const fullMode  = argv.includes('--full');
const dryRun    = argv.includes('--dry-run');
const verbose   = argv.includes('--verbose');
const maxPages  = parseInt(argv[argv.indexOf('--max') + 1] ?? '', 10) || 5000;

const SERVER     = 'http://127.0.0.1:3001';
const URL_BASE   = `/${config.urlBase}`;
const CACHE_DIR  = path.join(config.instanceDir, 'tmp', 'searchcache');

// URL parameters that select content and are safe to request. path= is the folder of a cloud doc.
const KEEP_PARAMS  = new Set(['context', 'chapter', 'page', 'filter', 'doctype', 'path']);
// Kept only on the group's own page (group.<id>/…?groups=<id>): elsewhere, e.g. portal.todolist,
// groups= selects what is shown and would pull other groups' content into the index.
const GROUP_PARAMS = new Set(['groups', 'name', 'nickname']);

// Never rendered, whatever is_search_exclude_patterns says: admin and personal pages
// (some processors create data when rendered) and the DB-indexed item views.
const SAFETY_EXCLUDES = [
   `*/wikipage/portal.user/*`, `*/wikipage/site/mydata.html*`,
   `*/sessioncontrol.html*`, `*/wikipage/portal.issues/view.html*`, `*/wikipage/portal.minutes/*`,
   `*/print.html*`, `*/wikipage/skin.*`,
];

const PDF_OCR_MIN   = 1000;    // fewer characters from pdftotext → OCR (as in the Tcl crawler)
const OCR_MAX_PAGES = 30;
const OFFICE_EXT    = new Set(['.odt', '.ods', '.odp', '.odg', '.docx', '.xlsx', '.pptx']);
const TEXT_EXT      = new Set(['.txt', '.md', '.csv']);
const FILE_EXT      = new Set(['.pdf', ...OFFICE_EXT, ...TEXT_EXT]);

const log = (...a) => console.log('[crawler]', ...a);
const vlog = (...a) => { if (verbose) console.log('  ', ...a); };

// ── HTML helpers ──────────────────────────────────────────────────────────────

const ENTITIES = {
   nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", auml: 'ä', ouml: 'ö', uuml: 'ü',
   Auml: 'Ä', Ouml: 'Ö', Uuml: 'Ü', szlig: 'ß', euro: '€', ndash: '–', mdash: '—', hellip: '…',
   bdquo: '„', ldquo: '“', rdquo: '”', laquo: '«', raquo: '»', middot: '·', copy: '©', shy: '',
};

function decodeEntities(s) {
   return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
      if (e[0] === '#') {
         const n = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
         try { return String.fromCodePoint(n); } catch { return ' '; }
      }
      return ENTITIES[e] ?? ENTITIES[e.toLowerCase()] ?? m;
   });
}

const OPEN_TAG_RE = /<([a-zA-Z][\w-]*)\b([^>]*)>/g;
const classesOf   = attrs => (attrs.match(/\bclass\s*=\s*["']([^"']*)["']/i)?.[1] ?? '').split(/\s+/);

// End offset (after the closing tag) of the element whose opening tag starts at `start`.
function elementEnd(html, start, tag) {
   const re = new RegExp(`<(/?)${tag}\\b[^>]*>`, 'gi');
   re.lastIndex = start;
   let depth = 0, m;
   while ((m = re.exec(html))) {
      if (m[1]) { if (--depth <= 0) return re.lastIndex; }
      else if (!m[0].endsWith('/>')) depth++;
   }
   return html.length;
}

// Remove every element whose opening tag matches test(tag, classes).
function removeElements(html, test) {
   OPEN_TAG_RE.lastIndex = 0;
   let m;
   while ((m = OPEN_TAG_RE.exec(html))) {
      if (test(m[1].toLowerCase(), classesOf(m[2]))) {
         html = html.slice(0, m.index) + ' ' + html.slice(elementEnd(html, m.index, m[1]));
         OPEN_TAG_RE.lastIndex = m.index;
      }
   }
   return html;
}

// Inner HTML of the first (outermost) element with class "content", else the body.
function contentOf(html) {
   OPEN_TAG_RE.lastIndex = 0;
   let m;
   while ((m = OPEN_TAG_RE.exec(html))) {
      if (classesOf(m[2]).includes('content')) return html.slice(m.index, elementEnd(html, m.index, m[1]));
   }
   return html.match(/<body\b[^>]*>([\s\S]*)<\/body>/i)?.[1] ?? html;
}

const DROP_TAGS    = new Set(['script', 'style', 'noscript', 'template', 'svg', 'select', 'nav', 'button']);
const DROP_CLASSES = ['sidekicks', 'pagemenu-container', 'user-widget'];

function htmlToText(html) {
   html = html.replace(/<!--[\s\S]*?-->/g, ' ');
   html = removeElements(html, (tag, cls) => DROP_TAGS.has(tag) || cls.some(c => DROP_CLASSES.includes(c)));
   return decodeEntities(html.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
}

function pageMeta(html) {
   const head  = html.match(/<head\b[^>]*>([\s\S]*?)<\/head>/i)?.[1] ?? '';
   const meta  = name => decodeEntities(head.match(new RegExp(`<meta[^>]*name=["']${name}["'][^>]*content=["']([^"']*)["']`, 'i'))?.[1] ?? '');
   const title = decodeEntities(head.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? '').replace(/\s+/g, ' ').trim();
   return { title, keywords: meta('keywords'), noindex: /noindex/i.test(meta('robots')) };
}

function headingOf(content) {
   const m = content.match(/<h[1-3][^>]*>([\s\S]*?)<\/h[1-3]>/i);
   return m ? htmlToText(m[1]).slice(0, 200) : '';
}

const HREF_RE = /<(?:a|area)\b[^>]*?\bhref\s*=\s*(?:"([^"]*)"|'([^']*)')|<iframe\b[^>]*?\bsrc\s*=\s*(?:"([^"]*)"|'([^']*)')/gi;

function linksOf(html) {
   const out = [];
   for (const m of html.matchAll(HREF_RE)) out.push(decodeEntities(m[1] ?? m[2] ?? m[3] ?? m[4] ?? ''));
   return out;
}

// ── URLs ──────────────────────────────────────────────────────────────────────

const droppedParams = new Map();   // param → { n, example } (reported with --dry-run)

// Canonical crawl URL for href relative to base, or null if it is not ours.
function normalizeUrl(href, base) {
   if (!href || /^(javascript|mailto|tel|data):/i.test(href) || href.startsWith('#')) return null;
   let u;
   try { u = new URL(href, SERVER + base); } catch { return null; }
   if (u.origin !== SERVER && !(config.thisDomain && u.hostname === config.thisDomain)) return null;
   if (!u.pathname.startsWith(`${URL_BASE}/works/`) && !u.pathname.startsWith(`${URL_BASE}/public/`)) return null;
   const ownGroup = u.pathname.match(/\/wikipage\/group\.(\d+)\//)?.[1];
   const keepGroup = ownGroup && u.searchParams.get('groups') === ownGroup;
   const kept = [...u.searchParams].filter(([k]) => {
      if (KEEP_PARAMS.has(k) || (keepGroup && GROUP_PARAMS.has(k))) return true;
      const d = droppedParams.get(k) ?? { n: 0, example: u.pathname + u.search };
      d.n++;
      droppedParams.set(k, d);
      return false;
   }).sort(([a], [b]) => a.localeCompare(b));
   const qs = new URLSearchParams(kept).toString();
   return u.pathname + (qs ? `?${qs}` : '');
}

// { kind: 'page'|'file', lang, docPath, docdir, rest } or null
function parseUrl(url) {
   const p = decodeURIComponent(url.split('?')[0]);
   let m = p.match(new RegExp(`^${URL_BASE}/works/([a-z]{2})/wikipage/([^/]+)/(.+)$`));
   if (m) {
      const [, lang, docdir, rest] = m;
      const html = !rest.includes('/') && /\.html?$/i.test(rest);
      return { kind: html ? 'page' : 'file', lang, docdir, rest, docPath: `works/${lang}/${docdir}` };
   }
   m = p.match(new RegExp(`^${URL_BASE}/public/([a-z]{2})/pages/([^/]+)/([^/]+\\.html?)$`, 'i'));
   if (m) return { kind: 'page', lang: m[1], docdir: m[2], rest: m[3], docPath: `public/${m[1]}/${m[2]}`, isPublic: true };
   return null;
}

function globToRegex(glob) {
   return new RegExp('^' + glob.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.') + '$', 'i');
}

// ── Sessions ──────────────────────────────────────────────────────────────────

let crawlerPid  = null;
const sessions  = new Map();   // group list → sid

// Session for a doc row (null → render without session, for public docs).
async function sessionFor(doc) {
   const reader = String(doc.audience ?? '') && String(doc.audience) !== '0' ? String(doc.audience) : String(doc.owner ?? '');
   if (reader === '1') return null;
   const groups = new Set(['1', '3', String(crawlerPid)]);
   if (reader !== '3') groups.add('2');
   if (reader && !['1', '2', '3'].includes(reader)) {
      groups.add(reader);
      const pg = await query('SELECT pgid FROM is_pgmembers WHERE ugid = $1', [reader]).catch(() => []);
      for (const r of pg) groups.add(String(r.pgid));
   }
   const key = [...groups].sort().join(' ');
   if (sessions.has(key)) return sessions.get(key);
   const sid = randomBytes(24).toString('hex');
   await query(`
      INSERT INTO is_sessions (sid, userid, lang, fullname, nickname, email1, groups, privileges, expires_at)
      VALUES ($1, $2, 'de', 'Crawler', 'crawler', '', $3, '', $4)`,
      [sid, crawlerPid, key, Math.floor(Date.now() / 1000) + 3 * 3600]);
   sessions.set(key, sid);
   return sid;
}

const dropSessions = () => query('DELETE FROM is_sessions WHERE userid = $1', [crawlerPid]);

// ── File text extraction (cached) ────────────────────────────────────────────

const stats = { pages: 0, files: 0, ocr: 0, cached: 0, skipped: 0, errors: 0, noText: 0 };

const run = (cmd, args, opts = {}) =>
   execFileP(cmd, args, { maxBuffer: 32 * 1024 * 1024, timeout: 180_000, ...opts }).then(r => r.stdout);

function xmlToText(xml) {
   return decodeEntities(xml
      .replace(/<(text:tab|text:line-break|w:tab|w:br)\b[^>]*\/>/g, ' ')
      .replace(/<\/(text:p|text:h|w:p|a:p|table:table-cell|si)>/g, '\n')
      .replace(/<[^>]+>/g, ' '))
      .replace(/[ \t]+/g, ' ').replace(/\s*\n\s*/g, '\n').trim();
}

async function officeText(file, ext) {
   const entries = {
      '.docx': ['word/document.xml'],
      '.xlsx': ['xl/sharedStrings.xml'],
      '.pptx': ['ppt/slides/slide*.xml'],
   }[ext] ?? ['content.xml'];
   try { return xmlToText(await run('unzip', ['-p', file, ...entries])); }
   catch { return ''; }
}

async function ocrPages(file) {
   // Belege already have page images next to the PDF (page-1.png …)
   const dir    = path.dirname(file);
   const images = (await readdir(dir).catch(() => []))
      .filter(f => /^page-\d+\.png$/.test(f))
      .sort((a, b) => parseInt(a.slice(5), 10) - parseInt(b.slice(5), 10))
      .map(f => path.join(dir, f));
   let tmp = null;
   if (!images.length || path.basename(file) !== 'document.pdf') {
      images.length = 0;
      tmp = await mkdtemp(path.join(CACHE_DIR, 'ocr-'));
      await run('pdftoppm', ['-q', '-r', '300', '-gray', '-png', '-l', String(OCR_MAX_PAGES), file, path.join(tmp, 'p')]);
      images.push(...(await readdir(tmp)).filter(f => f.endsWith('.png')).sort().map(f => path.join(tmp, f)));
   }
   let text = '';
   try {
      for (const img of images.slice(0, OCR_MAX_PAGES))
         text += await run('tesseract', [img, '-', '-l', 'deu'], { env: { ...process.env, OMP_THREAD_LIMIT: '1' } }) + '\n';
   } finally {
      if (tmp) await rm(tmp, { recursive: true, force: true });
   }
   stats.ocr++;
   return text;
}

async function pdfText(file) {
   let text = '';
   try { text = await run('pdftotext', ['-q', '-nopgbrk', '-enc', 'UTF-8', file, '-']); } catch { /* no text layer */ }
   if (text.replace(/\s+/g, '').length < PDF_OCR_MIN) {
      try { text += '\n' + await ocrPages(file); }
      catch (e) { stats.errors++; log(`OCR failed: ${file}: ${e.message}`); }
   }
   return text;
}

async function fileText(file) {
   const info = await stat(file);
   const ext  = path.extname(file).toLowerCase();
   const key  = createHash('sha1').update(`${file}|${info.size}|${info.mtimeMs}`).digest('hex');
   const hit  = path.join(CACHE_DIR, `${key}.txt`);
   if (!fullMode) {
      try { const t = await readFile(hit, 'utf8'); stats.cached++; return t; } catch { /* not cached */ }
   }
   let text = '';
   if (ext === '.pdf')             text = await pdfText(file);
   else if (OFFICE_EXT.has(ext))   text = await officeText(file, ext);
   else if (TEXT_EXT.has(ext))     text = await readFile(file, 'utf8');
   text = text.replace(/[ \t]+/g, ' ').replace(/\s*\n\s*/g, '\n').trim();
   await writeFile(hit, text, 'utf8');
   return text;
}

// ── Index ─────────────────────────────────────────────────────────────────────

const seen = new Set();   // urls written in this run
let complete = true;      // false when --max stopped the crawl: then nothing is removed

async function upsert(url, docPath, title, keywords, body, fileType) {
   seen.add(url);
   if (dryRun) return;
   await query(`
      INSERT INTO is_search_index (url, doc_path, title, keywords, body, file_type, indexed_at)
      VALUES ($1, $2, $3, $4, $5, $6, now())
      ON CONFLICT (url) DO UPDATE SET
         doc_path = EXCLUDED.doc_path, title = EXCLUDED.title, keywords = EXCLUDED.keywords,
         body = EXCLUDED.body, file_type = EXCLUDED.file_type, indexed_at = EXCLUDED.indexed_at
      WHERE (is_search_index.doc_path, is_search_index.title, is_search_index.keywords,
             is_search_index.body, is_search_index.file_type)
            IS DISTINCT FROM
            (EXCLUDED.doc_path, EXCLUDED.title, EXCLUDED.keywords, EXCLUDED.body, EXCLUDED.file_type)
   `, [url, docPath, title.replace(/\s+/g, ' ').trim().slice(0, 300), keywords, body, fileType]);
}

// ── Crawl ─────────────────────────────────────────────────────────────────────

async function crawl(docs, excludes, bbMap) {
   const queue  = [];
   const queued = new Set();
   const push   = url => { if (url && !queued.has(url)) { queued.add(url); queue.push(url); } };
   const searchable = d => d && d.searchable !== false;

   for (const [p, d] of docs) {
      if (!p.startsWith('works/') || !searchable(d)) continue;
      const [, lang, docdir] = p.split('/');
      try {
         await stat(path.join(config.workbase, lang, docdir, '_wiki.html'));
         push(`${URL_BASE}/works/${lang}/wikipage/${docdir}/_wiki.html`);
      } catch { /* doc without start page */ }
   }

   while (queue.length) {
      const url = queue.shift();
      if (excludes.some(re => re.test(url))) { vlog('exclude', url); stats.skipped++; continue; }
      const info = parseUrl(url);
      const doc  = info && (docs.get(info.docPath) ?? (info.isPublic ? { audience: 1 } : null));
      if (!info || !searchable(doc)) { vlog('skip', url); stats.skipped++; continue; }

      if (info.kind === 'file') {
         await indexFile(url, info, doc, bbMap);
         continue;
      }
      if (stats.pages >= maxPages) { log(`--max ${maxPages} reached`); complete = false; break; }

      let res;
      try {
         const sid = info.isPublic ? null : await sessionFor(doc);
         res = await fetch(SERVER + url, {
            redirect: 'manual',
            headers:  sid ? { Cookie: `sid=${sid}` } : {},
            signal:   AbortSignal.timeout(60_000),
         });
      } catch (e) { stats.errors++; log(`fetch failed: ${url}: ${e.message}`); continue; }
      if (res.status !== 200 || !(res.headers.get('content-type') ?? '').includes('text/html')) {
         vlog(`HTTP ${res.status}`, url); stats.skipped++; continue;
      }
      const html = await res.text();
      stats.pages++;
      vlog('page', url);

      for (const href of linksOf(html)) push(normalizeUrl(href, url));

      const meta    = pageMeta(html);
      if (meta.noindex) continue;
      const content = contentOf(html);
      const body    = htmlToText(content);
      if (!body) { stats.noText++; continue; }
      const title   = headingOf(content) || meta.title || doc.title || info.docdir;
      const kw      = [doc.keywords, meta.keywords].filter(Boolean).join(', ');
      await upsert(url, info.docPath, title, kw, body, 'html');
   }
}

async function indexFile(url, info, doc, bbMap) {
   const ext = path.extname(info.rest).toLowerCase();
   if (!FILE_EXT.has(ext) || path.basename(info.rest).startsWith('_')) { stats.skipped++; return; }
   const root = path.join(config.workbase, info.lang, info.docdir);
   const file = path.resolve(root, info.rest);
   if (!file.startsWith(root + path.sep)) { stats.skipped++; return; }
   let text;
   try { text = await fileText(file); }
   catch (e) { stats.errors++; log(`file failed: ${url}: ${e.message}`); return; }
   stats.files++;
   vlog('file', url, `${text.length} chars`);
   if (!text) { stats.noText++; return; }
   // Belege: files/<yyyy-mm>/<uuid>/document.pdf → subject from bb_documents
   const name  = path.basename(info.rest);
   const title = bbMap.get(path.basename(path.dirname(file))) ?? name;
   await upsert(url, info.docPath, title, doc.keywords ?? '', text, ext.slice(1));
}

// ── DB entities: issues, minutes, comlogs ────────────────────────────────────

const stripHtml = s => htmlToText(String(s ?? ''));

async function chunkFilesText(dir) {
   const files = await readdir(dir).catch(() => []);
   const parts = [];
   for (const f of files) {
      if (!FILE_EXT.has(path.extname(f).toLowerCase())) continue;
      try { parts.push(await fileText(path.join(dir, f))); stats.files++; }
      catch (e) { stats.errors++; log(`attachment failed: ${dir}/${f}: ${e.message}`); }
   }
   return parts.join('\n');
}

const ENTITY_TYPES = [
   { type: 'issues', fileType: 'issue', chunkDir: 'issue_chunk', fallback: '(Issue)',
     url: id => `${URL_BASE}/works/de/wikipage/portal.issues/view.html?id=${encodeURIComponent(id)}`,
     sql: `SELECT i.id, i.title, concat_ws(' ', i.intro, i.footer_text) AS text FROM is_issues i` },
   { type: 'minutes', fileType: 'minute', chunkDir: 'minutes_chunk', fallback: '(Protokoll)',
     url: id => `${URL_BASE}/works/de/wikipage/portal.minutes/view.html?id=${encodeURIComponent(id)}`,
     sql: `SELECT m.id, m.title, concat_ws(' ', m.intro, m.footer_text) AS text FROM is_minutes m` },
   { type: 'comlogs', fileType: 'comlog', chunkDir: 'comlog_chunk', fallback: 'Comlog',
     url: id => `${URL_BASE}/works/de/wikipage/portal.admin.comlogs/_wiki.html?id=${encodeURIComponent(id)}`,
     sql: `SELECT cl.id, 'Comlog: ' || CASE cl.subject_type
              WHEN 'person'    THEN (SELECT displayname FROM is_persons    WHERE pid  = cl.subject_id)
              WHEN 'ou'        THEN (SELECT name        FROM is_ou         WHERE ouid = cl.subject_id)
              WHEN 'usergroup' THEN (SELECT nickname    FROM is_usergroups WHERE ugid = cl.subject_id)
              WHEN 'peergroup' THEN (SELECT nickname    FROM is_peergroups WHERE pgid = cl.subject_id)
           END AS title, '' AS text FROM is_comlogs cl` },
];

async function indexDbEntities(docs) {
   let total = 0;
   for (const t of ENTITY_TYPES) {
      const rows   = await query(t.sql);
      const chunks = await query(`
         SELECT cr.container_id, c.id, c.title, c.text
           FROM is_chunk_refs cr JOIN is_chunks c ON c.id = cr.chunk_id
          WHERE cr.container_type = $1`, [t.type]);
      const byItem = new Map();
      for (const c of chunks) {
         if (!byItem.has(c.container_id)) byItem.set(c.container_id, []);
         byItem.get(c.container_id).push(c);
      }
      for (const r of rows) {
         const docPath = `${t.type}/${r.id}`;
         const doc     = docs.get(docPath);
         if (!doc || doc.searchable === false) continue;
         const parts = [stripHtml(r.text)];
         for (const c of byItem.get(r.id) ?? []) {
            parts.push(c.title ?? '', stripHtml(c.text));
            parts.push(await chunkFilesText(path.join(config.workbase, 'de', `${t.chunkDir}.${c.id}`)));
         }
         const body = parts.filter(Boolean).join(' ').trim();
         if (!body) continue;
         await upsert(t.url(r.id), docPath, r.title || t.fallback, '', body, t.fileType);
         vlog(t.fileType, t.url(r.id));
         total++;
      }
   }
   return total;
}

// ── Belege (bb_documents) ────────────────────────────────────────────────────
// The beleg folders are not searchable as docs; a beleg is found by everyone who may read the
// Belegliste, i.e. the doc whose start page holds #[BelegListeZentral]#. Indexed: subject,
// remarks, supplier, date, amount and the text of document.pdf (OCR for scans).

async function belegListDoc(docs) {
   const found = [];
   for (const [p, d] of docs) {
      if (!p.startsWith('works/') || d.searchable === false) continue;
      const [, lang, docdir] = p.split('/');
      const src = await readFile(path.join(config.workbase, lang, docdir, '_wiki.html'), 'utf8').catch(() => '');
      if (src.includes('#[BelegListeZentral')) found.push(p);
   }
   found.sort();
   if (found.length > 1) log(`several Beleglisten (${found.join(', ')}), belege use ${found[0]}`);
   return found[0] ?? null;
}

async function indexBelege(docs) {
   const listDoc = await belegListDoc(docs);
   if (!listDoc) return 0;
   const rows = await query(`
      SELECT b.uuid, b.kind, b.date, b.subject, b.subject_cmt, b.cmt, b.documentname, b.filename,
             b.amount, b.documentpath, b.subdir, o.name AS supplier
        FROM bb_documents b LEFT JOIN is_ou o ON o.ouid = b.ouid
       WHERE b.uuid IS NOT NULL AND b.documentpath IS NOT NULL`).catch(() => []);
   let total = 0;
   for (const r of rows) {
      const rel  = path.join(r.documentpath, r.subdir ?? '', r.uuid, 'document.pdf');
      const file = path.join(config.workbase, 'de', rel);
      let text = '';
      try { text = await fileText(file); stats.files++; }
      catch { /* beleg without PDF: index the record */ }
      const date   = r.date ? new Date(r.date) : null;
      const day    = date ? date.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' }) : '';
      const amount = r.amount != null ? Number(r.amount).toLocaleString('de-DE', { minimumFractionDigits: 2 }) + ' €' : '';
      const head   = [r.subject, r.subject_cmt, r.cmt, r.supplier, r.documentname, r.filename, day, amount]
         .filter(Boolean).join(' · ');
      const title  = [r.kind === 'rechnung' ? 'Beleg' : (r.kind || 'Beleg'), day, r.supplier, r.subject]
         .filter(Boolean).join(' – ');
      const url    = `${URL_BASE}/works/de/wikipage/${rel.split(path.sep).map(encodeURIComponent).join('/')}`;
      await upsert(url, listDoc, title, '', `${head}\n${text}`.trim(), 'beleg');
      vlog('beleg', url);
      total++;
   }
   return total;
}

// ── Main ──────────────────────────────────────────────────────────────────────

async function main() {
   const t0 = Date.now();
   log(`start${fullMode ? ' (full)' : ''}${dryRun ? ' (dry run)' : ''}`);

   const user = (await query(`SELECT pid FROM is_users WHERE nickname = 'crawler'`))[0];
   if (!user) throw new Error(`crawler account missing — run ../infoserver-base/schema/migrate.sh in the instance`);
   crawlerPid = String(user.pid);
   await mkdir(CACHE_DIR, { recursive: true });
   await dropSessions();   // leftovers of an aborted run

   const docRows = await query(`
      SELECT path, audience, owner, searchable, coalesce(title, '') AS title, coalesce(keywords, '') AS keywords
        FROM is_docs WHERE path IS NOT NULL`);
   const docs = new Map(docRows.map(r => [r.path, r]));

   const dbPatterns = (await query('SELECT pattern FROM is_search_exclude_patterns').catch(() => []))
      .map(r => r.pattern).filter(Boolean);
   // admin pages are forms and lists; their books (portal.admin.*.book) are documentation
   const excludes = [/\/wikipage\/portal\.admin\.(?![^/]*\.book\/)/, ...[...SAFETY_EXCLUDES, ...dbPatterns].map(globToRegex)];

   const bbRows = await query('SELECT uuid, subject FROM bb_documents WHERE uuid IS NOT NULL').catch(() => []);
   const bbMap  = new Map(bbRows.map(r => [String(r.uuid), r.subject]));

   try {
      await crawl(docs, excludes, bbMap);
   } finally {
      await dropSessions();
   }
   const dbTotal = await indexDbEntities(docs) + await indexBelege(docs);

   let removed = 0;
   if (!dryRun && complete && seen.size) {
      const res = await query('DELETE FROM is_search_index WHERE NOT (url = ANY($1::text[])) RETURNING url', [[...seen]]);
      removed = res.length;
   }

   log(`pages ${stats.pages}, files ${stats.files} (OCR ${stats.ocr}, cached ${stats.cached}), DB items ${dbTotal}, `
     + `without text ${stats.noText}, skipped ${stats.skipped}, errors ${stats.errors}, `
     + `index entries ${seen.size}, removed ${removed}, ${((Date.now() - t0) / 1000).toFixed(1)} s`);
   if (dryRun && droppedParams.size) {
      log('dropped URL parameters (count, example):');
      for (const [k, d] of [...droppedParams].sort((a, b) => b[1].n - a[1].n))
         console.log(`   ${k} (${d.n})  ${d.example.slice(0, 160)}`);
   }
}

try {
   await main();
} catch (e) {
   console.error('[crawler] fatal:', e.message);
   process.exitCode = 1;
} finally {
   await pool.end();
}
