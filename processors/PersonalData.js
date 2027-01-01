/**
 * @desc  Displays the session user's personal data (name, phone, e-mail, nickname) as a read-only table.
 * @args  –
 * @example  #[PersonalData]#
 */
import { queryOne } from '../lib/db.js';
import { t }               from '../lib/texts.js';

export default async function PersonalData(ctx) {
   const uid = ctx.session?.userid;
   if (!uid) return '';
   const lang = ctx.lang ?? 'de';

   const row = await queryOne(`
      SELECT p.name, p.firstname, p.phone1, p.email1, u.nickname, u.login
      FROM is_persons p
      JOIN is_users u ON u.pid = p.pid
      WHERE p.pid = $1`, [uid]);

   if (!row) return '';

   const esc = s => (s ?? '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');

   return `<table class="formtable">
<tr><td>${t('persdata_name', lang)}</td><td>${esc(row.name)}</td></tr>
<tr><td>${t('persdata_firstname', lang)}</td><td>${esc(row.firstname)}</td></tr>
<tr><td>${t('whitelist_col_nickname', lang)}</td><td>${esc(row.nickname)}</td></tr>
<tr><td>${t('ps_col_phone1', lang)}</td><td>${esc(row.phone1)}</td></tr>
<tr><td>${t('persdata_email1', lang)}</td><td>${esc(row.email1)}</td></tr>
<tr><td>${t('persdata_login', lang)}</td><td>${esc(row.login)}</td></tr>
<tr><td>${t('persdata_userid', lang)}</td><td>${esc(uid)}</td></tr>
</table>`;
}
