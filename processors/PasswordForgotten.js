/**
 * @desc  Handles the "forgot password" flow: generates a new random password, sends it by e-mail, and saves the hash.
 * @args  –
 * @example  #[PasswordForgotten]#
 */
import { readFile } from 'fs/promises';
import path from 'path';
import { randomInt } from 'node:crypto';
import { query, queryOne } from '../lib/db.js';
import { hashPassword } from '../lib/session.js';
import { sendMail } from '../lib/mailer.js';
import { config } from '../lib/config.js';
import { t } from '../lib/texts.js';

const LOWER   = 'abcdefghijkmnpqrstuvwxyz';   // no l, o
const UPPER   = 'ABCDEFGHJKLMNPQRSTUVWXYZ';    // no I, O
const DIGITS  = '23456789';                     // no 0, 1

function createPassword() {
   const pool = (n, chars) => Array.from({ length: n }, () => chars[randomInt(chars.length)]);
   const chars = [...pool(3, UPPER), ...pool(4, LOWER), ...pool(3, DIGITS)];
   // shuffle
   for (let i = chars.length - 1; i > 0; i--) {
      const j = randomInt(i + 1);
      [chars[i], chars[j]] = [chars[j], chars[i]];
   }
   return chars.join('');
}

export default async function PasswordForgotten(ctx) {
   const lang   = ctx.lang ?? 'de';
   const action = ctx.params?.action ?? 'new';
   const email  = String(ctx.params?.s_email ?? '').trim();

   if (action !== 'create' || !email) {
      return form(lang, '');
   }

   // Basic email format check
   if (!/^[^@]+@[^@]+$/.test(email)) {
      return form(lang, `<div class="error">${t('pwforg_bad_email', lang, 'Bitte eine gültige eMail-Adresse angeben.')}</div>`);
   }

   const row = await queryOne(`
      SELECT u.pid, u.salutation, u.login
      FROM is_users u
      JOIN is_persons p ON p.pid = u.pid
      WHERE p.email1 = $1`, [email]);

   if (!row) {
      return form(lang, `<div class="error">${t('pwforg_not_found', lang, 'Es ist kein Konto mit dieser eMail-Adresse bekannt.')}</div>`);
   }

   const pw     = createPassword();
   const pwhash = await hashPassword(pw);
   // initpw wird hier ungültig (das alte Anfangspasswort funktioniert ab jetzt
   // nicht mehr) und muss mitgelöscht werden, sonst zeigt die Admin-Oberfläche
   // weiterhin ein Passwort an, das nicht mehr funktioniert.
   await query("UPDATE is_users SET temppw = $1, initpw = '' WHERE pid = $2", [pwhash, row.pid]);

   // Load mail template
   const templatePath = path.join(config.workbase, lang, 'site.mailtemplates', 'template_passwordforgotten.txt');
   let templateText;
   try {
      templateText = await readFile(templatePath, 'utf8');
   } catch {
      return `<div class="warning">${t('pwforg_no_template', lang, 'Kein Mail-Template gefunden.')}</div>`;
   }

   // Substitute $formdata(key) placeholders
   const formdata = {
      salutation: row.salutation ?? '',
      login:      row.login      ?? '',
      pw,
   };
   let body = templateText.replace(/\$formdata\((\w+)\)/g, (_, key) => formdata[key] ?? '');

   // Extract Subject: line
   let subject = 'Neues Passwort';
   body = body.replace(/^Subject:(.+)$/m, (_, s) => { subject = s.trim(); return ''; }).trim();

   try {
      await sendMail({ to: email, subject, text: body });
   } catch (err) {
      return `<div class="error">${t('pwforg_send_error', lang, 'Mail konnte nicht gesendet werden:')} ${err.message}</div>`;
   }

   return `<p>${t('pwforg_sent', lang, 'Die Mail wurde verschickt.')}</p>`;
}

function form(lang, message) {
   return `${message}
<form action="/coop/public/${lang}/pages/site/passwordforgotten.html" method="post" accept-charset="UTF-8">
<input type="hidden" name="action" value="create">
<table border="0" cellspacing="4" cellpadding="2">
<tr><td>${t('pwforg_field_email', lang, 'eMail-Adresse')}</td><td><input type="text" name="s_email" size="40"></td></tr>
<tr><td></td><td><input type="submit" value="${t('pwforg_but_request', lang, 'Passwort anfordern')}"></td></tr>
</table>
</form>`;
}
