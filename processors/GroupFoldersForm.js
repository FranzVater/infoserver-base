/**
 * @desc  Shows and manages the doc folders (is_docs rows) that a usergroup has access to.
 * @args  [-groups <int>  Usergroup ID (may also be read from URL).]
 * @example  #[GroupFoldersForm -groups $(groups)]#
 */
import { parseArgs }        from '../lib/parseArgs.js';
import { query, queryOne } from '../lib/db.js';
import { esc }             from '../lib/formHelper.js';

export default async function GroupFoldersForm(ctx, argsStr) {
   const urlP = ctx.params ?? {};
   const opts = { groups: '', nameprefix: '', action: '' };
   Object.assign(opts, parseArgs(argsStr, urlP));

   let ugid = parseInt(urlP.ugid ?? opts.groups ?? urlP.id ?? '0', 10);
   if (!ugid && urlP.uuid) {
      const row = await queryOne('SELECT ugid FROM is_usergroups WHERE uuid=$1', [urlP.uuid]);
      ugid = row?.ugid ?? 0;
   }

   if (!ugid) {
      return `<div class="info">Ordner können nur für bestehende Gruppen angezeigt werden.</div>\n`;
   }

   // All is_docs where this group appears in any access column
   const docs = await query(
      `SELECT path, title, uuid,
              CASE WHEN audience   = $1 THEN 'Ja' ELSE '' END AS ist_audience,
              CASE WHEN contribute = $1 THEN 'Ja' ELSE '' END AS ist_contribute,
              CASE WHEN publisher  = $1 THEN 'Ja' ELSE '' END AS ist_publisher,
              CASE WHEN owner      = $1 THEN 'Ja' ELSE '' END AS ist_owner
         FROM is_docs
        WHERE audience=$1 OR contribute=$1 OR publisher=$1 OR upload=$1 OR owner=$1
        ORDER BY path`,
      [ugid]
   );

   if (docs.length === 0) {
      return `<div class="info">Diese Gruppe hat keinen direkten Zugang zu Seiten.</div>\n`;
   }

   let out = `<h4>Seiten mit direktem Gruppen-Zugang:</h4>\n`
           + `<table class="table_fine">\n`
           + `<tr><th>Pfad</th><th>Titel</th><th>Audience</th><th>Mitarbeit</th><th>Publisher</th><th>Eigentümer</th><th></th></tr>\n`;

   for (const d of docs) {
      const pathParts = String(d.path).split('/');
      let editHref = '';
      if (pathParts.length >= 3) {
         const [branch, lang, ...docParts] = pathParts;
         const doc = docParts.join('/');
         editHref = `/coop/${branch}/${lang}/wikipage/portal.admin.pagesadmin/docaccess.html?uuid=${encodeURIComponent(d.uuid)}`;
      }
      out += `<tr>`
           + `<td>${esc(d.path)}</td>`
           + `<td>${esc(d.title ?? '')}</td>`
           + `<td>${d.ist_audience}</td>`
           + `<td>${d.ist_contribute}</td>`
           + `<td>${d.ist_publisher}</td>`
           + `<td>${d.ist_owner}</td>`
           + `<td>${editHref ? `<a href="${esc(editHref)}">Zugänge</a>` : ''}</td>`
           + `</tr>\n`;
   }

   out += `</table>\n`;
   return out;
}
