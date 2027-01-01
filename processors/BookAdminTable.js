/**
 * @desc  Renders an admin table of all books (doc directories with a _toc.txt) with chapter counts and edit/items links.
 * @args  [-editlink <url>  Link for editing a book (default: edit.html).]  [-itemslink <url>  Link for editing items (default: items.html).]
 * @example  #[BookAdminTable -editlink edit.html -itemslink items.html]#
 */
import { listBooks } from '../lib/bookToc.js';
import { esc }      from '../lib/formHelper.js';
import { parseArgs } from '../lib/parseArgs.js';
import { t }               from '../lib/texts.js';

export default async function BookAdminTable(ctx, argsStr) {
   const urlP = ctx.params ?? {};
   const opts = parseArgs(argsStr, urlP);
   const editlink  = opts.editlink  ?? 'edit.html';
   const itemslink = opts.itemslink ?? 'items.html';

   const lang = ctx.lang ?? 'de';
   const rows = await listBooks(lang);

   if (!rows.length) {
      return `<p class="text-muted">${t('book_none', lang)}</p>\n`;
   }

   let out = '<table class="table_fine">\n<tr>'
           + `<th>${t('ui_col_title', lang)}</th><th>Slug</th><th>${t('book_col_chapters', lang)}</th><th>${t('ui_col_descr', lang)}</th><th></th><th></th>`
           + '</tr>\n';

   for (const r of rows) {
      const editHref  = `${esc(editlink)}?book=${encodeURIComponent(r.slug)}`;
      const itemsHref = `${esc(itemslink)}?book=${encodeURIComponent(r.slug)}`;
      out += `<tr>`
           + `<td>${esc(r.title ?? '')}</td>`
           + `<td><code>${esc(r.slug)}</code></td>`
           + `<td style="text-align:center">${r.chapters}</td>`
           + `<td>${esc(r.descr ?? '')}</td>`
           + `<td><a href="${editHref}">${t('table_edit', lang)}</a></td>`
           + `<td><a href="${itemsHref}">${t('book_col_chapters', lang)}</a></td>`
           + `</tr>\n`;
   }
   out += '</table>\n';
   return out;
}
