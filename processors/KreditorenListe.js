/**
 * @desc  Renders a table of creditors from is_ou (rows where creditorid is set), with optional edit links.
 * @args  [-editpage <url>  Page URL prepended to per-row edit links.]
 * @example  #[KreditorenListe -editpage /coop/works/de/wikipage/portal.verwaltung.kreditoren/edit.html]#
 */
import { parseArgs } from '../lib/parseArgs.js';
import { query }     from '../lib/db.js';
import { esc }       from '../lib/formHelper.js';

export default async function KreditorenListe(ctx, argsStr) {
   const opts = { editpage: '' };
   Object.assign(opts, parseArgs(argsStr, ctx.params ?? {}));

   const rows = await query(
      `SELECT ouid, uuid, name, nickname, creditorid
         FROM is_ou
        WHERE creditorid IS NOT NULL AND creditorid != 0
        ORDER BY name`
   );

   let out = '<table class="table_fine">\n'
           + '<tr><th></th><th>Name</th><th>Kreditorkonto</th></tr>\n';
   for (const r of rows) {
      const label    = r.nickname || r.name;
      const editHref = opts.editpage
         ? `${opts.editpage}?uuid=${encodeURIComponent(r.uuid ?? r.ouid)}&action=edit`
         : '';
      out += `<tr>`
           + `<td>${editHref ? `<a href="${esc(editHref)}">bearbeiten</a>` : ''}</td>`
           + `<td>${esc(label)}</td>`
           + `<td>${esc(String(r.creditorid))}</td>`
           + `</tr>\n`;
   }
   out += '</table>\n';
   return out;
}
