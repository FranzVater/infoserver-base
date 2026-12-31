#!/usr/bin/env node
/**
 * Report docs of an instance that cannot appear anywhere: not linked, folder without
 * is_docs row, is_docs row without folder. Read-only; see docs/bereinigung-instanz.md.
 *
 * Run from /home/portal/infoserver-node/ so that config.js finds instance.conf:
 *   node --preserve-symlinks ../infoserver-base/tools/orphan_docs.js [--lang de] [--out <file>] [--json <file>]
 *                                                                   [--exclude-table <name>]...
 *
 * Without --out the report goes to stdout. Docs are folders under <workbase>/<lang>/ and
 * is_docs rows with path works/<lang>/<name>. A doc counts as linked when its name appears
 * as a path segment or quoted value ("NAME", '../NAME/_wiki.html', /NAME/) outside HTML comments.
 * Start points: site, group.*, user.*, and every doc named in code, config or database.
 * Links assembled in the browser by JavaScript are not seen.
 */
import { readdir, readFile, stat, realpath } from 'node:fs/promises';
import path                                       from 'node:path';
import { writeFileSync }                          from 'node:fs';
import { pathToFileURL }                          from 'node:url';

// Load lib/ via the cwd symlink (infoserver-node/lib) so that 'pg' resolves from infoserver-node/node_modules.
const lib = f => import(pathToFileURL(path.join(process.cwd(), 'lib', f)).href);
const { default: pool, query } = await lib('db.js');
const { config }               = await lib('config.js');

const argv   = process.argv.slice(2);
const arg    = (k, d) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : d; };
const lang   = arg('--lang', 'de');
const outTxt = arg('--out', '');
const outJs  = arg('--json', '');
const EXCLUDE_TABLES = new Set(['is_docs', 'is_sessions', 'is_search_index', 'is_journal', 'is_schema_migrations',
   ...argv.flatMap((a, i) => a === '--exclude-table' ? [argv[i + 1]] : [])]);

const CONTENT   = path.join(config.workbase, lang);
const SKIP_DIRS = new Set(['files', 'cloud', 'photos', 'thumbs', 'previews', 'node_modules', '.git']);
const TEXT_EXT  = new Set(['.html', '.htm', '.md', '.txt', '.json', '.js', '.mjs', '.css', '.xml', '.ini', '.sh', '.svg', '']);
const MAX_SIZE  = 3_000_000;
const MAX_HITS  = 15;
// created by the server itself, not reached through links
const SYSTEM    = /^(comlog|comlog_chunk|issue_chunk|thread|nc)\.|\._deleted_\d+$|\.localcopy-/;

