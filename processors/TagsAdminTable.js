/**
 * @desc  Renders an admin table of tags with category colour badges and edit links.
 * @args  [-category <string>  Filter by category ID.]  [-editlink <url>  Edit page URL.]
 * @example  #[TagsAdminTable -category events]#
 */
import { parseArgs } from '../lib/parseArgs.js';
import { query }     from '../lib/db.js';
import { t }               from '../lib/texts.js';

const COLOR_RE = /^#[0-9a-fA-F]{6}$/;

function esc(v) {
   if (v == null) return '';
   return String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

export default async function TagsAdminTable(ctx, argsStr) {
   const urlParams = ctx.params ?? {};
   const lang = ctx.lang ?? 'de';
   const opts = parseArgs(argsStr, urlParams);

   const params = [];
   let whereClause = '';
   if (opts.category) {
      params.push(opts.category);
      whereClause = `WHERE t.category = $1`;
   }

   const sql = `SELECT t.tag_id, t.label, t.category, t.descr, t.sortkey, c.label AS cat_label, c.color
                FROM is_tags t
                LEFT JOIN is_tag_categories c ON c.category_id = t.category
                ${whereClause}
                ORDER BY c.sortkey, t.category, t.sortkey, t.label`;

   const rows = await query(sql, params);

   if (rows.length === 0) {
      return `<div class="info">${t('tags_none', lang)}</div>`;
   }

   let out = '';
   let currentCategory = Symbol('none');
   let tableOpen = false;

   for (const row of rows) {
      if (row.category !== currentCategory) {
         if (tableOpen) out += '</table>\n';
         tableOpen = false;
         currentCategory = row.category;

         let heading = esc(row.cat_label ?? String(row.category));
         if (row.color && COLOR_RE.test(row.color)) {
            heading = `<span style="display:inline-block;width:1em;height:1em;background:${row.color};border:1px solid #999;vertical-align:middle;margin-right:0.4em;"></span>${heading}`;
         }
         out += `<h4>${heading}</h4>\n`;
         out += '<table>\n';
         out += `<tr><th>Tag-ID</th><th>${t('pf_sh_col_label', lang)}</th><th>${t('ui_col_descr', lang)}</th><th>Sort</th>`;
         if (opts.editlink) out += '<th></th>';
         out += '</tr>\n';
         tableOpen = true;
      }

      out += '<tr>';
      out += `<td>${esc(row.tag_id)}</td>`;
      out += `<td>${esc(row.label)}</td>`;
      out += `<td>${esc(row.descr)}</td>`;
      out += `<td>${esc(row.sortkey)}</td>`;
      if (opts.editlink) {
         out += `<td><a href="${esc(opts.editlink)}?tag_id=${esc(row.tag_id)}">${t('table_edit', lang)}</a></td>`;
      }
      out += '</tr>\n';
   }

   if (tableOpen) out += '</table>\n';
   return out;
}
