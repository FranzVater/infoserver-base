/**
 * @desc  Lists all privilege definitions from is_privileges with edit links.
 * @args  –
 * @example  #[PrivilegesList]#
 */
import { query } from '../lib/db.js';
import { esc }   from '../lib/formHelper.js';
import { t }     from '../lib/texts.js';

export default async function PrivilegesList(ctx, argsStr) {
   const lang = ctx.lang ?? 'de';
   const rows = await query(
      `SELECT name, descr FROM is_privileges ORDER BY name`);

   let out = `<div style="margin-bottom:0.75em;">
  <a href="./edit.html?action=new"><button class="action_button">+ ${t('priv_new', lang)}</button></a>
  <span style="margin-left:1em;color:#666;">${rows.length} ${t('ui_entries', lang)}</span>
</div>\n`;

   out += `<table class="table_fine" style="width:100%;">
<tr>
  <th>${t('ui_col_name', lang)}</th><th>${t('ui_col_descr', lang)}</th><th></th>
</tr>\n`;

   for (const r of rows) {
      out += `<tr>
  <td style="font-family:monospace;">${esc(r.name)}</td>
  <td>${esc(r.descr ?? '')}</td>
  <td><a href="./edit.html?action=edit&name=${encodeURIComponent(r.name)}">${t('ui_edit', lang)}</a></td>
</tr>\n`;
   }

   out += `</table>\n`;
   return out;
}
