/**
 * @desc  Lists all localised text strings from is_texts with optional symbol/language filters and edit links.
 * @args  –
 * @example  #[TextsList]#
 */
import { query }    from '../lib/db.js';
import { parseArgs } from '../lib/parseArgs.js';
import { esc }       from '../lib/formHelper.js';
import { t }         from '../lib/texts.js';

function escA(s) {
   return String(s ?? '').replace(/&/g,'&amp;').replace(/"/g,'&quot;');
}

export default async function TextsList(ctx, argsStr) {
   const lang         = ctx.lang ?? 'de';
   const urlP         = ctx.params ?? {};
   const filterSymbol = urlP.filter_symbol ?? '';
   const filterLang   = urlP.filter_lang   ?? '';

   const conditions = [];
   const vals       = [];
   if (filterSymbol) { vals.push(`%${filterSymbol}%`); conditions.push(`symbol ILIKE $${vals.length}`); }
   if (filterLang)   { vals.push(filterLang);           conditions.push(`language = $${vals.length}`);  }

   const where  = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
   const rows   = await query(`SELECT symbol, language, text FROM is_texts ${where} ORDER BY symbol, language`, vals);

   const baseUrl = './_wiki.html';
   const editUrl = './edit.html';

   let qs = '';
   if (filterSymbol) qs += `&filter_symbol=${encodeURIComponent(filterSymbol)}`;
   if (filterLang)   qs += `&filter_lang=${encodeURIComponent(filterLang)}`;
   const newUrl = `${editUrl}?action=newText${qs}`;

   let out = '';

   // Filter form
   out += `<form method="get" action="${baseUrl}" style="background:#f5f5f5;border:1px solid #ccc;border-radius:4px;padding:0.75em 1em;margin-bottom:1em;display:flex;gap:1em;align-items:flex-end;flex-wrap:wrap;">
<div>
  <label style="display:block;font-size:0.85em;margin-bottom:2px;">Symbol</label>
  <input type="text" name="filter_symbol" value="${escA(filterSymbol)}" style="width:14em;">
</div>
<div>
  <label style="display:block;font-size:0.85em;margin-bottom:2px;">${t('ui_col_language', lang)}</label>
  <input type="text" name="filter_lang" value="${escA(filterLang)}" placeholder="de" style="width:6em;">
</div>
<div style="align-self:flex-end;">
  <button type="submit" class="action_button">${t('ui_filter', lang)}</button>
  <a href="${baseUrl}" style="margin-left:0.5em;">${t('but_reset', lang)}</a>
</div>
</form>`;

   out += `<div style="margin-bottom:0.75em;"><a href="${escA(newUrl)}" class="action_button">${t('ui_new_entry', lang)}</a></div>`;

   out += `<table class="list_table" style="width:100%;border-collapse:collapse;">
<thead><tr>
  <th style="text-align:left;padding:0.3em 0.5em;">Symbol</th>
  <th style="text-align:left;padding:0.3em 0.5em;">${t('ui_col_language', lang)}</th>
  <th style="text-align:left;padding:0.3em 0.5em;">${t('grpblock_todo_col_text', lang)}</th>
  <th style="padding:0.3em 0.5em;"></th>
</tr></thead><tbody>`;

   for (const r of rows) {
      const ep = `${editUrl}?action=editText&symbol=${encodeURIComponent(r.symbol)}&language=${encodeURIComponent(r.language)}`;
      out += `<tr>
  <td style="padding:0.25em 0.5em;">${esc(r.symbol)}</td>
  <td style="padding:0.25em 0.5em;">${esc(r.language)}</td>
  <td style="padding:0.25em 0.5em;">${esc(r.text ?? '')}</td>
  <td style="padding:0.25em 0.5em;white-space:nowrap;"><a href="${escA(ep)}">${t('ui_edit_link', lang)}</a></td>
</tr>`;
   }

   if (!rows.length) {
      out += `<tr><td colspan="4" style="padding:0.5em;color:#888;">${t('ui_no_entries', lang)}</td></tr>`;
   }

   out += `</tbody></table>`;
   return out;
}
