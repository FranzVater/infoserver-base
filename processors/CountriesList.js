/**
 * @desc  Lists all countries from is_countries with optional name filter and edit/delete links.
 * @args  –
 * @example  #[CountriesList]#
 */
import { query }    from '../lib/db.js';
import { parseArgs } from '../lib/parseArgs.js';
import { esc }       from '../lib/formHelper.js';
import { t }               from '../lib/texts.js';

function escA(s) {
   return String(s ?? '').replace(/&/g,'&amp;').replace(/"/g,'&quot;');
}

export default async function CountriesList(ctx, argsStr) {
   const urlP       = ctx.params ?? {};
   const lang       = ctx.lang ?? 'de';
   const filterName = urlP.filter_name ?? '';

   const conditions = [];
   const vals       = [];
   if (filterName) { vals.push(`%${filterName}%`); conditions.push(`(nickname ILIKE $${vals.length} OR id ILIKE $${vals.length})`); }

   const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
   const rows  = await query(`SELECT id, nickname, areacode FROM is_countries ${where} ORDER BY nickname`, vals);

   const baseUrl = './_wiki.html';
   const editUrl = './edit.html';

   const newUrl = `${editUrl}?action=newCountry`;

   let out = '';

   // Filter form
   out += `<form method="get" action="${baseUrl}" style="background:#f5f5f5;border:1px solid #ccc;border-radius:4px;padding:0.75em 1em;margin-bottom:1em;display:flex;gap:1em;align-items:flex-end;flex-wrap:wrap;">
<div>
  <label style="display:block;font-size:0.85em;margin-bottom:2px;">${t('country_filter_name', lang)}</label>
  <input type="text" name="filter_name" value="${escA(filterName)}" style="width:16em;">
</div>
<div style="align-self:flex-end;">
  <button type="submit" class="action_button">${t('ui_filter', lang)}</button>
  <a href="${baseUrl}" style="margin-left:0.5em;">${t('but_reset', lang)}</a>
</div>
</form>`;

   out += `<div style="margin-bottom:0.75em;"><a href="${escA(newUrl)}" class="action_button">${t('country_new', lang)}</a></div>`;

   out += `<table class="list_table" style="width:100%;border-collapse:collapse;">
<thead><tr>
  <th style="text-align:left;padding:0.3em 0.5em;">ID</th>
  <th style="text-align:left;padding:0.3em 0.5em;">${t('ui_col_name', lang)}</th>
  <th style="text-align:left;padding:0.3em 0.5em;">${t('country_col_areacode', lang)}</th>
  <th style="padding:0.3em 0.5em;"></th>
</tr></thead><tbody>`;

   for (const r of rows) {
      const ep = `${editUrl}?action=editCountry&id=${encodeURIComponent(r.id)}`;
      out += `<tr>
  <td style="padding:0.25em 0.5em;">${esc(r.id)}</td>
  <td style="padding:0.25em 0.5em;">${esc(r.nickname)}</td>
  <td style="padding:0.25em 0.5em;">${esc(r.areacode)}</td>
  <td style="padding:0.25em 0.5em;white-space:nowrap;"><a href="${escA(ep)}">${t('ui_edit_link', lang)}</a></td>
</tr>`;
   }

   if (!rows.length) {
      out += `<tr><td colspan="4" style="padding:0.5em;color:#888;">${t('country_none', lang)}</td></tr>`;
   }

   out += `</tbody></table>`;
   return out;
}
