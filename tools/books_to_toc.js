#!/usr/bin/env node
/**
 * One-off migration: write the book structure from is_books / is_book_items
 * into <workbase>/<lang>/<slug>/_toc.txt (see lib/bookToc.js).
 *
 * Run from /home/portal/infoserver-node/ so that config.js finds instance.conf:
 *   node --preserve-symlinks ../infoserver-base/tools/books_to_toc.js [--dry-run] [--force] [--lang de]
 *
 * Books without doc directory are only reported. Existing _toc.txt files are kept
 * unless --force is given. The database tables are left untouched (dropped by
 * migration 0005 -- run this tool BEFORE migrate.sh).
 */
import { stat }                               from 'node:fs/promises';
import path                                   from 'node:path';
import { pathToFileURL }                      from 'node:url';

// Load lib/ via the cwd symlink (infoserver-node/lib) so that 'pg' resolves from infoserver-node/node_modules.
const lib = f => import(pathToFileURL(path.join(process.cwd(), 'lib', f)).href);
const { default: pool, query }                = await lib('db.js');
const { config }                              = await lib('config.js');
const { readToc, writeToc, normalizeDocdir }  = await lib('bookToc.js');

const dry   = process.argv.includes('--dry-run');
const force = process.argv.includes('--force');
const li    = process.argv.indexOf('--lang');
const lang  = li > 0 ? process.argv[li + 1] : 'de';

const hasTable = (await query(`SELECT to_regclass('is_books') AS t`))[0]?.t;
if (!hasTable) {
   console.log('Tabelle is_books existiert nicht (schon migriert oder nie vorhanden): nichts zu migrieren.');
   await pool.end();
   process.exit(0);
}

const books = await query('SELECT id, slug, title, descr FROM is_books ORDER BY slug');
for (const b of books) {
   const dir = path.join(config.workbase, lang, b.slug);
   try { if (!(await stat(dir)).isDirectory()) throw new Error(); }
   catch { console.log(`SKIP   ${b.slug}: kein Dokumentverzeichnis`); continue; }

   if (!force && await readToc(lang, b.slug)) { console.log(`KEEP   ${b.slug}: _toc.txt vorhanden`); continue; }

   const rows = await query(
      `SELECT doc_path, file, headline, level FROM is_book_items WHERE book_id=$1 ORDER BY sort_order, id`, [b.id]);
   const items = rows.map(r => {
      const docdir = normalizeDocdir(r.doc_path);
      return { docdir, file: docdir ? (r.file || '_wiki.html') : '', headline: r.headline ?? '', level: r.level ?? 1 };
   });
   if (!dry) await writeToc(lang, b.slug, { title: b.title ?? b.slug, descr: b.descr ?? '', items });
   console.log(`${dry ? 'WOULD ' : 'WROTE '} ${b.slug}: ${items.length} Einträge`);
}
await pool.end();
