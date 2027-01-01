/**
 * @desc  Lets the session user change their own password by verifying the old password first.
 * @args  –
 * @example  #[UserPasswordChangeForm]#
 */
import { query, queryOne } from '../lib/db.js';
import { hashPassword } from '../lib/session.js';
import { sessionMemorySet } from '../lib/session.js';
import { t } from '../lib/texts.js';

const esc = s => String(s ?? '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');

export default async function UserPasswordChangeForm(ctx) {
   const uid  = ctx.session?.userid;
   const lang = ctx.lang ?? 'de';
   if (!uid) return `<div class="error">${t('pwchange_not_logged_in', lang)}</div>`;
   const sid = ctx.session?.sid;

   if (ctx.params?.action === 'save') {
      const oldPw  = ctx.params.pw_old  ?? '';
      const newPw  = ctx.params.pw_new  ?? '';
      const newPw2 = ctx.params.pw_new2 ?? '';

      // Validate old password
      const row = await queryOne('SELECT pw FROM is_users WHERE pid=$1', [uid]);
      const stored = (row?.pw ?? '').replace(/\s+/g, '');
      const oldHash = await hashPassword(oldPw);
      if (oldHash !== stored) {
         return error(t('pwchange_old_wrong', lang)) + form(ctx.url, lang);
      }

      // Validate new password
      if (newPw !== newPw2) {
         return error(t('pwchange_mismatch', lang)) + form(ctx.url, lang);
      }
      if (newPw.length < 8) {
         return error(t('pwchange_too_short', lang)) + form(ctx.url, lang);
      }
      if (!/[a-z]/.test(newPw)) {
         return error(t('pwchange_need_lower', lang)) + form(ctx.url, lang);
      }
      if (!/[A-Z]/.test(newPw)) {
         return error(t('pwchange_need_upper', lang)) + form(ctx.url, lang);
      }
      if (!/[0-9]/.test(newPw)) {
         return error(t('pwchange_need_digit', lang)) + form(ctx.url, lang);
      }

      const newHash = await hashPassword(newPw);
      await query("UPDATE is_users SET pw=$1, initpw='' WHERE pid=$2", [newHash, uid]);
      await sessionMemorySet(sid, 'Message', t('pwchange_done', lang));
      ctx.redirect = `/coop/public/${ctx.lang}/pages/site/myportal.html`;
      return '';
   }

   return form(ctx.url, lang);
}

function error(msg) {
   return `<div class="error">${esc(msg)}</div>`;
}

function form(url, lang = 'de') {
   return `<form method="post" action="${esc(url)}" accept-charset="UTF-8">
<input type="hidden" name="action" value="save">
<table class="formtable">
<tr><td>${t('pwchange_label_old', lang)}</td><td><input type="password" name="pw_old" size="30" data-mandatory="1"></td></tr>
<tr><td>${t('pwchange_label_new', lang)}</td><td><input type="password" name="pw_new" size="30" data-mandatory="1"></td></tr>
<tr><td>${t('pwchange_label_new2', lang)}</td><td><input type="password" name="pw_new2" size="30" data-mandatory="1"></td></tr>
<tr><td></td><td><input type="submit" value="${esc(t('pwchange_but_change', lang))}"></td></tr>
</table>
</form>`;
}
