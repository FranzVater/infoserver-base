/**
 * @desc  Renders a sortable admin table of organisational units (is_ou) with edit links.
 * @args  [-sort <string>  Column to sort by (ouid|name|nickname|oukind|city).]
 * @example  #[OuAdminTable -sort name]#
 */
import { parseArgs } from '../lib/parseArgs.js';
import { query }     from '../lib/db.js';
import { esc }       from '../lib/formHelper.js';
import { t }        from '../lib/texts.js';

export default async function OuAdminTable(ctx, argsStr) {
   const urlP = ctx.params ?? {};
   const opts = parseArgs(argsStr, urlP);
   const lang = ctx.lang ?? 'de';

   const SORT_ALLOWED = new Set(['ouid', 'name', 'nickname', 'oukind', 'city']);
   let sort = SORT_ALLOWED.has(urlP.sort) ? urlP.sort : (opts.sort ?? 'name');

   const rows = await query(
      `SELECT ouid, name, name2, nickname, oukind, city, email1, phone1
       FROM is_ou ORDER BY ${sort}`
   );

   let out = `<table class="table_lines">\n<tr>`
           + `<th><a href="?sort=ouid">ID</a></th>`
           + `<th><a href="?sort=name">${t('ui_col_name', lang)}</a></th>`
           + `<th><a href="?sort=nickname">${t('ou_col_nickname', lang)}</a></th>`
           + `<th><a href="?sort=oukind">${t('appt_col_kind', lang)}</a></th>`
           + `<th><a href="?sort=city">${t('ps_col_city', lang)}</a></th>`
           + `<th>eMail</th>`
           + `<th></th>`
           + `</tr>\n`;

   for (const row of rows) {
      out += `<tr>`
           + `<td>${esc(row.ouid)}</td>`
           + `<td>${esc(row.name)}${row.name2 ? ` <small>${esc(row.name2)}</small>` : ''}</td>`
           + `<td>${esc(row.nickname)}</td>`
           + `<td>${esc(row.oukind)}</td>`
           + `<td>${esc(row.city)}</td>`
           + `<td>${esc(row.email1)}</td>`
           + `<td><a href="../portal.admin.ou.edit/_wiki.html?id=${esc(row.ouid)}">${t('table_edit', lang)}</a></td>`
           + `</tr>\n`;
   }
   out += `</table>\n`;
   return out;
}
