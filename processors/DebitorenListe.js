/**
 * @desc  Renders a merged, name-sorted table of debtors from both is_ou and is_persons (rows where debitorid is set).
 * @args  –  Needs privilege edit_ou_total.
 * @example  #[DebitorenListe]#
 */
import { query } from '../lib/db.js';
import { esc }   from '../lib/formHelper.js';
import { t }               from '../lib/texts.js';

// IBANs / debtor accounts of all persons: only with edit_ou_total (like StammdatenLieferant editing)
export default async function DebitorenListe(ctx) {
   if (!ctx?.session?.privileges?.includes('edit_ou_total')) return '';
   const lang = ctx.lang ?? 'de';
   const [ouRows, personRows] = await Promise.all([
      query(`SELECT ouid::text AS id, name, debitorid FROM is_ou
              WHERE debitorid IS NOT NULL AND debitorid != 0 ORDER BY name`),
      query(`SELECT pid::text  AS id, displayname AS name, debitorid FROM is_persons
              WHERE debitorid IS NOT NULL AND debitorid != 0 ORDER BY displayname`),
   ]);

   const rows = [...ouRows, ...personRows]
      .sort((a, b) => (a.name ?? '').localeCompare(b.name ?? '', 'de'));

   let out = '<table class="table_fine">\n'
           + `<tr><th>${t('ui_col_name', lang)}</th><th>${t('debitor_col_account', lang)}</th></tr>\n`;
   for (const r of rows) {
      out += `<tr><td>${esc(r.name ?? '')}</td><td>${esc(String(r.debitorid))}</td></tr>\n`;
   }
   out += '</table>\n';
   return out;
}
