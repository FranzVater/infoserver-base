/**
 * @desc  Lists all mailing list configurations from is_mailer with sender, receiver, active status, and edit links.
 * @args  –
 * @example  #[MailingLists]#
 */
import { query } from '../lib/db.js';

const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export default async function MailingLists(ctx) {
   const rows = await query(
      'SELECT name, cmt, sender, receiver, active FROM is_mailer ORDER BY name');

   if (!rows.length) {
      return '<div class="info">Keine Mailinglisten vorhanden.</div>';
   }

   let out = '<table class="table_fine">\n';
   out += '<tr><th>Name</th><th>Beschreibung</th><th>Absender</th><th>Empfänger</th><th>Aktiv</th><th></th></tr>\n';
   for (const row of rows) {
      const editHref = `_wiki.html?action=edit&name=${encodeURIComponent(row.name)}`;
      const delHref  = `_wiki.html?action=delete&name=${encodeURIComponent(row.name)}`;
      out += '<tr>'
           + `<td>${esc(row.name)}</td>`
           + `<td>${esc(row.cmt)}</td>`
           + `<td>${esc(row.sender)}</td>`
           + `<td>${esc(row.receiver)}</td>`
           + `<td>${row.active ? 'Ja' : 'Nein'}</td>`
           + `<td>`
           + `<a href="${esc(editHref)}" class="btn">Bearbeiten</a> `
           + `<button type="button" class="btn btn-danger" `
           + `onclick="if(confirm('Liste ${esc(row.name)} löschen?'))location.href='${esc(delHref)}'">Löschen</button>`
           + `</td></tr>\n`;
   }
   out += '</table>\n';
   return out;
}
