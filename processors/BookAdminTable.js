/**
 * @desc  Renders an admin table of all books (doc directories with a _toc.txt) with chapter counts and edit/items links.
 * @args  [-editlink <url>  Link for editing a book (default: edit.html).]  [-itemslink <url>  Link for editing items (default: items.html).]
 * @example  #[BookAdminTable -editlink edit.html -itemslink items.html]#
 */
import { listBooks } from '../lib/bookToc.js';
import { esc }      from '../lib/formHelper.js';
import { parseArgs } from '../lib/parseArgs.js';

export default async function BookAdminTable(ctx, argsStr) {
   const urlP = ctx.params ?? {};
   const opts = parseArgs(argsStr, urlP);
   const editlink  = opts.editlink  ?? 'edit.html';
   const itemslink = opts.itemslink ?? 'items.html';

   const rows = await listBooks(ctx.lang ?? 'de');

   if (!rows.length) {
      return '<p class="text-muted">Noch keine Bücher vorhanden.</p>\n';
   }

   let out = '<table class="table_fine">\n<tr>'
           + '<th>Titel</th><th>Slug</th><th>Kapitel</th><th>Beschreibung</th><th></th><th></th>'
           + '</tr>\n';

   for (const r of rows) {
      const editHref  = `${esc(editlink)}?book=${encodeURIComponent(r.slug)}`;
      const itemsHref = `${esc(itemslink)}?book=${encodeURIComponent(r.slug)}`;
      out += `<tr>`
           + `<td>${esc(r.title ?? '')}</td>`
           + `<td><code>${esc(r.slug)}</code></td>`
           + `<td style="text-align:center">${r.chapters}</td>`
           + `<td>${esc(r.descr ?? '')}</td>`
           + `<td><a href="${editHref}">Bearbeiten</a></td>`
           + `<td><a href="${itemsHref}">Kapitel</a></td>`
           + `</tr>\n`;
   }
   out += '</table>\n';
   return out;
}
