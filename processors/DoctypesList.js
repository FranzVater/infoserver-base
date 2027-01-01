/**
 * @desc  Lists all doctypes from is_doctypes with active status and edit links.
 * @args  –
 * @example  #[DoctypesList]#
 */
import { query } from '../lib/db.js';
import { esc }   from '../lib/formHelper.js';
import { t }     from '../lib/texts.js';

export default async function DoctypesList(ctx, argsStr) {
   const lang = ctx.lang ?? 'de';
   const rows = await query(
      `SELECT doctype, doctypecmt, active FROM is_doctypes ORDER BY doctype`);

   let out = `<div style="margin-bottom:0.75em;">
  <a href="./edit.html?action=new"><button class="action_button">+ ${t('doctype_new', lang)}</button></a>
  <span style="margin-left:1em;color:#666;">${rows.length} ${t('ui_entries', lang)}</span>
</div>\n`;

   out += `<table class="table_fine" style="width:100%;">
<tr>
  <th>Doctype</th><th>${t('ui_col_comment', lang)}</th><th>${t('ui_col_active', lang)}</th><th></th>
</tr>\n`;

   for (const r of rows) {
      out += `<tr>
  <td style="font-family:monospace;">${esc(r.doctype)}</td>
  <td>${esc(r.doctypecmt ?? '')}</td>
  <td style="text-align:center;">${r.active ? '&#10003;' : ''}</td>
  <td><a href="./edit.html?action=edit&doctype=${encodeURIComponent(r.doctype)}">${t('ui_edit', lang)}</a></td>
</tr>\n`;
   }

   out += `</table>\n`;
   return out;
}
