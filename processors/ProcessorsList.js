/**
 * @desc  Lists all processor privilege mappings with filter, edit, and delete actions (requires content_admin).
 * @args  –
 * @example  #[ProcessorsList]#
 */
import { query }    from '../lib/db.js';
import { esc }      from '../lib/formHelper.js';
import { t }               from '../lib/texts.js';

function escA(s) {
   return String(s ?? '').replace(/&/g, '&amp;').replace(/"/g, '&quot;');
}

export default async function ProcessorsList(ctx, argsStr) {
   const lang = ctx.lang ?? 'de';
   if (!(ctx.session?.privileges?.includes('content_admin'))) {
      return `<div class="error">${t('ui_access_denied', lang)}</div>`;
   }

   const urlP       = ctx.params ?? {};
   const filterName = urlP.filter_name    ?? '';
   const filterPriv = urlP.filter_needpriv ?? '';

   const conditions = [];
   const vals = [];
   if (filterName) { vals.push(`%${filterName}%`); conditions.push(`processor ILIKE $${vals.length}`); }
   if (filterPriv === '__set__') {
      conditions.push(`needpriv <> ''`);
   } else if (filterPriv) {
      vals.push(`%${filterPriv}%`); conditions.push(`needpriv ILIKE $${vals.length}`);
   }

   const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
   const rows  = await query(
      `SELECT processor, needpriv, description FROM is_processors ${where} ORDER BY processor`,
      vals
   );

   const baseUrl = './_wiki.html';
   const editUrl = './edit.html';

   let out = '';

   // Filter form
   out += `<form method="get" action="${baseUrl}" style="background:#f5f5f5;border:1px solid #ccc;border-radius:4px;padding:0.75em 1em;margin-bottom:1em;display:flex;gap:1em;align-items:flex-end;flex-wrap:wrap;">
<div>
  <label style="display:block;font-size:0.85em;margin-bottom:2px;">${t('procdocs_col_processor', lang)}</label>
  <input type="text" name="filter_name" value="${escA(filterName)}" style="width:16em;">
</div>
<div>
  <label style="display:block;font-size:0.85em;margin-bottom:2px;">${t('procform_priv', lang)}</label>
  <input type="text" name="filter_needpriv" value="${escA(filterPriv === '__set__' ? '' : filterPriv)}" placeholder="${escA(t('proclist_priv_placeholder', lang))}" style="width:14em;">
</div>
<div style="align-self:flex-end;">
  <button type="submit" class="action_button">${t('ui_filter', lang)}</button>
  <a href="${baseUrl}" style="margin-left:0.5em;">${t('but_reset', lang)}</a>
  <a href="${baseUrl}?filter_needpriv=__set__" style="margin-left:0.75em;font-size:0.9em;">${t('proclist_only_priv', lang)}</a>
</div>
</form>`;

   out += `<div style="margin-bottom:0.75em;">
  <a href="${escA(`${editUrl}?action=new`)}" class="action_button">${t('ui_new_entry', lang)}</a>
  <span style="margin-left:1em;color:#666;font-size:0.9em;">${rows.length} ${t('ui_entries', lang)}</span>
</div>`;

   out += `<table class="list_table" style="width:100%;">
<thead><tr>
  <th style="text-align:left;">${t('procdocs_col_processor', lang)}</th>
  <th style="text-align:left;">${t('proclist_col_needpriv', lang)}</th>
  <th style="text-align:left;">${t('ui_col_descr', lang)}</th>
  <th></th>
</tr></thead><tbody>`;

   for (const r of rows) {
      const ep = `${editUrl}?action=edit&processor=${encodeURIComponent(r.processor)}`;
      const privCell = r.needpriv
         ? `<span style="font-family:monospace;background:#fff3cd;padding:1px 4px;border-radius:3px;">${esc(r.needpriv)}</span>`
         : `<span style="color:#aaa;">—</span>`;
      out += `<tr>
  <td style="font-family:monospace;">${esc(r.processor)}</td>
  <td>${privCell}</td>
  <td style="color:#666;font-size:0.9em;">${esc(r.description ?? '')}</td>
  <td style="white-space:nowrap;"><a href="${escA(ep)}">${t('ui_edit_link', lang)}</a></td>
</tr>`;
   }

   if (!rows.length) {
      out += `<tr><td colspan="4" style="padding:0.5em;color:#888;">${t('ui_no_entries', lang)}</td></tr>`;
   }

   out += `</tbody></table>`;
   return out;
}
