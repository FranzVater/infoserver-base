/**
 * @desc  Renders an inline personal-data editor for a member identified by URL parameter id.
 * @args  –
 * @example  #[MemberEditPersonalData]#
 */
import { queryOne } from '../lib/db.js';
import { t }        from '../lib/texts.js';

const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// Beschriftung je Spalte: is_texts persdata_<spalte>
const COLS = ['name', 'firstname', 'title', 'displayname', 'birthdate', 'phone1', 'mobile1',
              'fax1', 'email1', 'www', 'street', 'zipcode', 'city', 'country'];

export default async function MemberEditPersonalData(ctx) {
   const id   = ctx.params?.id ?? '';
   const lang = ctx.lang ?? 'de';
   if (!id || id === '0') return '';

   const row = await queryOne(
      `SELECT name, firstname, title, displayname, birthdate,
              phone1, mobile1, fax1, email1, www, street, zipcode, city, country
       FROM is_persons WHERE pid = $1`, [id]) ?? {};

   let out = '<table class="table_fine">\n';
   for (const col of COLS) {
      const label = esc(t(`persdata_${col}`, lang));
      const val = row[col];
      if (!val && val !== 0) continue;
      out += `<tr><td>${label}</td><td>${esc(val)}</td></tr>\n`;
   }
   out += '</table>\n';
   return out;
}
