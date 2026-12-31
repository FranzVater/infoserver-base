/**
 * @desc  Displays the session user's personal data (name, phone, e-mail, nickname) as a read-only table.
 * @args  –
 * @example  #[PersonalData]#
 */
import { queryOne } from '../lib/db.js';

export default async function PersonalData(ctx) {
   const uid = ctx.session?.userid;
   if (!uid) return '';

   const row = await queryOne(`
      SELECT p.name, p.firstname, p.phone1, p.email1, u.nickname, u.login
      FROM is_persons p
      JOIN is_users u ON u.pid = p.pid
      WHERE p.pid = $1`, [uid]);

   if (!row) return '';

   const esc = s => (s ?? '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');

   return `<table class="formtable">
<tr><td>Name</td><td>${esc(row.name)}</td></tr>
<tr><td>Vorname</td><td>${esc(row.firstname)}</td></tr>
<tr><td>Spitzname</td><td>${esc(row.nickname)}</td></tr>
<tr><td>Telefon</td><td>${esc(row.phone1)}</td></tr>
<tr><td>eMail</td><td>${esc(row.email1)}</td></tr>
<tr><td>Anmeldename</td><td>${esc(row.login)}</td></tr>
<tr><td>Benutzer-ID</td><td>${esc(uid)}</td></tr>
</table>`;
}
