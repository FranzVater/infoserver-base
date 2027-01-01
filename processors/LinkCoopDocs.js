/**
 * @desc  Renders a linked list of docs that a set of groups can access via a chosen permission column.
 * @args  -groups <string>  Comma-separated group IDs.  [-select publisher|audience|contribute|owner|observer  Permission column to match (default: publisher).]  [-doctypes <string>  Comma-separated doctype filter.]  [-headline <string>  Optional section headline.]  [-self 1  Also include docs where the group(s) already have a further-reaching permission (contribute/publisher/upload/owner); default 0 excludes those to avoid duplicate listing across separate -select calls.]
 * @example  #[LinkCoopDocs -groups $(groups) -select publisher]#
 */
import { parseArgs } from '../lib/parseArgs.js';
import { query }     from '../lib/db.js';
import { esc }       from '../lib/formHelper.js';
import { t }               from '../lib/texts.js';

const SELECT_WHITELIST = new Set(['publisher', 'audience', 'contribute', 'owner', 'observer']);

export default async function LinkCoopDocs(ctx, argsStr) {
   const urlP = ctx.params ?? {};
   const lang = ctx.lang ?? 'de';
   const opts = {
      select:   'publisher',
      doctypes: '',        // kommagetrennte Liste, z.B. "ablage,info"
      headline: '',
      h:        '5',
      self:     '0',
      groups:   '',
   };
   Object.assign(opts, parseArgs(argsStr, urlP));

   const groupsParam = opts.groups || urlP.groups || '';
   if (!groupsParam) return `<div class="error">${t('grpmembers_no_group', lang)}</div>`;

   // Validate group IDs (integers only)
   const groupIds = String(groupsParam).split(',')
      .map(s => s.trim())
      .filter(s => /^\d+$/.test(s))
      .map(Number);
   if (!groupIds.length) return `<div class="error">${t('ui_invalid_group', lang)}</div>`;

   if (!SELECT_WHITELIST.has(opts.select)) return '';

   const col = opts.select;

   // Expand groups: also include peergroups where any given UG is a member
   const pgRows = await query(
      'SELECT pgid FROM is_pgmembers WHERE ugid = ANY($1)', [groupIds]);
   const allIds = [...new Set([...groupIds, ...pgRows.map(r => Number(r.pgid))])];

   // Build query: docs where the selected column is in our group set
   const doctypes = opts.doctypes
      ? String(opts.doctypes).split(',').map(s => s.trim()).filter(Boolean)
      : [];

   let sql = `SELECT d.id, d.path, d.title, d.${col}
              FROM is_docs d
              WHERE d.${col} = ANY($1)`;
   const params = [allIds];

   if (doctypes.length) {
      params.push(doctypes);
      sql += ` AND d.doctype = ANY($${params.length})`;
   }

   // self=0 (Default): nur "fremde" Docs zeigen, bei denen die Gruppe(n) NICHT
   // bereits über eine weitergehende Rechte-Spalte verfügen — sonst taucht ein
   // Doc doppelt auf (z.B. einmal via -select publisher, einmal via -select
   // audience), wenn is_docs für dieselbe Gruppe mehrere Spalten gleichzeitig
   // gesetzt hat. War bisher nur für "publisher" geprüft, jetzt für alle
   // weitergehenden Spalten (und NULL-sicher: NULL bedeutet "keine Gruppe hat
   // hier diese Rechte", darf also nicht ausschließen).
   if (opts.self !== '1') {
      for (const c of ['contribute', 'publisher', 'upload', 'owner']) {
         sql += ` AND (d.${c} IS NULL OR NOT (d.${c} = ANY($1)))`;
      }
   }

   const rows = await query(sql, params);

   const backto = ctx.url ? `?backto=${encodeURIComponent(ctx.url)}` : '';

   let out = '';
   for (const r of rows) {
      const docname = (r.path ?? '').split('/').pop();
      const title   = esc(r.title ?? docname);
      out += `<div class="downnavigation" style="margin-top:1em"><a href="../${esc(docname)}/_wiki.html${backto}">${title}</a></div>\n`;
   }

   if (out && opts.headline) {
      const h = parseInt(opts.h, 10) || 5;
      out = `<h${h}>${esc(opts.headline)}</h${h}>\n${out}`;
   }

   return out;
}
