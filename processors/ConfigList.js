/**
 * @desc  Lists all configuration entries from is_config with optional kind/symbol filters.
 * @args  –
 * @example  #[ConfigList]#
 */
import { query }    from '../lib/db.js';
import { parseArgs } from '../lib/parseArgs.js';
import { esc }       from '../lib/formHelper.js';
import { t }         from '../lib/texts.js';

function escA(s) {
   return String(s ?? '').replace(/&/g,'&amp;').replace(/"/g,'&quot;');
}

export default async function ConfigList(ctx, argsStr) {
   const lang       = ctx.lang ?? 'de';
   const urlP       = ctx.params ?? {};
   const filterKind = urlP.filter_kind   ?? '';
   const filterSym  = urlP.filter_symbol ?? '';

   const conditions = [];
   const vals       = [];
   if (filterKind) { vals.push(`%${filterKind}%`); conditions.push(`kind ILIKE $${vals.length}`); }
   if (filterSym)  { vals.push(`%${filterSym}%`);  conditions.push(`symbol ILIKE $${vals.length}`); }

   const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
   const rows  = await query(
      `SELECT symbol, kind, value, comment FROM is_config ${where} ORDER BY kind, symbol`,
      vals
   );

   const baseUrl = './_wiki.html';
   const editUrl = './edit.html';

   let qs = '';
   if (filterKind) qs += `&filter_kind=${encodeURIComponent(filterKind)}`;
   if (filterSym)  qs += `&filter_symbol=${encodeURIComponent(filterSym)}`;
   const newUrl = `${editUrl}?action=newConfig${qs}`;

   let out = '';

   // Filter form
   out += `<form method="get" action="${baseUrl}" style="background:#f5f5f5;border:1px solid #ccc;border-radius:4px;padding:0.75em 1em;margin-bottom:1em;display:flex;gap:1em;align-items:flex-end;flex-wrap:wrap;">
<div>
  <label style="display:block;font-size:0.85em;margin-bottom:2px;">Kind</label>
  <input type="text" name="filter_kind" value="${escA(filterKind)}" style="width:12em;">
</div>
<div>
  <label style="display:block;font-size:0.85em;margin-bottom:2px;">Symbol</label>
  <input type="text" name="filter_symbol" value="${escA(filterSym)}" style="width:14em;">
</div>
<div style="align-self:flex-end;">
  <button type="submit" class="action_button">${t('ui_filter', lang)}</button>
  <a href="${baseUrl}" style="margin-left:0.5em;">${t('but_reset', lang)}</a>
</div>
</form>`;

   out += `<div style="margin-bottom:0.75em;"><a href="${escA(newUrl)}" class="action_button">${t('ui_new_entry', lang)}</a></div>`;

   let lastKind = null;

   out += `<table class="list_table" style="width:100%;border-collapse:collapse;">
<thead><tr>
  <th style="text-align:left;padding:0.3em 0.5em;">Kind</th>
  <th style="text-align:left;padding:0.3em 0.5em;">Symbol</th>
  <th style="text-align:left;padding:0.3em 0.5em;">${t('ui_col_value', lang)}</th>
  <th style="text-align:left;padding:0.3em 0.5em;">${t('ui_col_comment', lang)}</th>
  <th style="padding:0.3em 0.5em;"></th>
</tr></thead><tbody>`;

   for (const r of rows) {
      const borderStyle = (lastKind !== null && r.kind !== lastKind)
         ? 'border-top:2px solid #bbb;' : '';
      lastKind = r.kind;
      const ep = `${editUrl}?action=editConfig&symbol=${encodeURIComponent(r.symbol)}`;
      out += `<tr style="${borderStyle}">
  <td style="padding:0.25em 0.5em;font-family:monospace;font-size:0.9em;">${esc(r.kind)}</td>
  <td style="padding:0.25em 0.5em;font-family:monospace;">${esc(r.symbol)}</td>
  <td style="padding:0.25em 0.5em;word-break:break-all;">${esc(r.value)}</td>
  <td style="padding:0.25em 0.5em;color:#888;font-style:italic;">${esc(r.comment ?? '')}</td>
  <td style="padding:0.25em 0.5em;white-space:nowrap;"><a href="${escA(ep)}">${t('ui_edit_link', lang)}</a></td>
</tr>`;
   }

   if (!rows.length) {
      out += `<tr><td colspan="5" style="padding:0.5em;color:#888;">${t('ui_no_entries', lang)}</td></tr>`;
   }

   out += `</tbody></table>`;
   return out;
}
