/**
 * @desc  Renders an admin table of tag categories with colour swatches, sort keys, and edit links.
 * @args  [-editlink <url>  Edit page URL (default: edit_category.html).]
 * @example  #[TagCategoriesAdminTable -editlink edit_category.html]#
 */
import { parseArgs } from '../lib/parseArgs.js';
import { query }     from '../lib/db.js';
import { esc }       from '../lib/formHelper.js';

export default async function TagCategoriesAdminTable(ctx, argsStr) {
   const defaults = { editlink: 'edit_category.html' };
   Object.assign(defaults, parseArgs(argsStr, ctx.params ?? {}));
   const opts = defaults;

   const rows = await query(
      'SELECT category_id, label, descr, color, sortkey FROM is_tag_categories ORDER BY sortkey, label'
   );

   if (rows.length === 0) {
      return '<div class="info">Noch keine Kategorien vorhanden.</div>\n';
   }

   let out = '<table class="table_fine">\n'
           + '<tr><th>Farbe</th><th>Kategorie-ID</th><th>Bezeichnung</th><th>Beschreibung</th><th>Sort</th><th></th></tr>\n';

   for (const row of rows) {
      const { category_id, label, descr, color, sortkey } = row;

      let chip = '';
      if (/^#[0-9a-fA-F]{6}$/.test(color)) {
         chip = `<span style="display:inline-block;width:1.2em;height:1.2em;background:${color};border-radius:3px;vertical-align:middle;" title="${esc(color)}"></span>`;
      }

      const editurl = `${opts.editlink}?category_id=${encodeURIComponent(category_id)}`;

      out += `<tr>`;
      out += `<td style="text-align:center;">${chip}</td>`;
      out += `<td><code>${esc(category_id)}</code></td>`;
      out += `<td>${esc(label)}</td>`;
      out += `<td>${esc(descr ?? '')}</td>`;
      out += `<td style="text-align:right;">${esc(sortkey)}</td>`;
      out += `<td><a href="${editurl}">bearbeiten</a></td>`;
      out += `</tr>\n`;
   }

   out += '</table>\n';
   return out;
}
