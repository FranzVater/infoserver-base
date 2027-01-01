/**
 * @desc  Lists all mailing list configurations from is_mailer with sender, receiver, active status, and edit links.
 * @args  –
 * @example  #[MailingLists]#
 */
import { query } from '../lib/db.js';
import { t, tf }               from '../lib/texts.js';

const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export default async function MailingLists(ctx) {
   const lang = ctx.lang ?? 'de';
   const rows = await query(
      'SELECT name, cmt, sender, receiver, active FROM is_mailer ORDER BY name');

   if (!rows.length) {
      return `<div class="info">${t('mailing_none', lang)}</div>`;
   }

   let out = '<table class="table_fine">\n';
   out += `<tr><th>${t('ui_col_name', lang)}</th><th>${t('ui_col_descr', lang)}</th><th>${t('mailing_field_sender', lang)}</th>`
       + `<th>${t('mailing_field_receiver', lang)}</th><th>${t('ui_col_active', lang)}</th><th></th></tr>\n`;
   for (const row of rows) {
      const editHref = `_wiki.html?action=edit&name=${encodeURIComponent(row.name)}`;
      const delHref  = `_wiki.html?action=delete&name=${encodeURIComponent(row.name)}`;
      out += '<tr>'
           + `<td>${esc(row.name)}</td>`
           + `<td>${esc(row.cmt)}</td>`
           + `<td>${esc(row.sender)}</td>`
           + `<td>${esc(row.receiver)}</td>`
           + `<td>${row.active ? t('ui_yes', lang) : t('ui_no', lang)}</td>`
           + `<td>`
           + `<a href="${esc(editHref)}" class="btn">${t('table_edit', lang)}</a> `
           + `<button type="button" class="btn btn-danger" `
           + `onclick="if(confirm('${esc(tf('mailing_confirm_delete', lang, { name: row.name }))}'))location.href='${esc(delHref)}'">${t('ui_delete', lang)}</button>`
           + `</td></tr>\n`;
   }
   out += '</table>\n';
   return out;
}
