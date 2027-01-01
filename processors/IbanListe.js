/**
 * @desc  Renders a table of all persons from is_persons that have an IBAN on file.
 * @args  –  Needs privilege edit_ou_total.
 * @example  #[IbanListe]#
 */
import { query } from '../lib/db.js';
import { esc }   from '../lib/formHelper.js';
import { t }               from '../lib/texts.js';

// IBANs / debtor accounts of all persons: only with edit_ou_total (like StammdatenLieferant editing)
export default async function IbanListe(ctx) {
   if (!ctx?.session?.privileges?.includes('edit_ou_total')) return '';
   const lang = ctx.lang ?? 'de';
   const rows = await query(
      `SELECT name, firstname, iban FROM is_persons
        WHERE iban IS NOT NULL AND iban != ''
        ORDER BY name, firstname`
   );

   let out = `<table class="table_fine">\n<tr><th>${t('ui_col_name', lang)}</th><th>IBAN</th></tr>\n`;
   for (const r of rows) {
      out += `<tr>`
           + `<td>${esc(r.name ?? '')}, ${esc(r.firstname ?? '')}</td>`
           + `<td><b>${esc(r.iban)}</b></td>`
           + `</tr>\n`;
   }
   out += '</table>\n';
   return out;
}
