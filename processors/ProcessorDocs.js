/**
 * @desc  Zeigt einen durchsuchbaren Katalog aller Prozessoren mit Beschreibung, Argumenten und Beispiel.
 * @args  [-filter <string>  Vorfilter für Prozessorname.]
 * @example  #[ProcessorDocs]#
 */
import { readdir, readFile } from 'fs/promises';
import { join }              from 'path';
import { parseArgs }         from '../lib/parseArgs.js';
import { esc }               from '../lib/formHelper.js';
import { t, tf }               from '../lib/texts.js';

const PROC_DIR = new URL('../processors/', import.meta.url).pathname;

async function loadDocs() {
   const files = (await readdir(PROC_DIR)).filter(f => f.endsWith('.js')).sort();
   const docs = [];
   for (const file of files) {
      const name = file.replace(/\.js$/, '');
      let desc = '', args = '', example = '';
      try {
         const src = await readFile(join(PROC_DIR, file), 'utf-8');
         const m = src.match(/\/\*\*\s*([\s\S]*?)\*\//);
         if (m) {
            const block = m[1];
            const dM = block.match(/@desc\s+(.+)/);
            const aM = block.match(/@args\s+(.+)/);
            const eM = block.match(/@example\s+(.+)/);
            if (dM) desc    = dM[1].trim();
            if (aM) args    = aM[1].trim();
            if (eM) example = eM[1].trim();
         }
      } catch { /* skip unreadable */ }
      docs.push({ name, desc, args, example });
   }
   return docs;
}

export default async function ProcessorDocs(ctx, argsStr) {
   const lang = ctx.lang ?? 'de';
   if (!(ctx.session?.privileges?.includes('content_admin'))) {
      return `<div class="error">${t('ui_access_denied', lang)}</div>`;
   }

   const opts   = parseArgs(argsStr, ctx.params);
   const filter = String(opts.filter ?? ctx.params?.filter ?? '').toLowerCase();

   const docs = await loadDocs();
   const shown = filter
      ? docs.filter(d => d.name.toLowerCase().includes(filter) || d.desc.toLowerCase().includes(filter))
      : docs;

   const total  = docs.length;
   const withDoc = docs.filter(d => d.desc).length;

   let out = `<div style="margin-bottom:1em;">
<form method="get" style="display:inline-flex;gap:0.5em;align-items:center;">
  <input type="text" name="filter" value="${esc(filter)}" placeholder="${esc(t('procdocs_search', lang))}" style="width:16em;">
  <button type="submit" class="btn">${t('ui_filter', lang)}</button>
  ${filter ? `<a href="?">${t('procdocs_all', lang)}</a>` : ''}
</form>
<span style="float:right;font-size:0.85em;color:#666;">${tf('procdocs_count', lang, { n: withDoc, total })}</span>
</div>

<table border="0" cellspacing="0" cellpadding="0" style="width:800px;border-collapse:collapse;">
<tr style="background:#eee;font-weight:bold;">
  <th style="padding:0.4em 0.6em;text-align:left;width:16em;">${t('procdocs_col_processor', lang)}</th>
  <th style="padding:0.4em 0.6em;text-align:left;">${t('procdocs_col_doc', lang)}</th>
</tr>\n`;

   for (let i = 0; i < shown.length; i++) {
      const d   = shown[i];
      const bg  = i % 2 === 0 ? '#fff' : '#f8f8f8';
      const nd  = !d.desc ? ' style="color:#aaa;"' : '';
      out += `<tr style="background:${bg};border-top:1px solid #e0e0e0;vertical-align:top;">
  <td style="padding:0.5em 0.6em;font-family:monospace;font-size:0.95em;">${esc(d.name)}</td>
  <td style="padding:0.5em 0.6em;">`;
      if (d.desc) {
         out += `<div${nd}>${esc(d.desc)}</div>`;
      } else {
         out += `<div style="color:#aaa;font-style:italic;">${t('procdocs_undocumented', lang)}</div>`;
      }
      if (d.args && d.args !== '–') {
         out += `<div style="margin-top:0.25em;font-size:0.85em;color:#555;">`;
         out += `<span style="color:#888;">Argumente:</span> <code>${esc(d.args)}</code></div>`;
      }
      if (d.example) {
         out += `<div style="margin-top:0.2em;font-size:0.85em;">`;
         out += `<code style="background:#f0f0f0;padding:1px 4px;border-radius:3px;">${esc(d.example)}</code></div>`;
      }
      out += `\n  </td>\n</tr>\n`;
   }

   out += `</table>\n`;
   return out;
}
