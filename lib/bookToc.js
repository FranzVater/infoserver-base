/**
 * Book structure ("table of contents") as a file in the book's own doc directory:
 *   <workbase>/<lang>/<slug>/_toc.txt
 *
 * The slug of a book is the name of its doc directory. Because the structure lives
 * in the directory, a book can be copied (or symlinked) between instances like any doc.
 *
 * Format:
 *   title: Book title
 *   descr: Optional description
 *   publisher: Optional free text
 *
 *   # comment
 *   Heading                              <- no path: heading only
 *     docdir/file.html | Headline        <- chapter; indentation (2 spaces) = level
 *     docdir/file.html                   <- chapter, headline from the page itself
 *     [off] docdir/file.html | Headline  <- switched off: kept in the file, not shown in the book
 */
import { readFile, writeFile, rename, chmod, readdir, stat } from 'node:fs/promises';
import path       from 'node:path';
import { config } from './config.js';
import { ensureLocalDoc } from './localDoc.js';

export const TOC_FILE = '_toc.txt';
const MAX_LEVEL = 3;

// Slug == directory name; must not be able to leave the workbase.
export function validSlug(slug) {
   return typeof slug === 'string' && /^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(slug) && !slug.includes('..');
}

export function tocPath(lang, slug) {
   return path.join(config.workbase, lang, slug, TOC_FILE);
}

// Chapter reference "works/de/docdir" (legacy) or "docdir" -> "docdir"
export function normalizeDocdir(p) {
   return String(p ?? '').trim().replace(/^works\/[^/]+\//, '').replace(/^\/+|\/+$/g, '');
}

const oneLine = s => String(s ?? '').replace(/[\r\n]+/g, ' ').trim();

export function parseToc(text) {
   const book = { title: '', descr: '', publisher: '', items: [] };
   let inHeader = true;
   for (const raw of String(text ?? '').replace(/\r/g, '').split('\n')) {
      if (inHeader) {
         const m = raw.match(/^(title|descr|publisher):\s*(.*)$/);
         if (m) { book[m[1]] = m[2].trim(); continue; }
         if (!raw.trim() || raw.trim().startsWith('#')) {
            if (!raw.trim()) inHeader = false;
            continue;
         }
         inHeader = false;
      }
      if (!raw.trim() || raw.trim().startsWith('#')) continue;

      const spaces = raw.match(/^[ \t]*/)[0].replace(/\t/g, '  ').length;
      const level  = Math.min(MAX_LEVEL, Math.floor(spaces / 2) + 1);
      let line     = raw.trim();
      const off    = /^\[off\]\s*/i.test(line);
      if (off) line = line.replace(/^\[off\]\s*/i, '');

      const m = line.match(/^(\S+\.html?)(?:\s*\|\s*(.*))?$/i);
      if (m) {
         const cut = m[1].lastIndexOf('/');
         book.items.push({
            docdir:   normalizeDocdir(cut >= 0 ? m[1].slice(0, cut) : ''),
            file:     cut >= 0 ? m[1].slice(cut + 1) : m[1],
            headline: (m[2] ?? '').trim(),
            level, ...(off && { disabled: true }),
         });
      } else {
         book.items.push({ docdir: '', file: '', headline: line, level, ...(off && { disabled: true }) });
      }
   }
   return book;
}

export function serializeToc(book) {
   let out = `title: ${oneLine(book.title)}\n`;
   if (oneLine(book.descr))     out += `descr: ${oneLine(book.descr)}\n`;
   if (oneLine(book.publisher)) out += `publisher: ${oneLine(book.publisher)}\n`;
   out += '\n';
   for (const it of book.items ?? []) {
      const lvl    = Math.max(1, Math.min(MAX_LEVEL, parseInt(it.level, 10) || 1));
      const indent = '  '.repeat(lvl - 1);
      const head   = oneLine(it.headline);
      const off    = it.disabled ? '[off] ' : '';
      if (it.docdir) {
         out += `${indent}${off}${it.docdir}/${it.file || '_wiki.html'}${head ? ` | ${head}` : ''}\n`;
      } else {
         out += `${indent}${off}${head}\n`;
      }
   }
   return out;
}

// -> { slug, title, descr, publisher, items } or null if the book has no _toc.txt
export async function readToc(lang, slug) {
   if (!validSlug(slug)) return null;
   let text;
   try { text = await readFile(tocPath(lang, slug), 'utf8'); } catch { return null; }
   const book = parseToc(text);
   return { slug, ...book, title: book.title || slug };
}

export async function writeToc(lang, slug, book) {
   if (!validSlug(slug)) throw new Error('invalid book slug');
   await ensureLocalDoc(lang, slug);
   const file = tocPath(lang, slug);
   const tmp  = `${file}.tmp`;
   await writeFile(tmp, serializeToc(book), 'utf8');
   await chmod(tmp, 0o664);
   await rename(tmp, file);
}

// All doc directories that contain a _toc.txt -> [{ slug, title, descr, chapters }]
export async function listBooks(lang) {
   const base = path.join(config.workbase, lang);
   const out  = [];
   let names;
   try { names = await readdir(base); } catch { return out; }
   for (const name of names) {
      if (!validSlug(name)) continue;
      try { await stat(path.join(base, name, TOC_FILE)); } catch { continue; }
      const book = await readToc(lang, name);
      if (!book) continue;
      out.push({
         slug: name, title: book.title, descr: book.descr,
         chapters: book.items.filter(i => i.docdir).length,
      });
   }
   return out.sort((a, b) => a.title.localeCompare(b.title, 'de') || a.slug.localeCompare(b.slug));
}

// Book slug from request params (?book=slug)
export function bookSlugFromParams(p) {
   return p?.book ? String(p.book) : '';
}
