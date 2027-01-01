/**
 * @desc  Form to maintain the mail server settings ([MailServer] in server.ini) and send a test mail. The stored password is never shown. Requires the privilege server_admin.
 * @args  –
 * @example  #[MailSettings]#
 */
import { config }      from '../lib/config.js';
import { queryOne }    from '../lib/db.js';
import { esc }         from '../lib/formHelper.js';
import { t, tf }       from '../lib/texts.js';
import { sendMail }    from '../lib/mailer.js';
import { readMailConfig, writeMailConfig, checkMailValues, mergePassword } from '../lib/mailConfig.js';

const box = (cls, text) => `<div class="${cls}">${text}</div>\n`;

export default async function MailSettings(ctx) {
   // zusätzlich zu is_processors.needpriv, das in der Verwaltung änderbar ist
   if (!ctx.session?.privileges?.includes('server_admin')) return '';
   const lang = ctx.lang ?? 'de';
   const p    = ctx.params ?? {};
   const post = ctx.method === 'POST';
   let stored = readMailConfig(config.serverIni);
   let shown  = stored;
   let note   = '';

   if (post && p.action === 'saveMail') {
      const values = {
         servers:  String(p.mail_server ?? '').trim(),
         ports:    String(p.mail_port   ?? '').trim() || '587',
         username: String(p.mail_user   ?? '').trim(),
         password: String(p.mail_password ?? ''),
         from:     String(p.mail_from   ?? '').trim(),
      };
      const merged = mergePassword(values, stored);
      const error  = checkMailValues(values, stored) || merged.error;
      shown = values;
      if (error) {
         note = box('error', t(error, lang));
      } else {
         try {
            writeMailConfig(config.serverIni, merged.values);
            stored = shown = merged.values;
            note = box('info', t('mail_saved', lang));
         } catch (e) {
            note = box('error', tf('mail_err_write', lang, { error: esc(e.message) }));
         }
      }
   }

   const me = await queryOne('SELECT email1 FROM is_persons WHERE pid = $1', [ctx.session.userid]);
   let testTo = me?.email1 ?? '';

   if (post && p.action === 'testMail') {
      testTo = String(p.mail_to ?? '').trim();
      if (!/^[^@\s,;]+@[^@\s,;]+$/.test(testTo)) {
         note = box('error', t('mail_err_to', lang));
      } else {
         try {
            await sendMail({ to: testTo, subject: t('mail_test_subject', lang), text: t('mail_test_body', lang) });
            note = box('info', tf('mail_test_sent', lang, { to: esc(testTo) }));
         } catch (e) {
            note = box('error', tf('mail_test_failed', lang, { error: esc(e.message) }));
         }
      }
   }

   const row = (label, name, type, value, extra = '') =>
      `<tr><th>${label}</th><td><input type="${type}" name="${name}" value="${esc(value)}" size="40" ${extra}></td></tr>\n`;
   const url = esc(ctx.url ?? '');

   return note
      + `<p>${t('mail_intro', lang)}</p>
<form method="post" action="${url}" accept-charset="UTF-8" autocomplete="off">
<input type="hidden" name="action" value="saveMail">
<table class="table_fine">
${row(t('mail_server', lang), 'mail_server', 'text', shown.servers ?? '')}${row(t('mail_port', lang), 'mail_port', 'number', shown.ports || '587', 'min="1" max="65535"')}${row(t('mail_user', lang), 'mail_user', 'text', shown.username ?? '')}${row(t('mail_password', lang), 'mail_password', 'password', '', `autocomplete="new-password" placeholder="${esc(stored.password ? t('mail_password_keep', lang) : '')}"`)}${row(t('mail_from', lang), 'mail_from', 'email', shown.from ?? '')}</table>
<p><button type="submit" class="action_button">${t('mail_save', lang)}</button></p>
</form>
<h3>${t('mail_test_title', lang)}</h3>
<form method="post" action="${url}" accept-charset="UTF-8">
<input type="hidden" name="action" value="testMail">
<p>${t('mail_test_to', lang)} <input type="email" name="mail_to" value="${esc(testTo)}" size="40">
<button type="submit" class="action_button">${t('mail_test_send', lang)}</button></p>
</form>`;
}
