/**
 * PDF export via wkhtmltopdf.
 *
 * Converts a single already-rendered wiki page (typically a BookRenderer
 * page, which ships its own @media print rules) into a PDF. Parameters
 * (margins, header/footer text, image DPI, ...) come from the skin's
 * config_pdfdoc.ini — the same values the original Tcl-era PDF export used.
 */
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { readFile, unlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { resolveStaticFile } from './skin.js';

const execFileAsync = promisify(execFile);

function parseIni(text) {
   const sections = {};
   let current = 'global';
   sections[current] = {};
   for (const rawLine of text.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith(';') || line.startsWith('#')) continue;
      const sectionMatch = line.match(/^\[(.+)\]$/);
      if (sectionMatch) {
         current = sectionMatch[1];
         sections[current] ??= {};
         continue;
      }
      const eq = line.indexOf('=');
      if (eq < 0) continue;
      sections[current][line.slice(0, eq).trim()] = line.slice(eq + 1).trim();
   }
   return sections;
}

const isTrue = (v) => v === '1' || v === 'true' || v === 'yes';

function buildArgs(ini) {
   const g = ini.global ?? {};
   const p = ini.page   ?? {};
   const args = [];

   if (isTrue(g.quiet))                  args.push('--quiet');
   if (isTrue(g.grayscale))              args.push('--grayscale');
   if (isTrue(g.lowquality))             args.push('--lowquality');
   if (isTrue(g['no-pdf-compression']))  args.push('--no-pdf-compression');
   args.push(isTrue(g['header-line']) ? '--header-line' : '--no-header-line');
   args.push(isTrue(g['footer-line']) ? '--footer-line' : '--no-footer-line');
   if (isTrue(g['no-outline']))          args.push('--no-outline');

   const gval = (key, flag) => { if (g[key]) args.push(flag, g[key]); };
   gval('outline-depth',    '--outline-depth');
   gval('image-dpi',        '--image-dpi');
   gval('image-quality',    '--image-quality');
   gval('margin-bottom',    '--margin-bottom');
   gval('margin-left',      '--margin-left');
   gval('margin-right',     '--margin-right');
   gval('margin-top',       '--margin-top');
   gval('orientation',      '--orientation');
   gval('page-size',        '--page-size');
   gval('footer-font-name', '--footer-font-name');
   gval('footer-font-size', '--footer-font-size');
   gval('header-font-name', '--header-font-name');
   gval('header-font-size', '--header-font-size');
   gval('footer-spacing',   '--footer-spacing');
   gval('header-spacing',   '--header-spacing');
   gval('title',            '--title');
   gval('footer-center',    '--footer-center');
   gval('footer-left',      '--footer-left');
   gval('footer-right',     '--footer-right');
   gval('header-center',    '--header-center');
   gval('header-left',      '--header-left');
   gval('header-right',     '--header-right');

   args.push('--enable-local-file-access');

   args.push(isTrue(p.background)               ? '--background'            : '--no-background');
   args.push(isTrue(p['enable-external-links'])  ? '--enable-external-links' : '--disable-external-links');
   args.push(isTrue(p['enable-internal-links'])  ? '--enable-internal-links' : '--disable-internal-links');
   args.push(isTrue(p['enable-smart-shrinking']) ? '--enable-smart-shrinking': '--disable-smart-shrinking');
   args.push(isTrue(p['enable-forms'])           ? '--enable-forms'          : '--disable-forms');
   args.push(isTrue(p.images)                    ? '--images'                : '--no-images');
   args.push(isTrue(p['print-media-type'])       ? '--print-media-type'      : '--no-print-media-type');
   args.push(isTrue(p['enable-toc-back-links'])  ? '--enable-toc-back-links' : '--disable-toc-back-links');
   if (p['minimum-font-size']) args.push('--minimum-font-size', p['minimum-font-size']);

   return args;
}

// Render `url` (must already be reachable, e.g. via a ?noauth= token) to PDF.
// Returns a Buffer. Config comes from <skin>/skin/config_pdfdoc.ini.
export async function renderPdf({ url, lang = 'de', skin = 'skin.site' }) {
   let ini = {};
   const iniPath = await resolveStaticFile(lang, `${skin}/skin/config_pdfdoc.ini`);
   if (iniPath) {
      try { ini = parseIni(await readFile(iniPath, 'utf8')); } catch { /* use wkhtmltopdf defaults */ }
   }
   const args = buildArgs(ini);

   const outFile = path.join(tmpdir(), `pdf-export-${randomUUID()}.pdf`);

   try {
      await execFileAsync('wkhtmltopdf', [...args, url, outFile], {
         timeout: 180000,
         maxBuffer: 10 * 1024 * 1024,
      });
   } catch (e) {
      // wkhtmltopdf exits non-zero whenever any sub-resource fails to load
      // (e.g. a missing cover image) even though it still writes a usable,
      // fully paginated PDF — only treat this as fatal if nothing usable
      // came out the other end.
      const buf = await readFile(outFile).catch(() => null);
      if (!buf || buf.length < 100 || buf.slice(0, 4).toString('latin1') !== '%PDF') {
         await unlink(outFile).catch(() => {});
         throw e;
      }
   }

   const buffer = await readFile(outFile);
   await unlink(outFile).catch(() => {});
   return buffer;
}
