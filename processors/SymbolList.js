/**
 * @desc  Lists all symbols from is_symbols with optional realm/symbol filters and edit links.
 * @args  –
 * @example  #[SymbolList]#
 */
import { query }     from '../lib/db.js';
import { parseArgs } from '../lib/parseArgs.js';
import { esc }       from '../lib/formHelper.js';
import { t }         from '../lib/texts.js';

export default async function SymbolList(ctx, argsStr) {
   const lang        = ctx.lang ?? 'de';
   const urlP        = ctx.params ?? {};
   const filterRealm = urlP.filter_realm  ?? '';
   const filterSym   = urlP.filter_symbol ?? '';

   const conditions = [];
   const vals       = [];
   let p = 1;
   if (filterRealm) { conditions.push(`realm = $${p++}`);          vals.push(filterRealm); }
   if (filterSym)   { conditions.push(`symbol ILIKE $${p++}`);     vals.push(`%${filterSym}%`); }

   const where = conditions.length ? 'WHERE ' + conditions.join(' AND ') : '';

   const [rows, realms] = await Promise.all([
      query(`SELECT id, realm, symbol, numvalue, textvalue, text, position, cmt
             FROM is_symbols ${where}
             ORDER BY realm, symbol, position, numvalue`, vals),
      query(`SELECT DISTINCT realm FROM is_symbols ORDER BY realm`),
   ]);

   let out = '';

   // ── Filter form ───────────────────────────────────────────────────────────
   out += `<form method="get" action="./_wiki.html" style="margin-bottom:1em;">
<div style="display:flex;flex-wrap:wrap;gap:0.5em;align-items:flex-end;border:1px solid #aaa;border-radius:4px;padding:0.6em 0.8em;background:#f8f8f8;">
<label>Realm
  <select name="filter_realm" style="margin-left:0.3em;">
    <option value="">${t('ui_opt_all', lang)}</option>`;
   for (const r of realms)
      out += `<option value="${esc(r.realm)}"${filterRealm===r.realm?' selected':''}>${esc(r.realm)}</option>`;
   out += `</select></label>
<label>Symbol <input type="text" name="filter_symbol" value="${esc(filterSym)}" style="margin-left:0.3em;width:10em;"></label>
<button type="submit" class="btn">${t('ui_filter', lang)}</button>
<a href="./_wiki.html"><button type="button" class="btn">${t('but_reset', lang)}</button></a>
</div></form>\n`;

   // ── New button ────────────────────────────────────────────────────────────
   const newHref = `./edit.html?action=newSymbol`
      + (filterRealm ? `&realm=${encodeURIComponent(filterRealm)}` : '')
      + (filterSym   ? `&symbol=${encodeURIComponent(filterSym)}`  : '');
   out += `<div style="margin-bottom:0.75em;">
  <a href="${esc(newHref)}"><button class="action_button">${t('ui_new_entry', lang)}</button></a>
  <span style="margin-left:1em;color:#666;">${rows.length} ${t('ui_entries', lang)}</span>
</div>\n`;

   // ── Table grouped by realm / symbol ───────────────────────────────────────
   out += `<table class="table_fine" style="width:100%;">
<tr>
  <th>Realm</th><th>Symbol</th><th style="text-align:right;">num</th>
  <th>textvalue</th><th>${t('symbol_col_text', lang)}</th><th style="text-align:right;">pos</th><th>${t('ui_col_comment', lang)}</th><th></th>
</tr>\n`;

   let lastGroup = null;
   for (const r of rows) {
      const group = `${r.realm}|${r.symbol}`;
      const isNew = group !== lastGroup;
      lastGroup   = group;

      out += `<tr${isNew ? ' style="border-top:2px solid #ccc;"' : ''}>
  <td style="font-size:0.85em;color:#666;">${isNew ? esc(r.realm ?? '') : ''}</td>
  <td style="font-size:0.85em;color:#666;">${isNew ? esc(r.symbol ?? '') : ''}</td>
  <td style="text-align:right;font-size:0.85em;">${r.numvalue ?? ''}</td>
  <td style="font-family:monospace;font-size:0.85em;">${esc(r.textvalue ?? '')}</td>
  <td>${esc(r.text ?? '')}</td>
  <td style="text-align:right;font-size:0.85em;">${r.position ?? ''}</td>
  <td style="font-size:0.85em;color:#666;">${esc(r.cmt ?? '')}</td>
  <td><a href="./edit.html?action=editSymbol&id=${esc(String(r.id))}">${t('ui_edit', lang)}</a></td>
</tr>\n`;
   }

   out += `</table>\n`;
   return out;
}