const LINK_RE    = /(?<=[/"'(])([A-Za-z0-9_][A-Za-z0-9_.\-]*)(?=\/|["'\s?#)]|$)/gm;
const WORD_RE    = /[A-Za-z0-9_][A-Za-z0-9_.\-]*[A-Za-z0-9_]/g;
const COMMENT_RE = /<!--[\s\S]*?-->/g;
// book structure (_toc.txt): chapter lines "  <docdir>/<file> | <headline>"
const TOC_RE     = /^\s*([A-Za-z0-9_][A-Za-z0-9_.\-]*)\//gm;
const PATTERN_RE = /#\[WikiIndex\b[^\]]*?-pattern\s+"?([^"\s\]]+)/g;
const COOPDOCS_RE = /#\[LinkCoopDocs\b([^\]]*)\]#/g;
const WIKIINDEX_RE = /#\[WikiIndex\b([^\]]*)\]#/g;

const rel = p => p.replace(/^\/home\/portal\//, '');

// ── inventory ────────────────────────────────────────────────────────────────
const dbRows = await query(
   `SELECT substr(path, $2) AS name, doctype, title, publisher, audience, contribute, owner, observer,
           skin, pagetemplate, istemplate
      FROM is_docs WHERE path LIKE $1`, [`works/${lang}/%`, `works/${lang}/`.length + 1]);
const db = new Map(dbRows.map(r => [r.name, r]));

const fs = new Map();          // name -> { symlink, target, dead }
for (const e of await readdir(CONTENT, { withFileTypes: true })) {
   const p = path.join(CONTENT, e.name);
   if (e.isSymbolicLink()) {
      const target = await realpath(p).catch(() => null);
      const isDir  = target && (await stat(target)).isDirectory();
      if (!target || isDir) fs.set(e.name, { symlink: true, target, dead: !target });
   } else if (e.isDirectory()) fs.set(e.name, { symlink: false });
}
const names = new Set([...fs.keys(), ...db.keys()]);

// ── file helpers ─────────────────────────────────────────────────────────────
async function* textFiles(root) {
   let entries;
   try { entries = await readdir(root, { withFileTypes: true }); } catch { return; }
   for (const e of entries.sort((a, b) => a.name.localeCompare(b.name))) {
      const p = path.join(root, e.name);
      let st;
      try { st = await stat(p); } catch { continue; }          // dead symlink
      if (st.isDirectory()) { if (!SKIP_DIRS.has(e.name)) yield* textFiles(p); }
      else if (TEXT_EXT.has(path.extname(e.name).toLowerCase()) && st.size <= MAX_SIZE) yield p;
   }
}
const read = p => readFile(p, 'utf8').catch(() => '');

function linkRefs(text, toc = false) {
   const found = new Set();
   const clean = text.replace(COMMENT_RE, '');
   for (const m of clean.matchAll(LINK_RE)) if (names.has(m[1])) found.add(m[1]);
   if (toc) for (const m of clean.matchAll(TOC_RE)) if (names.has(m[1])) found.add(m[1]);
   return found;
}
function wordRefs(text) {
   const found = new Set();
   for (const m of text.matchAll(WORD_RE)) if (names.has(m[0])) found.add(m[0]);
   return found;
}

// ── links between docs, with places (file:line) ─────────────────────────────
const outEdges = new Map();    // doc -> Set(doc)
const hits     = new Map();    // target -> [file:line  text]
const mentions = new Map();    // target -> Set(doc)  (plain words, not link-shaped)
const patterns = new Map();    // doc -> [LIKE patterns of WikiIndex]
const coopDocs = new Set();    // "<column> <doctype|*>" queried by LinkCoopDocs on group pages
const pubIndex = [];           // WikiIndex -publisher/-doctype calls: { page, publishers, doctypes }
const add = (m, k, v) => { if (!m.has(k)) m.set(k, new Set()); m.get(k).add(v); };

for (const doc of [...fs.keys()].sort()) {
   if (fs.get(doc).dead) continue;
   for await (const p of textFiles(path.join(CONTENT, doc))) {
      const text = await read(p);
      const toc  = path.basename(p) === '_toc.txt';
      for (const t of linkRefs(text, toc)) if (t !== doc) add(outEdges, doc, t);
      for (const t of wordRefs(text)) if (t !== doc) add(mentions, t, doc);
      for (const m of text.matchAll(PATTERN_RE)) (patterns.get(doc) ?? patterns.set(doc, []).get(doc)).push(m[1]);
      if (/^group\.|^template\.group$/.test(doc)) for (const m of text.matchAll(COOPDOCS_RE)) {
         const col = m[1].match(/-select\s+(\w+)/)?.[1] ?? 'publisher';
         const dts = m[1].match(/-doctypes\s+"?([\w,]+)/)?.[1].split(',') ?? ['*'];
         for (const dt of dts) coopDocs.add(`${col} ${dt}`);
      }
      for (const m of text.replace(COMMENT_RE, '').matchAll(WIKIINDEX_RE)) {
         const pub = m[1].match(/-publisher\s+"?([^"\s\]]+)/)?.[1];
         const dt  = m[1].match(/-doctype\s+"?([\w,]+)/)?.[1];
         if (!pub && !dt) continue;
         // $(groups) on a group page is the page's own group
         const own = doc.match(/^group\.(\d+)$/)?.[1];
         const publishers = !pub ? null : /^[\d,]+$/.test(pub) ? pub.split(',') : own ? [own] : [];
         pubIndex.push({ page: doc, publishers, doctypes: dt ? dt.split(',') : null });
      }
      text.replace(COMMENT_RE, s => s.replace(/[^\n]/g, ' ')).split('\n').forEach((line, i) => {
         for (const t of linkRefs(line, toc)) {
            if (t === doc) continue;
            const list = hits.get(t) ?? hits.set(t, []).get(t);
            if (list.length < MAX_HITS) list.push(`${path.relative(CONTENT, p)}:${i + 1}  ${line.trim().slice(0, 140)}`);
         }
      });
   }
}

// ── references from code, config and database ───────────────────────────────
const ext = new Map();          // doc -> Set(source)
const cwd = process.cwd();
for (const root of ['lib', 'processors', 'ct'].map(d => path.join(cwd, d)).concat(path.join(config.instanceDir, 'siteadmin', 'config'))) {
   for await (const p of textFiles(root)) for (const t of wordRefs(await read(p))) add(ext, t, 'Code: ' + rel(p));
}
for (const f of ['server.js']) for (const t of wordRefs(await read(path.join(cwd, f)))) add(ext, t, 'Code: ' + f);

const tables = await query(
   `SELECT table_name FROM information_schema.tables
     WHERE table_schema = current_schema() AND table_type = 'BASE TABLE' ORDER BY 1`);
for (const { table_name: tb } of tables) {
   if (EXCLUDE_TABLES.has(tb)) continue;
   const rows = await query(`SELECT t::text AS r FROM "${tb.replace(/"/g, '""')}" t`);
   for (const { r } of rows) for (const t of linkRefs(r)) add(ext, t, 'DB: ' + tb);
}
for (const r of db.values()) if (r.skin && names.has(r.skin)) add(ext, r.skin, 'DB: is_docs.skin');

// ── automatic listings ───────────────────────────────────────────────────────
// group pages list docs of their groups (LinkCoopDocs with the columns/doctypes used there),
// WikiIndex lists docs by path pattern and/or -publisher/-doctype,
// templates appear in "Neue Seite", MultiShowIndex lists multishow.*
const groupIds = new Set([...names].filter(n => /^group\.\d+$/.test(n)).map(n => n.slice(6)));
const dyn = new Map();
const likeToRe = s => new RegExp('^' + s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/%/g, '.*').replace(/_/g, '.') + '$');
for (const n of names) {
   const r = db.get(n);
   if (r) {
      const gs = ['publisher', 'audience', 'contribute', 'owner', 'observer']
         .filter(c => coopDocs.has(`${c} ${r.doctype}`) || coopDocs.has(`${c} *`))
         .flatMap(c => String(r[c] ?? '').split(/[\s,]+/)).filter(g => groupIds.has(g));
      if (gs.length) add(dyn, n, `Gruppenseite group.${[...new Set(gs)].join(', group.')} (LinkCoopDocs)`);
      if (r.istemplate) add(dyn, n, 'Vorlage im Dialog „Neue Seite“ (istemplate)');
      for (const x of pubIndex) {
         if (x.publishers && !x.publishers.includes(String(r.publisher ?? ''))) continue;
         if (x.doctypes && !x.doctypes.includes(r.doctype)) continue;
         if (!x.publishers && !x.doctypes) continue;
         add(dyn, n, `WikiIndex -publisher/-doctype auf ${x.page}`);
      }
   }
   if (n.startsWith('multishow.') && names.has('multishow')) add(dyn, n, 'MultiShowIndex auf multishow');
}

// ── reachability ─────────────────────────────────────────────────────────────
// WikiIndex hits are automatic listings like the group pages: recorded in dyn, followed only in the second pass.
// A pattern matching a large part of all docs (e.g. "%" on an overview page) would make every doc look
// listed; such catch-all patterns are only reported.
const catchAll = new Map();    // "doc: pattern" -> number of matches
const patternHits = pat => { const re = likeToRe(pat); return [...names].filter(m => re.test(`works/${lang}/${m}`)); };
function walk(start, seen, viaLists) {
   const stack = [...start];
   while (stack.length) {
      const n = stack.pop();
      if (seen.has(n) || !names.has(n)) continue;
      seen.add(n);
      for (const t of outEdges.get(n) ?? []) stack.push(t);
      for (const pat of patterns.get(n) ?? []) {
         const matched = patternHits(pat);
         if (matched.length > names.size / 4) { catchAll.set(`${n}: ${pat}`, matched.length); continue; }
         for (const m of matched) {
            add(dyn, m, `WikiIndex ${pat} auf ${n}`);
            if (viaLists) stack.push(m);
         }
      }
   }
   return seen;
}
const roots      = [...names].filter(n => n === 'site' || /^(group|user)\./.test(n) || ext.has(n));
const reached    = walk(roots, new Set(), false);
const reachedDyn = walk([...dyn.keys()], new Set(reached), true);

const inbound = new Map();
for (const [a, ts] of outEdges) for (const t of ts) add(inbound, t, a);

// ── server-created docs ──────────────────────────────────────────────────────
const chunkIds = new Set((await query('SELECT id FROM is_chunks').catch(() => [])).map(r => r.id));
const chunkRef = new Set((await query('SELECT chunk_id FROM is_chunk_refs').catch(() => [])).map(r => r.chunk_id));
const comlogs  = new Set((await query('SELECT id::text FROM is_comlogs').catch(() => [])).map(r => r.id));
const isEmpty  = async n => (await readdir(path.join(CONTENT, n)).catch(() => ['?'])).length === 0;

const system = [];
for (const n of [...names].filter(n => SYSTEM.test(n)).sort()) {
   const f = fs.has(n), d = db.has(n);
   let note;
   if (n.startsWith('comlog.')) {
      const id = n.slice(7);
      note = (await isEmpty(n) ? 'leer, wird nicht mehr gebraucht (rmdir)' : 'nicht leer – prüfen')
           + (comlogs.has(id) ? '' : '; kein Comlog in is_comlogs');
   } else if (/^(comlog|issue)_chunk\./.test(n)) {
      const id = n.slice(n.indexOf('.') + 1);
      note = !chunkIds.has(id) ? 'FEHLT in is_chunks' : !chunkRef.has(id) ? 'Chunk ohne is_chunk_refs' : 'ok';
   } else if (n.startsWith('thread.')) {
      note = f && d ? 'ok' : f ? 'nur Ordner – Rest?' : 'nur DB-Zeile – Rest?';
   } else if (n.startsWith('nc.')) {
      note = 'Nextcloud-Freigabe: is_shares prüfen';
   } else note = 'beiseitegelegt bzw. Zwischenstand – nicht ohne Rückfrage löschen';
   system.push({ name: n, fs: f, db: d, note });
}

// ── groups ───────────────────────────────────────────────────────────────────
const KNOWN_OK = new Map([['site.mailtemplates', 'Ordner ohne DB-Zeile ist korrekt: Code liest die Mail-Vorlagen direkt']]);
const groups = { 1: [], 2: [], 3: [], 4: [], 5: [] };
const known  = [];
for (const n of [...names].sort()) {
   if (SYSTEM.test(n)) continue;
   const f = fs.has(n) && !fs.get(n).dead, d = db.has(n);
   if (KNOWN_OK.has(n) && f) { known.push({ name: n, note: KNOWN_OK.get(n) }); continue; }
   if (/^user\./.test(n) && f && !d) { known.push({ name: n, note: 'Home-Ordner ohne DB-Zeile: UserPage legt sie beim ersten Aufruf an' }); continue; }
   if (reached.has(n)) { if (!(f && d)) groups[1].push(n); continue; }
   if (f && d) groups[reachedDyn.has(n) ? 3 : 2].push(n);
   else groups[f ? 4 : 5].push(n);
}
const broken = dbRows.filter(r => !r.name || /\//.test(r.name)).map(r => r.name);
const dead   = [...fs].filter(([, v]) => v.dead).map(([k]) => k);

// ── report ───────────────────────────────────────────────────────────────────
async function folderInfo(n) {
   const p = path.join(CONTENT, n);
   let files = 0, size = 0, mtime = 0;
   const count = async dir => {
      for (const e of await readdir(dir, { withFileTypes: true }).catch(() => [])) {
         const q = path.join(dir, e.name);
         const st = await stat(q).catch(() => null);
         if (!st) continue;
         if (st.isDirectory()) await count(q);
         else { files++; size += st.size; mtime = Math.max(mtime, st.mtimeMs); }
      }
   };
   await count(p);
   const l = fs.get(n);
   return `${files} Dateien, ${(size / 1048576).toFixed(1)} MB, zuletzt geändert ${mtime ? new Date(mtime).toISOString().slice(0, 10) : '–'}`
        + (l?.symlink ? `, Symlink → ${rel(l.target ?? '(tot)')}` : '');
}

const TITLES = {
   1: 'Gruppe 1: verlinkt bzw. erreichbar, aber nicht aufrufbar (Ordner oder DB-Zeile fehlt)',
   2: 'Gruppe 2: echte Waisen – Ordner und DB-Zeile, nirgends verlinkt',
   3: 'Gruppe 3: nur über automatische Listen erreichbar (funktioniert)',
   4: 'Gruppe 4: nur Ordner, keine DB-Zeile, nicht verlinkt (nicht anzeigbar)',
   5: 'Gruppe 5: nur DB-Zeile, kein Ordner, nicht verlinkt (Datenbankleiche)',
};
const out = [];
const w = s => out.push(s);
w(`Verwaiste Seiten – ${rel(config.instanceDir)} (${lang}), ${new Date().toISOString().slice(0, 16).replace('T', ' ')}`);
w('');
w(`Docs gesamt ${names.size}  (Ordner ${fs.size}, DB-Zeilen ${db.size})`);
w(`über Links erreichbar ${reached.size}, vom Server angelegt ${system.length}`);
for (const g of [1, 2, 3, 4, 5]) w(`${TITLES[g].split(':')[0]}: ${groups[g].length}`);
if (broken.length) w(`Kaputte is_docs-Pfade: ${broken.map(b => `"works/${lang}/${b}"`).join(', ')}`);
if (dead.length)   w(`Tote Symlinks: ${dead.join(', ')}`);
for (const [k, c] of catchAll) w(`Nicht als Liste gewertet (trifft ${c} Docs): WikiIndex auf ${k}`);
w('');

for (const g of [1, 2, 3, 4, 5]) {
   w('='.repeat(100)); w(TITLES[g]); w('='.repeat(100));
   for (const n of groups[g]) {
      const r = db.get(n), f = fs.has(n) && !fs.get(n).dead;
      w('');
      w(`${n}`);
      w(`   Ordner: ${f ? await folderInfo(n) : 'nein'}`);
      w(`   DB:     ${r ? `ja  doctype=${r.doctype ?? ''}  Titel="${r.title ?? ''}"  publisher=${r.publisher ?? ''}  skin=${r.skin ?? ''}` : 'nein'}`);
      for (const s of dyn.get(n) ?? [])     w(`   Liste:  ${s}`);
      for (const s of ext.get(n) ?? [])     w(`   Verweis: ${s}`);
      const inb = [...(inbound.get(n) ?? [])];
      if (inb.length) w(`   verlinkt von: ${inb.sort().join(', ')}`);
      const men = [...(mentions.get(n) ?? [])].filter(x => !inb.includes(x));
      if (men.length) w(`   nur erwähnt in: ${men.sort().join(', ')}`);
      for (const h of hits.get(n) ?? []) w(`      ${h}`);
   }
   w('');
}
w('='.repeat(100)); w('Vom Server angelegt'); w('='.repeat(100));
for (const s of system) w(`${s.name.padEnd(60)} ${s.fs ? 'Ordner' : '      '} ${s.db ? 'DB' : '  '}  ${s.note}`);
w('');
w('Korrekt ohne DB-Zeile:');
for (const k of known) w(`   ${k.name}: ${k.note}`);
w('');
w('Hinweise: Links, die erst JavaScript im Browser zusammensetzt, werden nicht gefunden. Pfade im Fließtext');
w('zählen als Link. Vor dem Löschen Fundstellen, Ordnerinhalt (du -sh) und Apache-Logs prüfen.');
w(`Nicht durchsucht: Tabellen ${[...EXCLUDE_TABLES].sort().join(', ')}; Ordner ${[...SKIP_DIRS].join(', ')}.`);

const text = out.join('\n') + '\n';
if (outTxt) { writeFileSync(outTxt, text); console.log(`Bericht: ${outTxt}`); } else process.stdout.write(text);
if (outJs) {
   writeFileSync(outJs, JSON.stringify({ groups, system, known, broken, dead }, null, 1));
   console.log(`JSON: ${outJs}`);
}
await pool.end();
