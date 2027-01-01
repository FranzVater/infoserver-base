/**
 * @desc  Renders a table of organisational units (is_ou) filtered by oukind, with per-row links to details (action=view) and edit form (action=edit).
 * @args  [-oukind <string>  OU kind to filter by (default: lieferant).]  [-editpage <url>  Page URL for per-row edit links (default: edit.html in the same doc; "-" = no links).]
 * @example  #[LieferantenListe -oukind lieferant -editpage /coop/works/de/wikipage/portal.verwaltung.lieferanten/edit.html]#
 */
import { parseArgs } from '../lib/parseArgs.js';
import { query }     from '../lib/db.js';
import { esc }       from '../lib/formHelper.js';
import { t }               from '../lib/texts.js';

export default async function LieferantenListe(ctx, argsStr) {
   const lang = ctx.lang ?? 'de';
   const opts = { oukind: 'lieferant', editpage: 'edit.html' };
   Object.assign(opts, parseArgs(argsStr, ctx.params ?? {}));
   if (opts.editpage === '-') opts.editpage = '';

   const rows = await query(
      `SELECT ouid, uuid, name, nickname, descr FROM is_ou WHERE oukind LIKE $1 ORDER BY name`,
      [opts.oukind]
   );

   let out = `<table class="table_fine">\n<tr><th></th><th>${t('ui_col_name', lang)}</th><th>${t('lieferant_col_remarks', lang)}</th></tr>\n`;
   for (const r of rows) {
      const label    = r.nickname || r.name;
      const recHref  = opts.editpage ? `${opts.editpage}?uuid=${encodeURIComponent(r.uuid ?? r.ouid)}` : '';
      out += `<tr>`
           + `<td>${recHref ? `<a href="${esc(recHref + '&action=edit')}">bearbeiten</a>` : ''}</td>`
           + `<td>${recHref ? `<a href="${esc(recHref + '&action=view')}">${esc(label)}</a>` : esc(label)}</td>`
           + `<td>${esc(r.descr ?? '')}</td>`
           + `</tr>\n`;
   }
   out += '</table>\n';
   return out;
}
