/**
 * @desc  Renders an inline personal-data editor for a member identified by URL parameter id.
 * @args  –
 * @example  #[MemberEditPersonalData]#
 */
import { queryOne } from '../lib/db.js';

const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const LABELS = {
   name: 'Name', firstname: 'Vorname', title: 'Titel', displayname: 'Anzeigename',
   birthdate: 'Geburtsdatum', phone1: 'Telefon 1', mobile1: 'Mobil 1',
   fax1: 'Fax', email1: 'eMail', www: 'Homepage', street: 'Straße',
   zipcode: 'PLZ', city: 'Ort', country: 'Land',
};

export default async function MemberEditPersonalData(ctx) {
   const id = ctx.params?.id ?? '';
   if (!id || id === '0') return '';

   const row = await queryOne(
      `SELECT name, firstname, title, displayname, birthdate,
              phone1, mobile1, fax1, email1, www, street, zipcode, city, country
       FROM is_persons WHERE pid = $1`, [id]) ?? {};

   let out = '<table class="table_fine">\n';
   for (const [col, label] of Object.entries(LABELS)) {
      const val = row[col];
      if (!val && val !== 0) continue;
      out += `<tr><td>${label}</td><td>${esc(val)}</td></tr>\n`;
   }
   out += '</table>\n';
   return out;
}
