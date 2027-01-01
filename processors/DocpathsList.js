/**
 * @desc  Lists all docpath entries (doctype → path segment mappings) with edit links.
 * @args  –
 * @example  #[DocpathsList]#
 */
import { query } from '../lib/db.js';
import { esc }   from '../lib/formHelper.js';
import { t }     from '../lib/texts.js';

export default async function DocpathsList(ctx, argsStr) {
   const lang = ctx.lang ?? 'de';
   const rows = await query(
      `SELECT doctype, p1, p2, p3, p4, p5 FROM is_docpaths ORDER BY doctype`);

   let out = `<div style="margin-bottom:0.75em;">
  <a href="./edit.html?action=new"><button class="action_button">${t('ui_new_entry', lang)}</button></a>
  <span style="margin-left:1em;color:#666;">${rows.length} ${t('ui_entries', lang)}</span>
</div>\n`;

   out += `<table class="table_fine" style="width:100%;">
<tr>
  <th>Doctype</th><th>p1</th><th>p2</th><th>p3</th><th>p4</th><th>p5</th><th></th>
</tr>\n`;

   for (const r of rows) {
      out += `<tr>
  <td style="font-family:monospace;">${esc(r.doctype)}</td>
  <td>${esc(r.p1 ?? '')}</td>
  <td>${esc(r.p2 ?? '')}</td>
  <td>${esc(r.p3 ?? '')}</td>
  <td>${esc(r.p4 ?? '')}</td>
  <td>${esc(r.p5 ?? '')}</td>
  <td><a href="./edit.html?action=edit&doctype=${encodeURIComponent(r.doctype)}">${t('ui_edit', lang)}</a></td>
</tr>\n`;
   }

   out += `</table>\n`;
   return out;
}
